import { SeededNoise } from './noise';
import {
  BiomeId,
  BlockId,
  CHUNK_SIZE_X,
  CHUNK_SIZE_Y,
  CHUNK_SIZE_Z,
  DimensionId,
  SEA_LEVEL,
} from './types';

export const BIOME_NAMES: Record<BiomeId, string> = {
  [BiomeId.Plains]: 'Sunlit Plains',
  [BiomeId.Forest]: 'Oak Woods',
  [BiomeId.Desert]: 'Golden Desert',
  [BiomeId.Taiga]: 'Snowy Taiga',
  [BiomeId.Mountains]: 'High Peaks',
  [BiomeId.Swamp]: 'Verdant Marsh',
  [BiomeId.NetherWastes]: 'Nether Wastes',
  [BiomeId.TheEnd]: 'The End',
};

export interface GeneratedChunkResult {
  voxels: Uint8Array;
  surfaceHeights: Uint16Array;
}

/**
 * Deterministic 10cm micro-voxel TerrainGenerator (10 voxels = 1.0 meter).
 * Generates 32x96x32 chunks across Overworld (6 biomes, 3D caves, 8 ores,
 * 3x3-trunk 10cm trees, sculpted Ruined Portal & Timber Cabin landmarks),
 * The Nether, and The End.
 */
export class TerrainGenerator {
  readonly noise: SeededNoise;
  readonly seed: number;

  constructor(seed: number) {
    this.seed = seed | 0;
    this.noise = new SeededNoise(this.seed);
  }

  getBiome(wx: number, wz: number, dimension: DimensionId): BiomeId {
    if (dimension === DimensionId.Nether) return BiomeId.NetherWastes;
    if (dimension === DimensionId.End) return BiomeId.TheEnd;

    // Guarantee a lush Plains clearing right near world spawn (0, 0) (radius 7.5m = 75 voxels)
    const distSq = wx * wx + wz * wz;
    if (distSq < 75 * 75) return BiomeId.Plains;

    const temp = this.noise.fbm2D(wx * 0.0022 + 100, wz * 0.0022 - 50, 3);
    const humid = this.noise.fbm2D(wx * 0.0022 - 200, wz * 0.0022 + 140, 3);
    const ridge = this.noise.fbm2D(wx * 0.0032 + 30, wz * 0.0032 + 30, 3);

    if (ridge > 0.34) return BiomeId.Mountains;
    if (temp > 0.22 && humid < 0.05) return BiomeId.Desert;
    if (temp < -0.18) return BiomeId.Taiga;
    if (humid > 0.25 && ridge < 0.02) return BiomeId.Swamp;
    if (humid > 0.02) return BiomeId.Forest;
    return BiomeId.Plains;
  }

  getSurfaceHeight(wx: number, wz: number, dimension: DimensionId): number {
    if (dimension === DimensionId.Nether) return 26;
    if (dimension === DimensionId.End) {
      const dist = Math.hypot(wx, wz);
      if (dist > 115) return 0;
      const dome = Math.cos((dist / 115) * (Math.PI * 0.5));
      const bump = this.noise.fbm2D(wx * 0.015, wz * 0.015, 2) * 5;
      return Math.max(22, Math.floor(25 + dome * 12 + bump));
    }

    const biome = this.getBiome(wx, wz, dimension);
    const base = this.noise.fbm2D(wx * 0.0045, wz * 0.0045, 4);
    const detail = this.noise.noise2D(wx * 0.018, wz * 0.018) * 3.2;

    let h = SEA_LEVEL + 6 + base * 16 + detail;
    if (biome === BiomeId.Mountains) {
      const peaks = Math.abs(this.noise.fbm2D(wx * 0.0075 + 12, wz * 0.0075 - 19, 3));
      h += 12 + peaks * 32;
    } else if (biome === BiomeId.Desert) {
      h = SEA_LEVEL + 4 + base * 10 + Math.sin(wx * 0.025 + wz * 0.014) * 3.5;
    } else if (biome === BiomeId.Swamp) {
      h = SEA_LEVEL - 1 + base * 7;
    } else if (biome === BiomeId.Taiga) {
      h += 5 + base * 8;
    }

    // Flatten immediate spawn plateau (radius 5m = 50 voxels, blending out to 9m = 90 voxels)
    const spawnDist = Math.hypot(wx, wz);
    if (spawnDist < 90) {
      const blend = Math.max(0, Math.min(1, (spawnDist - 50) / 40));
      const target = SEA_LEVEL + 6; // wy = 30 (3.0m)
      h = target * (1 - blend) + h * blend;
    }

    return Math.max(6, Math.min(CHUNK_SIZE_Y - 12, Math.round(h)));
  }

  /**
   * Generates a full 32x96x32 10cm-voxel chunk matching VoxelWorld's local index layout:
   * idx = lx + CHUNK_SIZE_X * (ly + CHUNK_SIZE_Y * lz)
   */
  generateChunk(cx: number, cz: number, dimension: DimensionId): GeneratedChunkResult {
    const voxels = new Uint8Array(CHUNK_SIZE_X * CHUNK_SIZE_Y * CHUNK_SIZE_Z);
    const surfaceHeights = new Uint16Array(CHUNK_SIZE_X * CHUNK_SIZE_Z);
    const originX = cx * CHUNK_SIZE_X;
    const originZ = cz * CHUNK_SIZE_Z;

    const setLocal = (lx: number, ly: number, lz: number, id: BlockId) => {
      if (lx < 0 || lx >= CHUNK_SIZE_X || ly < 0 || ly >= CHUNK_SIZE_Y || lz < 0 || lz >= CHUNK_SIZE_Z) {
        return;
      }
      voxels[lx + CHUNK_SIZE_X * (ly + CHUNK_SIZE_Y * lz)] = id;
    };

    const getLocal = (lx: number, ly: number, lz: number): BlockId => {
      if (lx < 0 || lx >= CHUNK_SIZE_X || ly < 0 || ly >= CHUNK_SIZE_Y || lz < 0 || lz >= CHUNK_SIZE_Z) {
        return BlockId.Air;
      }
      return voxels[lx + CHUNK_SIZE_X * (ly + CHUNK_SIZE_Y * lz)] as BlockId;
    };

    if (dimension === DimensionId.Nether) {
      this.generateNetherChunk(originX, originZ, setLocal, surfaceHeights);
      return { voxels, surfaceHeights };
    }
    if (dimension === DimensionId.End) {
      this.generateEndChunk(originX, originZ, setLocal, surfaceHeights);
      return { voxels, surfaceHeights };
    }

    // === OVERWORLD 10CM TERRAIN ===
    for (let lz = 0; lz < CHUNK_SIZE_Z; lz++) {
      const wz = originZ + lz;
      for (let lx = 0; lx < CHUNK_SIZE_X; lx++) {
        const wx = originX + lx;
        const biome = this.getBiome(wx, wz, dimension);
        const h = this.getSurfaceHeight(wx, wz, dimension);
        surfaceHeights[lx + lz * CHUNK_SIZE_X] = Math.max(h, SEA_LEVEL);

        const nearSpawn = wx * wx + wz * wz < 55 * 55;

        for (let ly = 0; ly < CHUNK_SIZE_Y; ly++) {
          if (ly <= 1) {
            setLocal(lx, ly, lz, BlockId.Bedrock);
            continue;
          }

          if (ly <= h) {
            // 3D Walkable Caves below surface (protect immediate spawn and sea floor)
            if (!nearSpawn && ly > 3 && ly < h - 6) {
              const caveA = this.noise.noise3D(wx * 0.022, ly * 0.028, wz * 0.022);
              const caveB = this.noise.noise3D(wx * 0.022 + 71, ly * 0.028 - 31, wz * 0.022 + 19);
              if (Math.abs(caveA) < 0.092 && Math.abs(caveB) < 0.092) {
                if (ly <= 6) {
                  setLocal(lx, ly, lz, BlockId.Lava);
                }
                continue;
              }
            }

            // Surface & 10cm strata layers
            if (ly === h) {
              if (h < SEA_LEVEL) {
                setLocal(lx, ly, lz, biome === BiomeId.Swamp ? BlockId.Clay : BlockId.Sand);
              } else if (biome === BiomeId.Desert) {
                setLocal(lx, ly, lz, BlockId.Sand);
              } else if (biome === BiomeId.Taiga) {
                setLocal(lx, ly, lz, BlockId.Snow);
              } else if (biome === BiomeId.Mountains && h > SEA_LEVEL + 26) {
                setLocal(lx, ly, lz, h > SEA_LEVEL + 36 ? BlockId.Snow : BlockId.Stone);
              } else if (h <= SEA_LEVEL + 2 && biome !== BiomeId.Swamp) {
                setLocal(lx, ly, lz, BlockId.Sand);
              } else {
                setLocal(lx, ly, lz, BlockId.Grass);
              }
            } else if (ly >= h - 6) {
              if (biome === BiomeId.Desert) {
                setLocal(lx, ly, lz, ly <= h - 4 ? BlockId.Sandstone : BlockId.Sand);
              } else if (biome === BiomeId.Mountains && h > SEA_LEVEL + 26) {
                setLocal(lx, ly, lz, BlockId.Stone);
              } else {
                setLocal(lx, ly, lz, BlockId.Dirt);
              }
            } else {
              setLocal(lx, ly, lz, this.pickStoneOrOre(wx, ly, wz, biome));
            }
          } else if (ly <= SEA_LEVEL) {
            if (biome === BiomeId.Taiga && ly >= SEA_LEVEL - 1) {
              setLocal(lx, ly, lz, BlockId.Ice);
            } else {
              setLocal(lx, ly, lz, BlockId.Water);
            }
          }
        }

        // 10cm Micro-Flora (multi-voxel grass blades, stemmed flowers, thick desert cacti)
        if (h > SEA_LEVEL + 2 && h + 6 < CHUNK_SIZE_Y && !nearSpawn) {
          const r = this.noise.hash2(wx * 3 + 7, wz * 5 - 11);
          if (biome === BiomeId.Desert && r > 0.9975 && lx >= 2 && lx < CHUNK_SIZE_X - 2 && lz >= 2 && lz < CHUNK_SIZE_Z - 2) {
            const ch = 12 + Math.floor(this.noise.hash2(wx, wz) * 10);
            for (let dy = 1; dy <= ch; dy++) {
              for (let dz = -1; dz <= 1; dz++) {
                for (let dx = -1; dx <= 1; dx++) {
                  setLocal(lx + dx, h + dy, lz + dz, BlockId.Cactus);
                }
              }
            }
          } else if (
            (biome === BiomeId.Plains || biome === BiomeId.Forest || biome === BiomeId.Swamp) &&
            getLocal(lx, h, lz) === BlockId.Grass
          ) {
            if (r > 0.992) {
              setLocal(lx, h + 1, lz, BlockId.TallGrass);
              setLocal(lx, h + 2, lz, BlockId.FlowerRed);
            } else if (r > 0.985) {
              setLocal(lx, h + 1, lz, BlockId.TallGrass);
              setLocal(lx, h + 2, lz, BlockId.FlowerYellow);
            } else if (r > 0.955) {
              const bladeH = r > 0.975 ? 3 : 2;
              for (let b = 1; b <= bladeH; b++) setLocal(lx, h + b, lz, BlockId.TallGrass);
            }
          }
        }
      }
    }

    // === 10CM-SCULPTED TREES (3x3 thick trunks, lush rounded canopies inside chunk bounds) ===
    // Place 1-2 trees per chunk on a deterministic 10-voxel sub-grid inside margin [8..23]
    for (let lz = 8; lz <= CHUNK_SIZE_Z - 9; lz += 6) {
      const wz = originZ + lz;
      for (let lx = 8; lx <= CHUNK_SIZE_X - 9; lx += 6) {
        const wx = originX + lx;

        // Keep spawn clearing, Ruined Portal sightline, and Starter Outpost footprint open
        if (Math.hypot(wx, wz) < 38) continue;
        if (wx >= -22 && wx <= 36 && wz >= -82 && wz <= -28) continue;
        if (wx >= 30 && wx <= 96 && wz >= -50 && wz <= 16) continue;

        const biome = this.getBiome(wx, wz, dimension);
        if (biome === BiomeId.Desert || biome === BiomeId.Mountains) continue;

        const h = this.getSurfaceHeight(wx, wz, dimension);
        if (h <= SEA_LEVEL + 2 || h > CHUNK_SIZE_Y - 38) continue;

        const density = biome === BiomeId.Forest ? 0.62 : biome === BiomeId.Taiga ? 0.68 : 0.84;
        if (this.noise.hash2(wx * 13 + 3, wz * 17 - 7) > density) {
          if (biome === BiomeId.Taiga) {
            this.placeSpruceTree10cm(lx, h + 1, lz, setLocal, getLocal);
          } else {
            const isBirch = this.noise.hash2(wx + 99, wz - 42) > 0.72;
            this.placeOakTree10cm(lx, h + 1, lz, isBirch ? BlockId.BirchLog : BlockId.OakLog, setLocal, getLocal);
          }
        }
      }
    }

    // === ICONIC 10CM SPAWN VISTA LANDMARKS ===
    // 0. 10cm Cobblestone Path & Sunlit Lily Pond in the spawn meadow
    if (originX <= 46 && originX + CHUNK_SIZE_X >= -46 && originZ <= 24 && originZ + CHUNK_SIZE_Z >= -50) {
      this.placeSpawnMeadowDetails(originX, originZ, setLocal);
    }

    // 1. Sculpted Ruined Obsidian Nether Portal Arch straight ahead of spawn (wx: -10..26, wz: -68..-44)
    if (originX <= 28 && originX + CHUNK_SIZE_X >= -12 && originZ <= -42 && originZ + CHUNK_SIZE_Z >= -70) {
      this.placeRuinedPortalLandmark(originX, originZ, setLocal);
    }

    // 2. Detailed 10cm-Voxel Starter Timber Cabin with Workbench, Furnace & Supply Chest (wx: 38..84, wz: -38..8)
    if (originX <= 86 && originX + CHUNK_SIZE_X >= 36 && originZ <= 10 && originZ + CHUNK_SIZE_Z >= -40) {
      this.placeStarterOutpost(originX, originZ, setLocal);
    }

    return { voxels, surfaceHeights };
  }

  private pickStoneOrOre(wx: number, wy: number, wz: number, biome: BiomeId): BlockId {
    const cluster = this.noise.noise3D(wx * 0.085, wy * 0.085, wz * 0.085);
    const fine = this.noise.noise3D(wx * 0.19 + 41, wy * 0.19 - 17, wz * 0.19 + 29);

    if (wy <= 14 && cluster > 0.54 && fine > 0.15) return BlockId.DiamondOre;
    if (wy <= 18 && cluster < -0.52 && fine > 0.1) return BlockId.RedstoneOre;
    if (wy <= 22 && wy >= 6 && Math.abs(cluster - 0.15) < 0.05 && fine > 0.2) return BlockId.LapisOre;
    if (wy <= 24 && cluster > 0.5 && fine < -0.18) return BlockId.GoldOre;
    if (biome === BiomeId.Mountains && wy <= 34 && wy >= 8 && cluster > 0.6 && fine > 0.35) return BlockId.EmeraldOre;
    if (wy <= 42 && cluster > 0.42 && fine > 0.18) return BlockId.IronOre;
    if (wy <= 56 && cluster < -0.38 && fine > 0.15) return BlockId.CoalOre;
    if (wy <= 36 && cluster > 0.46 && fine < -0.25) return BlockId.Gravel;
    return BlockId.Stone;
  }

  /**
   * 10cm-sculpted Oak/Birch Tree: 3x3 (30cm thick) trunk, ~2.4m-3.0m tall,
   * with organic spherical 10cm voxel leaf canopy (radius 7 = 1.4m diameter).
   */
  private placeOakTree10cm(
    lx: number,
    baseY: number,
    lz: number,
    logBlock: BlockId,
    setLocal: (x: number, y: number, z: number, id: BlockId) => void,
    getLocal: (x: number, y: number, z: number) => BlockId,
  ): void {
    const trunkH = 18 + ((lx * 3 + lz * 5) & 5);
    // 3x3 trunk (30cm diameter) with flared roots at base
    for (let dy = 0; dy < trunkH; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dy > 2 && Math.abs(dx) === 1 && Math.abs(dz) === 1) continue; // Rounded cross-section trunk!
          setLocal(lx + dx, baseY + dy, lz + dz, logBlock);
        }
      }
    }
    // Lush organic 10cm spherical canopy
    const crownCenterY = baseY + trunkH - 1;
    const radius = 7;
    for (let dy = -4; dy <= 7; dy++) {
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const dist = Math.hypot(dx, dy * 1.15, dz);
          const wobble = this.noise.hash3(lx + dx, crownCenterY + dy, lz + dz) * 1.15;
          if (dist <= radius - 0.6 + wobble) {
            if (getLocal(lx + dx, crownCenterY + dy, lz + dz) === BlockId.Air) {
              setLocal(lx + dx, crownCenterY + dy, lz + dz, BlockId.OakLeaves);
            }
          }
        }
      }
    }
  }

  /**
   * 10cm-sculpted Conifer Spruce Tree: 3x3 trunk with layered tiered pine needles.
   */
  private placeSpruceTree10cm(
    lx: number,
    baseY: number,
    lz: number,
    setLocal: (x: number, y: number, z: number, id: BlockId) => void,
    getLocal: (x: number, y: number, z: number) => BlockId,
  ): void {
    const trunkH = 26;
    for (let dy = 0; dy < trunkH; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (Math.abs(dx) === 1 && Math.abs(dz) === 1) continue;
          setLocal(lx + dx, baseY + dy, lz + dz, BlockId.SpruceLog);
        }
      }
    }
    for (let dy = 7; dy <= trunkH + 4; dy++) {
      const progress = (dy - 7) / (trunkH - 3);
      const tierWave = dy % 4 === 0 ? 1.2 : 0;
      const r = Math.max(0, Math.round((1 - progress) * 7.2 + tierWave));
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.hypot(dx, dz) <= r + 0.3) {
            if (getLocal(lx + dx, baseY + dy, lz + dz) === BlockId.Air) {
              setLocal(lx + dx, baseY + dy, lz + dz, BlockId.SpruceLeaves);
            }
          }
        }
      }
    }
  }

  /**
   * Adds a worn 10cm cobblestone path from spawn toward the Ruined Portal and Timber Outpost,
   * plus a crystal-clear stepped 10cm meadow pond on the west side.
   */
  private placeSpawnMeadowDetails(
    originX: number,
    originZ: number,
    setLocal: (x: number, y: number, z: number, id: BlockId) => void,
  ): void {
    const baseY = SEA_LEVEL + 6; // wy = 30
    const put = (wx: number, wy: number, wz: number, id: BlockId) => {
      setLocal(wx - originX, wy, wz - originZ, id);
    };

    // Worn 10cm cobblestone path north toward Ruined Portal (wx ~ 2..12, wz: -44..14)
    for (let wz = -44; wz <= 14; wz++) {
      const centerX = Math.round(5 + Math.sin(wz * 0.11) * 3);
      for (let dx = -3; dx <= 3; dx++) {
        const wx = centerX + dx;
        const n = this.noise.hash2(wx * 7 + 3, wz * 11 - 5);
        if (Math.abs(dx) === 3 && n < 0.55) continue;
        put(wx, baseY, wz, n > 0.72 ? BlockId.MossyCobble : n > 0.25 ? BlockId.Cobblestone : BlockId.Gravel);
        put(wx, baseY + 1, wz, BlockId.Air);
      }
    }

    // Branch path east to the Starter Cabin doorway (wx: 10..42, wz ~ -18..-10)
    for (let wx = 10; wx <= 42; wx++) {
      const centerZ = Math.round(-14 + Math.sin(wx * 0.14) * 2);
      for (let dz = -3; dz <= 3; dz++) {
        const wz = centerZ + dz;
        const n = this.noise.hash2(wx * 5 + 9, wz * 13 + 1);
        if (Math.abs(dz) === 3 && n < 0.55) continue;
        put(wx, baseY, wz, n > 0.65 ? BlockId.MossyCobble : BlockId.Cobblestone);
        put(wx, baseY + 1, wz, BlockId.Air);
      }
    }

    // Crystal-clear 10cm stepped pond at (wx = -24, wz = -14) with sandy shoreline
    const pondCx = -24;
    const pondCz = -14;
    for (let dz = -14; dz <= 14; dz++) {
      for (let dx = -16; dx <= 16; dx++) {
        const d = Math.hypot(dx / 15, dz / 12);
        const wobble = this.noise.noise2D((pondCx + dx) * 0.18, (pondCz + dz) * 0.18) * 0.18;
        const r = d + wobble;
        if (r < 0.85) {
          const depth = r < 0.45 ? 4 : r < 0.68 ? 3 : 2;
          for (let dy = 0; dy < depth; dy++) {
            put(pondCx + dx, baseY - dy, pondCz + dz, BlockId.Water);
          }
          put(pondCx + dx, baseY - depth, pondCz + dz, BlockId.Sand);
          put(pondCx + dx, baseY + 1, pondCz + dz, BlockId.Air);
        } else if (r < 1.02) {
          put(pondCx + dx, baseY, pondCz + dz, BlockId.Sand);
        }
      }
    }
  }

  /**
   * Iconic 10cm-sculpted Ruined Obsidian Nether Portal Arch right in front of spawn!
   * Center at (wx = 8, wz = -56) => world (0.8m, 3.0m, -5.6m).
   */
  private placeRuinedPortalLandmark(
    originX: number,
    originZ: number,
    setLocal: (x: number, y: number, z: number, id: BlockId) => void,
  ): void {
    const cx = 8;
    const cz = -56;
    const baseY = this.getSurfaceHeight(cx, cz, DimensionId.Overworld);
    const put = (wx: number, wy: number, wz: number, id: BlockId) => {
      setLocal(wx - originX, wy, wz - originZ, id);
    };

    // Two-tier stepped Cobblestone & Mossy Cobble plinth (3.0m x 1.8m)
    for (let dz = -9; dz <= 9; dz++) {
      for (let dx = -15; dx <= 15; dx++) {
        const isOuter = Math.abs(dx) >= 13 || Math.abs(dz) >= 7;
        const mat = (dx + dz) % 3 === 0 || isOuter ? BlockId.MossyCobble : BlockId.Cobblestone;
        put(cx + dx, baseY - 1, cz + dz, BlockId.Cobblestone);
        put(cx + dx, baseY, cz + dz, mat);
        if (!isOuter) {
          put(cx + dx, baseY + 1, cz + dz, mat);
        }
      }
    }

    // Grand Obsidian Portal Arch (30cm thick beams, 2.4m wide x 3.2m tall!)
    for (let dz = -1; dz <= 1; dz++) {
      // Bottom & top Obsidian lintels
      for (let dx = -11; dx <= 11; dx++) {
        for (let dy = 2; dy <= 4; dy++) put(cx + dx, baseY + dy, cz + dz, BlockId.Obsidian);
        for (let dy = 30; dy <= 33; dy++) put(cx + dx, baseY + dy, cz + dz, BlockId.Obsidian);
      }
      // Left & right Obsidian pillars
      for (let dy = 5; dy <= 29; dy++) {
        for (let dx = -11; dx <= -9; dx++) put(cx + dx, baseY + dy, cz + dz, BlockId.Obsidian);
        for (let dx = 9; dx <= 11; dx++) put(cx + dx, baseY + dy, cz + dz, BlockId.Obsidian);
        // Clear portal interior opening
        for (let dx = -8; dx <= 8; dx++) put(cx + dx, baseY + dy, cz + dz, BlockId.Air);
      }
    }

    // Sculpted Gold Block crown keystone & twin burning 10cm torch sconces
    for (let dy = 34; dy <= 37; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          put(cx + dx, baseY + dy, cz + dz, BlockId.GoldBlock);
        }
      }
    }
    for (let ty = 10; ty <= 13; ty++) {
      put(cx - 10, baseY + ty, cz + 2, ty === 13 ? BlockId.Torch : BlockId.OakLog);
      put(cx + 10, baseY + ty, cz + 2, ty === 13 ? BlockId.Torch : BlockId.OakLog);
    }

    // 40cm Supply Chest (4x3x4 voxels) on the plinth at (cx - 10..-7, baseY + 2..4, cz + 4..7)
    for (let dy = 2; dy <= 4; dy++) {
      for (let dz = 4; dz <= 7; dz++) {
        for (let dx = -11; dx <= -8; dx++) {
          put(cx + dx, baseY + dy, cz + dz, BlockId.Chest);
        }
      }
    }
  }

  /**
   * Detailed 10cm-Voxel Starter Timber Outpost Cabin (4.0m x 4.0m) with walkable doorway,
   * glass paned windows, stepped gable roof, Crafting Table, Furnace, and Supply Chest.
   * Origin at (wx = 42, wz = -34) => world (4.2m..8.2m, 3.0m, -3.4m..0.6m).
   */
  private placeStarterOutpost(
    originX: number,
    originZ: number,
    setLocal: (x: number, y: number, z: number, id: BlockId) => void,
  ): void {
    const x0 = 42;
    const z0 = -34;
    const size = 40; // 4.0m x 4.0m
    const wallH = 24; // 2.4m walls
    const baseY = this.getSurfaceHeight(x0 + 20, z0 + 20, DimensionId.Overworld);
    const put = (wx: number, wy: number, wz: number, id: BlockId) => {
      setLocal(wx - originX, wy, wz - originZ, id);
    };

    // Stone foundation & Oak Planks floor
    for (let dz = 0; dz < size; dz++) {
      for (let dx = 0; dx < size; dx++) {
        put(x0 + dx, baseY - 2, z0 + dz, BlockId.Cobblestone);
        put(x0 + dx, baseY - 1, z0 + dz, BlockId.Cobblestone);
        put(x0 + dx, baseY, z0 + dz, BlockId.OakPlanks);
      }
    }

    // Walls (2 voxels = 20cm thick, 3x3 Oak Log corner pillars, open doorway facing spawn)
    for (let dy = 1; dy <= wallH; dy++) {
      for (let dz = 0; dz < size; dz++) {
        for (let dx = 0; dx < size; dx++) {
          const isWall = dx < 2 || dx >= size - 2 || dz < 2 || dz >= size - 2;
          if (!isWall) {
            put(x0 + dx, baseY + dy, z0 + dz, BlockId.Air);
            continue;
          }
          // Walk-in Doorway facing spawn (-X side): 1.4m wide x 2.0m tall
          if (dx < 2 && dz >= 13 && dz <= 26 && dy <= 20) {
            put(x0 + dx, baseY + dy, z0 + dz, BlockId.Air);
            continue;
          }
          // Recessed Glass Windows on north/south/east sides
          const isWindowZ = (dz < 2 || dz >= size - 2) && dx >= 14 && dx <= 25 && dy >= 9 && dy <= 18;
          const isWindowE = dx >= size - 2 && dz >= 14 && dz <= 25 && dy >= 9 && dy <= 18;
          if (isWindowZ || isWindowE) {
            put(x0 + dx, baseY + dy, z0 + dz, BlockId.Glass);
            continue;
          }
          const isCorner = (dx < 3 || dx >= size - 3) && (dz < 3 || dz >= size - 3);
          const isTrim = dy === 1 || dy === wallH;
          put(x0 + dx, baseY + dy, z0 + dz, isCorner || isTrim ? BlockId.OakLog : BlockId.OakPlanks);
        }
      }
    }

    // Stepped 10cm Pitched Cobblestone & Oak Roof (10 tiers)
    for (let tier = 0; tier < 10; tier++) {
      const inset = tier * 2 - 2;
      const mat = tier === 0 || tier === 9 ? BlockId.Cobblestone : BlockId.OakPlanks;
      for (let dz = -2; dz < size + 2; dz++) {
        for (let dx = inset; dx < size - inset; dx++) {
          const isEdge = dx === inset || dx === size - inset - 1 || dz < 0 || dz >= size;
          put(x0 + dx, baseY + wallH + 1 + tier, z0 + dz, isEdge ? BlockId.Cobblestone : mat);
        }
      }
    }

    // Interior 40cm Workstations: Crafting Table, Furnace, Supply Chest & Torches
    const fillBox = (bx: number, by: number, bz: number, w: number, h: number, d: number, id: BlockId) => {
      for (let dy = 0; dy < h; dy++) {
        for (let dz = 0; dz < d; dz++) {
          for (let dx = 0; dx < w; dx++) {
            put(bx + dx, by + dy, bz + dz, id);
          }
        }
      }
    };
    fillBox(x0 + 32, baseY + 1, z0 + 6, 4, 4, 4, BlockId.CraftingTable);
    fillBox(x0 + 32, baseY + 1, z0 + 13, 4, 4, 4, BlockId.Furnace);
    fillBox(x0 + 32, baseY + 1, z0 + 28, 4, 4, 4, BlockId.Chest);

    // Warm entrance & interior torches
    put(x0 - 1, baseY + 14, z0 + 11, BlockId.Torch);
    put(x0 - 1, baseY + 14, z0 + 28, BlockId.Torch);
    put(x0 + 6, baseY + 15, z0 + 6, BlockId.Torch);
  }

  private generateNetherChunk(
    originX: number,
    originZ: number,
    setLocal: (x: number, y: number, z: number, id: BlockId) => void,
    surfaceHeights: Uint16Array,
  ): void {
    const LAVA_LEVEL = 18;
    for (let lz = 0; lz < CHUNK_SIZE_Z; lz++) {
      const wz = originZ + lz;
      for (let lx = 0; lx < CHUNK_SIZE_X; lx++) {
        const wx = originX + lx;
        const floorH = Math.max(
          8,
          Math.min(36, Math.round(24 + this.noise.fbm2D(wx * 0.01, wz * 0.01, 3) * 14)),
        );
        const ceilH = Math.max(
          68,
          Math.min(88, Math.round(78 + this.noise.fbm2D(wx * 0.009 + 50, wz * 0.009 - 50, 2) * 10)),
        );
        surfaceHeights[lx + lz * CHUNK_SIZE_X] = floorH;

        for (let ly = 0; ly < CHUNK_SIZE_Y; ly++) {
          if (ly <= 1 || ly >= CHUNK_SIZE_Y - 2) {
            setLocal(lx, ly, lz, BlockId.Bedrock);
          } else if (ly <= floorH) {
            if (ly === floorH && floorH <= LAVA_LEVEL + 4 && this.noise.noise2D(wx * 0.03, wz * 0.03) > 0.18) {
              setLocal(lx, ly, lz, BlockId.SoulSand);
            } else {
              const q = this.noise.noise3D(wx * 0.1, ly * 0.1, wz * 0.1);
              setLocal(lx, ly, lz, q > 0.52 ? BlockId.NetherQuartzOre : BlockId.Netherrack);
            }
          } else if (ly <= LAVA_LEVEL) {
            setLocal(lx, ly, lz, BlockId.Lava);
          } else if (ly >= ceilH) {
            if (ly <= ceilH + 3 && this.noise.noise2D(wx * 0.05, wz * 0.05) > 0.52) {
              setLocal(lx, ly, lz, BlockId.Glowstone);
            } else {
              setLocal(lx, ly, lz, BlockId.Netherrack);
            }
          }
        }
      }
    }

    // Safe arrival cobblestone platform & lit Return Obsidian Portal at Nether (0, 26, -24)
    if (originX <= 22 && originX + CHUNK_SIZE_X >= -22 && originZ <= 20 && originZ + CHUNK_SIZE_Z >= -36) {
      const put = (wx: number, wy: number, wz: number, id: BlockId) => {
        setLocal(wx - originX, wy, wz - originZ, id);
      };
      for (let dz = -32; dz <= 18; dz++) {
        for (let dx = -20; dx <= 20; dx++) {
          put(dx, 25, dz, BlockId.Cobblestone);
          put(dx, 26, dz, BlockId.Cobblestone);
          for (let dy = 27; dy <= 60; dy++) put(dx, dy, dz, BlockId.Air);
        }
      }
      // Return Portal Frame
      for (let dz = -25; dz <= -23; dz++) {
        for (let dx = -10; dx <= 10; dx++) {
          for (let dy = 27; dy <= 29; dy++) put(dx, dy, dz, BlockId.Obsidian);
          for (let dy = 52; dy <= 54; dy++) put(dx, dy, dz, BlockId.Obsidian);
        }
        for (let dy = 30; dy <= 51; dy++) {
          for (let dx = -10; dx <= -8; dx++) put(dx, dy, dz, BlockId.Obsidian);
          for (let dx = 8; dx <= 10; dx++) put(dx, dy, dz, BlockId.Obsidian);
          for (let dx = -7; dx <= 7; dx++) put(dx, dy, dz, BlockId.NetherPortal);
        }
      }
    }
  }

  private generateEndChunk(
    originX: number,
    originZ: number,
    setLocal: (x: number, y: number, z: number, id: BlockId) => void,
    surfaceHeights: Uint16Array,
  ): void {
    const pillars: Array<[number, number, number]> = [
      [56, 0, 38],
      [-56, 0, 42],
      [0, 56, 36],
      [0, -56, 46],
      [42, 42, 40],
      [-42, -42, 40],
    ];

    for (let lz = 0; lz < CHUNK_SIZE_Z; lz++) {
      const wz = originZ + lz;
      for (let lx = 0; lx < CHUNK_SIZE_X; lx++) {
        const wx = originX + lx;
        const dist = Math.hypot(wx, wz);
        if (dist > 115) {
          surfaceHeights[lx + lz * CHUNK_SIZE_X] = 0;
          continue;
        }
        const topY = this.getSurfaceHeight(wx, wz, DimensionId.End);
        const bottomY = Math.max(8, Math.floor(24 - (1 - dist / 115) * 16));
        surfaceHeights[lx + lz * CHUNK_SIZE_X] = topY;

        for (let ly = bottomY; ly <= topY; ly++) {
          setLocal(lx, ly, lz, BlockId.EndStone);
        }

        // Central return End Portal fountain
        if (dist <= 14) {
          setLocal(lx, topY, lz, dist <= 9 ? BlockId.EndPortal : BlockId.Bedrock);
        }
      }
    }

    // 6 Towering 10cm-Voxel Obsidian Pillars (70cm thick, 3.6m-4.6m tall) with glowing crystal caps
    for (const [px, pz, height] of pillars) {
      const baseY = this.getSurfaceHeight(px, pz, DimensionId.End);
      for (let dz = -3; dz <= 3; dz++) {
        for (let dx = -3; dx <= 3; dx++) {
          if (Math.abs(dx) === 3 && Math.abs(dz) === 3) continue;
          const lx = px + dx - originX;
          const lz = pz + dz - originZ;
          if (lx < 0 || lx >= CHUNK_SIZE_X || lz < 0 || lz >= CHUNK_SIZE_Z) continue;
          for (let dy = 0; dy < height; dy++) {
            setLocal(lx, baseY + dy, lz, BlockId.Obsidian);
          }
          if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) {
            setLocal(lx, baseY + height, lz, BlockId.Glowstone);
            setLocal(lx, baseY + height + 1, lz, BlockId.Glowstone);
          }
        }
      }
    }
  }
}
