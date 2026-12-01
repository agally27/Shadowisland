import * as THREE from 'three';
import type { TextureSet } from '../../rendering/ProceduralTextures';

/**
 * Terrain PBR material: vertex-colour painted snow / road / pad, world-space
 * snow detail and normal maps, plus a tri-planar rock layer blended in by the
 * per-vertex `aRock` weight on steep slopes.
 */
export function createTerrainMaterial(textures: TextureSet): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.snowDetail,
    normalMap: textures.snowNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.8,
    metalness: 0,
  });
  mat.name = 'terrain';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uRockMap'] = { value: textures.rockAlbedo };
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
        varying float vRock;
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
          float ledge = smoothstep(0.52, 0.7, rock.g * 2.4);
          vec3 rockCol = mix(rock * 1.25, vec3(0.8, 0.84, 0.9), ledge * 0.55);
          diffuseColor.rgb = mix(diffuseColor.rgb, rockCol, vRock);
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
