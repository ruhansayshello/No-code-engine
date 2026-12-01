import { getBlockSpec, isBlockFluid, isBlockSolid } from './blocks';
import { BlockId, VOXEL_SIZE, type PlayerState } from './types';

// Player dimensions in WORLD UNITS (VOXEL_SIZE = 0.5 -> player is 1.1 voxels wide x 3.3 voxels tall)
export const PLAYER_HALF_WIDTH = 0.27;
export const PLAYER_HEIGHT = 1.68;
export const PLAYER_EYE_HEIGHT = 1.48;

export const GRAVITY = 24.0;
export const JUMP_VELOCITY = 8.4;
export const WALK_SPEED = 4.6;
export const SPRINT_SPEED = 6.6;
export const CROUCH_SPEED = 2.2;
export const SWIM_SPEED = 2.8;
export const FLY_SPEED = 11.0;

export type VoxelSampler = (wx: number, wy: number, wz: number) => number;

export interface MovementInput {
  forward: number; // -1..1
  strafe: number; // -1..1
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  sprint: boolean;
  crouch: boolean;
  flyDown?: boolean;
}

export interface PhysicsStepEvents {
  landedFallHeight: number;
  enteredWater: boolean;
  touchedHazardDamage: number;
  distanceMoved: number;
}

/**
 * Checks whether an AABB centered at (x, y_feet, z) intersects any solid voxel.
 */
export function collidesWithWorld(
  x: number,
  y: number,
  z: number,
  halfW: number,
  height: number,
  getVoxel: VoxelSampler,
): boolean {
  const eps = 0.001;
  const minVx = Math.floor((x - halfW + eps) / VOXEL_SIZE);
  const maxVx = Math.floor((x + halfW - eps) / VOXEL_SIZE);
  const minVy = Math.floor((y + eps) / VOXEL_SIZE);
  const maxVy = Math.floor((y + height - eps) / VOXEL_SIZE);
  const minVz = Math.floor((z - halfW + eps) / VOXEL_SIZE);
  const maxVz = Math.floor((z + halfW - eps) / VOXEL_SIZE);

  for (let vy = minVy; vy <= maxVy; vy++) {
    for (let vz = minVz; vz <= maxVz; vz++) {
      for (let vx = minVx; vx <= maxVx; vx++) {
        if (isBlockSolid(getVoxel(vx, vy, vz))) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Advances player movement, AABB collision with automatic 1-voxel (1px) step-up,
 * swimming, ladder climbing, and hazard detection.
 */
export function stepPlayerPhysics(
  player: PlayerState,
  input: MovementInput,
  dt: number,
  getVoxel: VoxelSampler,
): PhysicsStepEvents {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const events: PhysicsStepEvents = {
    landedFallHeight: 0,
    enteredWater: false,
    touchedHazardDamage: 0,
    distanceMoved: 0,
  };

  const prevX = player.x;
  const prevZ = player.z;
  const wasInWater = player.inWater;

  // Sample fluid & climbable status at feet and eyes
  const feetVx = Math.floor(player.x / VOXEL_SIZE);
  const feetVy = Math.floor((player.y + 0.15) / VOXEL_SIZE);
  const feetVz = Math.floor(player.z / VOXEL_SIZE);
  const eyeVy = Math.floor((player.y + PLAYER_EYE_HEIGHT) / VOXEL_SIZE);

  const feetBlock = getVoxel(feetVx, feetVy, feetVz) as BlockId;
  const eyeBlock = getVoxel(feetVx, eyeVy, feetVz) as BlockId;

  player.inWater = feetBlock === BlockId.Water || eyeBlock === BlockId.Water;
  player.inLava = feetBlock === BlockId.Lava || eyeBlock === BlockId.Lava;
  const onLadder = getBlockSpec(feetBlock).climbable === true || getBlockSpec(eyeBlock).climbable === true;

  if (player.inWater && !wasInWater) {
    events.enteredWater = true;
    player.fallStartY = null;
  }

  // Hazard damage (lava / cactus)
  if (player.inLava) {
    events.touchedHazardDamage = Math.max(events.touchedHazardDamage, 4);
    player.fireTicks = Math.max(player.fireTicks, 4.0);
  }
  const feetSpec = getBlockSpec(feetBlock);
  if (feetSpec.damageOnTouch) {
    events.touchedHazardDamage = Math.max(events.touchedHazardDamage, feetSpec.damageOnTouch);
  }

  // Movement wish direction from yaw (yaw=0 looks along -Z)
  const sinYaw = Math.sin(player.yaw);
  const cosYaw = Math.cos(player.yaw);
  let wishX = -sinYaw * input.forward + cosYaw * input.strafe;
  let wishZ = -cosYaw * input.forward - sinYaw * input.strafe;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1e-4) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  player.isCrouching = input.crouch && !player.isFlying;
  player.isSprinting =
    input.sprint && input.forward > 0.2 && !player.isCrouching && !player.inWater && player.hunger > 6;

  let speed = WALK_SPEED;
  if (player.isFlying) speed = FLY_SPEED;
  else if (player.inWater) speed = SWIM_SPEED;
  else if (player.isCrouching) speed = CROUCH_SPEED;
  else if (player.isSprinting) speed = SPRINT_SPEED;

  const accel = player.onGround || player.isFlying ? 14.0 : 5.0;
  const blend = 1 - Math.exp(-accel * clampedDt);
  player.vx += (wishX * speed - player.vx) * blend;
  player.vz += (wishZ * speed - player.vz) * blend;

  // Vertical motion
  if (player.isFlying) {
    let targetVy = 0;
    if (input.jumpHeld) targetVy += FLY_SPEED * 0.75;
    if (input.flyDown || input.crouch) targetVy -= FLY_SPEED * 0.75;
    player.vy += (targetVy - player.vy) * (1 - Math.exp(-12 * clampedDt));
    player.fallStartY = null;
  } else if (onLadder) {
    player.vy = input.jumpHeld || input.forward > 0.2 ? 3.8 : input.crouch ? 0 : -2.2;
    player.fallStartY = null;
  } else if (player.inWater || player.inLava) {
    const drag = player.inLava ? 0.55 : 0.82;
    player.vx *= Math.pow(drag, clampedDt * 10);
    player.vz *= Math.pow(drag, clampedDt * 10);
    if (input.jumpHeld) {
      player.vy = Math.min(3.8, player.vy + 14 * clampedDt);
    } else {
      player.vy = Math.max(-2.4, player.vy - GRAVITY * 0.25 * clampedDt);
    }
    player.fallStartY = null;
  } else {
    if (input.jumpHeld && player.onGround) {
      player.vy = JUMP_VELOCITY;
      player.onGround = false;
      player.fallStartY = player.y;
    }
    player.vy = Math.max(-34, player.vy - GRAVITY * clampedDt);
  }

  // Horizontal resolution with automatic multi-voxel step-up (up to 50cm = 5x 10cm voxels)
  // so walking across 10cm micro-terraces & sculpted stairs feels effortless!
  const maxStepVoxels = Math.max(1, Math.round(0.5 / VOXEL_SIZE));

  const moveAxis = (dx: number, dz: number) => {
    const nextX = player.x + dx;
    const nextZ = player.z + dz;
    if (!collidesWithWorld(nextX, player.y, nextZ, PLAYER_HALF_WIDTH, PLAYER_HEIGHT, getVoxel)) {
      player.x = nextX;
      player.z = nextZ;
      return;
    }
    // Try auto-stepping up 1..maxStepVoxels (10cm..50cm) when grounded or swimming near shore
    if (player.onGround || player.inWater) {
      for (let s = 1; s <= maxStepVoxels; s++) {
        const lift = s * VOXEL_SIZE;
        if (!collidesWithWorld(nextX, player.y + lift + 0.005, nextZ, PLAYER_HALF_WIDTH, PLAYER_HEIGHT, getVoxel)) {
          player.x = nextX;
          player.z = nextZ;
          player.y += lift;
          return;
        }
      }
    }
    if (dx !== 0) player.vx = 0;
    if (dz !== 0) player.vz = 0;
  };

  moveAxis(player.vx * clampedDt, 0);
  moveAxis(0, player.vz * clampedDt);

  // Vertical resolution
  const nextY = player.y + player.vy * clampedDt;
  if (!collidesWithWorld(player.x, nextY, player.z, PLAYER_HALF_WIDTH, PLAYER_HEIGHT, getVoxel)) {
    player.y = nextY;
    player.onGround = false;
    if (player.vy < 0 && player.fallStartY === null && !player.inWater && !player.isFlying) {
      player.fallStartY = player.y;
    }
  } else {
    if (player.vy < 0) {
      // Snap cleanly to top of voxel surface
      const landedVy = Math.floor(nextY / VOXEL_SIZE);
      player.y = (landedVy + 1) * VOXEL_SIZE;
      if (player.fallStartY !== null && !player.inWater && !player.isFlying) {
        const fallDist = player.fallStartY - player.y;
        if (fallDist > 3.2) {
          events.landedFallHeight = fallDist;
        }
      }
      player.fallStartY = null;
      player.onGround = true;
    } else {
      // Hit ceiling
      player.vy = 0;
    }
    player.vy = 0;
  }

  // Oxygen mechanic when eyes are underwater
  if (eyeBlock === BlockId.Water) {
    player.oxygen = Math.max(0, player.oxygen - clampedDt * 1.4);
  } else {
    player.oxygen = Math.min(player.maxOxygen, player.oxygen + clampedDt * 5.0);
  }

  events.distanceMoved = Math.hypot(player.x - prevX, player.z - prevZ);
  return events;
}

/**
 * Computes fall damage in HP (20 = 10 hearts) from fall height in world meters.
 */
export function computeFallDamage(fallMeters: number): number {
  if (fallMeters <= 3.5) return 0;
  return Math.floor((fallMeters - 3.0) * 1.5);
}

/**
 * Applies armor + protection enchant + shield block mitigation to incoming damage.
 */
export function computeMitigatedDamage(
  rawDamage: number,
  armorPoints: number,
  protectionLevels: number,
  isShieldBlocking: boolean,
  bypassArmor = false,
): number {
  if (rawDamage <= 0) return 0;
  let dmg = rawDamage;
  if (isShieldBlocking && !bypassArmor) {
    dmg *= 0.25;
  }
  if (!bypassArmor) {
    const armorReduction = Math.min(0.8, armorPoints * 0.04);
    dmg *= 1 - armorReduction;
    const protReduction = Math.min(0.45, protectionLevels * 0.04);
    dmg *= 1 - protReduction;
  }
  return Math.max(0.5, Math.round(dmg * 2) / 2);
}

/**
 * Steps survival vitals (hunger depletion, natural healing, starvation, drowning, fire).
 */
export function stepSurvivalVitals(
  player: PlayerState,
  dt: number,
  exertion: number,
  isCreative: boolean,
): { died: boolean; tookDamage: number } {
  if (isCreative) {
    player.health = player.maxHealth;
    player.hunger = player.maxHunger;
    player.oxygen = player.maxOxygen;
    player.fireTicks = 0;
    return { died: false, tookDamage: 0 };
  }

  let tookDamage = 0;
  player.hurtCooldown = Math.max(0, player.hurtCooldown - dt);

  // Hunger & saturation drain from movement/actions
  const drain = (0.008 + exertion * 0.045) * dt;
  if (player.saturation > 0) {
    player.saturation = Math.max(0, player.saturation - drain);
  } else {
    player.hunger = Math.max(0, player.hunger - drain);
  }

  // Natural health regeneration when well-fed (hunger >= 17)
  if (player.health > 0 && player.health < player.maxHealth && player.hunger >= 17) {
    const heal = dt * 0.55;
    player.health = Math.min(player.maxHealth, player.health + heal);
    player.hunger = Math.max(0, player.hunger - heal * 0.25);
  }

  // Drowning damage when out of oxygen
  if (player.oxygen <= 0 && player.hurtCooldown <= 0) {
    player.health = Math.max(0, player.health - 2);
    player.hurtCooldown = 1.0;
    tookDamage += 2;
  }

  // Fire damage
  if (player.fireTicks > 0) {
    player.fireTicks = Math.max(0, player.fireTicks - dt);
    if (player.inWater) {
      player.fireTicks = 0;
    } else if (player.hurtCooldown <= 0) {
      player.health = Math.max(0, player.health - 1);
      player.hurtCooldown = 0.85;
      tookDamage += 1;
    }
  }

  // Starvation damage (leaves player at 1 HP on Normal, or lethal at 0)
  if (player.hunger <= 0 && player.health > 1 && player.hurtCooldown <= 0) {
    player.health = Math.max(1, player.health - 1);
    player.hurtCooldown = 2.5;
    tookDamage += 1;
  }

  // Void fall safety
  if (player.y < -12) {
    player.health = 0;
    tookDamage += 20;
  }

  return { died: player.health <= 0, tookDamage };
}

export function xpRequiredForLevel(level: number): number {
  return 10 + level * 6;
}

export function grantPlayerXp(player: PlayerState, amount: number): boolean {
  if (amount <= 0) return false;
  player.xp += amount;
  let leveledUp = false;
  while (player.xp >= xpRequiredForLevel(player.xpLevel)) {
    player.xp -= xpRequiredForLevel(player.xpLevel);
    player.xpLevel += 1;
    leveledUp = true;
  }
  return leveledUp;
}

export function isFluidAt(wx: number, wy: number, wz: number, getVoxel: VoxelSampler): boolean {
  return isBlockFluid(getVoxel(wx, wy, wz));
}
