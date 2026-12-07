import * as THREE from 'three';
import type { TextureSet } from '../../rendering/ProceduralTextures';

/**
 * Terrain PBR material: vertex-colour painted snow / road / pad, world-space
 * snow detail and normal maps, plus a tri-planar rock layer blended in by the
 * per-vertex `aRock` weight on steep slopes.
 */
/** Shared time uniform for animated terrain effects (surf foam). */
export const TERRAIN_UNIFORMS = { uTime: { value: 0 }, uSparkle: { value: 1 }, uWindDir: { value: new THREE.Vector2(0.82, 0.57) } };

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
    shader.uniforms['uRockNormal'] = { value: textures.rockNormal };
    shader.uniforms['uTime'] = TERRAIN_UNIFORMS.uTime;
    shader.uniforms['uSparkle'] = TERRAIN_UNIFORMS.uSparkle;
    shader.uniforms['uWindDir'] = TERRAIN_UNIFORMS.uWindDir;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aRock;
        attribute vec2 aRoad;
        varying float vRock;
        varying vec2 vRoad;
        varying vec3 vTerrainPos;
        varying vec3 vTerrainNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTerrainNormal = normal;
        vRock = aRock;
        vRoad = aRoad;
        vTerrainPos = (modelMatrix * vec4(position, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uRockMap;
        uniform sampler2D uRockNormal;
        varying vec3 vTerrainNormal;
        uniform float uTime;
        uniform float uSparkle;
        uniform vec2 uWindDir;
        varying vec2 vRoad;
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
        float rockSnow = 0.0;
        if (vRock > 0.01) {
          vec3 tn = abs(normalize(vTerrainNormal));
          vec3 w = tn / (tn.x + tn.y + tn.z);
          vec3 rx = texture2D(uRockMap, vTerrainPos.zy * 0.045).rgb;
          vec3 rz = texture2D(uRockMap, vTerrainPos.xy * 0.045).rgb;
          vec3 ry = texture2D(uRockMap, vTerrainPos.xz * 0.03).rgb;
          vec3 rock = rx * w.x + rz * w.z + ry * w.y;
          // Cold, dark blue-grey granite.
          vec3 rockCol = rock * vec3(0.72, 0.8, 0.94) * 0.85;
          // Snow clings to upward-facing ledges and the brighter strata.
          float up = normalize(vTerrainNormal).y;
          rockSnow = smoothstep(0.78, 0.94, up + (rock.g - 0.28) * 0.6 + (tNoise(vTerrainPos.xz * 0.35) - 0.5) * 0.2);
          rockCol = mix(rockCol, vec3(0.8, 0.84, 0.9), rockSnow);
          diffuseColor.rgb = mix(diffuseColor.rgb, rockCol, vRock);
        }
        // Roads: compacted, icy tyre tracks per lane; brighter ploughed berms.
        float trackMask = 0.0;
        if (vRoad.y > 0.0 && vRoad.x < vRoad.y + 3.0) {
          float d = vRoad.x;
          float t1 = vRoad.y > 4.0 ? 1.3 : 0.95;
          float t2 = vRoad.y > 4.0 ? 3.15 : 99.0;
          float breakup = 0.55 + 0.45 * tNoise(vTerrainPos.xz * 0.9);
          trackMask = ((1.0 - smoothstep(0.1, 0.34, abs(d - t1))) + (1.0 - smoothstep(0.1, 0.34, abs(d - t2)))) * breakup;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.76, 0.84), clamp(trackMask, 0.0, 1.0) * 0.75);
          float berm = smoothstep(vRoad.y, vRoad.y + 0.6, d) * (1.0 - smoothstep(vRoad.y + 1.8, vRoad.y + 3.0, d));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.94), berm * 0.55);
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
        roughnessFactor = mix(roughnessFactor, 0.95, vRock * (1.0 - rockSnow));
        roughnessFactor = mix(roughnessFactor, 0.5, clamp(trackMask, 0.0, 1.0) * 0.6);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          // Second, rotated sample breaks up tiling; wind ripples (sastrugi)
          // run across the prevailing wind on open snow.
          vec2 ruv = mat2(0.8, -0.6, 0.6, 0.8) * vTerrainPos.xz * 0.031;
          vec3 n2 = texture2D(normalMap, ruv).xyz * 2.0 - 1.0;
          float open = (1.0 - vRock) * (1.0 - clamp(trackMask, 0.0, 1.0));
          float phase = dot(vTerrainPos.xz, uWindDir) * 3.4 + tNoise(vTerrainPos.xz * 0.12) * 9.0;
          float ripple = sin(phase) * 0.13 * open * smoothstep(-0.2, 0.6, tNoise(vTerrainPos.xz * 0.05));
          vec3 extra = vec3(n2.xy * 0.45 + uWindDir * ripple, 0.0);
          // Fractured rock relief on exposed faces (bare rock only, not its snow).
          vec3 rn = texture2D(uRockNormal, vTerrainPos.xz * 0.06 + vTerrainPos.y * 0.03).xyz * 2.0 - 1.0;
          extra.xy += rn.xy * 1.4 * vRock * (1.0 - rockSnow);
          normal = normalize(normal + tbn * extra);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          // Sparse ice-crystal glints that twinkle as the viewer moves.
          vec2 cell = floor(vTerrainPos.xz * 11.0);
          float g = fract(sin(dot(cell + floor(cameraPosition.xz * 0.7), vec2(12.9898, 78.233))) * 43758.5453);
          float glint = step(0.9975, g) * (1.0 - vRock) * (1.0 - clamp(trackMask, 0.0, 1.0));
          totalEmissiveRadiance += vec3(0.9, 0.95, 1.0) * glint * uSparkle * 0.9;
        }`,
      );
  };
  return mat;
}
