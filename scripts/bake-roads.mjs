// Gera as ruas reais (OpenStreetMap) para os mundos com relevo real.
//
//   node scripts/bake-roads.mjs [região]   (rio = padrão; ver src/maps/regions.json)  →  src/maps/<região>-roads.bin e .json
//   ONLY_CACHED=1 …                         usa só os pedaços já baixados
//
// Fonte: ruas, calçadões e trilhos do OpenStreetMap (© colaboradores do OpenStreetMap, licença ODbL), pela API
// Overpass, um pedaço de cada vez (guardados em scripts/.tiles/roads-<região>, fora do git). Túneis ficam de fora.
//
// Saída: a mesma grade dos prédios (célula de 0,5 m do jogo), 2 bytes por célula:
//   byte baixo = classe (bits 0-3, ver CLASS) | ponte (bit 4) | linha do meio (bit 5)
//   byte alto  = altura do tabuleiro da ponte, em m reais acima do landBase do mapa / deckStep (só nas pontes)
// Quadros de 64×64 células em RLE ([comprimento, byte baixo, byte alto]) e tudo em gzip, como os prédios.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'src', 'maps');
const ID = process.argv[2] || 'rio';
const REG = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'regions.json'), 'utf8'))[ID];
if (!REG) throw new Error('região desconhecida: ' + ID);
const CACHE = path.join(ROOT, 'scripts', '.tiles', 'roads-' + ID);
const meta = JSON.parse(fs.readFileSync(path.join(OUT_DIR, ID + '.json'), 'utf8'));
const ORIGIN = { lat: REG.origin[0], lon: REG.origin[1] };
const SCALE = REG.scale, CELL = 0.5, TILE = 64, STEP = 0.05;
const SERVERS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter'];
// ponte sobre a água: altura mínima (m reais) do tabuleiro
const BRIDGE_CLEAR = ID === 'rio' ? 20 : 6;

// classes (iguais às do world.js) e larguras reais (m)
const CLASS = { motorway: 1, trunk: 2, primary: 3, secondary: 4, tertiary: 5, residential: 6, service: 7, pedestrian: 8, footway: 9, rail: 10, track: 11 };
const HW = {
  motorway: ['motorway', 26], motorway_link: ['motorway', 9], trunk: ['trunk', 20], trunk_link: ['trunk', 8],
  primary: ['primary', 16], primary_link: ['primary', 8], secondary: ['secondary', 12], secondary_link: ['secondary', 7],
  tertiary: ['tertiary', 10], tertiary_link: ['tertiary', 7], residential: ['residential', 8], unclassified: ['residential', 7],
  living_street: ['residential', 6], road: ['residential', 7], busway: ['primary', 8], service: ['service', 5],
  pedestrian: ['pedestrian', 8], footway: ['footway', 3], cycleway: ['footway', 2.5], path: ['footway', 2], steps: ['footway', 2.5],
  track: ['track', 4],
};
const RAIL = { rail: 5, light_rail: 5, subway: 5, tram: 4, narrow_gauge: 4 };

// ---------- download ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function overpass(q) {
  for (let n = 0; n < 12; n++) {
    const url = SERVERS[n < 8 ? 0 : n % 2];
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'User-Agent': 'BiaCraft-map-baker', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(300e3) });
      const txt = await res.text();
      if (res.ok && txt.startsWith('{')) { const j = JSON.parse(txt); if (j.remark && /error|timed out/i.test(j.remark)) throw new Error(j.remark); return j; }
      throw new Error('HTTP ' + res.status);
    } catch (e) {
      const wait = Math.min(120, 5 * 2 ** (n >> 2));
      console.log(`  ${url.split('/')[2]}: ${e.message.slice(0, 80)} — tentando de novo em ${wait}s`);
      await sleep(wait * 1000);
    }
  }
  throw new Error('Overpass não respondeu');
}
const KEEP = ['highway', 'railway', 'bridge', 'tunnel', 'covered', 'layer', 'width', 'lanes', 'area', 'name'];
async function download() {
  fs.mkdirSync(CACHE, { recursive: true });
  // os pedaços são numerados a partir do canto da área: área mudou = pedaços guardados não valem mais
  const bbFile = path.join(CACHE, 'area.json'), bb = JSON.stringify([meta.west, meta.east, meta.south, meta.north]);
  if (fs.existsSync(bbFile) && fs.readFileSync(bbFile, 'utf8') !== bb) throw new Error(`a área de ${ID} mudou: apague ${CACHE} e rode de novo`);
  fs.writeFileSync(bbFile, bb);
  const nx = Math.ceil((meta.east - meta.west) / STEP - 1e-9), ny = Math.ceil((meta.north - meta.south) / STEP - 1e-9);
  const order = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) order.push([i, j]);
  const ci = (ORIGIN.lon - meta.west) / STEP, cj = (ORIGIN.lat - meta.south) / STEP;
  order.sort((a, b) => Math.hypot(a[0] + 0.5 - ci, a[1] + 0.5 - cj) - Math.hypot(b[0] + 0.5 - ci, b[1] + 0.5 - cj));
  const all = new Map();
  let k = 0;
  for (const [i, j] of order) {
    k++;
    const file = path.join(CACHE, `r-${i}-${j}.json`);
    let list;
    if (fs.existsSync(file)) list = JSON.parse(fs.readFileSync(file, 'utf8'));
    else if (process.env.ONLY_CACHED) continue;
    else {
      const w = +(meta.west + i * STEP).toFixed(4), s = +(meta.south + j * STEP).toFixed(4);
      const e = +Math.min(meta.east, w + STEP).toFixed(4), n = +Math.min(meta.north, s + STEP).toFixed(4);
      process.stdout.write(`pedaço ${k}/${nx * ny} (${s},${w}) … `);
      const bb = `${s},${w},${n},${e}`;
      const j0 = await overpass(`[out:json][timeout:240];(way["highway"](${bb});way["railway"~"^(rail|light_rail|subway|tram|narrow_gauge)$"](${bb}););out tags geom;`);
      list = [];
      for (const el of j0.elements) {
        if (!el.geometry) continue;
        const t = {};
        for (const kk of KEEP) if (el.tags?.[kk]) t[kk] = el.tags[kk];
        list.push([el.id, t, el.geometry.flatMap((p) => [+p.lon.toFixed(6), +p.lat.toFixed(6)])]);
      }
      console.log(`${list.length} vias`);
      fs.writeFileSync(file, JSON.stringify(list));
      await sleep(1500);
    }
    for (const r of list) all.set(r[0], r);
  }
  return [...all.values()];
}

// ---------- relevo (para a altura das pontes) ----------
function decodeGray(buf, w, h) {
  const parts = [];
  for (let p = 8; p < buf.length;) {
    const len = buf.readUInt32BE(p), name = buf.toString('ascii', p + 4, p + 8);
    if (name === 'IDAT') parts.push(buf.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(parts)), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (w + 1)], s = y * (w + 1) + 1, o = y * w;
    for (let x = 0; x < w; x++) {
      const a = x ? out[o + x - 1] : 0, b = y ? out[o - w + x] : 0, c = x && y ? out[o - w + x - 1] : 0;
      let v = raw[s + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[o + x] = v & 255;
    }
  }
  return out;
}
const dem = decodeGray(fs.readFileSync(path.join(OUT_DIR, ID + '.png')), meta.width, meta.height);
// altitude (m acima do landBase) num lon/lat; água = negativa
function elevAt(lon, lat) {
  const x = Math.max(0, Math.min(meta.width - 1, Math.floor(((lon - meta.west) / (meta.east - meta.west)) * meta.width)));
  const y = Math.max(0, Math.min(meta.height - 1, Math.floor(((meta.north - lat) / (meta.north - meta.south)) * meta.height)));
  const v = dem[y * meta.width + x];
  return v <= 40 ? -(40 - v) * meta.waterStep : (v - 41) * meta.landStep;
}

// ---------- rasterização ----------
const latMid = (meta.north + meta.south) / 2;
const mLon = 111320 * Math.cos((latMid * Math.PI) / 180), mLat = 110574;
const toM = (lon, lat) => [(lon - ORIGIN.lon) * mLon, -(lat - ORIGIN.lat) * mLat];
const C = CELL * SCALE;
const [X0, Z0] = toM(meta.west, meta.north), [X1, Z1] = toM(meta.east, meta.south);
const gx0 = Math.floor(X0 / C), gz0 = Math.floor(Z0 / C);
const GW = Math.ceil((X1 - X0) / C / TILE) * TILE, GH = Math.ceil((Z1 - Z0) / C / TILE) * TILE;
const lo = new Uint8Array(GW * GH), hi = new Uint8Array(GW * GH);

const ways = await download();
console.log(`${ways.length} vias no total`);
const items = [];
for (const [id, t, g] of ways) {
  if (t.tunnel && t.tunnel !== 'no' || t.covered === 'yes' || +t.layer < 0) continue;
  let cls, w;
  if (t.railway) { if (!RAIL[t.railway]) continue; cls = CLASS.rail; w = RAIL[t.railway]; }
  else { const d = HW[t.highway]; if (!d) continue; cls = CLASS[d[0]]; w = d[1]; }
  const tw = parseFloat(t.width), ln = parseFloat(t.lanes);
  if (tw > 1 && tw < 60) w = tw;
  else if (ln >= 1 && cls <= 6) w = Math.max(w, ln * 3.5 + 2);
  // vias estreitas demais para a célula: calçadas/trilhas somem (no Rio a célula tem 7 m); ruas ficam com 1 célula
  if (w < C * 0.8 && cls >= CLASS.footway && cls !== CLASS.rail) continue;
  const bridge = t.bridge && t.bridge !== 'no';
  const pts = [];
  for (let i = 0; i < g.length; i += 2) { const [x, z] = toM(g[i], g[i + 1]); pts.push(x / C - gx0, z / C - gz0); }
  let e0 = 0, e1 = 0;
  if (bridge) { e0 = Math.max(0, elevAt(g[0], g[1])); e1 = Math.max(0, elevAt(g[g.length - 2], g[g.length - 1])); }
  const area = t.area === 'yes' && cls === CLASS.pedestrian && g[0] === g[g.length - 2] && g[1] === g[g.length - 1];
  items.push({ cls, w, bridge, pts, e0, e1, area });
}
// passo da altura das pontes (m reais por valor): 0,5 m; em cidade alta (viadutos bem acima do landBase), o bastante
// para o tabuleiro mais alto caber em 255 valores
let topDeck = 0;
for (const it of items) if (it.bridge) topDeck = Math.max(topDeck, it.e0 + 5, it.e1 + 5, BRIDGE_CLEAR);
const DECK = Math.max(0.5, Math.ceil((topDeck / 250) * 2) / 2);
// ordem de pintura: classes menores por cima; pontes por último
items.sort((a, b) => (a.bridge - b.bridge) || (b.cls - a.cls));
for (const it of items) {
  const r = Math.max(0.5, it.w / 2 / C);
  const P = it.pts;
  if (it.area) {
    // praça/calçadão desenhado como área: preenche o polígono
    let ymin = 1e9, ymax = -1e9;
    for (let i = 1; i < P.length; i += 2) { ymin = Math.min(ymin, P[i]); ymax = Math.max(ymax, P[i]); }
    for (let y = Math.max(0, Math.ceil(ymin - 0.5)); y <= Math.min(GH - 1, Math.floor(ymax - 0.5)); y++) {
      const yc = y + 0.5, xs = [];
      for (let i = 0; i + 3 < P.length; i += 2) { const ay = P[i + 1], by = P[i + 3]; if ((ay <= yc) !== (by <= yc)) xs.push(P[i] + ((yc - ay) / (by - ay)) * (P[i + 2] - P[i])); }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x <= Math.min(GW - 1, Math.floor(xs[k + 1] - 0.5)); x++) {
        const i = y * GW + x;
        if (!lo[i] || (lo[i] & 15) > it.cls) { lo[i] = it.cls; hi[i] = 0; }
      }
    }
    continue;
  }
  // comprimento acumulado (para a rampa da ponte entre as duas cabeceiras)
  const segL = [];
  let total = 0;
  for (let i = 0; i + 3 < P.length; i += 2) { const l = Math.hypot(P[i + 2] - P[i], P[i + 3] - P[i + 1]); segL.push(total); total += l; }
  const centre = it.cls <= CLASS.secondary && r >= 2; // linha do meio só nas avenidas largas
  for (let s = 0, i = 0; i + 3 < P.length; i += 2, s++) {
    const ax = P[i], ay = P[i + 1], bx = P[i + 2], by = P[i + 3], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r)), x1 = Math.min(GW - 1, Math.ceil(Math.max(ax, bx) + r));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r)), y1 = Math.min(GH - 1, Math.ceil(Math.max(ay, by) + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = Math.max(0, Math.min(1, ((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / L));
      const d = Math.hypot(x + 0.5 - ax - u * dx, y + 0.5 - ay - u * dy);
      if (d > r) continue;
      const k = y * GW + x;
      let v = it.cls | (centre && d < 0.5 ? 32 : 0), h = 0;
      if (it.bridge) {
        // tabuleiro: rampa entre as cabeceiras; sobre a água, pelo menos BRIDGE_CLEAR acima dela
        const f = total ? (segL[s] + Math.sqrt(L) * u) / total : 0.5;
        const under = elevAt(ORIGIN.lon + ((x + 0.5 + gx0) * C) / mLon, ORIGIN.lat - ((y + 0.5 + gz0) * C) / mLat);
        let deck = it.e0 + (it.e1 - it.e0) * f;
        const mid = Math.min(f, 1 - f) * 2; // 0 nas cabeceiras, 1 no meio
        deck = Math.max(deck, Math.min(1, mid * 4) * (under < 0 ? BRIDGE_CLEAR : under + 5));
        v |= 16; h = Math.max(1, Math.min(255, Math.round(deck / DECK)));
      } else if (lo[k] & 16) continue; // não pinta rua comum por cima de ponte
      else if (lo[k] && (lo[k] & 15) < it.cls) continue; // classe maior já está ali
      lo[k] = v; hi[k] = h;
    }
  }
}
let cells = 0;
for (let i = 0; i < lo.length; i++) if (lo[i]) cells++;
console.log(`grade ${GW}×${GH} células de ${C} m, ${cells} com rua`);

// ---------- quadros RLE ----------
const TX = GW / TILE, TZ = GH / TILE;
const offs = new Uint32Array(TX * TZ).fill(0xffffffff);
const parts = [];
let pos = 0, used = 0;
for (let tz = 0; tz < TZ; tz++) for (let tx = 0; tx < TX; tx++) {
  const runs = [];
  let any = false;
  for (let z = 0; z < TILE; z++) {
    const row = (tz * TILE + z) * GW + tx * TILE;
    for (let x = 0; x < TILE;) {
      const a = lo[row + x], b = a ? hi[row + x] : 0;
      let n = 1;
      while (x + n < TILE && n < 255 && lo[row + x + n] === a && (!a || hi[row + x + n] === b)) n++;
      runs.push(n, a, b);
      if (a) any = true;
      x += n;
    }
  }
  if (!any) continue;
  offs[tz * TX + tx] = pos;
  parts.push(Uint8Array.from(runs));
  pos += runs.length; used++;
}
const raw = Buffer.concat([Buffer.from(offs.buffer), ...parts.map((p) => Buffer.from(p.buffer))]);
const gz = zlib.gzipSync(raw, { level: 9 });
fs.writeFileSync(path.join(OUT_DIR, ID + '-roads.bin'), gz);
fs.writeFileSync(path.join(OUT_DIR, ID + '-roads.json'), JSON.stringify({
  cell: CELL, tile: TILE, width: GW, height: GH, tilesX: TX, tilesZ: TZ,
  x0: +(gx0 * CELL).toFixed(3), z0: +(gz0 * CELL).toFixed(3), deckStep: DECK, classes: CLASS,
  source: '© colaboradores do OpenStreetMap (ODbL), via Overpass API', ways: items.length,
}, null, 2));
console.log(`${used} quadros com ruas; ${(raw.length / 1048576).toFixed(1)} MB sem compressão, ${(gz.length / 1048576).toFixed(2)} MB em gzip`);
