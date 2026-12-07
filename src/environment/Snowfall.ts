import * as THREE from 'three';
import { MAX_SNOW_BEAMS, MAX_SNOW_LAMPS, type SnowLighting } from './SnowLighting';
import type { WindSystem } from './WindSystem';

export const MAX_EDDIES = 6;

export interface SnowLayerOptions {
  /** Size of the camera-wrapped volume (m). */
  box?: THREE.Vector3;
  /** Flake size multiplier. */
  size?: number;
  /** Ground-hugging blowing snow instead of falling snow. */
  ground?: boolean;
  /** How strongly the layer follows the wind (multiplier on the wind vector). */
  windScale?: number;
  /** Extra visible fraction added at full gust strength. */
  gustDensity?: number;
  /** Shared lighting from searchlights and lamps (null = unlit). */
  lighting?: SnowLighting | null;
  /** Elongate flakes into motion streaks when they move fast on screen. */
  streaks?: boolean;
}

/** Heights sampled around the camera for the ground layer. */
const HEIGHT_RES = 24;
const HEIGHT_SPAN = 72;

/**
 * GPU-animated snow. Flakes live in a box that wraps around the camera. The
 * wind and fall displacement is integrated on the CPU (so changing wind and
 * gusts move flakes smoothly instead of jumping) and passed as one offset;
 * per-flake speed multipliers are multiples of 1/8 so the offset can wrap
 * without any visible jump. Per flake, the vertex shader adds flutter,
 * gust turbulence, eddies in the lee of structures, motion-streak sizing and
 * lighting from searchlight beams and lamps.
 */
export class Snowfall {
  readonly points: THREE.Points;
  private readonly material: THREE.ShaderMaterial;
  private readonly boxSize: THREE.Vector3;
  private readonly maxCount: number;
  private readonly offset = new THREE.Vector3();
  private readonly opts: Required<Omit<SnowLayerOptions, 'lighting' | 'box'>>;
  private baseIntensity = 1;
  private fall = 1.2;
  private heightTex: THREE.DataTexture | null = null;
  private heightOrigin = new THREE.Vector2(1e9, 1e9);
  private heightFn: ((x: number, z: number) => number) | null = null;

  constructor(count: number, options: SnowLayerOptions = {}) {
    this.boxSize = options.box ?? new THREE.Vector3(70, 36, 70);
    this.maxCount = count;
    this.opts = {
      size: options.size ?? 1,
      ground: options.ground ?? false,
      windScale: options.windScale ?? 1,
      gustDensity: options.gustDensity ?? 0.3,
      streaks: options.streaks ?? true,
    };
    const geo = new THREE.BufferGeometry();
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count * 4; i++) seeds[i] = Math.random();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

    const lit = options.lighting ?? null;
    const defines: Record<string, string | number> = { MAX_EDDIES };
    if (lit) {
      defines['SNOW_LIT'] = 1;
      defines['MAX_BEAMS'] = MAX_SNOW_BEAMS;
      defines['MAX_LAMPS'] = MAX_SNOW_LAMPS;
    }
    if (this.opts.ground) defines['GROUND_LAYER'] = 1;
    if (this.opts.streaks) defines['STREAKS'] = 1;
    if (this.opts.ground) {
      this.heightTex = new THREE.DataTexture(new Float32Array(HEIGHT_RES * HEIGHT_RES), HEIGHT_RES, HEIGHT_RES, THREE.RedFormat, THREE.FloatType);
      this.heightTex.minFilter = this.heightTex.magFilter = THREE.NearestFilter;
      this.heightTex.needsUpdate = true;
    }

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      defines,
      uniforms: {
        uTime: { value: 0 },
        uCamera: { value: new THREE.Vector3() },
        uBox: { value: this.boxSize },
        uOffset: { value: this.offset },
        uVel: { value: new THREE.Vector3() },
        uGust: { value: 0 },
        uIntensity: { value: 1 },
        uColor: { value: new THREE.Color(0xffffff) },
        uPixelRatio: { value: 1 },
        uViewport: { value: new THREE.Vector2(1, 1) },
        uFogColor: { value: new THREE.Color() },
        uFogDensity: { value: 0.002 },
        uSize: { value: this.opts.size },
        uBoost: { value: 1 },
        uEddies: { value: Array.from({ length: MAX_EDDIES }, () => new THREE.Vector4()) },
        uEddyCount: { value: 0 },
        uHeightMap: { value: this.heightTex },
        uHeightOrigin: { value: this.heightOrigin },
        ...(lit ? lit.uniforms : {}),
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime;
        uniform vec3 uCamera;
        uniform vec3 uBox;
        uniform vec3 uOffset;
        uniform vec3 uVel;
        uniform float uGust;
        uniform float uIntensity;
        uniform float uPixelRatio;
        uniform vec2 uViewport;
        uniform float uSize;
        uniform float uBoost;
        uniform vec4 uEddies[MAX_EDDIES];
        uniform int uEddyCount;
        #ifdef GROUND_LAYER
          uniform sampler2D uHeightMap;
          uniform vec2 uHeightOrigin;
        #endif
        #ifdef SNOW_LIT
          uniform vec4 uBeamPos[MAX_BEAMS];
          uniform vec3 uBeamDir[MAX_BEAMS];
          uniform int uBeamCount;
          uniform float uBeamLength;
          uniform float uBeamCosInner;
          uniform float uBeamCosOuter;
          uniform vec3 uBeamColor;
          uniform vec4 uLampPos[MAX_LAMPS];
          uniform vec3 uLampColor[MAX_LAMPS];
          uniform int uLampCount;
        #endif
        varying float vAlpha;
        varying float vDepth;
        varying vec3 vLight;
        varying vec2 vStreakDir;
        varying float vStretch;

        #ifdef GROUND_LAYER
        float groundAt(vec2 xz) {
          vec2 g = (xz - uHeightOrigin) / ${(HEIGHT_SPAN / (HEIGHT_RES - 1)).toFixed(4)};
          g = clamp(g, vec2(0.0), vec2(${HEIGHT_RES - 1}.0 - 0.001));
          vec2 i = floor(g);
          vec2 f = g - i;
          float r = 1.0 / ${HEIGHT_RES}.0;
          vec2 uv = (i + 0.5) * r;
          float a = texture2D(uHeightMap, uv).r;
          float b = texture2D(uHeightMap, uv + vec2(r, 0.0)).r;
          float c = texture2D(uHeightMap, uv + vec2(0.0, r)).r;
          float d = texture2D(uHeightMap, uv + vec2(r, r)).r;
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        #endif

        void main() {
          // Speed multipliers are multiples of 1/8 so the wrapped offset never jumps.
          float fallK = (5.0 + floor(aSeed.w * 7.0)) / 8.0;   // 0.625 .. 1.375
          float windK = (6.0 + floor(aSeed.y * 5.0)) / 8.0;   // 0.75 .. 1.25
          vec3 p = aSeed.xyz * uBox;
          p.xz += uOffset.xz * windK;
          #ifndef GROUND_LAYER
            p.y -= uOffset.y * fallK;
          #endif
          float ph = aSeed.x * 40.0;
          p.x += sin(uTime * (0.8 + aSeed.z) + ph) * 0.6;
          p.z += cos(uTime * (0.7 + aSeed.w) + aSeed.y * 40.0) * 0.6;
          vec3 origin = uCamera - uBox * 0.5;
          p = mod(p - origin, uBox) + origin;

          // Turbulence: a world-space swirl field that strengthens in gusts.
          float turbAmp = 0.25 + uGust * 1.5;
          p.x += sin(p.z * 0.23 + uTime * 1.3 + aSeed.x * 6.0) * turbAmp;
          p.z += cos(p.x * 0.19 + uTime * 1.1 + aSeed.y * 6.0) * turbAmp;
          p.y += (sin(p.x * 0.17 - uTime * 0.9) * 0.6 + sin(p.z * 0.13 + uTime * 0.7) * 0.4) * turbAmp * 0.6;

          // Eddies in the lee of structures: flakes curl and lift.
          for (int i = 0; i < MAX_EDDIES; i++) {
            if (i >= uEddyCount) break;
            vec4 e = uEddies[i];
            vec2 r = p.xz - e.xy;
            float f = exp(-dot(r, r) / (e.z * e.z)) * e.w;
            float s = sin(uTime * 1.6 + aSeed.z * 6.2832 + length(r) * 0.4);
            p.xz += vec2(-r.y, r.x) / e.z * f * s * 2.2;
            p.y += f * (0.6 + 0.9 * s);
          }

          #ifdef GROUND_LAYER
            // Blowing snow: hugs the ground, skipping and bouncing along it.
            float h = aSeed.z * aSeed.z * 1.6 + abs(sin(uTime * (2.0 + aSeed.w * 3.0) + ph)) * 0.25 * (0.5 + uGust);
            p.y = groundAt(p.xz) + 0.05 + h;
          #endif

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float depth = max(-mv.z, 0.05);
          // Magnified views (scope) show flakes larger, but not by the full zoom.
          float zoom = projectionMatrix[1][1] / 1.73;
          float size = (0.045 + aSeed.z * 0.05) * uSize * uBoost * uPixelRatio * 600.0 * pow(zoom, 0.3) / depth;
          size = clamp(size, 1.0, 20.0 * uPixelRatio);

          float stretch = 1.0;
          vec2 dir = vec2(1.0, 0.0);
          #ifdef STREAKS
            // Screen-space motion over a short exposure: fast flakes smear into streaks.
            vec3 vel = vec3(uVel.x * windK, -uVel.y * fallK, uVel.z * windK);
            vec4 c2 = projectionMatrix * modelViewMatrix * vec4(p - vel * 0.045, 1.0);
            if (c2.w > 0.1 && gl_Position.w > 0.1) {
              vec2 dpx = (gl_Position.xy / gl_Position.w - c2.xy / c2.w) * 0.5 * uViewport;
              float len = length(dpx);
              if (len > 0.001) dir = dpx / len;
              stretch = clamp(1.0 + len / size, 1.0, 4.0);
            }
          #endif
          float finalSize = min(size * stretch, 56.0 * uPixelRatio);
          gl_PointSize = finalSize;
          vStretch = max(1.0, finalSize / size);
          vStreakDir = dir;

          vec3 rel = abs(p - uCamera) / (uBox * 0.5);
          #ifdef GROUND_LAYER
            float edge = 1.0 - smoothstep(0.6, 1.0, max(rel.x, rel.z));
          #else
            float edge = 1.0 - smoothstep(0.75, 1.0, max(rel.x, max(rel.y, rel.z)));
          #endif
          // Out-of-focus flakes right at the lens (worse when magnified) fade out.
          float nearFade = 0.25 + clamp(zoom - 1.0, 0.0, 20.0) * 0.8;
          edge *= smoothstep(nearFade, nearFade * 2.5, depth);
          vAlpha = edge * step(fract(aSeed.w * 7.0), uIntensity) * (0.55 + aSeed.x * 0.45);
          vDepth = depth;

          vec3 light = vec3(0.0);
          #ifdef SNOW_LIT
            vec3 toCam = normalize(cameraPosition - p);
            for (int i = 0; i < MAX_BEAMS; i++) {
              if (i >= uBeamCount) break;
              vec3 v = p - uBeamPos[i].xyz;
              float t = dot(v, uBeamDir[i]);
              if (t > 0.0 && t < uBeamLength) {
                float cone = smoothstep(uBeamCosOuter, uBeamCosInner, t / max(length(v), 0.001));
                float fall = pow(1.0 - t / uBeamLength, 1.3);
                // Forward scattering: flakes flare when you look up the beam.
                float phase = 0.55 + 2.4 * pow(max(dot(uBeamDir[i], toCam), 0.0), 6.0);
                light += uBeamColor * (cone * fall * phase * uBeamPos[i].w);
              }
            }
            for (int i = 0; i < MAX_LAMPS; i++) {
              if (i >= uLampCount) break;
              float d = distance(p, uLampPos[i].xyz);
              float f = max(0.0, 1.0 - d / uLampPos[i].w);
              light += uLampColor[i] * (f * f);
            }
          #endif
          vLight = light;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying float vAlpha;
        varying float vDepth;
        varying vec3 vLight;
        varying vec2 vStreakDir;
        varying float vStretch;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          c.y = -c.y;
          float along = dot(c, vStreakDir);
          float across = dot(c, vec2(-vStreakDir.y, vStreakDir.x));
          float r = length(vec2(along, across * vStretch));
          // Streaks spread the same light over a longer smear.
          float a = (1.0 - smoothstep(0.1, 0.5, r)) * vAlpha / sqrt(max(vStretch, 1.0));
          if (a < 0.01) discard;
          float fog = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth * 40.0);
          a *= 1.0 - fog * 0.7;
          float lit = dot(vLight, vec3(0.3, 0.5, 0.2));
          a = min(1.0, a * (1.0 + min(lit, 2.0) * 0.7));
          vec3 col = mix(uColor, uFogColor, fog * 0.6) + vLight * (1.0 - fog * 0.5);
          gl_FragColor = vec4(col, a);
          #include <colorspace_fragment>
        }
      `,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.name = this.opts.ground ? 'blowing-snow' : 'snowfall';
    this.points.renderOrder = 10;
  }

  get capacity(): number {
    return this.maxCount;
  }

  /** Terrain height lookup for the ground layer. */
  setGround(fn: (x: number, z: number) => number): void {
    this.heightFn = fn;
    this.heightOrigin.set(1e9, 1e9);
  }

  /** intensity: fraction of flakes visible (above 1: bigger, wetter flakes). */
  configure(opts: { intensity: number; fall: number; color: THREE.Color; pixelRatio: number }): void {
    const u = this.material.uniforms;
    this.baseIntensity = opts.intensity;
    u['uBoost']!.value = 1 + Math.max(0, opts.intensity - 1) * 0.3;
    this.fall = opts.fall;
    (u['uColor']!.value as THREE.Color).copy(opts.color);
    u['uPixelRatio']!.value = opts.pixelRatio;
    this.applyIntensity(0);
  }

  private applyIntensity(gust: number): void {
    const v = THREE.MathUtils.clamp(this.baseIntensity + gust * this.opts.gustDensity, 0, 1);
    this.material.uniforms['uIntensity']!.value = v;
    this.points.visible = v > 0.01 && (!this.opts.ground || this.heightFn !== null);
  }

  setFog(color: THREE.Color, density: number): void {
    (this.material.uniforms['uFogColor']!.value as THREE.Color).copy(color);
    this.material.uniforms['uFogDensity']!.value = density;
  }

  /** Structures whose lee makes the snow eddy: xz centre (already offset downwind), radius, strength. */
  setEddies(eddies: readonly THREE.Vector4[]): void {
    const u = this.material.uniforms;
    const arr = u['uEddies']!.value as THREE.Vector4[];
    const n = Math.min(MAX_EDDIES, eddies.length);
    for (let i = 0; i < n; i++) arr[i]!.copy(eddies[i]!);
    u['uEddyCount']!.value = n;
  }

  update(time: number, dt: number, camera: THREE.Camera, wind: WindSystem, viewport: THREE.Vector2): void {
    const u = this.material.uniforms;
    const k = this.opts.windScale;
    const fall = this.fall * (1 + wind.gust * 0.15);
    const b = this.boxSize;
    // Integrate and wrap at 8× the box (multiples of 1/8 per flake → seamless).
    this.offset.x = (this.offset.x + wind.vector.x * k * dt) % (b.x * 8);
    this.offset.z = (this.offset.z + wind.vector.y * k * dt) % (b.z * 8);
    this.offset.y = (this.offset.y + fall * dt) % (b.y * 8);
    (u['uVel']!.value as THREE.Vector3).set(wind.vector.x * k, fall, wind.vector.y * k);
    u['uTime']!.value = time;
    u['uGust']!.value = wind.gust;
    (u['uViewport']!.value as THREE.Vector2).copy(viewport);
    (u['uCamera']!.value as THREE.Vector3).copy(camera.position);
    this.applyIntensity(wind.gust);
    if (this.heightTex && this.heightFn) this.refreshHeights(camera.position);
  }

  private refreshHeights(cam: THREE.Vector3): void {
    const ox = Math.round(cam.x / 6) * 6 - HEIGHT_SPAN / 2;
    const oz = Math.round(cam.z / 6) * 6 - HEIGHT_SPAN / 2;
    if (ox === this.heightOrigin.x && oz === this.heightOrigin.y) return;
    this.heightOrigin.set(ox, oz);
    const data = this.heightTex!.image.data as Float32Array;
    const step = HEIGHT_SPAN / (HEIGHT_RES - 1);
    for (let j = 0; j < HEIGHT_RES; j++) {
      for (let i = 0; i < HEIGHT_RES; i++) data[j * HEIGHT_RES + i] = this.heightFn!(ox + i * step, oz + j * step);
    }
    this.heightTex!.needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
    this.heightTex?.dispose();
  }
}
