import test from 'node:test';
import assert from 'node:assert/strict';
import { TerrainGenerator } from './terrainGen';
import {
  addItemToSlots,
  canCraftRecipe,
  canHarvestBlock,
  computeBreakTimeSeconds,
  countItemInSlots,
  craftRecipe,
  createEmptyInventory,
  damageItemDurability,
  equipArmorFromSlot,
  getTotalArmorPoints,
  tickFurnace,
} from './inventory';
import { CRAFTING_RECIPES, createItemStack } from './recipes';
import {
  collidesWithWorld,
  computeFallDamage,
  computeMitigatedDamage,
  grantPlayerXp,
  PLAYER_HALF_WIDTH,
  PLAYER_HEIGHT,
  stepPlayerPhysics,
  stepSurvivalVitals,
  xpRequiredForLevel,
} from './physics';
import { BlockId, DimensionId, VOXEL_SIZE, type FurnaceState, type PlayerState } from './types';

function makeTestPlayer(x = 0.25, y = 10, z = 0.25): PlayerState {
  return {
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    health: 20,
    maxHealth: 20,
    hunger: 20,
    maxHunger: 20,
    saturation: 5,
    oxygen: 10,
    maxOxygen: 10,
    xp: 0,
    xpLevel: 0,
    onGround: true,
    inWater: false,
    inLava: false,
    isSprinting: false,
    isCrouching: false,
    isBlocking: false,
    isFlying: false,
    fallStartY: null,
    fireTicks: 0,
    hurtCooldown: 0,
    dimension: DimensionId.Overworld,
    spawnX: x,
    spawnY: y,
    spawnZ: z,
    spawnDim: DimensionId.Overworld,
  };
}

test('TerrainGenerator produces deterministic chunks across Overworld, Nether, and End', () => {
  const g1 = new TerrainGenerator(12345);
  const g2 = new TerrainGenerator(12345);
  const c1 = g1.generateChunk(0, 0, DimensionId.Overworld);
  const c2 = g2.generateChunk(0, 0, DimensionId.Overworld);
  assert.deepEqual(c1.voxels, c2.voxels);

  // Bedrock at y=0
  assert.equal(c1.voxels[0], BlockId.Bedrock);

  // Nether has Netherrack and Bedrock ceiling
  const nether = g1.generateChunk(0, 0, DimensionId.Nether);
  let hasNetherrack = false;
  for (let i = 0; i < nether.voxels.length; i++) {
    if (nether.voxels[i] === BlockId.Netherrack) {
      hasNetherrack = true;
      break;
    }
  }
  assert.equal(hasNetherrack, true);

  // End has EndStone and central EndPortal
  const endChunk = g1.generateChunk(0, 0, DimensionId.End);
  let hasEndStone = false;
  for (let i = 0; i < endChunk.voxels.length; i++) {
    if (endChunk.voxels[i] === BlockId.EndStone) {
      hasEndStone = true;
      break;
    }
  }
  assert.equal(hasEndStone, true);
});

test('Inventory stacking, 2x2 pocket vs 3x3 table crafting, and armor equipping work end-to-end', () => {
  const inv = createEmptyInventory();
  assert.equal(addItemToSlots(inv.slots, 'oak_log', 4), 0);
  assert.equal(countItemInSlots(inv.slots, 'oak_log'), 4);

  const planksRecipe = CRAFTING_RECIPES.find((r) => r.id === 'planks')!;
  const tableRecipe = CRAFTING_RECIPES.find((r) => r.id === 'crafting_table')!;
  const pickRecipe = CRAFTING_RECIPES.find((r) => r.id === 'wood_pickaxe')!;

  // Craft planks & crafting table in pocket (no table required)
  assert.equal(craftRecipe(inv.slots, planksRecipe, false), true);
  assert.equal(countItemInSlots(inv.slots, 'oak_planks'), 4);
  assert.equal(craftRecipe(inv.slots, tableRecipe, false), true);
  assert.equal(countItemInSlots(inv.slots, 'crafting_table'), 1);

  // Wooden pickaxe requires 3x3 crafting table
  addItemToSlots(inv.slots, 'oak_planks', 3);
  addItemToSlots(inv.slots, 'stick', 2);
  assert.equal(canCraftRecipe(inv.slots, pickRecipe, false), false);
  assert.equal(craftRecipe(inv.slots, pickRecipe, true), true);
  assert.equal(countItemInSlots(inv.slots, 'wood_pickaxe'), 1);

  // Equip armor and verify armor points
  addItemToSlots(inv.slots, 'iron_chest', 1);
  const chestSlot = inv.slots.findIndex((s) => s?.itemId === 'iron_chest');
  assert.ok(chestSlot >= 0);
  assert.equal(equipArmorFromSlot(inv, chestSlot), true);
  assert.equal(getTotalArmorPoints(inv), 6);
});

test('Tool tier gating, mining speed, durability, and Furnace smelting behave accurately', () => {
  const woodPick = createItemStack('wood_pickaxe', 1);
  const ironPick = createItemStack('iron_pickaxe', 1);
  const diamondPick = createItemStack('diamond_pickaxe', 1);

  assert.equal(canHarvestBlock(BlockId.DiamondOre, woodPick), false);
  assert.equal(canHarvestBlock(BlockId.DiamondOre, ironPick), true);
  assert.equal(canHarvestBlock(BlockId.Obsidian, ironPick), false);
  assert.equal(canHarvestBlock(BlockId.Obsidian, diamondPick), true);

  const handStone = computeBreakTimeSeconds(BlockId.Stone, null);
  const pickStone = computeBreakTimeSeconds(BlockId.Stone, ironPick);
  assert.ok(pickStone < handStone * 0.25);

  const fragileTool = createItemStack('wood_pickaxe', 1);
  fragileTool.durability = 1;
  assert.equal(damageItemDurability(fragileTool, 1, () => 0.5), true);

  // Furnace smelts Raw Iron into Iron Ingot using Coal
  const furnace: FurnaceState = {
    key: 'overworld:0,10,0',
    input: createItemStack('raw_iron', 2),
    fuel: createItemStack('coal', 1),
    output: null,
    burnTime: 0,
    maxBurnTime: 1,
    cookProgress: 0,
    cookTotal: 6,
  };
  let totalXp = 0;
  for (let i = 0; i < 70; i++) {
    totalXp += tickFurnace(furnace, 0.1);
  }
  assert.equal(furnace.output?.itemId, 'iron_ingot');
  assert.equal(furnace.output?.count, 1);
  assert.ok(totalXp > 0);
});

test('Physics collision, 10cm multi-voxel auto-step, fall damage, armor mitigation, vitals, and XP leveling', () => {
  // Flat floor at vy = 29 (top surface at y = 30 * 0.1 = 3.0m), with a 30cm (3x 10cm voxel) step at vz <= -6
  const getVoxel = (_wx: number, wy: number, wz: number): number => {
    if (wy <= 29) return BlockId.Stone;
    if (wy <= 32 && wz <= -6) return BlockId.Grass;
    return BlockId.Air;
  };

  const p = makeTestPlayer(0.25, 30 * VOXEL_SIZE, -0.1);
  assert.equal(collidesWithWorld(p.x, p.y, p.z, PLAYER_HALF_WIDTH, PLAYER_HEIGHT, getVoxel), false);

  // Walk forward (-Z) onto the 30cm (3x 10cm) step; auto-step lifts player cleanly to y = 33 * VOXEL_SIZE (3.3m)
  for (let i = 0; i < 20; i++) {
    stepPlayerPhysics(
      p,
      { forward: 1, strafe: 0, jumpHeld: false, jumpJustPressed: false, sprint: false, crouch: false },
      0.03,
      getVoxel,
    );
  }
  assert.ok(p.z < -0.9, 'Player moved across 30cm (3x 10cm) step');
  assert.ok(p.y >= 33 * VOXEL_SIZE - 0.01, 'Player auto-stepped up 30cm (3x 10cm) voxel ledge');

  // Fall damage & armor mitigation
  assert.equal(computeFallDamage(2.5), 0);
  assert.ok(computeFallDamage(8.0) >= 7);
  const fullDmg = computeMitigatedDamage(10, 0, 0, false);
  const armoredShieldDmg = computeMitigatedDamage(10, 15, 4, true);
  assert.ok(armoredShieldDmg < fullDmg * 0.2);

  // Vitals regeneration & XP leveling
  p.health = 14;
  p.hunger = 20;
  stepSurvivalVitals(p, 2.0, 0, false);
  assert.ok(p.health > 14);

  const needed = xpRequiredForLevel(0);
  assert.equal(grantPlayerXp(p, needed + 1), true);
  assert.equal(p.xpLevel, 1);
});
