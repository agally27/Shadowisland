import * as THREE from 'three';
import type { SearchlightPlacement } from '../config/world/layoutTypes';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { MaterialLibrary } from '../rendering/MaterialLibrary';
import { VisionSensor, type VisionTarget } from './perception/Perception';
import { dampAngle } from '../utils/math';

export const BEAM_LENGTH = 75;
export const BEAM_HALF_ANGLE = THREE.MathUtils.degToRad(6.5);

/**
 * Uniforms shared by every beam: fog, snow heaviness and the drift of the
 * snow texture inside the beams. Updated once per frame (`Searchlight.updateAtmosphere`).
 */
const BEAM_UNIFORMS = {
  uTime: { value: 0 },
  uFogDensity: { value: 0.003 },
  /** 0 clear air .. 1 blizzard: beams get softer and wider, the halo stronger. */
  uHeavy: { value: 0.5 },
  uDrift: { value: new THREE.Vector3() },
};

function beamMaterial(halo: boolean, detail: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    defines: { ...(halo ? { HALO: 1 } : {}), ...(detail ? { DETAIL: 1 } : {}) },
    uniforms: {
      uColor: { value: new THREE.Color(0xfff1d6) },
      uIntensity: { value: halo ? 0.18 : 0.75 },
      ...BEAM_UNIFORMS,
    },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec3 vWorld;
      void main() {
        vAlong = uv.y;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vec4 mv = viewMatrix * world;
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uTime;
      uniform float uFogDensity;
      uniform float uHeavy;
      uniform vec3 uDrift;
      varying float vAlong;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec3 vWorld;
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      void main() {
        // uv.y = 1 at the lamp, 0 at the far end: light thins out with distance.
        float along = pow(clamp(vAlong, 0.0, 1.0), mix(1.3, 1.7, uHeavy));
        // Brightest where the view ray crosses the most lit air; softer edges in heavy snow.
        float rim = pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), mix(1.1, 0.6, uHeavy));
        float a = along * rim * uIntensity;
        #ifdef HALO
          a *= 0.4 + uHeavy;
        #else
          a *= 1.0 - uHeavy * 0.25;
        #endif
        #ifdef DETAIL
          // Snow drifting through the beam: uneven, moving density, not a solid cone.
          vec3 q = vWorld - uDrift;
          float n = noise(q * 0.55) * 0.65 + noise(q * 1.9 + vec3(0.0, uTime * 0.6, 0.0)) * 0.35;
          a *= 0.45 + n * 1.1;
        #endif
        // Atmospheric extinction between the beam and the viewer.
        float dist = distance(cameraPosition, vWorld);
        a *= mix(1.0, exp(-uFogDensity * dist * 0.7), 0.85);
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
  });
}

/**
 * Tower searchlight: sweeps its arc, renders a volumetric-looking beam and a
 * ground spot, and acts as a narrow vision sensor that raises the alarm.
 */
export class Searchlight {
  readonly id: string;
  readonly head = new THREE.Group();
  readonly lampWorld = new THREE.Vector3();
  private readonly beam: THREE.Mesh;
  private readonly halo: THREE.Mesh | null;
  private readonly spot: THREE.Mesh;
  private readonly light: THREE.SpotLight | null;
  private readonly sensor: VisionSensor;
  private yaw: number;
  private pitch: number;
  private readonly basePitch: number;
  private time = Math.random() * 10;
  // Sweep state: travel to a target bearing, sometimes pause, pick the next.
  private sweepTarget: number;
  private sweepSide = Math.random() < 0.5 ? 1 : -1;
  private pause = 0;
  private yawVel = 0;
  private pitchTarget: number;
  /** Per-light speed variation so towers never sweep in step. */
  private readonly rate = 0.75 + Math.random() * 0.5;
  private trackTimer = 0;
  private enabled = true;
  /** 0..1 how strongly the player is currently lit by this beam. */
  illuminating = 0;
  tracking = false;
  readonly direction = new THREE.Vector3();

  constructor(
    private readonly cfg: SearchlightPlacement,
    mount: THREE.Object3D,
    materials: MaterialLibrary,
    private readonly physics: PhysicsWorld,
    useSpotLight: boolean,
    scene: THREE.Scene,
    beamDetail = true,
  ) {
    this.id = cfg.id;
    mount.getWorldPosition(this.lampWorld);
    this.yaw = -THREE.MathUtils.degToRad(cfg.sweepCenterDeg);
    this.pitch = this.basePitch = this.pitchTarget = THREE.MathUtils.degToRad(cfg.pitchDeg);
    this.sweepTarget = this.yaw;
    this.head.position.copy(this.lampWorld);
    this.head.userData['dynamic'] = true;

    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.55, 14), materials.get('metalDark'));
    housing.rotation.x = Math.PI / 2;
    housing.castShadow = true;
    this.head.add(housing);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16), materials.get('lampBulb'));
    lens.position.z = -0.28;
    lens.rotation.y = Math.PI;
    this.head.add(lens);

    const radius = Math.tan(BEAM_HALF_ANGLE) * BEAM_LENGTH;
    const cone = new THREE.CylinderGeometry(0.28, radius, BEAM_LENGTH, 24, 1, true);
    cone.translate(0, -BEAM_LENGTH / 2, 0);
    cone.rotateX(Math.PI / 2); // extend along -Z
    this.beam = new THREE.Mesh(cone, beamMaterial(false, beamDetail));
    this.beam.position.z = -0.3;
    this.beam.renderOrder = 5;
    this.beam.frustumCulled = false;
    this.head.add(this.beam);
    if (beamDetail) {
      // Wider, faint scatter cone: light thrown sideways by dense snow.
      const haloCone = new THREE.CylinderGeometry(0.5, radius * 2.3, BEAM_LENGTH * 0.8, 20, 1, true);
      haloCone.translate(0, -BEAM_LENGTH * 0.4, 0);
      haloCone.rotateX(Math.PI / 2);
      this.halo = new THREE.Mesh(haloCone, beamMaterial(true, true));
      this.halo.position.z = -0.3;
      this.halo.renderOrder = 4;
      this.halo.frustumCulled = false;
      this.head.add(this.halo);
    } else {
      this.halo = null;
    }

    this.spot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), materials.lightPool().clone());
    const spotMat = this.spot.material as THREE.MeshBasicMaterial;
    spotMat.color.set(0xfff4dd);
    spotMat.opacity = 0.6;
    this.spot.renderOrder = 3;
    scene.add(this.spot);

    if (useSpotLight) {
      this.light = new THREE.SpotLight(0xfff2dc, 900, BEAM_LENGTH * 1.4, BEAM_HALF_ANGLE * 1.3, 0.35, 1.6);
      this.light.castShadow = false;
      this.head.add(this.light);
      this.light.position.set(0, 0, -0.3);
      this.light.target.position.set(0, 0, -10);
      this.head.add(this.light.target);
    } else {
      this.light = null;
    }

    this.sensor = new VisionSensor(physics, { range: BEAM_LENGTH, fovDeg: THREE.MathUtils.radToDeg(BEAM_HALF_ANGLE) * 2.2 });
    scene.add(this.head);
    this.applyOrientation();
  }

  /** Lamp position (beam origin) for lighting the snow. */
  get origin(): THREE.Vector3 {
    return this.lampWorld;
  }

  /** Beam strength for lighting the snow (0 = off). */
  get strength(): number {
    return this.enabled ? 1 : 0;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /** Shared beam atmosphere: fog density, snow heaviness 0..1, snow drift offset. */
  static updateAtmosphere(time: number, fogDensity: number, heavy: number, drift: THREE.Vector3): void {
    BEAM_UNIFORMS.uTime.value = time;
    BEAM_UNIFORMS.uFogDensity.value = fogDensity;
    BEAM_UNIFORMS.uHeavy.value = THREE.MathUtils.clamp(heavy, 0, 1);
    BEAM_UNIFORMS.uDrift.value.copy(drift);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.beam.visible = on;
    if (this.halo) this.halo.visible = on;
    this.spot.visible = on;
    if (this.light) this.light.visible = on;
  }

  private applyOrientation(): void {
    this.head.rotation.set(0, 0, 0);
    this.head.rotateY(this.yaw);
    this.head.rotateX(this.pitch);
    this.head.updateMatrixWorld();
    this.direction.set(0, 0, -1).applyQuaternion(this.head.quaternion);
  }

  /** Returns true when the beam has acquired the target this frame. */
  update(dt: number, target: VisionTarget): boolean {
    this.time += dt;
    if (!this.enabled) {
      this.illuminating = 0;
      this.tracking = false;
      return false;
    }
    if (this.tracking) {
      const p = target.position;
      const desired = Math.atan2(-(p.x - this.lampWorld.x), -(p.z - this.lampWorld.z));
      this.yaw = dampAngle(this.yaw, desired, 3, dt);
    } else {
      this.sweep(dt);
    }
    // When tracking, aim pitch at the target's feet; otherwise the configured pitch.
    this.applyOrientation();
    if (this.tracking) {
      const to = target.position.clone().sub(this.lampWorld).normalize();
      const pitch = Math.asin(THREE.MathUtils.clamp(to.y, -1, 1));
      this.head.rotation.set(0, 0, 0);
      this.head.rotateY(this.yaw);
      this.head.rotateX(pitch);
      this.head.updateMatrixWorld();
      this.direction.set(0, 0, -1).applyQuaternion(this.head.quaternion);
    }

    // Ground spot where the beam lands.
    const hit = this.physics.castRay(this.lampWorld, this.direction, BEAM_LENGTH * 1.3);
    if (hit) {
      const d = hit.distance;
      const size = Math.tan(BEAM_HALF_ANGLE) * d * 2.6;
      this.spot.visible = true;
      this.spot.position.copy(hit.point);
      this.spot.position.y += 0.12;
      // Lie flat on the ground, elongated along the beam's horizontal heading.
      this.spot.rotation.set(-Math.PI / 2, 0, this.yaw);
      const stretch = 1 / Math.max(0.25, Math.abs(this.direction.y));
      this.spot.scale.set(size, size * Math.min(stretch, 2.2), 1);
    } else {
      this.spot.visible = false;
    }

    const seen = this.sensor.evaluate(this.lampWorld, this.direction, target, 1);
    this.illuminating = seen.strength > 0 ? Math.min(1, seen.exposure * 1.2) : 0;
    if (seen.strength > 0.05) {
      this.tracking = true;
      this.trackTimer = 3;
      return true;
    }
    if (this.tracking) {
      this.trackTimer -= dt;
      if (this.trackTimer <= 0) this.tracking = false;
    }
    return false;
  }

  /**
   * Patrol sweep: travel to a bearing inside the arc with eased acceleration,
   * often pause there as if the operator is looking, then pick the next one
   * (usually the far side, sometimes a closer check). Pitch shifts a little
   * per leg so the beam reaches different distances.
   */
  private sweep(dt: number): void {
    const center = -THREE.MathUtils.degToRad(this.cfg.sweepCenterDeg);
    const half = THREE.MathUtils.degToRad(this.cfg.sweepRangeDeg) / 2;
    if (this.pause > 0) {
      this.pause -= dt;
      this.yawVel *= Math.exp(-6 * dt);
    } else {
      let diff = this.sweepTarget - this.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      // Same peak angular speed as the old sinusoidal sweep, varied per light.
      const maxSpeed = half * this.cfg.sweepSpeed * 2 * this.rate;
      const desired = Math.sign(diff) * Math.min(maxSpeed, Math.abs(diff) * 1.4 + 0.01);
      this.yawVel += (desired - this.yawVel) * (1 - Math.exp(-2.5 * dt));
      if (Math.abs(diff) < 0.012) {
        this.sweepSide = -this.sweepSide;
        const check = Math.random() < 0.2;
        this.sweepTarget = check
          ? center + (Math.random() - 0.5) * half
          : center + this.sweepSide * half * (0.55 + Math.random() * 0.45);
        this.pause = Math.random() < 0.55 ? 0.6 + Math.random() * 2.2 : 0;
        this.pitchTarget = this.basePitch + THREE.MathUtils.degToRad((Math.random() - 0.5) * 6);
      }
    }
    this.yaw += this.yawVel * dt;
    this.pitch += (this.pitchTarget - this.pitch) * (1 - Math.exp(-0.8 * dt));
  }

  reset(): void {
    this.tracking = false;
    this.trackTimer = 0;
  }
}
