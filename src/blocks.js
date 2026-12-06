// Definição dos blocos. Faces na ordem: +X, -X, +Y, -Y, +Z, -Z
export const B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, SAND: 4, LOG: 5, LEAVES: 6, PLANKS: 7,
  COBBLE: 8, GLASS: 9, SNOW: 10, BRICK: 11, WATER: 12, GRAVEL: 13, TABLE: 14,
  TALL_GRASS: 15, FLOWER_RED: 16, FLOWER_YELLOW: 17, WOOL: 18,
  FURNACE: 19, FURNACE_LIT: 20, COAL_ORE: 21, IRON_ORE: 22, STONE_BRICK: 23, BOOKSHELF: 24,
  TORCH: 25, CHEST: 26, SANDSTONE: 27, IRON_BLOCK: 28, CACTUS: 29, DEAD_BUSH: 30,
  // 31..37: água corrente, nível 1 (fina) a 7 (quase cheia)
  FLOW1: 31,
  BED: 38, FARMLAND: 39, WHEAT0: 40, WHEAT1: 41, WHEAT2: 42, WHEAT3: 43,
  CRYSTAL_ORE: 44, SIGN: 45, MOSSY_COBBLE: 46, CRYSTAL_BLOCK: 47,
  // 48..57 lã colorida · 58..68 concreto colorido · 69..74 vidro colorido (ver COLORS abaixo)
  WOOL_C: 48, CONCRETE_C: 58, GLASS_C: 69,
  DARK_PLANKS: 75, LIGHT_PLANKS: 76, MARBLE: 77, ROOF: 78, SMOOTH_STONE: 79, LAMP: 80,
  PUMPKIN: 81, JACK_O_LANTERN: 82, MELON: 83, HAY: 84, GOLD_ORE: 85, GOLD_BLOCK: 86, ICE: 87,
  MUSHROOM_RED: 88, MUSHROOM_BROWN: 89, FLOWER_BLUE: 90, FLOWER_PINK: 91, FLOWER_WHITE: 92,
  BOUNCE: 93, NOTE: 94, CHECKER: 95, RAINBOW: 96,
};

// cores dos blocos coloridos: [nome feminino, nome masculino, cor]
export const COLORS = [
  ['vermelha', 'vermelho', '#e0473d'], ['laranja', 'laranja', '#f08a2c'], ['amarela', 'amarelo', '#f5d63a'],
  ['verde-limão', 'verde-limão', '#8fd63f'], ['verde', 'verde', '#3f9140'], ['azul-clara', 'azul-claro', '#62c3f0'],
  ['azul', 'azul', '#3a5bd6'], ['roxa', 'roxo', '#9550d6'], ['rosa', 'rosa', '#f594c8'], ['preta', 'preto', '#2c2c32'],
];
export const GLASS_COLORS = [0, 1, 2, 4, 6, 7]; // vermelho, laranja, amarelo, verde, azul, roxo
const hexTint = (h, k = 1) => [1, 3, 5].map((i) => Math.min(1.6, (parseInt(h.slice(i, i + 2), 16) / 255) * k));

const all = (m) => [m, m, m, m, m, m];
const column = (side, top, bottom = top) => [side, side, top, bottom, side, side];

export const BLOCKS = [];
BLOCKS[B.AIR]    = { name: 'Ar', solid: false, opaque: false };
BLOCKS[B.GRASS]  = { name: 'Grama', solid: true, opaque: true, faces: column('grass_side', 'grass_top', 'dirt') };
BLOCKS[B.DIRT]   = { name: 'Terra', solid: true, opaque: true, faces: all('dirt') };
BLOCKS[B.STONE]  = { name: 'Pedra', solid: true, opaque: true, faces: all('stone') };
BLOCKS[B.SAND]   = { name: 'Areia', solid: true, opaque: true, faces: all('sand') };
BLOCKS[B.LOG]    = { name: 'Tronco', solid: true, opaque: true, faces: column('log_side', 'log_top') };
BLOCKS[B.LEAVES] = { name: 'Folhas', solid: true, opaque: false, cutout: true, faces: all('leaves') };
BLOCKS[B.PLANKS] = { name: 'Tábuas', solid: true, opaque: true, faces: all('planks') };
BLOCKS[B.COBBLE] = { name: 'Pedregulho', solid: true, opaque: true, faces: all('cobble') };
BLOCKS[B.GLASS]  = { name: 'Vidro', solid: true, opaque: false, cutout: true, faces: all('glass') };
BLOCKS[B.SNOW]   = { name: 'Neve', solid: true, opaque: true, faces: column('snow_side', 'snow', 'dirt') };
BLOCKS[B.BRICK]  = { name: 'Tijolo', solid: true, opaque: true, faces: all('brick') };
BLOCKS[B.WATER]  = { name: 'Água', solid: false, opaque: false, liquid: true, faces: all('water') };
BLOCKS[B.GRAVEL] = { name: 'Cascalho', solid: true, opaque: true, faces: all('gravel') };
BLOCKS[B.TABLE]  = { name: 'Mesa de trabalho', solid: true, opaque: true,
  faces: ['table_front', 'table_side', 'table_top', 'planks', 'table_front', 'table_side'] };
// plantas: desenhadas como dois planos cruzados, não sólidas
BLOCKS[B.TALL_GRASS]    = { name: 'Capim', solid: false, opaque: false, cross: true, faces: all('tallgrass') };
BLOCKS[B.FLOWER_RED]    = { name: 'Papoula', solid: false, opaque: false, cross: true, faces: all('flower_red') };
BLOCKS[B.FLOWER_YELLOW] = { name: 'Dente-de-leão', solid: false, opaque: false, cross: true, faces: all('flower_yellow') };
BLOCKS[B.WOOL]          = { name: 'Lã', solid: true, opaque: true, faces: all('wool') };
const furnace = (front) => [front, 'furnace_side', 'furnace_top', 'furnace_top', front, 'furnace_side'];
BLOCKS[B.FURNACE]     = { name: 'Fornalha', solid: true, opaque: true, faces: furnace('furnace_front') };
BLOCKS[B.FURNACE_LIT] = { name: 'Fornalha (acesa)', solid: true, opaque: true, faces: furnace('furnace_front_lit'), light: true };
BLOCKS[B.COAL_ORE]    = { name: 'Minério de carvão', solid: true, opaque: true, faces: all('coal_ore') };
BLOCKS[B.IRON_ORE]    = { name: 'Minério de ferro', solid: true, opaque: true, faces: all('iron_ore') };
BLOCKS[B.STONE_BRICK] = { name: 'Tijolos de pedra', solid: true, opaque: true, faces: all('stone_brick') };
BLOCKS[B.BOOKSHELF]   = { name: 'Estante', solid: true, opaque: true, faces: column('bookshelf', 'planks') };
BLOCKS[B.TORCH]       = { name: 'Tocha', solid: false, opaque: false, cross: true, torch: true, light: true, faces: all('torch') };
BLOCKS[B.CHEST]       = { name: 'Baú', solid: true, opaque: true, faces: ['chest_front', 'chest_side', 'chest_top', 'chest_top', 'chest_front', 'chest_side'] };
BLOCKS[B.SANDSTONE]   = { name: 'Arenito', solid: true, opaque: true, faces: column('sandstone', 'sandstone_top') };
BLOCKS[B.IRON_BLOCK]  = { name: 'Bloco de ferro', solid: true, opaque: true, faces: all('iron_block') };
BLOCKS[B.CACTUS]      = { name: 'Cacto', solid: true, opaque: true, faces: column('cactus', 'cactus_top') };
BLOCKS[B.DEAD_BUSH]   = { name: 'Arbusto seco', solid: false, opaque: false, cross: true, faces: all('dead_bush') };
BLOCKS[B.BED]          = { name: 'Cama', solid: true, opaque: true, faces: ['bed_side', 'bed_side', 'bed_top', 'planks', 'bed_foot', 'bed_head'] };
BLOCKS[B.FARMLAND]     = { name: 'Terra arada', solid: true, opaque: true, faces: column('dirt', 'farmland') };
// trigo: 4 fases de crescimento (crop = altura da planta)
['Trigo brotando', 'Trigo crescendo', 'Trigo quase maduro', 'Trigo maduro'].forEach((name, k) => {
  BLOCKS[B.WHEAT0 + k] = { name, solid: false, opaque: false, cross: true, crop: [0.35, 0.6, 0.85, 1][k], stage: k, faces: all('wheat' + k) };
});
BLOCKS[B.CRYSTAL_ORE]  = { name: 'Minério de cristal', solid: true, opaque: true, faces: all('crystal_ore'), glow: true };
// placa: desenhada à parte (poste + tábua com o texto), não entra na malha do chunk
BLOCKS[B.SIGN]         = { name: 'Placa', solid: false, opaque: false, custom: true, faces: all('planks') };
BLOCKS[B.MOSSY_COBBLE] = { name: 'Pedregulho musgoso', solid: true, opaque: true, faces: all('mossy_cobble') };
BLOCKS[B.CRYSTAL_BLOCK] = { name: 'Bloco de cristal', solid: true, opaque: true, faces: all('crystal_block'), glow: true };
// ---------- objetos novos ----------
// coloridos: a mesma textura tingida pela cor do vértice (tint), sem gastar textura nova
COLORS.forEach(([fem, , hex], i) => {
  BLOCKS[B.WOOL_C + i] = { name: 'Lã ' + fem, solid: true, opaque: true, faces: all('wool'), tint: hexTint(hex, 1.25), color: hex };
});
BLOCKS[B.CONCRETE_C] = { name: 'Concreto branco', solid: true, opaque: true, faces: all('concrete'), tint: [1.08, 1.08, 1.08], color: '#ececec' };
COLORS.forEach(([, masc, hex], i) => {
  BLOCKS[B.CONCRETE_C + 1 + i] = { name: 'Concreto ' + masc, solid: true, opaque: true, faces: all('concrete'), tint: hexTint(hex, 1.1), color: hex };
});
GLASS_COLORS.forEach((c, i) => {
  const [, masc, hex] = COLORS[c];
  BLOCKS[B.GLASS_C + i] = { name: 'Vidro ' + masc, solid: true, opaque: false, cutout: true, faces: all('glass'), tint: hexTint(hex, 1.3), color: hex };
});
BLOCKS[B.DARK_PLANKS]  = { name: 'Tábuas escuras', solid: true, opaque: true, faces: all('planks'), tint: [0.55, 0.42, 0.34], color: '#5e4430' };
BLOCKS[B.LIGHT_PLANKS] = { name: 'Tábuas claras', solid: true, opaque: true, faces: all('planks'), tint: [1.3, 1.22, 1.05], color: '#d8bf8e' };
BLOCKS[B.MARBLE]       = { name: 'Mármore', solid: true, opaque: true, faces: all('marble'), color: '#ecebe6' };
BLOCKS[B.ROOF]         = { name: 'Telha (bloco)', solid: true, opaque: true, faces: all('roof_tiles'), color: '#a8482c' };
BLOCKS[B.SMOOTH_STONE] = { name: 'Pedra polida', solid: true, opaque: true, faces: all('smooth_stone'), color: '#8e8e8e' };
BLOCKS[B.LAMP]         = { name: 'Luminária', solid: true, opaque: true, faces: all('lamp'), light: true, glow: true, color: '#f5d98a' };
BLOCKS[B.PUMPKIN]      = { name: 'Abóbora', solid: true, opaque: true, faces: column('pumpkin_side', 'pumpkin_top'), color: '#e0811c' };
BLOCKS[B.JACK_O_LANTERN] = { name: 'Abóbora iluminada', solid: true, opaque: true, light: true, color: '#f09a2a',
  faces: ['pumpkin_face', 'pumpkin_side', 'pumpkin_top', 'pumpkin_top', 'pumpkin_face', 'pumpkin_side'] };
BLOCKS[B.MELON]        = { name: 'Melancia', solid: true, opaque: true, faces: column('melon_side', 'melon_top'), color: '#4c8f30' };
BLOCKS[B.HAY]          = { name: 'Fardo de feno', solid: true, opaque: true, faces: column('hay_side', 'hay_top'), color: '#d1aa45' };
BLOCKS[B.GOLD_ORE]     = { name: 'Minério de ouro', solid: true, opaque: true, faces: all('gold_ore') };
BLOCKS[B.GOLD_BLOCK]   = { name: 'Bloco de ouro', solid: true, opaque: true, faces: all('gold_block'), color: '#f2c232' };
BLOCKS[B.ICE]          = { name: 'Gelo', solid: true, opaque: true, faces: all('ice'), color: '#a9d6f5' };
BLOCKS[B.MUSHROOM_RED]   = { name: 'Cogumelo vermelho', solid: false, opaque: false, cross: true, faces: all('mushroom_red') };
BLOCKS[B.MUSHROOM_BROWN] = { name: 'Cogumelo marrom', solid: false, opaque: false, cross: true, faces: all('mushroom_brown') };
BLOCKS[B.FLOWER_BLUE]  = { name: 'Centáurea', solid: false, opaque: false, cross: true, faces: all('flower_blue') };
BLOCKS[B.FLOWER_PINK]  = { name: 'Tulipa rosa', solid: false, opaque: false, cross: true, faces: all('flower_pink') };
BLOCKS[B.FLOWER_WHITE] = { name: 'Margarida', solid: false, opaque: false, cross: true, faces: all('flower_white') };
// pula alto quando se cai em cima (player.js)
BLOCKS[B.BOUNCE]       = { name: 'Bloco saltitante', solid: true, opaque: true, faces: all('bounce'), bounce: true, color: '#6cd65a' };
// toca uma nota a cada toque com o botão direito (main.js)
BLOCKS[B.NOTE]         = { name: 'Bloco musical', solid: true, opaque: true, faces: all('note_block'), color: '#7a5434' };
BLOCKS[B.CHECKER]      = { name: 'Piso xadrez', solid: true, opaque: true, faces: all('checker'), color: '#8a8a8a' };
BLOCKS[B.RAINBOW]      = { name: 'Bloco arco-íris', solid: true, opaque: true, faces: all('rainbow'), color: '#b070e0' };

// água corrente
for (let k = 1; k <= 7; k++) BLOCKS[30 + k] = { name: 'Água corrente', solid: false, opaque: false, liquid: true, level: k, faces: all('water') };
BLOCKS[B.WATER].level = 8;
// blocos que caem sem apoio
BLOCKS[B.SAND].gravity = true;
BLOCKS[B.GRAVEL].gravity = true;
export const isLiquid = (b) => !!BLOCKS[b]?.liquid;

// Mineração: dureza (segundos-base), ferramenta certa e se precisa dela para dropar.
const MINE = {
  [B.GRASS]: [0.6, 'shovel'], [B.DIRT]: [0.5, 'shovel'], [B.SAND]: [0.5, 'shovel'],
  [B.GRAVEL]: [0.6, 'shovel'], [B.SNOW]: [0.3, 'shovel'],
  [B.LOG]: [2, 'axe'], [B.PLANKS]: [2, 'axe'], [B.TABLE]: [2.5, 'axe'],
  [B.STONE]: [1.5, 'pickaxe', true], [B.COBBLE]: [2, 'pickaxe', true], [B.BRICK]: [2, 'pickaxe', true],
  [B.LEAVES]: [0.2, 'axe'], [B.GLASS]: [0.3, null], [B.WOOL]: [0.8, null],
  [B.TALL_GRASS]: [0, null], [B.FLOWER_RED]: [0, null], [B.FLOWER_YELLOW]: [0, null],
  [B.FURNACE]: [3.5, 'pickaxe', true], [B.FURNACE_LIT]: [3.5, 'pickaxe', true],
  [B.COAL_ORE]: [3, 'pickaxe', true], [B.IRON_ORE]: [3, 'pickaxe', true, 'stone'],
  [B.STONE_BRICK]: [1.5, 'pickaxe', true], [B.SANDSTONE]: [0.8, 'pickaxe', true], [B.IRON_BLOCK]: [5, 'pickaxe', true, 'stone'],
  [B.CACTUS]: [0.4, null], [B.DEAD_BUSH]: [0, null],
  [B.BOOKSHELF]: [1.5, 'axe'], [B.CHEST]: [2.5, 'axe'], [B.TORCH]: [0, null],
  [B.BED]: [0.6, 'axe'], [B.FARMLAND]: [0.5, 'shovel'], [B.WHEAT0]: [0, null], [B.WHEAT1]: [0, null], [B.WHEAT2]: [0, null], [B.WHEAT3]: [0, null],
  [B.CRYSTAL_ORE]: [4, 'pickaxe', true, 'iron'], [B.SIGN]: [0.8, 'axe'], [B.MOSSY_COBBLE]: [2, 'pickaxe', true],
  [B.CRYSTAL_BLOCK]: [5, 'pickaxe', true, 'iron'],
  [B.DARK_PLANKS]: [2, 'axe'], [B.LIGHT_PLANKS]: [2, 'axe'], [B.MARBLE]: [1.5, 'pickaxe', true], [B.ROOF]: [1.5, 'pickaxe', true],
  [B.SMOOTH_STONE]: [1.5, 'pickaxe', true], [B.LAMP]: [0.5, null], [B.PUMPKIN]: [1, 'axe'], [B.JACK_O_LANTERN]: [1, 'axe'],
  [B.MELON]: [1, 'axe'], [B.HAY]: [0.5, null], [B.GOLD_ORE]: [3, 'pickaxe', true, 'iron'], [B.GOLD_BLOCK]: [4, 'pickaxe', true, 'iron'],
  [B.ICE]: [0.5, 'pickaxe'], [B.MUSHROOM_RED]: [0, null], [B.MUSHROOM_BROWN]: [0, null], [B.FLOWER_BLUE]: [0, null],
  [B.FLOWER_PINK]: [0, null], [B.FLOWER_WHITE]: [0, null], [B.BOUNCE]: [0.4, null], [B.NOTE]: [1, 'axe'],
  [B.CHECKER]: [1.2, 'pickaxe'], [B.RAINBOW]: [1, null],
};
for (let i = 0; i < 10; i++) MINE[B.WOOL_C + i] = [0.8, null];
for (let i = 0; i < 11; i++) MINE[B.CONCRETE_C + i] = [1.4, 'pickaxe', true];
for (let i = 0; i < 6; i++) MINE[B.GLASS_C + i] = [0.3, null];
for (const [id, [hard, tool, needsTool, minTier]] of Object.entries(MINE)) Object.assign(BLOCKS[id], { hard, tool, needsTool: !!needsTool, minTier: minTier || null });

// ---------- casa e móveis (ids 160 em diante: 100..159 são itens) ----------
// Têm formato próprio (shapes.js), desenhados na malha do chunk. A direção vem do id: cada peça ocupa 4 ids
// seguidos (frente para +Z, +X, -Z, -X) e só o primeiro (base) aparece no inventário.
// Os móveis têm tamanho em metros e ocupam várias células: a âncora (o id do móvel) e PART (invisível, sólida).
const shaped = (id, def, rots = 4) => {
  for (let r = 0; r < rots; r++) BLOCKS[id + r] = { solid: true, opaque: false, ...def, rot: r, base: id, ...(r ? { hidden: true } : {}) };
};
let nid = 160;
const take = (n) => { const id = nid; nid += n; return id; };
B.PART = take(1);
BLOCKS[B.PART] = { name: 'Parte de móvel', solid: true, opaque: false, invisible: true, hidden: true };
// escadas e lajes: [nome, textura, tinta, som, cor no minimapa, dureza, ferramenta]
const MATS = [
  ['de madeira', 'planks', null, 'wood', '#a07a4a', [2, 'axe']],
  ['de pedregulho', 'cobble', null, 'stone', '#7d7d7d', [2, 'pickaxe', true]],
  ['de tijolo', 'brick', null, 'stone', '#9c4f3c', [2, 'pickaxe', true]],
  ['de tijolos de pedra', 'stone_brick', null, 'stone', '#767676', [1.5, 'pickaxe', true]],
];
B.STAIRS = take(16);
MATS.forEach(([nm, k, t, snd, col, mine], i) => shaped(B.STAIRS + i * 4, { name: 'Escada ' + nm, shape: 'stairs', k, tint: t, sound: snd, color: col, mine }));
const SLAB_MATS = [MATS[0], MATS[1], MATS[3], ['de pedra polida', 'smooth_stone', null, 'stone', '#8e8e8e', [1.5, 'pickaxe', true]]];
B.SLAB = take(4);
SLAB_MATS.forEach(([nm, k, t, snd, col, mine], i) => { BLOCKS[B.SLAB + i] = { name: 'Laje ' + nm, solid: true, opaque: false, shape: 'slab', k, tint: t, sound: snd, color: col, mine }; });
// porta: 4 ids = eixo X fechada, eixo Z fechada, eixo X aberta, eixo Z aberta
B.DOOR = take(4);
for (let i = 0; i < 4; i++) BLOCKS[B.DOOR + i] = { name: 'Porta', solid: true, opaque: false, shape: 'door', axis: i % 2, open: i >= 2, k: 'planks', tint: [0.85, 0.62, 0.45], sound: 'wood', color: '#8a5a36', mine: [1.5, 'axe'], base: B.DOOR, ...(i ? { hidden: true } : {}) };
// escada de mão: encostada na parede da frente; não é sólida, dá para subir (player.js)
B.LADDER = take(4);
shaped(B.LADDER, { name: 'Escada de mão', shape: 'ladder', solid: false, ladder: true, k: 'planks', sound: 'wood', color: '#a07a4a', mine: [0.6, 'axe'] });
// tapetes: branco + 10 cores
B.CARPET = take(11);
BLOCKS[B.CARPET] = { name: 'Tapete branco', solid: false, opaque: false, shape: 'carpet', k: 'wool', sound: 'snow', color: '#e8e6e0', mine: [0.2, null] };
COLORS.forEach(([, masc, hex], i) => {
  BLOCKS[B.CARPET + 1 + i] = { name: 'Tapete ' + masc, solid: false, opaque: false, shape: 'carpet', k: 'wool', tint: hexTint(hex, 1.25), sound: 'snow', color: hex, mine: [0.2, null] };
});
// móveis (tamanho real em metros, ver FURNITURE em shapes.js)
B.CHAIR = take(4);
shaped(B.CHAIR, { name: 'Cadeira', shape: 'furniture', model: 'chair', sound: 'wood', color: '#a07a4a', mine: [1, 'axe'], seat: 0.48 });
B.DINING_TABLE = take(1);
BLOCKS[B.DINING_TABLE] = { name: 'Mesa', solid: true, opaque: false, shape: 'furniture', model: 'table', rot: 0, base: B.DINING_TABLE, sound: 'wood', color: '#a07a4a', mine: [1.5, 'axe'] };
// cama: o id antigo (38) vira a cama de frente para +Z; mais 3 ids para as outras direções
const BED_ROTS = take(3);
for (let r = 0; r < 4; r++) {
  BLOCKS[r ? BED_ROTS + r - 1 : B.BED] = { name: 'Cama', solid: true, opaque: false, shape: 'furniture', model: 'bed', rot: r, base: B.BED, bed: true,
    sound: 'snow', color: '#c0392b', mine: [0.6, 'axe'], faces: ['planks', 'planks', 'wool', 'planks', 'planks', 'planks'], ...(r ? { hidden: true } : {}) };
}
export const bedId = (r) => (r ? BED_ROTS + r - 1 : B.BED);
B.WARDROBE = take(4);
shaped(B.WARDROBE, { name: 'Guarda-roupa', shape: 'furniture', model: 'wardrobe', sound: 'wood', color: '#5e4430', mine: [2, 'axe'] });
// sofás coloridos: [índice em COLORS]
export const SOFA_COLORS = [0, 6, 4, 8];
B.SOFA = take(SOFA_COLORS.length * 4);
SOFA_COLORS.forEach((c, i) => {
  const [, masc, hex] = COLORS[c];
  shaped(B.SOFA + i * 4, { name: 'Sofá ' + masc, shape: 'furniture', model: 'sofa', fabric: hexTint(hex, 1.2), seat: 0.5, sound: 'snow', color: hex, mine: [1, 'axe'] });
});
// cercas e muros: ligam-se sozinhos às cercas, portões e blocos sólidos vizinhos (shapes.js); têm 1 m de altura
// (uma coluna de células) e seguram o jogador até 1,5 m, para não dar para pular
const FENCES = [
  ['Cerca de madeira', 'planks', null, 'wood', '#a07a4a', [2, 'axe'], false],
  ['Cerca escura', 'planks', [0.55, 0.42, 0.34], 'wood', '#5e4430', [2, 'axe'], false],
  ['Muro de pedregulho', 'cobble', null, 'stone', '#7d7d7d', [2, 'pickaxe', true], true],
  ['Muro de tijolo', 'brick', null, 'stone', '#9c4f3c', [2, 'pickaxe', true], true],
];
B.FENCE = take(FENCES.length);
FENCES.forEach(([name, k, tint, sound, color, mine, wall], i) => {
  BLOCKS[B.FENCE + i] = { name, solid: true, opaque: false, shape: 'fence', fence: true, tall: true, wall, k, tint, sound, color, mine };
});
// portão: como a porta (eixo X/Z, fechado/aberto), 1 m × 1 m, abre com o botão direito
B.GATE = take(4);
for (let i = 0; i < 4; i++) BLOCKS[B.GATE + i] = { name: 'Portão', solid: true, opaque: false, shape: 'gate', fence: true, tall: true, axis: i % 2, open: i >= 2, k: 'planks', sound: 'wood', color: '#a07a4a', mine: [2, 'axe'], base: B.GATE, ...(i ? { hidden: true } : {}) };
// janela: vidro com moldura de madeira; janelas vizinhas se juntam numa só (a moldura some entre elas)
B.WINDOW = take(2);
for (let i = 0; i < 2; i++) BLOCKS[B.WINDOW + i] = { name: 'Janela', solid: true, opaque: false, shape: 'window', axis: i, k: 'glass', sound: 'stone', color: '#bfe3f0', mine: [0.3, null], base: B.WINDOW, ...(i ? { hidden: true } : {}) };
// porta aberta para o outro lado (-Z / -X); as de B.DOOR + 2/3 abrem para +Z / +X
B.DOOR_NEG = take(2);
for (let i = 0; i < 2; i++) BLOCKS[B.DOOR_NEG + i] = { ...BLOCKS[B.DOOR + 2 + i], dir: -1, hidden: true };
for (let i = 0; i < 4; i++) BLOCKS[B.DOOR + i].dir = 1;
// id da porta (ou portão) num estado: eixo 0/1, aberta, lado para onde abre (+1/-1)
export function doorId(base, axis, open, dir = 1) {
  if (base === B.DOOR && open && dir < 0) return B.DOOR_NEG + axis;
  return base + axis + (open ? 2 : 0);
}
// tocha no teto (de cabeça para baixo) e na parede (inclinada; wall = direção 0..3 de FWD que aponta para a parede)
B.TORCH_CEIL = take(1);
BLOCKS[B.TORCH_CEIL] = { ...BLOCKS[B.TORCH], hang: true, base: B.TORCH, hidden: true };
B.TORCH_WALL = take(4);
for (let r = 0; r < 4; r++) BLOCKS[B.TORCH_WALL + r] = { ...BLOCKS[B.TORCH], wall: r, base: B.TORCH, hidden: true };
// pincel: cor 0 = branco, 1..10 = COLORS. Devolve o bloco pintado (ou null se não dá para pintar com essa cor).
// Lã, concreto, vidro, tapete e sofá trocam de cor; outros blocos cheios viram concreto da cor (paredes, pisos…).
const NO_PAINT = new Set([B.TABLE, B.FURNACE, B.FURNACE_LIT, B.CHEST, B.NOTE, B.BOUNCE, B.LAMP, B.JACK_O_LANTERN]);
export function paintedId(b, c) {
  const inRange = (base, n) => b >= base && b < base + n;
  if (b === B.WOOL || inRange(B.WOOL_C, 10)) return c ? B.WOOL_C + c - 1 : B.WOOL;
  if (inRange(B.CONCRETE_C, 11)) return B.CONCRETE_C + c;
  if (inRange(B.CARPET, 11)) return B.CARPET + c;
  if (b === B.GLASS || inRange(B.GLASS_C, GLASS_COLORS.length)) {
    if (!c) return B.GLASS;
    const j = GLASS_COLORS.indexOf(c - 1);
    return j >= 0 ? B.GLASS_C + j : null;
  }
  if (inRange(B.SOFA, SOFA_COLORS.length * 4)) {
    const j = SOFA_COLORS.indexOf(c - 1);
    return j >= 0 ? B.SOFA + j * 4 + ((b - B.SOFA) % 4) : null;
  }
  const d = BLOCKS[b];
  if (d && d.solid && d.opaque && !d.shape && !d.liquid && !NO_PAINT.has(b)) return B.CONCRETE_C + c;
  return null;
}
export const colorName = (c) => (c ? COLORS[c - 1][1] : 'branco');
export const colorHex = (c) => (c ? COLORS[c - 1][2] : '#ececec');
// neve fina (acumula quando neva), alvo (pontos com flechas) e trilho do carrinho
B.SNOW_LAYER = take(1);
BLOCKS[B.SNOW_LAYER] = { name: 'Neve fina', solid: false, opaque: false, shape: 'carpet', thick: 0.1, k: 'snow', sound: 'snow', color: '#f4f8fb', mine: [0.1, 'shovel'] };
B.TARGET = take(1);
BLOCKS[B.TARGET] = { name: 'Alvo', solid: true, opaque: true, faces: all('target'), sound: 'snow', color: '#e04a3c', mine: [0.6, null] };
B.RAIL = take(1);
BLOCKS[B.RAIL] = { name: 'Trilho', solid: false, opaque: false, shape: 'rail', k: 'iron_block', sound: 'stone', color: '#8c8c8c', mine: [0.7, 'pickaxe'] };
// painel (placa fina de parede/divisória; eixo 0 = ao longo de X, 1 = ao longo de Z) e pilar (coluna fina)
// O painel encosta sozinho na parede que estiver atrás ou na frente; o pilar ganha base e capitel nas pontas.
const PANEL_MATS = [['de madeira', 'planks', '#a07a4a', [1, 'axe'], 'wood'], ['de mármore', 'marble', '#ecebe6', [1, 'pickaxe', true], 'stone'], ['de ferro', 'iron_block', '#c8ccd0', [2, 'pickaxe', true], 'stone']];
B.PANEL = take(6);
PANEL_MATS.forEach(([nm, k, col, mine, snd], j) => {
  for (let i = 0; i < 2; i++) BLOCKS[B.PANEL + j * 2 + i] = { name: 'Painel ' + nm, solid: true, opaque: false, shape: 'panel', axis: i, k, color: col, mine, sound: snd, base: B.PANEL + j * 2, ...(i ? { hidden: true } : {}) };
});
const PILLAR_MATS = [['de pedra', 'smooth_stone', '#8e8e8e', [1.5, 'pickaxe', true], 'stone'], ['de mármore', 'marble', '#ecebe6', [1.5, 'pickaxe', true], 'stone'], ['de madeira', 'log_side', '#7a5a3a', [2, 'axe'], 'wood']];
// os ids 160..255 acabaram: os pilares usam 97..99 (fim da faixa dos blocos antigos)
B.PILLAR = 97;
PILLAR_MATS.forEach(([nm, k, col, mine, snd], j) => {
  const [hard, tool, needsTool] = mine;
  BLOCKS[B.PILLAR + j] = { name: 'Pilar ' + nm, solid: true, opaque: false, shape: 'pillar', k, color: col, sound: snd, base: B.PILLAR + j, faces: all(k), hard, tool, needsTool: !!needsTool, minTier: null };
});
// telhado inclinado: um id só; a inclinação sai dos vizinhos (shapes.js, roofDir): sobe para o lado onde há telhado
// mais alto ou parede, e vira cumeeira quando os dois lados descem
B.ROOF_SLOPE = take(1);
BLOCKS[B.ROOF_SLOPE] = { name: 'Telhado', solid: true, opaque: false, shape: 'roof', k: 'roof_tiles', sound: 'stone', color: '#a8482c', mine: [1.5, 'pickaxe', true] };
export const LAST_BLOCK = nid - 1;
if (LAST_BLOCK > 255) throw new Error('ids de bloco passaram de 255');
// bloco base (o que vai para o inventário) e dados de mineração das peças novas
for (let id = 160; id < nid; id++) {
  const d = BLOCKS[id];
  if (!d) continue;
  if (d.base === undefined) d.base = id;
  if (!d.faces) d.faces = all(d.k || 'planks');
  if (d.mine) { const [hard, tool, needsTool] = d.mine; Object.assign(d, { hard, tool, needsTool: !!needsTool, minTier: null }); }
}
Object.assign(BLOCKS[B.BED], { hard: 0.6, tool: 'axe', needsTool: false, minTier: null });
