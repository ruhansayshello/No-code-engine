import {
  buildVoxelChunkGeometry,
  ChunkBatchRenderer,
  DoubleSide,
  encodeChunkId,
  MeshLambertMaterial,
  Scene,
  Sphere,
  Vector3,
  VoxelWorld,
  type BatchableChunk,
  type BufferGeometry,
  type PerspectiveCamera,
} from '@voxl';
import { buildVoxlMesherPalette, getBlockSpec } from './blocks';
import { TerrainGenerator } from './terrainGen';
import {
  BlockId,
  CHUNK_SIZE_X,
  CHUNK_SIZE_Y,
  CHUNK_SIZE_Z,
  DimensionId,
  VOXEL_SIZE,
} from './types';

interface LoadedChunk {
  key: string;
  cx: number;
  cz: number;
  chunkId: number;
  slotIndex: number;
  opaqueChunk: BatchableChunk | null;
  transparentChunk: BatchableChunk | null;
  lodStep: 1 | 2 | 4;
  dirty: boolean;
}

const _chunkCenter = new Vector3();

function deltaKey(wx: number, wy: number, wz: number): string {
  return `${wx},${wy},${wz}`;
}

function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export class ChunkManager {
  readonly world: VoxelWorld;
  readonly terrain: TerrainGenerator;
  readonly opaqueBatch: ChunkBatchRenderer;
  readonly transparentBatch: ChunkBatchRenderer;
  readonly opaqueMaterial: MeshLambertMaterial;
  readonly transparentMaterial: MeshLambertMaterial;

  private readonly palette = buildVoxlMesherPalette();
  private readonly loaded = new Map<string, LoadedChunk>();
  private readonly deltas = new Map<DimensionId, Map<string, number>>();
  private readonly editedChunks = new Map<DimensionId, Set<string>>();
  private readonly growthSites = new Map<string, { wx: number; wy: number; wz: number; dim: DimensionId; timer: number }>();

  public dimension: DimensionId = DimensionId.Overworld;
  public viewRadius: number;
  private readonly lod0Radius: number;
  private readonly isSoftwareGl: boolean;

  constructor(seed: number, scene: Scene, isSoftwareGl: boolean) {
    this.isSoftwareGl = isSoftwareGl;
    // With 32x96x32 chunks at 10cm (3.2m per chunk):
    // Software GL: radius 4 (9x9 chunks = 28.8m across), Hardware GPU: radius 7 (15x15 = 48m across)
    this.viewRadius = isSoftwareGl ? 4 : 7;
    this.lod0Radius = isSoftwareGl ? 2 : 3;
    this.terrain = new TerrainGenerator(seed);

    this.world = new VoxelWorld({
      maxChunks: isSoftwareGl ? 144 : 324,
      maxBodies: 16,
      maxDebris: 256,
      chunkX: CHUNK_SIZE_X,
      chunkY: CHUNK_SIZE_Y,
      chunkZ: CHUNK_SIZE_Z,
    });

    this.opaqueMaterial = new MeshLambertMaterial({
      vertexColors: true,
      fog: true,
    });

    this.transparentMaterial = new MeshLambertMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: DoubleSide,
      fog: true,
    });

    this.opaqueBatch = new ChunkBatchRenderer({
      maxVertexCount: isSoftwareGl ? 260000 : 620000,
      maxIndexCount: isSoftwareGl ? 390000 : 930000,
      material: this.opaqueMaterial,
    });
    this.opaqueBatch.mesh.name = 'VoxlOpaqueTerrain';
    this.opaqueBatch.mesh.renderOrder = 1;

    this.transparentBatch = new ChunkBatchRenderer({
      maxVertexCount: isSoftwareGl ? 55000 : 140000,
      maxIndexCount: isSoftwareGl ? 82500 : 210000,
      material: this.transparentMaterial,
    });
    this.transparentBatch.mesh.name = 'VoxlTransparentTerrain';
    this.transparentBatch.mesh.renderOrder = 10;

    scene.add(this.opaqueBatch.mesh);
    scene.add(this.transparentBatch.mesh);

    for (const dim of [DimensionId.Overworld, DimensionId.Nether, DimensionId.End]) {
      this.deltas.set(dim, new Map());
      this.editedChunks.set(dim, new Set());
    }
  }

  getVoxel = (wx: number, wy: number, wz: number): number => {
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    const iz = Math.floor(wz);
    if (iy < 0 || iy >= CHUNK_SIZE_Y) return BlockId.Air;
    return this.world.getVoxel(ix, iy, iz);
  };

  setVoxel(wx: number, wy: number, wz: number, blockId: BlockId, recordDelta = true): void {
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    const iz = Math.floor(wz);
    if (iy < 0 || iy >= CHUNK_SIZE_Y) return;

    const prev = this.world.getVoxel(ix, iy, iz);
    if (prev === blockId) return;

    this.world.setVoxel(ix, iy, iz, blockId);
    if (recordDelta) {
      this.getDimDeltas(this.dimension).set(deltaKey(ix, iy, iz), blockId);
      const cx = Math.floor(ix / CHUNK_SIZE_X);
      const cz = Math.floor(iz / CHUNK_SIZE_Z);
      this.getDimEditedChunks(this.dimension).add(chunkKey(cx, cz));
    }

    const gKey = `${this.dimension}:${ix},${iy},${iz}`;
    if (blockId === BlockId.Sapling || blockId === BlockId.WheatCrop) {
      this.growthSites.set(gKey, { wx: ix, wy: iy, wz: iz, dim: this.dimension, timer: 18 + Math.random() * 20 });
    } else {
      this.growthSites.delete(gKey);
    }

    this.markChunkAndNeighborsDirty(ix, iz);

    if (blockId === BlockId.Air) {
      this.settleGravityColumn(ix, iy + 1, iz);
    } else if (getBlockSpec(blockId).gravity) {
      this.settleGravityColumn(ix, iy, iz);
    }
  }

  private settleGravityColumn(wx: number, startY: number, wz: number): void {
    for (let y = startY; y < CHUNK_SIZE_Y; y++) {
      const id = this.getVoxel(wx, y, wz) as BlockId;
      if (!getBlockSpec(id).gravity) break;
      let dropY = y;
      while (dropY > 2) {
        const below = this.getVoxel(wx, dropY - 1, wz) as BlockId;
        if (below === BlockId.Air || below === BlockId.Water) {
          dropY--;
        } else {
          break;
        }
      }
      if (dropY !== y) {
        this.world.setVoxel(wx, y, wz, BlockId.Air);
        this.world.setVoxel(wx, dropY, wz, id);
        this.getDimDeltas(this.dimension).set(deltaKey(wx, y, wz), BlockId.Air);
        this.getDimDeltas(this.dimension).set(deltaKey(wx, dropY, wz), id);
        this.markChunkAndNeighborsDirty(wx, wz);
      }
    }
  }

  /**
   * Toggles redstone power around a lever coordinate (lamps, doors, TNT callback).
   */
  propagateRedstoneFrom(
    wx: number,
    wy: number,
    wz: number,
    powered: boolean,
    onIgniteTNT?: (tx: number, ty: number, tz: number) => void,
  ): void {
    const visited = new Set<string>();
    const queue: Array<[number, number, number, number]> = [[wx, wy, wz, 0]];
    const dirs = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];

    while (queue.length > 0) {
      const [x, y, z, dist] = queue.shift()!;
      if (dist > 28) continue;
      for (const [dx, dy, dz] of dirs) {
        const nx = x + dx;
        const ny = y + dy;
        const nz = z + dz;
        const k = deltaKey(nx, ny, nz);
        if (visited.has(k)) continue;
        visited.add(k);

        const id = this.getVoxel(nx, ny, nz) as BlockId;
        if (id === BlockId.RedstoneDust) {
          queue.push([nx, ny, nz, dist + 1]);
        } else if (id === BlockId.RedstoneLampOff && powered) {
          this.setVoxel(nx, ny, nz, BlockId.RedstoneLampOn);
        } else if (id === BlockId.RedstoneLampOn && !powered) {
          this.setVoxel(nx, ny, nz, BlockId.RedstoneLampOff);
        } else if (id === BlockId.DoorClosed && powered) {
          this.setVoxel(nx, ny, nz, BlockId.DoorOpen);
        } else if (id === BlockId.DoorOpen && !powered) {
          this.setVoxel(nx, ny, nz, BlockId.DoorClosed);
        } else if (id === BlockId.TNT && powered && onIgniteTNT) {
          onIgniteTNT(nx, ny, nz);
        }
      }
    }
  }

  /**
   * Grows a sapling into a full 10cm-voxel oak tree (3x3 trunk + organic canopy).
   */
  growSapling(wx: number, wy: number, wz: number): boolean {
    if (this.getVoxel(wx, wy, wz) !== BlockId.Sapling) return false;
    const trunkH = 18;
    for (let dy = 0; dy < trunkH; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dy > 2 && Math.abs(dx) === 1 && Math.abs(dz) === 1) continue;
          this.setVoxel(wx + dx, wy + dy, wz + dz, BlockId.OakLog);
        }
      }
    }
    const crownY = wy + trunkH - 1;
    const r = 6;
    for (let dy = -3; dy <= 6; dy++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.hypot(dx, dy * 1.15, dz) <= r) {
            if (this.getVoxel(wx + dx, crownY + dy, wz + dz) === BlockId.Air) {
              this.setVoxel(wx + dx, crownY + dy, wz + dz, BlockId.OakLeaves);
            }
          }
        }
      }
    }
    return true;
  }

  tickGrowth(dt: number): void {
    for (const [k, site] of this.growthSites) {
      if (site.dim !== this.dimension) continue;
      site.timer -= dt;
      if (site.timer <= 0) {
        const cur = this.getVoxel(site.wx, site.wy, site.wz);
        if (cur === BlockId.Sapling) {
          this.growSapling(site.wx, site.wy, site.wz);
        }
        this.growthSites.delete(k);
      }
    }
  }

  private getDimDeltas(dim: DimensionId): Map<string, number> {
    let map = this.deltas.get(dim);
    if (!map) {
      map = new Map();
      this.deltas.set(dim, map);
    }
    return map;
  }

  private getDimEditedChunks(dim: DimensionId): Set<string> {
    let set = this.editedChunks.get(dim);
    if (!set) {
      set = new Set();
      this.editedChunks.set(dim, set);
    }
    return set;
  }

  exportDeltas(): Record<string, Array<[number, number, number, number]>> {
    const out: Record<string, Array<[number, number, number, number]>> = {};
    for (const [dim, map] of this.deltas) {
      const list: Array<[number, number, number, number]> = [];
      for (const [k, blockId] of map) {
        const parts = k.split(',');
        list.push([Number(parts[0]), Number(parts[1]), Number(parts[2]), blockId]);
      }
      out[dim] = list;
    }
    return out;
  }

  importDeltas(saved: Record<string, Array<[number, number, number, number]>>): void {
    for (const dim of [DimensionId.Overworld, DimensionId.Nether, DimensionId.End]) {
      const map = this.getDimDeltas(dim);
      const edited = this.getDimEditedChunks(dim);
      map.clear();
      edited.clear();
      const entries = saved[dim];
      if (!entries) continue;
      for (const [wx, wy, wz, blockId] of entries) {
        map.set(deltaKey(wx, wy, wz), blockId);
        edited.add(chunkKey(Math.floor(wx / CHUNK_SIZE_X), Math.floor(wz / CHUNK_SIZE_Z)));
      }
    }
  }

  switchDimension(nextDim: DimensionId, centerWorldX: number, centerWorldZ: number): void {
    if (this.dimension === nextDim && this.loaded.size > 0) return;
    this.unloadAllChunks();
    this.dimension = nextDim;
    this.loadInitialRing(centerWorldX, centerWorldZ);
  }

  unloadAllChunks(): void {
    for (const chunk of this.loaded.values()) {
      this.disposeChunkMeshes(chunk);
      this.world.releaseChunkSlot(chunk.slotIndex);
    }
    this.loaded.clear();
    this.opaqueBatch.clearChunks();
    this.transparentBatch.clearChunks();
  }

  private computeDesiredLodStep(cx: number, cz: number, centerCx: number, centerCz: number): 1 | 2 | 4 {
    const cheb = Math.max(Math.abs(cx - centerCx), Math.abs(cz - centerCz));
    // Full 10cm LOD0 near the player OR for any player-edited chunk!
    if (cheb <= this.lod0Radius) return 1;
    if (this.getDimEditedChunks(this.dimension).has(chunkKey(cx, cz))) return 1;
    if (cheb <= this.lod0Radius + 3) return 2;
    return 4;
  }

  /**
   * Synchronously generates & meshes the immediate neighborhood around spawn so first frame is crisp 10cm!
   */
  loadInitialRing(centerWorldX: number, centerWorldZ: number): void {
    const centerCx = Math.floor(centerWorldX / (CHUNK_SIZE_X * VOXEL_SIZE));
    const centerCz = Math.floor(centerWorldZ / (CHUNK_SIZE_Z * VOXEL_SIZE));
    const initialR = 3;

    for (let dz = -initialR; dz <= initialR; dz++) {
      for (let dx = -initialR; dx <= initialR; dx++) {
        this.ensureChunkGenerated(centerCx + dx, centerCz + dz);
      }
    }
    for (const chunk of this.loaded.values()) {
      chunk.lodStep = this.computeDesiredLodStep(chunk.cx, chunk.cz, centerCx, centerCz);
      if (chunk.dirty) this.rebuildChunkMesh(chunk);
    }
  }

  /**
   * Streams 10cm chunks dynamically with VOXL multi-LOD & per-frame budgets
   * so 2+ hour sessions maintain steady FPS with zero GPU leaks.
   */
  updateStreaming(playerWorldX: number, playerWorldZ: number, camera: PerspectiveCamera): void {
    const centerCx = Math.floor(playerWorldX / (CHUNK_SIZE_X * VOXEL_SIZE));
    const centerCz = Math.floor(playerWorldZ / (CHUNK_SIZE_Z * VOXEL_SIZE));
    const r = this.viewRadius;

    // 1. Unload distant chunks beyond radius + 1
    for (const [key, chunk] of this.loaded) {
      if (Math.abs(chunk.cx - centerCx) > r + 1 || Math.abs(chunk.cz - centerCz) > r + 1) {
        this.disposeChunkMeshes(chunk);
        this.world.releaseChunkSlot(chunk.slotIndex);
        this.loaded.delete(key);
      }
    }

    // 2. Generate up to 2 missing chunks per frame (closest first)
    let generatedBudget = this.isSoftwareGl ? 1 : 2;
    for (let ring = 0; ring <= r && generatedBudget > 0; ring++) {
      for (let dz = -ring; dz <= ring && generatedBudget > 0; dz++) {
        for (let dx = -ring; dx <= ring && generatedBudget > 0; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
          const cx = centerCx + dx;
          const cz = centerCz + dz;
          const k = chunkKey(cx, cz);
          if (!this.loaded.has(k)) {
            this.ensureChunkGenerated(cx, cz);
            generatedBudget--;
          }
        }
      }
    }

    // 3. Check LOD upgrades/downgrades & rebuild up to 2-3 dirty chunk meshes per frame (closest first)
    let meshBudget = this.isSoftwareGl ? 2 : 3;
    const dirtyChunks: Array<{ chunk: LoadedChunk; distSq: number }> = [];
    for (const chunk of this.loaded.values()) {
      const desiredLod = this.computeDesiredLodStep(chunk.cx, chunk.cz, centerCx, centerCz);
      if (desiredLod !== chunk.lodStep) {
        chunk.lodStep = desiredLod;
        chunk.dirty = true;
      }
      if (chunk.dirty) {
        const ddx = chunk.cx - centerCx;
        const ddz = chunk.cz - centerCz;
        dirtyChunks.push({ chunk, distSq: ddx * ddx + ddz * ddz });
      }
    }
    dirtyChunks.sort((a, b) => a.distSq - b.distSq);
    for (let i = 0; i < dirtyChunks.length && meshBudget > 0; i++) {
      this.rebuildChunkMesh(dirtyChunks[i].chunk);
      meshBudget--;
    }

    // 4. Update VOXL single-draw-call batch renderers (frustum culling + merge only when dirty/changed)
    this.opaqueBatch.update(null, camera);
    this.transparentBatch.update(null, camera);
  }

  private ensureChunkGenerated(cx: number, cz: number): LoadedChunk {
    const k = chunkKey(cx, cz);
    const existing = this.loaded.get(k);
    if (existing) return existing;

    const { voxels, surfaceHeights } = this.terrain.generateChunk(cx, cz, this.dimension);
    const originX = cx * CHUNK_SIZE_X;
    const originZ = cz * CHUNK_SIZE_Z;

    // Apply any player voxel edits inside this chunk
    const dimDeltas = this.getDimDeltas(this.dimension);
    if (dimDeltas.size > 0) {
      for (const [dk, blockId] of dimDeltas) {
        const parts = dk.split(',');
        const wx = Number(parts[0]);
        const wy = Number(parts[1]);
        const wz = Number(parts[2]);
        const lx = wx - originX;
        const lz = wz - originZ;
        if (lx >= 0 && lx < CHUNK_SIZE_X && lz >= 0 && lz < CHUNK_SIZE_Z && wy >= 0 && wy < CHUNK_SIZE_Y) {
          voxels[lx + CHUNK_SIZE_X * (wy + CHUNK_SIZE_Y * lz)] = blockId;
        }
      }
    }

    const chunkId = encodeChunkId(cx, cz);
    const slotIndex = this.world.acquireChunkSlot(chunkId, originX, 0, originZ, {
      voxels,
      surfaceHeightMap: surfaceHeights,
      allocateDamage: false,
    });

    const record: LoadedChunk = {
      key: k,
      cx,
      cz,
      chunkId,
      slotIndex,
      opaqueChunk: null,
      transparentChunk: null,
      lodStep: 1,
      dirty: true,
    };
    this.loaded.set(k, record);

    // Mark immediate neighbors dirty so seam faces cull cleanly
    const neighbors = [
      chunkKey(cx + 1, cz),
      chunkKey(cx - 1, cz),
      chunkKey(cx, cz + 1),
      chunkKey(cx, cz - 1),
    ];
    for (const nk of neighbors) {
      const n = this.loaded.get(nk);
      if (n) n.dirty = true;
    }

    return record;
  }

  private markChunkAndNeighborsDirty(wx: number, wz: number): void {
    const cx = Math.floor(wx / CHUNK_SIZE_X);
    const cz = Math.floor(wz / CHUNK_SIZE_Z);
    const lx = ((wx % CHUNK_SIZE_X) + CHUNK_SIZE_X) % CHUNK_SIZE_X;
    const lz = ((wz % CHUNK_SIZE_Z) + CHUNK_SIZE_Z) % CHUNK_SIZE_Z;

    const mark = (tcx: number, tcz: number) => {
      const c = this.loaded.get(chunkKey(tcx, tcz));
      if (c) c.dirty = true;
    };

    mark(cx, cz);
    if (lx === 0) mark(cx - 1, cz);
    if (lx === CHUNK_SIZE_X - 1) mark(cx + 1, cz);
    if (lz === 0) mark(cx, cz - 1);
    if (lz === CHUNK_SIZE_Z - 1) mark(cx, cz + 1);
  }

  private apply10cmMicroColorVariation(
    geo: BufferGeometry,
    originX: number,
    originZ: number,
  ): void {
    const posAttr = geo.attributes.position;
    const colAttr = geo.attributes.color;
    if (!posAttr || !colAttr) return;
    const pos = posAttr.array;
    const col = colAttr.array;
    const invSize = 1 / VOXEL_SIZE;

    // Group by 4 vertices (each quad belongs to one crisp 10cm voxel)
    for (let v = 0; v < posAttr.count; v += 4) {
      const cx = (pos[v * 3] + pos[(v + 2) * 3]) * 0.5 * invSize + originX;
      const cy = (pos[v * 3 + 1] + pos[(v + 2) * 3 + 1]) * 0.5 * invSize;
      const cz = (pos[v * 3 + 2] + pos[(v + 2) * 3 + 2]) * 0.5 * invSize + originZ;
      const h = this.terrain.noise.hash3(Math.floor(cx), Math.floor(cy), Math.floor(cz));
      // Subtle ±5% luminance grain so individual 10cm voxels read crisply up close
      const tint = 0.95 + h * 0.1;
      for (let k = 0; k < 4 && v + k < posAttr.count; k++) {
        const idx = (v + k) * 3;
        col[idx] = Math.min(1, col[idx] * tint);
        col[idx + 1] = Math.min(1, col[idx + 1] * tint);
        col[idx + 2] = Math.min(1, col[idx + 2] * tint);
      }
    }
  }

  private rebuildChunkMesh(chunk: LoadedChunk): void {
    this.disposeChunkMeshes(chunk);

    const originX = chunk.cx * CHUNK_SIZE_X;
    const originZ = chunk.cz * CHUNK_SIZE_Z;
    const worldPos = {
      x: originX * VOXEL_SIZE,
      y: 0,
      z: originZ * VOXEL_SIZE,
    };

    const step = chunk.lodStep;
    const lodLevel = step === 1 ? 0 : step === 2 ? 1 : 2;

    const opaqueGeo = buildVoxelChunkGeometry({
      getVoxel: this.getVoxel,
      originX,
      originY: 0,
      originZ,
      sizeX: CHUNK_SIZE_X,
      sizeY: CHUNK_SIZE_Y,
      sizeZ: CHUNK_SIZE_Z,
      voxelSize: VOXEL_SIZE,
      step,
      lodLevel,
      bakeAO: step === 1,
      palette: this.palette,
      transparentPass: false,
      encodeColorInVertices: true,
    });

    if (opaqueGeo.attributes.position && opaqueGeo.attributes.position.count > 0) {
      this.apply10cmMicroColorVariation(opaqueGeo, originX, originZ);
      _chunkCenter.set(
        worldPos.x + CHUNK_SIZE_X * VOXEL_SIZE * 0.5,
        CHUNK_SIZE_Y * VOXEL_SIZE * 0.5,
        worldPos.z + CHUNK_SIZE_Z * VOXEL_SIZE * 0.5,
      );
      const radius = Math.hypot(
        CHUNK_SIZE_X * VOXEL_SIZE * 0.5,
        CHUNK_SIZE_Y * VOXEL_SIZE * 0.5,
        CHUNK_SIZE_Z * VOXEL_SIZE * 0.5,
      );
      chunk.opaqueChunk = {
        id: chunk.chunkId,
        geometry: opaqueGeo,
        position: worldPos,
        boundingSphere: new Sphere(_chunkCenter.clone(), radius),
        visible: true,
      };
      this.opaqueBatch.addChunk(chunk.opaqueChunk);
    } else {
      opaqueGeo.dispose();
    }

    const transGeo = buildVoxelChunkGeometry({
      getVoxel: this.getVoxel,
      originX,
      originY: 0,
      originZ,
      sizeX: CHUNK_SIZE_X,
      sizeY: CHUNK_SIZE_Y,
      sizeZ: CHUNK_SIZE_Z,
      voxelSize: VOXEL_SIZE,
      step,
      lodLevel,
      bakeAO: false,
      palette: this.palette,
      transparentPass: true,
      encodeColorInVertices: true,
    });

    if (transGeo.attributes.position && transGeo.attributes.position.count > 0) {
      _chunkCenter.set(
        worldPos.x + CHUNK_SIZE_X * VOXEL_SIZE * 0.5,
        CHUNK_SIZE_Y * VOXEL_SIZE * 0.5,
        worldPos.z + CHUNK_SIZE_Z * VOXEL_SIZE * 0.5,
      );
      const radius = Math.hypot(
        CHUNK_SIZE_X * VOXEL_SIZE * 0.5,
        CHUNK_SIZE_Y * VOXEL_SIZE * 0.5,
        CHUNK_SIZE_Z * VOXEL_SIZE * 0.5,
      );
      chunk.transparentChunk = {
        id: `t_${chunk.chunkId}`,
        geometry: transGeo,
        position: worldPos,
        boundingSphere: new Sphere(_chunkCenter.clone(), radius),
        visible: true,
      };
      this.transparentBatch.addChunk(chunk.transparentChunk);
    } else {
      transGeo.dispose();
    }

    chunk.dirty = false;
  }

  private disposeChunkMeshes(chunk: LoadedChunk): void {
    if (chunk.opaqueChunk) {
      this.opaqueBatch.removeChunk(chunk.opaqueChunk);
      chunk.opaqueChunk.geometry.dispose();
      chunk.opaqueChunk = null;
    }
    if (chunk.transparentChunk) {
      this.transparentBatch.removeChunk(chunk.transparentChunk);
      chunk.transparentChunk.geometry.dispose();
      chunk.transparentChunk = null;
    }
  }

  getLoadedChunkCount(): number {
    return this.loaded.size;
  }

  dispose(): void {
    this.unloadAllChunks();
    this.opaqueBatch.dispose();
    this.transparentBatch.dispose();
    this.opaqueMaterial.dispose();
    this.transparentMaterial.dispose();
  }
}
