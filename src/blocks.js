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
};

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
};
for (const [id, [hard, tool, needsTool, minTier]] of Object.entries(MINE)) Object.assign(BLOCKS[id], { hard, tool, needsTool: !!needsTool, minTier: minTier || null });
