import * as THREE from 'three';
import type { SearchlightPlacement } from '../config/world/heliportLayout';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { MaterialLibrary } from '../rendering/MaterialLibrary';
import { VisionSensor, type VisionTarget } from './perception/Perception';
import { dampAngle } from '../utils/math';

const BEAM_LENGTH = 75;
const BEAM_HALF_ANGLE = THREE.MathUtils.degToRad(6.5);

function beamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(0xfff1d6) }, uIntensity: { value: 0.6 } },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vAlong = uv.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying float vAlong;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        // uv.y = 1 at the lamp, 0 at the far end.
        float along = pow(vAlong, 1.3);
        // Soft edges: brightest where the view ray crosses the cone's thickest part.
        float rim = pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.9);
        float a = along * rim * uIntensity;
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
  private readonly spot: THREE.Mesh;
  private readonly light: THREE.SpotLight | null;
  private readonly sensor: VisionSensor;
  private yaw: number;
  private readonly pitch: number;
  private time = Math.random() * 10;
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
  ) {
    this.id = cfg.id;
    mount.getWorldPosition(this.lampWorld);
    this.yaw = -THREE.MathUtils.degToRad(cfg.sweepCenterDeg);
    this.pitch = THREE.MathUtils.degToRad(cfg.pitchDeg);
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
    this.beam = new THREE.Mesh(cone, beamMaterial());
    this.beam.position.z = -0.3;
    this.beam.renderOrder = 5;
    this.beam.frustumCulled = false;
    this.head.add(this.beam);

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

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.beam.visible = on;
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
      const center = -THREE.MathUtils.degToRad(this.cfg.sweepCenterDeg);
      const range = THREE.MathUtils.degToRad(this.cfg.sweepRangeDeg) / 2;
      const desired = center + Math.sin(this.time * this.cfg.sweepSpeed * 2) * range;
      this.yaw = dampAngle(this.yaw, desired, 2, dt);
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

  reset(): void {
    this.tracking = false;
    this.trackTimer = 0;
  }
}
