/**
 * Core types, Block IDs, Item IDs, Biomes, Dimensions, Enchantments, and Save Schema
 * for VOXL 10cm Voxel Survival.
 */

export const VOXEL_SIZE = 0.1; // True 10cm micro-voxel unit (10 voxels = 1 meter)
export const CHUNK_SIZE_X = 32; // 3.2m wide
export const CHUNK_SIZE_Y = 96; // 9.6m tall
export const CHUNK_SIZE_Z = 32; // 3.2m deep
export const SEA_LEVEL = 24; // 2.4m sea level

export enum DimensionId {
  Overworld = 'overworld',
  Nether = 'nether',
  End = 'end',
}

export enum BiomeId {
  Plains = 0,
  Forest = 1,
  Desert = 2,
  Taiga = 3,
  Mountains = 4,
  Swamp = 5,
  NetherWastes = 6,
  TheEnd = 7,
}

export enum BlockId {
  Air = 0,
  Grass = 1,
  Dirt = 2,
  Stone = 3,
  Cobblestone = 4,
  Bedrock = 5,
  Sand = 6,
  Sandstone = 7,
  Gravel = 8,
  Water = 9,
  Lava = 10,
  OakLog = 11,
  OakLeaves = 12,
  OakPlanks = 13,
  BirchLog = 14,
  SpruceLog = 15,
  SpruceLeaves = 16,
  Snow = 17,
  Ice = 18,
  Clay = 19,
  CoalOre = 20,
  IronOre = 21,
  GoldOre = 22,
  DiamondOre = 23,
  RedstoneOre = 24,
  LapisOre = 25,
  EmeraldOre = 26,
  Glass = 27,
  Bricks = 28,
  Bookshelf = 29,
  Obsidian = 30,
  Netherrack = 31,
  Glowstone = 32,
  SoulSand = 33,
  NetherQuartzOre = 34,
  EndStone = 35,
  CraftingTable = 36,
  Furnace = 37,
  Chest = 38,
  Torch = 39,
  TNT = 40,
  Bed = 41,
  EnchantingTable = 42,
  Farmland = 43,
  WheatCrop = 44,
  Cactus = 45,
  FlowerRed = 46,
  FlowerYellow = 47,
  TallGrass = 48,
  Wool = 49,
  DoorClosed = 50,
  DoorOpen = 51,
  RedstoneDust = 52,
  RedstoneLampOff = 53,
  RedstoneLampOn = 54,
  LeverOff = 55,
  LeverOn = 56,
  NetherPortal = 57,
  EndPortal = 58,
  Ladder = 59,
  IronBlock = 60,
  DiamondBlock = 61,
  GoldBlock = 62,
  MossyCobble = 63,
  Sapling = 64,
}

export type ToolCategory = 'none' | 'pickaxe' | 'axe' | 'shovel' | 'sword' | 'hoe' | 'shears' | 'bow' | 'shield' | 'flint_steel' | 'bucket';
export type ToolTier = 'none' | 'wood' | 'stone' | 'iron' | 'gold' | 'diamond';
export type ArmorSlotType = 'helmet' | 'chestplate' | 'leggings' | 'boots';

export type EnchantmentType =
  | 'sharpness'
  | 'efficiency'
  | 'protection'
  | 'unbreaking'
  | 'fortune'
  | 'fire_aspect';

export interface Enchantment {
  type: EnchantmentType;
  level: number; // 1..3
}

export interface ItemStack {
  itemId: string;
  count: number;
  durability?: number;
  maxDurability?: number;
  enchantments?: Enchantment[];
}

export interface ItemDefinition {
  id: string;
  name: string;
  category: 'block' | 'tool' | 'weapon' | 'armor' | 'food' | 'material' | 'special';
  maxStack: number;
  color: string;
  accentColor?: string;
  blockId?: BlockId;
  toolCategory?: ToolCategory;
  toolTier?: ToolTier;
  durability?: number;
  attackDamage?: number;
  miningSpeed?: number;
  armorSlot?: ArmorSlotType;
  armorPoints?: number;
  hungerRestore?: number;
  saturationRestore?: number;
  healthRestore?: number;
  fuelTicks?: number; // Seconds of furnace burn time
  iconShape?: 'cube' | 'pickaxe' | 'axe' | 'shovel' | 'sword' | 'hoe' | 'ingot' | 'gem' | 'food' | 'armor' | 'bow' | 'arrow' | 'stick' | 'dust' | 'bucket' | 'orb' | 'torch' | 'bed' | 'shield';
}

export interface CraftingRecipe {
  id: string;
  resultItemId: string;
  resultCount: number;
  requiresTable: boolean; // true = needs 3x3 Crafting Table, false = works in 2x2 pocket grid
  ingredients: Array<{ itemId: string; count: number }>;
  /** Optional 2D pattern for grid matching (rows of itemIds or null) */
  pattern?: (string | null)[][];
  category: 'essentials' | 'tools' | 'armor' | 'building' | 'food' | 'redstone' | 'endgame';
}

export interface SmeltingRecipe {
  inputItemId: string;
  outputItemId: string;
  xp: number;
  cookTime: number; // seconds
}

export interface FurnaceState {
  key: string; // "dim:x,y,z"
  input: ItemStack | null;
  fuel: ItemStack | null;
  output: ItemStack | null;
  burnTime: number;
  maxBurnTime: number;
  cookProgress: number;
  cookTotal: number;
}

export interface ChestState {
  key: string; // "dim:x,y,z"
  slots: (ItemStack | null)[]; // 27 slots
}

export type MobKind =
  | 'pig'
  | 'cow'
  | 'sheep'
  | 'chicken'
  | 'zombie'
  | 'skeleton'
  | 'creeper'
  | 'spider'
  | 'enderman'
  | 'blaze'
  | 'ender_dragon';

export type WeatherKind = 'clear' | 'rain' | 'thunder';
export type GameMode = 'survival' | 'creative';
export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';
export type ActiveModalType =
  | 'none'
  | 'inventory'
  | 'crafting_table'
  | 'furnace'
  | 'chest'
  | 'enchanting'
  | 'guide';

export interface AdvancementDef {
  id: string;
  title: string;
  description: string;
  tier: 'early' | 'mid' | 'late' | 'endgame';
}

export interface PlayerStats {
  daysSurvived: number;
  blocksMined: number;
  blocksPlaced: number;
  mobsSlain: number;
  itemsCrafted: number;
  distanceWalked: number;
  dragonDefeated: boolean;
  playTimeSeconds: number;
}

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  health: number;
  maxHealth: number;
  hunger: number;
  maxHunger: number;
  saturation: number;
  oxygen: number;
  maxOxygen: number;
  xp: number;
  xpLevel: number;
  onGround: boolean;
  inWater: boolean;
  inLava: boolean;
  isSprinting: boolean;
  isCrouching: boolean;
  isBlocking: boolean;
  isFlying: boolean;
  fallStartY: number | null;
  fireTicks: number;
  hurtCooldown: number;
  dimension: DimensionId;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  spawnDim: DimensionId;
}

export interface WorldSaveData {
  version: number;
  savedAt: number;
  seed: number;
  gameMode: GameMode;
  worldTime: number; // 0..1 day cycle (accumulates days)
  dayCount: number;
  weather: WeatherKind;
  player: PlayerState;
  inventory: (ItemStack | null)[]; // 36 slots (0-8 hotbar, 9-35 backpack)
  armor: {
    helmet: ItemStack | null;
    chestplate: ItemStack | null;
    leggings: ItemStack | null;
    boots: ItemStack | null;
  };
  offhand: ItemStack | null;
  selectedHotbar: number;
  brushSize: 1 | 3 | 5;
  deltas: Record<string, Array<[number, number, number, number]>>; // dim -> [wx, wy, wz, blockId][]
  furnaces: FurnaceState[];
  chests: ChestState[];
  advancements: string[];
  stats: PlayerStats;
}
