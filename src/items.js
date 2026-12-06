// Itens que não são blocos (graveto, ferramentas, comida, materiais) e regras de mineração.
import { BLOCKS } from './blocks.js';
import { S } from './config.js';

export const I = {
  STICK: 100,
  WOOD_PICKAXE: 101, WOOD_AXE: 102, WOOD_SHOVEL: 103,
  STONE_PICKAXE: 104, STONE_AXE: 105, STONE_SHOVEL: 106,
  LEATHER: 107, FEATHER: 108, MEAT: 109,
  COOKED_MEAT: 110, COAL: 111, CHARCOAL: 112, IRON_INGOT: 113,
  IRON_PICKAXE: 114, IRON_AXE: 115, IRON_SHOVEL: 116,
  WOOD_SWORD: 117, STONE_SWORD: 118, IRON_SWORD: 119,
  BUCKET: 120, WATER_BUCKET: 121,
  SEEDS: 122, WHEAT: 123, BREAD: 124, HOE: 125, CRYSTAL: 126,
  CRYSTAL_PICKAXE: 127, CRYSTAL_AXE: 128, CRYSTAL_SHOVEL: 129, CRYSTAL_SWORD: 130,
  LEATHER_ARMOR: 131, IRON_ARMOR: 132, CRYSTAL_ARMOR: 133, APPLE: 134,
  GOLD_INGOT: 135, MELON_SLICE: 136, PUMPKIN_PIE: 137, MUSHROOM_STEW: 138, GOLDEN_APPLE: 139,
  BOW: 140, ARROW: 141, CROSSBOW: 142, SPEAR: 143, BRUSH: 144, TREASURE_MAP: 145, BOAT: 146, MINECART: 147,
};

export const TIERS = {
  wood: { label: 'de madeira', rank: 1, speed: 2.5, durability: 60, head: 'planks', dmg: 0 },
  stone: { label: 'de pedra', rank: 2, speed: 4.5, durability: 132, head: 'stone', dmg: 1 },
  iron: { label: 'de ferro', rank: 3, speed: 6.5, durability: 250, head: 'iron_block', dmg: 2 },
  crystal: { label: 'de cristal', rank: 4, speed: 9, durability: 900, head: 'crystal_block', dmg: 3 },
};
const KINDS = { pickaxe: 'Picareta', axe: 'Machado', shovel: 'Pá', sword: 'Espada' };

export const ITEMS = {};
ITEMS[I.STICK] = { name: 'Graveto' };
ITEMS[I.LEATHER] = { name: 'Couro', icon: 'leather' };
ITEMS[I.FEATHER] = { name: 'Pena', icon: 'feather' };
ITEMS[I.MEAT] = { name: 'Carne crua', icon: 'meat' };
ITEMS[I.COOKED_MEAT] = { name: 'Carne assada', icon: 'cooked' };
ITEMS[I.COAL] = { name: 'Carvão', icon: 'coal' };
ITEMS[I.CHARCOAL] = { name: 'Carvão vegetal', icon: 'charcoal' };
ITEMS[I.IRON_INGOT] = { name: 'Barra de ferro', icon: 'ingot' };
ITEMS[I.BUCKET] = { name: 'Balde', icon: 'bucket', maxStack: 16 };
ITEMS[I.WATER_BUCKET] = { name: 'Balde de água', icon: 'water_bucket', maxStack: 1 };
ITEMS[I.SEEDS] = { name: 'Sementes de trigo', icon: 'seeds' };
ITEMS[I.WHEAT] = { name: 'Trigo', icon: 'wheat' };
ITEMS[I.BREAD] = { name: 'Pão', icon: 'bread' };
ITEMS[I.APPLE] = { name: 'Maçã', icon: 'apple' };
ITEMS[I.CRYSTAL] = { name: 'Cristal', icon: 'crystal' };
ITEMS[I.GOLD_INGOT] = { name: 'Barra de ouro', icon: 'ingot', gold: true };
ITEMS[I.MELON_SLICE] = { name: 'Fatia de melancia', icon: 'melon_slice' };
ITEMS[I.PUMPKIN_PIE] = { name: 'Torta de abóbora', icon: 'pie' };
ITEMS[I.MUSHROOM_STEW] = { name: 'Sopa de cogumelos', icon: 'stew', maxStack: 16 };
ITEMS[I.GOLDEN_APPLE] = { name: 'Maçã dourada', icon: 'apple', gold: true, maxStack: 16 };
ITEMS[I.HOE] = { name: 'Enxada', icon: 'hoe', maxStack: 1, durability: 120 };
// armaduras: vestir = botão direito com ela na mão; protect = parte do dano que ela segura
ITEMS[I.LEATHER_ARMOR] = { name: 'Armadura de couro', icon: 'armor', armor: 'leather', protect: 0.25, color: '#8a5a32', maxStack: 1 };
ITEMS[I.IRON_ARMOR] = { name: 'Armadura de ferro', icon: 'armor', armor: 'iron', protect: 0.5, color: '#c9ced4', maxStack: 1 };
ITEMS[I.CRYSTAL_ARMOR] = { name: 'Armadura de cristal', icon: 'armor', armor: 'crystal', protect: 0.7, color: '#5fe0e6', maxStack: 1 };
// armas: arco e besta atiram flechas (botão direito / "colocar"); a lança bate forte de perto
// ranged: dano da flecha, velocidade (m/s) e intervalo entre tiros (s)
ITEMS[I.BOW] = { name: 'Arco', icon: 'bow', maxStack: 1, durability: 200, ranged: { dmg: 6, speed: 30, cooldown: 0.7 } };
ITEMS[I.CROSSBOW] = { name: 'Besta', icon: 'crossbow', maxStack: 1, durability: 320, ranged: { dmg: 9, speed: 42, cooldown: 1.2 } };
ITEMS[I.ARROW] = { name: 'Flecha', icon: 'arrow' };
// pincel: botão direito num bloco pinta com a cor escolhida; apontando para o céu, escolhe a cor
ITEMS[I.BRUSH] = { name: 'Pincel', icon: 'brush', maxStack: 1, durability: 400 };
// aventura: mapa do tesouro (botão direito: marca um X perto), barco (botão direito na água) e carrinho (no trilho)
ITEMS[I.TREASURE_MAP] = { name: 'Mapa do tesouro', icon: 'tmap', maxStack: 16 };
ITEMS[I.BOAT] = { name: 'Barco', icon: 'boat', maxStack: 1 };
ITEMS[I.MINECART] = { name: 'Carrinho', icon: 'minecart', maxStack: 1 };
ITEMS[I.SPEAR] = { name: 'Lança', icon: 'spear', maxStack: 1, durability: 250, weapon: 7 };
const tool = (id, kind, tier) => {
  const t = TIERS[tier];
  ITEMS[id] = { name: `${KINDS[kind]} ${t.label}`, tool: kind, tier, speed: t.speed, durability: t.durability, head: t.head, maxStack: 1 };
};
for (const [tier, ids] of Object.entries({
  wood: [I.WOOD_PICKAXE, I.WOOD_AXE, I.WOOD_SHOVEL, I.WOOD_SWORD],
  stone: [I.STONE_PICKAXE, I.STONE_AXE, I.STONE_SHOVEL, I.STONE_SWORD],
  iron: [I.IRON_PICKAXE, I.IRON_AXE, I.IRON_SHOVEL, I.IRON_SWORD],
  crystal: [I.CRYSTAL_PICKAXE, I.CRYSTAL_AXE, I.CRYSTAL_SHOVEL, I.CRYSTAL_SWORD],
})) ['pickaxe', 'axe', 'shovel', 'sword'].forEach((k, i) => tool(ids[i], k, tier));

export const isBlock = (id) => id > 0 && !!BLOCKS[id] && !ITEMS[id]; // blocos: 1..99 e 160..255 (100..159 são itens)
export const nameOf = (id) => (ITEMS[id] || BLOCKS[id])?.name ?? '';
export const maxStack = (id) => ITEMS[id]?.maxStack ?? 64;

// dano em animais
export function attackDamage(id) {
  const it = ITEMS[id];
  if (it?.weapon) return it.weapon;
  if (!it || !it.tool) return 1;
  return { sword: 5, axe: 4, pickaxe: 3, shovel: 2.5 }[it.tool] + TIERS[it.tier].dmg;
}

// blocos menores quebram mais rápido (senão derrubar uma árvore de 25 cm levaria uma eternidade)
const SCALE_K = Math.pow(S, 0.75);

// tempo para quebrar e se o bloco cai como item
export function mining(block, toolId) {
  const def = BLOCKS[block];
  const hard = def.hard ?? 1;
  const t = ITEMS[toolId];
  const right = !!(t && t.tool && t.tool === def.tool);
  const tierOk = !def.minTier || (right && TIERS[t.tier].rank >= TIERS[def.minTier].rank);
  const drops = (!def.needsTool || right) && tierOk;
  const sword = t && t.tool === 'sword' && block === 6 ? 2 : 1; // espada corta folhas mais rápido
  const time = (hard * (drops ? 1.5 : 5) / (right ? t.speed : sword)) * SCALE_K;
  return { time, drops, right };
}
