// Formatos dos blocos que não são cubos: escadas, lajes, portas, escada de mão, tapetes, móveis, cercas,
// muros, portões e janelas.
//
// Tudo é feito de caixas. Cada peça é descrita num referencial local: u = para a direita, v = para a frente
// (para longe de quem colocou), y = para cima. A direção (rot 0..3) gira esse referencial no mundo.
// Peças de bloco (escada, laje, porta…) usam medidas em blocos; móveis usam metros, ocupam várias células
// conforme o tamanho do bloco (S) e só a âncora desenha o modelo.
import { S } from './config.js';
import { B, BLOCKS } from './blocks.js';

export const FWD = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const RIGHT = FWD.map(([x, z]) => [-z, x]);
const DARK = [0.55, 0.42, 0.34];
const WHITE = [1.15, 1.15, 1.12];
const BLANKET = [1.05, 0.32, 0.28];

// direção (0..3) para onde o jogador olha
export function rotFromYaw(yaw) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  let best = 0, bd = -2;
  FWD.forEach(([x, z], r) => { const d = x * fx + z * fz; if (d > bd) { bd = d; best = r; } });
  return best;
}

// local (u, v em blocos; célula 0,0 = âncora) -> deslocamento no mundo, em blocos, a partir do canto da âncora
function toWorld(r, u, v) {
  const R = RIGHT[r], F = FWD[r];
  return [0.5 + (u - 0.5) * R[0] + (v - 0.5) * F[0], 0.5 + (u - 0.5) * R[1] + (v - 0.5) * F[1]];
}
function box(r, u0, y0, v0, u1, y1, v1, k, t, top) {
  const [ax, az] = toWorld(r, u0, v0), [bx, bz] = toWorld(r, u1, v1);
  return { b: [Math.min(ax, bx), y0, Math.min(az, bz), Math.max(ax, bx), y1, Math.max(az, bz)], k, t, top };
}

// ---------- móveis: medidas em metros [u0, y0, v0, u1, y1, v1, textura, tinta] ----------
// W = largura, L = profundidade, H = altura que conta para colisão
const legs = (W, L, h, s, inset, k = 'planks', t) => [
  [inset, 0, inset, inset + s, h, inset + s, k, t], [W - inset - s, 0, inset, W - inset, h, inset + s, k, t],
  [inset, 0, L - inset - s, inset + s, h, L - inset, k, t], [W - inset - s, 0, L - inset - s, W - inset, h, L - inset, k, t],
];
export const FURNITURE = {
  chair: { W: 0.5, L: 0.5, H: 0.45, boxes: () => [
    ...legs(0.5, 0.5, 0.42, 0.05, 0.04),
    [0.03, 0.42, 0.03, 0.47, 0.48, 0.47, 'planks'],
    // encosto no fundo (longe de quem colocou): dois postes e duas travessas
    [0.04, 0.48, 0.41, 0.09, 1.0, 0.46, 'planks'], [0.41, 0.48, 0.41, 0.46, 1.0, 0.46, 'planks'],
    [0.04, 0.88, 0.415, 0.46, 1.0, 0.455, 'planks'], [0.04, 0.66, 0.415, 0.46, 0.74, 0.455, 'planks'],
  ] },
  table: { W: 1, L: 1, H: 0.75, boxes: () => [
    ...legs(1, 1, 0.71, 0.07, 0.06),
    [0.0, 0.71, 0.0, 1.0, 0.77, 1.0, 'planks'],
    [0.08, 0.6, 0.1, 0.92, 0.71, 0.13, 'planks'], [0.08, 0.6, 0.87, 0.92, 0.71, 0.9, 'planks'],
  ] },
  bed: { W: 1, L: 2, H: 0.5, boxes: () => [
    ...legs(1, 2, 0.12, 0.08, 0.02, 'planks', DARK),
    [0, 0.12, 0, 1, 0.3, 2, 'planks'],
    [0.04, 0.3, 0.06, 0.96, 0.48, 1.94, 'wool', WHITE],
    [0.0, 0.3, 0.04, 1.0, 0.51, 1.35, 'wool', BLANKET],
    [0.15, 0.48, 1.5, 0.85, 0.6, 1.88, 'wool', WHITE],
    // cabeceira no fundo e peseira na frente
    [0, 0, 1.93, 1, 0.95, 2, 'planks', DARK], [0, 0, 0, 1, 0.58, 0.05, 'planks', DARK],
  ] },
  wardrobe: { W: 1, L: 0.5, H: 2, boxes: () => [
    [0.02, 0.08, 0.04, 0.98, 1.94, 0.5, 'planks', DARK],
    [0, 0, 0.02, 1, 0.08, 0.5, 'planks', DARK], [0, 1.94, 0, 1, 2.0, 0.5, 'planks', DARK],
    // portas (frente = v pequeno, virada para quem colocou), fresta no meio e puxadores
    [0.05, 0.12, 0.02, 0.495, 1.9, 0.04, 'planks'], [0.505, 0.12, 0.02, 0.95, 1.9, 0.04, 'planks'],
    [0.42, 0.95, 0.0, 0.46, 1.15, 0.02, 'iron_block'], [0.54, 0.95, 0.0, 0.58, 1.15, 0.02, 'iron_block'],
  ] },
  sofa: { W: 1.5, L: 1, H: 0.5, boxes: (f) => [
    ...legs(1.5, 1, 0.08, 0.07, 0.06, 'planks', DARK),
    [0.02, 0.08, 0.06, 1.48, 0.38, 0.96, 'wool', f.map((c) => c * 0.82)],
    [0.17, 0.38, 0.06, 0.745, 0.5, 0.74, 'wool', f], [0.755, 0.38, 0.06, 1.33, 0.5, 0.74, 'wool', f],
    [0.02, 0.38, 0.72, 1.48, 0.95, 0.96, 'wool', f.map((c) => c * 0.9)],
    [0.02, 0.38, 0.06, 0.17, 0.66, 0.96, 'wool', f.map((c) => c * 0.86)], [1.33, 0.38, 0.06, 1.48, 0.66, 0.96, 'wool', f.map((c) => c * 0.86)],
  ] },
};

// células que o móvel ocupa (deslocamentos [dx, dy, dz] a partir da âncora), em ordem: a âncora primeiro
const fpCache = new Map();
function fpDims(model) {
  const M = FURNITURE[model];
  const w = Math.max(1, Math.round(M.W / S)), l = Math.max(1, Math.round(M.L / S)), h = Math.max(1, Math.round(M.H / S));
  return { M, w, l, h, i0: -Math.floor((w - 1) / 2) };
}
export function footprint(id) {
  const def = BLOCKS[id];
  if (def?.shape !== 'furniture') return [[0, 0, 0]];
  if (fpCache.has(id)) return fpCache.get(id);
  const { w, l, h, i0 } = fpDims(def.model);
  const R = RIGHT[def.rot], F = FWD[def.rot];
  const out = [[0, 0, 0]];
  for (let k = 0; k < h; k++) for (let j = 0; j < l; j++) for (let i = i0; i < i0 + w; i++) {
    if (!i && !j && !k) continue;
    out.push([i * R[0] + j * F[0], k, i * R[1] + j * F[1]]);
  }
  fpCache.set(id, out);
  return out;
}
// maior alcance de um móvel (para achar a âncora a partir de uma parte)
export function furnitureReach() {
  let r = 1, hh = 1;
  for (const k of Object.keys(FURNITURE)) { const d = fpDims(k); r = Math.max(r, d.w, d.l); hh = Math.max(hh, d.h); }
  return { r, h: hh };
}

// ---------- caixas para desenhar (em blocos, a partir do canto da âncora) ----------
const boxCache = new Map();
export function shapeBoxes(id, mask = 0) {
  const ck = id * 1024 + mask;
  if (boxCache.has(ck)) return boxCache.get(ck);
  const d = BLOCKS[id], r = d.rot || 0, k = d.k, t = d.tint;
  let out = [];
  if (d.shape === 'fence' || d.shape === 'gate' || d.shape === 'window' || d.shape === 'door') out = linkedBoxes(d, mask, false);
  else if (d.shape === 'rail') out = railBoxes(mask);
  else if (d.shape === 'panel' || d.shape === 'pillar') out = plateBoxes(d, mask).map((b) => ({ b, k, t }));
  else if (d.shape === 'roof') out = roofBoxes(mask).map((b) => ({ b, k, t }));
  else if (d.shape === 'stairs') out = [box(r, 0, 0, 0, 1, 0.5, 1, k, t), box(r, 0, 0.5, 0.5, 1, 1, 1, k, t)];
  else if (d.shape === 'slab') out = [box(0, 0, 0, 0, 1, 0.5, 1, k, t)];
  else if (d.shape === 'carpet') out = [box(0, 0, 0, 0, 1, Math.min(d.thick ? 0.4 : 0.12, (d.thick || 0.03) / S), 1, k, t)];
  else if (d.shape === 'ladder') {
    const th = Math.min(0.2, 0.05 / S), rail = Math.min(0.18, 0.05 / S);
    out = [box(r, 0.08, 0, 1 - th, 0.08 + rail, 1, 1, k, t), box(r, 0.92 - rail, 0, 1 - th, 0.92, 1, 1, k, t)];
    const n = Math.max(1, Math.round(S / 0.25)), rh = Math.min(0.2, 0.04 / S);
    for (let i = 0; i < n; i++) { const y = (i + 0.5) / n; out.push(box(r, 0.08, y - rh / 2, 1 - th * 0.9, 0.92, y + rh / 2, 1 - th * 0.1, k, t)); }
  } else if (d.shape === 'furniture') {
    const { M, w, l, i0 } = fpDims(d.model);
    // encaixa no espaço das células: encolhe se faltar, centraliza se sobrar (nunca estica)
    const su = Math.min(1, (w * S) / M.W), sv = Math.min(1, (l * S) / M.L);
    const ou = (w * S - M.W * su) / 2, ov = (l * S - M.L * sv) / 2;
    for (const [u0, y0, v0, u1, y1, v1, kk, tt] of M.boxes(d.fabric || [1, 1, 1])) {
      out.push(box(r, i0 + (ou + u0 * su) / S, y0 / S, (ov + v0 * sv) / S, i0 + (ou + u1 * su) / S, y1 / S, (ov + v1 * sv) / S, kk, tt));
    }
  }
  boxCache.set(ck, out);
  return out;
}

// ---------- cercas, muros, portões e janelas: o desenho depende dos vizinhos ----------
// máscara: bits 0..3 = liga com +X, -X, +Z, -Z · bit 4 = mesma peça em cima · bit 5 = embaixo
//          bits 6..7 = quantas células da mesma coluna há embaixo (0..3) · bit 8 = é a célula de cima da coluna
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const POST_H = 1, HOLD_H = 1.5; // altura da cerca e até onde ela segura o jogador (metros)
export const TALL_EXTRA = Math.ceil((HOLD_H - POST_H) / S + 1e-6); // células acima que a cerca ainda ocupa na colisão
const sameColumn = (d, nb) => (d.shape === 'gate' ? BLOCKS[nb]?.base === d.base : BLOCKS[nb] === d);
export function maskAt(get, x, y, z, id) {
  const d = BLOCKS[id];
  if (d.shape === 'rail') return railMask(get, x, y, z);
  if (d.shape === 'panel') {
    // parede atrás (bit 0) ou na frente (bit 1) do painel: ele encosta nela
    const [nx, nz] = d.axis === 0 ? [0, 1] : [1, 0];
    const wall = (b) => { const w = BLOCKS[b]; return !!w && w.solid && w.opaque && !w.shape; };
    return (wall(get(x - nx, y, z - nz)) ? 1 : 0) | (wall(get(x + nx, y, z + nz)) ? 2 : 0);
  }
  if (d.shape === 'roof') return roofDir(get, x, y, z);
  if (d.shape === 'pillar') return (BLOCKS[get(x, y + 1, z)]?.shape === 'pillar' ? 16 : 0) | (BLOCKS[get(x, y - 1, z)]?.shape === 'pillar' ? 32 : 0);
  if (d.shape !== 'fence' && d.shape !== 'gate' && d.shape !== 'window' && d.shape !== 'door') return 0;
  let m = 0;
  if (d.shape === 'door') {
    // vizinhos ao longo da porta (eixo 0 = X, eixo 1 = Z): para achar a dobradiça
    const [ax, az] = d.axis === 0 ? [1, 0] : [0, 1];
    if (BLOCKS[get(x + ax, y, z + az)]?.base === d.base) m |= 1;
    if (BLOCKS[get(x - ax, y, z - az)]?.base === d.base) m |= 2;
    return m;
  }
  if (d.shape === 'window') {
    const same = (nb) => BLOCKS[nb]?.shape === 'window' && BLOCKS[nb].axis === d.axis;
    SIDES.forEach(([dx, dz], i) => { if (same(get(x + dx, y, z + dz))) m |= 1 << i; });
    if (same(get(x, y + 1, z))) m |= 16;
    if (same(get(x, y - 1, z))) m |= 32;
    return m;
  }
  SIDES.forEach(([dx, dz], i) => {
    const nb = BLOCKS[get(x + dx, y, z + dz)];
    if (!nb) return;
    if (d.shape === 'gate' ? nb.base === d.base : nb.fence || (nb.solid && nb.opaque)) m |= 1 << i;
  });
  let k = 0;
  while (k < 3 && sameColumn(d, get(x, y - k - 1, z))) k++;
  m |= k << 6;
  if (!sameColumn(d, get(x, y + 1, z))) m |= 256;
  return m;
}
// caixa em metros na vertical (com o nível k da coluna); clip: corta na célula (desenho)
function mbox(x0, y0m, z0, x1, y1m, z1, k, clip, kk, t) {
  let y0 = y0m / S - k, y1 = y1m / S - k;
  if (clip) { y0 = Math.max(0, y0); y1 = Math.min(1, y1); }
  if (y1 <= y0 + 1e-6) return null;
  return { b: [x0, y0, z0, x1, y1, z1], k: kk, t };
}
function linkedBoxes(d, m, hit) {
  const k = (m >> 6) & 3, top = !!(m & 256), out = [];
  const add = (b) => { if (b) out.push(b); };
  const c = 0.5, w = (meters) => Math.min(0.48, meters / S / 2); // meia largura em blocos
  if (d.shape === 'door') {
    // fechada: cada célula é um pedaço da folha. Aberta: a folha inteira gira na dobradiça (a ponta sem
    // vizinho do lado "menos") e fica atravessada, saindo da célula para o lado onde abriu.
    const th = Math.min(0.25, 0.09 / S);
    const along = (a0, a1, p0, p1) => (d.axis === 0 ? [a0, 0, p0, a1, 1, p1] : [p0, 0, a0, p1, 1, a1]);
    if (!d.open) { const b = along(0, 1, 0.5 - th / 2, 0.5 + th / 2); return hit ? [b] : [{ b, k: d.k, t: d.tint }]; }
    if (m & 2) return [];
    const len = Math.max(1, Math.round(0.9 / S)) - th / 2; // largura da porta em blocos
    const p0 = d.dir > 0 ? 0.5 - th / 2 : 0.5 + th / 2 - len, p1 = d.dir > 0 ? 0.5 - th / 2 + len : 0.5 + th / 2;
    if (hit) return [along(0, th, Math.max(0, p0), Math.min(1, p1))];
    return [{ b: along(0, th, p0, p1), k: d.k, t: d.tint }];
  }
  if (d.shape === 'fence') {
    const pw = w(d.wall ? 0.4 : 0.18), aw = w(d.wall ? 0.26 : 0.08);
    if (hit) {
      // colisão: poste e braços inteiros na célula; a de cima segura até 1,5 m
      const y1 = top ? HOLD_H : (k + 1) * S;
      add(mbox(c - pw, k * S, c - pw, c + pw, y1, c + pw, k, false));
      SIDES.forEach(([dx, dz], i) => {
        if (!(m & (1 << i))) return;
        add(mbox(dx > 0 ? c : dx < 0 ? 0 : c - aw, k * S, dz > 0 ? c : dz < 0 ? 0 : c - aw, dx > 0 ? 1 : dx < 0 ? c : c + aw, y1, dz > 0 ? 1 : dz < 0 ? c : c + aw, k, false));
      });
      return out.map((x) => x.b);
    }
    add(mbox(c - pw, 0, c - pw, c + pw, POST_H + (d.wall ? 0.06 : 0), c + pw, k, true, d.k, d.tint));
    const rails = d.wall ? [[0, 0.8]] : [[0.32, 0.42], [0.7, 0.8]];
    SIDES.forEach(([dx, dz], i) => {
      if (!(m & (1 << i))) return;
      for (const [r0, r1] of rails) {
        add(mbox(dx > 0 ? c : dx < 0 ? 0 : c - aw, r0, dz > 0 ? c : dz < 0 ? 0 : c - aw, dx > 0 ? 1 : dx < 0 ? c : c + aw, r1, dz > 0 ? 1 : dz < 0 ? c : c + aw, k, true, d.k, d.tint));
      }
    });
    return out;
  }
  if (d.shape === 'gate') {
    // folha ao longo de "a" (0..1), na posição p do outro eixo; depois troca x/z conforme o eixo
    const th = Math.min(0.2, 0.07 / S), sw = Math.min(0.2, 0.08 / S);
    const alongX = d.axis === 0 ? !d.open : d.open;
    // ligações ao longo da folha fechada: eixo 0 = X (bits 0,1), eixo 1 = Z (bits 2,3)
    const plus = d.axis === 0 ? m & 1 : m & 4, minus = d.axis === 0 ? m & 2 : m & 8;
    // aberta: gira em volta da ponta de fora (portão de duas folhas abre para os lados)
    const p = !d.open ? 0.5 : minus && !plus ? 1 - th / 2 : th / 2;
    const leaf = [];
    const L = (a0, y0, a1, y1) => leaf.push([a0, y0, a1, y1]);
    if (hit) {
      L(0, k * S, 1, d.open || !top ? (k + 1) * S : HOLD_H);
    } else {
      L(0, 0.3, 1, 0.4); L(0, 0.75, 1, 0.85);
      if (d.open || !minus) L(0, 0.05, sw, 0.95);
      if (d.open || !plus) L(1 - sw, 0.05, 1, 0.95);
      L(0.5 - sw / 2, 0.3, 0.5 + sw / 2, 0.85);
    }
    for (const [a0, y0, a1, y1] of leaf) {
      add(alongX ? mbox(a0, y0, p - th / 2, a1, y1, p + th / 2, k, !hit, d.k, d.tint) : mbox(p - th / 2, y0, a0, p + th / 2, y1, a1, k, !hit, d.k, d.tint));
    }
    return hit ? out.map((x) => x.b) : out;
  }
  // janela: vidro fino no meio e moldura de madeira só nas bordas sem outra janela
  const ft = Math.min(0.3, 0.06 / S), fd = Math.min(0.4, 0.12 / S) / 2, gt = Math.min(0.08, 0.02 / S) / 2;
  const box2 = (a0, y0, a1, y1, depth, kk) => (d.axis === 0 ? { b: [a0, y0, c - depth, a1, y1, c + depth], k: kk } : { b: [c - depth, y0, a0, c + depth, y1, a1], k: kk });
  if (hit) return [box2(0, 0, 1, 1, fd, d.k).b];
  const plus = d.axis === 0 ? m & 1 : m & 4, minus = d.axis === 0 ? m & 2 : m & 8;
  out.push(box2(0, 0, 1, 1, gt, 'glass'));
  if (!minus) out.push(box2(0, 0, ft, 1, fd, 'planks'));
  if (!plus) out.push(box2(1 - ft, 0, 1, 1, fd, 'planks'));
  if (!(m & 16)) out.push(box2(0, 1 - ft, 1, 1, fd, 'planks'));
  if (!(m & 32)) out.push(box2(0, 0, 1, ft, fd * 1.6, 'planks')); // peitoril
  return out;
}

// ---------- trilhos ----------
// máscara: bits 0..3 = trilho vizinho na mesma altura (ou um abaixo, que sobe até aqui) em +X, -X, +Z, -Z;
//          bits 4..7 = trilho vizinho um acima nessa direção (este vira rampa subindo para lá)
const isRail = (b) => BLOCKS[b]?.shape === 'rail';
function railMask(get, x, y, z) {
  let m = 0;
  SIDES.forEach(([dx, dz], i) => {
    if (isRail(get(x + dx, y, z + dz)) || isRail(get(x + dx, y - 1, z + dz))) m |= 1 << i;
    if (isRail(get(x + dx, y + 1, z + dz))) m |= 16 << i;
  });
  return m;
}
// as duas saídas do trilho (índices de SIDES) e para onde ele sobe (-1 = plano)
export function railDirs(m) {
  for (let i = 0; i < 4; i++) if (m & (16 << i)) return { exits: [i, i ^ 1], up: i };
  const c = [0, 1, 2, 3].filter((i) => m & (1 << i));
  if (c.length >= 2) {
    if (c.includes(0) && c.includes(1) && !(c.includes(2) && c.includes(3))) return { exits: [0, 1], up: -1 };
    if (c.includes(2) && c.includes(3)) return { exits: [2, 3], up: -1 };
    return { exits: [c[0], c[1]], up: -1 };
  }
  if (c.length === 1) return { exits: [c[0], c[0] ^ 1], up: -1 };
  return { exits: [2, 3], up: -1 };
}
export const railMaskAt = railMask;
export const RAIL_SIDES = SIDES;
function railBoxes(m) {
  const { exits, up } = railDirs(m);
  const out = [];
  const g = 0.28, rw = Math.min(0.08, 0.025 / S), rh = Math.min(0.12, 0.04 / S), sh = Math.min(0.1, 0.03 / S);
  const DARK_WOOD = [0.6, 0.45, 0.35];
  // meio trilho do centro até a borda da saída i, começando na altura y0 e terminando em y1
  const half = (i, y0, y1) => {
    const [dx, dz] = SIDES[i];
    const n = 3;
    for (let k = 0; k < n; k++) {
      const a0 = 0.5 * k / n, a1 = 0.5 * (k + 1) / n, y = y0 + (y1 - y0) * (k + 0.5) / n;
      // ao longo da direção: de 0.5 + a0 até 0.5 + a1
      const p0 = 0.5 + a0, p1 = 0.5 + a1;
      const along = (lo, hi, c0, c1) => (dx ? [dx > 0 ? lo : 1 - hi, c0, dx > 0 ? hi : 1 - lo, c1] : [c0, dz > 0 ? lo : 1 - hi, c1, dz > 0 ? hi : 1 - lo]);
      // dormente
      const [sx0, sz0, sx1, sz1] = along(p0 + 0.02, p1 - 0.02, 0.5 - g - 0.08, 0.5 + g + 0.08);
      out.push({ b: [sx0, y, sz0, sx1, y + sh, sz1], k: 'planks', t: DARK_WOOD });
      for (const side of [-1, 1]) {
        const c = 0.5 + side * g;
        const [x0, z0, x1, z1] = along(p0 - 0.01, p1 + 0.01, c - rw / 2, c + rw / 2);
        out.push({ b: [x0, y + sh, z0, x1, y + sh + rh, z1], k: 'iron_block' });
      }
    }
  };
  if (up >= 0) { half(up, 0.5, 1); half(up ^ 1, 0.5, 0); }
  else { half(exits[0], 0, 0); half(exits[1], 0, 0); }
  return out;
}

// painel: placa de 6 cm (no mínimo 1/8 do bloco) encostada na parede, ou no meio da célula se não houver parede.
// pilar: coluna de 1/2 bloco (no máximo 30 cm) com base e capitel mais largos onde a coluna começa e termina.
function plateBoxes(d, m) {
  if (d.shape === 'panel') {
    const th = Math.max(0.125, Math.min(0.25, 0.06 / S));
    const p0 = m & 1 ? 0 : m & 2 ? 1 - th : 0.5 - th / 2;
    return [d.axis === 0 ? [0, 0, p0, 1, 1, p0 + th] : [p0, 0, 0, p0 + th, 1, 1]];
  }
  const w = Math.min(0.5, 0.3 / S) / 2, cw = Math.min(0.4, w + 0.12), ch = Math.min(0.25, 0.08 / S);
  const out = [[0.5 - w, 0, 0.5 - w, 0.5 + w, 1, 0.5 + w]];
  if (!(m & 32)) out.push([0.5 - cw, 0, 0.5 - cw, 0.5 + cw, ch, 0.5 + cw]);
  if (!(m & 16)) out.push([0.5 - cw, 1 - ch, 0.5 - cw, 0.5 + cw, 1, 0.5 + cw]);
  return out;
}

// telhado: máscara 0..3 = lado (SIDES) para onde ele sobe; 4 = cumeeira (desce para os dois lados de um eixo, 5 = do outro)
const isRoof = (b) => BLOCKS[b]?.shape === 'roof';
function roofDir(get, x, y, z) {
  const score = SIDES.map(([dx, dz]) => {
    let v = 0;
    if (isRoof(get(x + dx, y + 1, z + dz))) v += 3;            // telhado mais alto para lá
    const nb = BLOCKS[get(x + dx, y, z + dz)];
    if (nb && nb.solid && nb.opaque && !nb.shape) v += 2;       // parede/bloco cheio para lá
    if (isRoof(get(x - dx, y - 1, z - dz))) v += 2;            // telhado mais baixo do outro lado
    return v;
  });
  // os dois lados de um eixo têm telhado mais baixo e nada acima: cumeeira
  const low = SIDES.map(([dx, dz]) => isRoof(get(x + dx, y - 1, z + dz)) && !isRoof(get(x + dx, y + 1, z + dz)));
  if (low[0] && low[1] && !(score[0] >= 3 || score[1] >= 3)) return 5;
  if (low[2] && low[3] && !(score[2] >= 3 || score[3] >= 3)) return 4;
  let best = 2, bv = 0; // sem vizinhos: sobe para -Z (norte)
  score.forEach((v, i) => { if (v > bv) { bv = v; best = i; } });
  return best;
}
// degraus finos imitando a rampa (4 degraus de 1/4)
function roofBoxes(m) {
  const n = 4, out = [];
  if (m >= 4) {
    // cumeeira: sobe dos dois lados até o meio (m = 4: lados ±X… eixo ao longo de Z; m = 5: ao longo de X)
    for (let i = 0; i < n / 2; i++) {
      const h = (i + 1) / (n / 2), a = i / n, b = 1 - i / n;
      out.push(m === 5 ? [a, 0, 0, b, h, 1] : [0, 0, a, 1, h, b]);
    }
    return out;
  }
  const [dx, dz] = SIDES[m];
  for (let i = 0; i < n; i++) {
    const h = (i + 1) / n, f = i / n; // degrau i começa a f do lado baixo
    if (dx > 0) out.push([f, 0, 0, 1, h, 1]);
    else if (dx < 0) out.push([0, 0, 0, 1 - f, h, 1]);
    else if (dz > 0) out.push([0, 0, f, 1, h, 1]);
    else out.push([0, 0, 0, 1, h, 1 - f]);
  }
  return out;
}

// caixas de colisão dentro da célula (em blocos); null = célula inteira
export function hitBoxes(id, mask = 0) {
  const d = BLOCKS[id];
  if (d.shape === 'fence' || d.shape === 'gate' || d.shape === 'window' || d.shape === 'door') return linkedBoxes(d, mask, true);
  if (d.shape === 'stairs' || d.shape === 'slab') return shapeBoxes(id).map((x) => x.b);
  if (d.shape === 'panel' || d.shape === 'pillar') return plateBoxes(d, mask);
  if (d.shape === 'roof') return roofBoxes(mask);
  return null;
}

// caixas para o ícone: modelo de frente (v = 0 virado para quem olha), em unidades quaisquer
export function iconBoxes(id) {
  const d = BLOCKS[BLOCKS[id].base ?? id];
  let list, L = 1;
  if (d.shape === 'furniture') {
    const M = FURNITURE[d.model];
    L = M.L;
    list = M.boxes(d.fabric || [1, 1, 1]).map(([u0, y0, v0, u1, y1, v1, k, t]) => ({ b: [u0, y0, v0, u1, y1, v1], k, t }));
  } else {
    const t = d.tint, k = d.k;
    if (d.shape === 'stairs') list = [[0, 0, 0, 1, 0.5, 1], [0, 0.5, 0.5, 1, 1, 1]];
    else if (d.shape === 'slab') list = [[0, 0, 0, 1, 0.5, 1]];
    else if (d.shape === 'carpet') list = [[0, 0, 0, 1, 0.1, 1]];
    else if (d.shape === 'panel') list = [[0, 0, 0.44, 1, 1, 0.56]];
    else if (d.shape === 'roof') list = [0, 1, 2, 3].map((i) => [0, 0, i / 4, 1, 1 - i / 4, 1]);
    else if (d.shape === 'pillar') list = [[0.32, 0, 0.32, 0.68, 1.4, 0.68], [0.2, 0, 0.2, 0.8, 0.12, 0.8], [0.2, 1.28, 0.2, 0.8, 1.4, 0.8]];
    else if (d.shape === 'door') list = [[0.1, 0, 0.45, 0.9, 1.8, 0.55]];
    else if (d.shape === 'fence' && d.wall) list = [[0.3, 0, 0.3, 0.7, 1.06, 0.7], [-0.4, 0, 0.37, 0.3, 0.8, 0.63], [0.7, 0, 0.37, 1.4, 0.8, 0.63]];
    else if (d.shape === 'fence') list = [[0.41, 0, 0.41, 0.59, 1, 0.59], [-0.4, 0.32, 0.46, 0.41, 0.42, 0.54], [0.59, 0.32, 0.46, 1.4, 0.42, 0.54], [-0.4, 0.7, 0.46, 0.41, 0.8, 0.54], [0.59, 0.7, 0.46, 1.4, 0.8, 0.54]];
    else if (d.shape === 'gate') list = [[-0.2, 0, 0.42, -0.04, 1.05, 0.58], [1.04, 0, 0.42, 1.2, 1.05, 0.58], [0, 0.3, 0.46, 1, 0.4, 0.54], [0, 0.75, 0.46, 1, 0.85, 0.54], [0, 0.05, 0.46, 0.08, 0.95, 0.54], [0.92, 0.05, 0.46, 1, 0.95, 0.54], [0.46, 0.3, 0.46, 0.54, 0.85, 0.54]];
    else if (d.shape === 'rail') { list = [[0, 0, 0.1, 1, 0.06, 0.25], [0, 0, 0.45, 1, 0.06, 0.6], [0, 0, 0.8, 1, 0.06, 0.95], [0.18, 0.06, 0, 0.26, 0.14, 1], [0.74, 0.06, 0, 0.82, 0.14, 1]]; return list.map((b, i) => ({ b, k: i < 3 ? 'planks' : 'iron_block', t: i < 3 ? [0.6, 0.45, 0.35] : undefined })); }
    else if (d.shape === 'window') { list = [[0.05, 0.05, 0.48, 0.95, 0.95, 0.52], [0, 0, 0.44, 0.1, 1, 0.56], [0.9, 0, 0.44, 1, 1, 0.56], [0, 0.9, 0.44, 1, 1, 0.56], [0, 0, 0.4, 1, 0.1, 0.6]]; return list.map((b, i) => ({ b: [b[0], b[1], 1 - b[5], b[3], b[4], 1 - b[2]], k: i ? 'planks' : 'glass' })); }
    else list = [[0.1, 0, 0.85, 0.22, 1.4, 1], [0.78, 0, 0.85, 0.9, 1.4, 1], ...[0.25, 0.6, 0.95, 1.3].map((y) => [0.1, y - 0.05, 0.88, 0.9, y + 0.05, 0.97])];
    list = list.map((b) => ({ b, k, t }));
  }
  // v -> z invertido: a frente fica do lado de quem olha
  return list.map(({ b: [u0, y0, v0, u1, y1, v1], k, t }) => ({ b: [u0, y0, L - v1, u1, y1, L - v0], k, t }));
}

export const isShaped = (id) => !!BLOCKS[id]?.shape;
export const isPart = (id) => id === B.PART;
