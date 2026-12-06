// Vida e fome (0..20, cada ícone vale 2). Gastar energia (andar, correr, pular, minerar) gera "cansaço";
// a cada 4 de cansaço perde-se 1 de fome. Fome alta regenera vida; fome zerada tira vida (até meio coração).
import { I } from './items.js';
import { store } from './storage.js';

export const MAX = 20;
export const FOOD = { [I.MEAT]: 4, [I.COOKED_MEAT]: 10, [I.BREAD]: 7, [I.APPLE]: 4, // quanto cada comida recupera
  [I.MELON_SLICE]: 3, [I.PUMPKIN_PIE]: 9, [I.MUSHROOM_STEW]: 8, [I.GOLDEN_APPLE]: 8 };

export class Stats {
  constructor(key) {
    this.key = key;
    this.health = MAX;
    this.hunger = MAX;
    this.exhaustion = 0;
    this.armor = 0;      // id da armadura vestida
    this.spawn = null;   // [x, y, z] em metros (cama)
    this.regenT = 0;
    this.starveT = 0;
    this.listeners = [];
    this.load();
  }

  onChange(fn) { this.listeners.push(fn); }
  changed() { for (const fn of this.listeners) fn(); this.save(); }

  exhaust(v) {
    this.exhaustion += v;
    while (this.exhaustion >= 4) {
      this.exhaustion -= 4;
      if (this.hunger > 0) { this.hunger--; this.changed(); }
    }
  }

  eat(id) {
    const v = FOOD[id];
    // maçã dourada: pode comer mesmo sem fome e cura toda a vida
    if (id === I.GOLDEN_APPLE && v) { this.health = MAX; this.hunger = Math.min(MAX, this.hunger + v); this.changed(); return true; }
    if (!v || this.hunger >= MAX) return false;
    this.hunger = Math.min(MAX, this.hunger + v);
    this.changed();
    return true;
  }

  // retorna 'hurt' quando perdeu vida neste quadro
  update(dt) {
    let ev = null;
    this.exhaust(dt * 0.012); // metabolismo em repouso
    if (this.hunger >= 16 && this.health < MAX) {
      this.regenT += dt;
      if (this.regenT >= 3) { this.regenT = 0; this.health++; this.exhaust(1.5); this.changed(); }
    } else this.regenT = 0;
    if (this.hunger <= 0 && this.health > 1) {
      this.starveT += dt;
      if (this.starveT >= 4) { this.starveT = 0; this.health--; this.changed(); ev = 'hurt'; }
    } else this.starveT = 0;
    return ev;
  }

  // sem chave (multijogador): quem guarda é o servidor
  save() {
    if (!this.key) return;
    store.set(this.key, JSON.stringify(this.data()));
  }
  data() { return { h: this.health, f: this.hunger, e: this.exhaustion, a: this.armor || 0, sp: this.spawn }; }
  setData(d) {
    if (!d || !Number.isFinite(d.h) || !Number.isFinite(d.f)) return;
    this.health = Math.max(1, Math.min(MAX, d.h)); this.hunger = Math.max(0, Math.min(MAX, d.f)); this.exhaustion = d.e || 0;
    this.armor = Number.isInteger(d.a) ? d.a : 0;
    this.spawn = Array.isArray(d.sp) && d.sp.length === 3 && d.sp.every(Number.isFinite) ? d.sp : null;
  }
  load() {
    if (!this.key) return;
    try { this.setData(JSON.parse(store.get(this.key) || 'null')); } catch { /* */ }
  }
}
