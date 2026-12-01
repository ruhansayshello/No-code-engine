import {
  ACESFilmicToneMapping,
  BoxGeometry,
  Color,
  DirectionalLight,
  EdgesGeometry,
  Fog,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  PointLight,
  raycastVoxels,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type VoxelDDARaycastHit,
} from '@voxl';
import { getBlockSpec, isBlockSolid } from './blocks';
import { ChunkManager } from './chunkManager';
import {
  addItemToSlots,
  canHarvestBlock,
  computeBreakTimeSeconds,
  createEmptyInventory,
  damageItemDurability,
  getHeldAttackDamage,
  getTotalArmorPoints,
  getTotalProtectionLevel,
  removeItemFromSlots,
  tickFurnace,
  type InventoryContainer,
} from './inventory';
import { MobAndParticleManager } from './mobManager';
import {
  clearSavedWorld,
  getSavedWorldSummary,
  loadWorldFromStorage,
  saveWorldToStorage,
  type SaveSlotSummary,
} from './persistence';
import {
  collidesWithWorld,
  computeFallDamage,
  computeMitigatedDamage,
  grantPlayerXp,
  PLAYER_EYE_HEIGHT,
  PLAYER_HALF_WIDTH,
  PLAYER_HEIGHT,
  stepPlayerPhysics,
  stepSurvivalVitals,
} from './physics';
import {
  ADVANCEMENTS,
  createItemStack,
  getEnchantmentLevel,
  getItemDef,
} from './recipes';
import { SoundEngine } from './sound';
import { BIOME_NAMES } from './terrainGen';
import {
  BlockId,
  CHUNK_SIZE_Y,
  DimensionId,
  VOXEL_SIZE,
  type ActiveModalType,
  type ChestState,
  type FurnaceState,
  type GameMode,
  type GameScreenState,
  type PlayerState,
  type PlayerStats,
  type WeatherKind,
  type WorldSaveData,
} from './types';

export interface HudSnapshot {
  screen: GameScreenState;
  modal: ActiveModalType;
  gameMode: GameMode;
  seed: number;
  dayCount: number;
  timeOfDay: number; // 0..1
  timeLabel: string;
  biomeName: string;
  dimension: DimensionId;
  weather: WeatherKind;
  player: PlayerState;
  armorPoints: number;
  inventory: InventoryContainer;
  selectedHotbar: number;
  brushSize: 1 | 3 | 5;
  miningProgress: number; // 0..1
  targetBlockName: string | null;
  pointerLocked: boolean;
  muted: boolean;
  boss: { name: string; hp: number; maxHp: number } | null;
  activeFurnace: FurnaceState | null;
  activeChest: ChestState | null;
  advancements: string[];
  recentToast: { title: string; subtitle: string } | null;
  stats: PlayerStats;
  savedSummary: SaveSlotSummary | null;
  deathCause: string;
  hurtFlashAlpha: number;
  underwaterTint: boolean;
}

interface PrimedTNT {
  x: number;
  y: number;
  z: number;
  fuse: number;
  mesh: Mesh;
}

const DAY_LENGTH_SECONDS = 720; // 12 real minutes per full Minecraft day/night cycle
const _rayOrigin = new Vector3();
const _rayDir = new Vector3();
const _skyColor = new Color();
const _daySky = new Color(0x98ccf8);
const _dawnSky = new Color(0xe89b6e);
const _nightSky = new Color(0x0c1428);
const _netherSky = new Color(0x3b1212);
const _endSky = new Color(0x0e0918);

function detectSoftwareGl(gl: WebGL2RenderingContext): boolean {
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '');
      if (/swiftshader|llvmpipe|software|mesa offscreen|angle.*swiftshader/i.test(renderer)) {
        return true;
      }
    }
  } catch {
    // ignore
  }
  return false;
}

export class VoxlSurvivalGame {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly sound = new SoundEngine();
  readonly isSoftwareGl: boolean;

  private chunks!: ChunkManager;
  private mobs!: MobAndParticleManager;

  // Lighting & Sky
  private sunLight!: DirectionalLight;
  private hemiLight!: HemisphereLight;
  private torchLight!: PointLight;
  private skyFog!: Fog;
  private sunMesh!: Mesh;
  private moonMesh!: Mesh;
  private cloudGroup!: Group;
  private starGroup!: Group;

  // First-person held item viewmodel & target selection
  private handGroup!: Group;
  private toolPivot!: Group;
  private handMesh!: Mesh;
  private toolHeadMesh!: Mesh;
  private toolGuardMesh!: Mesh;
  private highlightMesh!: LineSegments;
  private lastHandItemId = '';

  // World & Player State
  public screen: GameScreenState = 'title';
  public modal: ActiveModalType = 'none';
  public gameMode: GameMode = 'survival';
  public seed = 48271;
  public worldTime = 0.22; // Start at bright morning!
  public dayCount = 1;
  public weather: WeatherKind = 'clear';
  private weatherTimer = 180;

  public player!: PlayerState;
  public inventory!: InventoryContainer;
  public selectedHotbar = 0;
  public brushSize: 1 | 3 | 5 = 3; // Default 30cm (3x3x3 of 10cm voxels) for smooth crafting/mining; press B for 10cm surgical or 50cm fast!
  public stats!: PlayerStats;
  public deathCause = 'Fell from a high place';

  private furnaces = new Map<string, FurnaceState>();
  private chests = new Map<string, ChestState>();
  private activeFurnaceKey: string | null = null;
  private activeChestKey: string | null = null;
  private unlockedAdvancements = new Set<string>();
  private primedTNTs: PrimedTNT[] = [];

  // Input state
  private keys = new Set<string>();
  private mouseLeftDown = false;
  private mouseRightDown = false;
  private dragLooking = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private pointerLocked = false;
  private jumpJustPressed = false;
  private spaceTapTime = 0;

  // Action & juice timers
  private currentTarget: VoxelDDARaycastHit | null = null;
  private miningKey = '';
  private miningElapsed = 0;
  private miningDuration = 1;
  private miningSoundTimer = 0;
  private attackCooldown = 0;
  private placeCooldown = 0;
  private handSwing = 0;
  private walkBob = 0;
  private stepDistAccum = 0;
  private hitstopTimer = 0;
  private cameraTrauma = 0;
  private hurtFlashAlpha = 0;
  private portalCooldown = 0;
  private autoSaveTimer = 30;
  private titleTourAngle = 2.05; // Start on scenic southwest meadow vista framing Ruined Portal + Cabin + Trees!
  private hudSyncTimer = 0;
  private rainParticleTimer = 0;

  private toastTimer = 0;
  private currentToast: { title: string; subtitle: string } | null = null;

  private mountEl: HTMLElement;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private resizeObserver: ResizeObserver | null = null;
  private rafId: number | null = null;
  private timeoutId: ReturnType<typeof setTimeout> | null = null;
  private lastFrameMs = 0;
  private disposed = false;

  constructor(mountEl: HTMLElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.mountEl = mountEl;
    this.onHudUpdate = onHudUpdate;

    // 1. Initialize VOXL WebGLRenderer
    this.renderer = new WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
    });
    const gl = this.renderer.getContext();
    this.isSoftwareGl = detectSoftwareGl(gl);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = SRGBColorSpace;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('data-testid', 'voxl-canvas');
    this.mountEl.appendChild(canvas);

    // 2. Scene, Camera, Lighting, Fog
    this.scene = new Scene();
    this.scene.background = new Color(0x98ccf8);
    this.skyFog = new Fog(0x98ccf8, this.isSoftwareGl ? 9 : 16, this.isSoftwareGl ? 21 : 38);
    this.scene.fog = this.skyFog;

    this.camera = new PerspectiveCamera(72, 16 / 9, 0.08, 120);
    this.scene.add(this.camera);

    this.hemiLight = new HemisphereLight(0xcfe8ff, 0x5c4f42, 0.82);
    this.scene.add(this.hemiLight);

    this.sunLight = new DirectionalLight(0xfff4dc, 1.15);
    this.sunLight.position.set(28, 48, 22);
    this.scene.add(this.sunLight);

    this.torchLight = new PointLight(0xffb85c, 0, 10, 1.6);
    this.scene.add(this.torchLight);

    this.buildSkyAndViewmodel();

    // 3. Boot initial world for the live Title Camera Tour
    this.initNewWorldState(this.seed, 'survival', false);

    // 4. Resize handling & input listeners
    this.handleResize();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.mountEl);
    }
    window.addEventListener('resize', this.handleResize);
    this.bindInputListeners();

    // 5. Check ?autostart=1 for automated testing or quick launch
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      this.startNewGame(this.seed, 'survival');
    } else {
      this.setScreen('title');
    }

    // 6. Start main loop
    this.lastFrameMs = performance.now();
    this.scheduleNextFrame(0);
  }

  private buildSkyAndViewmodel(): void {
    // Sun & Moon
    const sunGeo = new BoxGeometry(4.5, 4.5, 4.5);
    this.sunMesh = new Mesh(sunGeo, new MeshBasicMaterial({ color: 0xfff09e, fog: false }));
    this.scene.add(this.sunMesh);

    const moonGeo = new BoxGeometry(3.4, 3.4, 3.4);
    this.moonMesh = new Mesh(moonGeo, new MeshBasicMaterial({ color: 0xdce6f5, fog: false }));
    this.scene.add(this.moonMesh);

    // Crisp 1px-style flat floating voxel clouds
    this.cloudGroup = new Group();
    const cloudMat = new MeshBasicMaterial({ color: 0xf4f8fc, transparent: true, opacity: 0.82, fog: true });
    const cloudGeo = new BoxGeometry(1, 0.65, 1);
    for (let i = 0; i < 18; i++) {
      const m = new Mesh(cloudGeo, cloudMat);
      const ang = (i / 18) * Math.PI * 2;
      const dist = 12 + (i % 4) * 8;
      m.position.set(Math.cos(ang) * dist, 16.5 + (i % 3) * 1.1, Math.sin(ang) * dist);
      m.scale.set(3.5 + (i % 3) * 2.0, 0.7, 2.2 + (i % 2) * 1.8);
      this.cloudGroup.add(m);
    }
    this.scene.add(this.cloudGroup);

    // Stars (visible at night)
    this.starGroup = new Group();
    const starMat = new MeshBasicMaterial({ color: 0xeef6ff, fog: false });
    const starGeo = new BoxGeometry(0.28, 0.28, 0.28);
    for (let i = 0; i < 48; i++) {
      const s = new Mesh(starGeo, starMat);
      const theta = ((i * 73) % 360) * (Math.PI / 180);
      const phi = (15 + ((i * 29) % 65)) * (Math.PI / 180);
      const r = 68;
      s.position.set(
        Math.cos(theta) * Math.cos(phi) * r,
        Math.sin(phi) * r,
        Math.sin(theta) * Math.cos(phi) * r,
      );
      this.starGroup.add(s);
    }
    this.starGroup.visible = false;
    this.scene.add(this.starGroup);

    // 10cm Block Selection Wireframe Outline (scales dynamically with 10cm / 30cm / 50cm brush)
    const edgeGeo = new EdgesGeometry(new BoxGeometry(VOXEL_SIZE + 0.008, VOXEL_SIZE + 0.008, VOXEL_SIZE + 0.008));
    this.highlightMesh = new LineSegments(
      edgeGeo,
      new LineBasicMaterial({ color: 0x111418 }),
    );
    this.highlightMesh.visible = false;
    this.scene.add(this.highlightMesh);

    // Multi-part First-person 10cm Voxel Held Item / Tool Viewmodel attached to camera
    this.handGroup = new Group();
    this.handGroup.position.set(0.36, -0.34, -0.58);
    this.toolPivot = new Group();
    this.handGroup.add(this.toolPivot);

    this.handMesh = new Mesh(
      new BoxGeometry(0.16, 0.16, 0.42),
      new MeshLambertMaterial({ color: 0xd9a77e }),
    );
    this.toolPivot.add(this.handMesh);

    this.toolHeadMesh = new Mesh(
      new BoxGeometry(0.28, 0.08, 0.08),
      new MeshLambertMaterial({ color: 0x9b7444 }),
    );
    this.toolHeadMesh.visible = false;
    this.toolPivot.add(this.toolHeadMesh);

    this.toolGuardMesh = new Mesh(
      new BoxGeometry(0.14, 0.05, 0.05),
      new MeshLambertMaterial({ color: 0x6b4b2b }),
    );
    this.toolGuardMesh.visible = false;
    this.toolPivot.add(this.toolGuardMesh);

    this.camera.add(this.handGroup);
  }

  private initNewWorldState(seed: number, mode: GameMode, resetEntities = true): void {
    this.seed = seed | 0;
    this.gameMode = mode;
    this.worldTime = 0.22; // crisp sunlit morning
    this.dayCount = 1;
    this.weather = 'clear';
    this.furnaces.clear();
    this.chests.clear();
    this.unlockedAdvancements.clear();
    this.clearPrimedTNTs();

    if (this.chunks) this.chunks.dispose();
    if (this.mobs && resetEntities) this.mobs.dispose();

    this.chunks = new ChunkManager(this.seed, this.scene, this.isSoftwareGl);
    if (!this.mobs || resetEntities) {
      this.mobs = new MobAndParticleManager(this.scene, this.isSoftwareGl);
    }

    // Load initial terrain around world origin (0, 0)
    this.chunks.loadInitialRing(0, 0);

    const spawnGroundY = this.findSafeGroundY(0, 2);
    this.player = {
      x: 0.25,
      y: spawnGroundY,
      z: 2.25,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0, // Faces -Z straight toward the scenic Ruined Portal & Cabin vista!
      pitch: -0.04,
      health: 20,
      maxHealth: 20,
      hunger: 20,
      maxHunger: 20,
      saturation: 6,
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
      isFlying: mode === 'creative',
      fallStartY: null,
      fireTicks: 0,
      hurtCooldown: 0,
      dimension: DimensionId.Overworld,
      spawnX: 0.25,
      spawnY: spawnGroundY,
      spawnZ: 2.25,
      spawnDim: DimensionId.Overworld,
    };

    this.inventory = createEmptyInventory();
    this.selectedHotbar = 0;
    this.brushSize = 3; // 30cm (3x3x3 of 10cm voxels) — press B to switch 10cm / 30cm / 50cm
    this.stats = {
      daysSurvived: 1,
      blocksMined: 0,
      blocksPlaced: 0,
      mobsSlain: 0,
      itemsCrafted: 0,
      distanceWalked: 0,
      dragonDefeated: false,
      playTimeSeconds: 0,
    };

    // Starter survival kit vs Creative kit
    if (mode === 'creative') {
      addItemToSlots(this.inventory.slots, 'diamond_pickaxe', 1);
      addItemToSlots(this.inventory.slots, 'diamond_sword', 1);
      addItemToSlots(this.inventory.slots, 'oak_planks', 64);
      addItemToSlots(this.inventory.slots, 'cobblestone', 64);
      addItemToSlots(this.inventory.slots, 'glass', 64);
      addItemToSlots(this.inventory.slots, 'torch', 64);
      addItemToSlots(this.inventory.slots, 'tnt', 64);
      addItemToSlots(this.inventory.slots, 'flint_and_steel', 1);
      addItemToSlots(this.inventory.slots, 'eye_of_ender', 16);
    } else {
      // Classic approachable survival start: wooden pickaxe, wooden axe, torches, apples & starter logs
      addItemToSlots(this.inventory.slots, 'wood_pickaxe', 1);
      addItemToSlots(this.inventory.slots, 'wood_axe', 1);
      addItemToSlots(this.inventory.slots, 'torch', 8);
      addItemToSlots(this.inventory.slots, 'apple', 4);
      addItemToSlots(this.inventory.slots, 'oak_log', 4);
    }

    // Seed loot chests in Ruined Portal & Starter Outpost
    this.seedLandmarkChests();

    // Spawn a few ambient passive mobs right in the sunlit 10cm clearing so the world feels alive!
    const mobPositions: Array<['pig' | 'cow' | 'sheep' | 'chicken', number, number]> = [
      ['sheep', -2.6, -2.0],
      ['cow', 2.8, -3.2],
      ['pig', -3.8, -4.4],
      ['chicken', 2.1, -0.8],
    ];
    for (const [kind, mx, mz] of mobPositions) {
      this.mobs.spawnMob(kind, mx, this.findSafeGroundY(mx, mz), mz);
    }

    this.chunks.updateStreaming(this.player.x, this.player.z, this.camera);
  }

  private tileEntityKey(dim: DimensionId, wx: number, wy: number, wz: number): string {
    // Group contiguous 40cm (4-voxel) workstation clusters so multi-voxel 10cm chests/furnaces share one inventory!
    return `${dim}:${Math.floor(wx / 4)},${Math.floor(wy / 4)},${Math.floor(wz / 4)}`;
  }

  private seedLandmarkChests(): void {
    // Ruined Portal 40cm supply chest at (cx - 11..-8 = -3..0, baseY + 2..4, cz + 4..7 = -52..-49)
    const rBaseY = this.chunks.terrain.getSurfaceHeight(8, -56, DimensionId.Overworld);
    const ruinKey = this.tileEntityKey(DimensionId.Overworld, -2, rBaseY + 3, -51);
    const ruinSlots = new Array(27).fill(null);
    ruinSlots[0] = createItemStack('flint_and_steel', 1);
    ruinSlots[1] = createItemStack('iron_ingot', 4);
    ruinSlots[2] = createItemStack('golden_apple', 1);
    ruinSlots[3] = createItemStack('obsidian', 4);
    ruinSlots[4] = createItemStack('torch', 12);
    this.chests.set(ruinKey, { key: ruinKey, slots: ruinSlots });

    // Starter Outpost cabin 40cm supply chest at (x0 + 32 = 74, baseY + 1, z0 + 28 = -6)
    const cBaseY = this.chunks.terrain.getSurfaceHeight(62, -14, DimensionId.Overworld);
    const cabinKey = this.tileEntityKey(DimensionId.Overworld, 75, cBaseY + 2, -5);
    const cabinSlots = new Array(27).fill(null);
    cabinSlots[0] = createItemStack('bread', 4);
    cabinSlots[1] = createItemStack('coal', 12);
    cabinSlots[2] = createItemStack('oak_planks', 16);
    cabinSlots[3] = createItemStack('cobblestone', 16);
    cabinSlots[4] = createItemStack('wheat_seeds', 6);
    cabinSlots[5] = createItemStack('wool', 3);
    this.chests.set(cabinKey, { key: cabinKey, slots: cabinSlots });
  }

  private findSafeGroundY = (worldX: number, worldZ: number): number => {
    const vx = Math.floor(worldX / VOXEL_SIZE);
    const vz = Math.floor(worldZ / VOXEL_SIZE);
    for (let vy = CHUNK_SIZE_Y - 2; vy >= 1; vy--) {
      if (isBlockSolid(this.chunks.getVoxel(vx, vy, vz))) {
        return (vy + 1) * VOXEL_SIZE;
      }
    }
    const surf = this.chunks.terrain.getSurfaceHeight(vx, vz, this.chunks.dimension);
    return (surf + 1) * VOXEL_SIZE;
  };

  // =========================================================================
  // PUBLIC GAME FLOW COMMANDS (wired to HUD & keyboard)
  // =========================================================================

  startNewGame(seed: number, mode: GameMode): void {
    this.initNewWorldState(seed, mode, true);
    this.setScreen('playing');
    this.closeModal();
    this.pushToast('World Created', `Seed ${this.seed} · 10cm Voxel ${mode === 'creative' ? 'Creative' : 'Survival'}`);
  }

  async continueSavedWorld(): Promise<boolean> {
    const save = await loadWorldFromStorage();
    if (!save) return false;

    this.seed = save.seed;
    this.gameMode = save.gameMode;
    this.worldTime = save.worldTime;
    this.dayCount = save.dayCount;
    this.weather = save.weather;

    if (this.chunks) this.chunks.dispose();
    if (this.mobs) this.mobs.dispose();

    this.chunks = new ChunkManager(this.seed, this.scene, this.isSoftwareGl);
    this.chunks.importDeltas(save.deltas ?? {});
    this.chunks.dimension = save.player.dimension;
    this.chunks.loadInitialRing(save.player.x, save.player.z);

    this.mobs = new MobAndParticleManager(this.scene, this.isSoftwareGl);

    this.player = { ...save.player };
    this.inventory = {
      slots: save.inventory.slice(0, 36),
      armor: { ...save.armor },
      offhand: save.offhand ?? null,
    };
    while (this.inventory.slots.length < 36) this.inventory.slots.push(null);

    this.selectedHotbar = save.selectedHotbar ?? 0;
    this.brushSize = save.brushSize ?? 1;
    this.stats = { ...save.stats };

    this.furnaces.clear();
    for (const f of save.furnaces ?? []) this.furnaces.set(f.key, f);
    this.chests.clear();
    for (const c of save.chests ?? []) this.chests.set(c.key, c);
    this.unlockedAdvancements = new Set(save.advancements ?? []);

    this.chunks.updateStreaming(this.player.x, this.player.z, this.camera);
    this.setScreen('playing');
    this.closeModal();
    this.pushToast('World Loaded', `Day ${this.dayCount} · Welcome back!`);
    return true;
  }

  async saveWorldNow(silent = false): Promise<boolean> {
    const saveData: WorldSaveData = {
      version: 1,
      savedAt: Date.now(),
      seed: this.seed,
      gameMode: this.gameMode,
      worldTime: this.worldTime,
      dayCount: this.dayCount,
      weather: this.weather,
      player: { ...this.player },
      inventory: this.inventory.slots.map((s) => (s ? { ...s } : null)),
      armor: { ...this.inventory.armor },
      offhand: this.inventory.offhand ? { ...this.inventory.offhand } : null,
      selectedHotbar: this.selectedHotbar,
      brushSize: this.brushSize,
      deltas: this.chunks.exportDeltas(),
      furnaces: Array.from(this.furnaces.values()),
      chests: Array.from(this.chests.values()),
      advancements: Array.from(this.unlockedAdvancements),
      stats: { ...this.stats },
    };
    const ok = await saveWorldToStorage(saveData);
    if (!silent) {
      this.pushToast(ok ? 'World Saved' : 'Save Warning', ok ? `Day ${this.dayCount} saved locally` : 'Storage quota full');
      this.emitHud();
    }
    return ok;
  }

  async deleteSavedWorld(): Promise<void> {
    await clearSavedWorld();
    this.emitHud();
  }

  setScreen(next: GameScreenState): void {
    this.screen = next;
    document.body.dataset.state = next;
    if (next !== 'playing') {
      this.releaseInputs();
      this.exitPointerLock();
    } else {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      this.releaseInputs();
    }
    this.emitHud();
  }

  openModal(modal: ActiveModalType): void {
    if (this.screen !== 'playing') return;
    this.modal = modal;
    this.releaseInputs();
    this.exitPointerLock();
    this.emitHud();
  }

  closeModal(): void {
    this.modal = 'none';
    this.activeFurnaceKey = null;
    this.activeChestKey = null;
    this.emitHud();
  }

  respawnPlayer(): void {
    this.player.health = this.player.maxHealth;
    this.player.hunger = this.player.maxHunger;
    this.player.saturation = 6;
    this.player.oxygen = this.player.maxOxygen;
    this.player.fireTicks = 0;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.vz = 0;
    this.player.fallStartY = null;
    if (this.player.dimension !== this.player.spawnDim) {
      this.switchDimension(this.player.spawnDim, this.player.spawnX, this.player.spawnZ);
    } else {
      this.player.x = this.player.spawnX;
      this.player.y = this.findSafeGroundY(this.player.spawnX, this.player.spawnZ);
      this.player.z = this.player.spawnZ;
    }
    this.setScreen('playing');
    this.pushToast('Respawned', 'Back at your spawn point');
  }

  selectHotbarSlot(index: number): void {
    this.selectedHotbar = ((index % 9) + 9) % 9;
    this.emitHud();
  }

  toggleBrushSize(): void {
    this.brushSize = this.brushSize === 1 ? 3 : this.brushSize === 3 ? 5 : 1;
    const label =
      this.brushSize === 1
        ? '10cm Single Voxel (1×1×1 Precision)'
        : this.brushSize === 3
          ? '30cm Sculpt Cube (3×3×3 of 10cm)'
          : '50cm Builder Block (5×5×5 of 10cm)';
    this.pushToast('10cm Voxel Brush', label);
    this.emitHud();
  }

  toggleMute(): void {
    this.sound.toggleMute();
    this.emitHud();
  }

  toggleGameMode(): void {
    this.gameMode = this.gameMode === 'survival' ? 'creative' : 'survival';
    this.player.isFlying = this.gameMode === 'creative';
    this.pushToast('Game Mode', this.gameMode === 'creative' ? 'Creative (Fly & Infinite)' : 'Survival Mode');
    this.emitHud();
  }

  unlockAdvancement(id: string): void {
    if (this.unlockedAdvancements.has(id)) return;
    const def = ADVANCEMENTS.find((a) => a.id === id);
    if (!def) return;
    this.unlockedAdvancements.add(id);
    this.sound.playLevelUp();
    this.pushToast(`Advancement: ${def.title}`, def.description);
    this.emitHud();
  }

  pushToast(title: string, subtitle: string): void {
    this.currentToast = { title, subtitle };
    this.toastTimer = 4.2;
    this.emitHud();
  }

  // Triggered by HUD inventory/furnace/chest/enchanting interactions
  notifyStateMutated(): void {
    this.emitHud();
  }

  getActiveFurnace(): FurnaceState | null {
    if (!this.activeFurnaceKey) return null;
    return this.furnaces.get(this.activeFurnaceKey) ?? null;
  }

  getActiveChest(): ChestState | null {
    if (!this.activeChestKey) return null;
    return this.chests.get(this.activeChestKey) ?? null;
  }

  // =========================================================================
  // INPUT & POINTER LOCK
  // =========================================================================

  private bindInputListeners(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', this.onCanvasMouseDown);
    window.addEventListener('mouseup', this.onWindowMouseUp);
    window.addEventListener('mousemove', this.onWindowMouseMove);
    canvas.addEventListener('wheel', this.onWheel, { passive: true });
    canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private exitPointerLock(): void {
    if (document.pointerLockElement && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
  }

  private releaseInputs(): void {
    this.keys.clear();
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.dragLooking = false;
    this.player.isBlocking = false;
  }

  private onWindowBlur = (): void => {
    this.releaseInputs();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.releaseInputs();
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const code = e.code;

    if (this.screen === 'title') {
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        this.startNewGame(this.seed, this.gameMode);
      }
      return;
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.modal !== 'none') {
        this.closeModal();
        return;
      }
      if (this.screen === 'playing') {
        this.setScreen('paused');
      } else if (this.screen === 'paused') {
        this.setScreen('playing');
      }
      return;
    }

    if (this.screen !== 'playing') return;

    if (code === 'KeyE') {
      e.preventDefault();
      if (this.modal === 'none') this.openModal('inventory');
      else this.closeModal();
      return;
    }

    if (code === 'KeyG') {
      e.preventDefault();
      if (this.modal === 'guide') this.closeModal();
      else this.openModal('guide');
      return;
    }

    if (this.modal !== 'none') return;

    if (code === 'KeyB') {
      this.toggleBrushSize();
      return;
    }

    if (code === 'KeyF' && this.gameMode === 'creative') {
      this.player.isFlying = !this.player.isFlying;
      return;
    }

    if (code === 'KeyQ') {
      this.dropHeldItem();
      return;
    }

    // Hotbar 1..9
    if (code.startsWith('Digit')) {
      const n = Number(code.slice(5));
      if (n >= 1 && n <= 9) this.selectHotbarSlot(n - 1);
    }

    if (code === 'Space' && !this.keys.has('Space')) {
      this.jumpJustPressed = true;
      const now = performance.now();
      if (this.gameMode === 'creative' && now - this.spaceTapTime < 280) {
        this.player.isFlying = !this.player.isFlying;
      }
      this.spaceTapTime = now;
    }

    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onCanvasMouseDown = (e: MouseEvent): void => {
    if (this.screen !== 'playing' || this.modal !== 'none') return;

    if (!this.pointerLocked && this.renderer.domElement.requestPointerLock) {
      try {
        const res = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // fallback drag look still works seamlessly!
      }
    }

    if (e.button === 0) {
      this.mouseLeftDown = true;
      this.dragLooking = !this.pointerLocked;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.tryImmediatePrimaryAction();
    } else if (e.button === 2) {
      this.mouseRightDown = true;
      this.trySecondaryAction();
    }
  };

  private onWindowMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseLeftDown = false;
      this.dragLooking = false;
      this.miningElapsed = 0;
    } else if (e.button === 2) {
      this.mouseRightDown = false;
      this.player.isBlocking = false;
    }
  };

  private onWindowMouseMove = (e: MouseEvent): void => {
    if (this.screen !== 'playing' || this.modal !== 'none') return;
    let dx = 0;
    let dy = 0;
    if (this.pointerLocked) {
      dx = e.movementX || 0;
      dy = e.movementY || 0;
    } else if (this.dragLooking) {
      dx = e.clientX - this.lastMouseX;
      dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    } else {
      return;
    }
    const sens = 0.0024;
    this.player.yaw -= dx * sens;
    this.player.pitch = Math.max(-1.5, Math.min(1.5, this.player.pitch - dy * sens));
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.screen !== 'playing' || this.modal !== 'none') return;
    if (Math.abs(e.deltaY) < 4) return;
    this.selectHotbarSlot(this.selectedHotbar + (e.deltaY > 0 ? 1 : -1));
  };

  // =========================================================================
  // CORE SURVIVAL INTERACTIONS (Mine, Attack, Place, Use, Portals, Explosions)
  // =========================================================================

  private getCameraRay(): { origin: Vector3; dir: Vector3 } {
    _rayOrigin.set(this.player.x, this.player.y + PLAYER_EYE_HEIGHT, this.player.z);
    const cosP = Math.cos(this.player.pitch);
    _rayDir.set(
      -Math.sin(this.player.yaw) * cosP,
      Math.sin(this.player.pitch),
      -Math.cos(this.player.yaw) * cosP,
    ).normalize();
    return { origin: _rayOrigin, dir: _rayDir };
  }

  private getHeldStack() {
    return this.inventory.slots[this.selectedHotbar];
  }

  private tryImmediatePrimaryAction(): void {
    this.handSwing = 1.0;
    if (this.attackCooldown > 0) return;
    const { origin, dir } = this.getCameraRay();
    const hitMob = this.mobs.findMobInCrosshair(origin, dir, 4.2);
    if (hitMob) {
      const held = this.getHeldStack();
      const dmg = getHeldAttackDamage(held);
      const ignite = getEnchantmentLevel(held, 'fire_aspect') > 0;
      const killed = this.mobs.hitMob(hitMob, dmg, dir.x, dir.z, ignite, this.getMobCallbacks());
      this.sound.playHitEnemy();
      this.attackCooldown = 0.34;
      this.hitstopTimer = killed ? 0.055 : 0.03;
      this.cameraTrauma = Math.min(1, this.cameraTrauma + (killed ? 0.35 : 0.16));
      if (this.gameMode === 'survival' && held && damageItemDurability(held, 1)) {
        this.inventory.slots[this.selectedHotbar] = null;
      }
      this.emitHud();
    } else {
      this.sound.playSwing();
    }
  }

  private stepMining(dt: number): void {
    if (!this.mouseLeftDown || this.modal !== 'none') {
      this.miningElapsed = 0;
      this.miningKey = '';
      return;
    }
    const target = this.currentTarget;
    if (!target) {
      this.miningElapsed = 0;
      this.miningKey = '';
      return;
    }

    const key = `${target.wx},${target.wy},${target.wz}`;
    const blockId = target.materialId as BlockId;
    const spec = getBlockSpec(blockId);
    if (!Number.isFinite(spec.hardness) && this.gameMode !== 'creative') {
      this.miningElapsed = 0;
      return;
    }

    const held = this.getHeldStack();
    const brushScale = this.brushSize === 1 ? 0.45 : this.brushSize === 3 ? 0.72 : 1.0;
    const breakTime = this.gameMode === 'creative' ? 0.05 : Math.max(0.08, computeBreakTimeSeconds(blockId, held) * brushScale);

    if (key !== this.miningKey) {
      this.miningKey = key;
      this.miningElapsed = 0;
      this.miningDuration = breakTime;
    }

    this.miningElapsed += dt;
    this.handSwing = Math.max(this.handSwing, 0.45);
    this.miningSoundTimer -= dt;
    if (this.miningSoundTimer <= 0) {
      this.miningSoundTimer = 0.24;
      this.sound.playMineHit(spec.soundGroup);
      this.mobs.spawnParticles(
        (target.wx + 0.5) * VOXEL_SIZE,
        (target.wy + 0.5) * VOXEL_SIZE,
        (target.wz + 0.5) * VOXEL_SIZE,
        spec.topColor ?? spec.color,
        4,
        1.8,
        0.06,
      );
    }

    if (this.miningElapsed >= this.miningDuration) {
      // Carve the center 10cm voxel (spawns item drop & sound), then carve any extra brush voxels cleanly
      this.breakVoxelAt(target.wx, target.wy, target.wz, true);
      if (this.brushSize > 1) {
        const half = Math.floor(this.brushSize / 2);
        for (let dy = -half; dy <= half; dy++) {
          for (let dz = -half; dz <= half; dz++) {
            for (let dx = -half; dx <= half; dx++) {
              if (dx === 0 && dy === 0 && dz === 0) continue;
              const nid = this.chunks.getVoxel(target.wx + dx, target.wy + dy, target.wz + dz) as BlockId;
              if (nid !== BlockId.Air && nid !== BlockId.Bedrock && nid !== BlockId.Water && nid !== BlockId.Lava) {
                this.breakVoxelAt(target.wx + dx, target.wy + dy, target.wz + dz, false);
              }
            }
          }
        }
      }
      this.miningElapsed = 0;
      this.miningKey = '';
      this.emitHud();
    }
  }

  private breakVoxelAt(wx: number, wy: number, wz: number, primaryStroke = true): void {
    const blockId = this.chunks.getVoxel(wx, wy, wz) as BlockId;
    if (blockId === BlockId.Air || (blockId === BlockId.Bedrock && this.gameMode !== 'creative')) return;

    const spec = getBlockSpec(blockId);
    const held = this.getHeldStack();
    const harvestable = this.gameMode === 'creative' || canHarvestBlock(blockId, held);

    this.chunks.setVoxel(wx, wy, wz, BlockId.Air);
    this.stats.blocksMined++;

    const px = (wx + 0.5) * VOXEL_SIZE;
    const py = (wy + 0.5) * VOXEL_SIZE;
    const pz = (wz + 0.5) * VOXEL_SIZE;

    if (primaryStroke) {
      this.sound.playBlockBreak(spec.soundGroup);
      this.mobs.spawnParticles(px, py, pz, spec.topColor ?? spec.color, 9, 2.8, 0.07);
    }

    // Clean up tile entities only if no neighboring matching workstation voxels remain
    if (blockId === BlockId.Furnace || blockId === BlockId.Chest) {
      const tileKey = this.tileEntityKey(this.player.dimension, wx, wy, wz);
      let anyLeft = false;
      for (let dy = -2; dy <= 2 && !anyLeft; dy++) {
        for (let dz = -2; dz <= 2 && !anyLeft; dz++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (this.chunks.getVoxel(wx + dx, wy + dy, wz + dz) === blockId) {
              anyLeft = true;
              break;
            }
          }
        }
      }
      if (!anyLeft) {
        this.furnaces.delete(tileKey);
        this.chests.delete(tileKey);
      }
    }

    if (this.gameMode === 'survival' && primaryStroke) {
      if (held && damageItemDurability(held, 1)) {
        this.inventory.slots[this.selectedHotbar] = null;
      }

      if (harvestable && spec.dropItemId) {
        let dropId = spec.dropItemId;
        let dropCount = spec.dropCount ?? 1;

        if (blockId === BlockId.OakLeaves) {
          const r = Math.random();
          if (r < 0.25) dropId = 'apple';
          else if (r < 0.55) dropId = 'sapling';
          else dropId = '';
        }

        const fortune = getEnchantmentLevel(held, 'fortune');
        if (
          fortune > 0 &&
          (blockId === BlockId.DiamondOre ||
            blockId === BlockId.CoalOre ||
            blockId === BlockId.EmeraldOre ||
            blockId === BlockId.LapisOre ||
            blockId === BlockId.RedstoneOre)
        ) {
          dropCount += Math.floor(Math.random() * (fortune + 1));
        }

        if (dropId) {
          this.mobs.spawnDrop(dropId, dropCount, px, py, pz);
          // Ore XP rewards
          if (
            blockId === BlockId.CoalOre ||
            blockId === BlockId.RedstoneOre ||
            blockId === BlockId.LapisOre ||
            blockId === BlockId.NetherQuartzOre
          ) {
            if (grantPlayerXp(this.player, 3)) this.sound.playLevelUp();
          } else if (blockId === BlockId.DiamondOre || blockId === BlockId.EmeraldOre) {
            if (grantPlayerXp(this.player, 8)) this.sound.playLevelUp();
          }

          // Advancements
          if (blockId === BlockId.OakLog || blockId === BlockId.BirchLog || blockId === BlockId.SpruceLog) {
            this.unlockAdvancement('getting_wood');
          } else if (blockId === BlockId.Stone || blockId === BlockId.Cobblestone) {
            this.unlockAdvancement('stone_age');
          } else if (blockId === BlockId.DiamondOre) {
            this.unlockAdvancement('diamonds');
          }
        }
      }
    }
  }

  private trySecondaryAction(): void {
    if (this.placeCooldown > 0) return;
    this.placeCooldown = 0.2;
    this.handSwing = 0.8;

    const held = this.getHeldStack();
    const heldDef = held ? getItemDef(held.itemId) : undefined;
    const target = this.currentTarget;

    // 1. Shield block if offhand or mainhand shield
    if (heldDef?.toolCategory === 'shield' || this.inventory.offhand?.itemId === 'shield') {
      if (!target || !getBlockSpec(target.materialId).interactable) {
        this.player.isBlocking = true;
      }
    }

    // 2. Interact with world workstation / block first (unless crouching)
    if (target && !this.player.isCrouching) {
      const targetSpec = getBlockSpec(target.materialId);
      const tileKey = this.tileEntityKey(this.player.dimension, target.wx, target.wy, target.wz);

      if (targetSpec.interactable === 'crafting_table') {
        this.openModal('crafting_table');
        return;
      }
      if (targetSpec.interactable === 'furnace') {
        if (!this.furnaces.has(tileKey)) {
          this.furnaces.set(tileKey, {
            key: tileKey,
            input: null,
            fuel: null,
            output: null,
            burnTime: 0,
            maxBurnTime: 1,
            cookProgress: 0,
            cookTotal: 5,
          });
        }
        this.activeFurnaceKey = tileKey;
        this.openModal('furnace');
        return;
      }
      if (targetSpec.interactable === 'chest') {
        if (!this.chests.has(tileKey)) {
          this.chests.set(tileKey, { key: tileKey, slots: new Array(27).fill(null) });
        }
        this.activeChestKey = tileKey;
        this.openModal('chest');
        return;
      }
      if (targetSpec.interactable === 'enchanting') {
        this.openModal('enchanting');
        return;
      }
      if (targetSpec.interactable === 'bed') {
        this.player.spawnX = (target.wx + 0.5) * VOXEL_SIZE;
        this.player.spawnY = (target.wy + 1) * VOXEL_SIZE;
        this.player.spawnZ = (target.wz + 0.5) * VOXEL_SIZE;
        this.player.spawnDim = this.player.dimension;
        this.unlockAdvancement('sweet_dreams');
        if (this.isNightTime()) {
          this.worldTime = 0.22;
          this.dayCount++;
          this.stats.daysSurvived = this.dayCount;
          this.weather = 'clear';
          this.pushToast('Good Morning!', `Day ${this.dayCount} · Respawn point set`);
        } else {
          this.pushToast('Respawn Point Set', 'You can sleep through the night at dusk');
        }
        this.emitHud();
        return;
      }
      if (targetSpec.interactable === 'door') {
        const nextId = target.materialId === BlockId.DoorClosed ? BlockId.DoorOpen : BlockId.DoorClosed;
        this.chunks.setVoxel(target.wx, target.wy, target.wz, nextId);
        this.sound.playBlockPlace('wood');
        return;
      }
      if (targetSpec.interactable === 'lever') {
        const turningOn = target.materialId === BlockId.LeverOff;
        this.chunks.setVoxel(target.wx, target.wy, target.wz, turningOn ? BlockId.LeverOn : BlockId.LeverOff);
        this.sound.playBlockPlace('stone');
        this.chunks.propagateRedstoneFrom(target.wx, target.wy, target.wz, turningOn, (tx, ty, tz) => {
          this.igniteTNT(tx, ty, tz);
        });
        return;
      }
      if (targetSpec.interactable === 'tnt' && heldDef?.toolCategory === 'flint_steel') {
        this.igniteTNT(target.wx, target.wy, target.wz);
        return;
      }
    }

    if (!held || !heldDef) return;

    // 3. Eat Food
    if (heldDef.category === 'food' && (this.player.hunger < this.player.maxHunger || heldDef.healthRestore)) {
      this.player.hunger = Math.min(this.player.maxHunger, this.player.hunger + (heldDef.hungerRestore ?? 4));
      this.player.saturation = Math.min(20, this.player.saturation + (heldDef.saturationRestore ?? 2));
      if (heldDef.healthRestore) {
        this.player.health = Math.min(this.player.maxHealth, this.player.health + heldDef.healthRestore);
      }
      this.sound.playEat();
      if (this.gameMode === 'survival') {
        held.count -= 1;
        if (held.count <= 0) this.inventory.slots[this.selectedHotbar] = null;
      }
      this.emitHud();
      return;
    }

    // 4. Bow -> Shoot Arrow
    if (heldDef.toolCategory === 'bow') {
      const hasArrows = this.gameMode === 'creative' || removeItemFromSlots(this.inventory.slots, 'arrow', 1);
      if (hasArrows) {
        const { origin, dir } = this.getCameraRay();
        const dmg = 8 + getEnchantmentLevel(held, 'sharpness') * 2;
        this.mobs.spawnProjectile(
          'player_arrow',
          origin.x + dir.x * 0.6,
          origin.y + dir.y * 0.6,
          origin.z + dir.z * 0.6,
          dir.x,
          dir.y + 0.05,
          dir.z,
          20.0,
          dmg,
        );
        this.sound.playBowShoot();
        if (this.gameMode === 'survival' && damageItemDurability(held, 1)) {
          this.inventory.slots[this.selectedHotbar] = null;
        }
        this.emitHud();
      } else {
        this.pushToast('Out of Arrows', 'Craft Arrows from Flint, Stick & Feather');
      }
      return;
    }

    // 5. Ender Pearl -> Throw to teleport!
    if (held.itemId === 'ender_pearl') {
      const { origin, dir } = this.getCameraRay();
      this.mobs.spawnProjectile(
        'ender_pearl',
        origin.x + dir.x * 0.5,
        origin.y + dir.y * 0.5,
        origin.z + dir.z * 0.5,
        dir.x,
        dir.y + 0.14,
        dir.z,
        16.5,
        0,
      );
      this.sound.playBowShoot();
      if (this.gameMode === 'survival') {
        held.count -= 1;
        if (held.count <= 0) this.inventory.slots[this.selectedHotbar] = null;
      }
      this.emitHud();
      return;
    }

    // 6. Eye of Ender -> Opens/Teleports directly to The End dimension for the Ender Dragon Boss!
    if (held.itemId === 'eye_of_ender') {
      if (this.player.dimension !== DimensionId.End) {
        if (this.gameMode === 'survival') {
          held.count -= 1;
          if (held.count <= 0) this.inventory.slots[this.selectedHotbar] = null;
        }
        this.switchDimension(DimensionId.End, 0, 10);
        this.unlockAdvancement('the_end');
        this.pushToast('Entered The End', 'Defeat the Ender Dragon circling the obsidian pillars!');
      } else {
        this.pushToast('Already in The End', 'Step into the central fountain portal to return home');
      }
      return;
    }

    // 7. Flint & Steel -> Light Nether Portal or Ignite TNT
    if (heldDef.toolCategory === 'flint_steel' && target) {
      if (target.materialId === BlockId.Obsidian) {
        if (this.tryLightNetherPortal(target.wx + target.normalX, target.wy + target.normalY, target.wz + target.normalZ)) {
          this.sound.playPortalTravel();
          this.pushToast('Nether Portal Lit!', 'Step inside the purple portal to enter The Nether');
          return;
        }
      }
    }

    // 8. Hoe -> Till Grass/Dirt into Farmland
    if (heldDef.toolCategory === 'hoe' && target) {
      if (target.materialId === BlockId.Grass || target.materialId === BlockId.Dirt) {
        this.chunks.setVoxel(target.wx, target.wy, target.wz, BlockId.Farmland);
        this.sound.playBlockPlace('grass');
        if (this.gameMode === 'survival' && damageItemDurability(held, 1)) {
          this.inventory.slots[this.selectedHotbar] = null;
        }
        this.emitHud();
        return;
      }
    }

    // 9. Bone Meal -> Instant Tree Growth
    if (held.itemId === 'bone_meal' && target) {
      if (this.chunks.growSapling(target.wx, target.wy, target.wz)) {
        this.sound.playLevelUp();
        if (this.gameMode === 'survival') {
          held.count -= 1;
          if (held.count <= 0) this.inventory.slots[this.selectedHotbar] = null;
        }
        this.emitHud();
        return;
      }
    }

    // 10. Buckets (scoop Water/Lava or place Water/Lava)
    if (heldDef.toolCategory === 'bucket' && target) {
      const px = target.wx + target.normalX;
      const py = target.wy + target.normalY;
      const pz = target.wz + target.normalZ;
      if (held.itemId === 'bucket') {
        const fluidId = this.chunks.getVoxel(px, py, pz) as BlockId;
        if (fluidId === BlockId.Water || fluidId === BlockId.Lava) {
          this.chunks.setVoxel(px, py, pz, BlockId.Air);
          this.inventory.slots[this.selectedHotbar] = createItemStack(
            fluidId === BlockId.Water ? 'water_bucket' : 'lava_bucket',
            1,
          );
          this.sound.playStep('water');
          this.emitHud();
          return;
        }
      } else if (held.itemId === 'water_bucket' || held.itemId === 'lava_bucket') {
        this.chunks.setVoxel(px, py, pz, held.itemId === 'water_bucket' ? BlockId.Water : BlockId.Lava);
        if (this.gameMode === 'survival') {
          this.inventory.slots[this.selectedHotbar] = createItemStack('bucket', 1);
        }
        this.sound.playStep('water');
        this.emitHud();
        return;
      }
    }

    // 11. Place 10cm Voxel (or 3x3x3 30cm / 5x5x5 50cm cubic brush)
    if (heldDef.blockId !== undefined && target) {
      const blockToPlace = heldDef.blockId;
      const isSmallDetail =
        blockToPlace === BlockId.Torch ||
        blockToPlace === BlockId.Sapling ||
        blockToPlace === BlockId.FlowerRed ||
        blockToPlace === BlockId.FlowerYellow ||
        blockToPlace === BlockId.RedstoneDust ||
        blockToPlace === BlockId.LeverOff ||
        blockToPlace === BlockId.WheatCrop;
      const effectiveSize = isSmallDetail ? 1 : this.brushSize;
      const half = Math.floor(effectiveSize / 2);

      // Offset placement center cleanly outward along hit face normal so the brush sits flush on the surface
      const centerX = target.wx + target.normalX * (half + 1);
      const centerY = target.wy + target.normalY * (half + 1);
      const centerZ = target.wz + target.normalZ * (half + 1);

      const placeSingle = (bx: number, by: number, bz: number): boolean => {
        const cur = this.chunks.getVoxel(bx, by, bz);
        if (cur !== BlockId.Air && cur !== BlockId.Water) {
          return false;
        }
        if (getBlockSpec(blockToPlace).solid) {
          const minX = bx * VOXEL_SIZE;
          const maxX = (bx + 1) * VOXEL_SIZE;
          const minY = by * VOXEL_SIZE;
          const maxY = (by + 1) * VOXEL_SIZE;
          const minZ = bz * VOXEL_SIZE;
          const maxZ = (bz + 1) * VOXEL_SIZE;
          const overlaps =
            this.player.x + PLAYER_HALF_WIDTH > minX &&
            this.player.x - PLAYER_HALF_WIDTH < maxX &&
            this.player.y + PLAYER_HEIGHT > minY &&
            this.player.y < maxY &&
            this.player.z + PLAYER_HALF_WIDTH > minZ &&
            this.player.z - PLAYER_HALF_WIDTH < maxZ;
          if (overlaps) return false;
        }
        this.chunks.setVoxel(bx, by, bz, blockToPlace);
        this.stats.blocksPlaced++;
        return true;
      };

      let placedCount = 0;
      for (let dy = -half; dy <= half; dy++) {
        for (let dz = -half; dz <= half; dz++) {
          for (let dx = -half; dx <= half; dx++) {
            if (placeSingle(centerX + dx, centerY + dy, centerZ + dz)) placedCount++;
          }
        }
      }

      if (placedCount > 0) {
        this.sound.playBlockPlace(getBlockSpec(blockToPlace).soundGroup);
        if (this.gameMode === 'survival') {
          // Consume 1 item per brush stroke so building detailed 10cm structures feels rewarding!
          held.count -= 1;
          if (held.count <= 0) this.inventory.slots[this.selectedHotbar] = null;
        }
        this.emitHud();
      }
    }
  }

  private tryLightNetherPortal(wx: number, wy: number, wz: number): boolean {
    // Detect Obsidian arch surrounding the clicked interior face along X-Y or Z-Y plane and fill with NetherPortal!
    let obsidianX = 0;
    let obsidianZ = 0;
    for (let dy = -12; dy <= 28; dy += 2) {
      for (let d = -14; d <= 14; d += 2) {
        if (this.chunks.getVoxel(wx + d, wy + dy, wz) === BlockId.Obsidian) obsidianX++;
        if (this.chunks.getVoxel(wx, wy + dy, wz + d) === BlockId.Obsidian) obsidianZ++;
      }
    }
    const alongX = obsidianX >= obsidianZ;
    if (Math.max(obsidianX, obsidianZ) < 12) return false;

    // Bounded 2D flood-fill inside the obsidian arch (supports both sculpted 10cm portals and player-built frames)
    const visited = new Set<string>();
    const queue: Array<[number, number]> = [[0, 0]];
    const cells: Array<[number, number]> = [];
    let escaped = false;

    while (queue.length > 0) {
      const [u, v] = queue.shift()!;
      const k = `${u},${v}`;
      if (visited.has(k)) continue;
      visited.add(k);

      if (Math.abs(u) > 14 || v < -24 || v > 32 || cells.length > 900) {
        escaped = true;
        break;
      }

      const cx = alongX ? wx + u : wx;
      const cy = wy + v;
      const cz = alongX ? wz : wz + u;
      const id = this.chunks.getVoxel(cx, cy, cz);
      if (id === BlockId.Obsidian) continue;
      if (id !== BlockId.Air && id !== BlockId.NetherPortal) continue;

      cells.push([u, v]);
      queue.push([u + 1, v], [u - 1, v], [u, v + 1], [u, v - 1]);
    }

    if (escaped || cells.length < 4) return false;
    for (const [u, v] of cells) {
      const cx = alongX ? wx + u : wx;
      const cy = wy + v;
      const cz = alongX ? wz : wz + u;
      this.chunks.setVoxel(cx, cy, cz, BlockId.NetherPortal);
    }
    return true;
  }

  private switchDimension(targetDim: DimensionId, spawnX: number, spawnZ: number): void {
    this.player.dimension = targetDim;
    this.mobs.clearAllEntities();
    this.clearPrimedTNTs();
    this.chunks.switchDimension(targetDim, spawnX, spawnZ);

    this.player.x = spawnX;
    this.player.z = spawnZ;
    this.player.y = targetDim === DimensionId.Nether ? 27 * VOXEL_SIZE + 0.05 : this.findSafeGroundY(spawnX, spawnZ);
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.vz = 0;
    this.player.fallStartY = null;
    this.portalCooldown = 4.0;
    this.sound.playPortalTravel();

    if (targetDim === DimensionId.End && !this.stats.dragonDefeated) {
      this.mobs.spawnMob('ender_dragon', 0, 9.0, -6);
    }

    this.emitHud();
  }

  private igniteTNT(wx: number, wy: number, wz: number): void {
    if (this.chunks.getVoxel(wx, wy, wz) !== BlockId.TNT) return;
    this.chunks.setVoxel(wx, wy, wz, BlockId.Air);
    const mesh = new Mesh(
      new BoxGeometry(VOXEL_SIZE, VOXEL_SIZE, VOXEL_SIZE),
      new MeshBasicMaterial({ color: 0xffffff }),
    );
    const px = (wx + 0.5) * VOXEL_SIZE;
    const py = (wy + 0.5) * VOXEL_SIZE;
    const pz = (wz + 0.5) * VOXEL_SIZE;
    mesh.position.set(px, py, pz);
    this.scene.add(mesh);
    this.primedTNTs.push({ x: px, y: py, z: pz, fuse: 2.2, mesh });
    this.sound.playCreeperHiss();
  }

  private clearPrimedTNTs(): void {
    for (const t of this.primedTNTs) {
      this.scene.remove(t.mesh);
      (t.mesh.material as MeshBasicMaterial).dispose();
    }
    this.primedTNTs.length = 0;
  }

  private triggerExplosion(x: number, y: number, z: number, radiusVoxels: number): void {
    this.sound.playExplosion();
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.65);
    this.mobs.spawnParticles(x, y, z, 0xff9d3b, 24, 7.5, 0.16, 10, 0.85);
    this.mobs.spawnParticles(x, y, z, 0x5c5e64, 16, 5.5, 0.18, 4, 0.9);

    const cx = Math.floor(x / VOXEL_SIZE);
    const cy = Math.floor(y / VOXEL_SIZE);
    const cz = Math.floor(z / VOXEL_SIZE);
    const rSq = radiusVoxels * radiusVoxels;

    for (let dy = -radiusVoxels; dy <= radiusVoxels; dy++) {
      for (let dz = -radiusVoxels; dz <= radiusVoxels; dz++) {
        for (let dx = -radiusVoxels; dx <= radiusVoxels; dx++) {
          if (dx * dx + dy * dy + dz * dz > rSq) continue;
          const id = this.chunks.getVoxel(cx + dx, cy + dy, cz + dz) as BlockId;
          if (id === BlockId.Air || id === BlockId.Bedrock || id === BlockId.Obsidian) continue;
          this.chunks.setVoxel(cx + dx, cy + dy, cz + dz, BlockId.Air);
        }
      }
    }

    // Blast damage to player
    const pd = Math.hypot(this.player.x - x, this.player.y + 0.8 - y, this.player.z - z);
    const blastMeters = radiusVoxels * VOXEL_SIZE * 1.9;
    if (pd < blastMeters && this.gameMode === 'survival') {
      const factor = 1 - pd / blastMeters;
      this.applyDamageToPlayer(14 * factor, 'Explosion', (this.player.x - x) / (pd || 1), (this.player.z - z) / (pd || 1));
    }

    // Blast damage to nearby mobs
    for (const m of this.mobs.mobs) {
      const md = Math.hypot(m.x - x, m.y - y, m.z - z);
      if (md < blastMeters) {
        this.mobs.hitMob(m, 16 * (1 - md / blastMeters), (m.x - x) / (md || 1), (m.z - z) / (md || 1), false, this.getMobCallbacks());
      }
    }
  }

  private dropHeldItem(): void {
    const held = this.getHeldStack();
    if (!held) return;
    const { origin, dir } = this.getCameraRay();
    this.mobs.spawnDrop(held.itemId, 1, origin.x + dir.x * 1.1, origin.y - 0.2, origin.z + dir.z * 1.1);
    held.count -= 1;
    if (held.count <= 0) this.inventory.slots[this.selectedHotbar] = null;
    this.emitHud();
  }

  private applyDamageToPlayer(rawDamage: number, sourceName: string, knockX: number, knockZ: number, bypassArmor = false): void {
    if (this.gameMode === 'creative' || this.player.hurtCooldown > 0 || this.screen !== 'playing') return;
    const armorPts = getTotalArmorPoints(this.inventory);
    const protLvls = getTotalProtectionLevel(this.inventory);
    const mitigated = computeMitigatedDamage(rawDamage, armorPts, protLvls, this.player.isBlocking, bypassArmor);

    this.player.health = Math.max(0, this.player.health - mitigated);
    this.player.hurtCooldown = 0.55;
    this.player.vx += knockX * 5.2;
    this.player.vy = Math.max(this.player.vy, 3.6);
    this.player.vz += knockZ * 5.2;
    this.hurtFlashAlpha = 0.55;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.42);
    this.sound.playPlayerHurt();

    // Damage worn armor slightly
    for (const slotKey of ['helmet', 'chestplate', 'leggings', 'boots'] as const) {
      const piece = this.inventory.armor[slotKey];
      if (piece && damageItemDurability(piece, 1)) {
        this.inventory.armor[slotKey] = null;
      }
    }

    if (this.player.health <= 0) {
      this.deathCause = `Slain by ${sourceName}`;
      this.setScreen('gameover');
    } else {
      this.emitHud();
    }
  }

  private getMobCallbacks() {
    return {
      onPlayerDamaged: (dmg: number, source: string, kx: number, kz: number) => {
        this.applyDamageToPlayer(dmg, source, kx, kz);
      },
      onCreeperExplode: (x: number, y: number, z: number, r: number) => {
        this.triggerExplosion(x, y, z, r);
      },
      onCreeperHiss: () => {
        this.sound.playCreeperHiss();
      },
      onPickupItem: (itemId: string, count: number): boolean => {
        const leftover = addItemToSlots(this.inventory.slots, itemId, count);
        if (leftover < count) {
          this.sound.playPickup();
          if (itemId === 'blaze_rod') this.unlockAdvancement('into_fire');
          this.emitHud();
          return true;
        }
        return false;
      },
      onMobKilled: (mob: { kind: string; hostile: boolean }) => {
        this.stats.mobsSlain++;
        const xpGain = mob.kind === 'ender_dragon' ? 120 : mob.hostile ? 8 : 3;
        if (grantPlayerXp(this.player, xpGain)) this.sound.playLevelUp();
        if (mob.hostile) this.unlockAdvancement('monster_hunter');
        if (mob.kind === 'ender_dragon') {
          this.stats.dragonDefeated = true;
          this.unlockAdvancement('free_the_end');
          this.pushToast('ENDER DRAGON SLAIN!', 'You conquered The End! Keep building & surviving forever.');
        }
        this.emitHud();
      },
      onEnderPearlLand: (x: number, y: number, z: number) => {
        this.player.x = x;
        this.player.y = y;
        this.player.z = z;
        this.player.vy = 0;
        this.player.fallStartY = null;
        this.sound.playPortalTravel();
        this.mobs.spawnParticles(x, y + 0.8, z, 0x27e8cc, 16, 4.0, 0.12);
      },
      onArrowShoot: () => {
        this.sound.playBowShoot();
      },
    };
  }

  // =========================================================================
  // MAIN SIMULATION & RENDER LOOP (VOXL WebGLRenderer)
  // =========================================================================

  private isNightTime(): boolean {
    const t = this.worldTime % 1;
    return t > 0.72 || t < 0.18;
  }

  private scheduleNextFrame(lastDrawMs: number): void {
    if (this.disposed) return;
    // Software-WebGL pacing: yield a short timeout when SwiftShader takes >35ms so browser automation & UI clicks stay snappy
    if (this.isSoftwareGl && lastDrawMs > 35) {
      this.timeoutId = setTimeout(() => {
        this.rafId = requestAnimationFrame(this.loop);
      }, 24);
    } else {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    this.lastFrameMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    const drawStart = performance.now();

    if (this.screen === 'title') {
      this.stepTitleFlyover(dt);
    } else if (this.screen === 'playing') {
      this.stepGameplay(dt);
    }

    this.updateSkyAndLighting(dt);
    this.renderer.render(this.scene, this.camera);

    const drawMs = performance.now() - drawStart;
    this.scheduleNextFrame(drawMs);
  };

  private stepTitleFlyover(dt: number): void {
    this.titleTourAngle += dt * 0.1;
    const radius = 8.4;
    const camX = Math.cos(this.titleTourAngle) * radius + 1.4;
    const camZ = Math.sin(this.titleTourAngle) * radius - 3.6;
    const camY = 6.2 + Math.sin(this.titleTourAngle * 0.7) * 0.55;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(1.8, 4.2, -4.4);
    this.camera.updateMatrixWorld();

    this.handGroup.visible = false;
    this.highlightMesh.visible = false;

    this.chunks.updateStreaming(1.5, -3.5, this.camera);
    this.mobs.step(dt, this.player, false, true, false, this.chunks.getVoxel, this.findSafeGroundY, this.getMobCallbacks());
  }

  private stepGameplay(dt: number): void {
    // Hitstop freeze for heavy melee impact weight
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.8);
      return;
    }

    this.stats.playTimeSeconds += dt;
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.placeCooldown = Math.max(0, this.placeCooldown - dt);
    this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    this.hurtFlashAlpha = Math.max(0, this.hurtFlashAlpha - dt * 1.8);
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 2.2);

    // Toast decay
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.currentToast = null;
        this.emitHud();
      }
    }

    // Advance Day/Night cycle & Weather
    const prevDay = Math.floor(this.worldTime);
    this.worldTime += dt / DAY_LENGTH_SECONDS;
    const curDay = Math.floor(this.worldTime);
    if (curDay > prevDay) {
      this.dayCount++;
      this.stats.daysSurvived = this.dayCount;
      this.pushToast(`Day ${this.dayCount}`, 'A new dawn rises over the 10cm voxel world');
    }

    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.weatherTimer = 140 + Math.random() * 140;
      const r = Math.random();
      this.weather = r < 0.72 ? 'clear' : r < 0.92 ? 'rain' : 'thunder';
    }

    // Rain / Snow weather particles
    if (this.weather !== 'clear' && this.player.dimension === DimensionId.Overworld && !this.isSoftwareGl) {
      this.rainParticleTimer -= dt;
      if (this.rainParticleTimer <= 0) {
        this.rainParticleTimer = 0.08;
        this.mobs.spawnParticles(
          this.player.x + (Math.random() - 0.5) * 14,
          this.player.y + 8,
          this.player.z + (Math.random() - 0.5) * 14,
          0x8ac2f5,
          3,
          0.4,
          0.07,
          24,
          0.75,
        );
      }
    }

    // Player Movement Physics (paused while modal open, world still ticks smoothly)
    let exertion = 0;
    if (this.modal === 'none') {
      const forward = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
      const strafe = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
      const phys = stepPlayerPhysics(
        this.player,
        {
          forward,
          strafe,
          jumpHeld: this.keys.has('Space'),
          jumpJustPressed: this.jumpJustPressed,
          sprint: this.keys.has('ShiftLeft') || this.keys.has('ControlLeft'),
          crouch: this.keys.has('KeyC') || this.keys.has('ShiftRight'),
          flyDown: this.keys.has('ShiftLeft'),
        },
        dt,
        this.chunks.getVoxel,
      );
      this.jumpJustPressed = false;

      if (phys.enteredWater) this.sound.playStep('water');
      if (phys.landedFallHeight > 0 && this.gameMode === 'survival') {
        const fd = computeFallDamage(phys.landedFallHeight);
        if (fd > 0) this.applyDamageToPlayer(fd, 'Fall Damage', 0, 0, true);
      }
      if (phys.touchedHazardDamage > 0 && this.gameMode === 'survival') {
        this.applyDamageToPlayer(phys.touchedHazardDamage, this.player.inLava ? 'Lava' : 'Cactus', 0, 0, true);
      }

      this.stats.distanceWalked += phys.distanceMoved;
      exertion = phys.distanceMoved * (this.player.isSprinting ? 2.2 : 0.8);

      // Gait-synced footsteps & camera bob
      if (this.player.onGround && phys.distanceMoved > 0.001) {
        this.walkBob += phys.distanceMoved * 2.8;
        this.stepDistAccum += phys.distanceMoved;
        if (this.stepDistAccum > 1.45) {
          this.stepDistAccum = 0;
          const underBlock = this.chunks.getVoxel(
            Math.floor(this.player.x / VOXEL_SIZE),
            Math.floor((this.player.y - 0.1) / VOXEL_SIZE),
            Math.floor(this.player.z / VOXEL_SIZE),
          );
          this.sound.playStep(getBlockSpec(underBlock).soundGroup);
        }
      }
    }

    // Check Portal entry
    if (this.portalCooldown <= 0) {
      const pBlock = this.chunks.getVoxel(
        Math.floor(this.player.x / VOXEL_SIZE),
        Math.floor((this.player.y + 0.6) / VOXEL_SIZE),
        Math.floor(this.player.z / VOXEL_SIZE),
      ) as BlockId;
      if (pBlock === BlockId.NetherPortal) {
        const nextDim = this.player.dimension === DimensionId.Overworld ? DimensionId.Nether : DimensionId.Overworld;
        this.switchDimension(nextDim, 0, 1.5);
        if (nextDim === DimensionId.Nether) this.unlockAdvancement('into_the_nether');
      } else if (pBlock === BlockId.EndPortal) {
        const nextDim = this.player.dimension === DimensionId.End ? DimensionId.Overworld : DimensionId.End;
        this.switchDimension(nextDim, nextDim === DimensionId.End ? 0 : this.player.spawnX, nextDim === DimensionId.End ? 10 : this.player.spawnZ);
      }
    }

    // Survival vitals tick
    const vitals = stepSurvivalVitals(this.player, dt, exertion, this.gameMode === 'creative');
    if (vitals.tookDamage > 0) {
      this.hurtFlashAlpha = 0.45;
      this.sound.playPlayerHurt();
    }
    if (vitals.died) {
      this.deathCause = this.player.oxygen <= 0 ? 'Drowned' : this.player.y < -10 ? 'Fell into the Void' : 'Perished in Survival';
      this.setScreen('gameover');
      return;
    }

    // Background furnaces, crops/saplings, primed TNTs
    for (const furnace of this.furnaces.values()) {
      const xp = tickFurnace(furnace, dt);
      if (xp > 0) {
        if (grantPlayerXp(this.player, xp)) this.sound.playLevelUp();
        if (furnace.output?.itemId === 'iron_ingot') this.unlockAdvancement('acquire_hardware');
      }
    }
    this.chunks.tickGrowth(dt);
    this.stepPrimedTNTs(dt);

    // Update Camera transform with bob & trauma shake
    const bobOffset = this.player.onGround ? Math.sin(this.walkBob) * 0.045 : 0;
    const shake = this.cameraTrauma * this.cameraTrauma * 0.06;
    const eyeY = this.player.y + PLAYER_EYE_HEIGHT - (this.player.isCrouching ? 0.25 : 0) + bobOffset;
    this.camera.position.set(
      this.player.x + (Math.random() - 0.5) * shake,
      eyeY + (Math.random() - 0.5) * shake,
      this.player.z + (Math.random() - 0.5) * shake,
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.player.yaw;
    this.camera.rotation.x = this.player.pitch;
    this.camera.rotation.z = (Math.random() - 0.5) * shake * 1.4;
    this.camera.updateMatrixWorld();

    // Update target block DDA raycast (using VOXL's native raycastVoxels in 10cm voxel-space!)
    const { origin, dir } = this.getCameraRay();
    const scaledOrigin = new Vector3(origin.x / VOXEL_SIZE, origin.y / VOXEL_SIZE, origin.z / VOXEL_SIZE);
    this.currentTarget = raycastVoxels(
      scaledOrigin,
      dir,
      58, // 5.8 meters reach in 10cm micro-voxels
      this.chunks.getVoxel,
      (id) => id !== BlockId.Air && id !== BlockId.Water && id !== BlockId.Lava,
    );

    if (this.currentTarget && this.modal === 'none') {
      this.highlightMesh.visible = true;
      this.highlightMesh.scale.set(this.brushSize, this.brushSize, this.brushSize);
      this.highlightMesh.position.set(
        (this.currentTarget.wx + 0.5) * VOXEL_SIZE,
        (this.currentTarget.wy + 0.5) * VOXEL_SIZE,
        (this.currentTarget.wz + 0.5) * VOXEL_SIZE,
      );
    } else {
      this.highlightMesh.visible = false;
    }

    // Step continuous block mining
    this.stepMining(dt);

    // Update first-person held item hand animation & color
    this.updateFirstPersonHand(dt);

    // Stream VOXL chunks & step mobs/particles
    this.chunks.updateStreaming(this.player.x, this.player.z, this.camera);
    this.mobs.step(
      dt,
      this.player,
      this.isNightTime(),
      this.gameMode === 'creative',
      this.modal === 'none',
      this.chunks.getVoxel,
      this.findSafeGroundY,
      this.getMobCallbacks(),
    );

    // Ambient piano soundtrack
    this.sound.tickAmbientMusic(dt, this.isNightTime());

    // Auto-save every 30 seconds for rock-solid 2hr+ sessions
    this.autoSaveTimer -= dt;
    if (this.autoSaveTimer <= 0) {
      this.autoSaveTimer = 30;
      void this.saveWorldNow(true);
    }

    // Throttled HUD update (~10Hz)
    this.hudSyncTimer -= dt;
    if (this.hudSyncTimer <= 0) {
      this.hudSyncTimer = 0.1;
      this.emitHud();
    }
  }

  private stepPrimedTNTs(dt: number): void {
    for (let i = this.primedTNTs.length - 1; i >= 0; i--) {
      const t = this.primedTNTs[i];
      t.fuse -= dt;
      const flash = Math.floor(t.fuse * 10) % 2 === 0;
      (t.mesh.material as MeshBasicMaterial).color.setHex(flash ? 0xffffff : 0xd9362b);
      const s = 1 + (2.2 - t.fuse) * 0.14;
      t.mesh.scale.set(s, s, s);
      if (t.fuse <= 0) {
        this.scene.remove(t.mesh);
        (t.mesh.material as MeshBasicMaterial).dispose();
        this.primedTNTs.splice(i, 1);
        this.triggerExplosion(t.x, t.y, t.z, 18);
      }
    }
  }

  private updateFirstPersonHand(dt: number): void {
    this.handGroup.visible = this.screen === 'playing';
    this.handSwing = Math.max(0, this.handSwing - dt * 4.5);

    const held = this.getHeldStack();
    const itemId = held?.itemId ?? 'hand';
    if (itemId !== this.lastHandItemId) {
      this.lastHandItemId = itemId;
      const def = held ? getItemDef(held.itemId) : undefined;
      const mat = this.handMesh.material as MeshLambertMaterial;
      const headMat = this.toolHeadMesh.material as MeshLambertMaterial;
      const guardMat = this.toolGuardMesh.material as MeshLambertMaterial;
      this.toolHeadMesh.visible = false;
      this.toolGuardMesh.visible = false;
      this.toolPivot.rotation.set(0.22, -0.32, 0.08);
      this.handMesh.position.set(0, 0, 0);
      this.handMesh.rotation.set(0, 0, 0);
      this.toolHeadMesh.rotation.set(0, 0, 0);
      this.toolGuardMesh.rotation.set(0, 0, 0);

      if (def) {
        if (def.category === 'block') {
          mat.color.set(def.color);
          this.handMesh.scale.set(1.25, 1.25, 0.48);
          this.toolPivot.rotation.set(0.18, -0.55, 0.05);
        } else if (def.iconShape === 'pickaxe' || def.iconShape === 'axe' || def.iconShape === 'shovel' || def.iconShape === 'hoe') {
          // Rigidly welded timber handle + voxel tool head in local tool space!
          this.toolPivot.rotation.set(0.58, -0.32, 0.12);
          mat.color.setHex(0x8a5d32);
          this.handMesh.scale.set(0.25, 0.25, 0.92);
          this.handMesh.position.set(0, 0, 0);
          this.toolHeadMesh.visible = true;
          headMat.color.set(def.color);
          if (def.iconShape === 'pickaxe') {
            this.toolHeadMesh.scale.set(1.05, 0.65, 0.72);
            this.toolHeadMesh.position.set(0, 0, -0.17);
          } else if (def.iconShape === 'axe') {
            this.toolHeadMesh.scale.set(0.58, 0.75, 1.45);
            this.toolHeadMesh.position.set(-0.06, 0, -0.15);
          } else {
            this.toolHeadMesh.scale.set(0.45, 0.6, 1.4);
            this.toolHeadMesh.position.set(0, 0, -0.2);
          }
        } else if (def.iconShape === 'sword') {
          this.toolPivot.rotation.set(0.58, -0.28, 0.08);
          mat.color.set(def.color);
          this.handMesh.scale.set(0.22, 0.34, 1.22);
          this.toolGuardMesh.visible = true;
          guardMat.color.setHex(0x6e4e2d);
          this.toolGuardMesh.position.set(0, 0, 0.14);
        } else if (def.iconShape === 'torch') {
          this.toolPivot.rotation.set(0.85, -0.18, 0);
          mat.color.setHex(0x8a5d32);
          this.handMesh.scale.set(0.24, 0.24, 0.7);
          this.toolHeadMesh.visible = true;
          headMat.color.setHex(0xffc94d);
          this.toolHeadMesh.scale.set(0.22, 0.85, 0.85);
          this.toolHeadMesh.position.set(0, 0, -0.17);
        } else {
          mat.color.set(def.color);
          this.handMesh.scale.set(0.75, 0.75, 0.45);
        }
      } else {
        mat.color.setHex(0xd9a77e);
        this.handMesh.scale.set(0.85, 0.85, 0.95);
      }
    }

    const swingArc = Math.sin(this.handSwing * Math.PI);
    const blockOffset = this.player.isBlocking ? -0.14 : 0;
    this.handGroup.position.set(
      0.35 + blockOffset - swingArc * 0.1,
      -0.31 + Math.abs(Math.sin(this.walkBob)) * 0.022 + swingArc * 0.08,
      -0.55 - swingArc * 0.12,
    );
    this.handGroup.rotation.set(-swingArc * 0.65, this.player.isBlocking ? 0.55 : 0, swingArc * 0.25);

    // Dynamic Torch / Glowstone handheld illumination
    const isLightItem = itemId === 'torch' || itemId === 'glowstone' || itemId === 'lava_bucket';
    this.torchLight.position.set(this.player.x, this.player.y + 1.3, this.player.z);
    this.torchLight.intensity = isLightItem ? 1.4 : this.player.dimension === DimensionId.Nether ? 0.45 : 0;
  }

  private updateSkyAndLighting(dt: number): void {
    const dim = this.player.dimension;
    this.cloudGroup.position.x = this.player.x;
    this.cloudGroup.position.z = this.player.z;
    this.cloudGroup.rotation.y += dt * 0.008;

    if (dim === DimensionId.Nether) {
      this.scene.background = _netherSky;
      this.skyFog.color.copy(_netherSky);
      this.sunLight.color.setHex(0xff985c);
      this.sunLight.intensity = 0.85;
      this.hemiLight.color.setHex(0xd9664c);
      this.hemiLight.groundColor.setHex(0x3a1414);
      this.hemiLight.intensity = 0.75;
      this.sunMesh.visible = false;
      this.moonMesh.visible = false;
      this.cloudGroup.visible = false;
      this.starGroup.visible = false;
      return;
    }

    if (dim === DimensionId.End) {
      this.scene.background = _endSky;
      this.skyFog.color.copy(_endSky);
      this.sunLight.color.setHex(0xd5c2ff);
      this.sunLight.intensity = 0.9;
      this.hemiLight.color.setHex(0x8c70b8);
      this.hemiLight.groundColor.setHex(0x282138);
      this.hemiLight.intensity = 0.85;
      this.sunMesh.visible = false;
      this.moonMesh.visible = false;
      this.cloudGroup.visible = false;
      this.starGroup.visible = true;
      this.starGroup.position.set(this.player.x, this.player.y, this.player.z);
      return;
    }

    // Overworld solar orbit (t = 0.25 is noon, 0.75 is midnight)
    const t = this.worldTime % 1;
    const sunAngle = (t - 0.05) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);

    const dayFactor = Math.max(0, Math.min(1, (sunY + 0.18) / 0.45));
    const twilight = Math.max(0, 1 - Math.abs(sunY) * 4.5);

    _skyColor.copy(_nightSky).lerp(_daySky, dayFactor);
    if (twilight > 0.05) _skyColor.lerp(_dawnSky, twilight * 0.55);
    if (this.weather !== 'clear') _skyColor.multiplyScalar(0.72);

    this.scene.background = _skyColor;
    this.skyFog.color.copy(_skyColor);

    this.sunLight.position.set(
      this.player.x + sunX * 42,
      this.player.y + Math.max(10, Math.abs(sunY) * 46),
      this.player.z + 22,
    );
    this.sunLight.intensity = 0.35 + dayFactor * 0.9;
    this.sunLight.color.setHex(dayFactor > 0.3 ? 0xfff5de : 0x7b96cc);

    this.hemiLight.intensity = 0.38 + dayFactor * 0.52;
    this.hemiLight.color.setHex(dayFactor > 0.3 ? 0xcce6ff : 0x3b4d78);
    this.hemiLight.groundColor.setHex(dayFactor > 0.3 ? 0x5c4f42 : 0x1a1e2e);

    const orbitR = 58;
    this.sunMesh.visible = true;
    this.moonMesh.visible = true;
    this.cloudGroup.visible = true;
    this.starGroup.visible = dayFactor < 0.35;
    this.starGroup.position.set(this.player.x, this.player.y, this.player.z);

    this.sunMesh.position.set(
      this.player.x + sunX * orbitR,
      this.player.y + sunY * orbitR,
      this.player.z - 16,
    );
    this.moonMesh.position.set(
      this.player.x - sunX * orbitR,
      this.player.y - sunY * orbitR,
      this.player.z - 16,
    );
  }

  private formatTimeLabel(): string {
    const t = this.worldTime % 1;
    const hours24 = Math.floor((t * 24 + 6) % 24);
    const mins = Math.floor(((t * 24 + 6) % 1) * 60);
    const hh = String(hours24).padStart(2, '0');
    const mm = String(mins).padStart(2, '0');
    const phase =
      hours24 >= 5 && hours24 < 8
        ? 'Dawn'
        : hours24 >= 8 && hours24 < 12
          ? 'Morning'
          : hours24 >= 12 && hours24 < 17
            ? 'Day'
            : hours24 >= 17 && hours24 < 20
              ? 'Dusk'
              : 'Night';
    return `${hh}:${mm} ${phase}`;
  }

  getHudSnapshot(): HudSnapshot {
    const vx = Math.floor(this.player.x / VOXEL_SIZE);
    const vz = Math.floor(this.player.z / VOXEL_SIZE);
    const biomeId = this.chunks.terrain.getBiome(vx, vz, this.player.dimension);
    const boss = this.mobs.getActiveBoss();
    const eyeBlock = this.chunks.getVoxel(
      vx,
      Math.floor((this.player.y + PLAYER_EYE_HEIGHT) / VOXEL_SIZE),
      vz,
    );

    return {
      screen: this.screen,
      modal: this.modal,
      gameMode: this.gameMode,
      seed: this.seed,
      dayCount: this.dayCount,
      timeOfDay: this.worldTime % 1,
      timeLabel: this.formatTimeLabel(),
      biomeName: BIOME_NAMES[biomeId] ?? 'Wilds',
      dimension: this.player.dimension,
      weather: this.weather,
      player: this.player,
      armorPoints: getTotalArmorPoints(this.inventory),
      inventory: this.inventory,
      selectedHotbar: this.selectedHotbar,
      brushSize: this.brushSize,
      miningProgress:
        this.miningDuration > 0 && this.miningElapsed > 0
          ? Math.min(1, this.miningElapsed / this.miningDuration)
          : 0,
      targetBlockName: this.currentTarget ? getBlockSpec(this.currentTarget.materialId).name : null,
      pointerLocked: this.pointerLocked,
      muted: this.sound.isMuted(),
      boss: boss ? { name: 'Ender Dragon', hp: Math.ceil(boss.hp), maxHp: boss.maxHp } : null,
      activeFurnace: this.getActiveFurnace(),
      activeChest: this.getActiveChest(),
      advancements: Array.from(this.unlockedAdvancements),
      recentToast: this.currentToast,
      stats: this.stats,
      savedSummary: getSavedWorldSummary(),
      deathCause: this.deathCause,
      hurtFlashAlpha: this.hurtFlashAlpha,
      underwaterTint: eyeBlock === BlockId.Water,
    };
  }

  private emitHud(): void {
    this.onHudUpdate(this.getHudSnapshot());
  }

  private handleResize = (): void => {
    const rect = this.mountEl.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(1, Math.floor(rect.height || window.innerHeight));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.timeoutId !== null) clearTimeout(this.timeoutId);
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('mouseup', this.onWindowMouseUp);
    window.removeEventListener('mousemove', this.onWindowMouseMove);
    this.clearPrimedTNTs();
    this.chunks?.dispose();
    this.mobs?.dispose();
    this.renderer.dispose();
  }
}

export { collidesWithWorld };
