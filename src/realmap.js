// Mundos com relevo real (Rio, Cuiabá e as outras capitais): lê o mapa gerado por scripts/bake-map.mjs e responde a
// altitude de cada ponto, e os prédios/ruas do OpenStreetMap (scripts/bake-buildings.mjs, scripts/bake-roads.mjs).
//
// Cada região está em src/maps/regions.json (lido também pelos scripts): nome, UF, escala, origem, marcadores e os
// parâmetros do relevo ("bake", ver scripts/bake-map.mjs). Adicionar uma cidade = uma entrada lá + rodar os três scripts;
// o resto sai dos padrões abaixo. Campos do jogo: name, uf, scale, vscale, origin [lat, lon], places [[nome, lat, lon]],
// biome (TREES), coast (praia de mar), treeHill (mata fechada acima disso, m), hillHouses (casas viram comunidade acima disso).
// - Rio: 1:14 na horizontal e na vertical, assim o Pico da Tijuca (~1.000 m) cabe na altura do mundo e as formas
//   (Pão de Açúcar, Corcovado, Dois Irmãos…) ficam com a proporção certa. (0, 0) = praia de Copacabana.
// - Cuiabá e as capitais: 1:5 na horizontal; na vertical 1:3 ou mais (o bastante para o relevo caber no mundo).
//   A altitude landBase do mapa (rio principal; mar nas cidades do litoral) fica no nível da água.
// Norte = -Z, leste = +X. Fora da área do mapa o relevo continua a borda (sem precipício).
import REG from './maps/regions.json';

// arquivos dos mapas: todos opcionais para o build (prédios/ruas que faltam = mapa sem prédios/ruas)
const JSONS = import.meta.glob('./maps/*.json', { eager: true, import: 'default' });
const URLS = import.meta.glob(['./maps/*.png', './maps/*.bin'], { eager: true, query: '?url', import: 'default' });
const asset = (id, suf, ext) => {
  const meta = JSONS[`./maps/${id}${suf}.json`], url = URLS[`./maps/${id}${suf}.${ext}`];
  return meta && url ? { meta, url } : null;
};

const SEA_M = 40; // nível do mar no jogo (metros), igual ao SEA do world.js

// árvores por bioma: hill = acima disso (m) mata fechada; dense/sparse = densidade na mata e fora dela;
// patch = manchas de árvores; size = tamanho
const TREES = {
  cerrado: { hill: 1e9, dense: 0, sparse: 0.002, patch: 0.025, size: 0.75 }, // árvores esparsas e mais baixas
  amazonia: { hill: 1e9, dense: 0.035, sparse: 0.004, patch: 0.045, size: 1.1 }, // muita árvore grande
  mata: { hill: 1e9, dense: 0.035, sparse: 0.003, patch: 0.03, size: 1 }, // mata atlântica
  sul: { hill: 1e9, dense: 0.035, sparse: 0.003, patch: 0.03, size: 0.95 },
  litoral: { hill: 1e9, dense: 0.035, sparse: 0.0025, patch: 0.025, size: 0.85 }, // coqueiros e cajueiros baixinhos
};
// altura dos prédios (m reais → m do jogo) numa cidade em escala 1:N: ×1,4 até 12 m, depois ×1,1
const bldScaled = (n) => (h) => (h <= 12 ? h * 1.4 : 16.8 + (h - 12) * 1.1) / n;

// ajustes que não cabem no JSON (funções, estátua); as outras cidades usam os padrões de regionOf()
const SPECIAL = {
  rio: {
    // estátua no ponto mais alto perto daqui
    statue: { lat: -22.9519, lon: -43.2105, search: 400 },
    // altura dos prédios (m reais → m do jogo): ×2,5 até 40 m e depois ×1,3, para a cidade não parecer de brinquedo
    bldHeight: (h) => (h <= 40 ? h * 2.5 : 100 + (h - 40) * 1.3) / 14,
    hillHouses: 25, // casas acima disso (m) viram comunidade (tijolo aparente)
    beach: { maxElev: 9, dist: 80 }, // areia: terra até 9 m com água a menos de 80 m (reais)
    trees: { hill: 35, dense: 0.035, sparse: 0.003, patch: 0.03, size: 1 }, // mata atlântica nos morros, poucas nas baixadas
  },
  cuiaba: {
    // casas de 1–2 andares e um grupo de torres de 20–35 andares
    bldHeight: bldScaled(5),
    hillHouses: 1e9,
    beach: { maxElev: 1.2, dist: 8 }, // só uma beirinha de areia no rio
    trees: TREES.cerrado,
  },
};
function regionOf(id) {
  const c = REG[id];
  return {
    places: c.places || [],
    bldHeight: bldScaled(c.scale),
    hillHouses: c.hillHouses ?? 1e9,
    // litoral: faixa de areia na beira do mar; rio: só uma beirinha
    beach: c.coast ? { maxElev: 4, dist: 40 } : { maxElev: 1.2, dist: 8 },
    trees: { ...(TREES[c.biome] || TREES.mata), ...(c.treeHill ? { hill: c.treeHill } : {}) },
    ...SPECIAL[id],
  };
}
// só entram as regiões cujo relevo já foi gerado (cidade pela metade não aparece no menu)
export const REAL_TYPES = new Set(Object.keys(REG).filter((id) => asset(id, '', 'png')));
// lista para o menu: "Salvador – BA", em ordem alfabética
export const CITY_TYPES = [...REAL_TYPES].map((id) => [id, `${REG[id].name} – ${REG[id].uf}`]).sort((a, b) => a[1].localeCompare(b[1], 'pt'));
export const cityName = (id) => REG[id]?.name || id;

export const realMap = {
  ready: false,
  id: null,
  async load(id) {
    const cfg = REG[id], map = asset(id, '', 'png');
    if (!cfg) throw new Error('mapa desconhecido: ' + id);
    const R = regionOf(id);
    if (!map) throw new Error('o mapa de ' + cfg.name + ' não foi gerado (scripts/bake-map.mjs ' + id + ')');
    const m = map.meta;
    const res = await fetch(map.url);
    if (!res.ok) throw new Error('não consegui baixar o mapa de ' + m.name);
    this.px = await decodeGrayPng(new Uint8Array(await res.arrayBuffer()), m.width, m.height);
    this.W = m.width; this.H = m.height;
    // altitude real (m, acima do landBase) de cada valor de pixel
    this.lut = new Float32Array(256);
    for (let v = 0; v < 256; v++) this.lut[v] = v <= 40 ? -Math.max(1, (40 - v) * m.waterStep) : Math.max(1, (v - 41) * m.landStep);
    // metros reais por grau, na latitude do mapa
    const latMid = (m.north + m.south) / 2;
    this.mLon = 111320 * Math.cos((latMid * Math.PI) / 180); this.mLat = 110574;
    this.m = m;
    this.scale = cfg.scale; this.vscale = cfg.vscale;
    this.origin = { lat: cfg.origin[0], lon: cfg.origin[1] };
    this.region = R;
    this.id = id;
    this.places = R.places.map(([name, lat, lon]) => ({ name, ...this.toGame(lat, lon) }));
    this.statue = R.statue ? this.findPeak(R.statue) : null;
    // o marcador do Cristo fica no mirante, na frente da estátua (que olha para o leste)
    const cristo = this.places.find((p) => p.name === 'Cristo Redentor');
    if (cristo && this.statue) { cristo.x = this.statue.x + 1.25; cristo.z = this.statue.z; }
    this.bld = null; this.roads = null;
    const b = asset(id, '-buildings', 'bin'), r = asset(id, '-roads', 'bin');
    if (b) try { this.bld = await this.loadGrid(b); } catch (e) { console.warn('prédios do mapa não carregaram', e); }
    if (r) try { this.roads = await this.loadGrid(r); } catch (e) { console.warn('ruas do mapa não carregaram', e); }
    this.ready = true;
  },
  // altura de um prédio em metros do jogo (a partir da altura real)
  bldHeight(h) { return this.region.bldHeight(h); },
  // grade em quadros RLE + gzip (prédios e ruas): cabeçalho Uint32 com o início de cada quadro, depois os dados
  async loadGrid({ meta, url }) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const raw = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    const n = meta.tilesX * meta.tilesZ;
    if (!n || raw.length < n * 4) throw new Error('arquivo incompleto');
    return { ...meta, offs: new Uint32Array(raw.buffer.slice(0, n * 4)), data: raw.subarray(n * 4), cache: new Map() };
  },
  // prédio num ponto do jogo (metros): 0 = nenhum; senão (altura real / 2 m) | (estilo << 8),
  // estilo = bits 0-2 (1 casa, 2 prédio residencial, 3 escritório, 4 galpão, 5 público, 6 estádio) + cor nos bits 3-5
  buildingAt(X, Z) { return this.bld ? cellAt(this.bld, X, Z) : 0; },
  // rua num ponto do jogo: 0 = nenhuma; senão classe (bits 0-3) | ponte (bit 4) | borda/calçada (bit 5),
  // e nos bits 8-15 a altura do tabuleiro da ponte (m reais acima do landBase / deckStep do mapa de ruas)
  roadAt(X, Z) { return this.roads ? cellAt(this.roads, X, Z) : 0; },
  // lat/lon → metros do jogo
  toGame(lat, lon) {
    return { x: ((lon - this.origin.lon) * this.mLon) / this.scale, z: (-(lat - this.origin.lat) * this.mLat) / this.scale };
  },
  // altitude real (m, acima do landBase) num ponto do jogo (metros), interpolada; negativa = água
  elev(X, Z) {
    const m = this.m;
    const lon = this.origin.lon + (X * this.scale) / this.mLon, lat = this.origin.lat - (Z * this.scale) / this.mLat;
    let fx = ((lon - m.west) / (m.east - m.west)) * this.W - 0.5, fy = ((m.north - lat) / (m.north - m.south)) * this.H - 0.5;
    fx = Math.max(0, Math.min(this.W - 1.001, fx)); fy = Math.max(0, Math.min(this.H - 1.001, fy));
    const x = Math.floor(fx), y = Math.floor(fy), ax = fx - x, ay = fy - y, i = y * this.W + x, L = this.lut, p = this.px;
    return (L[p[i]] * (1 - ax) + L[p[i + 1]] * ax) * (1 - ay) + (L[p[i + this.W]] * (1 - ax) + L[p[i + this.W + 1]] * ax) * ay;
  },
  // altura do chão em metros do jogo
  height(X, Z) {
    const e = this.elev(X, Z);
    return e > 0 ? SEA_M + 0.5 + e / this.vscale : SEA_M - Math.max(1, -e / this.vscale);
  },
  // praia: terra baixa com água perto
  beach(X, Z) {
    const B = this.region.beach;
    if (this.elev(X, Z) > B.maxElev) return false;
    const d = B.dist / this.scale;
    return this.elev(X + d, Z) < 0 || this.elev(X - d, Z) < 0 || this.elev(X, Z + d) < 0 || this.elev(X, Z - d) < 0;
  },
  findPeak({ lat, lon, search }) {
    const c = this.toGame(lat, lon), r = search / this.scale;
    let best = { x: c.x, z: c.z, e: -1e9 };
    for (let dz = -r; dz <= r; dz += 0.5) for (let dx = -r; dx <= r; dx += 0.5) {
      const e = this.elev(c.x + dx, c.z + dz);
      if (e > best.e) best = { x: c.x + dx, z: c.z + dz, e };
    }
    return best;
  },
};

// valor de uma célula da grade (abre o quadro só quando alguém pede; guarda os últimos usados)
function cellAt(b, X, Z) {
  const gx = Math.floor((X - b.x0) / b.cell), gz = Math.floor((Z - b.z0) / b.cell);
  if (gx < 0 || gz < 0 || gx >= b.width || gz >= b.height) return 0;
  const T = b.tile, ti = Math.floor(gz / T) * b.tilesX + Math.floor(gx / T);
  if (b.offs[ti] === 0xffffffff) return 0;
  let t = b.cache.get(ti);
  if (!t) {
    // RLE: comprimento, byte baixo, byte alto
    t = new Uint16Array(T * T);
    const d = b.data;
    for (let p = b.offs[ti], k = 0; k < T * T; p += 3) {
      const v = d[p + 1] ? d[p + 1] | (d[p + 2] << 8) : 0;
      t.fill(v, k, k + d[p]);
      k += d[p];
    }
    if (b.cache.size > 600) b.cache.delete(b.cache.keys().next().value);
    b.cache.set(ti, t);
  }
  return t[(gz % T) * T + (gx % T)];
}

// PNG em tons de cinza de 8 bits, lido byte a byte (sem canvas, para não haver correção de cor nos valores)
async function decodeGrayPng(buf, w, h) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const parts = [];
  for (let p = 8; p < buf.length;) {
    const len = dv.getUint32(p), name = String.fromCharCode(buf[p + 4], buf[p + 5], buf[p + 6], buf[p + 7]);
    if (name === 'IDAT') parts.push(buf.subarray(p + 8, p + 8 + len));
    if (name === 'IEND') break;
    p += 12 + len;
  }
  const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (w + 1)], s = y * (w + 1) + 1, o = y * w;
    for (let x = 0; x < w; x++) {
      const a = x ? out[o + x - 1] : 0, b = y ? out[o - w + x] : 0, c = x && y ? out[o - w + x - 1] : 0;
      let v = raw[s + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[o + x] = v & 255;
    }
  }
  return out;
}
