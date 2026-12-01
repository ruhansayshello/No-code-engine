import {
  BlockId,
  type AdvancementDef,
  type CraftingRecipe,
  type Enchantment,
  type EnchantmentType,
  type ItemDefinition,
  type ItemStack,
  type SmeltingRecipe,
} from './types';

export const ITEMS: Record<string, ItemDefinition> = {
  // === BLOCKS ===
  dirt: { id: 'dirt', name: 'Dirt', category: 'block', maxStack: 64, color: '#835a39', blockId: BlockId.Dirt, iconShape: 'cube' },
  stone: { id: 'stone', name: 'Stone', category: 'block', maxStack: 64, color: '#7f858d', blockId: BlockId.Stone, iconShape: 'cube' },
  cobblestone: { id: 'cobblestone', name: 'Cobblestone', category: 'block', maxStack: 64, color: '#6c727a', blockId: BlockId.Cobblestone, iconShape: 'cube' },
  sand: { id: 'sand', name: 'Sand', category: 'block', maxStack: 64, color: '#dcc98e', blockId: BlockId.Sand, iconShape: 'cube' },
  sandstone: { id: 'sandstone', name: 'Sandstone', category: 'block', maxStack: 64, color: '#cab67b', blockId: BlockId.Sandstone, iconShape: 'cube' },
  gravel: { id: 'gravel', name: 'Gravel', category: 'block', maxStack: 64, color: '#878382', blockId: BlockId.Gravel, iconShape: 'cube' },
  oak_log: { id: 'oak_log', name: 'Wood Log', category: 'block', maxStack: 64, color: '#6b4b2b', accentColor: '#b18b58', blockId: BlockId.OakLog, fuelTicks: 15, iconShape: 'cube' },
  oak_planks: { id: 'oak_planks', name: 'Wood Planks', category: 'block', maxStack: 64, color: '#b88b55', blockId: BlockId.OakPlanks, fuelTicks: 15, iconShape: 'cube' },
  oak_leaves: { id: 'oak_leaves', name: 'Leaves', category: 'block', maxStack: 64, color: '#3b8732', blockId: BlockId.OakLeaves, iconShape: 'cube' },
  snow: { id: 'snow', name: 'Snow Block', category: 'block', maxStack: 64, color: '#edf4fa', blockId: BlockId.Snow, iconShape: 'cube' },
  ice: { id: 'ice', name: 'Ice', category: 'block', maxStack: 64, color: '#8fd2f7', blockId: BlockId.Ice, iconShape: 'cube' },
  clay: { id: 'clay', name: 'Clay', category: 'block', maxStack: 64, color: '#99a0b1', blockId: BlockId.Clay, iconShape: 'cube' },
  glass: { id: 'glass', name: 'Glass', category: 'block', maxStack: 64, color: '#cbeeff', blockId: BlockId.Glass, iconShape: 'cube' },
  bricks: { id: 'bricks', name: 'Bricks', category: 'block', maxStack: 64, color: '#a44b3b', blockId: BlockId.Bricks, iconShape: 'cube' },
  bookshelf: { id: 'bookshelf', name: 'Bookshelf', category: 'block', maxStack: 64, color: '#7d4c30', accentColor: '#b88b55', blockId: BlockId.Bookshelf, fuelTicks: 15, iconShape: 'cube' },
  obsidian: { id: 'obsidian', name: 'Obsidian', category: 'block', maxStack: 64, color: '#2b1b42', accentColor: '#7c4dcc', blockId: BlockId.Obsidian, iconShape: 'cube' },
  netherrack: { id: 'netherrack', name: 'Netherrack', category: 'block', maxStack: 64, color: '#6f2a2a', blockId: BlockId.Netherrack, iconShape: 'cube' },
  glowstone: { id: 'glowstone', name: 'Glowstone', category: 'block', maxStack: 64, color: '#ffd268', blockId: BlockId.Glowstone, iconShape: 'cube' },
  soul_sand: { id: 'soul_sand', name: 'Soul Sand', category: 'block', maxStack: 64, color: '#4f3d33', blockId: BlockId.SoulSand, iconShape: 'cube' },
  end_stone: { id: 'end_stone', name: 'End Stone', category: 'block', maxStack: 64, color: '#dbe09f', blockId: BlockId.EndStone, iconShape: 'cube' },
  crafting_table: { id: 'crafting_table', name: 'Crafting Table', category: 'block', maxStack: 64, color: '#996538', accentColor: '#c99656', blockId: BlockId.CraftingTable, fuelTicks: 15, iconShape: 'cube' },
  furnace: { id: 'furnace', name: 'Furnace', category: 'block', maxStack: 64, color: '#575d66', accentColor: '#ff7b29', blockId: BlockId.Furnace, iconShape: 'cube' },
  chest: { id: 'chest', name: 'Chest', category: 'block', maxStack: 64, color: '#a6702d', accentColor: '#f2d16b', blockId: BlockId.Chest, fuelTicks: 15, iconShape: 'cube' },
  torch: { id: 'torch', name: 'Torch', category: 'block', maxStack: 64, color: '#ffc646', accentColor: '#7d532a', blockId: BlockId.Torch, iconShape: 'torch' },
  tnt: { id: 'tnt', name: 'TNT', category: 'block', maxStack: 64, color: '#d9362b', accentColor: '#eee5d3', blockId: BlockId.TNT, iconShape: 'cube' },
  bed: { id: 'bed', name: 'Bed', category: 'block', maxStack: 1, color: '#c83737', accentColor: '#ffffff', blockId: BlockId.Bed, iconShape: 'bed' },
  enchanting_table: { id: 'enchanting_table', name: 'Enchanting Table', category: 'block', maxStack: 1, color: '#261a3b', accentColor: '#4ae8ed', blockId: BlockId.EnchantingTable, iconShape: 'cube' },
  wool: { id: 'wool', name: 'Wool', category: 'block', maxStack: 64, color: '#ebeef2', blockId: BlockId.Wool, iconShape: 'cube' },
  oak_door: { id: 'oak_door', name: 'Oak Door', category: 'block', maxStack: 16, color: '#9c6d3b', blockId: BlockId.DoorClosed, iconShape: 'cube' },
  ladder: { id: 'ladder', name: 'Ladder', category: 'block', maxStack: 64, color: '#b08048', blockId: BlockId.Ladder, iconShape: 'stick' },
  redstone_lamp: { id: 'redstone_lamp', name: 'Redstone Lamp', category: 'block', maxStack: 64, color: '#ffd578', accentColor: '#61442c', blockId: BlockId.RedstoneLampOff, iconShape: 'cube' },
  lever: { id: 'lever', name: 'Lever', category: 'block', maxStack: 64, color: '#7a7d84', accentColor: '#9c7244', blockId: BlockId.LeverOff, iconShape: 'stick' },
  cactus: { id: 'cactus', name: 'Cactus', category: 'block', maxStack: 64, color: '#3b8c3b', blockId: BlockId.Cactus, iconShape: 'cube' },
  flower_red: { id: 'flower_red', name: 'Poppy', category: 'block', maxStack: 64, color: '#e33a3a', blockId: BlockId.FlowerRed, iconShape: 'gem' },
  flower_yellow: { id: 'flower_yellow', name: 'Dandelion', category: 'block', maxStack: 64, color: '#f4d03f', blockId: BlockId.FlowerYellow, iconShape: 'gem' },
  sapling: { id: 'sapling', name: 'Oak Sapling', category: 'block', maxStack: 64, color: '#4fa83c', blockId: BlockId.Sapling, iconShape: 'stick' },
  iron_block: { id: 'iron_block', name: 'Iron Block', category: 'block', maxStack: 64, color: '#d6dce4', blockId: BlockId.IronBlock, iconShape: 'cube' },
  gold_block: { id: 'gold_block', name: 'Gold Block', category: 'block', maxStack: 64, color: '#f6ce3c', blockId: BlockId.GoldBlock, iconShape: 'cube' },
  diamond_block: { id: 'diamond_block', name: 'Diamond Block', category: 'block', maxStack: 64, color: '#4ae8ed', blockId: BlockId.DiamondBlock, iconShape: 'cube' },

  // === MATERIALS ===
  stick: { id: 'stick', name: 'Stick', category: 'material', maxStack: 64, color: '#9c7041', fuelTicks: 5, iconShape: 'stick' },
  coal: { id: 'coal', name: 'Coal', category: 'material', maxStack: 64, color: '#2b2e33', fuelTicks: 80, iconShape: 'gem' },
  raw_iron: { id: 'raw_iron', name: 'Raw Iron', category: 'material', maxStack: 64, color: '#c4987b', iconShape: 'gem' },
  iron_ingot: { id: 'iron_ingot', name: 'Iron Ingot', category: 'material', maxStack: 64, color: '#d8dee6', iconShape: 'ingot' },
  raw_gold: { id: 'raw_gold', name: 'Raw Gold', category: 'material', maxStack: 64, color: '#e8c13c', iconShape: 'gem' },
  gold_ingot: { id: 'gold_ingot', name: 'Gold Ingot', category: 'material', maxStack: 64, color: '#ffd84c', iconShape: 'ingot' },
  diamond: { id: 'diamond', name: 'Diamond', category: 'material', maxStack: 64, color: '#45f0f5', iconShape: 'gem' },
  emerald: { id: 'emerald', name: 'Emerald', category: 'material', maxStack: 64, color: '#2bd965', iconShape: 'gem' },
  lapis: { id: 'lapis', name: 'Lapis Lazuli', category: 'material', maxStack: 64, color: '#2d62e0', iconShape: 'gem' },
  redstone: { id: 'redstone', name: 'Redstone Dust', category: 'block', maxStack: 64, color: '#e62929', blockId: BlockId.RedstoneDust, iconShape: 'dust' },
  quartz: { id: 'quartz', name: 'Nether Quartz', category: 'material', maxStack: 64, color: '#efe9df', iconShape: 'gem' },
  flint: { id: 'flint', name: 'Flint', category: 'material', maxStack: 64, color: '#3b3d42', iconShape: 'gem' },
  leather: { id: 'leather', name: 'Leather', category: 'material', maxStack: 64, color: '#9e5932', iconShape: 'ingot' },
  string: { id: 'string', name: 'String', category: 'material', maxStack: 64, color: '#e2e6eb', iconShape: 'stick' },
  feather: { id: 'feather', name: 'Feather', category: 'material', maxStack: 64, color: '#f2f5f7', iconShape: 'stick' },
  bone: { id: 'bone', name: 'Bone', category: 'material', maxStack: 64, color: '#ede9d8', iconShape: 'stick' },
  bone_meal: { id: 'bone_meal', name: 'Bone Meal', category: 'special', maxStack: 64, color: '#f7f5ed', iconShape: 'dust' },
  gunpowder: { id: 'gunpowder', name: 'Gunpowder', category: 'material', maxStack: 64, color: '#5c6066', iconShape: 'dust' },
  ender_pearl: { id: 'ender_pearl', name: 'Ender Pearl', category: 'special', maxStack: 16, color: '#1b8a7d', accentColor: '#7fffe8', iconShape: 'orb' },
  blaze_rod: { id: 'blaze_rod', name: 'Blaze Rod', category: 'material', maxStack: 64, color: '#ffae24', fuelTicks: 120, iconShape: 'stick' },
  blaze_powder: { id: 'blaze_powder', name: 'Blaze Powder', category: 'material', maxStack: 64, color: '#ff881c', iconShape: 'dust' },
  eye_of_ender: { id: 'eye_of_ender', name: 'Eye of Ender', category: 'special', maxStack: 16, color: '#27c47a', accentColor: '#132620', iconShape: 'orb' },
  wheat_seeds: { id: 'wheat_seeds', name: 'Wheat Seeds', category: 'special', maxStack: 64, color: '#78b041', blockId: BlockId.WheatCrop, iconShape: 'dust' },
  wheat: { id: 'wheat', name: 'Wheat', category: 'material', maxStack: 64, color: '#dec252', iconShape: 'stick' },
  arrow: { id: 'arrow', name: 'Arrow', category: 'material', maxStack: 64, color: '#c4b89b', accentColor: '#8d96a1', iconShape: 'arrow' },
  book: { id: 'book', name: 'Book', category: 'material', maxStack: 64, color: '#7a4424', accentColor: '#e8e0cc', iconShape: 'cube' },

  // === FOOD ===
  apple: { id: 'apple', name: 'Apple', category: 'food', maxStack: 64, color: '#de3535', hungerRestore: 4, saturationRestore: 2.4, iconShape: 'food' },
  golden_apple: { id: 'golden_apple', name: 'Golden Apple', category: 'food', maxStack: 64, color: '#ffda38', hungerRestore: 6, saturationRestore: 9.6, healthRestore: 8, iconShape: 'food' },
  bread: { id: 'bread', name: 'Bread', category: 'food', maxStack: 64, color: '#cc9341', hungerRestore: 5, saturationRestore: 6.0, iconShape: 'food' },
  raw_pork: { id: 'raw_pork', name: 'Raw Porkchop', category: 'food', maxStack: 64, color: '#e68c8c', hungerRestore: 3, saturationRestore: 1.8, iconShape: 'food' },
  cooked_pork: { id: 'cooked_pork', name: 'Cooked Porkchop', category: 'food', maxStack: 64, color: '#b56e40', hungerRestore: 8, saturationRestore: 12.8, iconShape: 'food' },
  raw_beef: { id: 'raw_beef', name: 'Raw Beef', category: 'food', maxStack: 64, color: '#c43f3f', hungerRestore: 3, saturationRestore: 1.8, iconShape: 'food' },
  steak: { id: 'steak', name: 'Cooked Steak', category: 'food', maxStack: 64, color: '#7a3f28', hungerRestore: 8, saturationRestore: 12.8, iconShape: 'food' },
  rotten_flesh: { id: 'rotten_flesh', name: 'Rotten Flesh', category: 'food', maxStack: 64, color: '#705832', hungerRestore: 4, saturationRestore: 0.8, iconShape: 'food' },

  // === TOOLS & WEAPONS ===
  wood_pickaxe: { id: 'wood_pickaxe', name: 'Wooden Pickaxe', category: 'tool', maxStack: 1, color: '#b88b55', toolCategory: 'pickaxe', toolTier: 'wood', durability: 60, attackDamage: 2, miningSpeed: 2.2, iconShape: 'pickaxe' },
  wood_axe: { id: 'wood_axe', name: 'Wooden Axe', category: 'tool', maxStack: 1, color: '#b88b55', toolCategory: 'axe', toolTier: 'wood', durability: 60, attackDamage: 4, miningSpeed: 2.2, iconShape: 'axe' },
  wood_shovel: { id: 'wood_shovel', name: 'Wooden Shovel', category: 'tool', maxStack: 1, color: '#b88b55', toolCategory: 'shovel', toolTier: 'wood', durability: 60, attackDamage: 2, miningSpeed: 2.2, iconShape: 'shovel' },
  wood_sword: { id: 'wood_sword', name: 'Wooden Sword', category: 'weapon', maxStack: 1, color: '#b88b55', toolCategory: 'sword', toolTier: 'wood', durability: 60, attackDamage: 5, miningSpeed: 1.5, iconShape: 'sword' },
  wood_hoe: { id: 'wood_hoe', name: 'Wooden Hoe', category: 'tool', maxStack: 1, color: '#b88b55', toolCategory: 'hoe', toolTier: 'wood', durability: 60, attackDamage: 1, miningSpeed: 1.5, iconShape: 'hoe' },

  stone_pickaxe: { id: 'stone_pickaxe', name: 'Stone Pickaxe', category: 'tool', maxStack: 1, color: '#8c929c', toolCategory: 'pickaxe', toolTier: 'stone', durability: 132, attackDamage: 3, miningSpeed: 4.0, iconShape: 'pickaxe' },
  stone_axe: { id: 'stone_axe', name: 'Stone Axe', category: 'tool', maxStack: 1, color: '#8c929c', toolCategory: 'axe', toolTier: 'stone', durability: 132, attackDamage: 6, miningSpeed: 4.0, iconShape: 'axe' },
  stone_shovel: { id: 'stone_shovel', name: 'Stone Shovel', category: 'tool', maxStack: 1, color: '#8c929c', toolCategory: 'shovel', toolTier: 'stone', durability: 132, attackDamage: 3, miningSpeed: 4.0, iconShape: 'shovel' },
  stone_sword: { id: 'stone_sword', name: 'Stone Sword', category: 'weapon', maxStack: 1, color: '#8c929c', toolCategory: 'sword', toolTier: 'stone', durability: 132, attackDamage: 6, miningSpeed: 1.5, iconShape: 'sword' },
  stone_hoe: { id: 'stone_hoe', name: 'Stone Hoe', category: 'tool', maxStack: 1, color: '#8c929c', toolCategory: 'hoe', toolTier: 'stone', durability: 132, attackDamage: 1, miningSpeed: 1.5, iconShape: 'hoe' },

  iron_pickaxe: { id: 'iron_pickaxe', name: 'Iron Pickaxe', category: 'tool', maxStack: 1, color: '#dde3eb', toolCategory: 'pickaxe', toolTier: 'iron', durability: 251, attackDamage: 4, miningSpeed: 6.2, iconShape: 'pickaxe' },
  iron_axe: { id: 'iron_axe', name: 'Iron Axe', category: 'tool', maxStack: 1, color: '#dde3eb', toolCategory: 'axe', toolTier: 'iron', durability: 251, attackDamage: 7, miningSpeed: 6.2, iconShape: 'axe' },
  iron_shovel: { id: 'iron_shovel', name: 'Iron Shovel', category: 'tool', maxStack: 1, color: '#dde3eb', toolCategory: 'shovel', toolTier: 'iron', durability: 251, attackDamage: 4, miningSpeed: 6.2, iconShape: 'shovel' },
  iron_sword: { id: 'iron_sword', name: 'Iron Sword', category: 'weapon', maxStack: 1, color: '#dde3eb', toolCategory: 'sword', toolTier: 'iron', durability: 251, attackDamage: 7, miningSpeed: 1.5, iconShape: 'sword' },
  iron_hoe: { id: 'iron_hoe', name: 'Iron Hoe', category: 'tool', maxStack: 1, color: '#dde3eb', toolCategory: 'hoe', toolTier: 'iron', durability: 251, attackDamage: 1, miningSpeed: 1.5, iconShape: 'hoe' },

  diamond_pickaxe: { id: 'diamond_pickaxe', name: 'Diamond Pickaxe', category: 'tool', maxStack: 1, color: '#49f0f5', toolCategory: 'pickaxe', toolTier: 'diamond', durability: 1562, attackDamage: 5, miningSpeed: 9.0, iconShape: 'pickaxe' },
  diamond_axe: { id: 'diamond_axe', name: 'Diamond Axe', category: 'tool', maxStack: 1, color: '#49f0f5', toolCategory: 'axe', toolTier: 'diamond', durability: 1562, attackDamage: 9, miningSpeed: 9.0, iconShape: 'axe' },
  diamond_shovel: { id: 'diamond_shovel', name: 'Diamond Shovel', category: 'tool', maxStack: 1, color: '#49f0f5', toolCategory: 'shovel', toolTier: 'diamond', durability: 1562, attackDamage: 5, miningSpeed: 9.0, iconShape: 'shovel' },
  diamond_sword: { id: 'diamond_sword', name: 'Diamond Sword', category: 'weapon', maxStack: 1, color: '#49f0f5', toolCategory: 'sword', toolTier: 'diamond', durability: 1562, attackDamage: 9, miningSpeed: 1.5, iconShape: 'sword' },

  bow: { id: 'bow', name: 'Bow', category: 'weapon', maxStack: 1, color: '#9c7041', accentColor: '#e2e6eb', toolCategory: 'bow', toolTier: 'wood', durability: 384, attackDamage: 8, iconShape: 'bow' },
  shield: { id: 'shield', name: 'Shield', category: 'armor', maxStack: 1, color: '#9c7041', accentColor: '#c4cdd6', toolCategory: 'shield', toolTier: 'iron', durability: 336, iconShape: 'shield' },
  flint_and_steel: { id: 'flint_and_steel', name: 'Flint & Steel', category: 'tool', maxStack: 1, color: '#b4bcc7', accentColor: '#ff8a24', toolCategory: 'flint_steel', toolTier: 'iron', durability: 64, iconShape: 'gem' },
  bucket: { id: 'bucket', name: 'Empty Bucket', category: 'tool', maxStack: 16, color: '#c4ccd6', toolCategory: 'bucket', toolTier: 'iron', iconShape: 'bucket' },
  water_bucket: { id: 'water_bucket', name: 'Water Bucket', category: 'tool', maxStack: 1, color: '#3b8ee8', accentColor: '#c4ccd6', toolCategory: 'bucket', toolTier: 'iron', iconShape: 'bucket' },
  lava_bucket: { id: 'lava_bucket', name: 'Lava Bucket', category: 'tool', maxStack: 1, color: '#f5691c', accentColor: '#c4ccd6', toolCategory: 'bucket', toolTier: 'iron', fuelTicks: 400, iconShape: 'bucket' },

  // === ARMOR ===
  leather_helmet: { id: 'leather_helmet', name: 'Leather Cap', category: 'armor', maxStack: 1, color: '#9e5932', armorSlot: 'helmet', armorPoints: 1, durability: 55, iconShape: 'armor' },
  leather_chest: { id: 'leather_chest', name: 'Leather Tunic', category: 'armor', maxStack: 1, color: '#9e5932', armorSlot: 'chestplate', armorPoints: 3, durability: 80, iconShape: 'armor' },
  leather_legs: { id: 'leather_legs', name: 'Leather Pants', category: 'armor', maxStack: 1, color: '#9e5932', armorSlot: 'leggings', armorPoints: 2, durability: 75, iconShape: 'armor' },
  leather_boots: { id: 'leather_boots', name: 'Leather Boots', category: 'armor', maxStack: 1, color: '#9e5932', armorSlot: 'boots', armorPoints: 1, durability: 65, iconShape: 'armor' },

  iron_helmet: { id: 'iron_helmet', name: 'Iron Helmet', category: 'armor', maxStack: 1, color: '#d8dee6', armorSlot: 'helmet', armorPoints: 2, durability: 165, iconShape: 'armor' },
  iron_chest: { id: 'iron_chest', name: 'Iron Chestplate', category: 'armor', maxStack: 1, color: '#d8dee6', armorSlot: 'chestplate', armorPoints: 6, durability: 240, iconShape: 'armor' },
  iron_legs: { id: 'iron_legs', name: 'Iron Leggings', category: 'armor', maxStack: 1, color: '#d8dee6', armorSlot: 'leggings', armorPoints: 5, durability: 225, iconShape: 'armor' },
  iron_boots: { id: 'iron_boots', name: 'Iron Boots', category: 'armor', maxStack: 1, color: '#d8dee6', armorSlot: 'boots', armorPoints: 2, durability: 195, iconShape: 'armor' },

  diamond_helmet: { id: 'diamond_helmet', name: 'Diamond Helmet', category: 'armor', maxStack: 1, color: '#49f0f5', armorSlot: 'helmet', armorPoints: 3, durability: 363, iconShape: 'armor' },
  diamond_chest: { id: 'diamond_chest', name: 'Diamond Chestplate', category: 'armor', maxStack: 1, color: '#49f0f5', armorSlot: 'chestplate', armorPoints: 8, durability: 528, iconShape: 'armor' },
  diamond_legs: { id: 'diamond_legs', name: 'Diamond Leggings', category: 'armor', maxStack: 1, color: '#49f0f5', armorSlot: 'leggings', armorPoints: 6, durability: 495, iconShape: 'armor' },
  diamond_boots: { id: 'diamond_boots', name: 'Diamond Boots', category: 'armor', maxStack: 1, color: '#49f0f5', armorSlot: 'boots', armorPoints: 3, durability: 429, iconShape: 'armor' },
};

export function getItemDef(itemId: string): ItemDefinition | undefined {
  return ITEMS[itemId];
}

export function createItemStack(itemId: string, count = 1): ItemStack {
  const def = ITEMS[itemId];
  const stack: ItemStack = { itemId, count: Math.max(1, count) };
  if (def?.durability) {
    stack.durability = def.durability;
    stack.maxDurability = def.durability;
  }
  return stack;
}

export const CRAFTING_RECIPES: CraftingRecipe[] = [
  // Essentials (2x2 pocket grid)
  { id: 'planks', resultItemId: 'oak_planks', resultCount: 4, requiresTable: false, ingredients: [{ itemId: 'oak_log', count: 1 }], category: 'essentials' },
  { id: 'sticks', resultItemId: 'stick', resultCount: 4, requiresTable: false, ingredients: [{ itemId: 'oak_planks', count: 2 }], category: 'essentials' },
  { id: 'crafting_table', resultItemId: 'crafting_table', resultCount: 1, requiresTable: false, ingredients: [{ itemId: 'oak_planks', count: 4 }], category: 'essentials' },
  { id: 'torch', resultItemId: 'torch', resultCount: 4, requiresTable: false, ingredients: [{ itemId: 'coal', count: 1 }, { itemId: 'stick', count: 1 }], category: 'essentials' },
  { id: 'bone_meal', resultItemId: 'bone_meal', resultCount: 3, requiresTable: false, ingredients: [{ itemId: 'bone', count: 1 }], category: 'essentials' },
  { id: 'blaze_powder', resultItemId: 'blaze_powder', resultCount: 2, requiresTable: false, ingredients: [{ itemId: 'blaze_rod', count: 1 }], category: 'endgame' },
  { id: 'eye_of_ender', resultItemId: 'eye_of_ender', resultCount: 1, requiresTable: false, ingredients: [{ itemId: 'ender_pearl', count: 1 }, { itemId: 'blaze_powder', count: 1 }], category: 'endgame' },
  { id: 'flint_and_steel', resultItemId: 'flint_and_steel', resultCount: 1, requiresTable: false, ingredients: [{ itemId: 'iron_ingot', count: 1 }, { itemId: 'flint', count: 1 }], category: 'essentials' },

  // Stations & Storage (3x3)
  { id: 'furnace', resultItemId: 'furnace', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'cobblestone', count: 8 }], category: 'essentials' },
  { id: 'chest', resultItemId: 'chest', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'oak_planks', count: 8 }], category: 'essentials' },
  { id: 'bed', resultItemId: 'bed', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'wool', count: 3 }, { itemId: 'oak_planks', count: 3 }], category: 'essentials' },
  { id: 'book', resultItemId: 'book', resultCount: 1, requiresTable: false, ingredients: [{ itemId: 'leather', count: 1 }, { itemId: 'wheat', count: 2 }], category: 'essentials' },
  { id: 'bookshelf', resultItemId: 'bookshelf', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'oak_planks', count: 6 }, { itemId: 'book', count: 3 }], category: 'building' },
  { id: 'enchanting_table', resultItemId: 'enchanting_table', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'obsidian', count: 4 }, { itemId: 'diamond', count: 2 }, { itemId: 'book', count: 1 }], category: 'endgame' },

  // Wood Tools
  { id: 'wood_pickaxe', resultItemId: 'wood_pickaxe', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'oak_planks', count: 3 }, { itemId: 'stick', count: 2 }], category: 'tools' },
  { id: 'wood_axe', resultItemId: 'wood_axe', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'oak_planks', count: 3 }, { itemId: 'stick', count: 2 }], category: 'tools' },
  { id: 'wood_shovel', resultItemId: 'wood_shovel', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'oak_planks', count: 1 }, { itemId: 'stick', count: 2 }], category: 'tools' },
  { id: 'wood_sword', resultItemId: 'wood_sword', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'oak_planks', count: 2 }, { itemId: 'stick', count: 1 }], category: 'tools' },
  { id: 'wood_hoe', resultItemId: 'wood_hoe', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'oak_planks', count: 2 }, { itemId: 'stick', count: 2 }], category: 'tools' },

  // Stone Tools
  { id: 'stone_pickaxe', resultItemId: 'stone_pickaxe', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'cobblestone', count: 3 }, { itemId: 'stick', count: 2 }], category: 'tools' },
  { id: 'stone_axe', resultItemId: 'stone_axe', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'cobblestone', count: 3 }, { itemId: 'stick', count: 2 }], category: 'tools' },
  { id: 'stone_shovel', resultItemId: 'stone_shovel', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'cobblestone', count: 1 }, { itemId: 'stick', count: 2 }], category: 'tools' },
  { id: 'stone_sword', resultItemId: 'stone_sword', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'cobblestone', count: 2 }, { itemId: 'stick', count: 1 }], category: 'tools' },
  { id: 'stone_hoe', resultItemId: 'stone_hoe', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'cobblestone', count: 2 }, { itemId: 'stick', count: 2 }], category: 'tools' },

  // Iron Tools
  { id: 'iron_pickaxe', resultItemId: 'iron_pickaxe', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'iron_ingot', count: 3 }, { itemId: 'stick', count: 2 }], category: 'tools' },
  { id: 'iron_axe', resultItemId: 'iron_axe', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'iron_ingot', count: 3 }, { itemId: 'stick', count: 2 }], category: 'tools' },
  { id: 'iron_shovel', resultItemId: 'iron_shovel', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'iron_ingot', count: 1 }, { itemId: 'stick', count: 2 }], category: 'tools' },
  { id: 'iron_sword', resultItemId: 'iron_sword', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'iron_ingot', count: 2 }, { itemId: 'stick', count: 1 }], category: 'tools' },
  { id: 'iron_hoe', resultItemId: 'iron_hoe', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'iron_ingot', count: 2 }, { itemId: 'stick', count: 2 }], category: 'tools' },
  { id: 'bucket', resultItemId: 'bucket', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'iron_ingot', count: 3 }], category: 'tools' },
  { id: 'shield', resultItemId: 'shield', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'oak_planks', count: 6 }, { itemId: 'iron_ingot', count: 1 }], category: 'tools' },

  // Diamond Tools
  { id: 'diamond_pickaxe', resultItemId: 'diamond_pickaxe', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'diamond', count: 3 }, { itemId: 'stick', count: 2 }], category: 'tools' },
  { id: 'diamond_axe', resultItemId: 'diamond_axe', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'diamond', count: 3 }, { itemId: 'stick', count: 2 }], category: 'tools' },
  { id: 'diamond_shovel', resultItemId: 'diamond_shovel', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'diamond', count: 1 }, { itemId: 'stick', count: 2 }], category: 'tools' },
  { id: 'diamond_sword', resultItemId: 'diamond_sword', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'diamond', count: 2 }, { itemId: 'stick', count: 1 }], category: 'tools' },

  // Archery
  { id: 'bow', resultItemId: 'bow', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'stick', count: 3 }, { itemId: 'string', count: 3 }], category: 'tools' },
  { id: 'arrow', resultItemId: 'arrow', resultCount: 4, requiresTable: true, ingredients: [{ itemId: 'flint', count: 1 }, { itemId: 'stick', count: 1 }, { itemId: 'feather', count: 1 }], category: 'tools' },

  // Armor
  { id: 'leather_helmet', resultItemId: 'leather_helmet', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'leather', count: 5 }], category: 'armor' },
  { id: 'leather_chest', resultItemId: 'leather_chest', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'leather', count: 8 }], category: 'armor' },
  { id: 'leather_legs', resultItemId: 'leather_legs', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'leather', count: 7 }], category: 'armor' },
  { id: 'leather_boots', resultItemId: 'leather_boots', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'leather', count: 4 }], category: 'armor' },

  { id: 'iron_helmet', resultItemId: 'iron_helmet', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'iron_ingot', count: 5 }], category: 'armor' },
  { id: 'iron_chest', resultItemId: 'iron_chest', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'iron_ingot', count: 8 }], category: 'armor' },
  { id: 'iron_legs', resultItemId: 'iron_legs', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'iron_ingot', count: 7 }], category: 'armor' },
  { id: 'iron_boots', resultItemId: 'iron_boots', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'iron_ingot', count: 4 }], category: 'armor' },

  { id: 'diamond_helmet', resultItemId: 'diamond_helmet', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'diamond', count: 5 }], category: 'armor' },
  { id: 'diamond_chest', resultItemId: 'diamond_chest', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'diamond', count: 8 }], category: 'armor' },
  { id: 'diamond_legs', resultItemId: 'diamond_legs', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'diamond', count: 7 }], category: 'armor' },
  { id: 'diamond_boots', resultItemId: 'diamond_boots', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'diamond', count: 4 }], category: 'armor' },

  // Food
  { id: 'bread', resultItemId: 'bread', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'wheat', count: 3 }], category: 'food' },
  { id: 'golden_apple', resultItemId: 'golden_apple', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'apple', count: 1 }, { itemId: 'gold_ingot', count: 4 }], category: 'food' },

  // Building & Redstone
  { id: 'oak_door', resultItemId: 'oak_door', resultCount: 3, requiresTable: true, ingredients: [{ itemId: 'oak_planks', count: 6 }], category: 'building' },
  { id: 'ladder', resultItemId: 'ladder', resultCount: 3, requiresTable: true, ingredients: [{ itemId: 'stick', count: 7 }], category: 'building' },
  { id: 'sandstone', resultItemId: 'sandstone', resultCount: 1, requiresTable: false, ingredients: [{ itemId: 'sand', count: 4 }], category: 'building' },
  { id: 'bricks', resultItemId: 'bricks', resultCount: 4, requiresTable: true, ingredients: [{ itemId: 'clay', count: 4 }], category: 'building' },
  { id: 'tnt', resultItemId: 'tnt', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'gunpowder', count: 5 }, { itemId: 'sand', count: 4 }], category: 'redstone' },
  { id: 'lever', resultItemId: 'lever', resultCount: 1, requiresTable: false, ingredients: [{ itemId: 'cobblestone', count: 1 }, { itemId: 'stick', count: 1 }], category: 'redstone' },
  { id: 'redstone_lamp', resultItemId: 'redstone_lamp', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'glowstone', count: 1 }, { itemId: 'redstone', count: 4 }], category: 'redstone' },
  { id: 'iron_block', resultItemId: 'iron_block', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'iron_ingot', count: 9 }], category: 'building' },
  { id: 'gold_block', resultItemId: 'gold_block', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'gold_ingot', count: 9 }], category: 'building' },
  { id: 'diamond_block', resultItemId: 'diamond_block', resultCount: 1, requiresTable: true, ingredients: [{ itemId: 'diamond', count: 9 }], category: 'building' },
];

export const SMELTING_RECIPES: SmeltingRecipe[] = [
  { inputItemId: 'raw_iron', outputItemId: 'iron_ingot', xp: 4, cookTime: 6 },
  { inputItemId: 'raw_gold', outputItemId: 'gold_ingot', xp: 6, cookTime: 6 },
  { inputItemId: 'sand', outputItemId: 'glass', xp: 2, cookTime: 4 },
  { inputItemId: 'cobblestone', outputItemId: 'stone', xp: 2, cookTime: 5 },
  { inputItemId: 'oak_log', outputItemId: 'coal', xp: 2, cookTime: 5 },
  { inputItemId: 'raw_pork', outputItemId: 'cooked_pork', xp: 3, cookTime: 5 },
  { inputItemId: 'raw_beef', outputItemId: 'steak', xp: 3, cookTime: 5 },
  { inputItemId: 'clay', outputItemId: 'bricks', xp: 3, cookTime: 5 },
];

export function getSmeltingRecipe(inputItemId: string): SmeltingRecipe | undefined {
  return SMELTING_RECIPES.find((r) => r.inputItemId === inputItemId);
}

export interface EnchantmentOffer {
  id: string;
  label: string;
  enchantment: Enchantment;
  levelCost: number;
  lapisCost: number;
}

export function getEnchantmentOffersForItem(stack: ItemStack | null): EnchantmentOffer[] {
  if (!stack) return [];
  const def = ITEMS[stack.itemId];
  if (!def) return [];
  if (def.category === 'weapon' || def.toolCategory === 'sword' || def.toolCategory === 'bow') {
    return [
      { id: 'sharp1', label: 'Sharpness I', enchantment: { type: 'sharpness', level: 1 }, levelCost: 2, lapisCost: 1 },
      { id: 'fire1', label: 'Fire Aspect I', enchantment: { type: 'fire_aspect', level: 1 }, levelCost: 5, lapisCost: 2 },
      { id: 'sharp3', label: 'Sharpness III', enchantment: { type: 'sharpness', level: 3 }, levelCost: 10, lapisCost: 3 },
    ];
  }
  if (def.category === 'tool' && def.durability) {
    return [
      { id: 'eff1', label: 'Efficiency I', enchantment: { type: 'efficiency', level: 1 }, levelCost: 2, lapisCost: 1 },
      { id: 'unb2', label: 'Unbreaking II', enchantment: { type: 'unbreaking', level: 2 }, levelCost: 5, lapisCost: 2 },
      { id: 'fort2', label: 'Fortune II', enchantment: { type: 'fortune', level: 2 }, levelCost: 10, lapisCost: 3 },
    ];
  }
  if (def.category === 'armor' && def.armorSlot) {
    return [
      { id: 'prot1', label: 'Protection I', enchantment: { type: 'protection', level: 1 }, levelCost: 2, lapisCost: 1 },
      { id: 'unb2', label: 'Unbreaking II', enchantment: { type: 'unbreaking', level: 2 }, levelCost: 5, lapisCost: 2 },
      { id: 'prot3', label: 'Protection III', enchantment: { type: 'protection', level: 3 }, levelCost: 10, lapisCost: 3 },
    ];
  }
  return [];
}

export function getEnchantmentLevel(stack: ItemStack | null | undefined, type: EnchantmentType): number {
  if (!stack?.enchantments) return 0;
  let max = 0;
  for (const e of stack.enchantments) {
    if (e.type === type && e.level > max) max = e.level;
  }
  return max;
}

export const ADVANCEMENTS: AdvancementDef[] = [
  { id: 'getting_wood', title: 'Getting Wood', description: 'Chop down a tree to gather Wood Logs', tier: 'early' },
  { id: 'benchmarking', title: 'Benchmarking', description: 'Craft a Crafting Table from planks', tier: 'early' },
  { id: 'stone_age', title: 'Stone Age', description: 'Mine Cobblestone with a pickaxe', tier: 'early' },
  { id: 'hot_topic', title: 'Hot Topic', description: 'Craft a Furnace to smelt ores & food', tier: 'early' },
  { id: 'acquire_hardware', title: 'Acquire Hardware', description: 'Smelt Raw Iron into an Iron Ingot', tier: 'mid' },
  { id: 'suit_up', title: 'Suit Up', description: 'Equip a piece of Iron or Diamond Armor', tier: 'mid' },
  { id: 'sweet_dreams', title: 'Sweet Dreams', description: 'Sleep in a Bed to set your respawn point', tier: 'mid' },
  { id: 'monster_hunter', title: 'Monster Hunter', description: 'Defeat a hostile mob in combat', tier: 'mid' },
  { id: 'diamonds', title: 'Diamonds!', description: 'Mine Diamond Ore deep underground', tier: 'late' },
  { id: 'enchanter', title: 'Enchanter', description: 'Enchant an item at an Enchanting Table', tier: 'late' },
  { id: 'into_the_nether', title: 'We Need to Go Deeper', description: 'Enter the Nether through an Obsidian Portal', tier: 'late' },
  { id: 'into_fire', title: 'Into Fire', description: 'Collect a Blaze Rod in the Nether', tier: 'late' },
  { id: 'the_end', title: 'The End?', description: 'Travel to The End using an Eye of Ender', tier: 'endgame' },
  { id: 'free_the_end', title: 'Free the End', description: 'Slay the Ender Dragon boss', tier: 'endgame' },
];
