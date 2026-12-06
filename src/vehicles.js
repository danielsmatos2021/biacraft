// Veículos: barco (anda na água para onde você olha) e carrinho (anda sozinho pelos trilhos).
// Quem dirige é o jogador montado (player.riding). Pular ou Shift: desce.
import * as THREE from 'three';
import { BLOCKS } from './blocks.js';
import { S } from './config.js';
import { railDirs, railMaskAt, RAIL_SIDES } from './shapes.js';

const isRail = (b) => BLOCKS[b]?.shape === 'rail';

function std(color, opts = {}) { return new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...opts }); }
function box(g, w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  g.add(m);
  return m;
}
// modelos: frente = +Z, fundo em y = 0
function boatMesh() {
  const g = new THREE.Group();
  const wood = std(0x9a6a3c), dark = std(0x5e3f24);
  box(g, 0.8, 0.06, 1.5, dark, 0, 0.03, 0);              // fundo
  box(g, 0.06, 0.32, 1.5, wood, 0.37, 0.19, 0);          // lados
  box(g, 0.06, 0.32, 1.5, wood, -0.37, 0.19, 0);
  box(g, 0.8, 0.32, 0.06, wood, 0, 0.19, -0.72);         // popa
  const bow = box(g, 0.56, 0.32, 0.06, wood, 0, 0.19, 0.78); bow.rotation.y = 0;
  box(g, 0.7, 0.05, 0.25, dark, 0, 0.2, -0.15);          // banco
  for (const s of [-1, 1]) { const o = box(g, 0.04, 0.04, 0.9, dark, s * 0.46, 0.28, -0.1); o.rotation.x = 0.25; } // remos
  return g;
}
function cartMesh() {
  const g = new THREE.Group();
  const iron = std(0x8d9399, { metalness: 0.6, roughness: 0.45 }), dark = std(0x3a3d40, { metalness: 0.5 });
  box(g, 0.66, 0.05, 0.86, dark, 0, 0.14, 0);
  box(g, 0.05, 0.36, 0.86, iron, 0.31, 0.34, 0); box(g, 0.05, 0.36, 0.86, iron, -0.31, 0.34, 0);
  box(g, 0.66, 0.36, 0.05, iron, 0, 0.34, 0.41); box(g, 0.66, 0.36, 0.05, iron, 0, 0.34, -0.41);
  for (const x of [-0.3, 0.3]) for (const z of [-0.28, 0.28]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 12), dark);
    w.rotation.z = Math.PI / 2; w.position.set(x, 0.09, z); g.add(w);
  }
  return g;
}

export class Vehicles {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    this.list = [];
    this.onChange = null; // para salvar
  }

  getB(x, y, z) { return this.world.getBlock(x, y, z); }
  solid(x, y, z) { return this.world.isSolid(x / S, y / S, z / S); }

  spawn(type, x, y, z, yaw = 0, extra = {}) {
    const v = { type, pos: new THREE.Vector3(x, y, z), yaw, speed: 0, vy: 0, rider: null, mesh: type === 'boat' ? boatMesh() : cartMesh(), ...extra };
    this.scene.add(v.mesh);
    this.list.push(v);
    this._place(v);
    if (this.onChange) this.onChange();
    return v;
  }
  // carrinho no trilho da célula (x, y, z), indo para o lado mais perto de "yaw"
  spawnCart(x, y, z, yaw) {
    const m = railMaskAt((a, b, c) => this.getB(a, b, c), x, y, z);
    const { exits } = railDirs(m);
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const best = exits.reduce((a, e) => (RAIL_SIDES[e][0] * fx + RAIL_SIDES[e][1] * fz > RAIL_SIDES[a][0] * fx + RAIL_SIDES[a][1] * fz ? e : a), exits[0]);
    const v = this.spawn('cart', (x + 0.5) * S, y * S, (z + 0.5) * S, 0, { cell: [x, y, z], exit: best, entry: best ^ 1, t: 0.5 });
    this._cartPos(v);
    return v;
  }
  remove(v) {
    const i = this.list.indexOf(v);
    if (i >= 0) this.list.splice(i, 1);
    this.scene.remove(v.mesh);
    if (this.onChange) this.onChange();
  }
  seat(v) { return new THREE.Vector3(v.pos.x, v.pos.y + (v.type === 'boat' ? 0.12 : 0.2), v.pos.z); }

  // raio (metros) contra a caixa de cada veículo
  raycast(o, d, maxDist) {
    let best = null;
    for (const v of this.list) {
      const r = v.type === 'boat' ? 0.75 : 0.5;
      const mn = [v.pos.x - r, v.pos.y, v.pos.z - r], mx = [v.pos.x + r, v.pos.y + 0.5, v.pos.z + r];
      let t0 = 0, t1 = maxDist, ok = true;
      const oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z];
      for (let k = 0; k < 3; k++) {
        if (Math.abs(dd[k]) < 1e-9) { if (oo[k] < mn[k] || oo[k] > mx[k]) { ok = false; break; } continue; }
        let a = (mn[k] - oo[k]) / dd[k], b = (mx[k] - oo[k]) / dd[k];
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b);
        if (t0 > t1) { ok = false; break; }
      }
      if (ok && (!best || t0 < best.dist)) best = { v, dist: t0 };
    }
    return best;
  }

  data() {
    const r = (x) => Math.round(x * 100) / 100;
    return this.list.map((v) => (v.type === 'cart' ? { type: 'cart', cell: v.cell, exit: v.exit, entry: v.entry, t: r(v.t) } : { type: 'boat', x: r(v.pos.x), y: r(v.pos.y), z: r(v.pos.z), yaw: r(v.yaw) }));
  }
  load(arr) {
    for (const d of arr || []) {
      if (d.type === 'boat') this.spawn('boat', d.x, d.y, d.z, d.yaw);
      else if (d.type === 'cart' && Array.isArray(d.cell)) { const v = this.spawn('cart', 0, 0, 0, 0, { cell: d.cell, exit: d.exit, entry: d.entry, t: d.t ?? 0.5 }); this._cartPos(v); }
    }
  }

  _place(v) {
    v.mesh.position.copy(v.pos);
    v.mesh.rotation.y = v.yaw;
  }

  // ---------- barco ----------
  // topo da água na coluna (metros) perto da altura y, ou null
  _water(x, y, z) {
    const bx = Math.floor(x / S), bz = Math.floor(z / S);
    for (let by = Math.floor(y / S) + 1; by >= Math.floor(y / S) - 3; by--) {
      const b = this.getB(bx, by, bz);
      if (BLOCKS[b]?.liquid) return (by + 1) * S;
      if (BLOCKS[b]?.solid) return null;
    }
    return null;
  }
  _boat(v, dt, input) {
    const surf = this._water(v.pos.x, v.pos.y, v.pos.z);
    const inWater = surf != null && surf > v.pos.y - 0.5;
    if (input) {
      // vira para onde o jogador olha; frente/trás pelo teclado ou joystick
      v.yaw += Math.atan2(Math.sin(input.yaw - v.yaw), Math.cos(input.yaw - v.yaw)) * Math.min(1, dt * 2.2);
      const max = inWater ? 7 : 1;
      v.speed += input.fwd * (inWater ? 5 : 2) * dt;
      v.speed = Math.max(-max * 0.4, Math.min(max, v.speed));
    }
    v.speed *= Math.pow(inWater ? 0.55 : 0.05, dt);
    // anda (frente = -Z girado por yaw, como a câmera)
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
    const nx = v.pos.x + fx * v.speed * dt, nz = v.pos.z + fz * v.speed * dt;
    const tip = Math.sign(v.speed || 1) * 0.75;
    if (this.solid(nx + fx * tip, v.pos.y + 0.15, nz + fz * tip) || this.solid(nx, v.pos.y + 0.15, nz)) v.speed = 0;
    else { v.pos.x = nx; v.pos.z = nz; }
    // boia (balança de leve) ou cai até o chão
    if (inWater) {
      const bob = Math.sin(performance.now() / 700 + v.pos.x) * 0.03;
      v.pos.y += (surf - 0.12 + bob - v.pos.y) * Math.min(1, dt * 4);
      v.vy = 0;
    } else {
      v.vy -= 18 * dt;
      let ny = v.pos.y + v.vy * dt;
      if (this.solid(v.pos.x, ny, v.pos.z)) { ny = (Math.floor(ny / S) + 1) * S; v.vy = 0; }
      v.pos.y = ny;
    }
    v.mesh.rotation.z = Math.sin(performance.now() / 900) * 0.03;
  }

  // ---------- carrinho ----------
  _railAt(x, y, z) { return isRail(this.getB(x, y, z)); }
  _dirs(c) { return railDirs(railMaskAt((a, b, d) => this.getB(a, b, d), c[0], c[1], c[2])); }
  // posição no trilho: entrada (borda) -> centro -> saída (borda); rampas sobem/descem
  _cartPos(v) {
    const [x, y, z] = v.cell;
    const { up } = this._dirs(v.cell);
    const edge = (i) => [0.5 + RAIL_SIDES[i][0] * 0.5, 0.5 + RAIL_SIDES[i][1] * 0.5];
    const h = (i) => (up < 0 ? 0 : i === up ? 1 : i === (up ^ 1) ? 0 : 0.5);
    const [ex, ez] = edge(v.entry), [ox, oz] = edge(v.exit);
    let px, pz, py, dir;
    if (v.t < 0.5) { const k = v.t / 0.5; px = ex + (0.5 - ex) * k; pz = ez + (0.5 - ez) * k; py = h(v.entry) + (0.5 * (up < 0 ? 0 : 1) - h(v.entry)) * k; dir = v.entry ^ 1; }
    else { const k = (v.t - 0.5) / 0.5; px = 0.5 + (ox - 0.5) * k; pz = 0.5 + (oz - 0.5) * k; py = (up < 0 ? 0 : 0.5) + (h(v.exit) - (up < 0 ? 0 : 0.5)) * k; dir = v.exit; }
    v.pos.set((x + px) * S, (y + py) * S + 0.02, (z + pz) * S);
    const [dx, dz] = RAIL_SIDES[dir];
    const yaw = Math.atan2(-dx, -dz);
    v.yaw += Math.atan2(Math.sin(yaw - v.yaw), Math.cos(yaw - v.yaw)) * 0.35;
    v.slope = up < 0 ? 0 : (dir === up ? 1 : -1);
  }
  _cart(v, dt, input) {
    if (!this._railAt(...v.cell)) { v.lost = true; return; } // tiraram o trilho
    if (input) {
      if (input.fwd > 0) v.speed = Math.min(9, v.speed + 5 * dt);
      else if (input.fwd < 0) {
        v.speed = Math.max(0, v.speed - 8 * dt);
        if (v.speed === 0) { const e = v.entry; v.entry = v.exit; v.exit = e; v.t = 1 - v.t; v.speed = 0.6; } // dá ré
      }
    }
    v.speed -= (0.25 + v.slope * 6) * dt;    // atrito e subida/descida
    if (v.speed < 0) { const e = v.entry; v.entry = v.exit; v.exit = e; v.t = 1 - v.t; v.speed = -v.speed; } // volta descendo
    v.speed = Math.min(12, v.speed);
    let adv = (v.speed * dt) / S;
    while (adv > 0) {
      const step = Math.min(adv, 1 - v.t);
      v.t += step; adv -= step;
      if (v.t < 1 - 1e-6) break;
      // chegou na borda: passa para o trilho vizinho (no mesmo nível, um acima na rampa ou um abaixo)
      const [x, y, z] = v.cell, [dx, dz] = RAIL_SIDES[v.exit];
      const { up } = this._dirs(v.cell);
      const tries = up === v.exit ? [1] : [0, -1];
      let next = null;
      for (const dy of tries) if (this._railAt(x + dx, y + dy, z + dz)) { next = [x + dx, y + dy, z + dz]; break; }
      if (!next) { v.t = 1; v.speed = 0; break; } // fim da linha
      const back = v.exit ^ 1;
      const { exits } = this._dirs(next);
      v.cell = next; v.entry = back;
      v.exit = exits.includes(back) ? exits.find((e) => e !== back) ?? (back ^ 1) : (exits.includes(back ^ 1) ? back ^ 1 : exits[0]);
      v.t = 0;
    }
    this._cartPos(v);
  }

  // input: { fwd: -1..1, yaw } do jogador montado neste veículo
  update(dt, ridden, input) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const v = this.list[i];
      const inp = v === ridden ? input : null;
      if (v.type === 'boat') this._boat(v, dt, inp); else this._cart(v, dt, inp);
      if (v.lost) continue;
      this._place(v);
    }
  }
}
