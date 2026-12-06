import * as THREE from 'three';
import { makeTextureSet, textureKeys } from './textures.js';
import { S } from './config.js';

export const shared = { time: { value: 0 } };

// Materiais transparentes ficam numa malha separada (sem projetar sombra).
export const TRANSPARENT_KEYS = new Set(['water', 'glass']);
// plantas em X: malha separada sem sombra projetada (senão a sombra sai quadrada)
export const PLANT_KEYS = new Set(['tallgrass', 'flower_red', 'flower_yellow', 'torch', 'dead_bush', 'wheat0', 'wheat1', 'wheat2', 'wheat3',
  'mushroom_red', 'mushroom_brown', 'flower_blue', 'flower_pink', 'flower_white']);

// Chanfro arredondado: perto de uma aresta convexa a normal gira até ~60° para fora,
// como uma quina de raio BEVEL (em blocos). aFc = posição na face, aEdge = quais arestas são expostas.
const BEVEL = Math.min(0.35, 0.14 / S).toFixed(3);
function bevel(shader, edgeDark) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      attribute vec4 aEdge; attribute vec2 aFc; attribute vec3 aTu; attribute vec3 aTv;
      varying vec4 vEdge; varying vec2 vFc; varying vec3 vTu; varying vec3 vTv;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vEdge = aEdge; vFc = aFc; vTu = aTu; vTv = aTv;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec4 vEdge; varying vec2 vFc; varying vec3 vTu; varying vec3 vTv;
      vec4 bevelK() {
        vec4 d = vec4(1.0 - vFc.x, vFc.x, 1.0 - vFc.y, vFc.y);
        vec4 k = clamp(1.0 - d / ${BEVEL}, 0.0, 1.0);
        return vEdge * k;  // perfil de quarto de círculo (curvatura distribuída por toda a quina)
      }`)
    .replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec4 bk = bevelK();
        float kb = max(max(bk.x, bk.y), max(bk.z, bk.w));
        diffuseColor.rgb *= 1.0 - 0.16 * kb * kb;
        ${edgeDark > 0 ? `vec2 fe = min(fract(vMapUv), 1.0 - fract(vMapUv));
        diffuseColor.rgb *= mix(${(1 - edgeDark).toFixed(2)}, 1.0, smoothstep(0.0, 0.045, min(fe.x, fe.y)));` : ''}
      }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec4 bk = bevelK();
        vec3 off = vTu * (bk.x - bk.y) + vTv * (bk.z - bk.w);
        float m = min(length(off), 0.96);
        if (m > 0.0) {
          vec3 o = normalize((viewMatrix * vec4(off, 0.0)).xyz);
          normal = normalize(normal * sqrt(1.0 - m * m) + o * m);
        }
      }`);
}

export function createMaterials(renderer) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const keys = textureKeys();
  const list = [];
  const index = {};
  for (const key of keys) {
    const tex = makeTextureSet(key, aniso);
    let mat;
    if (key === 'water') {
      mat = new THREE.MeshStandardMaterial({
        map: tex.map, normalMap: tex.normalMap, normalScale: new THREE.Vector2(0.6, 0.6),
        roughness: 0.03, metalness: 0.0, transparent: true, opacity: 0.88,
        color: 0xffffff, depthWrite: false, side: THREE.DoubleSide,
      });
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = shared.time;
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uTime;')
          .replace('#include <normal_fragment_maps>', `
            vec3 n1 = texture2D(normalMap, vNormalMapUv * 0.5 + vec2(uTime * 0.02, uTime * 0.013)).xyz * 2.0 - 1.0;
            vec3 n2 = texture2D(normalMap, vNormalMapUv * 0.9 + vec2(-uTime * 0.017, uTime * 0.021)).xyz * 2.0 - 1.0;
            vec3 mapN = normalize(vec3((n1.xy + n2.xy) * normalScale, 1.0));
            normal = normalize(tbn * mapN);
          `);
      };
      // garante que o shader tenha vNormalMapUv/tbn
    } else if (key === 'glass') {
      mat = new THREE.MeshStandardMaterial({
        map: tex.map, normalMap: tex.normalMap, roughnessMap: tex.roughnessMap,
        roughness: 1, metalness: 0, transparent: true, depthWrite: false, vertexColors: true,
      });
    } else {
      mat = new THREE.MeshStandardMaterial({
        map: tex.map, normalMap: tex.normalMap, roughnessMap: tex.roughnessMap,
        roughness: 1, metalness: 0, vertexColors: true,
      });
      // contorno sutil em cada bloco (o UV inteiro marca as arestas): dá leitura de "cubo"
      // contorno sutil entre blocos de construção + bordas arredondadas nas arestas expostas
      const EDGE = { planks: 0.22, cobble: 0.16, brick: 0.18, log_side: 0.12, log_top: 0.18, stone: 0.08 }[key] ?? 0;
      if (key !== 'leaves' && !PLANT_KEYS.has(key)) {
        mat.onBeforeCompile = (shader) => bevel(shader, EDGE);
        mat.customProgramCacheKey = () => 'bevel-' + EDGE;
      }
      if (PLANT_KEYS.has(key)) {
        mat.alphaTest = 0.5;
        mat.side = THREE.DoubleSide;
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uTime = shared.time;
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nuniform float uTime;')
            .replace('#include <begin_vertex>', `
              #include <begin_vertex>
              vec4 wp = modelMatrix * vec4(transformed, 1.0);
              float k = uv.y * uv.y;
              float sway = (sin(uTime * 2.1 + wp.x * 0.9 + wp.z * 0.7) * 0.10 + sin(uTime * 4.3 + wp.x * 2.1) * 0.03) * k;
              transformed.x += sway;
              transformed.z += sway * 0.7;
            `);
        };
      }
      // brilho: chama da tocha e fogo da fornalha acesa
      if (key === 'torch' || key === 'furnace_front_lit') {
        mat.emissiveMap = tex.map;
        mat.emissive = new THREE.Color(key === 'torch' ? 0xffc070 : 0xff9040);
        mat.emissiveIntensity = key === 'torch' ? 2.2 : 1.4;
        const prev = key === 'torch' ? null : mat.onBeforeCompile;
        mat.onBeforeCompile = (shader) => {
          if (prev) prev(shader);
          // só as partes "quentes" (vermelho alto, azul baixo) emitem luz
          shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
            vec4 emT = texture2D(emissiveMap, vEmissiveMapUv);
            totalEmissiveRadiance *= emT.rgb * smoothstep(0.45, 0.8, emT.r - emT.b * 0.6);
          `);
        };
        mat.customProgramCacheKey = () => 'glow-' + key;
      }
      if (key === 'iron_block') mat.metalness = 0.75;
      if (key === 'gold_block') mat.metalness = 0.65;
      // luminária e rosto da abóbora iluminada: só as partes acesas brilham
      if (key === 'lamp' || key === 'pumpkin_face') {
        mat.emissiveMap = tex.map;
        mat.emissive = new THREE.Color(0xffc070);
        mat.emissiveIntensity = key === 'lamp' ? 1.6 : 1.8;
        const prev = mat.onBeforeCompile;
        const mask = key === 'lamp' ? 'smoothstep(0.45, 0.8, emT.r - emT.b * 0.6)' : 'smoothstep(0.62, 0.74, emT.g)';
        mat.onBeforeCompile = (shader) => {
          if (prev) prev(shader);
          shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
            vec4 emT = texture2D(emissiveMap, vEmissiveMapUv);
            totalEmissiveRadiance *= emT.rgb * ${mask};
          `);
        };
        mat.customProgramCacheKey = () => 'glow-' + key;
      }
      // cristal: as gemas brilham (só as partes azuladas)
      if (key === 'crystal_ore' || key === 'crystal_block') {
        mat.emissiveMap = tex.map;
        mat.emissive = new THREE.Color(0x60f0ff);
        mat.emissiveIntensity = key === 'crystal_ore' ? 1.6 : 0.9;
        const prev = mat.onBeforeCompile;
        mat.onBeforeCompile = (shader) => {
          if (prev) prev(shader);
          shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
            vec4 emT = texture2D(emissiveMap, vEmissiveMapUv);
            totalEmissiveRadiance *= emT.rgb * smoothstep(0.25, 0.55, emT.b - emT.r * 0.7);
          `);
        };
        mat.customProgramCacheKey = () => 'glow-' + key;
      }
      if (key === 'leaves') {
        mat.alphaTest = 0.5;
        mat.side = THREE.DoubleSide;
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uTime = shared.time;
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nuniform float uTime;')
            .replace('#include <begin_vertex>', `
              #include <begin_vertex>
              vec4 wp = modelMatrix * vec4(transformed, 1.0);
              float sway = sin(uTime * 1.7 + wp.x * 0.6 + wp.z * 0.45) * 0.04 + sin(uTime * 3.1 + wp.y * 1.3) * 0.015;
              transformed.x += sway;
              transformed.z += sway * 0.6;
            `);
        };
      }
    }
    mat.name = key;
    index[key] = list.length;
    list.push(mat);
  }
  return { list, index };
}
