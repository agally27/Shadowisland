import type * as THREE from 'three';

/** Global snow-cover uniforms shared by every snow-patched material. */
export const SNOW_COVER_UNIFORMS = {
  uSnowAmount: { value: 0.6 },
};

/**
 * Patches a standard material so upward-facing surfaces accumulate snow:
 * world-space geometric normal × patchy noise × global amount. Gives every
 * structure, vehicle and prop believable snow loading without hand-placed
 * geometry, and responds to weather via `SNOW_COVER_UNIFORMS`.
 */
export function applySnowCover(material: THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uSnowAmount'] = SNOW_COVER_UNIFORMS.uSnowAmount;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowPos;\nvarying vec3 vSnowNormal;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          mat4 snowModel = modelMatrix;
          #ifdef USE_INSTANCING
            snowModel = modelMatrix * instanceMatrix;
          #endif
          vSnowPos = (snowModel * vec4(transformed, 1.0)).xyz;
          vSnowNormal = normalize(mat3(snowModel) * objectNormal);
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uSnowAmount;
        varying vec3 vSnowPos;
        varying vec3 vSnowNormal;
        float snowHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float snowNoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(snowHash(i), snowHash(i + vec2(1.0, 0.0)), f.x), mix(snowHash(i + vec2(0.0, 1.0)), snowHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float snowUp = smoothstep(0.45, 0.85, normalize(vSnowNormal).y);
        float snowN = snowNoise(vSnowPos.xz * 1.9) * 0.45 + snowNoise(vSnowPos.xz * 0.37) * 0.55;
        float snowCover = snowUp * smoothstep(0.2, 0.55, snowN * 0.7 + uSnowAmount * 0.55);
        // Thin frost dusting on near-vertical faces, heavier lower down.
        snowCover = max(snowCover, (1.0 - abs(normalize(vSnowNormal).y)) * 0.08 * uSnowAmount * snowN);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.83, 0.86, 0.91), snowCover);`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.78, snowCover);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.0, snowCover);');
  };
  material.customProgramCacheKey = () => 'snowcover';
}
