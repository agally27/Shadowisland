import * as THREE from 'three';

export const MAX_SNOW_BEAMS = 6;
export const MAX_SNOW_LAMPS = 10;

export interface SnowBeamSource {
  readonly origin: THREE.Vector3;
  readonly direction: THREE.Vector3;
  /** 0..1 beam strength (0 = off). */
  readonly strength: number;
}

export interface SnowLampSource {
  readonly position: THREE.Vector3;
  /** Reach of the light on falling snow (m). */
  readonly radius: number;
  /** Linear colour × intensity. */
  readonly color: THREE.Color;
}

/**
 * Light sources that illuminate falling snow. The uniform objects are shared
 * by every snow layer's material, so one update per frame relights all
 * flakes. Lighting is evaluated per flake in the vertex shader: searchlight
 * cones (with a forward-scatter phase so flakes flare when you look up a
 * beam) and the nearest lamps as soft point lights.
 */
export class SnowLighting {
  readonly uniforms = {
    uBeamPos: { value: Array.from({ length: MAX_SNOW_BEAMS }, () => new THREE.Vector4()) },
    uBeamDir: { value: Array.from({ length: MAX_SNOW_BEAMS }, () => new THREE.Vector3(0, -1, 0)) },
    uBeamCount: { value: 0 },
    uBeamLength: { value: 75 },
    uBeamCosInner: { value: Math.cos(THREE.MathUtils.degToRad(4.5)) },
    uBeamCosOuter: { value: Math.cos(THREE.MathUtils.degToRad(10)) },
    uBeamColor: { value: new THREE.Color(1.0, 0.93, 0.8).multiplyScalar(2.4) },
    uLampPos: { value: Array.from({ length: MAX_SNOW_LAMPS }, () => new THREE.Vector4()) },
    uLampColor: { value: Array.from({ length: MAX_SNOW_LAMPS }, () => new THREE.Color()) },
    uLampCount: { value: 0 },
  };
  /** Global brightness of artificial light on snow (0 at day). */
  level = 1;
  maxLamps = MAX_SNOW_LAMPS;
  private beams: readonly SnowBeamSource[] = [];
  private lamps: readonly SnowLampSource[] = [];
  private readonly order: number[] = [];

  setSources(beams: readonly SnowBeamSource[], lamps: readonly SnowLampSource[]): void {
    this.beams = beams;
    this.lamps = lamps;
  }

  /** Set the beam geometry the snow should match (length, half-angle). */
  setBeamShape(length: number, halfAngle: number): void {
    this.uniforms.uBeamLength.value = length;
    this.uniforms.uBeamCosInner.value = Math.cos(halfAngle * 0.75);
    this.uniforms.uBeamCosOuter.value = Math.cos(halfAngle * 1.55);
  }

  update(camera: THREE.Vector3): void {
    const u = this.uniforms;
    let n = 0;
    if (this.level > 0.01) {
      for (const b of this.beams) {
        if (b.strength <= 0.01 || n >= MAX_SNOW_BEAMS) continue;
        u.uBeamPos.value[n]!.set(b.origin.x, b.origin.y, b.origin.z, b.strength * this.level);
        u.uBeamDir.value[n]!.copy(b.direction);
        n++;
      }
    }
    u.uBeamCount.value = n;

    let m = 0;
    if (this.level > 0.01 && this.maxLamps > 0) {
      // Nearest lamps to the camera: only those can light flakes in view.
      this.order.length = 0;
      for (let i = 0; i < this.lamps.length; i++) this.order.push(i);
      const d = (i: number) => this.lamps[i]!.position.distanceToSquared(camera);
      this.order.sort((a, b) => d(a) - d(b));
      for (const i of this.order) {
        if (m >= this.maxLamps) break;
        const l = this.lamps[i]!;
        u.uLampPos.value[m]!.set(l.position.x, l.position.y, l.position.z, l.radius);
        u.uLampColor.value[m]!.copy(l.color).multiplyScalar(this.level);
        m++;
      }
    }
    u.uLampCount.value = m;
  }
}
