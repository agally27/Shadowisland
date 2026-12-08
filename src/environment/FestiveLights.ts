import * as THREE from 'three';
import type { GlowSource } from './LightGlows';
import type { SnowLampSource } from './SnowLighting';

/** A run of lights: corner points in the building's local space. */
export interface LightRun {
  points: ReadonlyArray<readonly [number, number, number]>;
  /** Droop between hooks (m); 0 for vertical / sloped runs. */
  sag?: number;
}

export interface DecoratedBuilding {
  /** Structure id in the world. */
  id: string;
  runs: readonly LightRun[];
}

/** Classic multicolour set: red, green, blue, amber, warm white. */
const PALETTE = [
  new THREE.Color(1.0, 0.07, 0.04),
  new THREE.Color(0.08, 1.0, 0.18),
  new THREE.Color(0.12, 0.3, 1.0),
  new THREE.Color(1.0, 0.5, 0.04),
  new THREE.Color(1.0, 0.82, 0.55),
];
const SPACING = 0.42;
const HOOK = 2.1;
const BRIGHT = 3.6;

/**
 * Christmas lights strung along buildings: small bulbs on a dark wire that
 * droops between hooks, in a red / green / blue / amber / white sequence.
 * Bulbs twinkle and a slow chase runs along each string; every bulb gets a
 * soft halo (LightGlows) that breathes with it, and a few of them light the
 * falling snow nearby. One instanced mesh and one line set for all of them.
 */
export class FestiveLights {
  readonly group = new THREE.Group();
  readonly glows: GlowSource[] = [];
  readonly snowLamps: SnowLampSource[] = [];
  private readonly bulbs: THREE.InstancedMesh;
  private readonly base: THREE.Color[] = [];
  private readonly phase: number[] = [];
  private readonly along: number[] = [];
  private readonly tmp = new THREE.Color();
  private level = 1;

  constructor(buildings: ReadonlyArray<{ root: THREE.Object3D; runs: readonly LightRun[] }>) {
    this.group.name = 'festive-lights';
    const positions: THREE.Vector3[] = [];
    const wire: number[] = [];
    let seq = 0;
    let stringPos = 0;
    for (const b of buildings) {
      b.root.updateMatrixWorld(true);
      for (const run of b.runs) {
        const pts = run.points.map(([x, y, z]) => b.root.localToWorld(new THREE.Vector3(x, y, z)));
        let prevWire: THREE.Vector3 | null = null;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i]!;
          const c = pts[i + 1]!;
          const len = a.distanceTo(c);
          const n = Math.max(1, Math.round(len / SPACING));
          const hooks = Math.max(1, Math.round(len / HOOK));
          for (let j = 0; j <= n; j++) {
            if (j === 0 && i > 0) continue; // shared corner
            const t = j / n;
            const p = a.clone().lerp(c, t);
            // Droop between hooks (parabola per span).
            const u = (t * hooks) % 1;
            p.y -= (run.sag ?? 0) * 4 * u * (1 - u);
            if (prevWire) wire.push(prevWire.x, prevWire.y, prevWire.z, p.x, p.y, p.z);
            prevWire = p.clone();
            positions.push(p.clone().setY(p.y - 0.06));
            this.base.push(PALETTE[seq % PALETTE.length]!);
            this.phase.push(Math.random() * Math.PI * 2);
            this.along.push(stringPos);
            seq++;
            stringPos += SPACING;
          }
        }
        // Light the snow at the middle of each long run.
        if (pts.length >= 2) {
          const mid = pts[0]!.clone().lerp(pts[pts.length - 1]!, 0.5);
          if (pts[0]!.distanceTo(pts[pts.length - 1]!) > 6) {
            this.snowLamps.push({ position: mid, radius: 4.5, color: PALETTE[this.snowLamps.length % 4]!.clone().multiplyScalar(0.9) });
          }
        }
      }
    }

    const geo = new THREE.SphereGeometry(0.055, 8, 6);
    geo.scale(1, 1.35, 1);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true });
    this.bulbs = new THREE.InstancedMesh(geo, mat, Math.max(1, positions.length));
    this.bulbs.count = positions.length;
    this.bulbs.name = 'festive-bulbs';
    const m = new THREE.Matrix4();
    positions.forEach((p, i) => {
      this.bulbs.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z));
      this.bulbs.setColorAt(i, this.base[i]!);
      this.glows.push({ position: p, color: this.base[i]!.clone().multiplyScalar(0.8), size: 0.75, dynamicColor: true });
    });
    this.bulbs.instanceMatrix.needsUpdate = true;
    this.bulbs.computeBoundingSphere();
    this.group.add(this.bulbs);

    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    const wires = new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x14201a }));
    wires.name = 'festive-wire';
    this.group.add(wires);
  }

  get count(): number {
    return this.bulbs.count;
  }

  /** 1 at night (glowing), ~0 in daylight (unlit coloured glass). */
  /** Current brightness level (0 = off). */
  get lightLevel(): number {
    return this.level;
  }

  setLevel(level: number): void {
    this.level = level;
  }

  update(time: number): void {
    const on = this.level;
    for (let i = 0; i < this.bulbs.count; i++) {
      // Gentle twinkle plus a slow wave chasing along the strings.
      const tw = 0.72 + 0.28 * Math.sin(time * 2.3 + this.phase[i]!);
      const chase = 0.65 + 0.35 * Math.max(0, Math.sin(this.along[i]! * 0.9 - time * 2.4));
      const k = on > 0.01 ? BRIGHT * tw * chase * on : 0.35;
      this.tmp.copy(this.base[i]!).multiplyScalar(k);
      this.bulbs.setColorAt(i, this.tmp);
      this.glows[i]!.color.copy(this.base[i]!).multiplyScalar(0.9 * tw * chase * on);
    }
    if (this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true;
  }
}

/** Which buildings get lights, in each building's local space. */
export const FESTIVE_BUILDINGS: readonly DecoratedBuilding[] = [
  {
    // Command post (barracks prefab, 16 × 9): both eaves and the gable ends.
    id: 'command-post',
    runs: [
      { points: [[-8.4, 3.5, 5.3], [8.4, 3.5, 5.3]], sag: 0.16 },
      { points: [[8.5, 3.5, 5.3], [8.5, 4.4, 0], [8.5, 3.5, -5.3]] },
      { points: [[8.4, 3.5, -5.3], [-8.4, 3.5, -5.3]], sag: 0.16 },
      { points: [[-8.5, 3.5, -5.3], [-8.5, 4.4, 0], [-8.5, 3.5, 5.3]] },
    ],
  },
  {
    // Headquarters (26 × 13): roof parapet outline, front corners, lobby canopy.
    id: 'hq',
    runs: [
      { points: [[-13.2, 8.45, 6.75], [13.2, 8.45, 6.75]], sag: 0.2 },
      { points: [[13.3, 8.45, 6.7], [13.3, 8.45, -6.7]], sag: 0.2 },
      { points: [[-13.3, 8.45, -6.7], [-13.3, 8.45, 6.7]], sag: 0.2 },
      { points: [[13.3, 8.3, 6.75], [13.3, 0.7, 6.75]] },
      { points: [[-13.3, 8.3, 6.75], [-13.3, 0.7, 6.75]] },
      { points: [[-3.6, 3.5, 6.62], [3.6, 3.5, 6.62]], sag: 0.12 },
    ],
  },
];
