import * as THREE from 'three';
import { clamp, damp } from '../utils/math';

export interface ViewModelState {
  /** Head-bob phase / amount from the first-person camera. */
  bobPhase: number;
  bobAmount: number;
  /** Mouse movement this frame (pixels): the weapon lags behind the look. */
  lookDx: number;
  lookDy: number;
  running: boolean;
  crouched: boolean;
  /** Bolt being cycled (0..1 of the cycle remaining). */
  cycling: number;
  reloading: boolean;
}

/** Cylinder between two points (arms, barrels). */
function rod(radiusA: number, radiusB: number, a: THREE.Vector3, b: THREE.Vector3, mat: THREE.Material, segments = 10): THREE.Mesh {
  const len = a.distanceTo(b);
  const geo = new THREE.CylinderGeometry(radiusB, radiusA, len, segments);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return mesh;
}

function box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, rx = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.x = rx;
  return m;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * First-person weapon: a procedural suppressed bolt-action rifle with a
 * winter wrap, held in gloved hands with white-camo sleeves. It is parented
 * to the camera, so it renders in camera space. It lags behind mouse look,
 * bobs in step with the head, drops and turns while running, kicks on each
 * shot, rolls as the bolt is worked, and dips for a reload.
 */
export class WeaponViewModel {
  readonly root = new THREE.Group();
  private readonly rifle = new THREE.Group();
  private readonly bolt = new THREE.Group();
  private readonly flash: THREE.Mesh;
  private swayX = 0;
  private swayY = 0;
  private kick = 0;
  private flashTime = 0;
  private run = 0;
  private reload = 0;
  private time = 0;

  constructor() {
    this.root.name = 'weapon-viewmodel';
    const metal = new THREE.MeshStandardMaterial({ color: 0x4a4e52, roughness: 0.4, metalness: 0.55 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2c2f32, roughness: 0.55, metalness: 0.45 });
    const wrap = new THREE.MeshStandardMaterial({ color: 0xd8dcd8, roughness: 0.95 });
    const wrapShade = new THREE.MeshStandardMaterial({ color: 0xb4bab6, roughness: 0.95 });
    const glove = new THREE.MeshStandardMaterial({ color: 0x45463f, roughness: 0.9 });
    const sleeve = new THREE.MeshStandardMaterial({ color: 0xc9ceca, roughness: 1 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.1, metalness: 0.4, emissive: 0x0a1420 });
    const all = [metal, darkMetal, wrap, wrapShade, glove, sleeve, glass];
    // The viewmodel sits inside fog distance: keep it crisp.
    for (const m of all) {
      m.fog = false;
      // A little self-light so the rifle never reads as a black cut-out at night.
      if (m !== glass) m.emissive.copy(m.color).multiplyScalar(0.09);
    }

    const r = this.rifle;
    // Receiver, stock, grip, forend (wrapped in white tape).
    r.add(box(0.05, 0.06, 0.3, metal, 0, 0, -0.04));
    r.add(box(0.046, 0.1, 0.34, darkMetal, 0, -0.02, 0.27, 0.05));
    r.add(box(0.04, 0.03, 0.22, glove, 0, 0.035, 0.27)); // cheek pad
    r.add(box(0.034, 0.095, 0.045, darkMetal, 0, -0.07, 0.09, -0.35));
    r.add(box(0.03, 0.02, 0.08, darkMetal, 0, -0.04, 0.03)); // trigger guard
    r.add(box(0.056, 0.058, 0.3, wrap, 0, -0.004, -0.33));
    r.add(box(0.05, 0.012, 0.26, wrapShade, 0, -0.036, -0.33)); // forend underside
    r.add(box(0.03, 0.075, 0.075, darkMetal, 0, -0.06, -0.09)); // magazine
    // Barrel and suppressor.
    r.add(rod(0.011, 0.01, v(0, 0.008, -0.48), v(0, 0.008, -0.66), metal));
    r.add(rod(0.021, 0.021, v(0, 0.008, -0.66), v(0, 0.008, -0.9), darkMetal, 14));
    // Scope: tube, objective bell, eyepiece, rings, turrets.
    r.add(rod(0.016, 0.016, v(0, 0.075, 0.06), v(0, 0.075, -0.2), darkMetal, 14));
    r.add(rod(0.016, 0.026, v(0, 0.075, -0.2), v(0, 0.075, -0.27), darkMetal, 14));
    r.add(rod(0.026, 0.026, v(0, 0.075, -0.27), v(0, 0.075, -0.3), darkMetal, 14));
    r.add(rod(0.022, 0.018, v(0, 0.075, 0.12), v(0, 0.075, 0.06), darkMetal, 14));
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.019, 16), glass);
    lens.position.set(0, 0.075, 0.121);
    r.add(lens);
    for (const z of [-0.12, 0.02]) r.add(box(0.03, 0.04, 0.02, metal, 0, 0.045, z));
    r.add(rod(0.012, 0.012, v(0, 0.09, -0.05), v(0, 0.105, -0.05), metal));
    r.add(rod(0.012, 0.012, v(0.016, 0.075, -0.05), v(0.032, 0.075, -0.05), metal));
    // Bolt handle (animated).
    this.bolt.position.set(0.025, 0.01, 0.06);
    this.bolt.add(rod(0.005, 0.005, v(0, 0, 0), v(0.045, -0.025, 0), metal));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), darkMetal);
    knob.position.set(0.048, -0.027, 0);
    this.bolt.add(knob);
    r.add(this.bolt);

    // Hands: right on the grip, left under the forend; sleeves run back out of view.
    r.add(box(0.05, 0.075, 0.09, glove, 0.006, -0.065, 0.1, -0.35));
    r.add(rod(0.012, 0.011, v(0, -0.02, 0.06), v(-0.003, -0.025, 0.015), glove)); // trigger finger
    r.add(rod(0.038, 0.045, v(0.02, -0.1, 0.14), v(0.1, -0.24, 0.42), sleeve));
    r.add(box(0.06, 0.05, 0.11, glove, -0.012, -0.045, -0.36));
    r.add(rod(0.036, 0.046, v(-0.02, -0.07, -0.32), v(-0.24, -0.28, 0.12), sleeve));

    // Faint muzzle flash (suppressed): brief, additive.
    this.flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    this.flash.position.set(0, 0.008, -0.93);
    r.add(this.flash);

    r.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = false;
        o.frustumCulled = false;
        o.renderOrder = 20;
      }
    });
    this.root.add(r);
    this.root.position.set(0.155, -0.155, -0.26);
    this.root.rotation.set(0.02, 0.035, -0.06);
    this.root.scale.setScalar(0.62);
    this.root.visible = false;
  }

  /** A shot was fired. */
  fire(): void {
    this.kick = 1;
    this.flashTime = 0.05;
  }

  update(dt: number, s: ViewModelState): void {
    this.time += dt;
    // Look lag: the rifle trails the view and springs back.
    this.swayX = clamp(damp(this.swayX, 0, 7, dt) - s.lookDx * 0.00018, -0.05, 0.05);
    this.swayY = clamp(damp(this.swayY, 0, 7, dt) + s.lookDy * 0.00018, -0.04, 0.04);
    this.kick = damp(this.kick, 0, 9, dt);
    this.run = damp(this.run, s.running ? 1 : 0, 6, dt);
    this.reload = damp(this.reload, s.reloading ? 1 : 0, 6, dt);

    const amt = s.bobAmount * (s.running ? 1.4 : 1);
    const bobX = Math.sin(s.bobPhase) * 0.012 * amt;
    const bobY = -Math.abs(Math.sin(s.bobPhase)) * 0.012 * amt;
    const idle = Math.sin(this.time * 1.4) * 0.002;

    const r = this.rifle;
    r.position.set(
      this.swayX + bobX - this.run * 0.05 - this.reload * 0.03,
      this.swayY + bobY + idle - this.run * 0.06 - this.reload * 0.09 + (s.crouched ? 0.01 : 0),
      this.kick * 0.075 + this.reload * 0.05,
    );
    const cycle = s.cycling > 0 ? Math.sin(Math.min(1, s.cycling) * Math.PI) : 0;
    r.rotation.set(
      this.kick * 0.13 - this.run * 0.32 + this.reload * 0.25 + this.swayY * 2,
      this.run * 0.65 + this.swayX * 3,
      cycle * 0.18 + this.reload * 0.55 + Math.sin(s.bobPhase) * 0.02 * amt,
    );
    // Bolt lifts and comes back during the cycle.
    this.bolt.rotation.z = cycle * 1.1;
    this.bolt.position.z = 0.06 + cycle * 0.07;

    this.flashTime = Math.max(0, this.flashTime - dt);
    const mat = this.flash.material as THREE.MeshBasicMaterial;
    mat.opacity = this.flashTime > 0 ? 0.7 : 0;
    this.flash.scale.setScalar(0.8 + Math.random() * 0.6);
  }
}
