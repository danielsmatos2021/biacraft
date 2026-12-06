import * as THREE from 'three';
import { Simplex, mulberry32 } from './noise.js';
import { B, BLOCKS } from './blocks.js';
import { TRANSPARENT_KEYS, PLANT_KEYS } from './materials.js';
import { S, m, WORLD_TYPE, SAVE_SUFFIX } from './config.js';
import { store } from './storage.js';
import { realMap, REAL_TYPES } from './realmap.js';
import { shapeBoxes, maskAt, FWD as TORCH_FWD } from './shapes.js';

export const CS = 16;          // tamanho do chunk em X/Z (em blocos)
export const CH = m(128);      // altura do mundo (em blocos)
export const SEA = m(40);      // nível do mar (em blocos)
// texturas que continuam de um bloco para o outro (UV em metros)
const PER_FACE_UV = new Set(['grass_side', 'snow_side', 'log_top', 'glass', 'table_top', 'table_side', 'table_front']);
const TREE_MARGIN = Math.ceil(3.2 / S) + 1;
const SLICE = CS * CS;

const idx = (x, y, z) => x + z * CS + y * SLICE;
const plantHash = (x, z, seed) => {
  let t = (x * 73856093 ^ z * 19349663 ^ seed) | 0;
  t = Math.imul(t ^ (t >>> 15), 2246822519);
  return ((t ^ (t >>> 13)) >>> 0) / 4294967296;
};
const key = (cx, cz) => cx + ',' + cz;

// Faces: normal, 4 cantos (CCW vistos de fora), uv
const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
const UVS = [[0, 0], [1, 0], [1, 1], [0, 1]];
// eixos da face: u vai do canto 0 ao 1, v do canto 0 ao 3
for (const f of FACES) {
  f.tu = [0, 1, 2].map((k) => f.c[1][k] - f.c[0][k]);
  f.tv = [0, 1, 2].map((k) => f.c[3][k] - f.c[0][k]);
}
const AO_CURVE = [0.42, 0.62, 0.82, 1.0];

// Pré-calcula, para cada face e canto, os 3 vizinhos usados no AO.
for (const f of FACES) {
  const axis = f.n.findIndex((v) => v !== 0);
  f.ao = f.c.map((corner) => {
    const t = [0, 1, 2].filter((a) => a !== axis);
    const s1 = [...f.n], s2 = [...f.n], cc = [...f.n];
    s1[t[0]] += corner[t[0]] * 2 - 1;
    s2[t[1]] += corner[t[1]] * 2 - 1;
    cc[t[0]] += corner[t[0]] * 2 - 1;
    cc[t[1]] += corner[t[1]] * 2 - 1;
    return [s1, s2, cc];
  });
}

class Chunk {
  constructor(cx, cz) {
    this.cx = cx; this.cz = cz;
    this.data = new Uint8Array(SLICE * CH);
    this.mesh = null;
    this.waterMesh = null;
    this.dirty = true;
  }
}

// quatro cantos de cada face de uma caixa, em sentido anti-horário visto de fora (ordem das faces: +X, -X, +Y, -Y, +Z, -Z)
const BOX_QUADS = [
  (x0, y0, z0, x1, y1, z1) => [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]],
  (x0, y0, z0, x1, y1, z1) => [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
  (x0, y0, z0, x1, y1, z1) => [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]],
  (x0, y0, z0, x1, y1, z1) => [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
  (x0, y0, z0, x1, y1, z1) => [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
  (x0, y0, z0, x1, y1, z1) => [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],
];

export class World {
  // multiplayer: os blocos alterados vêm do servidor (nada é salvo no navegador)
  constructor(scene, materials, seed = 20261130, multiplayer = false) {
    this.scene = scene;
    this.materials = materials;
    this.seed = seed;
    this.noise = new Simplex(seed);
    this.noise2 = new Simplex(seed + 1);
    this.noise3 = new Simplex(seed + 2);
    this.chunks = new Map();
    this.edits = new Map(); // chave do chunk -> Map(idx -> bloco)
    this.renderDistance = 8;
    this.multiplayer = multiplayer;
    if (!multiplayer) this.loadEdits();
  }

  // grava uma alteração mesmo que o chunk não esteja carregado (vinda do servidor)
  applyEdit(x, y, z, b) {
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
    if (this.chunks.has(key(cx, cz))) { this.setBlock(x, y, z, b); return; }
    const k = key(cx, cz);
    if (!this.edits.has(k)) this.edits.set(k, new Map());
    this.edits.get(k).set(idx(x - cx * CS, y, z - cz * CS), b);
  }

  isEdited(x, y, z) {
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
    const e = this.edits.get(key(cx, cz));
    return !!e && e.has(idx(x - cx * CS, y, z - cz * CS));
  }

  // ---------- Geração de terreno ----------
  // x, z em blocos; retorna altura em blocos (a forma do relevo é definida em metros)
  heightAt(x, z) {
    const X = x * S, Z = z * S;
    if (WORLD_TYPE === 'mixed') {
      // mistura suave das alturas de cada bioma
      let h = 0;
      for (const [k, w] of this.biomeWeights(X, Z)) if (w > 0) h += w * this.heightOf(k, X, Z);
      return Math.max(4, Math.min(CH - m(12), Math.floor(h / S)));
    }
    return Math.max(4, Math.min(CH - m(12), Math.floor(this.heightOf(WORLD_TYPE, X, Z) / S)));
  }

  // pesos dos biomas (mundo variado): deserto, planície, colinas, montanhas, em faixas largas de um ruído lento
  biomeWeights(X, Z) {
    const b = Math.max(-0.6, Math.min(0.62, this.noise.fbm2(X / 650 + 300, Z / 650 - 200, 3) * 1.7));
    const out = [['desert', -0.6], ['plains', -0.2], ['normal', 0.2], ['mountains', 0.62]].map(([k, c]) => [k, Math.max(0, 1 - Math.abs(b - c) / 0.4)]);
    const sum = out.reduce((a, [, w]) => a + w, 0) || 1;
    for (const o of out) o[1] /= sum;
    return out;
  }
  // bioma de uma coluna (em blocos)
  biomeAt(x, z) {
    if (WORLD_TYPE !== 'mixed') return WORLD_TYPE; // inclui os de relevo real (rio, cuiaba)
    let best = 'normal', bw = -1;
    for (const [k, w] of this.biomeWeights(x * S, z * S)) if (w > bw) { bw = w; best = k; }
    return best;
  }

  // altura (metros) de um tipo de relevo
  heightOf(type, X, Z) {
    // relevo real: altitude do mapa + um pouco de textura fina para o chão não ficar liso demais
    if (REAL_TYPES.has(type)) return realMap.height(X, Z) + (S < 1 ? this.noise3.fbm2(X / 9, Z / 9, 2) * 0.25 : 0);
    const n = this.noise;
    const cont = n.fbm2(X / 700, Z / 700, 4);
    const hills = n.fbm2(X / 160 + 100, Z / 160, 5);
    const detail = this.noise2.fbm2(X / 40, Z / 40, 3);
    const fine = S < 1 ? this.noise3.fbm2(X / 9, Z / 9, 2) * 0.6 : 0;
    let ridge = 1 - Math.abs(this.noise2.fbm2(X / 260, Z / 260, 5));
    ridge = ridge * ridge * ridge;
    const mMask = Math.min(1, Math.max(0, (this.noise3.fbm2(X / 900, Z / 900, 3) + 0.05) * 2.2));
    let h;
    if (type === 'plains') {
      // quase plano, ondulações suaves e alguns lagos
      const lake = Math.max(0, -cont - 0.3) * 30;
      h = 45.5 + hills * 2.5 + detail * 1 + fine * 0.6 - lake;
    } else if (type === 'desert') {
      // dunas alongadas e oásis raros
      const dune = 1 - Math.abs(this.noise2.fbm2(X / 70 + Z / 140, Z / 45, 3));
      const oasis = Math.max(0, -cont - 0.45) * 35;
      h = 44 + dune * dune * 6 + hills * 2 + fine * 0.5 - oasis;
    } else if (type === 'mountains') {
      const r2 = Math.pow(1 - Math.abs(this.noise.fbm2(X / 180 + 40, Z / 180, 5)), 2);
      h = 52 + cont * 14 + hills * 10 + detail * 3 + fine + ridge * 52 + r2 * 22;
    } else {
      h = 44 + cont * 26 + hills * 8 + detail * 2.5 + fine + ridge * mMask * 55;
    }
    return h;
  }

  // retorna altura do tronco em blocos (0 = sem árvore)
  treeAt(x, z, h) {
    const hm = h * S;
    const bt = this.biomeAt(x, z);
    if (REAL_TYPES.has(bt)) return this.rioTreeAt(x, z, hm);
    if (hm <= 41 || hm > 82 || bt === 'desert') return 0;
    const forest = this.noise3.fbm2(x * S / 120, z * S / 120, 2);
    // planície: bosques mais frequentes
    const base = bt === 'plains' ? 0.004 + Math.max(0, forest + 0.15) * 0.07 : 0.006 + Math.max(0, forest) * 0.06;
    const density = base * S * S * 1.4;
    const r = mulberry32((x * 73856093) ^ (z * 19349663) ^ this.seed)();
    if (r < density) return Math.round((3.5 + (r / density) * 3) / S);
    return 0;
  }

  // Rio: mata atlântica fechada nos morros, árvores esparsas nas baixadas, nada na areia
  rioTreeAt(x, z, hm) {
    if (hm <= 41) return 0;
    const X = x * S, Z = z * S;
    if (realMap.beach(X, Z)) return 0;
    if (realMap.buildingAt(X + S / 2, Z + S / 2) || realMap.roadAt(X + S / 2, Z + S / 2)) return 0; // nada de árvore em prédio ou rua
    const e = realMap.elev(X, Z), T = realMap.region.trees;
    const forest = this.noise3.fbm2(X / 60, Z / 60, 2);
    const base = e > T.hill ? T.dense + Math.max(0, forest + 0.3) * 0.06 : T.sparse + Math.max(0, forest) * T.patch;
    const density = base * S * S * 1.4;
    const r = mulberry32((x * 73856093) ^ (z * 19349663) ^ this.seed)();
    if (r < density) return Math.max(2, Math.round(((3.5 + (r / density) * 3) * T.size) / S));
    return 0;
  }

  generate(chunk) {
    const { cx, cz, data } = chunk;
    const ox = cx * CS, oz = cz * CS;
    const M = TREE_MARGIN, W = CS + 2 * M;
    const heights = new Int16Array(W * W);
    for (let z = -M; z < CS + M; z++) {
      for (let x = -M; x < CS + M; x++) {
        heights[(x + M) + (z + M) * W] = this.heightAt(ox + x, oz + z);
      }
    }
    const H = (x, z) => heights[(x + M) + (z + M) * W];
    // inclinação em metros por metro (independe do tamanho do bloco)
    const grad = (x, z) => Math.max(Math.abs(H(x + 1, z) - H(x - 1, z)), Math.abs(H(x, z + 1) - H(x, z - 1))) / 2;
    const fillerDepth = m(3.5);
    const caveTop = m(4);

    for (let z = 0; z < CS; z++) {
      for (let x = 0; x < CS; x++) {
        const wx = ox + x, wz = oz + z;
        const X = wx * S, Z = wz * S;
        const h = H(x, z);
        const slope = grad(x, z);
        const bt = this.biomeAt(wx, wz);
        const rio = REAL_TYPES.has(bt);
        // no Rio, areia só na beira da água (as baixadas são verdes) e não neva
        const beach = rio ? h <= SEA || (h <= SEA + m(1) && realMap.beach(X, Z)) : h <= SEA + (this.noise2.noise2(X / 20, Z / 20) > 0.1 ? m(1) : 0);
        const snowLine = rio ? CH : m(86 + this.noise2.noise2(X / 30, Z / 30) * 6);
        let top, filler;
        if (bt === 'desert' && h < snowLine) { top = B.SAND; filler = B.SAND; }
        else if (beach) { top = h < SEA - m(3) && this.noise3.noise2(X / 25, Z / 25) > 0.2 ? B.GRAVEL : B.SAND; filler = B.SAND; }
        else if (h >= snowLine) { top = slope > 1.5 ? B.STONE : B.SNOW; filler = B.STONE; }
        else if (slope > 2) { top = B.STONE; filler = B.STONE; }
        else { top = B.GRASS; filler = B.DIRT; }

        for (let y = 0; y <= h; y++) {
          let b;
          if (y === h) b = top;
          else if (y > h - fillerDepth) b = filler;
          else if (bt === 'desert' && y > h - fillerDepth * 2.5) b = B.SANDSTONE;
          else b = this.oreAt(wx, y, wz);
          // cavernas "espaguete"
          if (y > caveTop && y < h - caveTop) {
            const Y = y * S;
            const a = this.noise.noise3(X / 48, Y / 32, Z / 48);
            const c = this.noise2.noise3(X / 48, Y / 32, Z / 48);
            if (a * a + c * c < 0.011) b = B.AIR;
            // salões grandes no fundo
            else if (Y < 30 && this.noise3.noise3(X / 70, Y / 36, Z / 70) > 0.6 - Math.max(0, 14 - Y) * 0.01) b = B.AIR;
          }
          data[idx(x, y, z)] = b;
        }
        for (let y = h + 1; y <= SEA; y++) data[idx(x, y, z)] = B.WATER;
        // deserto: cactos e arbustos secos
        if (bt === 'desert' && top === B.SAND && h > SEA && h + 1 < CH) {
          const r = plantHash(wx, wz, this.seed + 9);
          if (r < 0.0035 * S * S * 4) {
            const ch = Math.max(1, Math.round((1.2 + plantHash(wz, wx, 4) * 1.4) / S));
            for (let k = 1; k <= ch && h + k < CH; k++) data[idx(x, h + k, z)] = B.CACTUS;
          } else if (r < 0.02 * Math.min(1, S * 2)) data[idx(x, h + 1, z)] = B.DEAD_BUSH;
        }
        // capim e flores sobre a grama (mais densos em manchas)
        if (top === B.GRASS && h + 1 < CH && data[idx(x, h, z)] === B.GRASS) {
          const meadow = this.noise3.noise2(X / 18 + 50, Z / 18) * 0.5 + 0.5;
          const r = plantHash(wx, wz, this.seed);
          const lush = bt === 'plains' ? 1.6 : 1;
          const pGrass = (0.06 + meadow * 0.32) * Math.min(1, S * 2) * lush;
          const fl = this.noise2.noise2(X / 9 - 30, Z / 9 + 70);
          // cada mancha de flores tem uma cor (o ruído lento escolhe qual)
          const kindN = this.noise.noise2(X / 23 + 11, Z / 23 - 7) * 0.5 + 0.5;
          const FLOWERS = [B.FLOWER_RED, B.FLOWER_YELLOW, B.FLOWER_BLUE, B.FLOWER_PINK, B.FLOWER_WHITE];
          const r2 = plantHash(wz, wx, this.seed + 3);
          if (fl > (bt === 'plains' ? 0.3 : 0.45) && r < 0.12 * Math.min(1, S * 2) * lush) data[idx(x, h + 1, z)] = FLOWERS[Math.min(4, Math.floor(kindN * 5 + (r2 - 0.5) * 0.8))] ?? B.FLOWER_RED;
          // abóboras e melancias: raras, em pequenos grupos
          else if (r2 < 0.0025 * S * S * 4 && this.noise3.noise2(X / 40, Z / 40) > 0.35) data[idx(x, h + 1, z)] = this.noise.noise2(X / 60, Z / 60) > 0 ? B.PUMPKIN : B.MELON;
          // cogumelos: na sombra da mata (onde há muitas árvores)
          else if (r2 > 0.994 - 0.004 * Math.min(1, S * 2) && this.noise3.fbm2(X / 120, Z / 120, 2) > 0.1) data[idx(x, h + 1, z)] = r2 > 0.997 ? B.MUSHROOM_RED : B.MUSHROOM_BROWN;
          else if (r < pGrass) data[idx(x, h + 1, z)] = B.TALL_GRASS;
        }
      }
    }

    if (REAL_TYPES.has(WORLD_TYPE) && realMap.roads) this.buildRoads(ox, oz, data, H);
    if (REAL_TYPES.has(WORLD_TYPE) && realMap.bld) this.buildCity(ox, oz, data, H, grad);

    // baú de tesouro num chão de caverna (um a cada ~5 chunks), com musgo em volta
    if (plantHash(cx * 7 + 1, cz * 13 + 5, this.seed + 77) < 0.2) {
      const tx = 2 + Math.floor(plantHash(cx, cz, this.seed + 78) * 12), tz = 2 + Math.floor(plantHash(cz, cx, this.seed + 79) * 12);
      const top = H(tx, tz) - caveTop;
      for (let y = m(5); y < top; y++) {
        if (data[idx(tx, y, tz)] !== B.AIR || !BLOCKS[data[idx(tx, y - 1, tz)]].opaque || data[idx(tx, y + 1, tz)] !== B.AIR) continue;
        data[idx(tx, y, tz)] = B.CHEST;
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
          const i = idx(tx + dx, y - 1, tz + dz);
          if (BLOCKS[data[i]].opaque && plantHash(tx + dx, tz + dz, this.seed + 80) < 0.7) data[i] = B.MOSSY_COBBLE;
        }
        break;
      }
    }

    // árvores (inclui árvores de colunas vizinhas que invadem o chunk)
    const hash3 = (x, y, z) => {
      let t = (x * 374761393 + y * 668265263 + z * 2147483647 + this.seed) | 0;
      t = Math.imul(t ^ (t >>> 13), 1274126177);
      return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
    };
    for (let tz = -M + 1; tz < CS + M - 1; tz++) {
      for (let tx = -M + 1; tx < CS + M - 1; tx++) {
        const h = H(tx, tz);
        const th = this.treeAt(ox + tx, oz + tz, h);
        if (!th) continue;
        if (grad(tx, tz) > 1) continue;
        const top = h + th;
        // copa elipsoidal irregular
        const R = (1.6 + hash3(ox + tx, 0, oz + tz) * 0.9) / S;
        const RV = R * 0.85;
        const cy = top - 0.6 / S;
        const ri = Math.ceil(R);
        for (let ly = Math.floor(cy - RV); ly <= Math.ceil(cy + RV); ly++) {
          if (ly < 0 || ly >= CH) continue;
          for (let lz = -ri; lz <= ri; lz++) {
            const z = tz + lz;
            if (z < 0 || z >= CS) continue;
            for (let lx = -ri; lx <= ri; lx++) {
              const x = tx + lx;
              if (x < 0 || x >= CS) continue;
              const d = (lx * lx + lz * lz) / (R * R) + ((ly - cy) * (ly - cy)) / (RV * RV);
              if (d > 1 - hash3(ox + x, ly, oz + z) * 0.35) continue;
              const i = idx(x, ly, z);
              if (data[i] === B.AIR) data[i] = B.LEAVES;
            }
          }
        }
        if (tx >= 0 && tx < CS && tz >= 0 && tz < CS) {
          if (data[idx(tx, h, tz)] === B.GRASS) data[idx(tx, h, tz)] = B.DIRT;
          for (let y = h + 1; y < top && y < CH; y++) data[idx(tx, y, tz)] = B.LOG;
        }
      }
    }

    if (REAL_TYPES.has(WORLD_TYPE) && realMap.statue) this.buildStatue(ox, oz, data);

    const e = this.edits.get(key(cx, cz));
    if (e) for (const [i, b] of e) data[i] = b;
  }

  // Ruas reais (OpenStreetMap): trocam o bloco de cima do chão pelo asfalto/calçada (prédio ganha da rua) e
  // aplainam o chão (sem a textura fina do relevo). Pontes: tabuleiro na altura do mapa, com mureta e pilares.
  buildRoads(ox, oz, data, H) {
    const W = CS + 4, code = new Int32Array(W * W);
    for (let z = -2; z < CS + 2; z++) for (let x = -2; x < CS + 2; x++) code[x + 2 + (z + 2) * W] = realMap.roadAt((ox + x + 0.5) * S, (oz + z + 0.5) * S);
    const at = (x, z) => code[x + 2 + (z + 2) * W];
    const C = B.CONCRETE_C, ASPHALT = C + 10;
    // material por classe: 1-6 ruas (asfalto), 7 serviço, 8 calçadão/praça, 9 trilha/calçada, 10 trilho, 11 estrada de terra
    const MAT = [0, ASPHALT, ASPHALT, ASPHALT, ASPHALT, ASPHALT, ASPHALT, B.SMOOTH_STONE, B.STONE_BRICK, B.SANDSTONE, B.GRAVEL, B.DIRT];
    const PIL = Math.max(2, Math.round(4 / S)); // distância entre pilares das pontes
    const lo = 4, hi = CH - m(12);
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const c = at(x, z);
      if (!c) continue;
      const wx = ox + x, wz = oz + z, X = wx * S, Z = wz * S;
      if (realMap.buildingAt(X + S / 2, Z + S / 2)) continue; // prédio ganha
      const cls = c & 15, h = H(x, z);
      const g = Math.max(lo, Math.min(hi, Math.floor(realMap.height(X, Z) / S)));
      if (c & 16) {
        // ponte: altura do tabuleiro (m reais acima do nível da água) → blocos
        const deck = Math.min(CH - 3, Math.floor((40.5 + ((c >> 8) * (realMap.roads.deckStep || 0.5)) / realMap.vscale) / S));
        if (deck > h + 1) {
          data[idx(x, deck, z)] = cls <= 7 ? ASPHALT : MAT[cls];
          data[idx(x, deck - 1, z)] = B.SMOOTH_STONE;
          if (!at(x - 1, z) || !at(x + 1, z) || !at(x, z - 1) || !at(x, z + 1)) data[idx(x, deck + 1, z)] = B.FENCE + 2; // mureta
          else if (data[idx(x, deck + 1, z)] === B.LEAVES) data[idx(x, deck + 1, z)] = B.AIR;
          if (wx % PIL === 0 && wz % PIL === 0) for (let y = Math.max(1, h); y < deck - 1; y++) data[idx(x, y, z)] = B.STONE_BRICK; // pilar
          continue;
        }
      }
      if (h <= SEA || g <= SEA) continue; // rua comum não vai para dentro da água
      // chão aplainado na altura lisa do mapa
      for (let y = g + 1; y <= h + 1 && y < CH; y++) if (y <= h || !BLOCKS[data[idx(x, y, z)]].solid) data[idx(x, y, z)] = B.AIR;
      for (let y = h + 1; y < g; y++) data[idx(x, y, z)] = B.DIRT;
      let b = MAT[cls] || ASPHALT;
      if (cls <= 6) {
        // calçada na borda das ruas largas (pelo menos 3 células) e faixa tracejada no meio das avenidas
        let side = false;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!at(x + dx, z + dz) && at(x - dx, z - dz) && at(x - 2 * dx, z - 2 * dz)) side = true;
        if (side) b = C;
        else if (c & 32 && ((wx + wz) >> (S < 1 ? 2 : 1)) & 1) b = cls <= 2 ? C : C + 3;
      }
      data[idx(x, g, z)] = b;
      // capim/flor que ficou em cima da rua
      const up = data[idx(x, g + 1, z)];
      if (up !== B.AIR && !BLOCKS[up].solid) data[idx(x, g + 1, z)] = B.AIR;
    }
  }

  // Prédios reais (OpenStreetMap) sobre o relevo. A altura é exagerada pela escala de cada região
  // para a cidade não parecer de brinquedo, sem passar dos morros.
  // Nada de prédio na água, na areia da praia nem em encosta íngreme.
  // Detalhes: a distância até a parede de fora (d) desenha telhado de quatro águas nas casas, platibanda,
  // casa de máquinas e caixa d'água nos prédios, recuo no alto das torres de escritório e térreo de vidro.
  buildCity(ox, oz, data, H, grad) {
    const M = 6, W = CS + 2 * M, N = W * W;
    const raw = new Int32Array(N), code = new Int32Array(N);
    for (let z = -M; z < CS + M; z++) for (let x = -M; x < CS + M; x++) {
      const c = realMap.buildingAt((ox + x + 0.5) * S, (oz + z + 0.5) * S);
      if (!c) continue;
      const i = x + M + (z + M) * W;
      raw[i] = c;
      if (x < -1 || z < -1 || x > CS || z > CS) { code[i] = c; continue; }
      const h = H(x, z), X = (ox + x) * S, Z = (oz + z) * S;
      if (h <= SEA || grad(x, z) > 0.8 || (h <= SEA + m(1) && realMap.beach(X, Z))) continue;
      code[i] = c;
    }
    // distância (em blocos, até M) de cada célula de prédio até a parede de fora
    const dist = new Uint8Array(N);
    for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
      const i = x + z * W, c = code[i];
      if (!c) continue;
      const edge = (x > 0 && code[i - 1] !== c) || (x < W - 1 && code[i + 1] !== c) || (z > 0 && code[i - W] !== c) || (z < W - 1 && code[i + W] !== c);
      dist[i] = edge ? 0 : M;
    }
    for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
      const i = x + z * W, c = code[i];
      if (!c || !dist[i]) continue;
      if (x > 0 && code[i - 1] === c) dist[i] = Math.min(dist[i], dist[i - 1] + 1);
      if (z > 0 && code[i - W] === c) dist[i] = Math.min(dist[i], dist[i - W] + 1);
    }
    for (let z = W - 1; z >= 0; z--) for (let x = W - 1; x >= 0; x--) {
      const i = x + z * W, c = code[i];
      if (!c || !dist[i]) continue;
      if (x < W - 1 && code[i + 1] === c) dist[i] = Math.min(dist[i], dist[i + 1] + 1);
      if (z < W - 1 && code[i + W] === c) dist[i] = Math.min(dist[i], dist[i + W] + 1);
    }
    const P = Math.max(2, Math.round(1 / S)); // período das janelas (andar / coluna), em blocos
    const FLOOR = Math.max(3, Math.round(3 / S)); // altura de um andar, em blocos
    const C = B.CONCRETE_C, DARK = C + 10;
    // cores por estilo; a variação (0-7) escolhe a cor de cada prédio
    const TOWER = [C, B.MARBLE, B.SANDSTONE, C, B.SMOOTH_STONE, C + 6, C + 3, B.MARBLE];
    const HOUSE = [C + 3, C + 9, C + 6, C, C + 2, C + 4, B.SANDSTONE, C + 1];
    const OFFICE = [B.SMOOTH_STONE, B.IRON_BLOCK, C, B.SMOOTH_STONE, B.SANDSTONE, B.IRON_BLOCK, B.MARBLE, C];
    const put = (x, y, z, b) => { if (y >= 0 && y < CH) data[idx(x, y, z)] = b; };
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const i = x + M + (z + M) * W, c = code[i];
      if (!c) continue;
      const style = (c >> 8) & 7, v = (c >> 11) & 7, hReal = (c & 255) * 2;
      const wx = ox + x, wz = oz + z, h = H(x, z), d = dist[i];
      // o telhado fica plano (usa o relevo liso, sem a textura fina)
      const g = Math.floor(realMap.height(wx * S, wz * S) / S);
      let top = Math.min(CH - 2, Math.max(h + 2, g + Math.max(2, Math.round(realMap.bldHeight(hReal) / S))));
      const tall = top - g;
      // parede de fora: algum vizinho é de outro prédio (ou rua)
      let out = 0;
      if (code[i - 1] !== c) out++;
      if (code[i + 1] !== c) out++;
      if (code[i - W] !== c) out++;
      if (code[i + W] !== c) out++;
      // janela opaca escura (vidro de verdade mostraria a parede de dentro, da mesma cor, e sumiria)
      let wall, glass = DARK, roof = B.SMOOTH_STONE, trim = 0, dense = false, lobby = false, parapet = 0, hip = 0, machine = false;
      const hill = style <= 1 && realMap.elev(wx * S, wz * S) > realMap.region.hillHouses;
      if (style === 2) {
        wall = TOWER[v]; trim = wall === C ? B.SMOOTH_STONE : C; lobby = tall > 3 * FLOOR;
        parapet = wall; machine = tall > 4 * FLOOR;
      } else if (style === 3) {
        wall = OFFICE[v]; glass = v & 1 ? C + 7 : DARK; dense = true; roof = B.IRON_BLOCK; lobby = true;
        parapet = wall; machine = tall > 3 * FLOOR;
        // torre alta: os últimos andares recuam da fachada (bolo de noiva)
        if (tall > 12 * FLOOR && d < 2) top -= Math.round(tall * 0.12);
      } else if (style === 4) {
        wall = v < 4 ? B.SMOOTH_STONE : C; roof = v & 1 ? B.IRON_BLOCK : B.SMOOTH_STONE; glass = 0; parapet = wall;
      } else if (style === 5) {
        wall = v < 4 ? B.MARBLE : B.SANDSTONE; roof = B.ROOF; trim = B.STONE_BRICK;
        hip = Math.max(1, Math.round(3 / S)); // prédio público: telhado de telha
      } else if (style === 6) {
        wall = C; roof = C; glass = 0; parapet = C;
      } else if (hill) {
        // comunidades: tijolo aparente, laje com mureta e caixa d'água azul
        wall = v < 5 ? B.BRICK : HOUSE[v]; roof = v & 1 ? B.SMOOTH_STONE : B.BRICK; parapet = wall;
      } else {
        // casas coloridas com telhado de quatro águas (sobrados maiores ficam com laje e platibanda)
        wall = HOUSE[v];
        if (tall <= 3 * FLOOR) { roof = B.ROOF; hip = Math.max(1, Math.round(2 / S)); trim = B.MARBLE; }
        else { parapet = wall; trim = C; }
      }
      const along = ((wx + wz) % P + P) % P;
      const wallTop = hip ? top - 1 : top;
      for (let y = h; y <= wallTop; y++) {
        let b = wall;
        if (y === wallTop && !hip) b = roof;
        else if (out && out <= 2 && y > g) {
          const fy = y - g; // altura acima do chão
          const r = fy % P;
          if (lobby && fy <= FLOOR) {
            // térreo: vidraça com colunas
            b = along === 0 || fy === FLOOR ? (trim || wall) : DARK;
          } else if (trim && y === wallTop - (hip ? 0 : 1)) b = trim; // cornija embaixo do telhado
          else if (glass && (dense ? r !== 0 && along !== 0 : r === 1 && (along !== 0 || out === 2))) b = glass;
          else if (glass && trim && !dense && r === 0 && fy % FLOOR === 0) b = trim; // faixa entre os andares
          else if (dense && along === 0 && r !== 0) b = wall; // montantes da fachada de vidro
        }
        data[idx(x, y, z)] = b;
      }
      let high = wallTop;
      if (hip) {
        // telhado de quatro águas em degraus: sobe 1 bloco a cada bloco para dentro, até a cumeeira
        const rh = Math.min(d, hip);
        for (let y = wallTop + 1; y <= wallTop + 1 + rh && y < CH; y++) data[idx(x, y, z)] = roof;
        high = Math.min(CH - 1, wallTop + 1 + rh);
      } else if (parapet && top + 1 < CH && (d === 0 || code[i - 1 - W] !== c || code[i + 1 - W] !== c || code[i - 1 + W] !== c || code[i + 1 + W] !== c)) {
        data[idx(x, top + 1, z)] = parapet; high = top + 1; // platibanda (mureta em volta da laje)
      } else if (d >= 3) {
        const hh = plantHash(Math.floor(wx / 7), Math.floor(wz / 7), 991);
        if (machine) {
          // casa de máquinas no meio da laje e caixa d'água em cima
          const mh = Math.max(2, Math.round(2.5 / S));
          for (let k = 1; k <= mh; k++) put(x, top + k, z, d === 3 ? wall : B.SMOOTH_STONE);
          high = top + mh;
          if (d >= 4) { const th = Math.max(1, Math.round(1.5 / S)); for (let k = 1; k <= th; k++) put(x, high + k, z, B.IRON_BLOCK); high += th; }
        } else if (style === 4 && (wx & 3) === 0) {
          put(x, top, z, B.GLASS); // claraboias em faixas no galpão
        } else if (hill && d === 3 && hh < 0.5) {
          put(x, top + 1, z, C + 7); high = top + 1; // caixa d'água
        }
      }
      high = Math.min(high, CH - 1);
      // grama/capim que sobrou em cima do telhado
      if (high + 1 < CH && data[idx(x, high + 1, z)] !== B.AIR && !BLOCKS[data[idx(x, high + 1, z)]].solid) data[idx(x, high + 1, z)] = B.AIR;
    }
  }

  // estátua de braços abertos no alto do Corcovado (umas 3x maior que a escala do mapa, para ser vista de longe).
  // Olha para o leste (a baía); os braços ficam no eixo norte–sul.
  buildStatue(ox, oz, data) {
    const sx = Math.floor(realMap.statue.x / S), sz = Math.floor(realMap.statue.z / S);
    const R = Math.ceil(4 / S) + 1;
    if (sx + R < ox || sx - R >= ox + CS || sz + R < oz || sz - R >= oz + CS) return;
    const base = this.heightAt(sx, sz);
    const b = (v) => Math.round(v / S); // metros → blocos
    // caixa [x0..x1] × [y0..y1] × [z0..z1] em blocos, relativa ao centro (x, z) e ao chão (y)
    const box = (x0, x1, y0, y1, z0, z1, block) => {
      for (let y = base + y0; y <= base + y1; y++) {
        if (y < 0 || y >= CH) continue;
        for (let z = sz + z0; z <= sz + z1; z++) {
          if (z < oz || z >= oz + CS) continue;
          for (let x = sx + x0; x <= sx + x1; x++) {
            if (x < ox || x >= ox + CS) continue;
            data[idx(x - ox, y, z - oz)] = block;
          }
        }
      }
    };
    box(-b(1.5), b(1.5), -b(3), 0, -b(1.5), b(1.5), B.STONE_BRICK); // mirante
    box(-b(0.75), b(0.75), 1, b(1.5), -b(0.75), b(0.75), B.STONE_BRICK); // pedestal
    box(-b(0.5), b(0.5), b(1.5) + 1, b(3.5), -b(1), b(1), B.WOOL); // manto (mais largo embaixo)
    box(-b(0.5), b(0.5), b(3.5) + 1, b(6.5), -b(0.75), b(0.75), B.WOOL); // corpo
    box(-b(0.25), b(0.25), b(6) + 1, b(6.5), -b(3.5), b(3.5), B.WOOL); // braços abertos
    box(-b(0.25), b(0.25), b(6.5) + 1, b(7.25), -b(0.25), b(0.25), B.WOOL); // cabeça
  }

  // Veios de minério: em células de 3 m, algumas têm um aglomerado esférico de carvão ou ferro.
  oreAt(wx, y, wz) {
    const C = 3 / S;
    const gx = Math.floor(wx / C), gy = Math.floor(y / C), gz = Math.floor(wz / C);
    const h = plantHash(gx * 31 + gy * 7919, gz * 17 - gy * 131, this.seed + 5);
    let kind = 0, r = 0;
    if (h < 0.09) { kind = B.COAL_ORE; r = 0.55 + h * 7; }
    else if (h < 0.135 && y * S < 62) { kind = B.IRON_ORE; r = 0.45 + (h - 0.09) * 9; }
    else if (h < 0.15 && y * S < 26) { kind = B.CRYSTAL_ORE; r = 0.35 + (h - 0.135) * 12; }
    else if (h < 0.165 && y * S < 36) { kind = B.GOLD_ORE; r = 0.35 + (h - 0.15) * 12; } // ouro: raro e fundo
    if (!kind) return B.STONE;
    const ox = (gx + 0.2 + plantHash(gx, gz + gy, 1) * 0.6) * C, oy = (gy + 0.2 + plantHash(gz, gx - gy, 2) * 0.6) * C, oz = (gz + 0.2 + plantHash(gy, gx + gz, 3) * 0.6) * C;
    const d = Math.hypot(wx + 0.5 - ox, y + 0.5 - oy, wz + 0.5 - oz) * S;
    return d < r ? kind : B.STONE;
  }

  // ---------- Acesso a blocos ----------
  getChunk(cx, cz) { return this.chunks.get(key(cx, cz)); }

  getBlock(x, y, z) {
    if (y < 0) return B.STONE;
    if (y >= CH) return B.AIR;
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
    const c = this.chunks.get(key(cx, cz));
    if (!c) return B.AIR;
    return c.data[idx(x - cx * CS, y, z - cz * CS)];
  }

  // immediate = false: só marca o chunk para remalhar depois (usado pela física da água/areia)
  setBlock(x, y, z, b, immediate = true) {
    if (y < 0 || y >= CH || !BLOCKS[b]) return;
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
    const c = this.chunks.get(key(cx, cz));
    if (!c) return;
    const lx = x - cx * CS, lz = z - cz * CS;
    const i = idx(lx, y, lz);
    c.data[i] = b;
    const k = key(cx, cz);
    if (!this.edits.has(k)) this.edits.set(k, new Map());
    this.edits.get(k).set(i, b);
    this.scheduleSave();
    c.dirty = true;
    const touched = [c];
    const mark = (dx, dz) => { const n = this.getChunk(cx + dx, cz + dz); if (n) { n.dirty = true; touched.push(n); } };
    if (lx === 0) mark(-1, 0);
    if (lx === CS - 1) mark(1, 0);
    if (lz === 0) mark(0, -1);
    if (lz === CS - 1) mark(0, 1);
    if (lx === 0 && lz === 0) mark(-1, -1);
    if (lx === CS - 1 && lz === 0) mark(1, -1);
    if (lx === 0 && lz === CS - 1) mark(-1, 1);
    if (lx === CS - 1 && lz === CS - 1) mark(1, 1);
    // Remalha imediatamente para resposta instantânea
    if (immediate) for (const ch of touched) if (this.hasNeighbors(ch)) this.buildMesh(ch);
  }

  isSolid(x, y, z) {
    const b = this.getBlock(Math.floor(x), Math.floor(y), Math.floor(z));
    return BLOCKS[b].solid;
  }

  // ---------- Persistência ----------
  storageKey() { return 'voxel-realista-edits-' + this.seed + SAVE_SUFFIX; }
  loadEdits() {
    try {
      const raw = store.get(this.storageKey());
      if (!raw) return;
      const obj = JSON.parse(raw);
      // (ignora ids que não existem: um save estragado não pode impedir o jogo de abrir)
      for (const k in obj) this.edits.set(k, new Map(obj[k].filter(([, b]) => BLOCKS[b])));
    } catch { /* ignora */ }
  }
  scheduleSave() {
    if (this.multiplayer) return;
    clearTimeout(this._saveT);
    this._saveT = setTimeout(() => this.saveNow(), 1000);
  }
  // grava já (também chamado quando o app vai para o fundo ou a página fecha)
  saveNow() {
    if (this.multiplayer || !this._saveT) return;
    clearTimeout(this._saveT);
    this._saveT = null;
    const obj = {};
    for (const [k, m] of this.edits) obj[k] = [...m];
    store.set(this.storageKey(), JSON.stringify(obj));
  }
  resetWorld() {
    clearTimeout(this._saveT); this._saveT = null;
    store.remove(this.storageKey());
    setTimeout(() => location.reload(), 300); // dá tempo de apagar no disco
  }

  // ---------- Malhas ----------
  hasNeighbors(c) {
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++)
        if (!this.chunks.has(key(c.cx + dx, c.cz + dz))) return false;
    return true;
  }

  buildMesh(chunk) {
    chunk.dirty = false;
    chunk.ver = (chunk.ver || 0) + 1; // o minimapa redesenha este chunk
    const { cx, cz } = chunk;
    // Volume com borda de 1 bloco (18 x CH x 18) para culling e AO
    const P = CS + 2;
    const vol = new Uint8Array(P * P * CH);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const n = this.chunks.get(key(cx + dx, cz + dz)).data;
        const x0 = dx < 0 ? CS - 1 : 0, x1 = dx > 0 ? 1 : CS;
        const z0 = dz < 0 ? CS - 1 : 0, z1 = dz > 0 ? 1 : CS;
        for (let y = 0; y < CH; y++) {
          for (let z = z0; z < z1; z++) {
            const pz = z + dz * CS + 1;
            for (let x = x0; x < x1; x++) {
              vol[(x + dx * CS + 1) + pz * P + y * P * P] = n[idx(x, y, z)];
            }
          }
        }
      }
    }
    const V = (x, y, z) => (y < 0 ? B.STONE : y >= CH ? B.AIR : vol[(x + 1) + (z + 1) * P + y * P * P]);
    const occ = (b) => (BLOCKS[b].opaque ? 1 : 0);

    const buckets = new Map(); // matIndex -> arrays
    const getBucket = (mi) => {
      let bk = buckets.get(mi);
      if (!bk) { bk = { pos: [], nor: [], uv: [], col: [], ind: [], edge: [], fc: [], tu: [], tv: [] }; buckets.set(mi, bk); }
      return bk;
    };
    const matIndex = this.materials.index;
    const ao = [0, 0, 0, 0];
    // planta: dois planos diagonais, tamanho em metros (~0,5 m), com variação por posição
    const plantK = Math.max(1, 0.5 / S);
    const emitCross = (x, y, z, b, def) => {
      const wx = cx * CS + x, wz = cz * CS + z;
      const r1 = plantHash(wx, wz, 99), r2 = plantHash(wz, wx, 7);
      let hh = plantK * (0.75 + r1 * 0.5), hw = plantK * 0.5 * (0.85 + r2 * 0.3);
      let ox = x + 0.5 + (r2 - 0.5) * 0.3, oz = z + 0.5 + (r1 - 0.5) * 0.3;
      let rot = r1 * Math.PI;
      if (def.torch) { hh = Math.min(1, 0.6 / S); hw = hh * 0.5; ox = x + 0.5; oz = z + 0.5; rot = Math.PI / 4; }
      if (def.crop) { hh = def.crop * 0.95; hw = 0.48; ox = x + 0.5; oz = z + 0.5; rot = Math.PI / 4; }
      const bk = getBucket(matIndex[def.faces[0]]);
      // tocha no teto: de cabeça para baixo; na parede: pé encostado na parede e inclinada para fora
      let P = (lx, ly, lz) => [ox + lx, y + ly, oz + lz];
      if (def.hang) P = (lx, ly, lz) => [ox + lx, y + 1 - ly, oz + lz];
      else if (def.wall !== undefined) {
        const [fx, fz] = TORCH_FWD[def.wall], a = 0.45, sa = Math.sin(a), ca = Math.cos(a);
        const bx = ox + fx * 0.36, bz = oz + fz * 0.36, by = y + 0.18;
        P = (lx, ly, lz) => { ly *= 0.8; return [bx + lx - fx * sa * ly, by + ca * ly, bz + lz - fz * sa * ly]; };
      }
      for (let q = 0; q < 2; q++) {
        const a = rot + q * Math.PI / 2;
        const dx = Math.cos(a) * hw, dz = Math.sin(a) * hw;
        const base = bk.pos.length / 3;
        bk.pos.push(...P(-dx, 0, -dz), ...P(dx, 0, dz), ...P(dx, hh, dz), ...P(-dx, hh, dz));
        for (let v = 0; v < 4; v++) { bk.nor.push(0, 1, 0); bk.edge.push(0, 0, 0, 0); bk.fc.push(0, 0); bk.tu.push(0, 0, 0); bk.tv.push(0, 0, 0); }
        bk.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
        bk.col.push(0.72, 0.72, 0.72, 0.72, 0.72, 0.72, 1.05, 1.05, 1.05, 1.05, 1.05, 1.05);
        bk.ind.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    };

    // escadas, portas, móveis…: caixas (shapes.js); a textura segue o tamanho do bloco, como nos cubos
    const SHADE = [0.92, 0.92, 1, 0.7, 0.96, 0.96];
    const emitShape = (x, y, z, b, def) => {
      const ox = cx * CS, oz = cz * CS;
      for (const bx of shapeBoxes(b, maskAt(V, x, y, z, b))) {
        const [x0, y0, z0, x1, y1, z1] = bx.b;
        const t = bx.t || def.tint;
        for (let f = 0; f < 6; f++) {
          const key = f === 2 && bx.top ? bx.top : bx.k;
          const bk = getBucket(matIndex[key]);
          const base = bk.pos.length / 3;
          const q = BOX_QUADS[f](x + x0, y + y0, z + z0, x + x1, y + y1, z + z1);
          const F = FACES[f];
          for (let v = 0; v < 4; v++) {
            const [px, py, pz] = q[v];
            bk.pos.push(px, py, pz);
            bk.nor.push(F.n[0], F.n[1], F.n[2]);
            bk.edge.push(0, 0, 0, 0); bk.fc.push(UVS[v][0], UVS[v][1]);
            bk.tu.push(F.tu[0], F.tu[1], F.tu[2]); bk.tv.push(F.tv[0], F.tv[1], F.tv[2]);
            if (F.n[0] !== 0) bk.uv.push((oz + pz) * F.n[0], py);
            else if (F.n[1] !== 0) bk.uv.push(ox + px, oz + pz);
            else bk.uv.push(-(ox + px) * F.n[2], py);
            const l = SHADE[f];
            if (t) bk.col.push(l * t[0], l * t[1], l * t[2]); else bk.col.push(l, l, l);
          }
          bk.ind.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    };

    let maxY = 0;
    for (let i = chunk.data.length - 1; i >= 0; i--) if (chunk.data[i]) { maxY = Math.floor(i / SLICE) + 1; break; }

    for (let y = 0; y < Math.min(CH, maxY + 1); y++) {
      for (let z = 0; z < CS; z++) {
        for (let x = 0; x < CS; x++) {
          const b = V(x, y, z);
          if (b === B.AIR) continue;
          const def = BLOCKS[b];
          if (def.custom || def.invisible) continue; // placa: desenhada à parte; parte de móvel: invisível
          if (def.shape) { emitShape(x, y, z, b, def); continue; }
          if (def.cross) { emitCross(x, y, z, b, def); continue; }
          for (let f = 0; f < 6; f++) {
            const F = FACES[f];
            const nb = V(x + F.n[0], y + F.n[1], z + F.n[2]);
            if (def.liquid) {
              if (BLOCKS[nb].liquid || BLOCKS[nb].opaque) continue;
              if (F.n[1] !== 1 && BLOCKS[nb].solid) continue;
            } else {
              if (BLOCKS[nb].opaque) continue;
              if (nb === b && b !== B.LEAVES) continue; // vidro com vidro
            }
            const mi = matIndex[def.faces[f]];
            const perFace = PER_FACE_UV.has(def.faces[f]);
            // arestas convexas (vizinho no plano da face não é opaco) recebem o chanfro arredondado
            const c0 = F.c[0], tu = F.tu, tv = F.tv;
            const e0 = def.liquid ? 0 : 1 - occ(V(x + tu[0], y + tu[1], z + tu[2]));
            const e1 = def.liquid ? 0 : 1 - occ(V(x - tu[0], y - tu[1], z - tu[2]));
            const e2 = def.liquid ? 0 : 1 - occ(V(x + tv[0], y + tv[1], z + tv[2]));
            const e3 = def.liquid ? 0 : 1 - occ(V(x - tv[0], y - tv[1], z - tv[2]));
            void c0;
            const bk = getBucket(mi);
            const base = bk.pos.length / 3;
            const waterTop = def.liquid && !BLOCKS[V(x, y + 1, z)].liquid;
            const topH = def.liquid ? (def.level >= 8 ? 1 - 0.12 / S * Math.min(1, S * 2) : Math.max(0.12, def.level / 8 * 0.9)) : 1;
            for (let v = 0; v < 4; v++) {
              const c = F.c[v];
              let py = y + c[1];
              if (waterTop && c[1] === 1) py = y + topH;
              bk.pos.push(x + c[0], py, z + c[2]);
              bk.nor.push(F.n[0], F.n[1], F.n[2]);
              bk.edge.push(e0, e1, e2, e3); bk.fc.push(UVS[v][0], UVS[v][1]);
              bk.tu.push(tu[0], tu[1], tu[2]); bk.tv.push(tv[0], tv[1], tv[2]);
              if (def.liquid && F.n[1] !== 0) bk.uv.push((cx * CS + x + c[0]) * S / 4, (cz * CS + z + c[2]) * S / 4);
              else if (perFace) bk.uv.push(UVS[v][0], UVS[v][1]);
              else {
                const bx = cx * CS + x + c[0], by = y + c[1], bz = cz * CS + z + c[2];
                // 1 textura inteira por face de bloco
                if (F.n[0] !== 0) bk.uv.push(bz * F.n[0], by);
                else if (F.n[1] !== 0) bk.uv.push(bx, bz);
                else bk.uv.push(-bx * F.n[2], by);
              }
              let a = 3;
              if (!def.liquid) {
                const [s1, s2, cc] = F.ao[v];
                const o1 = occ(V(x + s1[0], y + s1[1], z + s1[2]));
                const o2 = occ(V(x + s2[0], y + s2[1], z + s2[2]));
                const o3 = occ(V(x + cc[0], y + cc[1], z + cc[2]));
                a = o1 && o2 ? 0 : 3 - (o1 + o2 + o3);
              }
              ao[v] = a;
              const l = AO_CURVE[a];
              if (def.tint) bk.col.push(l * def.tint[0], l * def.tint[1], l * def.tint[2]); // blocos coloridos
              else bk.col.push(l, l, l);
            }
            if (ao[0] + ao[2] < ao[1] + ao[3]) bk.ind.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
            else bk.ind.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }

    const build = (filter) => {
      const entries = [...buckets.entries()].filter(([mi]) => filter(this.materials.list[mi].name));
      if (!entries.length) return null;
      let nv = 0, ni = 0;
      for (const [, bk] of entries) { nv += bk.pos.length / 3; ni += bk.ind.length; }
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3);
      const edge = new Float32Array(nv * 4), fc = new Float32Array(nv * 2), tu = new Float32Array(nv * 3), tv = new Float32Array(nv * 3);
      const ind = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      const geo = new THREE.BufferGeometry();
      let vo = 0, io = 0;
      for (const [mi, bk] of entries) {
        pos.set(bk.pos, vo * 3); nor.set(bk.nor, vo * 3); col.set(bk.col, vo * 3); uv.set(bk.uv, vo * 2);
        edge.set(bk.edge, vo * 4); fc.set(bk.fc, vo * 2); tu.set(bk.tu, vo * 3); tv.set(bk.tv, vo * 3);
        for (let i = 0; i < bk.ind.length; i++) ind[io + i] = bk.ind[i] + vo;
        geo.addGroup(io, bk.ind.length, mi);
        vo += bk.pos.length / 3; io += bk.ind.length;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aEdge', new THREE.BufferAttribute(edge, 4));
      geo.setAttribute('aFc', new THREE.BufferAttribute(fc, 2));
      geo.setAttribute('aTu', new THREE.BufferAttribute(tu, 3));
      geo.setAttribute('aTv', new THREE.BufferAttribute(tv, 3));
      geo.setIndex(new THREE.BufferAttribute(ind, 1));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, this.materials.list);
      mesh.position.set(cx * CS * S, 0, cz * CS * S);
      mesh.scale.setScalar(S);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      return mesh;
    };

    this.disposeMeshes(chunk);
    chunk.mesh = build((n) => !TRANSPARENT_KEYS.has(n) && !PLANT_KEYS.has(n));
    chunk.waterMesh = build((n) => TRANSPARENT_KEYS.has(n));
    chunk.plantMesh = build((n) => PLANT_KEYS.has(n));
    if (chunk.plantMesh) { chunk.plantMesh.receiveShadow = true; this.scene.add(chunk.plantMesh); }
    if (chunk.mesh) {
      chunk.mesh.castShadow = true;
      chunk.mesh.receiveShadow = true;
      this.scene.add(chunk.mesh);
    }
    if (chunk.waterMesh) {
      chunk.waterMesh.receiveShadow = true;
      chunk.waterMesh.renderOrder = 1;
      this.scene.add(chunk.waterMesh);
    }
  }

  disposeMeshes(chunk) {
    for (const m of [chunk.mesh, chunk.waterMesh, chunk.plantMesh]) {
      if (m) { this.scene.remove(m); m.geometry.dispose(); }
    }
    chunk.mesh = null; chunk.waterMesh = null; chunk.plantMesh = null;
  }

  // ---------- Streaming de chunks ----------
  update(px, pz, budgetMs = 6) {
    const pcx = Math.floor(px / CS), pcz = Math.floor(pz / CS);
    const R = this.renderDistance;
    const t0 = performance.now();

    // descarrega chunks distantes
    for (const [k, c] of this.chunks) {
      if (Math.abs(c.cx - pcx) > R + 2 || Math.abs(c.cz - pcz) > R + 2) {
        this.disposeMeshes(c);
        this.chunks.delete(k);
      }
    }

    // lista de candidatos ordenada por distância (em espiral)
    if (!this._order || this._orderR !== R) {
      this._orderR = R;
      this._order = [];
      for (let dz = -R - 1; dz <= R + 1; dz++)
        for (let dx = -R - 1; dx <= R + 1; dx++)
          if (dx * dx + dz * dz <= (R + 1.5) * (R + 1.5)) this._order.push([dx, dz, dx * dx + dz * dz]);
      this._order.sort((a, b) => a[2] - b[2]);
    }

    const ensure = (cx, cz) => {
      let c = this.chunks.get(key(cx, cz));
      if (!c) {
        c = new Chunk(cx, cz);
        this.generate(c);
        this.chunks.set(key(cx, cz), c);
      }
      return c;
    };
    // do mais perto para o mais longe: gera o chunk e os vizinhos e já monta a malha dele.
    // (Assim, depois de um teletransporte, o chão aparece primeiro em volta do jogador.)
    for (const [dx, dz, d2] of this._order) {
      if (performance.now() - t0 > budgetMs) return false;
      const cx = pcx + dx, cz = pcz + dz;
      if (d2 > R * R + 1) { ensure(cx, cz); continue; }
      const c = ensure(cx, cz);
      if (!c.dirty) continue;
      for (let nz = -1; nz <= 1; nz++) for (let nx = -1; nx <= 1; nx++) ensure(cx + nx, cz + nz);
      if (performance.now() - t0 > budgetMs) return false;
      this.buildMesh(c);
    }
    return true;
  }

  // ---------- Raycast DDA ----------
  raycast(origin, dir, maxDist = 6, skipPlants = false, hitWater = false) {
    let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
    const sx = Math.sign(dir.x), sy = Math.sign(dir.y), sz = Math.sign(dir.z);
    const tdx = sx ? Math.abs(1 / dir.x) : Infinity;
    const tdy = sy ? Math.abs(1 / dir.y) : Infinity;
    const tdz = sz ? Math.abs(1 / dir.z) : Infinity;
    let tmx = sx ? (sx > 0 ? x + 1 - origin.x : origin.x - x) * tdx : Infinity;
    let tmy = sy ? (sy > 0 ? y + 1 - origin.y : origin.y - y) * tdy : Infinity;
    let tmz = sz ? (sz > 0 ? z + 1 - origin.z : origin.z - z) * tdz : Infinity;
    const normal = [0, 0, 0];
    let t = 0;
    while (t <= maxDist) {
      const b = this.getBlock(x, y, z);
      // água só para o raio se hitWater (balde) e for uma fonte
      const stop = b !== B.AIR && (BLOCKS[b].liquid ? hitWater && b === B.WATER : !(skipPlants && BLOCKS[b].cross));
      if (stop) return { x, y, z, block: b, normal: [...normal], dist: t };
      if (tmx < tmy && tmx < tmz) { x += sx; t = tmx; tmx += tdx; normal[0] = -sx; normal[1] = 0; normal[2] = 0; }
      else if (tmy < tmz) { y += sy; t = tmy; tmy += tdy; normal[0] = 0; normal[1] = -sy; normal[2] = 0; }
      else { z += sz; t = tmz; tmz += tdz; normal[0] = 0; normal[1] = 0; normal[2] = -sz; }
    }
    return null;
  }
}
