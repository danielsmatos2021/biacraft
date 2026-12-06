// Gera texturas PBR procedurais (albedo + normal + roughness) em alta resolução.
// Convenção: u para a direita, v para cima (v = 1 é o topo da face).
import * as THREE from 'three';
import { TileNoise } from './noise.js';

const N = 256;
const tn = new TileNoise(1337);
const tn2 = new TileNoise(4242);

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const fract = (x) => x - Math.floor(x);

// out: {r,g,b,a,h,ro}
function set(o, r, g, b, h, ro, a = 1) {
  o.r = r; o.g = g; o.b = b; o.h = h; o.ro = ro; o.a = a;
}

function dirtSample(u, v, o) {
  const n = tn.fbm(u, v, 4, 6, 0.55);
  const fine = tn2.fbm(u, v, 32, 2);
  const [f1, , id] = tn.worley(u, v, 12);
  const wob = tn2.fbm(u, v, 48, 2) * 0.12;
  const pr = 0.06 + id * 0.12;
  const pebble = id > 0.72 ? smooth(pr, pr * 0.4, f1 + wob - 0.04) : 0;
  let r = 0.42 + (n - 0.5) * 0.18, g = 0.30 + (n - 0.5) * 0.12, b = 0.20 + (n - 0.5) * 0.08;
  r *= 0.85 + fine * 0.3; g *= 0.85 + fine * 0.3; b *= 0.85 + fine * 0.3;
  if (pebble > 0) {
    const pc = 0.28 + id * 0.16 + fine * 0.08;
    r = lerp(r, pc, pebble * 0.8); g = lerp(g, pc * 0.9, pebble * 0.8); b = lerp(b, pc * 0.8, pebble * 0.8);
  }
  set(o, r, g, b, n * 0.6 + fine * 0.2 + pebble * 0.5, 0.95);
}

function grassColor(u, v, o, depth = 0) {
  const big = tn.fbm(u, v, 3, 3);
  const blades = tn2.fbmA(u, v, 64, 64, 2, 0.6);
  const blades2 = tn.fbmA(u, v, 128, 128, 1);
  const tip = smooth(0.55, 0.85, blades);
  let r = lerp(0.20, 0.34, big) + tip * 0.10;
  let g = lerp(0.36, 0.48, big) + tip * 0.08;
  let b = lerp(0.10, 0.14, big);
  const s = 0.75 + blades2 * 0.4 - depth * 0.35;
  set(o, r * s, g * s, b * s, blades * 0.7 + blades2 * 0.3, 0.88);
}

// tufos de capim: lâminas afiladas que saem da base (alfa recortado)
function grassBlades(u, v, o, count, maxH) {
  let best = -1, bk = 0, bx = 0;
  for (let k = 0; k < count; k++) {
    const x0 = 0.08 + tn.hash(k, 11) * 0.84;
    const hgt = maxH * (0.45 + tn.hash(k, 12) * 0.55);
    if (v > hgt) continue;
    const t = v / hgt;
    const lean = (tn.hash(k, 13) - 0.5) * 0.5;
    const cx = x0 + lean * t * t;
    const w = 0.022 * (1 - t) + 0.002;
    const d = Math.abs(u - cx);
    if (d < w && (best < 0 || tn.hash(k, 14) > tn.hash(best, 14))) { best = k; bk = t; bx = (u - cx) / w; }
  }
  if (best < 0) return false;
  const tint = 0.75 + tn.hash(best, 15) * 0.4;
  const dry = tn.hash(best, 16) > 0.85 ? 0.12 : 0;
  const s = tint * (0.75 + bk * 0.45) * (1 - Math.abs(bx) * 0.2);
  set(o, (0.27 + dry) * s, (0.5 + dry * 0.3) * s, 0.12 * s, 0.6 - Math.abs(bx) * 0.4 + bk * 0.2, 0.7, 1);
  return true;
}

// flor: caule, folhas e corola
function flower(u, v, o, kind) {
  const cy = kind === 'red' ? 0.72 : 0.68;
  const du = u - 0.5, dv = v - cy;
  const r = Math.hypot(du, dv);
  if (kind === 'red') {
    const ang = Math.atan2(dv, du);
    const petal = 0.16 + Math.cos(ang * 4) * 0.025;
    if (r < petal) {
      if (r < 0.04) { set(o, 0.08, 0.06, 0.04, 1, 0.8); return; }
      const k = 0.7 + 0.3 * (r / petal) + tn.fbm(u, v, 16, 2) * 0.15;
      set(o, 0.62 * k, 0.05 * k, 0.04 * k, 0.8 - r * 2, 0.6); return;
    }
  } else {
    const fuzz = tn.fbm(u, v, 32, 2) * 0.03;
    if (r < 0.1 + fuzz) {
      const k = 0.8 + tn.fbm(u, v, 48, 2) * 0.3;
      set(o, 0.85 * k, 0.65 * k, 0.05 * k, 0.9 - r * 3, 0.7); return;
    }
  }
  // caule
  const stemX = 0.5 + Math.sin(v * 5) * 0.015;
  if (v < cy - 0.05 && Math.abs(u - stemX) < 0.012) { set(o, 0.16, 0.34, 0.08, 0.6, 0.7); return; }
  // folhas na base
  for (const [lx, ly, a] of [[0.42, 0.28, 0.7], [0.58, 0.36, -0.7]]) {
    const x = u - lx, y = v - ly;
    const rx = x * Math.cos(a) - y * Math.sin(a), ry = x * Math.sin(a) + y * Math.cos(a);
    if ((rx * rx) / 0.006 + (ry * ry) / 0.0012 < 1) { set(o, 0.18, 0.38, 0.09, 0.6, 0.7); return; }
  }
  if (!grassBlades(u, v, o, 10, 0.4)) set(o, 0.25, 0.45, 0.11, 0, 0.8, 0);
}

// pedra lisa com moldura (fornalha)
function smoothStone(u, v, o, frame) {
  const n = tn.fbm(u, v, 4, 5), n2 = tn2.fbm(u, v, 24, 2);
  const e = Math.min(u, v, 1 - u, 1 - v);
  const f = smooth(frame, frame - 0.02, e);
  const c = (0.5 + (n - 0.5) * 0.12 + n2 * 0.06) * (1 - f * 0.18);
  set(o, c, c * 0.99, c * 0.97, 0.6 - f * 0.3 + n * 0.2, 0.8);
}
function furnaceFront(u, v, o, lit) {
  smoothStone(u, v, o, 0.06);
  // boca da fornalha
  const inMouth = u > 0.24 && u < 0.76 && v > 0.14 && v < 0.5;
  const rim = u > 0.2 && u < 0.8 && v > 0.1 && v < 0.54 && !inMouth;
  if (rim) { o.r *= 0.7; o.g *= 0.7; o.b *= 0.7; o.h = 0.9; return; }
  if (inMouth) {
    if (!lit) { set(o, 0.04, 0.035, 0.03, 0.0, 0.95); return; }
    const fl = tn.fbmA(u, v, 6, 3, 3);
    const t = (v - 0.14) / 0.36;
    const fire = smooth(0.25, 0.7, fl + (1 - t) * 0.6);
    set(o, lerp(0.25, 1.0, fire), lerp(0.05, 0.6, fire * fire), lerp(0.01, 0.15, fire * fire * fire), 0.1, 0.9);
    return;
  }
  // grelha de ventilação em cima
  if (v > 0.66 && v < 0.82 && u > 0.28 && u < 0.72 && fract((u - 0.28) / 0.44 * 5) < 0.55) {
    if (lit) set(o, 0.5, 0.2, 0.05, 0.1, 0.9); else set(o, 0.06, 0.05, 0.05, 0.1, 0.9);
  }
}
function ore(u, v, o, col, amount) {
  GEN.stone(u, v, o);
  const [f1, , id] = tn2.worley(u, v, 9);
  const wob = tn.fbm(u, v, 32, 2) * 0.05;
  if (id < amount && f1 + wob < 0.09 + id * 0.08) {
    const k = 0.75 + tn.fbm(u, v, 48, 2) * 0.4;
    set(o, col[0] * k, col[1] * k, col[2] * k, 1.1, col[0] > 0.5 ? 0.45 : 0.7);
  }
}
function chest(u, v, o, front, top = false) {
  GEN.planks(top ? v : u, top ? u : v, o);
  o.r *= 0.88; o.g *= 0.8; o.b *= 0.7;
  const e = Math.min(u, v, 1 - u, 1 - v);
  if (e < 0.07) { const k = 0.6; o.r *= k; o.g *= k; o.b *= k; o.h = 0.9; }
  if (!top && Math.abs(v - 0.62) < 0.025) { o.r *= 0.5; o.g *= 0.5; o.b *= 0.5; o.h = 0; } // tampa
  if (front && Math.abs(u - 0.5) < 0.06 && v > 0.5 && v < 0.7) {
    const c = 0.55 + tn.fbm(u, v, 16, 2) * 0.15;
    set(o, c, c * 0.95, c * 0.85, 1, 0.35);
  }
}

// laterais da mesa: pernas e tampo escuros, painel de tábuas; a frente tem um martelo e um serrote pendurados
function tableFrame(u, v, o, tools) {
  const leg = Math.min(u, 1 - u) < 0.13;
  const topBand = v > 0.84;
  if (leg || topBand) {
    const grain = leg ? tn.fbmA(u * 4, v, 2, 24, 3) : tn.fbmA(u, v * 4, 24, 2, 3);
    const e = leg ? Math.min(Math.abs(u - 0.13), Math.abs(1 - u - 0.13)) : Math.abs(v - 0.84);
    const bevel = smooth(0, 0.025, Math.min(e, Math.min(u, 1 - u, 1 - v) + 0.02));
    const k = 0.6 * (0.8 + grain * 0.4) * (0.7 + 0.3 * bevel);
    set(o, 0.62 * k, 0.43 * k, 0.25 * k, 0.6 + bevel * 0.4 + grain * 0.1, 0.65);
    return;
  }
  GEN.planks(u, v, o);
  const sh = 0.78; o.r *= sh; o.g *= sh; o.b *= sh; o.h *= 0.6;
  // sombra das bordas internas
  const ae = Math.min(Math.abs(u - 0.13), Math.abs(0.87 - u), Math.abs(0.84 - v));
  const ao = 0.6 + 0.4 * smooth(0, 0.06, ae);
  o.r *= ao; o.g *= ao; o.b *= ao;
  if (!tools) return;
  const metal = (c) => set(o, c, c * 1.01, c * 1.04, 0.9 + c * 0.2, 0.35);
  // martelo
  if (u > 0.29 && u < 0.34 && v > 0.22 && v < 0.66) {
    const k = 0.45 + tn.fbmA(u, v, 4, 32, 2) * 0.2;
    set(o, 0.55 * k, 0.36 * k, 0.2 * k, 0.8, 0.6); return;
  }
  if (v > 0.62 && v < 0.72 && u > 0.2 && u < 0.43) {
    const claw = u < 0.25 && v < 0.66;
    if (!claw) { metal(0.32 + tn2.fbm(u, v, 16, 2) * 0.12 + smooth(0.7, 0.72, v) * 0.1); return; }
  }
  // serrote: lâmina trapezoidal com dentes
  const bu0 = 0.56, bu1 = lerp(0.76, 0.7, (0.66 - v) / 0.44);
  if (v > 0.22 && v < 0.66) {
    const teeth = (fract(v * 40) * 0.025);
    if (u > bu0 - teeth && u < bu1) {
      const c = 0.42 + tn2.fbmA(u, v, 32, 4, 2) * 0.1 + smooth(bu1 - 0.02, bu1, u) * 0.1;
      metal(c); return;
    }
  }
  if (v >= 0.65 && v < 0.79 && u > 0.55 && u < 0.79) {
    const hole = u > 0.61 && u < 0.73 && v > 0.69 && v < 0.75;
    if (!hole) { const k = 0.5 + tn.fbm(u, v, 8, 2) * 0.15; set(o, 0.5 * k, 0.24 * k, 0.12 * k, 0.85, 0.5); }
  }
}

const GEN = {
  stone(u, v, o) {
    const n = tn.fbm(u, v, 4, 6, 0.55);
    const n2 = tn2.fbm(u, v, 16, 3);
    const [f1, f2] = tn2.worley(u, v, 4);
    const crack = smooth(0.06, 0.0, f2 - f1) * smooth(0.35, 0.6, tn.fbm(u, v, 2, 2));
    const base = 0.44 + (n - 0.5) * 0.25 + (n2 - 0.5) * 0.12;
    set(o, base * 1.02, base, base * 0.97, n * 0.6 + n2 * 0.4 - crack * 0.6, 0.82 + crack * 0.1);
    o.r *= 1 - crack * 0.5; o.g *= 1 - crack * 0.5; o.b *= 1 - crack * 0.5;
  },
  cobble(u, v, o) {
    const [f1, f2, id] = tn.worley(u, v, 5);
    const edge = f2 - f1;
    const n = tn2.fbm(u, v, 16, 4);
    const stone = smooth(0.04, 0.14, edge);
    const shade = 0.36 + id * 0.22 + (n - 0.5) * 0.15;
    const mortar = 0.18 + n * 0.08;
    const c = lerp(mortar, shade, stone);
    set(o, c * 1.03, c, c * 0.95, stone * (0.6 + smooth(0.1, 0.5, edge) * 0.4) + n * 0.15, lerp(0.95, 0.8, stone));
  },
  dirt: dirtSample,
  gravel(u, v, o) {
    const [f1, f2, id] = tn2.worley(u, v, 14);
    const edge = f2 - f1;
    const n = tn.fbm(u, v, 32, 2);
    const peb = smooth(0.02, 0.2, edge);
    const tone = 0.3 + id * 0.35;
    const warm = tn.hash(Math.floor(id * 999), 3) * 0.08;
    const c = lerp(0.15, tone, peb) * (0.85 + n * 0.3);
    set(o, c + warm, c + warm * 0.5, c * 0.95, peb * (1 - f1 * 1.5) + n * 0.1, 0.9);
  },
  grass_top(u, v, o) { grassColor(u, v, o); },
  grass_side(u, v, o) {
    const top = 1 - v;
    const edge = 0.16 + tn.fbmA(u, 0.5, 8, 1, 3) * 0.14 + tn2.fbmA(u, 0.3, 64, 1, 1) * 0.12;
    if (top < edge) {
      grassColor(u, v, o, top / edge);
      o.h += 0.3;
    } else {
      dirtSample(u, v, o);
      const shadow = smooth(edge + 0.08, edge, top) * 0.35;
      o.r *= 1 - shadow; o.g *= 1 - shadow; o.b *= 1 - shadow;
    }
  },
  sand(u, v, o) {
    const n = tn.fbm(u, v, 4, 4);
    const grain = tn2.fbmA(u, v, 128, 128, 1);
    const ripple = Math.sin((v * 5 + tn.fbm(u, v, 2, 3) * 1.2) * Math.PI * 2) * 0.5 + 0.5;
    const c = 0.9 + (n - 0.5) * 0.12 + (grain - 0.5) * 0.18;
    set(o, 0.80 * c, 0.71 * c, 0.52 * c, ripple * 0.4 + grain * 0.4 + n * 0.2, 0.95);
  },
  log_side(u, v, o) {
    const streak = tn.fbmA(u, v, 24, 2, 4, 0.55);
    const fine = tn2.fbmA(u, v, 64, 8, 2);
    const furrow = smooth(0.42, 0.3, streak);
    const c = 0.8 + (fine - 0.5) * 0.3;
    set(o, 0.32 * c * (1 - furrow * 0.55), 0.22 * c * (1 - furrow * 0.55), 0.14 * c * (1 - furrow * 0.5),
      (1 - furrow) * 0.7 + fine * 0.3, 0.92);
  },
  log_top(u, v, o) {
    const dx = u - 0.5, dy = v - 0.5;
    const d = Math.sqrt(dx * dx + dy * dy) * 2;
    const warp = tn.fbm(u, v, 4, 3);
    if (d > 0.86 + warp * 0.08) {
      GEN.log_side(u * 4 % 1, v, o);
      return;
    }
    const rings = Math.sin((d * 9 + warp * 0.8) * Math.PI * 2) * 0.5 + 0.5;
    const fine = tn2.fbm(u, v, 32, 2);
    const c = 0.85 + (fine - 0.5) * 0.2 - rings * 0.18 - smooth(0.7, 0.86, d) * 0.15;
    set(o, 0.70 * c, 0.54 * c, 0.33 * c, 0.5 - rings * 0.3 + fine * 0.2, 0.75);
  },
  leaves(u, v, o) {
    // camadas de folhas elípticas pontudas, com rotação aleatória
    let best = -1, bx = 0, by = 0, bl = 1, bw = 1, bid = 0;
    const layers = [[7, tn], [11, tn2], [16, tn]];
    for (let li = 0; li < layers.length; li++) {
      const [cells, nz] = layers[li];
      const x = u * cells, y = v * cells;
      const xi = Math.floor(x), yi = Math.floor(y);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cx = xi + dx, cy = yi + dy;
          const wx = ((cx % cells) + cells) % cells, wy = ((cy % cells) + cells) % cells;
          for (let k = 0; k < 2; k++) {
            const h1 = nz.hash(wx * 3 + k * 17, wy * 5 + li * 31);
            const h2 = nz.hash(wy * 7 + k * 13 + li, wx * 11 + 3);
            const h3 = nz.hash(wx + wy * 19 + k * 7, li * 41 + k);
            const px = cx + h1, py = cy + h2;
            const ang = h3 * Math.PI * 2;
            const L = 0.55 + h1 * 0.35, W = L * (0.32 + h2 * 0.12);
            const rx = x - px, ry = y - py;
            const lx = rx * Math.cos(ang) + ry * Math.sin(ang);
            const ly = -rx * Math.sin(ang) + ry * Math.cos(ang);
            if (Math.abs(lx) >= L) continue;
            const t = lx / L;
            const half = W * (1 - t * t);
            if (Math.abs(ly) >= half) continue;
            const z = li * 10 + h3 + k;
            if (z > best) { best = z; bx = t; by = ly / half; bl = L; bw = W; bid = h3 * 0.6 + h2 * 0.4; }
          }
        }
      }
    }
    if (best < 0) { set(o, 0.05, 0.1, 0.03, 0, 0.8, 0); return; }
    const layer = Math.floor(best / 10);
    const rib = smooth(0.12, 0.0, Math.abs(by)) * (1 - Math.abs(bx)) * 0.35;
    const edge = 1 - by * by;
    const s = (0.55 + bid * 0.55) * (0.6 + 0.4 * edge) * (0.7 + layer * 0.15) * (1 + rib * 0.6);
    const yellow = bid > 0.85 ? 0.08 : 0;
    set(o, (0.17 + yellow) * s, (0.36 + yellow * 0.5) * s, 0.08 * s, edge * 0.6 + layer * 0.2 + rib, 0.6);
  },
  planks(u, v, o) {
    const rows = 4;
    const row = Math.floor(v * rows);
    const lv = fract(v * rows);
    const off = tn.hash(row, 7);
    const uu = fract(u + off);
    const seam = smooth(0.012, 0.0, Math.min(uu, 1 - uu)) ;
    const gap = smooth(0.05, 0.0, Math.min(lv, 1 - lv));
    const grain = tn.fbmA(fract(u + off * 3), v, 2, 32, 4, 0.6);
    const knot = tn2.fbmA(u, v, 4, 8, 2);
    const tint = 0.85 + tn2.hash(row, 3) * 0.25;
    const g = 0.8 + (grain - 0.5) * 0.6 - smooth(0.7, 0.85, knot) * 0.2;
    const k = tint * g * (1 - Math.max(gap, seam) * 0.75);
    set(o, 0.66 * k, 0.48 * k, 0.28 * k, (1 - Math.max(gap, seam)) * 0.8 + grain * 0.2, 0.7);
  },
  // mesa de trabalho: tampo com moldura e grade 3x3
  table_top(u, v, o) {
    GEN.planks(u * 0.999, v, o);
    const e = Math.min(u, v, 1 - u, 1 - v);
    if (e < 0.1) {
      const grain = tn.fbmA(u + v, e * 3, 3, 24, 3);
      const k = 0.62 * (0.85 + grain * 0.3) * (0.75 + 0.25 * smooth(0, 0.03, e)) * (1 - smooth(0.085, 0.1, e) * 0.3);
      set(o, 0.6 * k, 0.42 * k, 0.24 * k, 0.9 - smooth(0.08, 0.1, e) * 0.5, 0.65);
      return;
    }
    const cell = (x) => { const g = fract((x - 0.1) / 0.8 * 3); return Math.min(g, 1 - g) * 0.8 / 3; };
    const groove = Math.max(smooth(0.012, 0.0, cell(u)), smooth(0.012, 0.0, cell(v)));
    o.r *= 1 - groove * 0.55; o.g *= 1 - groove * 0.55; o.b *= 1 - groove * 0.55;
    o.h -= groove * 0.6;
    // manchas de uso
    const wear = tn2.fbm(u, v, 3, 3);
    o.r *= 0.92 + wear * 0.12; o.g *= 0.92 + wear * 0.12; o.b *= 0.92 + wear * 0.12;
  },
  table_side(u, v, o) { tableFrame(u, v, o, false); },
  // ---- fornalha ----
  furnace_side(u, v, o) { smoothStone(u, v, o, 0.06); },
  furnace_top(u, v, o) { smoothStone(u, v, o, 0.1); },
  furnace_front(u, v, o) { furnaceFront(u, v, o, false); },
  furnace_front_lit(u, v, o) { furnaceFront(u, v, o, true); },
  // ---- minérios ----
  coal_ore(u, v, o) { ore(u, v, o, [0.07, 0.07, 0.075], 0.25); },
  iron_ore(u, v, o) { ore(u, v, o, [0.78, 0.58, 0.44], 0.4); },
  stone_brick(u, v, o) {
    const row = Math.floor(v * 2), lv = fract(v * 2);
    const uu = u + (row % 2) * 0.5, lu = fract(uu);
    const mortar = Math.max(smooth(0.05, 0.02, Math.min(lv, 1 - lv)), smooth(0.03, 0.012, Math.min(lu, 1 - lu)));
    const n = tn.fbm(u, v, 8, 4), n2 = tn2.fbm(u, v, 32, 2);
    const id = tn.hash(Math.floor(uu) + row * 7, row);
    const [f1, f2] = tn2.worley(u, v, 6);
    const crack = smooth(0.03, 0, f2 - f1) * (id > 0.6 ? 0.6 : 0);
    const c = (0.44 + id * 0.08 + (n - 0.5) * 0.12 + n2 * 0.05) * (1 - crack * 0.4);
    const m = 0.3 + n * 0.06;
    const k = lerp(c, m, mortar);
    set(o, k * 1.01, k, k * 0.98, (1 - mortar) * 0.8 + n * 0.2 - crack * 0.3, 0.85);
  },
  sandstone(u, v, o) {
    GEN.sand(u, v, o);
    const band = Math.sin(v * Math.PI * 10 + tn.fbm(u, v, 4, 2) * 2) * 0.5 + 0.5;
    const k = 0.88 + band * 0.12;
    o.r *= k; o.g *= k * 0.98; o.b *= k * 0.92;
    o.h = band * 0.6 + o.h * 0.4;
    const e = smooth(0.06, 0.0, Math.min(v, 1 - v));
    o.r *= 1 - e * 0.25; o.g *= 1 - e * 0.25; o.b *= 1 - e * 0.25;
  },
  sandstone_top(u, v, o) { GEN.sand(u, v, o); o.r *= 0.97; o.g *= 0.93; o.b *= 0.85; },
  bookshelf(u, v, o) {
    // tampo e base de madeira, duas prateleiras de livros
    if (v < 0.08 || v > 0.92 || (v > 0.47 && v < 0.53)) { GEN.planks(u, v * 0.3, o); o.r *= 0.85; o.g *= 0.85; o.b *= 0.85; return; }
    const shelf = v < 0.5 ? 0 : 1;
    const y0 = shelf ? 0.53 : 0.08, y1 = shelf ? 0.92 : 0.47;
    let x = 0.03, k = shelf * 17;
    while (x < 0.97) {
      const w = 0.05 + tn.hash(k, 3) * 0.06;
      const hgt = 0.75 + tn.hash(k, 4) * 0.25;
      if (u >= x && u < x + w) {
        const top = y0 + (y1 - y0) * hgt;
        if (v > top) break;
        const hue = Math.floor(tn.hash(k, 5) * 5);
        const cols = [[0.45, 0.1, 0.08], [0.12, 0.25, 0.4], [0.15, 0.32, 0.14], [0.5, 0.36, 0.12], [0.3, 0.15, 0.32]][hue];
        const lu = (u - x) / w;
        const sh = 0.75 + Math.sin(lu * Math.PI) * 0.3;
        const deco = Math.abs(v - (y0 + (top - y0) * 0.8)) < 0.012 ? 1.6 : 1;
        set(o, cols[0] * sh * deco, cols[1] * sh * deco, cols[2] * sh * deco, Math.sin(lu * Math.PI) * 0.8, 0.6);
        return;
      }
      x += w + 0.004; k++;
    }
    set(o, 0.12, 0.08, 0.05, 0, 0.9); // fundo escuro da estante
  },
  chest_side(u, v, o) { chest(u, v, o, false); },
  chest_front(u, v, o) { chest(u, v, o, true); },
  chest_top(u, v, o) { chest(u, v, o, false, true); },
  iron_block(u, v, o) {
    const e = Math.min(u, v, 1 - u, 1 - v);
    const bevel = smooth(0, 0.06, e);
    const brush = tn.fbmA(u, v, 64, 2, 2) * 0.08;
    const n = tn2.fbm(u, v, 4, 3);
    const c = 0.66 + brush + (n - 0.5) * 0.08 - (1 - bevel) * 0.15;
    const rivet = [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]].some(([a, b]) => Math.hypot(u - a, v - b) < 0.03);
    set(o, c, c * 1.0, c * 1.03, bevel * 0.7 + (rivet ? 0.4 : 0), 0.32);
  },
  torch(u, v, o) {
    // cabo de madeira no centro e chama no topo (o resto é transparente)
    const du = Math.abs(u - 0.5);
    if (v < 0.62 && du < 0.035) { const k = 0.8 + tn.fbmA(u, v, 4, 32, 2) * 0.3; set(o, 0.45 * k, 0.3 * k, 0.15 * k, 0.6, 0.7); return; }
    const fy = (v - 0.6) / 0.28;
    if (fy > 0 && fy < 1) {
      const wdt = 0.09 * Math.sin(Math.min(1, fy * 1.25) * Math.PI) ** 0.7 * (1 - fy * 0.35);
      if (du < wdt) {
        const core = 1 - du / wdt;
        set(o, 1.0, 0.55 + core * 0.4, 0.12 + core * 0.5 * (1 - fy), 1, 0.5);
        return;
      }
    }
    set(o, 0.3, 0.2, 0.1, 0, 1, 0);
  },
  cactus(u, v, o) {
    // gomos verticais com espinhos
    const rib = Math.cos(u * Math.PI * 2 * 4) * 0.5 + 0.5;
    const n = tn.fbm(u, v, 4, 3);
    const k = (0.55 + rib * 0.35) * (0.9 + n * 0.2);
    set(o, 0.16 * k, 0.42 * k, 0.14 * k, rib * 0.8 + n * 0.2, 0.55);
    const sx = fract(u * 4 + 0.5), sy = fract(v * 6 + (Math.floor(u * 4) % 2) * 0.5);
    if (Math.hypot(sx - 0.5, sy - 0.5) < 0.06) set(o, 0.85, 0.82, 0.65, 1.2, 0.5);
    const e = smooth(0.04, 0.0, Math.min(u, 1 - u));
    o.r *= 1 - e * 0.3; o.g *= 1 - e * 0.3; o.b *= 1 - e * 0.3;
  },
  cactus_top(u, v, o) {
    const r = Math.hypot(u - 0.5, v - 0.5);
    const ang = Math.atan2(v - 0.5, u - 0.5);
    const rib = Math.cos(ang * 8) * 0.5 + 0.5;
    const k = 0.6 + rib * 0.25 * smooth(0.05, 0.4, r) + tn.fbm(u, v, 6, 2) * 0.15;
    set(o, 0.2 * k, 0.48 * k, 0.17 * k, rib * 0.5 - r * 0.6, 0.55);
  },
  dead_bush(u, v, o) {
    // galhos secos ramificados (alfa recortado)
    let hit = false;
    for (let k = 0; k < 7 && !hit; k++) {
      const a = (tn.hash(k, 21) - 0.5) * 1.6;
      const len = 0.45 + tn.hash(k, 22) * 0.4;
      const x0 = 0.5 + (tn.hash(k, 23) - 0.5) * 0.1;
      const t = v / len;
      if (t > 1) continue;
      const cx = x0 + Math.sin(a) * v * 0.9 + Math.sin(v * 18 + k) * 0.01;
      const w = 0.016 * (1 - t) + 0.004;
      if (Math.abs(u - cx) < w) hit = true;
      // ramo lateral
      const bv = len * 0.5, bx = x0 + Math.sin(a) * bv * 0.9;
      if (v > bv && v < bv + 0.2) { const cx2 = bx + (v - bv) * (a > 0 ? 1.2 : -1.2); if (Math.abs(u - cx2) < 0.008) hit = true; }
    }
    if (hit) { const k = 0.8 + tn.fbm(u, v, 16, 2) * 0.3; set(o, 0.42 * k, 0.3 * k, 0.17 * k, 0.6, 0.8); }
    else set(o, 0.4, 0.3, 0.17, 0, 1, 0);
  },
  tallgrass(u, v, o) { if (!grassBlades(u, v, o, 26, 0.95)) set(o, 0.25, 0.45, 0.11, 0, 0.8, 0); },
  flower_red(u, v, o) { flower(u, v, o, 'red'); },
  flower_yellow(u, v, o) { flower(u, v, o, 'yellow'); },
  wool(u, v, o) {
    const [f1, f2, id] = tn.worley(u, v, 7);
    const lump = smooth(0.0, 0.5, f2 - f1 + 0.1);
    const fib = tn2.fbmA(u, v, 64, 64, 3, 0.6);
    const n = tn.fbm(u, v, 8, 3);
    const c = (0.78 + lump * 0.12 + fib * 0.1 + id * 0.04) * (0.92 + n * 0.1);
    set(o, c, c * 0.97, c * 0.9, lump * 0.7 + fib * 0.3, 0.98);
  },
  table_front(u, v, o) { tableFrame(u, v, o, true); },
  glass(u, v, o) {
    const e = Math.min(u, v, 1 - u, 1 - v);
    const frame = smooth(0.05, 0.035, e);
    const streak = smooth(0.03, 0, Math.abs(fract(u + v * 0.8) - 0.3)) * 0.4 + smooth(0.015, 0, Math.abs(fract(u + v * 0.8) - 0.38)) * 0.3;
    const c = lerp(0.85, 0.75, frame);
    set(o, c, c * 1.02, c * 1.04, frame, lerp(0.05, 0.4, frame), clamp(0.12 + streak + frame));
  },
  snow(u, v, o) {
    const n = tn.fbm(u, v, 4, 5);
    const sp = tn2.fbmA(u, v, 128, 128, 1);
    const sparkle = sp > 0.88 ? 0.08 : 0;
    const c = 0.9 + (n - 0.5) * 0.08 + sparkle;
    set(o, c * 0.97, c * 0.98, c, n, 0.6 - sparkle * 3);
  },
  snow_side(u, v, o) {
    const top = 1 - v;
    const edge = 0.2 + tn.fbmA(u, 0.5, 6, 1, 3) * 0.12;
    if (top < edge) {
      GEN.snow(u, v, o); o.h += 0.3;
    } else {
      dirtSample(u, v, o);
    }
  },
  brick(u, v, o) {
    const rows = 4;
    const row = Math.floor(v * rows);
    const lv = fract(v * rows);
    const uu = u * 2 + (row % 2) * 0.5;
    const col = Math.floor(uu);
    const lu = fract(uu);
    const mw = 0.07;
    const mortar = Math.max(smooth(mw, mw * 0.5, Math.min(lv, 1 - lv)), smooth(mw * 0.5, mw * 0.25, Math.min(lu, 1 - lu)));
    const n = tn.fbm(u, v, 16, 4);
    const id = tn.hash(((col % 2) + 2) % 2 + row * 3, row);
    const bevel = smooth(0, 0.15, Math.min(lv, 1 - lv)) * smooth(0, 0.08, Math.min(lu, 1 - lu));
    let r = (0.52 + id * 0.12) * (0.8 + n * 0.4), g = (0.22 + id * 0.05) * (0.8 + n * 0.4), b = (0.16 + id * 0.03) * (0.8 + n * 0.4);
    const m = 0.62 + n * 0.1;
    r = lerp(r, m, mortar); g = lerp(g, m * 0.97, mortar); b = lerp(b, m * 0.92, mortar);
    set(o, r, g, b, (1 - mortar) * (0.6 + bevel * 0.4) + n * 0.1, lerp(0.85, 0.95, mortar));
  },
  water(u, v, o) {
    const n = tn.fbm(u, v, 4, 5, 0.5);
    set(o, 0.035, 0.12, 0.16, n, 0.05, 0.85);
  },
  // ---- cama: cobertor vermelho acolchoado, travesseiro e estrutura de madeira ----
  bed_top(u, v, o) {
    const n = tn.fbm(u, v, 8, 3), fold = Math.sin(u * 18 + tn.fbm(u, v, 3, 2) * 4) * 0.5 + 0.5;
    if (v < 0.3 && u > 0.1 && u < 0.9 && v > 0.06) {
      // travesseiro
      const e = Math.min(u - 0.1, 0.9 - u, v - 0.06, 0.3 - v);
      const k = 0.85 + smooth(0, 0.06, e) * 0.12 + n * 0.06;
      set(o, 0.93 * k, 0.92 * k, 0.88 * k, 0.4 + smooth(0, 0.08, e) * 0.5, 0.9);
      return;
    }
    const quilt = smooth(0.04, 0.0, Math.abs(fract(u * 3) - 0.5) - 0.46) + smooth(0.04, 0.0, Math.abs(fract(v * 3) - 0.5) - 0.46);
    const k = 0.75 + fold * 0.15 + n * 0.12 - quilt * 0.15;
    if (v < 0.34) set(o, 0.88 * k, 0.86 * k, 0.82 * k, 0.5, 0.9); // lençol
    else set(o, 0.62 * k, 0.09 * k, 0.1 * k, 0.4 + fold * 0.3 - quilt * 0.3, 0.92);
  },
  bed_side(u, v, o) {
    if (v < 0.42) { GEN.planks(u, v * 0.5, o); if (v < 0.12 && (u < 0.12 || u > 0.88)) { o.r *= 0.7; o.g *= 0.7; o.b *= 0.7; } else if (v < 0.12) set(o, 0, 0, 0, 0, 1, 0); return; }
    const n = tn.fbm(u, v, 8, 3);
    const k = 0.72 + n * 0.2 - smooth(0.46, 0.42, v) * 0.25;
    set(o, 0.6 * k, 0.09 * k, 0.1 * k, 0.5 + n * 0.3, 0.92);
  },
  bed_head(u, v, o) {
    // cabeceira de madeira alta
    GEN.planks(u, v, o);
    const e = Math.min(u, 1 - u, 1 - v);
    if (e < 0.07) { o.r *= 0.75; o.g *= 0.75; o.b *= 0.75; o.h = 0.9; }
  },
  bed_foot(u, v, o) { GEN.bed_side(u, v, o); },
  // ---- terra arada: sulcos escuros e úmidos ----
  farmland(u, v, o) {
    dirtSample(u, v, o);
    const row = fract(u * 4);
    const furrow = smooth(0.25, 0.05, Math.abs(row - 0.5) - 0.2);
    const k = 0.62 - furrow * 0.22;
    o.r *= k; o.g *= k * 0.95; o.b *= k * 0.9;
    o.h = 0.7 - furrow * 0.6 + o.h * 0.2; o.ro = 0.6 + furrow * 0.2;
  },
  // ---- trigo em 4 fases ----
  wheat0(u, v, o) { if (!grassBlades(u, v, o, 16, 0.5)) set(o, 0.25, 0.45, 0.11, 0, 0.8, 0); },
  wheat1(u, v, o) { if (!grassBlades(u, v, o, 22, 0.85)) set(o, 0.25, 0.45, 0.11, 0, 0.8, 0); },
  wheat2(u, v, o) { wheatStalks(u, v, o, 0.45); },
  wheat3(u, v, o) { wheatStalks(u, v, o, 1); },
  // ---- cristal: pedra com gemas azul-turquesa (brilham no escuro) ----
  crystal_ore(u, v, o) {
    GEN.stone(u, v, o);
    const [f1, f2, id] = tn2.worley(u, v, 7);
    if (id < 0.3 && f1 < 0.1 + id * 0.12) {
      const facet = fract((f2 - f1) * 9);
      const k = 0.65 + facet * 0.45;
      set(o, 0.25 * k, 0.85 * k, 0.9 * k, 1.1 + facet * 0.2, 0.15);
    }
  },
  crystal_block(u, v, o) {
    const [f1, f2, id] = tn.worley(u, v, 5);
    const facet = fract((f2 - f1) * 6 + id);
    const k = 0.55 + facet * 0.4 + tn2.fbm(u, v, 24, 2) * 0.1;
    const edge = smooth(0.04, 0, f2 - f1);
    set(o, (0.22 + edge * 0.5) * k, (0.78 + edge * 0.2) * k, (0.86 + edge * 0.1) * k, facet * 0.6 + edge * 0.4, 0.12);
  },
  mossy_cobble(u, v, o) {
    GEN.cobble(u, v, o);
    const moss = smooth(0.48, 0.62, tn.fbm(u + 3, v, 4, 4)) * (0.6 + tn2.fbm(u, v, 32, 2) * 0.5);
    if (moss > 0.05) { o.r = lerp(o.r, 0.2, moss); o.g = lerp(o.g, 0.36, moss); o.b = lerp(o.b, 0.12, moss); o.ro = lerp(o.ro, 1, moss); }
  },
};

// talos de trigo com espigas (ripe 0..1: de verde a dourado)
function wheatStalks(u, v, o, ripe) {
  for (let k = 0; k < 9; k++) {
    const x0 = 0.08 + tn.hash(k, 31) * 0.84;
    const hgt = 0.7 + tn.hash(k, 32) * 0.28;
    if (v > hgt) continue;
    const t = v / hgt;
    const cx = x0 + (tn.hash(k, 33) - 0.5) * 0.12 * t * t;
    const d = Math.abs(u - cx);
    const gold = [lerp(0.36, 0.78, ripe), lerp(0.5, 0.6, ripe), lerp(0.14, 0.22, ripe)];
    // espiga no alto
    if (t > 0.68) {
      const w = 0.03 * Math.sin((t - 0.68) / 0.32 * Math.PI) + 0.006;
      if (d < w) {
        const grain = 0.8 + Math.abs(Math.sin(v * 140)) * 0.25;
        set(o, gold[0] * grain, gold[1] * grain, gold[2] * grain, 0.8, 0.7);
        return;
      }
    } else if (d < 0.009) {
      set(o, gold[0] * 0.85, gold[1] * 0.9, gold[2], 0.6, 0.7);
      return;
    }
  }
  set(o, 0, 0, 0, 0, 1, 0);
}

// ---------- objetos novos (texturas mais simples, em 128 px) ----------
// flor genérica: pétalas em volta de um miolo, na cor dada
function flowerC(u, v, o, petal, center, petals = 5, size = 0.15) {
  const cy = 0.7, du = u - 0.5, dv = v - cy, r = Math.hypot(du, dv);
  const ang = Math.atan2(dv, du);
  const edge = size * (0.75 + 0.25 * Math.abs(Math.cos(ang * petals / 2)));
  if (r < edge) {
    if (r < size * 0.3) { set(o, center[0], center[1], center[2], 1, 0.8); return; }
    const k = 0.75 + 0.25 * (r / edge) + tn.fbm(u, v, 16, 2) * 0.12;
    set(o, petal[0] * k, petal[1] * k, petal[2] * k, 0.8 - r * 2, 0.6); return;
  }
  const stemX = 0.5 + Math.sin(v * 5) * 0.015;
  if (v < cy - 0.05 && Math.abs(u - stemX) < 0.014) { set(o, 0.16, 0.34, 0.08, 0.6, 0.7); return; }
  for (const [lx, ly, a] of [[0.42, 0.28, 0.7], [0.58, 0.36, -0.7]]) {
    const x = u - lx, y = v - ly;
    const rx = x * Math.cos(a) - y * Math.sin(a), ry = x * Math.sin(a) + y * Math.cos(a);
    if ((rx * rx) / 0.006 + (ry * ry) / 0.0012 < 1) { set(o, 0.18, 0.38, 0.09, 0.6, 0.7); return; }
  }
  set(o, 0, 0, 0, 0, 1, 0);
}
// cogumelo: chapéu arredondado sobre um pé
function mushroom(u, v, o, cap, dots) {
  const du = (u - 0.5) / 0.3, dv = (v - 0.42) / 0.2;
  if (dv > 0 && du * du + dv * dv < 1) {
    const [f1, , id] = tn.worley(u, v, 6);
    const spot = dots && id > 0.45 && f1 < 0.07;
    const k = 0.8 + dv * 0.3 + tn.fbm(u, v, 12, 2) * 0.1;
    if (spot) { set(o, 0.95, 0.93, 0.88, 1, 0.6); return; }
    set(o, cap[0] * k, cap[1] * k, cap[2] * k, 0.7 + dv * 0.3, 0.6); return;
  }
  if (v < 0.44 && v > 0.08 && Math.abs(u - 0.5) < 0.07) {
    const k = 0.85 + tn.fbm(u, v, 24, 2) * 0.15;
    set(o, 0.88 * k, 0.84 * k, 0.74 * k, 0.6, 0.7); return;
  }
  set(o, 0, 0, 0, 0, 1, 0);
}
// casca de abóbora / melancia: gomos verticais
function ribbed(u, v, o, base, dark, ribs) {
  const rib = Math.abs(Math.sin(u * Math.PI * ribs));
  const n = tn.fbm(u, v, 8, 3), n2 = tn2.fbm(u, v, 40, 2);
  const k = (0.75 + rib * 0.25) * (0.9 + n * 0.15 + n2 * 0.06);
  const c = [lerp(dark[0], base[0], rib), lerp(dark[1], base[1], rib), lerp(dark[2], base[2], rib)];
  set(o, c[0] * k, c[1] * k, c[2] * k, rib * 0.7 + n * 0.3, 0.6);
}
// fardo: palha em fios
function straw(u, v, o, along) {
  const s = along === 'v' ? tn.fbmA(u, v, 48, 4, 3) : tn.fbmA(u, v, 4, 48, 3);
  const n = tn2.fbm(u, v, 6, 2);
  const k = 0.7 + s * 0.4 + (n - 0.5) * 0.1;
  set(o, 0.86 * k, 0.70 * k, 0.28 * k, s, 0.9);
}
Object.assign(GEN, {
  // concreto: liso e claro (as cores vêm do tingimento de cada bloco)
  concrete(u, v, o) {
    const n = tn.fbm(u, v, 6, 3), g = tn2.fbmA(u, v, 96, 96, 1);
    const c = 0.86 + (n - 0.5) * 0.06 + (g - 0.5) * 0.05;
    set(o, c, c, c, n * 0.3 + g * 0.2, 0.75);
  },
  marble(u, v, o) {
    const w = tn.fbm(u, v, 3, 5, 0.6);
    const vein = smooth(0.03, 0, Math.abs(Math.sin((u * 2 + v + w * 3) * Math.PI)) * 0.25);
    const c = 0.93 - vein * 0.35 + (tn2.fbm(u, v, 24, 2) - 0.5) * 0.03;
    set(o, c, c * 0.99, c * 0.97, 0.5 - vein * 0.3, 0.25);
  },
  roof_tiles(u, v, o) {
    const row = Math.floor(v * 4), lv = fract(v * 4), uu = u * 4 + (row % 2) * 0.5, lu = fract(uu);
    const round = Math.sqrt(Math.max(0, 1 - (2 * lu - 1) ** 2));
    const shade = 0.55 + round * 0.45 - smooth(0.25, 0, lv) * 0.25;
    const id = tn.hash(Math.floor(uu), row), n = tn2.fbm(u, v, 24, 2);
    const k = shade * (0.85 + id * 0.2 + (n - 0.5) * 0.1);
    set(o, 0.70 * k, 0.30 * k, 0.18 * k, round * 0.7 + lv * 0.3, 0.7);
  },
  smooth_stone(u, v, o) { smoothStone(u, v, o, 0.04); },
  lamp(u, v, o) {
    // vidro amarelado com grade de metal escuro
    const e = Math.min(u, v, 1 - u, 1 - v);
    const bar = Math.min(Math.abs(u - 0.5), Math.abs(v - 0.5));
    if (e < 0.07 || bar < 0.03) { const n = tn.fbm(u, v, 12, 2); set(o, 0.18 + n * 0.05, 0.16 + n * 0.05, 0.14, 0.8, 0.5); return; }
    const glow = 0.85 + tn.fbm(u, v, 5, 3) * 0.2;
    set(o, 1.0 * glow, 0.86 * glow, 0.5 * glow, 0.2, 0.3);
  },
  pumpkin_side(u, v, o) { ribbed(u, v, o, [0.95, 0.55, 0.12], [0.62, 0.30, 0.05], 3); },
  pumpkin_top(u, v, o) {
    const r = Math.hypot(u - 0.5, v - 0.5);
    if (r < 0.07) { set(o, 0.32, 0.24, 0.1, 1, 0.8); return; }
    const a = Math.atan2(v - 0.5, u - 0.5);
    const rib = Math.abs(Math.sin(a * 4));
    const k = (0.75 + rib * 0.25) * (0.9 + tn.fbm(u, v, 8, 3) * 0.15);
    set(o, 0.9 * k, 0.5 * k, 0.1 * k, rib, 0.6);
  },
  pumpkin_face(u, v, o) {
    ribbed(u, v, o, [0.95, 0.55, 0.12], [0.62, 0.30, 0.05], 3);
    // olhos triangulares e boca sorridente (acesos por dentro)
    const eye = (cx) => { const x = Math.abs(u - cx), y = v - 0.6; return y > 0 && y < 0.16 && x < (0.16 - y) * 0.6; };
    const mouthY = 0.3 + Math.pow((u - 0.5) * 2, 2) * 0.08;
    const inMouth = u > 0.22 && u < 0.78 && Math.abs(v - mouthY) < 0.055;
    const tooth = v > mouthY && (Math.abs(u - 0.4) < 0.03 || Math.abs(u - 0.6) < 0.03); // dentinhos em cima
    const mouth = inMouth && !tooth;
    if (eye(0.32) || eye(0.68) || mouth) { const g = 0.9 + tn.fbm(u, v, 10, 2) * 0.1; set(o, 1.0 * g, 0.78 * g, 0.25 * g, 0, 0.4); }
  },
  melon_side(u, v, o) {
    const stripe = Math.abs(Math.sin((u + tn.fbm(u, v, 4, 3) * 0.08) * Math.PI * 5));
    const n = tn2.fbm(u, v, 20, 2);
    const k = 0.85 + n * 0.15;
    if (stripe > 0.7) set(o, 0.12 * k, 0.32 * k, 0.08 * k, 0.4, 0.5); else set(o, 0.35 * k, 0.62 * k, 0.2 * k, 0.6, 0.5);
  },
  melon_top(u, v, o) {
    const r = Math.hypot(u - 0.5, v - 0.5);
    const ring = Math.abs(Math.sin(r * Math.PI * 7));
    const k = 0.85 + tn.fbm(u, v, 12, 2) * 0.15;
    set(o, lerp(0.15, 0.35, ring) * k, lerp(0.38, 0.6, ring) * k, 0.12 * k, ring * 0.5, 0.5);
  },
  hay_side(u, v, o) {
    straw(u, v, o, 'v');
    // duas faixas de corda vermelha
    if (Math.abs(v - 0.28) < 0.05 || Math.abs(v - 0.72) < 0.05) { const t = tn.fbmA(u, v, 32, 4, 2); set(o, 0.55 * (0.7 + t * 0.4), 0.12, 0.08, 0.9, 0.7); }
  },
  hay_top(u, v, o) { straw(u, v, o, 'u'); },
  gold_ore(u, v, o) { ore(u, v, o, [0.98, 0.80, 0.22], 0.38); },
  gold_block(u, v, o) {
    const e = Math.min(u, v, 1 - u, 1 - v);
    const bevel = smooth(0, 0.07, e);
    const brush = tn.fbmA(u, v, 64, 2, 2) * 0.08;
    const c = 0.82 + brush + (1 - bevel) * -0.18;
    set(o, 1.0 * c, 0.78 * c, 0.22 * c, bevel * 0.5 + brush, 0.25);
  },
  ice(u, v, o) {
    const [f1, f2] = tn.worley(u, v, 4);
    const crack = smooth(0.02, 0, f2 - f1);
    const n = tn2.fbm(u, v, 6, 3);
    const c = 0.82 + n * 0.1 + crack * 0.12;
    set(o, 0.70 * c, 0.86 * c, 1.0 * c, 0.4 + crack * 0.4, 0.1);
  },
  mushroom_red(u, v, o) { mushroom(u, v, o, [0.82, 0.12, 0.1], true); },
  mushroom_brown(u, v, o) { mushroom(u, v, o, [0.55, 0.38, 0.24], false); },
  flower_blue(u, v, o) { flowerC(u, v, o, [0.25, 0.42, 0.95], [0.15, 0.15, 0.4], 8, 0.15); },
  flower_pink(u, v, o) { flowerC(u, v, o, [0.98, 0.5, 0.72], [0.95, 0.85, 0.3], 6, 0.14); },
  flower_white(u, v, o) { flowerC(u, v, o, [0.97, 0.97, 0.95], [0.98, 0.8, 0.1], 12, 0.15); },
  bounce(u, v, o) {
    // gelatina verde com um núcleo mais escuro
    const e = Math.min(u, v, 1 - u, 1 - v);
    const n = tn.fbm(u, v, 5, 3);
    const ring = e > 0.22 && e < 0.28 ? 0.85 : 1;
    const inner = e > 0.28 ? 0.82 : 1;
    const k = (0.8 + n * 0.2) * ring * inner;
    set(o, 0.42 * k, 0.86 * k, 0.38 * k, 0.4 + n * 0.3, 0.15);
  },
  note_block(u, v, o) {
    GEN.planks ? GEN.planks(u, v, o) : set(o, 0.5, 0.35, 0.2, 0.5, 0.8);
    o.r *= 0.7; o.g *= 0.55; o.b *= 0.5;
    // nota musical ♪ no centro
    const head = ((u - 0.42) / 0.11) ** 2 + ((v - 0.33) / 0.08) ** 2 < 1;
    const stem = u > 0.5 && u < 0.545 && v > 0.33 && v < 0.75;
    const flag = v > 0.62 && v < 0.75 && u > 0.5 && u < 0.5 + (0.75 - v) * 1.4 + 0.04;
    if (head || stem || flag) set(o, 0.12, 0.08, 0.06, 1, 0.6);
  },
  checker(u, v, o) {
    const on = (Math.floor(u * 2) + Math.floor(v * 2)) % 2 === 0;
    const n = tn.fbm(u, v, 8, 2);
    const c = on ? 0.92 + n * 0.05 : 0.1 + n * 0.05;
    set(o, c, c, c, on ? 0.6 : 0.4, 0.35);
  },
  // alvo: anéis vermelhos e brancos sobre palha
  target(u, v, o) {
    const r = Math.hypot(u - 0.5, v - 0.5);
    const n = tn.fbm(u, v, 10, 2);
    if (r > 0.47) { const k = 0.8 + n * 0.2; set(o, 0.85 * k, 0.72 * k, 0.38 * k, 0.5, 0.9); return; }
    const ring = Math.floor(r / 0.094);
    const red = ring % 2 === 0;
    const k = 0.9 + n * 0.1;
    if (red) set(o, 0.86 * k, 0.16 * k, 0.13 * k, 0.5, 0.6); else set(o, 0.95 * k, 0.94 * k, 0.9 * k, 0.5, 0.6);
  },
  rainbow(u, v, o) {
    const bands = [[0.9, 0.15, 0.15], [0.98, 0.55, 0.1], [0.98, 0.88, 0.15], [0.25, 0.75, 0.25], [0.2, 0.45, 0.95], [0.55, 0.25, 0.85]];
    const b = bands[Math.min(5, Math.floor(v * 6))];
    const k = 0.88 + tn.fbm(u, v, 10, 2) * 0.12;
    set(o, b[0] * k, b[1] * k, b[2] * k, fract(v * 6) * 0.5, 0.5);
  },
});
// resolução menor para as texturas simples (gera 4x mais rápido e usa 1/4 da memória no tablet)
const LOWRES = new Set(['concrete', 'marble', 'roof_tiles', 'smooth_stone', 'lamp', 'pumpkin_side', 'pumpkin_top', 'pumpkin_face',
  'melon_side', 'melon_top', 'hay_side', 'hay_top', 'gold_ore', 'gold_block', 'ice', 'mushroom_red', 'mushroom_brown',
  'flower_blue', 'flower_pink', 'flower_white', 'bounce', 'note_block', 'checker', 'rainbow', 'target']);

const NORMAL_STRENGTH = {
  stone: 3.0, cobble: 5, dirt: 3, gravel: 4, grass_top: 2.5, grass_side: 3, sand: 1.8,
  log_side: 5, log_top: 2.5, leaves: 3, planks: 3, glass: 2, snow: 1.2, snow_side: 2, brick: 4, water: 1.5,
  table_top: 3, table_side: 3, table_front: 3, furnace_side: 2.5, furnace_top: 2.5, furnace_front: 3, furnace_front_lit: 3, coal_ore: 3.5, iron_ore: 3.5, stone_brick: 4, sandstone: 2, sandstone_top: 1.8, bookshelf: 3, chest_side: 3, chest_front: 3, chest_top: 3, iron_block: 2, torch: 1, cactus: 3, cactus_top: 2.5, dead_bush: 1, tallgrass: 1.5, flower_red: 1.5, flower_yellow: 1.5, wool: 4,
  bed_top: 2.5, bed_side: 2.5, bed_head: 3, bed_foot: 2.5, farmland: 3.5, wheat0: 1, wheat1: 1, wheat2: 1, wheat3: 1,
  crystal_ore: 3.5, crystal_block: 3, mossy_cobble: 5,
};

const cache = new Map();

export function textureKeys() {
  return Object.keys(GEN);
}

export function makeTextureSet(key, anisotropy = 8) {
  if (cache.has(key)) return cache.get(key);
  const gen = GEN[key];
  const N = LOWRES.has(key) ? 128 : 256;
  const albedo = new Uint8Array(N * N * 4);
  const normal = new Uint8Array(N * N * 4);
  const rough = new Uint8Array(N * N * 4);
  const H = new Float32Array(N * N);
  const o = { r: 0, g: 0, b: 0, a: 1, h: 0, ro: 1 };
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      gen((x + 0.5) / N, (y + 0.5) / N, o);
      const i = y * N + x;
      H[i] = o.h;
      // escurece cavidades levemente (micro-oclusão)
      const cav = 0.82 + 0.18 * clamp(o.h);
      albedo[i * 4] = clamp(o.r * cav) * 255;
      albedo[i * 4 + 1] = clamp(o.g * cav) * 255;
      albedo[i * 4 + 2] = clamp(o.b * cav) * 255;
      albedo[i * 4 + 3] = clamp(o.a) * 255;
      rough[i * 4] = rough[i * 4 + 1] = rough[i * 4 + 2] = clamp(o.ro) * 255;
      rough[i * 4 + 3] = 255;
    }
  }
  const s = NORMAL_STRENGTH[key] ?? 2;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const xl = (x - 1 + N) % N, xr = (x + 1) % N;
      const yd = (y - 1 + N) % N, yu = (y + 1) % N;
      const dhdu = (H[y * N + xr] - H[y * N + xl]) * s;
      const dhdv = (H[yu * N + x] - H[yd * N + x]) * s;
      let nx = -dhdu, ny = -dhdv, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      const i = (y * N + x) * 4;
      normal[i] = (nx * 0.5 + 0.5) * 255;
      normal[i + 1] = (ny * 0.5 + 0.5) * 255;
      normal[i + 2] = (nz * 0.5 + 0.5) * 255;
      normal[i + 3] = 255;
    }
  }
  const mk = (data, srgb) => {
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = anisotropy;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const result = { map: mk(albedo, true), normalMap: mk(normal, false), roughnessMap: mk(rough, false) };
  cache.set(key, result);
  return result;
}
