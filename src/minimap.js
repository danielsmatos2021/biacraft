import { userLS } from './userspace.js';
// Minimapa: terreno visto de cima (gira junto com o jogador), você no centro e os outros jogadores
// como pontos com o nome. Quem está longe aparece na borda com a distância. M muda o tamanho.
import { B, BLOCKS } from './blocks.js';
import { CS, CH, SEA } from './world.js';
import { S } from './config.js';

const COLORS = {
  [B.GRASS]: [92, 142, 58], [B.DIRT]: [124, 90, 60], [B.STONE]: [122, 122, 122], [B.SAND]: [214, 199, 146],
  [B.LOG]: [108, 80, 50], [B.LEAVES]: [52, 98, 40], [B.PLANKS]: [172, 136, 86], [B.COBBLE]: [108, 108, 108],
  [B.GLASS]: [190, 220, 230], [B.SNOW]: [240, 244, 250], [B.BRICK]: [150, 72, 56], [B.GRAVEL]: [132, 122, 116],
  [B.TABLE]: [160, 120, 75], [B.WOOL]: [232, 230, 224], [B.FURNACE]: [96, 96, 96], [B.FURNACE_LIT]: [150, 100, 60],
  [B.COAL_ORE]: [100, 100, 100], [B.IRON_ORE]: [140, 125, 115], [B.STONE_BRICK]: [118, 118, 118],
  [B.BOOKSHELF]: [150, 110, 70], [B.CHEST]: [150, 108, 58], [B.SANDSTONE]: [204, 184, 130],
  [B.IRON_BLOCK]: [212, 212, 218], [B.CACTUS]: [70, 128, 58],
};
const WATER = [46, 92, 168];
// cor de bloco novo (campo "color" em blocks.js), em cache
const hexCache = new Map();
const hexColor = (h) => {
  if (!h) return null;
  if (!hexCache.has(h)) hexCache.set(h, [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  return hexCache.get(h);
};
const SIZES = [0, 170, 330]; // escondido, normal, grande
const RANGE = [0, 48, 110];   // raio em metros
// cor fixa por nome
const playerColor = (name) => {
  let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360}, 85%, 60%)`;
};

export class Minimap {
  constructor(world, el) {
    this.world = world;
    this.canvas = el;
    this.ctx = el.getContext('2d');
    this.cache = new Map(); // chunk -> { ver, canvas 16x16 }
    this.mode = 1;
    try { const m = +userLS.getItem('voxel-realista-minimap'); if ([0, 1, 2].includes(m) && userLS.getItem('voxel-realista-minimap') !== null) this.mode = m; } catch { /* */ }
    this.t = 0;
    this.apply();
  }

  toggle() {
    this.mode = (this.mode + 1) % 3;
    try { userLS.setItem('voxel-realista-minimap', String(this.mode)); } catch { /* */ }
    this.apply();
    return this.mode;
  }
  apply() {
    const px = SIZES[this.mode], dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.style.display = px ? 'block' : 'none';
    this.canvas.style.width = this.canvas.style.height = px + 'px';
    this.canvas.width = this.canvas.height = Math.round(px * dpr);
    this.t = 0;
  }

  // imagem 16x16 (um pixel por coluna) do topo de um chunk
  chunkImage(c) {
    let e = this.cache.get(c);
    if (e && e.ver === c.ver) return e.canvas;
    if (!e) {
      const cv = document.createElement('canvas'); cv.width = cv.height = CS;
      e = { canvas: cv, ver: -1 };
      this.cache.set(c, e);
    }
    e.ver = c.ver;
    const ctx = e.canvas.getContext('2d');
    const img = ctx.createImageData(CS, CS);
    const tops = new Int16Array(CS * CS);
    const SLICE = CS * CS;
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      let y = CH - 1, b = 0;
      for (; y > 0; y--) {
        b = c.data[y * SLICE + z * CS + x];
        if (b !== B.AIR && !BLOCKS[b].cross) break;
      }
      tops[z * CS + x] = y;
      let col;
      if (BLOCKS[b].liquid) {
        // água mais escura quanto mais funda
        let d = 0; while (d < 20 && BLOCKS[c.data[(y - d - 1) * SLICE + z * CS + x]]?.liquid) d++;
        const k = 1 - Math.min(0.45, d * 0.035 * S * 2);
        col = WATER.map((v) => v * k);
      } else {
        col = COLORS[b] || hexColor(BLOCKS[b].color) || [120, 120, 120];
        // mais alto = mais claro; borda norte mais baixa = sombra (relevo)
        let k = 0.82 + Math.max(-0.25, Math.min(0.3, (y - SEA) * S / 60));
        const north = z > 0 ? tops[(z - 1) * CS + x] : y;
        if (north > y) k *= 0.82; else if (north < y) k *= 1.1;
        col = col.map((v) => v * k);
      }
      const i = (z * CS + x) * 4;
      img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return e.canvas;
  }

  // others: [{ name, pos }] em metros
  update(dt, player, others, markers = []) {
    if (!this.mode) return;
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 1 / 15;
    const ctx = this.ctx, W = this.canvas.width, R = W / 2;
    const range = RANGE[this.mode];               // metros até a borda
    const ppm = R / range;                        // pixels por metro
    const look = player.lookDir();
    const rot = -Math.PI / 2 - Math.atan2(look.z, look.x); // para onde você olha fica para cima
    const px = player.pos.x, pz = player.pos.z;

    ctx.clearRect(0, 0, W, W);
    ctx.save();
    ctx.beginPath(); ctx.arc(R, R, R - 1, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#0d1418'; ctx.fillRect(0, 0, W, W);
    ctx.translate(R, R); ctx.rotate(rot);
    ctx.imageSmoothingEnabled = false;
    // chunks dentro do raio
    const rb = range / S, bx = px / S, bz = pz / S;
    const c0x = Math.floor((bx - rb * 1.42) / CS), c1x = Math.floor((bx + rb * 1.42) / CS);
    const c0z = Math.floor((bz - rb * 1.42) / CS), c1z = Math.floor((bz + rb * 1.42) / CS);
    let built = 0;
    const cell = CS * S * ppm;
    for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) {
      const c = this.world.getChunk(cx, cz);
      if (!c || !c.mesh) continue;
      const e = this.cache.get(c);
      if (!e || e.ver !== c.ver) { if (built > 6) { if (!e) continue; } else { built++; this.chunkImage(c); } }
      ctx.drawImage(this.cache.get(c).canvas, (cx * CS * S - px) * ppm, (cz * CS * S - pz) * ppm, cell + 0.6, cell + 0.6);
    }
    ctx.restore();

    // "N" na borda (norte = -Z)
    const toScreen = (wx, wz) => {
      const dx = (wx - px) * ppm, dz = (wz - pz) * ppm;
      const c = Math.cos(rot), s = Math.sin(rot);
      return [R + dx * c - dz * s, R + dx * s + dz * c];
    };
    const fs = Math.round(W / 15);
    {
      const c = Math.cos(rot), s = Math.sin(rot);
      const nx = R + (R - fs) * s, ny = R - (R - fs) * c;
      ctx.font = `700 ${fs}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.arc(nx, ny, fs * 0.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff6b5b'; ctx.fillText('N', nx, ny + 1);
    }

    // marcadores (bandeirinhas)
    for (const mk of markers) {
      let [x, y] = toScreen(mk.x, mk.z);
      const dx = x - R, dy = y - R, d = Math.hypot(dx, dy);
      if (d > R - fs * 0.9) { const k = (R - fs * 0.9) / d; x = R + dx * k; y = R + dy * k; }
      ctx.fillStyle = mk.color; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = Math.max(1, W / 160);
      ctx.beginPath(); ctx.moveTo(x - fs * 0.2, y + fs * 0.45); ctx.lineTo(x - fs * 0.2, y - fs * 0.55); ctx.lineTo(x + fs * 0.45, y - fs * 0.3); ctx.lineTo(x - fs * 0.2, y - fs * 0.05); ctx.closePath();
      ctx.fill(); ctx.stroke();
      if (this.mode === 2) { ctx.font = `600 ${Math.round(fs * 0.75)}px system-ui, sans-serif`; ctx.fillStyle = '#fff'; ctx.fillText(mk.name, x, y + fs * 0.95); }
    }

    // outros jogadores
    ctx.font = `600 ${Math.round(fs * 0.85)}px system-ui, sans-serif`;
    for (const o of others) {
      let [x, y] = toScreen(o.pos.x, o.pos.z);
      const dx = x - R, dy = y - R, d = Math.hypot(dx, dy);
      const far = d > R - fs * 0.9;
      if (far) { const k = (R - fs * 0.9) / d; x = R + dx * k; y = R + dy * k; }
      const col = playerColor(o.name);
      ctx.lineWidth = Math.max(1.5, W / 110);
      if (far) {
        // seta apontando para fora, com a distância
        const a = Math.atan2(dy, dx), r = fs * 0.55;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        ctx.lineTo(x + Math.cos(a + 2.4) * r, y + Math.sin(a + 2.4) * r);
        ctx.lineTo(x + Math.cos(a - 2.4) * r, y + Math.sin(a - 2.4) * r);
        ctx.closePath();
      } else { ctx.beginPath(); ctx.arc(x, y, fs * 0.38, 0, Math.PI * 2); }
      ctx.fillStyle = col; ctx.strokeStyle = '#fff'; ctx.fill(); ctx.stroke();
      const dist = Math.hypot(o.pos.x - px, o.pos.z - pz);
      const label = far ? `${o.name} ${Math.round(dist)} m` : o.name;
      // nome para dentro do mapa
      const ly = y + (y > R ? -fs * 1.05 : fs * 1.05);
      const tw = ctx.measureText(label).width;
      const lx = Math.max(tw / 2 + 4, Math.min(W - tw / 2 - 4, x));
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath(); ctx.roundRect(lx - tw / 2 - 4, ly - fs * 0.5, tw + 8, fs, 4); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(label, lx, ly + 1);
    }

    // você: seta branca no centro, sempre para cima
    const a = fs * 0.62;
    ctx.beginPath();
    ctx.moveTo(R, R - a); ctx.lineTo(R + a * 0.7, R + a * 0.75); ctx.lineTo(R, R + a * 0.35); ctx.lineTo(R - a * 0.7, R + a * 0.75);
    ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = Math.max(1.5, W / 120);
    ctx.fill(); ctx.stroke();

    // aro
    ctx.beginPath(); ctx.arc(R, R, R - ctx.lineWidth, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = Math.max(2, W / 90); ctx.stroke();
  }
}
