// Fornalhas (assam com o tempo, mesmo com a janela fechada) e baús, guardados por posição do bloco.
import { B } from './blocks.js';
import { I, maxStack } from './items.js';
import { store } from './storage.js';

// o que a fornalha transforma
export const SMELT = [
  { in: I.MEAT, out: I.COOKED_MEAT },
  { in: B.SAND, out: B.GLASS },
  { in: B.COBBLE, out: B.STONE },
  { in: B.LOG, out: I.CHARCOAL },
  { in: B.IRON_ORE, out: I.IRON_INGOT },
  { in: B.SANDSTONE, out: B.SAND },
  { in: B.GOLD_ORE, out: I.GOLD_INGOT },
  { in: B.STONE, out: B.SMOOTH_STONE },
  { in: B.SNOW, out: B.ICE },
];
export const smeltOf = (id) => SMELT.find((r) => r.in === id) || null;
// combustível: segundos de queima
export const FUEL = {
  [I.COAL]: 80, [I.CHARCOAL]: 80, [B.LOG]: 15, [B.PLANKS]: 15, [I.STICK]: 5,
  [B.TABLE]: 15, [B.CHEST]: 15, [B.BOOKSHELF]: 15, [I.WOOD_PICKAXE]: 10, [I.WOOD_AXE]: 10,
  [I.WOOD_SHOVEL]: 10, [I.WOOD_SWORD]: 10, [B.LEAVES]: 2, [B.DEAD_BUSH]: 3,
  [B.SIGN]: 10, [B.BED]: 10, [I.WHEAT]: 4, [B.DARK_PLANKS]: 15, [B.LIGHT_PLANKS]: 15, [B.HAY]: 20, [B.NOTE]: 15,
  [B.STAIRS]: 10, [B.SLAB]: 7, [B.DOOR]: 10, [B.LADDER]: 8, [B.CHAIR]: 10, [B.DINING_TABLE]: 15, [B.WARDROBE]: 15, [B.FENCE]: 8, [B.FENCE + 1]: 8, [B.GATE]: 10,
};
export const COOK_TIME = 5;

const posKey = (x, y, z) => `${x},${y},${z}`;

export class Containers {
  // net: no multijogador o conteúdo fica no servidor; só o anfitrião (authority) faz as fornalhas
  // consumirem combustível e produzirem — os outros só avançam as barras para exibir.
  constructor(world, key, net = null) {
    this.world = world;
    this.key = key;
    this.net = net;
    this.authority = !net;
    this.furnaces = new Map(); // "x,y,z" -> { slots: [entrada, combustível, saída], burn, burnMax, cook }
    this.chests = new Map();   // "x,y,z" -> { slots: [27] }
    this.signs = new Map();    // "x,y,z" -> { text, rot }
    this.onSign = null;        // (k, data|null) => desenha/apaga a placa
    this.sent = new Map();     // "x,y,z" -> assinatura do último estado sincronizado
    this.syncT = 0;
    if (!net) this.load();
  }

  // estado vindo do servidor (d = null: removido). Altera no lugar para a janela aberta continuar valendo.
  applyRemote(k, d) {
    if (!d) {
      this.furnaces.delete(k); this.chests.delete(k); this.sent.delete(k);
      if (this.signs.delete(k) && this.onSign) this.onSign(k, null);
      return;
    }
    if (d.kind === 's') { this.signs.set(k, { text: String(d.text || ''), rot: +d.rot || 0 }); if (this.onSign) this.onSign(k, this.signs.get(k)); return; }
    const map = d.kind === 'f' ? this.furnaces : this.chests;
    const cur = map.get(k);
    const v = { slots: d.slots };
    if (d.kind === 'f') Object.assign(v, { burn: d.burn || 0, burnMax: d.burnMax || 0, cook: d.cook || 0 });
    if (cur) Object.assign(cur, v); else map.set(k, v);
    this.sent.set(k, this._sig(map.get(k)));
  }
  _sig(c) { return JSON.stringify(c.slots) + '|' + (c.burnMax || 0); }

  // envia ao servidor o que mudou aqui (pela janela ou pela fornalha do anfitrião)
  sync() {
    for (const [kind, map] of [['f', this.furnaces], ['c', this.chests]]) {
      for (const [k, c] of map) {
        const sig = this._sig(c);
        if (this.sent.get(k) === sig) continue;
        // baú vazio nunca aberto por ninguém: não precisa ir ao servidor
        if (!this.sent.has(k) && sig === this._sig({ slots: c.slots.map(() => null), burnMax: 0 })) { this.sent.set(k, sig); continue; }
        this.sent.set(k, sig);
        const d = { kind, slots: c.slots };
        if (kind === 'f') Object.assign(d, { burn: c.burn, burnMax: c.burnMax, cook: c.cook });
        this.net.send({ t: 'cont', k, d });
      }
    }
  }

  // placa: grava o texto (e manda para os outros na hora)
  setSign(x, y, z, text, rot) {
    const k = posKey(x, y, z);
    const d = { text: String(text).slice(0, 80), rot };
    this.signs.set(k, d);
    if (this.onSign) this.onSign(k, d);
    this.dirty = true;
    if (this.net) this.net.send({ t: 'cont', k, d: { kind: 's', ...d } });
  }

  furnace(x, y, z) {
    const k = posKey(x, y, z);
    if (!this.furnaces.has(k)) this.furnaces.set(k, { slots: [null, null, null], burn: 0, burnMax: 0, cook: 0 });
    return this.furnaces.get(k);
  }
  chest(x, y, z) {
    const k = posKey(x, y, z);
    if (!this.chests.has(k)) this.chests.set(k, { slots: new Array(27).fill(null) });
    return this.chests.get(k);
  }

  // bloco quebrado: devolve os itens que estavam dentro
  remove(x, y, z) {
    const k = posKey(x, y, z);
    const c = this.furnaces.get(k) || this.chests.get(k);
    this.furnaces.delete(k); this.chests.delete(k);
    if (this.signs.delete(k) && this.onSign) this.onSign(k, null);
    this.dirty = true;
    if (this.net) { this.sent.delete(k); this.net.send({ t: 'cont', k, d: null }); }
    return c ? c.slots.filter(Boolean) : [];
  }

  update(dt) {
    if (!this.authority) {
      // só exibição: as barras andam, mas os itens mudam pelo anfitrião
      for (const f of this.furnaces.values()) {
        if (f.burn > 0) { f.burn = Math.max(0, f.burn - dt); f.cook = Math.min(COOK_TIME * 0.98, f.cook + dt); }
      }
    } else this.tickFurnaces(dt);
    if (this.net) {
      this.syncT -= dt;
      if (this.syncT <= 0) { this.syncT = 0.2; this.sync(); }
      return;
    }
    this.saveT = (this.saveT || 0) + dt;
    if (this.dirty && this.saveT > 2) { this.saveT = 0; this.dirty = false; this.save(); }
  }

  tickFurnaces(dt) {
    for (const [k, f] of this.furnaces) {
      const [inp, fuel, out] = f.slots;
      const r = inp && smeltOf(inp.id);
      const canCook = !!r && (!out || (out.id === r.out && out.count < maxStack(r.out)));
      if (f.burn <= 0 && canCook && fuel && FUEL[fuel.id]) {
        f.burn = f.burnMax = FUEL[fuel.id];
        fuel.count--;
        if (fuel.count <= 0) f.slots[1] = null;
        this.dirty = true;
      }
      if (f.burn > 0) {
        f.burn = Math.max(0, f.burn - dt);
        if (canCook) {
          f.cook += dt;
          if (f.cook >= COOK_TIME) {
            f.cook = 0;
            if (out) out.count++; else f.slots[2] = { id: r.out, count: 1 };
            inp.count--;
            if (inp.count <= 0) f.slots[0] = null;
            this.dirty = true;
          }
        } else f.cook = 0;
      } else f.cook = Math.max(0, f.cook - dt * 2);
      // troca o bloco entre fornalha apagada e acesa
      const [x, y, z] = k.split(',').map(Number);
      const b = this.world.getBlock(x, y, z);
      const want = f.burn > 0 ? B.FURNACE_LIT : B.FURNACE;
      if ((b === B.FURNACE || b === B.FURNACE_LIT) && b !== want) this.world.setBlock(x, y, z, want);
    }
  }

  save() {
    store.set(this.key, JSON.stringify({ f: [...this.furnaces], c: [...this.chests], s: [...this.signs] }));
  }
  load() {
    try {
      const d = JSON.parse(store.get(this.key) || 'null');
      if (d) { this.furnaces = new Map(d.f); this.chests = new Map(d.c); this.signs = new Map(d.s || []); }
    } catch { /* */ }
  }
}
