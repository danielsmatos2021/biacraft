// Gera o mapa de relevo real de uma região para os tipos de mundo com relevo real.
//
//   node scripts/bake-map.mjs [região]     (rio = padrão; ver src/maps/regions.json)  →  src/maps/<região>.png e .json
//
// Fonte: "Terrain Tiles" (dados abertos na AWS, formato terrarium), que juntam SRTM, GMTED, ETOPO1 e outros.
// Atribuição: https://github.com/tilezen/joerd/blob/master/docs/attribution.md
// Rios e lagos (regiões com water: true): máscara de água do OpenStreetMap (© colaboradores do OSM, ODbL),
// baixada pela API Overpass, porque o relevo não marca rio.
//
// Saída: PNG em tons de cinza numa grade lon/lat regular (cada pixel ~STEP metros). Valor do pixel:
//   0..40   água — profundidade = (40 - v) * waterStep m
//   41..255 terra — altitude = landBase + (v - 41) * landStep m
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = process.env.MAP_OUT || path.join(ROOT, 'src', 'maps'); // MAP_OUT: outra pasta (para conferir)
const CACHE = path.join(ROOT, 'scripts', '.tiles'); // peças baixadas (não vão para o git)

// regiões: src/maps/regions.json (lido também pelo jogo e pelos outros scripts). Os parâmetros do relevo ficam em "bake":
//   west/east/south/north  área (graus)             zoom, step   zoom das peças e metros reais por pixel na saída
//   landBase  altitude (m) que fica no nível da água; "auto" = nível do rio principal (água do OSM) ou o ponto mais baixo
//   landStep, waterStep  metros por valor de pixel (landStep "auto": cabe o relevo todo em 214 valores)
//   water  máscara de rios/lagos do OSM; sea  mar pelo relevo também (cidades do litoral com rios/lagoas)
//   blur  passadas de suavização; bank  distância (m) em que o chão desce até a água; pondMax  lagoas acima disso ficam de fora
//   bigRivers  [[trecho do nome, largura em m], ...] para rios desenhados só como linha
//   lineMax  rio em linha só onde o chão está até isso (m) acima do landBase (e sem os canalizados); evita valas no alto
//   check  [[nome, lat, lon], ...] lugares conferidos no fim (as "places" da região também entram)
const ALL = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'maps', 'regions.json'), 'utf8'));
const ID = process.argv[2] || 'rio';
if (!ALL[ID]?.bake) throw new Error('região desconhecida: ' + process.argv[2] + ' (use ' + Object.keys(ALL).join(', ') + ')');
const REGION = { id: ID, name: ALL[ID].name, ...ALL[ID].bake };
REGION.check = REGION.check || (ALL[ID].places || []).slice(0, 12);

function percentile(arr, q) {
  const s = Float64Array.from(arr).sort();
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}

// ---------- PNG mínimo (sem dependências) ----------
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('não é PNG');
  let p = 8, w = 0, h = 0, type = 0, depth = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), name = buf.toString('ascii', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (name === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; type = data[9]; if (data[12]) throw new Error('PNG entrelaçado não suportado'); }
    else if (name === 'IDAT') idat.push(data);
    else if (name === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || ![2, 6].includes(type)) throw new Error(`PNG tipo ${type}/${depth} não suportado`);
  const bpp = type === 6 ? 4 : 3, stride = w * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = out.subarray(y * stride, (y + 1) * stride), up = y ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? row[i - bpp] : 0, b = up ? up[i] : 0, c = up && i >= bpp ? up[i - bpp] : 0;
      let v = src[i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      row[i] = v & 255;
    }
  }
  return { w, h, bpp, data: out };
}
const crcTable = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(buf) { let c = -1; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(name, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const nd = Buffer.concat([Buffer.from(name, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(nd));
  return Buffer.concat([len, nd, crc]);
}
function encodeGray(w, h, px) {
  const raw = Buffer.alloc(h * (w + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w + 1)] = 1; // filtro "Sub": comprime bem relevo suave
    for (let x = 0; x < w; x++) raw[y * (w + 1) + 1 + x] = (px[y * w + x] - (x ? px[y * w + x - 1] : 0)) & 255;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- peças de relevo ----------
const R = REGION, Z = R.zoom, N = 2 ** Z;
const lon2x = (lon) => ((lon + 180) / 360) * N * 256;
const lat2y = (lat) => { const s = Math.sin((lat * Math.PI) / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N * 256; };
const tiles = new Map();
async function tile(tx, ty) {
  const k = tx + ',' + ty;
  if (tiles.has(k)) return tiles.get(k);
  const file = path.join(CACHE, `${Z}-${tx}-${ty}.png`);
  let buf;
  if (fs.existsSync(file)) buf = fs.readFileSync(file);
  else {
    const res = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${tx}/${ty}.png`);
    if (!res.ok) throw new Error(`peça ${k}: HTTP ${res.status}`);
    buf = Buffer.from(await res.arrayBuffer());
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(file, buf);
  }
  const t = decodePng(buf);
  // altitude em metros; pixels sem dado (valores absurdos, "buracos" do SRTM) são preenchidos com a média dos vizinhos
  const e = new Float32Array(256 * 256);
  for (let i = 0; i < e.length; i++) e[i] = t.data[i * t.bpp] * 256 + t.data[i * t.bpp + 1] + t.data[i * t.bpp + 2] / 256 - 32768;
  fillHoles(e);
  tiles.set(k, e);
  return e;
}
const NODATA = -500;
function fillHoles(e) {
  for (let pass = 0; pass < 200; pass++) {
    const next = [];
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      if (e[y * 256 + x] >= NODATA) continue;
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx > 255 || yy > 255) continue;
        const v = e[yy * 256 + xx];
        if (v >= NODATA) { s += v; n++; }
      }
      if (n) next.push([y * 256 + x, s / n]);
    }
    if (!next.length) break;
    for (const [i, v] of next) e[i] = v;
  }
  for (let i = 0; i < e.length; i++) if (e[i] < NODATA) e[i] = -10; // peça inteira sem dado: mar raso
}
async function preload() {
  const x0 = Math.floor(lon2x(R.west) / 256), x1 = Math.floor(lon2x(R.east) / 256);
  const y0 = Math.floor(lat2y(R.north) / 256), y1 = Math.floor(lat2y(R.south) / 256);
  const list = [];
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) list.push([tx, ty]);
  console.log(`baixando ${list.length} peças de relevo (zoom ${Z})…`);
  for (let i = 0; i < list.length; i += 8) await Promise.all(list.slice(i, i + 8).map(([a, b]) => tile(a, b)));
}
// altitude (m) num pixel global da projeção web mercator
function elevPx(gx, gy) {
  return tiles.get(Math.floor(gx / 256) + ',' + Math.floor(gy / 256))[(gy & 255) * 256 + (gx & 255)];
}
function elev(lon, lat) {
  const fx = lon2x(lon) - 0.5, fy = lat2y(lat) - 0.5;
  const x = Math.floor(fx), y = Math.floor(fy), ax = fx - x, ay = fy - y;
  return (elevPx(x, y) * (1 - ax) + elevPx(x + 1, y) * ax) * (1 - ay) + (elevPx(x, y + 1) * (1 - ax) + elevPx(x + 1, y + 1) * ax) * ay;
}

await preload();
const latMid = (R.north + R.south) / 2;
const mPerLon = 111320 * Math.cos((latMid * Math.PI) / 180), mPerLat = 110574;
const W = Math.round(((R.east - R.west) * mPerLon) / R.step), H = Math.round(((R.north - R.south) * mPerLat) / R.step);
const px = new Uint8Array(W * H);
let maxE = -1e9, minE = 1e9;
const E = new Float64Array(W * H);
for (let y = 0; y < H; y++) {
  const lat = R.north - ((y + 0.5) / H) * (R.north - R.south);
  for (let x = 0; x < W; x++) E[y * W + x] = elev(R.west + ((x + 0.5) / W) * (R.east - R.west), lat);
}
// suavização (caixa 3×3, algumas passadas): tira o "chuvisco" do SRTM em cidade plana
for (let p = 0; p < (R.blur || 0); p++) {
  const t = E.slice();
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += t[(y + dy) * W + x + dx];
    E[y * W + x] = s / 9;
  }
}
let base = typeof R.landBase === 'number' ? R.landBase : 0;
const water = R.water ? await waterMask(W, H) : null;
if (R.landBase === 'auto' && !water) base = R.landBase = percentile(E, 0.005);
if (R.sea) {
  // litoral: o mar é o lado de lá da linha da costa do OSM (o relevo perto da costa é impreciso); a profundidade vem do relevo
  const sea = await seaMask(W, H);
  for (let i = 0; i < W * H; i++) if (sea[i] && !water[i]) water[i] = Math.max(1, Math.min(30, base - E[i]));
}
if (R.landStep === 'auto') R.landStep = Math.max(1, Math.ceil((percentile(E, 0.999) - base) / 200));
if (water && R.bank) {
  // margens: o SRTM mede a copa das árvores e não vê o rio; perto da água o chão desce suave até o nível do rio
  const D = new Float32Array(W * H).fill(1e9);
  for (let i = 0; i < W * H; i++) if (water[i]) D[i] = 0;
  const a = 1, b = Math.SQRT2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (x) D[i] = Math.min(D[i], D[i - 1] + a);
    if (y) { D[i] = Math.min(D[i], D[i - W] + a); if (x) D[i] = Math.min(D[i], D[i - W - 1] + b); if (x < W - 1) D[i] = Math.min(D[i], D[i - W + 1] + b); }
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x;
    if (x < W - 1) D[i] = Math.min(D[i], D[i + 1] + a);
    if (y < H - 1) { D[i] = Math.min(D[i], D[i + W] + a); if (x < W - 1) D[i] = Math.min(D[i], D[i + W + 1] + b); if (x) D[i] = Math.min(D[i], D[i + W - 1] + b); }
  }
  for (let i = 0; i < W * H; i++) {
    if (water[i]) continue;
    const t = Math.min(1, (D[i] * R.step) / R.bank), k = t * t * (3 - 2 * t);
    const lo = base + 1.5;
    E[i] = lo + (E[i] - lo) * k;
  }
}
for (let i = 0; i < W * H; i++) {
  const e = E[i] - base;
  maxE = Math.max(maxE, E[i]); minE = Math.min(minE, E[i]);
  if (water) px[i] = water[i] ? Math.max(0, 40 - Math.round(water[i] / R.waterStep)) : Math.min(255, 41 + Math.max(1, Math.round(e / R.landStep)));
  else px[i] = e > 0.5 ? Math.min(255, 41 + Math.round(e / R.landStep)) : Math.max(0, 40 - Math.round(-e / R.waterStep));
}
fs.mkdirSync(OUT_DIR, { recursive: true });
const png = encodeGray(W, H, px);
fs.writeFileSync(path.join(OUT_DIR, R.id + '.png'), png);
const meta = {
  id: R.id, name: R.name, west: R.west, east: R.east, south: R.south, north: R.north, width: W, height: H,
  landStep: R.landStep, waterStep: R.waterStep, source: 'Terrain Tiles (AWS Open Data: SRTM, GMTED, ETOPO1…)',
};
if (base) meta.landBase = +base.toFixed(1);
if (water) meta.water = 'OpenStreetMap (ODbL), via Overpass API';
fs.writeFileSync(path.join(OUT_DIR, R.id + '.json'), JSON.stringify(meta, null, 2));
const relief = percentile(E, 0.995) - base;
console.log(`mapa ${W}×${H} px (${(png.length / 1048576).toFixed(1)} MB), altitude ${minE.toFixed(0)} a ${maxE.toFixed(0)} m; landBase ${base.toFixed(0)} m, landStep ${R.landStep}`);
console.log(`  relevo até ${relief.toFixed(0)} m acima do landBase (99,5%): vscale sugerido ${Math.max(3, Math.ceil(relief / 60))} (regions.json: ${ALL[ID].vscale})`);
// conferência: alguns lugares conhecidos
for (const [n, lat, lon] of R.check) if (lon > R.west && lon < R.east && lat > R.south && lat < R.north) console.log(`  ${n}: ${elev(lon, lat).toFixed(0)} m`);

// ---------- máscara de água (OSM) ----------
// devolve, por pixel, a profundidade (m) da água (0 = terra): polígonos de água/margem de rio + linhas de rio com largura
async function waterMask(W, H) {
  const file = path.join(CACHE, `water-${R.id}.json`), bb = `${R.south},${R.west},${R.north},${R.east}`;
  let j;
  if (fs.existsSync(file)) j = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!j || (j.bbox && j.bbox !== bb)) { // guardado de outra área: baixa de novo
    const q = `[out:json][timeout:240];(way["natural"="water"](${bb});relation["natural"="water"](${bb});way["waterway"="riverbank"](${bb});relation["waterway"="riverbank"](${bb});way["waterway"~"^(river|canal)$"](${bb}););out geom;`; // "out geom" traz os membros das relações (lagos e rios grandes)
    j = await overpass(q);
    j.bbox = bb;
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(j));
  }
  const mask = new Float32Array(W * H);
  const toPx = (p) => [((p.lon - R.west) / (R.east - R.west)) * W, ((R.north - p.lat) / (R.north - R.south)) * H];
  let nPoly = 0, nLine = 0;
  const polys = [];
  // rio desenhado só como linha: faixa com a largura da etiqueta "width" (ou um padrão)
  const drawLine = (t, lines) => {
    const big = (R.bigRivers || []).find(([k]) => new RegExp(k, 'i').test(t.name || ''));
    const wm = parseFloat(t.width) || (t.waterway === 'river' ? (big ? big[1] : 35) : 12);
    const r = wm / 2 / R.step, depth = Math.min(4, 1 + wm / 60);
    for (const g of lines) for (let i = 0; i + 1 < g.length; i++) {
      const [ax, ay] = toPx(g[i]), [bx, by] = toPx(g[i + 1]);
      const x0 = Math.floor(Math.min(ax, bx) - r - 1), x1 = Math.ceil(Math.max(ax, bx) + r + 1), y0 = Math.floor(Math.min(ay, by) - r - 1), y1 = Math.ceil(Math.max(ay, by) + r + 1);
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
      for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) {
        const u = Math.max(0, Math.min(1, ((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / L));
        const d = Math.hypot(x + 0.5 - ax - u * dx, y + 0.5 - ay - u * dy);
        if (d <= Math.max(0.5, r) && !(R.lineMax != null && E[y * W + x] - base > R.lineMax)) mask[y * W + x] = Math.max(mask[y * W + x], depth);
      }
    }
    nLine++;
  };
  const later = [], rivV = []; // landBase "auto": as linhas esperam o nível do rio (lineMax depende dele)
  for (const el of j.elements) {
    const t = el.tags || {};
    const lines = el.type === 'way' ? [el.geometry || []] : (el.members || []).filter((m) => m.geometry && (m.role === 'outer' || m.role === 'inner')).map((m) => m.geometry.filter(Boolean));
    if (t.waterway === 'river' || t.waterway === 'canal') {
      if (R.lineMax != null && t.tunnel && t.tunnel !== 'no') continue; // córrego canalizado por baixo da cidade
      if (R.landBase !== 'auto') { drawLine(t, lines); continue; }
      later.push([t, lines]);
      if (t.waterway === 'river') for (const g of lines) for (const q of g) {
        const [x, y] = toPx(q);
        if (x >= 0 && y >= 0 && x < W && y < H) rivV.push(E[Math.floor(y) * W + Math.floor(x)]);
      }
      continue;
    }
    // polígono (lago, lagoa, margem de rio): varredura par-ímpar com todos os segmentos
    const river = t.water === 'river' || t.waterway === 'riverbank';
    const depth = river ? 4 : 2.5;
    const segs = [];
    for (const g of lines) for (let i = 0; i + 1 < g.length; i++) segs.push(...toPx(g[i]), ...toPx(g[i + 1]));
    if (!segs.length) continue;
    const cells = [];
    let ymin = 1e9, ymax = -1e9;
    for (let s = 1; s < segs.length; s += 2) { ymin = Math.min(ymin, segs[s]); ymax = Math.max(ymax, segs[s]); }
    for (let y = Math.max(0, Math.ceil(ymin - 0.5)); y <= Math.min(H - 1, Math.floor(ymax - 0.5)); y++) {
      const yc = y + 0.5, xs = [];
      for (let s = 0; s < segs.length; s += 4) {
        const ay = segs[s + 1], by = segs[s + 3];
        if ((ay <= yc) !== (by <= yc)) xs.push(segs[s] + ((yc - ay) / (by - ay)) * (segs[s + 2] - segs[s]));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x <= Math.min(W - 1, Math.floor(xs[k + 1] - 0.5)); x++) cells.push(y * W + x);
    }
    if (cells.length) polys.push({ cells: Int32Array.from(cells), river, depth });
  }
  if (R.landBase === 'auto') {
    // nível do rio principal: altitude baixa (10%) dos pixels de rio; sem rio, o ponto mais baixo do mapa
    const riv = [];
    for (const p of polys) if (p.river) for (const i of p.cells) riv.push(E[i]);
    for (let i = 0; i < riv.length; i += 50) rivV.push(riv[i]); // polígonos de rio pesam como vértices
    base = R.landBase = rivV.length > 20 ? percentile(rivV, 0.1) : percentile(E, 0.005);
    for (const [t, lines] of later) drawLine(t, lines);
  }
  for (const { cells, river, depth } of polys) {
    // lagoa no alto (acima do nível do rio + pondMax): fica de fora (viraria um buraco até o nível da água)
    let me = 0;
    for (const i of cells) me += E[i];
    if (!river && me / cells.length - (R.landBase || 0) > (R.pondMax ?? 1e9)) continue;
    // rio em polígono (lineMax): só onde o chão está perto do nível do rio (igarapé no alto viraria vala)
    for (const i of cells) if (!(river && R.lineMax != null && E[i] - base > R.lineMax)) mask[i] = Math.max(mask[i], depth);
    nPoly++;
  }
  console.log(`água do OSM: ${nPoly} polígonos, ${nLine} rios em linha`);
  return mask;
}
// mar pela linha da costa (natural=coastline, terra à esquerda do sentido da linha). A linha do OSM às vezes tem falhas,
// então nada de "balde de tinta": cada pixel a até ~5 km da costa olha o trecho de costa mais perto e vê de que lado está;
// mais longe que isso vale o relevo (abaixo de 0,5 m = mar). Devolve 1 = mar.
async function seaMask(W, H) {
  const file = path.join(CACHE, `coast-${R.id}.json`), bb = `${R.south},${R.west},${R.north},${R.east}`;
  let j;
  if (fs.existsSync(file)) j = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!j || j.bbox !== bb) {
    j = await overpass(`[out:json][timeout:240];way["natural"="coastline"](${bb});out geom;`);
    j.bbox = bb;
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(j));
  }
  const toPx = (p) => [((p.lon - R.west) / (R.east - R.west)) * W, ((R.north - p.lat) / (R.north - R.south)) * H];
  const segs = []; // ax, ay, bx, by
  for (const el of j.elements) {
    const g = (el.geometry || []).filter(Boolean).map(toPx);
    for (let i = 0; i + 1 < g.length; i++) segs.push(...g[i], ...g[i + 1]);
  }
  // direita do sentido (na tela o y cresce para o sul): (-dy, dx) → 1 = mar
  const side = (si, px, py) => ((px - segs[si * 4]) * -(segs[si * 4 + 3] - segs[si * 4 + 1]) + (py - segs[si * 4 + 1]) * (segs[si * 4 + 2] - segs[si * 4]) > 0 ? 1 : 0);
  const ends = new Map(); // 's'/'e' + vértice → trecho que começa/termina ali
  for (let si = 0; si < segs.length / 4; si++) {
    ends.set('s' + segs[si * 4].toFixed(3) + ',' + segs[si * 4 + 1].toFixed(3), si);
    ends.set('e' + segs[si * 4 + 2].toFixed(3) + ',' + segs[si * 4 + 3].toFixed(3), si);
  }
  // segmentos em baldes de G×G pixels, para achar o mais perto rápido
  const G = 16, GX = Math.ceil(W / G), GY = Math.ceil(H / G), buckets = new Map();
  for (let si = 0; si < segs.length / 4; si++) {
    const ax = segs[si * 4], ay = segs[si * 4 + 1], bx = segs[si * 4 + 2], by = segs[si * 4 + 3];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (G / 2)));
    for (let k = 0; k <= n; k++) {
      const cx = Math.floor((ax + ((bx - ax) * k) / n) / G), cy = Math.floor((ay + ((by - ay) * k) / n) / G);
      if (cx < -1 || cy < -1 || cx > GX || cy > GY) continue;
      const key = cy * (GX + 2) + cx;
      if (!buckets.has(key)) buckets.set(key, new Set());
      buckets.get(key).add(si);
    }
  }
  const RMAX = 5000 / R.step, rings = Math.ceil(RMAX / G) + 1;
  const segDist = (si, px, py) => {
    const ax = segs[si * 4], ay = segs[si * 4 + 1], dx = segs[si * 4 + 2] - ax, dy = segs[si * 4 + 3] - ay;
    const u = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
    return [Math.hypot(px - ax - u * dx, py - ay - u * dy), u];
  };
  // candidatos por balde: os trechos que podem ser o mais perto de algum pixel do balde
  const candOf = (cx, cy) => {
    const ox = (cx + 0.5) * G, oy = (cy + 0.5) * G;
    let dc = 1e9;
    for (let r = 0; r <= rings; r++) {
      if ((r - 1) * G > dc) break;
      for (let yy = cy - r; yy <= cy + r; yy++) for (let xx = cx - r; xx <= cx + r; xx++) {
        if (Math.max(Math.abs(yy - cy), Math.abs(xx - cx)) !== r) continue;
        const set = buckets.get(yy * (GX + 2) + xx);
        if (set) for (const si of set) dc = Math.min(dc, segDist(si, ox, oy)[0]);
      }
    }
    if (dc > RMAX + G) return [];
    const reach = dc + G * 1.5, rr = Math.ceil(reach / G) + 1, out = new Set();
    for (let yy = cy - rr; yy <= cy + rr; yy++) for (let xx = cx - rr; xx <= cx + rr; xx++) {
      const set = buckets.get(yy * (GX + 2) + xx);
      if (set) for (const si of set) if (segDist(si, ox, oy)[0] <= reach) out.add(si);
    }
    return [...out];
  };
  const cands = new Map();
  const sea = new Uint8Array(W * H);
  let n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (E[i] - base > 20) continue; // terra alta nunca é mar
    const px = x + 0.5, py = y + 0.5, ck = Math.floor(y / G) * GX + Math.floor(x / G);
    if (!cands.has(ck)) cands.set(ck, candOf(Math.floor(x / G), Math.floor(y / G)));
    let best = 1e9, bs = -1, bu = 0.5;
    for (const si of cands.get(ck)) {
      const [d, u] = segDist(si, px, py);
      if (d < best) { best = d; bs = si; bu = u; }
    }
    // longe da costa (mais de 5 km): vale o relevo
    if (bs < 0 || best > RMAX) sea[i] = E[i] - base < 0.5 ? 1 : 0;
    else if (bu > 0 && bu < 1) sea[i] = side(bs, px, py);
    else {
      // o mais perto é um vértice: decide pelos dois trechos que se encontram nele (senão saem "cunhas" de mar/terra)
      const k = bu <= 0 ? bs * 4 : bs * 4 + 2, key = segs[k].toFixed(3) + ',' + segs[k + 1].toFixed(3);
      const inS = bu <= 0 ? ends.get('e' + key) : bs, outS = bu <= 0 ? bs : ends.get('s' + key);
      if (inS == null || outS == null) sea[i] = side(bs, px, py);
      else {
        const sA = side(inS, px, py), sB = side(outS, px, py);
        const turn = (segs[inS * 4 + 2] - segs[inS * 4]) * (segs[outS * 4 + 3] - segs[outS * 4 + 1]) - (segs[inS * 4 + 3] - segs[inS * 4 + 1]) * (segs[outS * 4 + 2] - segs[outS * 4]);
        // na tela (y para baixo) turn > 0 = curva para a direita = o mar fica do lado de dentro
        sea[i] = turn > 0 ? sA & sB : sA | sB;
      }
    }
    n += sea[i];
  }
  console.log(`mar pela linha da costa: ${j.elements.length} trechos, ${((n / (W * H)) * 100).toFixed(0)}% da área`);
  return sea;
}
async function overpass(q) {
  const servers = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter'];
  for (let n = 0; n < 12; n++) {
    const url = servers[n < 8 ? 0 : n % 2];
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'User-Agent': 'BiaCraft-map-baker', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(300e3) });
      const txt = await res.text();
      if (res.ok && txt.startsWith('{')) return JSON.parse(txt);
      throw new Error('HTTP ' + res.status);
    } catch (e) {
      console.log(`  Overpass: ${e.message} — tentando de novo`);
      await new Promise((r) => setTimeout(r, Math.min(120, 5 * 2 ** (n >> 2)) * 1000));
    }
  }
  throw new Error('Overpass não respondeu');
}
