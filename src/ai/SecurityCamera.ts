import * as THREE from 'three';
import type { CameraPlacement } from '../config/world/heliportLayout';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { MaterialLibrary } from '../rendering/MaterialLibrary';
import { VisionSensor, type VisionTarget } from './perception/Perception';

/**
 * Wall-mounted surveillance camera. Sweeps an arc; sustained sight of the
 * player fills a detection meter and raises the alarm at the last seen point.
 */
export class SecurityCamera {
  readonly id: string;
  readonly root = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly led: THREE.Mesh;
  private readonly ledOn: THREE.MeshStandardMaterial;
  private readonly ledIdle: THREE.MeshStandardMaterial;
  private readonly sensor: VisionSensor;
  private readonly eye = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private time = Math.random() * 5;
  private yaw: number;
  meter = 0;
  private cooldown = 0;

  constructor(
    private readonly cfg: CameraPlacement,
    zoneOrigin: THREE.Vector2,
    groundY: number,
    materials: MaterialLibrary,
    physics: PhysicsWorld,
  ) {
    this.id = cfg.id;
    this.root.position.set(zoneOrigin.x + cfg.x, groundY + cfg.height, zoneOrigin.y + cfg.z);
    this.root.userData['dynamic'] = true;
    this.yaw = -THREE.MathUtils.degToRad(cfg.sweepCenterDeg);
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, 0.08), materials.get('metalDark'));
    bracket.position.y = 0.15;
    this.root.add(bracket);
    this.root.add(this.pivot);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.42), materials.get('corrugatedWhite'));
    body.castShadow = true;
    this.pivot.add(body);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.5), materials.get('metalDark'));
    hood.position.set(0, 0.095, -0.03);
    this.pivot.add(hood);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10), materials.get('glass'));
    lens.rotation.x = Math.PI / 2;
    lens.position.z = -0.22;
    this.pivot.add(lens);
    this.ledIdle = new THREE.MeshStandardMaterial({ color: 0x102010, emissive: 0x30ff40, emissiveIntensity: 1.5 });
    this.ledOn = new THREE.MeshStandardMaterial({ color: 0x200000, emissive: 0xff2010, emissiveIntensity: 6 });
    this.led = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 4), this.ledIdle);
    this.led.position.set(0.06, 0.05, -0.2);
    this.pivot.add(this.led);
    this.sensor = new VisionSensor(physics, { range: 24, fovDeg: 52 });
  }

  /** Returns a world position when the alarm should be raised this frame. */
  update(dt: number, target: VisionTarget, rangeMultiplier: number): THREE.Vector3 | null {
    this.time += dt;
    const range = THREE.MathUtils.degToRad(this.cfg.sweepRangeDeg) / 2;
    if (this.meter <= 0.05) this.yaw = -THREE.MathUtils.degToRad(this.cfg.sweepCenterDeg) + Math.sin(this.time * 0.35) * range;
    this.pivot.rotation.set(0, 0, 0);
    this.pivot.rotateY(this.yaw);
    this.pivot.rotateX(-0.42);
    this.pivot.updateMatrixWorld();
    this.pivot.getWorldPosition(this.eye);
    this.dir.set(0, 0, -1).applyQuaternion(this.pivot.getWorldQuaternion(new THREE.Quaternion()));
    const r = this.sensor.evaluate(this.eye, this.dir, target, Math.max(0.7, rangeMultiplier));
    if (r.strength > 0) {
      this.meter = Math.min(1, this.meter + dt * (0.6 + r.strength * 1.4));
    } else {
      this.meter = Math.max(0, this.meter - dt * 0.35);
    }
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.led.material = this.meter > 0.05 ? this.ledOn : this.ledIdle;
    if (this.meter >= 1 && this.cooldown <= 0) {
      this.cooldown = 6;
      return target.position.clone();
    }
    return null;
  }

  reset(): void {
    this.meter = 0;
    this.cooldown = 0;
  }
}
