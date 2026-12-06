// Ícones: blocos em vista isométrica (a partir das texturas) e itens desenhados em 2D; em cache como data URL.
import { BLOCKS } from './blocks.js';
import { ITEMS } from './items.js';
import { makeTextureSet } from './textures.js';
import { iconBoxes } from './shapes.js';

const cache = new Map();
export function blockIcon(id) {
  if (cache.has(id)) return cache.get(id);
  const c = document.createElement('canvas');
  c.width = c.height = 48;
  if (ITEMS[id]) drawItem(c, id); else drawIcon(c, id);
  const url = c.toDataURL();
  cache.set(id, url);
  return url;
}
export const itemIcon = blockIcon;

const texCache = new Map();
function texCanvas(key) {
  if (texCache.has(key)) return texCache.get(key);
  const t = makeTextureSet(key).map;
  const { data, width, height } = t.image;
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  // DataTexture tem v para cima: inverte para o canvas
  const f = document.createElement('canvas');
  f.width = width; f.height = height;
  const fc = f.getContext('2d');
  fc.translate(0, height); fc.scale(1, -1); fc.drawImage(c, 0, 0);
  texCache.set(key, f);
  return f;
}

// Ícone isométrico do bloco
function drawIcon(canvas, block) {
  const ctx = canvas.getContext('2d');
  const def = BLOCKS[block];
  if (def.cross) { ctx.drawImage(texCanvas(def.faces[0]), 4, 2, 40, 44); return; }
  if (def.shape) { drawShapeIcon(ctx, iconBoxes(block)); return; }
  if (def.custom) {
    // placa: tábua com linhas de texto sobre um poste
    const wood = ctx.createPattern(texCanvas('planks'), 'repeat');
    ctx.fillStyle = wood; ctx.strokeStyle = 'rgba(30,18,8,0.9)'; ctx.lineWidth = 1.4;
    ctx.fillRect(21, 26, 6, 20); ctx.strokeRect(21, 26, 6, 20);
    ctx.beginPath(); ctx.roundRect(5, 7, 38, 22, 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(40,24,10,0.75)'; ctx.lineWidth = 1.6;
    for (const [y, w] of [[14, 26], [19, 20], [24, 24]]) { ctx.beginPath(); ctx.moveTo(24 - w / 2, y); ctx.lineTo(24 + w / 2, y); ctx.stroke(); }
    return;
  }
  const S = 48, s = 13.5;
  const cx = S / 2, cy = S / 2;
  const face = (key, m, shade) => {
    ctx.save();
    ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.drawImage(texCanvas(key), 0, 0, 1, 1);
    ctx.fillStyle = `rgba(0,0,0,${shade})`;
    ctx.fillRect(0, 0, 1, 1);
    ctx.restore();
  };
  const k = s * 1.15;
  const x0 = cx - k, y0 = cy - 0.575 * k;
  face(def.faces[2], [k, -k * 0.5, k, k * 0.5, x0, y0], 0);
  face(def.faces[4], [k, k * 0.5, 0, k * 1.15, x0, y0], 0.25);
  face(def.faces[0], [k, -k * 0.5, 0, k * 1.15, cx, y0 + k * 0.5], 0.45);
  // bloco colorido: multiplica pela cor, mantendo o recorte do cubo
  if (def.tint) {
    const shape = document.createElement('canvas');
    shape.width = shape.height = S;
    shape.getContext('2d').drawImage(canvas, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `rgb(${def.tint.map((v) => Math.round(Math.min(1, v) * 255)).join(',')})`;
    ctx.fillRect(0, 0, S, S);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(shape, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
  }
}

// Peças com formato (escada, porta, móveis…): caixas em perspectiva isométrica, de trás para a frente
function drawShapeIcon(ctx, boxes) {
  const P = (x, y, z) => [(x - z), (x + z) * 0.5 - y * 1.15];
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const { b } of boxes) for (const x of [b[0], b[3]]) for (const y of [b[1], b[4]]) for (const z of [b[2], b[5]]) {
    const [px, py] = P(x, y, z); x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
  }
  const k = 42 / Math.max(x1 - x0, y1 - y0), ox = 24 - ((x0 + x1) / 2) * k, oy = 24 - ((y0 + y1) / 2) * k;
  const Q = (x, y, z) => { const [px, py] = P(x, y, z); return [ox + px * k, oy + py * k]; };
  const face = (o, u, v, key, tint, shade) => {
    ctx.save();
    ctx.setTransform(u[0] - o[0], u[1] - o[1], v[0] - o[0], v[1] - o[1], o[0], o[1]);
    ctx.drawImage(texCanvas(key), 0, 0, 1, 1);
    if (tint) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgb(${tint.map((c) => Math.round(Math.min(1, c) * 255)).join(',')})`;
      ctx.fillRect(0, 0, 1, 1);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.fillStyle = `rgba(0,0,0,${shade})`;
    ctx.fillRect(0, 0, 1, 1);
    ctx.restore();
  };
  const sorted = boxes.slice().sort((a, b) => (a.b[0] + a.b[3] + a.b[2] + a.b[5]) - (b.b[0] + b.b[3] + b.b[2] + b.b[5]) || a.b[1] - b.b[1]);
  for (const { b: [a0, b0, c0, a1, b1, c1], k: key, t } of sorted) {
    face(Q(a0, b1, c0), Q(a1, b1, c0), Q(a0, b1, c1), key, t, 0);        // topo
    face(Q(a0, b1, c1), Q(a1, b1, c1), Q(a0, b0, c1), key, t, 0.22);     // frente (+Z)
    face(Q(a1, b1, c0), Q(a1, b1, c1), Q(a1, b0, c0), key, t, 0.42);     // lado (+X)
  }
}

// Itens: desenhados num referencial girado 45° (cabo para baixo-esquerda, cabeça para cima-direita)
function drawItem(canvas, id) {
  const ctx = canvas.getContext('2d');
  const it = ITEMS[id];
  const pat = (key, scale = 0.22, tint = null) => {
    const p = ctx.createPattern(texCanvas(key), 'repeat');
    p.setTransform(new DOMMatrix().scale(scale));
    return { p, tint };
  };
  const fillShape = (path, { p, tint }, light = 0.25) => {
    ctx.save();
    ctx.fillStyle = p; ctx.fill(path);
    ctx.clip(path);
    if (tint) { ctx.fillStyle = tint; ctx.fillRect(-40, -40, 80, 80); }
    // volume: luz de um lado, sombra do outro
    const g = ctx.createLinearGradient(-10, 0, 10, 0);
    g.addColorStop(0, `rgba(255,255,255,${light})`); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = g; ctx.fillRect(-40, -40, 80, 80);
    ctx.restore();
    ctx.lineWidth = 1.3; ctx.strokeStyle = 'rgba(20,12,6,0.85)'; ctx.stroke(path);
  };
  ctx.translate(24, 24);
  ctx.rotate(Math.PI / 4);
  // sombra suave
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1.5;

  const wood = pat('planks', 0.2, 'rgba(70,40,15,0.25)');
  const handle = (y0, y1, w = 4.4) => { const p = new Path2D(); p.roundRect(-w / 2, y0, w, y1 - y0, 1.6); fillShape(p, wood); };

  if (it.icon) { ctx.rotate(-Math.PI / 4); drawMisc(ctx, it.icon, it); return; }
  if (!it.tool) { handle(-19, 19, 4.2); return; }
  const head = it.head === 'stone' ? pat('stone', 0.3) : it.head === 'iron_block' ? pat('iron_block', 0.35) : it.head === 'crystal_block' ? pat('crystal_block', 0.3) : pat('planks', 0.2);
  if (it.tool === 'sword') {
    handle(10, 21, 4);
    const guard = new Path2D(); guard.roundRect(-7, 7, 14, 3.6, 1.5); fillShape(guard, wood, 0.3);
    const p = new Path2D();
    p.moveTo(-3.2, 7); p.lineTo(-3.2, -15); p.lineTo(0, -21); p.lineTo(3.2, -15); p.lineTo(3.2, 7); p.closePath();
    fillShape(p, head, 0.5);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(0, 5); ctx.lineTo(0, -18); ctx.stroke();
    return;
  }
  if (it.tool === 'pickaxe') {
    handle(-14, 20);
    const p = new Path2D();
    p.moveTo(-17, -6); p.quadraticCurveTo(0, -21, 17, -6);
    p.lineTo(15, -4); p.quadraticCurveTo(0, -14, -15, -4); p.closePath();
    fillShape(p, head, 0.4);
  } else if (it.tool === 'axe') {
    handle(-17, 20);
    const p = new Path2D();
    p.moveTo(-3, -17); p.lineTo(6, -18); p.quadraticCurveTo(14, -18, 15, -22);
    p.quadraticCurveTo(18, -10, 15, 1); p.quadraticCurveTo(12, -4, 5, -4); p.lineTo(-3, -5); p.closePath();
    fillShape(p, head, 0.4);
    const back = new Path2D(); back.roundRect(-6.5, -16, 4.5, 10, 1.2); fillShape(back, head, 0.3);
  } else if (it.tool === 'shovel') {
    handle(-6, 21);
    const p = new Path2D();
    p.moveTo(-7, -6); p.lineTo(-7, -16); p.quadraticCurveTo(-7, -23, 0, -24); p.quadraticCurveTo(7, -23, 7, -16);
    p.lineTo(7, -6); p.quadraticCurveTo(0, -3, -7, -6); p.closePath();
    fillShape(p, head, 0.45);
  }
}

// couro, pena, carne (centro do ícone na origem)
function drawMisc(ctx, kind, it = {}) {
  if (drawMisc2(ctx, kind, it)) return;
  const grad = (c0, c1) => { const g = ctx.createLinearGradient(-14, -14, 14, 14); g.addColorStop(0, c0); g.addColorStop(1, c1); return g; };
  const edge = (p, c = 'rgba(30,15,8,0.8)') => { ctx.lineWidth = 1.2; ctx.strokeStyle = c; ctx.stroke(p); };
  if (kind === 'leather') {
    const p = new Path2D();
    p.moveTo(-15, -10); p.quadraticCurveTo(-6, -16, 0, -12); p.quadraticCurveTo(8, -17, 15, -9);
    p.quadraticCurveTo(12, 0, 16, 9); p.quadraticCurveTo(6, 15, 0, 11); p.quadraticCurveTo(-8, 16, -15, 9);
    p.quadraticCurveTo(-11, 0, -15, -10); p.closePath();
    ctx.fillStyle = grad('#b07448', '#6e4024'); ctx.fill(p);
    ctx.save(); ctx.clip(p); ctx.shadowColor = 'transparent';
    for (let i = 0; i < 40; i++) { ctx.fillStyle = `rgba(40,20,10,${0.08 + Math.random() * 0.1})`; ctx.fillRect(-16 + Math.random() * 32, -16 + Math.random() * 32, 2, 1.5); }
    ctx.restore(); edge(p);
  } else if (kind === 'feather') {
    ctx.rotate(Math.PI / 4);
    const p = new Path2D();
    p.moveTo(0, -19); p.quadraticCurveTo(9, -8, 6, 10); p.lineTo(0, 13); p.lineTo(-6, 10); p.quadraticCurveTo(-9, -8, 0, -19); p.closePath();
    ctx.fillStyle = grad('#ffffff', '#c9c4ba'); ctx.fill(p);
    ctx.save(); ctx.clip(p); ctx.shadowColor = 'transparent'; ctx.strokeStyle = 'rgba(120,110,100,0.35)'; ctx.lineWidth = 0.7;
    for (let y = -15; y < 12; y += 2.2) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(-9, y + 4); ctx.moveTo(0, y); ctx.lineTo(9, y + 4); ctx.stroke(); }
    ctx.restore(); edge(p, 'rgba(90,85,80,0.7)');
    ctx.strokeStyle = '#d8cfbf'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(0, 20); ctx.stroke();
  } else if (kind === 'cooked') {
    const p = new Path2D();
    p.ellipse(-2, 0, 15, 11, -0.4, 0, Math.PI * 2);
    ctx.fillStyle = grad('#b87038', '#5a2c10'); ctx.fill(p);
    ctx.save(); ctx.clip(p); ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(40,15,5,0.6)'; ctx.lineWidth = 1.8;
    for (const x of [-8, -2, 4]) { ctx.beginPath(); ctx.moveTo(x - 4, -8); ctx.lineTo(x + 4, 8); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,200,140,0.25)'; ctx.beginPath(); ctx.ellipse(-6, -4, 6, 3, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.restore(); edge(p, 'rgba(40,15,5,0.9)');
    ctx.fillStyle = '#f1ead8'; ctx.beginPath(); ctx.ellipse(12, 8, 3.5, 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(90,80,60,0.7)'; ctx.stroke();
  } else if (kind === 'coal' || kind === 'charcoal') {
    const p = new Path2D();
    const pts = [[-12, -4], [-6, -13], [5, -12], [13, -3], [10, 9], [-1, 13], [-11, 8]];
    p.moveTo(...pts[0]); for (const q of pts.slice(1)) p.lineTo(...q); p.closePath();
    ctx.fillStyle = kind === 'coal' ? grad('#3a3a3e', '#0c0c0e') : grad('#4a3626', '#140c06'); ctx.fill(p);
    ctx.save(); ctx.clip(p); ctx.shadowColor = 'transparent';
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (const [x, y, w] of [[-5, -7, 6], [3, -4, 5], [-2, 4, 4]]) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y - 1); ctx.lineTo(x + w - 2, y + 3); ctx.closePath(); ctx.fill(); }
    if (kind === 'charcoal') { ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1; for (let y = -10; y < 12; y += 4) { ctx.beginPath(); ctx.moveTo(-14, y); ctx.lineTo(14, y + 2); ctx.stroke(); } }
    ctx.restore(); edge(p, '#050505');
  } else if (kind === 'ingot') {
    const top = new Path2D(); top.moveTo(-10, -6); top.lineTo(8, -10); top.lineTo(14, -5); top.lineTo(-4, -1); top.closePath();
    const front = new Path2D(); front.moveTo(-14, 0); front.lineTo(-10, -6); front.lineTo(-4, -1); front.lineTo(14, -5); front.lineTo(15, 3); front.lineTo(-3, 9); front.closePath();
    const gold = it.gold;
    ctx.fillStyle = gold ? grad('#ffe27a', '#a8740e') : grad('#d8dde2', '#6e7479'); ctx.fill(front); edge(front, gold ? '#5a3c05' : '#2a2e32');
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = gold ? grad('#fff6c8', '#e6b23a') : grad('#ffffff', '#b9c0c6'); ctx.fill(top); edge(top, gold ? '#5a3c05' : '#2a2e32');
  } else if (kind === 'bucket' || kind === 'water_bucket') {
    const body = new Path2D(); body.moveTo(-12, -8); body.lineTo(12, -8); body.lineTo(9, 15); body.quadraticCurveTo(0, 18, -9, 15); body.closePath();
    ctx.fillStyle = grad('#e4e8ec', '#7d848a'); ctx.fill(body); edge(body, '#2a2e32');
    ctx.shadowColor = 'transparent';
    const rim = new Path2D(); rim.ellipse(0, -8, 12, 4, 0, 0, Math.PI * 2);
    ctx.fillStyle = kind === 'water_bucket' ? '#2f6fb8' : '#3a3f44'; ctx.fill(rim); edge(rim, '#2a2e32');
    if (kind === 'water_bucket') { ctx.fillStyle = 'rgba(160,210,255,0.6)'; ctx.beginPath(); ctx.ellipse(-3, -9, 5, 1.5, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = '#555c62'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-12, -8); ctx.quadraticCurveTo(0, -24, 12, -8); ctx.stroke();
  } else if (kind === 'meat') {
    const p = new Path2D();
    p.ellipse(-2, 0, 15, 11, -0.4, 0, Math.PI * 2);
    ctx.fillStyle = grad('#e2737a', '#9c2f38'); ctx.fill(p);
    ctx.save(); ctx.clip(p); ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(255,235,225,0.7)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-12, 2); ctx.quadraticCurveTo(-2, -8, 10, -2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-8, 7); ctx.quadraticCurveTo(2, 1, 9, 5); ctx.stroke();
    ctx.restore(); edge(p, 'rgba(90,20,25,0.8)');
    // osso
    ctx.fillStyle = '#f1ead8'; ctx.beginPath(); ctx.ellipse(12, 8, 3.5, 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(90,80,60,0.7)'; ctx.stroke();
  }
}

// itens da fazenda, cristal, enxada e armaduras
function drawMisc2(ctx, kind, it) {
  const grad = (c0, c1, a = -14, b = 14) => { const g = ctx.createLinearGradient(a, a, b, b); g.addColorStop(0, c0); g.addColorStop(1, c1); return g; };
  const edge = (p, c = 'rgba(30,15,8,0.8)', w = 1.2) => { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke(p); };
  if (kind === 'seeds') {
    for (const [x, y, a] of [[-8, -5, 0.4], [3, -9, -0.3], [8, 2, 0.8], [-3, 6, -0.6], [-11, 7, 0.2], [6, 11, 0.1], [0, -1, 1.2]]) {
      const p = new Path2D(); p.ellipse(x, y, 3.6, 2.2, a, 0, Math.PI * 2);
      ctx.fillStyle = grad('#d9c27a', '#7c6a2c'); ctx.fill(p); edge(p, 'rgba(60,45,15,0.8)', 0.8);
    }
    return true;
  }
  if (kind === 'wheat') {
    ctx.rotate(-0.25);
    for (const dx of [-6, 0, 6]) {
      ctx.strokeStyle = '#b89a3e'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(dx * 0.4, 20); ctx.lineTo(dx, -4); ctx.stroke();
      for (let k = 0; k < 6; k++) {
        const y = -6 - k * 2.6;
        for (const s of [-1, 1]) { const p = new Path2D(); p.ellipse(dx + s * 1.8, y, 2.2, 1.3, s * 0.6, 0, Math.PI * 2); ctx.fillStyle = grad('#f2d77c', '#b58c2a'); ctx.fill(p); edge(p, 'rgba(90,60,10,0.7)', 0.6); }
      }
    }
    return true;
  }
  if (kind === 'bread') {
    const p = new Path2D(); p.ellipse(0, 2, 17, 10, -0.15, 0, Math.PI * 2);
    ctx.fillStyle = grad('#e5a453', '#8a4f1a'); ctx.fill(p); edge(p, 'rgba(70,35,10,0.9)');
    ctx.save(); ctx.clip(p); ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(255,230,180,0.75)'; ctx.lineWidth = 2;
    for (const x of [-9, -2, 5, 12]) { ctx.beginPath(); ctx.moveTo(x - 3, -5); ctx.lineTo(x + 2, 1); ctx.stroke(); }
    ctx.restore();
    return true;
  }
  if (kind === 'apple') {
    const p = new Path2D();
    p.moveTo(0, -8); p.bezierCurveTo(10, -16, 18, -4, 14, 6); p.bezierCurveTo(11, 15, 3, 16, 0, 13);
    p.bezierCurveTo(-3, 16, -11, 15, -14, 6); p.bezierCurveTo(-18, -4, -10, -16, 0, -8); p.closePath();
    ctx.fillStyle = it.gold ? grad('#fff08a', '#c08a10') : grad('#ff5a4a', '#8e1010'); ctx.fill(p); edge(p, it.gold ? 'rgba(90,60,5,0.9)' : 'rgba(70,8,8,0.9)');
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.ellipse(-7, -3, 3, 5, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -8); ctx.quadraticCurveTo(1, -14, 3, -17); ctx.stroke();
    const leaf = new Path2D(); leaf.ellipse(7, -14, 5, 2.4, -0.5, 0, Math.PI * 2); ctx.fillStyle = '#4c9a32'; ctx.fill(leaf);
    return true;
  }
  if (kind === 'melon_slice') {
    const p = new Path2D(); p.moveTo(-17, -4); p.quadraticCurveTo(0, 26, 17, -4); p.closePath();
    ctx.fillStyle = '#3f8a2c'; ctx.fill(p); edge(p, 'rgba(20,50,10,0.9)');
    ctx.shadowColor = 'transparent';
    const red = new Path2D(); red.moveTo(-14, -4); red.quadraticCurveTo(0, 20, 14, -4); red.closePath();
    ctx.fillStyle = grad('#ff6b6b', '#c4262e'); ctx.fill(red);
    ctx.fillStyle = '#1a1010';
    for (const [x, y] of [[-7, 1], [0, 4], [7, 1], [-3, 8], [4, 8]]) { ctx.beginPath(); ctx.ellipse(x, y, 1.2, 1.8, 0, 0, Math.PI * 2); ctx.fill(); }
    return true;
  }
  if (kind === 'pie') {
    const base = new Path2D(); base.ellipse(0, 4, 17, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = grad('#e9b06a', '#8a5420'); ctx.fill(base); edge(base, 'rgba(70,35,10,0.9)');
    ctx.shadowColor = 'transparent';
    const top = new Path2D(); top.ellipse(0, 1, 14, 6.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = grad('#f2a03c', '#b8601a'); ctx.fill(top);
    ctx.strokeStyle = 'rgba(255,230,180,0.8)'; ctx.lineWidth = 1.4;
    for (let a = 0; a < 6; a++) { ctx.beginPath(); ctx.moveTo(0, 1); ctx.lineTo(Math.cos(a) * 13, 1 + Math.sin(a) * 6); ctx.stroke(); }
    return true;
  }
  if (kind === 'stew') {
    const bowl = new Path2D(); bowl.moveTo(-16, -2); bowl.quadraticCurveTo(-15, 16, 0, 16); bowl.quadraticCurveTo(15, 16, 16, -2); bowl.closePath();
    ctx.fillStyle = grad('#a0743e', '#5a3a18'); ctx.fill(bowl); edge(bowl, 'rgba(40,20,5,0.9)');
    ctx.shadowColor = 'transparent';
    const soup = new Path2D(); soup.ellipse(0, -2, 16, 5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#c99a5e'; ctx.fill(soup); edge(soup, 'rgba(60,35,10,0.8)');
    for (const [x, c] of [[-6, '#d23a2e'], [3, '#9a6a44'], [8, '#d23a2e']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, -3, 3, 1.6, 0, 0, Math.PI * 2); ctx.fill(); }
    return true;
  }
  if (kind === 'crystal') {
    const p = new Path2D();
    p.moveTo(0, -19); p.lineTo(9, -6); p.lineTo(6, 14); p.lineTo(-6, 14); p.lineTo(-9, -6); p.closePath();
    ctx.fillStyle = grad('#c9fbff', '#1a8c9a'); ctx.fill(p); edge(p, '#0b4a52');
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(0, 14); ctx.moveTo(-9, -6); ctx.lineTo(9, -6); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(0, -16); ctx.lineTo(-2, -6); ctx.fill();
    return true;
  }
  if (kind === 'hoe') {
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = grad('#a0774a', '#5a3a1e'); ctx.beginPath(); ctx.roundRect(-2.2, -16, 4.4, 36, 1.6); ctx.fill(); edge(new Path2D(), '#000', 0);
    const head = new Path2D(); head.moveTo(-2, -18); head.lineTo(12, -18); head.lineTo(12, -11); head.lineTo(6, -12); head.lineTo(-2, -12); head.closePath();
    ctx.fillStyle = grad('#9aa0a6', '#4a4f54'); ctx.fill(head); edge(head, '#222');
    return true;
  }
  // armas (desenhadas na diagonal, como as ferramentas)
  const woodG = () => grad('#b08350', '#5a3a1e'), ironG = () => grad('#e4e8ec', '#6a7076');
  if (kind === 'tmap') {
    const p = new Path2D(); p.moveTo(-16, -13); p.lineTo(16, -15); p.lineTo(15, 14); p.lineTo(-15, 15); p.closePath();
    ctx.fillStyle = grad('#f3e2b0', '#c9a868'); ctx.fill(p); edge(p, '#7a5a2a');
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(90,60,25,0.7)'; ctx.setLineDash([2.5, 2.5]); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-11, 9); ctx.quadraticCurveTo(-4, -6, 5, -2); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = '#c0281c'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(4, -9); ctx.lineTo(11, -2); ctx.moveTo(11, -9); ctx.lineTo(4, -2); ctx.stroke();
    ctx.fillStyle = 'rgba(60,120,170,0.55)'; ctx.beginPath(); ctx.ellipse(-8, -7, 4, 3, 0, 0, Math.PI * 2); ctx.fill();
    return true;
  }
  if (kind === 'boat') {
    const hull = new Path2D(); hull.moveTo(-19, -2); hull.lineTo(19, -2); hull.quadraticCurveTo(15, 11, 8, 12); hull.lineTo(-8, 12); hull.quadraticCurveTo(-15, 11, -19, -2); hull.closePath();
    ctx.fillStyle = woodG(); ctx.fill(hull); edge(hull);
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(40,20,8,0.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-16, 4); ctx.lineTo(16, 4); ctx.stroke();
    ctx.fillStyle = '#5e3f24'; ctx.save(); ctx.rotate(-0.5); ctx.fillRect(-3, -18, 3, 26); ctx.restore();
    return true;
  }
  if (kind === 'minecart') {
    const b = new Path2D(); b.moveTo(-17, -9); b.lineTo(17, -9); b.lineTo(14, 8); b.lineTo(-14, 8); b.closePath();
    ctx.fillStyle = ironG(); ctx.fill(b); edge(b, '#333');
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#2e3134'; for (const x of [-9, 9]) { ctx.beginPath(); ctx.arc(x, 11, 4.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-15, -6); ctx.lineTo(15, -6); ctx.stroke();
    return true;
  }
  if (kind === 'brush') {
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = woodG(); ctx.beginPath(); ctx.roundRect(-2, -4, 4, 26, 1.6); ctx.fill();
    ctx.fillStyle = ironG(); ctx.fillRect(-3.4, -9, 6.8, 6);
    const tip = new Path2D(); tip.moveTo(-3.6, -9); tip.quadraticCurveTo(-4, -18, 0, -23); tip.quadraticCurveTo(4, -18, 3.6, -9); tip.closePath();
    const g = ctx.createLinearGradient(0, -23, 0, -9);
    ['#e0473d', '#f5d63a', '#3f9140', '#3a5bd6', '#9550d6'].forEach((c, i) => g.addColorStop(i / 4, c));
    ctx.fillStyle = g; ctx.fill(tip); edge(tip, 'rgba(40,20,10,0.8)');
    return true;
  }
  if (kind === 'arrow') {
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = woodG(); ctx.beginPath(); ctx.roundRect(-1.2, -14, 2.4, 30, 1); ctx.fill();
    const head = new Path2D(); head.moveTo(0, -21); head.lineTo(4.5, -13); head.lineTo(-4.5, -13); head.closePath();
    ctx.fillStyle = ironG(); ctx.fill(head); edge(head, '#333');
    for (const sx of [-1, 1]) {
      const f = new Path2D(); f.moveTo(0, 9); f.lineTo(5.5 * sx, 13); f.lineTo(5.5 * sx, 20); f.lineTo(0, 16); f.closePath();
      ctx.fillStyle = sx < 0 ? '#f2f2f2' : '#d8d8d8'; ctx.fill(f); edge(f, 'rgba(60,60,60,0.8)');
    }
    return true;
  }
  if (kind === 'spear') {
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = woodG(); ctx.beginPath(); ctx.roundRect(-1.8, -12, 3.6, 34, 1.4); ctx.fill(); edge(new Path2D(), '#000');
    const head = new Path2D(); head.moveTo(0, -23); head.quadraticCurveTo(5.5, -16, 3, -10); head.lineTo(-3, -10); head.quadraticCurveTo(-5.5, -16, 0, -23); head.closePath();
    ctx.fillStyle = ironG(); ctx.fill(head); edge(head, '#333');
    ctx.fillStyle = '#7a2a1a'; ctx.fillRect(-2.6, -10, 5.2, 3);
    return true;
  }
  if (kind === 'bow') {
    ctx.rotate(Math.PI / 4);
    const arc = new Path2D(); arc.moveTo(-2, -21); arc.quadraticCurveTo(-16, 0, -2, 21); arc.lineTo(1, 20); arc.quadraticCurveTo(-11, 0, 1, -20); arc.closePath();
    ctx.fillStyle = woodG(); ctx.fill(arc); edge(arc);
    ctx.strokeStyle = 'rgba(240,240,230,0.95)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(0, 20); ctx.stroke();
    ctx.fillStyle = '#6b3d1f'; ctx.fillRect(-9.5, -3, 4, 6);
    return true;
  }
  if (kind === 'crossbow') {
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = woodG(); ctx.beginPath(); ctx.roundRect(-2.6, -12, 5.2, 32, 1.6); ctx.fill();
    const arms = new Path2D(); arms.moveTo(-18, -6); arms.quadraticCurveTo(0, -18, 18, -6); arms.lineTo(18, -3); arms.quadraticCurveTo(0, -14, -18, -3); arms.closePath();
    ctx.fillStyle = ironG(); ctx.fill(arms); edge(arms, '#333');
    ctx.strokeStyle = 'rgba(240,240,230,0.95)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-17, -4.5); ctx.lineTo(0, -1); ctx.lineTo(17, -4.5); ctx.stroke();
    ctx.fillStyle = '#c9ced4'; ctx.fillRect(-1, -19, 2, 18);
    ctx.fillStyle = '#4a2a14'; ctx.fillRect(-2, 8, 4, 5);
    return true;
  }
  if (kind === 'armor') {
    const p = new Path2D();
    p.moveTo(-9, -15); p.lineTo(-3, -12); p.quadraticCurveTo(0, -9, 3, -12); p.lineTo(9, -15); p.lineTo(16, -8); p.lineTo(11, -3);
    p.lineTo(10, 15); p.lineTo(-10, 15); p.lineTo(-11, -3); p.lineTo(-16, -8); p.closePath();
    const c = it.color || '#999';
    ctx.fillStyle = grad('#ffffff', c, -30, 10); ctx.fill(p);
    ctx.save(); ctx.clip(p); ctx.shadowColor = 'transparent'; ctx.fillStyle = c; ctx.globalAlpha = 0.65; ctx.fillRect(-20, -20, 40, 40); ctx.restore();
    edge(p, 'rgba(20,20,20,0.85)');
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(0, 15); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(-5, -2, 2.5, 7, 0.2, 0, Math.PI * 2); ctx.fill();
    return true;
  }
  return false;
}
