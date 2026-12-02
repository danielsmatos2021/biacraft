import * as THREE from 'three';
import { Simplex, mulberry32 } from './noise.js';
import { B, BLOCKS } from './blocks.js';
import { TRANSPARENT_KEYS, PLANT_KEYS } from './materials.js';
import { S, m, WORLD_TYPE, SAVE_SUFFIX } from './config.js';
import { store } from './storage.js';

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
    if (WORLD_TYPE !== 'mixed') return WORLD_TYPE;
    let best = 'normal', bw = -1;
    for (const [k, w] of this.biomeWeights(x * S, z * S)) if (w > bw) { bw = w; best = k; }
    return best;
  }

  // altura (metros) de um tipo de relevo
  heightOf(type, X, Z) {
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
    if (hm <= 41 || hm > 82 || bt === 'desert') return 0;
    const forest = this.noise3.fbm2(x * S / 120, z * S / 120, 2);
    // planície: bosques mais frequentes
    const base = bt === 'plains' ? 0.004 + Math.max(0, forest + 0.15) * 0.07 : 0.006 + Math.max(0, forest) * 0.06;
    const density = base * S * S * 1.4;
    const r = mulberry32((x * 73856093) ^ (z * 19349663) ^ this.seed)();
    if (r < density) return Math.round((3.5 + (r / density) * 3) / S);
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
        const beach = h <= SEA + (this.noise2.noise2(X / 20, Z / 20) > 0.1 ? m(1) : 0);
        const snowLine = m(86 + this.noise2.noise2(X / 30, Z / 30) * 6);
        const bt = this.biomeAt(wx, wz);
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
          if (fl > (bt === 'plains' ? 0.3 : 0.45) && r < 0.12 * Math.min(1, S * 2) * lush) data[idx(x, h + 1, z)] = fl > 0.62 ? B.FLOWER_YELLOW : B.FLOWER_RED;
          else if (r < pGrass) data[idx(x, h + 1, z)] = B.TALL_GRASS;
        }
      }
    }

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

    const e = this.edits.get(key(cx, cz));
    if (e) for (const [i, b] of e) data[i] = b;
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
    if (y < 0 || y >= CH) return;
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
      for (const k in obj) this.edits.set(k, new Map(obj[k]));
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
      for (let q = 0; q < 2; q++) {
        const a = rot + q * Math.PI / 2;
        const dx = Math.cos(a) * hw, dz = Math.sin(a) * hw;
        const base = bk.pos.length / 3;
        bk.pos.push(ox - dx, y, oz - dz, ox + dx, y, oz + dz, ox + dx, y + hh, oz + dz, ox - dx, y + hh, oz - dz);
        for (let v = 0; v < 4; v++) { bk.nor.push(0, 1, 0); bk.edge.push(0, 0, 0, 0); bk.fc.push(0, 0); bk.tu.push(0, 0, 0); bk.tv.push(0, 0, 0); }
        bk.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
        bk.col.push(0.72, 0.72, 0.72, 0.72, 0.72, 0.72, 1.05, 1.05, 1.05, 1.05, 1.05, 1.05);
        bk.ind.push(base, base + 1, base + 2, base, base + 2, base + 3);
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
          if (def.custom) continue; // placa: desenhada à parte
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
              bk.col.push(l, l, l);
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

    for (const [dx, dz] of this._order) {
      if (performance.now() - t0 > budgetMs) return false;
      const cx = pcx + dx, cz = pcz + dz;
      let c = this.chunks.get(key(cx, cz));
      if (!c) {
        c = new Chunk(cx, cz);
        this.generate(c);
        this.chunks.set(key(cx, cz), c);
      }
    }
    for (const [dx, dz, d2] of this._order) {
      if (d2 > R * R + 1) continue;
      const c = this.chunks.get(key(pcx + dx, pcz + dz));
      if (c && c.dirty && this.hasNeighbors(c)) {
        if (performance.now() - t0 > budgetMs) return false;
        this.buildMesh(c);
      }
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
