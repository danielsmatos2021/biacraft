// Inventário: 36 espaços (0–8 = barra rápida, 9–35 = mochila), pilhas de até 64.
import { B, BLOCKS, COLORS, GLASS_COLORS, SOFA_COLORS } from './blocks.js';
import { I, ITEMS, nameOf, maxStack } from './items.js';
import { blockIcon } from './icons.js';
import { SMELT, FUEL, smeltOf, COOK_TIME } from './containers.js';
import { store } from './storage.js';

export const STACK = 64;
export const SIZE = 36;
// blocos disponíveis no modo criativo
export const PALETTE = [B.GRASS, B.DIRT, B.STONE, B.COBBLE, B.GRAVEL, B.SAND, B.SNOW, B.LOG, B.PLANKS, B.LEAVES, B.BRICK, B.GLASS,
  B.WOOL, B.TALL_GRASS, B.FLOWER_RED, B.FLOWER_YELLOW, B.TABLE, B.FURNACE, B.CHEST, B.TORCH, B.STONE_BRICK, B.SANDSTONE, B.BOOKSHELF,
  B.COAL_ORE, B.IRON_ORE, B.IRON_BLOCK, B.CACTUS, B.DEAD_BUSH, I.STICK, I.COAL, I.CHARCOAL, I.IRON_INGOT, I.LEATHER, I.FEATHER, I.MEAT, I.COOKED_MEAT,
  B.BED, B.SIGN, B.FARMLAND, B.CRYSTAL_ORE, B.CRYSTAL_BLOCK, B.MOSSY_COBBLE, I.SEEDS, I.WHEAT, I.BREAD, I.APPLE, I.HOE, I.CRYSTAL,
  I.LEATHER_ARMOR, I.IRON_ARMOR, I.CRYSTAL_ARMOR, I.CRYSTAL_PICKAXE, I.CRYSTAL_AXE, I.CRYSTAL_SHOVEL, I.CRYSTAL_SWORD,
  I.BUCKET, I.WATER_BUCKET, B.WATER, I.WOOD_SWORD, I.STONE_SWORD, I.IRON_PICKAXE, I.IRON_AXE, I.IRON_SHOVEL, I.IRON_SWORD, I.WOOD_PICKAXE, I.WOOD_AXE, I.WOOD_SHOVEL, I.STONE_PICKAXE, I.STONE_AXE, I.STONE_SHOVEL,
  // objetos novos
  ...COLORS.map((_, i) => B.WOOL_C + i), ...Array.from({ length: 11 }, (_, i) => B.CONCRETE_C + i), ...GLASS_COLORS.map((_, i) => B.GLASS_C + i),
  B.DARK_PLANKS, B.LIGHT_PLANKS, B.MARBLE, B.ROOF, B.ROOF_SLOPE, B.SMOOTH_STONE, B.CHECKER, B.RAINBOW, B.ICE, B.LAMP, B.PUMPKIN, B.JACK_O_LANTERN,
  B.MELON, B.HAY, B.GOLD_ORE, B.GOLD_BLOCK, B.BOUNCE, B.NOTE, B.MUSHROOM_RED, B.MUSHROOM_BROWN, B.FLOWER_BLUE, B.FLOWER_PINK, B.FLOWER_WHITE,
  I.GOLD_INGOT, I.MELON_SLICE, I.PUMPKIN_PIE, I.MUSHROOM_STEW, I.GOLDEN_APPLE,
  // casa e móveis
  ...[0, 1, 2, 3].map((i) => B.STAIRS + i * 4), ...[0, 1, 2, 3].map((i) => B.SLAB + i), B.DOOR, B.LADDER,
  I.BOW, I.CROSSBOW, I.ARROW, I.SPEAR, I.BRUSH, I.TREASURE_MAP, I.BOAT, I.MINECART, B.RAIL, B.TARGET, B.SNOW_LAYER,
  B.FENCE, B.FENCE + 1, B.FENCE + 2, B.FENCE + 3, B.GATE, B.WINDOW, B.PANEL, B.PANEL + 2, B.PANEL + 4, B.PILLAR, B.PILLAR + 1, B.PILLAR + 2,
  B.CHAIR, B.DINING_TABLE, B.WARDROBE, ...SOFA_COLORS.map((_, i) => B.SOFA + i * 4), ...Array.from({ length: 11 }, (_, i) => B.CARPET + i)];

// "tintas" de cada cor (mesma ordem de COLORS em blocks.js)
const DYES = [
  [B.FLOWER_RED], [B.FLOWER_RED, B.FLOWER_YELLOW], [B.FLOWER_YELLOW], [B.TALL_GRASS], [B.CACTUS],
  [B.FLOWER_BLUE, B.FLOWER_WHITE], [B.FLOWER_BLUE], [B.FLOWER_BLUE, B.FLOWER_RED], [B.FLOWER_PINK], [I.COAL],
];

// Receitas. Com `shape` a posição importa (pode ser espelhada); com `in` só contam os ingredientes.
// Receitas maiores que 2x2 só funcionam na mesa de trabalho.
const tools = (m, pick, axe, shovel, sword) => [
  { shape: ['###', ' | ', ' | '], key: { '#': m, '|': I.STICK }, out: pick, n: 1 },
  { shape: ['##', '#|', ' |'], key: { '#': m, '|': I.STICK }, out: axe, n: 1 },
  { shape: ['#', '|', '|'], key: { '#': m, '|': I.STICK }, out: shovel, n: 1 },
  { shape: ['#', '#', '|'], key: { '#': m, '|': I.STICK }, out: sword, n: 1 },
];
export const RECIPES = [
  { in: [B.LOG], out: B.PLANKS, n: 4 },
  { shape: ['#', '#'], key: { '#': B.PLANKS }, out: I.STICK, n: 4 },
  { shape: ['##', '##'], key: { '#': B.PLANKS }, out: B.TABLE, n: 1 },
  { shape: ['c', '|'], key: { c: I.COAL, '|': I.STICK }, out: B.TORCH, n: 4 },
  { shape: ['c', '|'], key: { c: I.CHARCOAL, '|': I.STICK }, out: B.TORCH, n: 4 },
  { shape: ['###', '# #', '###'], key: { '#': B.COBBLE }, out: B.FURNACE, n: 1 },
  { shape: ['###', '# #', '###'], key: { '#': B.PLANKS }, out: B.CHEST, n: 1 },
  ...tools(B.PLANKS, I.WOOD_PICKAXE, I.WOOD_AXE, I.WOOD_SHOVEL, I.WOOD_SWORD),
  ...tools(B.COBBLE, I.STONE_PICKAXE, I.STONE_AXE, I.STONE_SHOVEL, I.STONE_SWORD),
  ...tools(I.IRON_INGOT, I.IRON_PICKAXE, I.IRON_AXE, I.IRON_SHOVEL, I.IRON_SWORD),
  { shape: ['##', '##'], key: { '#': B.STONE }, out: B.STONE_BRICK, n: 4 },
  { shape: ['##', '##'], key: { '#': B.SAND }, out: B.SANDSTONE, n: 1 },
  { shape: ['###', 'LLL', '###'], key: { '#': B.PLANKS, L: I.LEATHER }, out: B.BOOKSHELF, n: 1 },
  { shape: ['###', '###', '###'], key: { '#': I.IRON_INGOT }, out: B.IRON_BLOCK, n: 1 },
  { in: [B.IRON_BLOCK], out: I.IRON_INGOT, n: 9 },
  { shape: ['# #', ' # '], key: { '#': I.IRON_INGOT }, out: I.BUCKET, n: 1 },
  { in: [B.DIRT, B.DIRT, B.SAND, B.SAND], out: B.BRICK, n: 2 },
  { in: [B.GRAVEL, B.GRAVEL, B.SAND, B.SAND], out: B.COBBLE, n: 2 },
  { in: [B.DIRT, B.LEAVES], out: B.GRASS, n: 1 },
  // cama, placa, fazenda e cristal
  { shape: ['WWW', '###'], key: { W: B.WOOL, '#': B.PLANKS }, out: B.BED, n: 1 },
  { shape: ['###', '###', ' | '], key: { '#': B.PLANKS, '|': I.STICK }, out: B.SIGN, n: 3 },
  { shape: ['##', ' |', ' |'], key: { '#': B.PLANKS, '|': I.STICK }, out: I.HOE, n: 1 },
  { shape: ['##', ' |', ' |'], key: { '#': B.COBBLE, '|': I.STICK }, out: I.HOE, n: 1 },
  { shape: ['WWW'], key: { W: I.WHEAT }, out: I.BREAD, n: 1 },
  { in: [I.WHEAT], out: I.SEEDS, n: 2 },
  ...tools(I.CRYSTAL, I.CRYSTAL_PICKAXE, I.CRYSTAL_AXE, I.CRYSTAL_SHOVEL, I.CRYSTAL_SWORD),
  { shape: ['###', '###', '###'], key: { '#': I.CRYSTAL }, out: B.CRYSTAL_BLOCK, n: 1 },
  { in: [B.CRYSTAL_BLOCK], out: I.CRYSTAL, n: 9 },
  { in: [B.COBBLE, B.LEAVES], out: B.MOSSY_COBBLE, n: 1 },
  // armaduras
  { shape: ['# #', '###', '###'], key: { '#': I.LEATHER }, out: I.LEATHER_ARMOR, n: 1 },
  { shape: ['# #', '###', '###'], key: { '#': I.IRON_INGOT }, out: I.IRON_ARMOR, n: 1 },
  { shape: ['# #', '###', '###'], key: { '#': I.CRYSTAL }, out: I.CRYSTAL_ARMOR, n: 1 },
  // ---------- objetos novos ----------
  // cores: lã + tinta (flores, cacto, carvão…); concreto = areia + cascalho + tinta; vidro + tinta
  ...COLORS.flatMap((_, i) => [
    { in: [B.WOOL, ...DYES[i]], out: B.WOOL_C + i, n: 1 },
    { in: [B.SAND, B.GRAVEL, ...DYES[i]], out: B.CONCRETE_C + 1 + i, n: 2 },
  ]),
  { in: [B.SAND, B.GRAVEL, B.FLOWER_WHITE], out: B.CONCRETE_C, n: 2 },
  ...GLASS_COLORS.map((c, i) => ({ in: [B.GLASS, ...DYES[c]], out: B.GLASS_C + i, n: 1 })),
  { in: [B.WOOL, B.FLOWER_WHITE], out: B.WOOL, n: 1 },
  { in: [B.PLANKS, I.COAL], out: B.DARK_PLANKS, n: 2 },
  { in: [B.PLANKS, I.CHARCOAL], out: B.DARK_PLANKS, n: 2 },
  { in: [B.PLANKS, B.FLOWER_WHITE], out: B.LIGHT_PLANKS, n: 2 },
  { in: [B.STONE, B.STONE, B.SAND, B.SAND], out: B.MARBLE, n: 2 },
  { shape: ['###'], key: { '#': B.BRICK }, out: B.ROOF, n: 4 },
  { shape: ['#  ', '## ', '###'], key: { '#': B.ROOF }, out: B.ROOF_SLOPE, n: 8 },
  { shape: ['GGG', 'GTG', 'GGG'], key: { G: B.GLASS, T: B.TORCH }, out: B.LAMP, n: 2 },
  { in: [B.PUMPKIN, B.TORCH], out: B.JACK_O_LANTERN, n: 1 },
  { shape: ['WWW', 'WWW', 'WWW'], key: { W: I.WHEAT }, out: B.HAY, n: 1 },
  { in: [B.HAY], out: I.WHEAT, n: 9 },
  { shape: ['###', '###', '###'], key: { '#': I.GOLD_INGOT }, out: B.GOLD_BLOCK, n: 1 },
  { in: [B.GOLD_BLOCK], out: I.GOLD_INGOT, n: 9 },
  { shape: ['##', '##'], key: { '#': B.SNOW }, out: B.ICE, n: 1 },
  { in: [I.FEATHER, B.WOOL, B.CACTUS], out: B.BOUNCE, n: 2 },
  { shape: ['###', '#i#', '###'], key: { '#': B.PLANKS, i: I.IRON_INGOT }, out: B.NOTE, n: 1 },
  { shape: ['WC', 'CW'], key: { W: B.WOOL, C: I.COAL }, out: B.CHECKER, n: 4 },
  { in: [B.FLOWER_RED, B.FLOWER_YELLOW, B.FLOWER_BLUE, B.WOOL], out: B.RAINBOW, n: 4 },
  { shape: ['MMM', 'MMM', 'MMM'], key: { M: I.MELON_SLICE }, out: B.MELON, n: 1 },
  // ---------- casa e móveis ----------
  ...[B.PLANKS, B.COBBLE, B.BRICK, B.STONE_BRICK].map((m, i) => ({ shape: ['#  ', '## ', '###'], key: { '#': m }, out: B.STAIRS + i * 4, n: 4 })),
  ...[B.PLANKS, B.COBBLE, B.STONE_BRICK, B.SMOOTH_STONE].map((m, i) => ({ shape: ['###'], key: { '#': m }, out: B.SLAB + i, n: 6 })),
  { shape: ['##', '##', '##'], key: { '#': B.PLANKS }, out: B.DOOR, n: 1 },
  { shape: ['| |', '|||', '| |'], key: { '|': I.STICK }, out: B.LADDER, n: 1 },
  { shape: ['#  ', '###', '| |'], key: { '#': B.PLANKS, '|': I.STICK }, out: B.CHAIR, n: 2 },
  { shape: ['###', '| |', '| |'], key: { '#': B.PLANKS, '|': I.STICK }, out: B.DINING_TABLE, n: 1 },
  { shape: ['##', '##', '##'], key: { '#': B.DARK_PLANKS }, out: B.WARDROBE, n: 1 },
  ...SOFA_COLORS.map((c, i) => ({ shape: ['W  ', 'WWW', '###'], key: { W: B.WOOL_C + c, '#': B.PLANKS }, out: B.SOFA + i * 4, n: 1 })),
  { shape: ['WW'], key: { W: B.WOOL }, out: B.CARPET, n: 3 },
  { shape: ['#|#', '#|#'], key: { '#': B.PLANKS, '|': I.STICK }, out: B.FENCE, n: 3 },
  { shape: ['#|#', '#|#'], key: { '#': B.DARK_PLANKS, '|': I.STICK }, out: B.FENCE + 1, n: 3 },
  { shape: ['###', '###'], key: { '#': B.COBBLE }, out: B.FENCE + 2, n: 6 },
  { shape: ['###', '###'], key: { '#': B.BRICK }, out: B.FENCE + 3, n: 6 },
  { shape: ['|#|', '|#|'], key: { '#': B.PLANKS, '|': I.STICK }, out: B.GATE, n: 1 },
  { shape: ['|G|'], key: { G: B.GLASS, '|': I.STICK }, out: B.WINDOW, n: 2 },
  ...[B.PLANKS, B.MARBLE, I.IRON_INGOT].map((m, i) => ({ shape: ['#', '#', '#'], key: { '#': m }, out: B.PANEL + i * 2, n: 6 })),
  ...[B.SMOOTH_STONE, B.MARBLE, B.LOG].map((m, i) => ({ shape: [' # ', '###', ' # '], key: { '#': m }, out: B.PILLAR + i, n: 4 })),
  { shape: ['W', '|', '|'], key: { W: B.WOOL, '|': I.STICK }, out: I.BRUSH, n: 1 },
  // aventura
  { shape: ['FW'], key: { F: I.FEATHER, W: B.WOOL }, out: I.TREASURE_MAP, n: 1 },
  { shape: ['# #', '###'], key: { '#': B.PLANKS }, out: I.BOAT, n: 1 },
  { shape: ['i i', 'iii'], key: { i: I.IRON_INGOT }, out: I.MINECART, n: 1 },
  { shape: ['i i', 'i|i', 'i i'], key: { i: I.IRON_INGOT, '|': I.STICK }, out: B.RAIL, n: 16 },
  { shape: [' R ', 'RHR', ' R '], key: { R: B.WOOL_C, H: B.HAY }, out: B.TARGET, n: 1 },
  { shape: ['SSS'], key: { S: B.SNOW }, out: B.SNOW_LAYER, n: 6 },
  // armas
  { shape: [' |', '|W', ' |'], key: { '|': I.STICK, W: B.WOOL }, out: I.BOW, n: 1 },
  { shape: ['C', '|', 'F'], key: { C: B.COBBLE, '|': I.STICK, F: I.FEATHER }, out: I.ARROW, n: 4 },
  { shape: ['|i|', ' W ', ' | '], key: { '|': I.STICK, i: I.IRON_INGOT, W: B.WOOL }, out: I.CROSSBOW, n: 1 },
  { shape: ['  i', ' | ', '|  '], key: { '|': I.STICK, i: I.IRON_INGOT }, out: I.SPEAR, n: 1 },
  ...COLORS.map((_, i) => ({ shape: ['WW'], key: { W: B.WOOL_C + i }, out: B.CARPET + 1 + i, n: 3 })),
  // comidas
  { in: [B.PUMPKIN, I.WHEAT], out: I.PUMPKIN_PIE, n: 2 },
  { in: [B.MUSHROOM_RED, B.MUSHROOM_BROWN], out: I.MUSHROOM_STEW, n: 1 },
  { shape: ['GGG', 'GAG', 'GGG'], key: { G: I.GOLD_INGOT, A: I.APPLE }, out: I.GOLDEN_APPLE, n: 1 },
];
const sig = (ids) => ids.slice().sort((a, b) => a - b).join(',');
for (const r of RECIPES) {
  if (r.shape) {
    r.h = r.shape.length; r.w = Math.max(...r.shape.map((l) => l.length));
    r.cells = r.shape.flatMap((l) => [...l.padEnd(r.w)].map((ch) => r.key[ch] || 0));
    r.in = r.cells.filter(Boolean);
    r.table = r.w > 2 || r.h > 2;
  } else {
    r.sig = sig(r.in);
    r.table = r.in.length > 4;
  }
  r.need = {};
  for (const id of r.in) r.need[id] = (r.need[id] || 0) + 1;
}

// grid: espaços da grade (w x w, por linhas)
export function matchRecipe(grid, w = 2) {
  const ids = grid.slice(0, w * w).map((s) => (s ? s.id : 0));
  const used = ids.filter(Boolean);
  if (!used.length) return null;
  let x0 = w, x1 = -1, y0 = w, y1 = -1;
  ids.forEach((id, i) => {
    if (!id) return;
    const x = i % w, y = (i / w) | 0;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  });
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const at = (x, y) => ids[(y0 + y) * w + x0 + x];
  const k = sig(used);
  for (const r of RECIPES) {
    if (!r.shape) { if (r.sig === k) return r; continue; }
    if (r.w !== bw || r.h !== bh) continue;
    let same = true, mirror = true;
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const c = at(x, y);
      if (r.cells[y * bw + x] !== c) same = false;
      if (r.cells[y * bw + (bw - 1 - x)] !== c) mirror = false;
    }
    if (same || mirror) return r;
  }
  return null;
}

// o que cada bloco deixa cair ao ser quebrado
export function dropOf(block) {
  if (block === B.GRASS) return B.DIRT;
  if (block === B.STONE) return B.COBBLE;
  if (block === B.LEAVES) { const r = Math.random(); return r < 0.05 ? I.APPLE : r < 0.17 ? I.STICK : null; }
  if (block === B.TALL_GRASS) return Math.random() < 0.18 ? I.SEEDS : null;
  if (block === B.FARMLAND) return B.DIRT;
  if (block === B.CRYSTAL_ORE) return I.CRYSTAL;
  if (block === B.WHEAT3) return I.WHEAT;
  if (block >= B.WHEAT0 && block <= B.WHEAT2) return I.SEEDS;
  if (block === B.FURNACE_LIT) return B.FURNACE;
  if (block === B.COAL_ORE) return I.COAL;
  if (block === B.DEAD_BUSH) return Math.random() < 0.5 ? I.STICK : null;
  if (block === B.MELON) return I.MELON_SLICE;
  if (block === B.ICE) return null; // gelo quebra e some
  if (block === B.PART) return null;
  if (BLOCKS[block]?.base !== undefined) return BLOCKS[block].base; // peça virada: volta a ser a peça do inventário
  if (BLOCKS[block]?.liquid || block === B.AIR || block === B.TALL_GRASS) return null;
  return block;
}
// itens a mais (trigo maduro dá sementes também)
export function extraDrops(block) {
  if (block === B.WHEAT3) return [[I.SEEDS, 1 + Math.floor(Math.random() * 2)]];
  if (block === B.MELON) return [[I.MELON_SLICE, 2 + Math.floor(Math.random() * 3)]];
  return [];
}

export class Inventory {
  constructor(storageKey) {
    this.key = storageKey;
    this.slots = new Array(SIZE).fill(null);
    this.creative = false;
    this.listeners = [];
    this.load();
  }

  onChange(fn) { this.listeners.push(fn); }
  changed() { this.save(); for (const fn of this.listeners) fn(); }

  // adiciona itens; retorna quantos não couberam
  add(id, n = 1) {
    const max = maxStack(id);
    for (let i = 0; i < SIZE && n > 0; i++) {
      const s = this.slots[i];
      if (s && s.id === id && s.count < max) {
        const k = Math.min(n, max - s.count);
        s.count += k; n -= k;
      }
    }
    for (let i = 0; i < SIZE && n > 0; i++) {
      if (!this.slots[i]) {
        const k = Math.min(n, max);
        this.slots[i] = { id, count: k }; n -= k;
      }
    }
    this.changed();
    return n;
  }

  // gasta 1 item do espaço; retorna true se tinha
  consume(i) {
    const s = this.slots[i];
    if (!s) return false;
    if (this.creative) return true;
    s.count--;
    if (s.count <= 0) this.slots[i] = null;
    this.changed();
    return true;
  }

  // desgasta a ferramenta do espaço; retorna true se ela quebrou
  damage(i) {
    const s = this.slots[i];
    const it = s && ITEMS[s.id];
    if (!it || !it.durability || this.creative) return false;
    s.dmg = (s.dmg || 0) + 1;
    const broke = s.dmg >= it.durability;
    if (broke) this.slots[i] = null;
    this.changed();
    return broke;
  }

  find(id) { return this.slots.findIndex((s) => s && s.id === id); }

  total(id) { return this.slots.reduce((a, s) => a + (s && s.id === id ? s.count : 0), 0); }

  // remove n itens de um tipo (de qualquer espaço)
  take(id, n) {
    for (let i = SIZE - 1; i >= 0 && n > 0; i--) {
      const s = this.slots[i];
      if (s && s.id === id) {
        const k = Math.min(n, s.count);
        s.count -= k; n -= k;
        if (s.count <= 0) this.slots[i] = null;
      }
    }
  }

  // receita fabricável a partir do inventário? (criativo: sempre)
  canCraft(r, table = false) {
    if (r.table && !table) return false;
    if (this.creative) return true;
    return Object.entries(r.need).every(([id, n]) => this.total(+id) >= n);
  }

  craftFromInventory(r, table = false) {
    if (!this.canCraft(r, table)) return false;
    if (!this.creative) for (const id of r.in) this.take(id, 1);
    this.add(r.out, r.n);
    return true;
  }

  // sem chave (multijogador): quem guarda é o servidor
  save() {
    if (!this.key) return;
    store.set(this.key, JSON.stringify(this.data()));
  }
  data() { return { slots: this.slots, creative: this.creative }; }
  setData(d) {
    if (!d || !Array.isArray(d.slots)) return false;
    this.slots = d.slots.slice(0, SIZE).concat(new Array(Math.max(0, SIZE - d.slots.length)).fill(null));
    this.creative = !!d.creative;
    return true;
  }
  load() {
    try {
      if (this.key && this.setData(JSON.parse(store.get(this.key) || 'null'))) return;
    } catch { /* */ }
    // kit inicial
    this.slots[0] = { id: B.PLANKS, count: 32 };
    this.slots[1] = { id: B.COBBLE, count: 32 };
    this.slots[2] = { id: B.GLASS, count: 16 };
  }
}

// ---------- Interface ----------
// barra de durabilidade num espaço (inventário e hotbar)
export function fillDurability(el, s) {
  const it = s && ITEMS[s.id];
  const show = !!(it && it.durability && s.dmg > 0);
  el.classList.toggle('dur', show);
  if (show) el.style.setProperty('--dur', (1 - s.dmg / it.durability).toFixed(3));
}

// texto sem acentos e minúsculo, para a pesquisa
const norm = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export class InventoryUI {
  constructor(inv, audio) {
    this.inv = inv;
    this.audio = audio;
    this.open = false;
    this.mode = 'craft'; // 'craft' (2x2), 'table' (3x3), 'furnace', 'chest'
    this.container = null; // fornalha ou baú aberto
    this.cursor = null; // item "na mão do mouse"
    const $ = (id) => document.getElementById(id);
    this.root = $('inventory');
    this.mainGrid = $('inv-main');
    this.barGrid = $('inv-bar');
    this.palette = $('inv-palette');
    this.cursorEl = $('inv-cursor');
    this.tooltip = $('inv-tip');
    this.craftTitle = $('craft-title');
    this.cells = [];
    this.craft = new Array(9).fill(null);
    this.craftCells = [];
    this.craftGrid = $('craft-grid');
    const hover = (el, get) => {
      el.addEventListener('mouseenter', () => this._tip(get()));
      el.addEventListener('mouseleave', () => this._tip(null));
    };
    for (let i = 0; i < 9; i++) {
      const el = this._cell();
      el.addEventListener('mousedown', (e) => {
        e.preventDefault();
        if (e.shiftKey && this.craft[i]) { this.inv.add(this.craft[i].id, this.craft[i].count); this.craft[i] = null; this.audio.click(); this._render(); return; }
        this._clickArr(this.craft, i, e);
      });
      hover(el, () => this.craft[i]);
      this.craftGrid.appendChild(el);
      this.craftCells.push(el);
    }
    this.outCell = this._cell();
    this.outCell.classList.add('out');
    $('craft-out').appendChild(this.outCell);
    this.outCell.addEventListener('mousedown', (e) => { e.preventDefault(); this._takeOutput(e.shiftKey); });
    hover(this.outCell, () => this._match()?.out);

    // ---- fornalha: entrada, combustível, saída ----
    this.furnaceCells = ['f-in', 'f-fuel', 'f-out'].map((id, k) => {
      const el = this._cell();
      $(id).appendChild(el);
      el.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const f = this.container; if (!f) return;
        if (k === 2) this._takeFurnaceOut(e.shiftKey);
        else this._clickArr(f.slots, k, e);
      });
      hover(el, () => this.container?.slots[k]);
      return el;
    });
    this.flameEl = $('f-flame'); this.progEl = $('f-prog');

    // ---- baú: 27 espaços ----
    this.chestCells = [];
    for (let i = 0; i < 27; i++) {
      const el = this._cell();
      el.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const c = this.container; if (!c) return;
        if (e.shiftKey && c.slots[i] && !this.cursor) {
          const s = c.slots[i]; c.slots[i] = null;
          const left = this.inv.add(s.id, s.count);
          if (left > 0) c.slots[i] = { ...s, count: left };
          this.audio.click(); this.inv.changed(); return;
        }
        this._clickArr(c.slots, i, e);
      });
      hover(el, () => this.container?.slots[i]);
      $('chest-grid').appendChild(el);
      this.chestCells.push(el);
    }

    // ---- lista de receitas (clique = fabrica 1x, Shift = o máximo) + o que a fornalha faz ----
    this.recipeEls = [];
    const list = $('recipes');
    const ing = (id, n) => `<span class="ing" title="${nameOf(+id)}"><img src="${blockIcon(+id)}">${n > 1 ? '×' + n : ''}</span>`;
    // nomes dos materiais, ex.: "3× Tábua + 2× Graveto"
    const matNames = (need) => Object.entries(need).map(([id, n]) => `${n}× ${nameOf(+id)}`).join(' + ');
    for (const r of RECIPES) {
      const el = document.createElement('div');
      el.className = 'recipe';
      const ins = Object.entries(r.need).map(([id, n]) => ing(id, n)).join('<i>+</i>');
      el.innerHTML = `${ins}<i>→</i>${ing(r.out, r.n)}<em><b>${nameOf(r.out)}</b><small>${matNames(r.need)}</small></em>${r.table ? '<u title="Precisa da mesa de trabalho">mesa</u>' : ''}`;
      el.addEventListener('mousedown', (e) => {
        e.preventDefault();
        let made = 0;
        do { if (!this.inv.craftFromInventory(r, this.mode === 'table')) break; made++; } while (e.shiftKey && made < 64 && !this.inv.creative);
        if (made) this.audio.craft(); else this.audio.click();
      });
      el.addEventListener('mouseenter', () => this._showPattern(r));
      el.addEventListener('mouseleave', () => this._showPattern(null));
      list.appendChild(el);
      this.recipeEls.push({ el, r, text: norm(nameOf(r.out) + ' ' + Object.keys(r.need).map((id) => nameOf(+id)).join(' ')) });
    }
    for (const r of SMELT) {
      const el = document.createElement('div');
      el.className = 'recipe smelt';
      el.innerHTML = `${ing(r.in, 1)}<i>🔥→</i>${ing(r.out, 1)}<em><b>${nameOf(r.out)}</b><small>1× ${nameOf(r.in)} + combustível</small></em><u class="furn" title="Feito na fornalha">fornalha</u>`;
      el.addEventListener('mousedown', (e) => {
        e.preventDefault();
        // com uma fornalha aberta, clicar coloca o ingrediente nela
        const f = this.mode === 'furnace' && this.container;
        const i = this.inv.find(r.in);
        if (f && i >= 0 && (!f.slots[0] || f.slots[0].id === r.in)) {
          const s = this.inv.slots[i];
          const k = Math.min(s.count, STACK - (f.slots[0]?.count || 0));
          if (f.slots[0]) f.slots[0].count += k; else f.slots[0] = { id: r.in, count: k };
          s.count -= k; if (s.count <= 0) this.inv.slots[i] = null;
          this.inv.changed();
        }
        this.audio.click();
      });
      list.appendChild(el);
      this.recipeEls.push({ el, r, smelt: true, text: norm(nameOf(r.out) + ' ' + nameOf(r.in) + ' fornalha assar') });
    }
    // pesquisa
    this.search = $('recipe-search');
    this.search.addEventListener('input', () => this._filter());
    this.search.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { this.search.value = ''; this._filter(); this.search.blur(); } });
    this.noResults = $('recipes-empty');

    for (let i = 0; i < SIZE; i++) {
      const el = this._cell();
      el.dataset.i = i;
      el.addEventListener('mousedown', (e) => { e.preventDefault(); this._clickSlot(i, e); });
      hover(el, () => this.inv.slots[i]);
      (i < 9 ? this.barGrid : this.mainGrid).appendChild(el);
      this.cells[i] = el;
    }
    for (const id of PALETTE) {
      const el = this._cell();
      this._fill(el, { id, count: 1 }, true);
      el.addEventListener('mousedown', (e) => {
        e.preventDefault();
        if (this.cursor && this.cursor.id !== id) { this.cursor = null; } else {
          this.cursor = { id, count: e.button === 2 ? 1 : maxStack(id) };
        }
        this.audio.click();
        this._render();
      });
      hover(el, () => id);
      this.palette.appendChild(el);
    }
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousemove', (e) => {
      this.cursorEl.style.transform = `translate(${e.clientX - 26}px, ${e.clientY - 26}px)`;
      this.tooltip.style.transform = `translate(${e.clientX + 16}px, ${e.clientY - 30}px)`;
    });
    // clique fora da janela devolve o item do cursor ao inventário
    this.root.addEventListener('mousedown', (e) => {
      if (e.target === this.root && this.cursor) { this._returnCursor(); this._render(); }
    });
    $('inv-creative').addEventListener('change', (e) => {
      this.inv.creative = e.target.checked;
      this.inv.changed();
      this._render();
    });
    inv.onChange(() => this._render());
  }

  get w() { return this.mode === 'table' ? 3 : 2; }
  _match() { return matchRecipe(this.craft, this.w); }

  _filter() {
    const q = norm(this.search.value.trim());
    let shown = 0;
    for (const it of this.recipeEls) {
      const ok = !q || q.split(/\s+/).every((w) => it.text.includes(w));
      it.el.style.display = ok ? '' : 'none';
      if (ok) shown++;
    }
    this.noResults.style.display = shown ? 'none' : 'block';
  }

  _cell() {
    const el = document.createElement('div');
    el.className = 'islot';
    el.innerHTML = '<img draggable="false" alt=""><b></b>';
    return el;
  }

  _fill(el, s, noCount = false, alwaysCount = false) {
    const img = el.firstChild, cnt = el.lastChild;
    if (s) {
      img.src = blockIcon(s.id); img.style.visibility = 'visible';
      cnt.textContent = !noCount && s.count > 1 && (alwaysCount || !this.inv.creative) ? s.count : '';
    } else {
      img.removeAttribute('src'); img.style.visibility = 'hidden'; cnt.textContent = '';
    }
    fillDurability(el, s);
  }

  // aceita um id ou um espaço {id, count, dmg}
  _tip(x) {
    const id = x && typeof x === 'object' ? x.id : x;
    const name = id ? nameOf(id) : '';
    if (name) {
      const it = ITEMS[id];
      const dur = it && it.durability ? ` · ${it.durability - (x.dmg || 0)}/${it.durability}` : '';
      const fuel = FUEL[id] ? ' · combustível' : '';
      this.tooltip.textContent = name + dur + fuel;
      this.tooltip.style.display = 'block';
    } else this.tooltip.style.display = 'none';
  }

  // ao passar o mouse numa receita, mostra o formato na grade vazia
  _showPattern(r) {
    if (this.mode !== 'craft' && this.mode !== 'table') return;
    // legenda com o nome de cada material da receita
    const legend = document.getElementById('craft-legend');
    if (legend) {
      legend.innerHTML = r ? `<b>${nameOf(r.out)}</b>` + Object.entries(r.need).map(([id, n]) => `<span><img src="${blockIcon(+id)}">${n}× ${nameOf(+id)}</span>`).join('')
        + (r.table && this.mode !== 'table' ? '<i>precisa da mesa de trabalho</i>' : '') : '';
      legend.style.display = r ? 'flex' : 'none';
    }
    const w = this.w;
    const empty = this.craft.slice(0, w * w).every((c) => !c);
    if (!r || !empty || (r.table && this.mode !== 'table')) { this._render(); return; }
    const cells = r.shape ? r.cells : r.in;
    const rw = r.shape ? r.w : w;
    cells.forEach((id, j) => {
      if (!id) return;
      const x = j % rw, y = (j / rw) | 0;
      const el = this.craftCells[y * w + x];
      if (!el) return;
      this._fill(el, { id, count: 1 }, true);
      el.classList.add('ghost');
    });
  }

  _clickSlot(i, e) {
    const s = this.inv.slots[i];
    // Shift com fornalha/baú aberto: manda o item para lá
    if (e.shiftKey && s && !this.cursor && this.container) {
      let k = -1;
      if (this.mode === 'furnace') k = smeltOf(s.id) ? 0 : FUEL[s.id] ? 1 : -1;
      if (this.mode === 'chest' || k >= 0) {
        const dst = this.container.slots;
        let n = s.count;
        const range = this.mode === 'chest' ? [...dst.keys()] : [k];
        for (const j of range) { const t = dst[j]; if (t && t.id === s.id && t.count < maxStack(s.id)) { const m = Math.min(n, maxStack(s.id) - t.count); t.count += m; n -= m; } }
        for (const j of range) if (n > 0 && !dst[j]) { dst[j] = { ...s, count: n }; n = 0; }
        if (n > 0) s.count = n; else this.inv.slots[i] = null;
        this.audio.click(); this.inv.changed(); return;
      }
    }
    this._clickArr(this.inv.slots, i, e);
  }

  _clickArr(slots, i, e) {
    const inv = this.inv;
    const s = slots[i];
    if (e.shiftKey && s && !this.cursor && slots === inv.slots) {
      // move rápido entre barra e mochila
      const range = i < 9 ? [9, SIZE] : [0, 9];
      const max = maxStack(s.id);
      slots[i] = null;
      let n = s.count;
      for (let j = range[0]; j < range[1] && n > 0; j++) {
        const t = slots[j];
        if (t && t.id === s.id && t.count < max) { const k = Math.min(n, max - t.count); t.count += k; n -= k; }
      }
      for (let j = range[0]; j < range[1] && n > 0; j++) if (!slots[j]) { slots[j] = { ...s, count: n }; n = 0; }
      if (n > 0) slots[i] = { ...s, count: n };
    } else if (e.button === 2) {
      // direito: pega metade / coloca um
      if (!this.cursor && s) {
        const half = Math.ceil(s.count / 2);
        this.cursor = { ...s, count: half };
        s.count -= half;
        if (s.count <= 0) slots[i] = null;
      } else if (this.cursor) {
        if (!s) { slots[i] = { ...this.cursor, count: 1 }; this.cursor.count--; }
        else if (s.id === this.cursor.id && s.count < maxStack(s.id)) { s.count++; this.cursor.count--; }
        if (this.cursor.count <= 0) this.cursor = null;
      }
    } else {
      // esquerdo: pega / coloca / junta / troca
      if (!this.cursor) { this.cursor = s; slots[i] = null; }
      else if (!s) { slots[i] = this.cursor; this.cursor = null; }
      else if (s.id === this.cursor.id && maxStack(s.id) > 1) {
        const k = Math.min(this.cursor.count, maxStack(s.id) - s.count);
        s.count += k; this.cursor.count -= k;
        if (this.cursor.count <= 0) this.cursor = null;
      } else { slots[i] = this.cursor; this.cursor = s; }
    }
    this.audio.click();
    inv.changed();
  }

  _takeFurnaceOut(all) {
    const f = this.container, s = f.slots[2];
    if (!s) return;
    if (all) { const left = this.inv.add(s.id, s.count); f.slots[2] = left > 0 ? { ...s, count: left } : null; }
    else if (!this.cursor) { this.cursor = s; f.slots[2] = null; }
    else if (this.cursor.id === s.id) {
      const k = Math.min(s.count, maxStack(s.id) - this.cursor.count);
      this.cursor.count += k; s.count -= k; if (s.count <= 0) f.slots[2] = null;
    }
    this.audio.pickup();
    this.inv.changed();
  }

  _takeOutput(all) {
    let made = 0;
    const n2 = this.w * this.w;
    while (true) {
      const r = this._match();
      if (!r) break;
      if (all) {
        if (this.inv.add(r.out, r.n) > 0) break;
      } else {
        if (this.cursor && (this.cursor.id !== r.out || this.cursor.count + r.n > maxStack(r.out))) break;
        if (this.cursor) this.cursor.count += r.n; else this.cursor = { id: r.out, count: r.n };
      }
      for (let i = 0; i < n2; i++) {
        const c = this.craft[i];
        if (c) { c.count--; if (c.count <= 0) this.craft[i] = null; }
      }
      made++;
      if (!all || made >= 64) break;
    }
    if (made) this.audio.craft();
    this.inv.changed();
    this._render();
  }

  _returnCursor() {
    if (!this.cursor) return;
    if (!this.inv.creative) this.inv.add(this.cursor.id, this.cursor.count);
    this.cursor = null;
  }

  _returnCraft() {
    for (let i = 0; i < 9; i++) {
      if (this.craft[i]) { this.inv.add(this.craft[i].id, this.craft[i].count); this.craft[i] = null; }
    }
  }

  // chamado a cada quadro com a janela aberta (barra de progresso da fornalha)
  tick() {
    if (!this.open || !this.container) return;
    const f = this.container;
    if (this.mode === 'chest') {
      // o baú pode mudar por outro jogador
      const sig = JSON.stringify(f.slots);
      if (sig !== this._fSig) { this._fSig = sig; this._render(); }
      return;
    }
    if (this.mode !== 'furnace') return;
    this.flameEl.style.height = (f.burnMax ? (f.burn / f.burnMax) * 100 : 0) + '%';
    this.progEl.style.width = (f.cook / COOK_TIME) * 100 + '%';
    const sig = JSON.stringify(f.slots);
    if (sig !== this._fSig) { this._fSig = sig; this._render(); }
  }

  _render() {
    for (let i = 0; i < SIZE; i++) this._fill(this.cells[i], this.inv.slots[i]);
    const crafting = this.mode === 'craft' || this.mode === 'table';
    document.getElementById('craft-panel').style.display = crafting ? '' : 'none';
    document.getElementById('furnace-panel').style.display = this.mode === 'furnace' ? '' : 'none';
    document.getElementById('chest-section').style.display = this.mode === 'chest' ? '' : 'none';
    document.querySelector('#inventory .crafting').style.display = this.mode === 'chest' ? 'none' : '';
    const w = this.w;
    this.craftGrid.style.gridTemplateColumns = `repeat(${w}, 56px)`;
    for (let i = 0; i < 9; i++) {
      this.craftCells[i].style.display = i < w * w ? 'flex' : 'none';
      this.craftCells[i].classList.remove('ghost');
      this._fill(this.craftCells[i], this.craft[i], false, true);
    }
    this.craftTitle.textContent = this.mode === 'table' ? 'Mesa de trabalho' : 'Fabricação';
    const r = this._match();
    this._fill(this.outCell, r ? { id: r.out, count: r.n } : null, false, true);
    this.outCell.classList.toggle('ready', !!r);
    if (this.container) {
      if (this.mode === 'furnace') this.furnaceCells.forEach((el, k) => this._fill(el, this.container.slots[k], false, true));
      if (this.mode === 'chest') this.chestCells.forEach((el, k) => this._fill(el, this.container.slots[k], false, true));
    }
    for (const { el, r: rc, smelt } of this.recipeEls) {
      if (smelt) { el.classList.toggle('off', !this.inv.creative && this.inv.total(rc.in) === 0); continue; }
      el.classList.toggle('off', !this.inv.canCraft(rc, this.mode === 'table'));
      el.classList.toggle('locked', rc.table && this.mode !== 'table');
    }
    this._fill(this.cursorEl, this.cursor);
    this.cursorEl.style.display = this.cursor ? 'flex' : 'none';
    this.palette.parentElement.style.display = this.inv.creative ? 'block' : 'none';
    document.getElementById('inv-creative').checked = this.inv.creative;
  }

  show(mode = 'craft', container = null) {
    this.mode = mode;
    this.container = container;
    this.open = true;
    this._fSig = null;
    this.root.style.display = 'flex';
    this._render();
  }

  hide() {
    this._returnCursor();
    this._returnCraft(); // devolve o que ficou na grade de fabricação
    this.search.blur();
    this.open = false;
    this.container = null;
    this.root.style.display = 'none';
    this._tip(null);
    this.inv.changed();
  }
}
