import * as THREE from 'three';

const PER_EMITTER = 22;

export interface SteamEmitter {
  position: THREE.Vector3;
  /** 'steam' (white, fast-fading) or 'smoke' (grey, slow, chimney). */
  kind: 'steam' | 'smoke';
}

/**
 * Steam and smoke from vents, valves, exhausts and chimneys. One instanced
 * billboard mesh for every emitter; each particle's age, rise, spread and
 * wind drift are computed in the vertex shader from time (no CPU work).
 */
export class SteamSystem {
  readonly mesh: THREE.InstancedMesh;
  private readonly uniforms = {
    uTime: { value: 0 },
    uWind: { value: new THREE.Vector2(1, 0.5) },
    uLight: { value: new THREE.Color(0xdfe6ee) },
  };

  constructor(emitters: readonly SteamEmitter[]) {
    const count = Math.max(1, emitters.length * PER_EMITTER);
    const geo = new THREE.PlaneGeometry(1, 1);
    const origin = new Float32Array(count * 4);
    const seed = new Float32Array(count);
    emitters.forEach((e, ei) => {
      for (let i = 0; i < PER_EMITTER; i++) {
        const k = ei * PER_EMITTER + i;
        origin.set([e.position.x, e.position.y, e.position.z, e.kind === 'smoke' ? 1 : 0], k * 4);
        seed[k] = i / PER_EMITTER + Math.random() * 0.02;
      }
    });
    geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(origin, 4));
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aOrigin;
        attribute float aSeed;
        uniform float uTime;
        uniform vec2 uWind;
        varying vec2 vUv;
        varying float vAlpha;
        varying float vSmoke;
        void main() {
          vUv = uv;
          float smoke = aOrigin.w;
          float life = mix(2.4, 7.0, smoke);
          float t = fract(uTime / life + aSeed);
          float jitter = fract(sin(aSeed * 91.7) * 43758.5);
          vec3 p = aOrigin.xyz;
          p.y += t * mix(2.2, 6.5, smoke) + t * t * 0.8;
          p.xz += uWind * t * t * mix(1.2, 3.5, smoke) + (vec2(jitter, fract(jitter * 7.3)) - 0.5) * t * 0.8;
          float size = mix(0.25, 0.8, smoke) + t * mix(1.6, 3.6, smoke);
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 world = p + (right * position.x + up * position.y) * size;
          vAlpha = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.45, 1.0, t)) * mix(0.42, 0.3, smoke);
          vSmoke = smoke;
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uLight;
        varying vec2 vUv;
        varying float vAlpha;
        varying float vSmoke;
        void main() {
          float r = length(vUv - 0.5) * 2.0;
          float a = (1.0 - smoothstep(0.2, 1.0, r)) * vAlpha;
          if (a < 0.005) discard;
          vec3 col = mix(uLight, uLight * 0.45, vSmoke);
          gl_FragColor = vec4(col, a);
          #include <colorspace_fragment>
        }
      `,
    });
    this.mesh = new THREE.InstancedMesh(geo, material, count);
    this.mesh.count = emitters.length * PER_EMITTER;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.name = 'steam';
  }

  setLight(color: THREE.Color): void {
    this.uniforms.uLight.value.copy(color);
  }

  update(time: number, wind: THREE.Vector2): void {
    this.uniforms.uTime.value = time;
    this.uniforms.uWind.value.copy(wind).multiplyScalar(0.4);
  }
}
