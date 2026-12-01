import { getBlockSpec, TIER_RANK } from './blocks';
import { createItemStack, getEnchantmentLevel, getItemDef, getSmeltingRecipe } from './recipes';
import type {
  ArmorSlotType,
  BlockId,
  CraftingRecipe,
  FurnaceState,
  ItemStack,
} from './types';

export interface InventoryContainer {
  slots: (ItemStack | null)[]; // 36 slots (0..8 hotbar, 9..35 backpack)
  armor: {
    helmet: ItemStack | null;
    chestplate: ItemStack | null;
    leggings: ItemStack | null;
    boots: ItemStack | null;
  };
  offhand: ItemStack | null;
}

export function createEmptyInventory(): InventoryContainer {
  return {
    slots: new Array<ItemStack | null>(36).fill(null),
    armor: { helmet: null, chestplate: null, leggings: null, boots: null },
    offhand: null,
  };
}

export function countItemInSlots(slots: (ItemStack | null)[], itemId: string): number {
  let total = 0;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (s && s.itemId === itemId) total += s.count;
  }
  return total;
}

/**
 * Adds an item stack into slots, stacking onto compatible stacks first.
 * Returns the leftover count that couldn't fit (0 if all added).
 */
export function addItemToSlots(
  slots: (ItemStack | null)[],
  itemId: string,
  count: number,
): number {
  const def = getItemDef(itemId);
  if (!def || count <= 0) return count;
  let remaining = count;
  const maxStack = def.maxStack;

  if (maxStack > 1) {
    for (let i = 0; i < slots.length && remaining > 0; i++) {
      const slot = slots[i];
      if (slot && slot.itemId === itemId && slot.count < maxStack && !slot.enchantments?.length) {
        const space = maxStack - slot.count;
        const add = Math.min(space, remaining);
        slot.count += add;
        remaining -= add;
      }
    }
  }

  for (let i = 0; i < slots.length && remaining > 0; i++) {
    if (slots[i] === null) {
      const add = Math.min(maxStack, remaining);
      slots[i] = createItemStack(itemId, add);
      remaining -= add;
    }
  }

  return remaining;
}

export function removeItemFromSlots(
  slots: (ItemStack | null)[],
  itemId: string,
  count: number,
): boolean {
  if (countItemInSlots(slots, itemId) < count) return false;
  let remaining = count;
  for (let i = slots.length - 1; i >= 0 && remaining > 0; i--) {
    const slot = slots[i];
    if (slot && slot.itemId === itemId) {
      const take = Math.min(slot.count, remaining);
      slot.count -= take;
      remaining -= take;
      if (slot.count <= 0) slots[i] = null;
    }
  }
  return true;
}

export function canCraftRecipe(
  slots: (ItemStack | null)[],
  recipe: CraftingRecipe,
  hasTable: boolean,
): boolean {
  if (recipe.requiresTable && !hasTable) return false;
  for (const ing of recipe.ingredients) {
    if (countItemInSlots(slots, ing.itemId) < ing.count) return false;
  }
  return true;
}

export function craftRecipe(
  slots: (ItemStack | null)[],
  recipe: CraftingRecipe,
  hasTable: boolean,
): boolean {
  if (!canCraftRecipe(slots, recipe, hasTable)) return false;

  // Verify space for result (simulate)
  const snapshot = slots.map((s) => (s ? { ...s, enchantments: s.enchantments ? [...s.enchantments] : undefined } : null));
  for (const ing of recipe.ingredients) {
    removeItemFromSlots(snapshot, ing.itemId, ing.count);
  }
  const leftover = addItemToSlots(snapshot, recipe.resultItemId, recipe.resultCount);
  if (leftover > 0) return false;

  // Commit
  for (let i = 0; i < slots.length; i++) {
    slots[i] = snapshot[i];
  }
  return true;
}

export function equipArmorFromSlot(inv: InventoryContainer, slotIdx: number): boolean {
  const stack = inv.slots[slotIdx];
  if (!stack) return false;
  const def = getItemDef(stack.itemId);
  if (!def) return false;

  if (def.toolCategory === 'shield') {
    const prev = inv.offhand;
    inv.offhand = stack;
    inv.slots[slotIdx] = prev;
    return true;
  }

  if (!def.armorSlot) return false;
  const slotKey: ArmorSlotType = def.armorSlot;
  const prev = inv.armor[slotKey];
  inv.armor[slotKey] = stack;
  inv.slots[slotIdx] = prev;
  return true;
}

export function getTotalArmorPoints(inv: InventoryContainer): number {
  let pts = 0;
  const pieces = [inv.armor.helmet, inv.armor.chestplate, inv.armor.leggings, inv.armor.boots];
  for (const p of pieces) {
    if (!p) continue;
    const def = getItemDef(p.itemId);
    if (def?.armorPoints) pts += def.armorPoints;
  }
  return Math.min(20, pts);
}

export function getTotalProtectionLevel(inv: InventoryContainer): number {
  let lvl = 0;
  const pieces = [inv.armor.helmet, inv.armor.chestplate, inv.armor.leggings, inv.armor.boots];
  for (const p of pieces) {
    lvl += getEnchantmentLevel(p, 'protection');
  }
  return lvl;
}

/**
 * Computes effective attack damage for the currently held item stack.
 */
export function getHeldAttackDamage(held: ItemStack | null): number {
  if (!held) return 2;
  const def = getItemDef(held.itemId);
  const base = def?.attackDamage ?? 2;
  const sharp = getEnchantmentLevel(held, 'sharpness');
  return base + sharp * 1.5;
}

/**
 * Computes mining duration in seconds for breaking a block with the held item.
 */
export function computeBreakTimeSeconds(blockId: BlockId, held: ItemStack | null): number {
  const spec = getBlockSpec(blockId);
  if (!Number.isFinite(spec.hardness)) return Infinity;
  if (spec.hardness <= 0) return 0;

  const def = held ? getItemDef(held.itemId) : undefined;
  let speed = 1.0;
  const isRightTool = def?.toolCategory && def.toolCategory === spec.preferredTool;
  if (isRightTool && def.miningSpeed) {
    speed = def.miningSpeed;
    const eff = getEnchantmentLevel(held, 'efficiency');
    if (eff > 0) speed += eff * 1.8;
  }

  const tierRank = def?.toolTier ? TIER_RANK[def.toolTier] : 0;
  const reqRank = TIER_RANK[spec.minTier];
  const penalty = reqRank > 0 && (!isRightTool || tierRank < reqRank) ? 3.2 : 1.0;
  return Math.max(0.06, (spec.hardness * penalty) / speed);
}

export function canHarvestBlock(blockId: BlockId, held: ItemStack | null): boolean {
  const spec = getBlockSpec(blockId);
  if (!spec.dropItemId) return false;
  const reqRank = TIER_RANK[spec.minTier];
  if (reqRank === 0) return true;
  const def = held ? getItemDef(held.itemId) : undefined;
  if (!def || def.toolCategory !== spec.preferredTool) return false;
  const tierRank = def.toolTier ? TIER_RANK[def.toolTier] : 0;
  return tierRank >= reqRank;
}

/**
 * Damages a tool/armor item stack by `amount` durability (respecting Unbreaking enchantment).
 * Returns true if the item broke (caller should clear slot).
 */
export function damageItemDurability(stack: ItemStack | null, amount = 1, rng = Math.random): boolean {
  if (!stack || stack.durability === undefined) return false;
  const unbreaking = getEnchantmentLevel(stack, 'unbreaking');
  if (unbreaking > 0 && rng() < unbreaking / (unbreaking + 1)) {
    return false;
  }
  stack.durability -= amount;
  return stack.durability <= 0;
}

/**
 * Steps a Furnace state forward by `dt` seconds. Returns XP earned if an item finished smelting.
 */
export function tickFurnace(furnace: FurnaceState, dt: number): number {
  let xpEarned = 0;
  const recipe = furnace.input ? getSmeltingRecipe(furnace.input.itemId) : undefined;
  const canOutput =
    recipe !== undefined &&
    (!furnace.output ||
      (furnace.output.itemId === recipe.outputItemId &&
        furnace.output.count < (getItemDef(recipe.outputItemId)?.maxStack ?? 64)));

  if (furnace.burnTime > 0) {
    furnace.burnTime = Math.max(0, furnace.burnTime - dt);
  }

  if (furnace.burnTime <= 0 && canOutput && furnace.fuel) {
    const fuelDef = getItemDef(furnace.fuel.itemId);
    if (fuelDef?.fuelTicks && fuelDef.fuelTicks > 0) {
      furnace.burnTime = fuelDef.fuelTicks;
      furnace.maxBurnTime = fuelDef.fuelTicks;
      if (furnace.fuel.itemId === 'lava_bucket') {
        furnace.fuel = createItemStack('bucket', 1);
      } else {
        furnace.fuel.count -= 1;
        if (furnace.fuel.count <= 0) furnace.fuel = null;
      }
    }
  }

  if (furnace.burnTime > 0 && canOutput && recipe && furnace.input) {
    furnace.cookTotal = recipe.cookTime;
    furnace.cookProgress += dt;
    if (furnace.cookProgress >= recipe.cookTime) {
      furnace.cookProgress -= recipe.cookTime;
      furnace.input.count -= 1;
      if (furnace.input.count <= 0) furnace.input = null;

      if (furnace.output) {
        furnace.output.count += 1;
      } else {
        furnace.output = createItemStack(recipe.outputItemId, 1);
      }
      xpEarned += recipe.xp;
    }
  } else if (!canOutput) {
    furnace.cookProgress = 0;
  }

  return xpEarned;
}
