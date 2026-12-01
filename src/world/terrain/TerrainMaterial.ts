import * as THREE from 'three';
import type { TextureSet } from '../../rendering/ProceduralTextures';

/**
 * Terrain PBR material: vertex-colour painted snow / road / pad, world-space
 * snow detail and normal maps, plus a tri-planar rock layer blended in by the
 * per-vertex `aRock` weight on steep slopes.
 */
/** Shared time uniform for animated terrain effects (surf foam). */
export const TERRAIN_UNIFORMS = { uTime: { value: 0 } };

export function createTerrainMaterial(textures: TextureSet): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.snowDetail,
    normalMap: textures.snowNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.8,
    metalness: 0,
  });
  mat.name = 'terrain';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uRockMap'] = { value: textures.rockAlbedo };
    shader.uniforms['uTime'] = TERRAIN_UNIFORMS.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aRock;
        varying float vRock;
        varying vec3 vTerrainPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRock = aRock;
        vTerrainPos = (modelMatrix * vec4(position, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uRockMap;
        uniform float uTime;
        varying float vRock;
        float tHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float tNoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(tHash(i), tHash(i + vec2(1, 0)), f.x), mix(tHash(i + vec2(0, 1)), tHash(i + vec2(1, 1)), f.x), f.y);
        }
        varying vec3 vTerrainPos;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vRock > 0.01) {
          vec3 rx = texture2D(uRockMap, vTerrainPos.zy * 0.045).rgb;
          vec3 rz = texture2D(uRockMap, vTerrainPos.xy * 0.045).rgb;
          vec3 ry = texture2D(uRockMap, vTerrainPos.xz * 0.03).rgb;
          vec3 rock = (rx + rz) * 0.4 + ry * 0.2;
          // Snow settles on the upper parts of rock strata.
          float ledge = smoothstep(0.82, 0.98, rock.g * 2.4);
          vec3 rockCol = mix(rock * 1.1, vec3(0.78, 0.82, 0.88), ledge * 0.4);
          diffuseColor.rgb = mix(diffuseColor.rgb, rockCol, vRock);
        }
        // Surf and shore ice at the waterline, gently pulsing with the swell.
        {
          float swell = sin(uTime * 0.7 + vTerrainPos.x * 0.05 + vTerrainPos.z * 0.04) * 0.18;
          float band = 1.0 - smoothstep(0.0, 0.55, abs(vTerrainPos.y - 0.05 - swell));
          float broken = smoothstep(0.35, 0.75, tNoise(vTerrainPos.xz * 0.45 + vec2(uTime * 0.05, 0.0)));
          float foam = band * (0.45 + 0.55 * broken);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.87, 0.9), foam * 0.85);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.95, vRock);`,
      );
  };
  return mat;
}
