// Gera os prédios reais (OpenStreetMap) para os mundos com relevo real.
//
//   node scripts/bake-buildings.mjs [região]   (rio = padrão; ver src/maps/regions.json)  →  src/maps/<região>-buildings.bin e .json
//
// Fonte: contornos de prédios do OpenStreetMap (© colaboradores do OpenStreetMap, licença ODbL), baixados pela
// API Overpass em pedaços, um de cada vez. Os pedaços ficam guardados em scripts/.tiles/osm (fora do git).
//
// Saída: grade alinhada ao mundo do jogo, uma célula a cada CELL metros do jogo (0,5 m = 7 m reais no Rio).
// Cada célula tem 2 bytes: altura real / 2 m (0 = sem prédio) e estilo (bits 0-2) + variação de cor (bits 3-5).
// A grade é cortada em quadros de 64×64 células; cada quadro com prédios é guardado em RLE (corridas de
// [comprimento, altura, estilo]) e o arquivo todo é comprimido em gzip. Cabeçalho: Uint32 com o deslocamento
// de cada quadro (0xffffffff = vazio), depois os dados.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'src', 'maps');
const ID = process.argv[2] || 'rio';
const REG = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'regions.json'), 'utf8'))[ID];
if (!REG) throw new Error('região desconhecida: ' + ID);
const CACHE = path.join(ROOT, 'scripts', '.tiles', ID === 'rio' ? 'osm' : 'osm-' + ID);
const meta = JSON.parse(fs.readFileSync(path.join(OUT_DIR, ID + '.json'), 'utf8'));
const ORIGIN = { lat: REG.origin[0], lon: REG.origin[1] }; // igual ao realmap.js (src/maps/regions.json)
const SCALE = REG.scale, CELL = 0.5, TILE = 64, STEP = 0.05; // STEP: tamanho (graus) de cada pedido ao Overpass
const SERVERS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter'];

// estilos (iguais aos do world.js)
const ST = { HOUSE: 1, TOWER: 2, OFFICE: 3, INDUSTRIAL: 4, PUBLIC: 5, STADIUM: 6 };

// ---------- download ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function overpass(s, w, n, e) {
  const q = `[out:json][timeout:240];(way["building"](${s},${w},${n},${e});relation["building"](${s},${w},${n},${e}););out tags geom;`;
  for (let tryN = 0; tryN < 12; tryN++) {
    const url = SERVERS[tryN < 8 ? 0 : tryN % SERVERS.length]; // o primeiro costuma responder logo; o outro anda lotado
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'User-Agent': 'BiaCraft-map-baker', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(300e3) });
      const txt = await res.text();
      if (res.ok && txt.startsWith('{')) {
        const j = JSON.parse(txt);
        if (j.remark && /error|timed out/i.test(j.remark)) throw new Error(j.remark);
        return j;
      }
      throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      const wait = Math.min(120, 5 * 2 ** (tryN >> 2));
      console.log(`  ${url.split('/')[2]}: ${err.message.slice(0, 80)} — tentando de novo em ${wait}s`);
      await sleep(wait * 1000);
    }
  }
  throw new Error('Overpass não respondeu');
}
// guarda só o que interessa: [tipo+id, tags úteis, anéis (lon,lat achatados)]
const KEEP = ['building', 'height', 'building:levels', 'min_height', 'name', 'amenity', 'leisure'];
function compact(j) {
  const out = [];
  for (const el of j.elements) {
    const t = {};
    for (const k of KEEP) if (el.tags?.[k]) t[k] = el.tags[k];
    const rings = [];
    const flat = (g) => g.flatMap((p) => [+p.lon.toFixed(6), +p.lat.toFixed(6)]);
    if (el.type === 'way' && el.geometry) rings.push(flat(el.geometry));
    else if (el.type === 'relation') for (const mb of el.members || []) if (mb.geometry && (mb.role === 'outer' || mb.role === 'inner')) rings.push(flat(mb.geometry.filter(Boolean)));
    if (rings.length) out.push([el.type[0] + el.id, t, rings]);
  }
  return out;
}
async function download() {
  fs.mkdirSync(CACHE, { recursive: true });
  // os pedaços são numerados a partir do canto da área: área mudou = pedaços guardados não valem mais
  const bbFile = path.join(CACHE, 'area.json'), bb = JSON.stringify([meta.west, meta.east, meta.south, meta.north]);
  if (fs.existsSync(bbFile) && fs.readFileSync(bbFile, 'utf8') !== bb) throw new Error(`a área de ${ID} mudou: apague ${CACHE} e rode de novo`);
  fs.writeFileSync(bbFile, bb);
  const nx = Math.ceil((meta.east - meta.west) / STEP - 1e-9), ny = Math.ceil((meta.north - meta.south) / STEP - 1e-9);
  const all = new Map();
  // começa pelos pedaços perto da origem (Copacabana no Rio) (assim um download interrompido já serve)
  const order = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) order.push([i, j]);
  const ci = (ORIGIN.lon - meta.west) / STEP, cj = (ORIGIN.lat - meta.south) / STEP;
  order.sort((a, b) => Math.hypot(a[0] + 0.5 - ci, a[1] + 0.5 - cj) - Math.hypot(b[0] + 0.5 - ci, b[1] + 0.5 - cj));
  let k = 0;
  for (const [i, j] of order) {
    k++;
    const file = path.join(CACHE, `b-${i}-${j}.json`);
    let list;
    if (fs.existsSync(file)) list = JSON.parse(fs.readFileSync(file, 'utf8'));
    else if (process.env.ONLY_CACHED) continue; // ONLY_CACHED=1: usa só os pedaços já baixados
    else {
      const w = +(meta.west + i * STEP).toFixed(4), s = +(meta.south + j * STEP).toFixed(4);
      const e = +Math.min(meta.east, w + STEP).toFixed(4), n = +Math.min(meta.north, s + STEP).toFixed(4);
      process.stdout.write(`pedaço ${k}/${nx * ny} (${s},${w}) … `);
      list = compact(await overpass(s, w, n, e));
      console.log(`${list.length} prédios`);
      fs.writeFileSync(file, JSON.stringify(list));
      await sleep(1500); // educação com o servidor
    }
    for (const b of list) all.set(b[0], b);
  }
  return [...all.values()];
}

// ---------- alturas ----------
const latMid = (meta.north + meta.south) / 2;
const mLon = 111320 * Math.cos((latMid * Math.PI) / 180), mLat = 110574;
const toM = (lon, lat) => [(lon - ORIGIN.lon) * mLon, -(lat - ORIGIN.lat) * mLat]; // metros reais (x leste, z sul)
const num = (v) => { const f = parseFloat(String(v).replace(',', '.')); return Number.isFinite(f) ? f : null; };
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; }
function area(r) { let a = 0; for (let i = 0; i + 3 < r.length; i += 2) a += r[i] * r[i + 3] - r[i + 2] * r[i + 1]; return Math.abs(a) / 2; }

function knownHeight(t) {
  let h = num(t.height);
  if (h != null && h > 1 && h < 400) return h;
  const lv = num(t['building:levels']);
  if (lv != null && lv >= 1 && lv < 120) return lv * 3 + 1;
  return null;
}
function styleOf(t, h, a) {
  const b = t.building;
  if (b === 'stadium' || b === 'grandstand' || t.leisure === 'stadium') return ST.STADIUM;
  if (['church', 'cathedral', 'chapel', 'mosque', 'temple', 'public', 'civic', 'government', 'museum', 'school', 'university', 'hospital', 'train_station', 'transportation'].includes(b) || ['place_of_worship', 'theatre', 'townhall'].includes(t.amenity)) return ST.PUBLIC;
  if (['industrial', 'warehouse', 'manufacture', 'hangar', 'roof', 'garage', 'garages', 'shed', 'service', 'storage_tank', 'parking', 'greenhouse'].includes(b)) return ST.INDUSTRIAL;
  if (['office', 'commercial', 'retail', 'hotel', 'supermarket'].includes(b)) return h >= 18 ? ST.OFFICE : ST.HOUSE;
  if (h >= 13) return ST.TOWER;
  if (a > 2500 && h < 13) return ST.INDUSTRIAL;
  return ST.HOUSE;
}

// ---------- principal ----------
const buildings = await download();
console.log(`${buildings.length} prédios no total`);
// prepara: anéis em metros, área, altura conhecida
const items = [];
for (const [id, t, rings] of buildings) {
  if (t.building === 'no' || t.building === 'construction' && !knownHeight(t)) continue;
  const rm = rings.map((r) => { const o = []; for (let i = 0; i < r.length; i += 2) o.push(...toM(r[i], r[i + 1])); return o; }).filter((r) => r.length >= 6);
  if (!rm.length) continue;
  let a = 0, cx = 0, cz = 0, n = 0;
  for (const r of rm) { a += area(r) * (rm.length > 1 && r === rm[0] ? 1 : 1); for (let i = 0; i < r.length; i += 2) { cx += r[i]; cz += r[i + 1]; n++; } }
  if (rm.length > 1) a = area(rm[0]); // multipolígono: área do anel de fora (aproximada)
  items.push({ id, t, rings: rm, a, cx: cx / n, cz: cz / n, h: knownHeight(t) });
}
// altura dos prédios sem dado: mediana das alturas conhecidas de prédios de tamanho parecido ali perto (baldes de 300 m)
const BK = 300, buckets = new Map();
const bkey = (x, z) => Math.floor(x / BK) + ',' + Math.floor(z / BK);
for (const it of items) if (it.h != null && it.a > 120) {
  const k = bkey(it.cx, it.cz);
  if (!buckets.has(k)) buckets.set(k, []);
  buckets.get(k).push(it.h);
}
const median = (arr) => { const s = [...arr].sort((a, b) => a - b); return s[s.length >> 1]; };
const medCache = new Map();
function localMedian(x, z) {
  const k = bkey(x, z);
  if (medCache.has(k)) return medCache.get(k);
  const bx = Math.floor(x / BK), bz = Math.floor(z / BK), vals = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) vals.push(...(buckets.get(bx + dx + ',' + (bz + dz)) || []));
  const r = vals.length >= 6 ? { med: median(vals), tall: vals.filter((v) => v >= 18).length / vals.length } : null;
  medCache.set(k, r);
  return r;
}
let guessed = 0;
for (const it of items) {
  if (it.h != null) continue;
  guessed++;
  const t = it.t, b = t.building, r = hash(it.id), a = it.a;
  let h;
  if (b === 'house' || b === 'detached' || b === 'semidetached_house' || b === 'terrace' || b === 'bungalow') h = 5 + r * 4;
  else if (['garage', 'garages', 'shed', 'roof', 'kiosk', 'hut', 'cabin', 'carport'].includes(b)) h = 3 + r * 2;
  else if (['industrial', 'warehouse', 'manufacture', 'hangar', 'supermarket', 'retail'].includes(b)) h = 7 + r * 5;
  else if (b === 'stadium' || t.leisure === 'stadium') h = 30;
  else if (b === 'grandstand') h = 12 + r * 6; // arquibancadas (Sambódromo, estádios)
  else if (['church', 'cathedral'].includes(b)) h = 14 + r * 8;
  else {
    // "yes", "residential", "apartments", "commercial"…: copia o bairro quando há prédios altos conhecidos ali perto
    const loc = localMedian(it.cx, it.cz);
    const big = a > 220;
    if (loc && big && loc.tall > 0.3) h = Math.max(9, loc.med * (0.75 + r * 0.5));
    else if (b === 'apartments') h = big ? 15 + r * 20 : 10 + r * 5;
    else if (b === 'commercial' || b === 'office' || b === 'hotel') h = big ? 12 + r * 18 : 7 + r * 4;
    else if (a > 3000) h = 8 + r * 4; // galpão
    else h = a < 90 ? 4 + r * 3 : 5 + r * 5; // casa / sobrado
  }
  it.h = h;
}
// marcos que o OSM não tem como prédio: o anel do Maracanã (arquibancada elíptica com o campo aberto no meio)
const ellipse = (cx, cz, rx, rz, n = 48) => { const o = []; for (let k = 0; k <= n; k++) { const a = (k / n) * Math.PI * 2; o.push(cx + Math.cos(a) * rx, cz + Math.sin(a) * rz); } return o; };
if (ID === 'rio') {
  const [mx, mz] = toM(-43.23017, -22.91217);
  items.push({ id: 'maracana', t: { building: 'stadium' }, rings: [ellipse(mx, mz, 160, 140), ellipse(mx, mz, 100, 78)], a: 50000, cx: mx, cz: mz, h: 32 });
}
console.log(`${items.length} contornos, ${guessed} com altura estimada`);

// ---------- rasterização ----------
const C = CELL * SCALE; // metros reais por célula
const [X0, Z0] = toM(meta.west, meta.north), [X1, Z1] = toM(meta.east, meta.south);
const gx0 = Math.floor(X0 / C), gz0 = Math.floor(Z0 / C);
const GW = Math.ceil((X1 - X0) / C / TILE) * TILE, GH = Math.ceil((Z1 - Z0) / C / TILE) * TILE;
const hgt = new Uint8Array(GW * GH), sty = new Uint8Array(GW * GH);
// menores primeiro: o maior/mais alto ganha nas sobreposições (anexos dentro de prédios etc.)
items.sort((a, b) => a.h - b.h);
let cells = 0;
for (const it of items) {
  const hv = Math.max(1, Math.min(255, Math.round(it.h / 2)));
  const sv = styleOf(it.t, it.h, it.a) | (Math.floor(hash(it.id + 'c') * 8) << 3);
  // varredura par-ímpar com todos os segmentos (vale para multipolígonos com pátio, como o Maracanã)
  const segs = [];
  let zmin = 1e9, zmax = -1e9;
  for (const r of it.rings) for (let i = 0; i + 3 < r.length; i += 2) {
    const ax = r[i] / C - gx0, az = r[i + 1] / C - gz0, bx = r[i + 2] / C - gx0, bz = r[i + 3] / C - gz0;
    segs.push(ax, az, bx, bz);
    zmin = Math.min(zmin, az, bz); zmax = Math.max(zmax, az, bz);
  }
  let hit = false;
  const put = (x, z) => {
    if (x < 0 || z < 0 || x >= GW || z >= GH) return;
    const i = z * GW + x;
    if (hgt[i] <= hv) { if (!hgt[i]) cells++; hgt[i] = hv; sty[i] = sv; }
    hit = true;
  };
  for (let z = Math.max(0, Math.ceil(zmin - 0.5)); z <= Math.min(GH - 1, Math.floor(zmax - 0.5)); z++) {
    const zc = z + 0.5, xs = [];
    for (let s = 0; s < segs.length; s += 4) {
      const az = segs[s + 1], bz = segs[s + 3];
      if ((az <= zc) !== (bz <= zc)) xs.push(segs[s] + ((zc - az) / (bz - az)) * (segs[s + 2] - segs[s]));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.ceil(xs[k] - 0.5); x <= Math.floor(xs[k + 1] - 0.5); x++) put(x, z);
  }
  if (!hit && it.a > 30) put(Math.floor(it.cx / C - gx0), Math.floor(it.cz / C - gz0)); // prédio menor que a célula
}
console.log(`grade ${GW}×${GH} células de ${C} m, ${cells} com prédio`);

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
      const h = hgt[row + x], s = h ? sty[row + x] : 0;
      let n = 1;
      while (x + n < TILE && n < 255 && hgt[row + x + n] === h && (!h || sty[row + x + n] === s)) n++;
      runs.push(n, h, s);
      if (h) any = true;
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
fs.writeFileSync(path.join(OUT_DIR, ID + '-buildings.bin'), gz);
fs.writeFileSync(path.join(OUT_DIR, ID + '-buildings.json'), JSON.stringify({
  cell: CELL, tile: TILE, width: GW, height: GH, tilesX: TX, tilesZ: TZ,
  x0: +(gx0 * CELL).toFixed(3), z0: +(gz0 * CELL).toFixed(3), heightStep: 2,
  styles: { house: 1, tower: 2, office: 3, industrial: 4, public: 5, stadium: 6 },
  source: '© colaboradores do OpenStreetMap (ODbL), via Overpass API', buildings: items.length,
}, null, 2));
console.log(`${used} quadros com prédios; ${(raw.length / 1048576).toFixed(1)} MB sem compressão, ${(gz.length / 1048576).toFixed(2)} MB em gzip`);
