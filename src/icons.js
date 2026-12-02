// Ícones: blocos em vista isométrica (a partir das texturas) e itens desenhados em 2D; em cache como data URL.
import { BLOCKS } from './blocks.js';
import { ITEMS } from './items.js';
import { makeTextureSet } from './textures.js';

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
    ctx.fillStyle = grad('#d8dde2', '#6e7479'); ctx.fill(front); edge(front, '#2a2e32');
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = grad('#ffffff', '#b9c0c6'); ctx.fill(top); edge(top, '#2a2e32');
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
    ctx.fillStyle = grad('#ff5a4a', '#8e1010'); ctx.fill(p); edge(p, 'rgba(70,8,8,0.9)');
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.ellipse(-7, -3, 3, 5, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -8); ctx.quadraticCurveTo(1, -14, 3, -17); ctx.stroke();
    const leaf = new Path2D(); leaf.ellipse(7, -14, 5, 2.4, -0.5, 0, Math.PI * 2); ctx.fillStyle = '#4c9a32'; ctx.fill(leaf);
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
