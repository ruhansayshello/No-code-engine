import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  Scene,
  Vector3,
} from '@voxl';
import { isBlockSolid } from './blocks';
import { getItemDef } from './recipes';
import {
  DimensionId,
  VOXEL_SIZE,
  type MobKind,
  type PlayerState,
} from './types';
import type { VoxelSampler } from './physics';

export interface MobEntity {
  id: number;
  kind: MobKind;
  hostile: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  halfWidth: number;
  height: number;
  speed: number;
  attackDamage: number;
  aiTimer: number;
  wanderYaw: number;
  attackCooldown: number;
  telegraphTimer: number; // >0 while winding up attack / creeper fuse / skeleton bow draw
  hurtFlash: number;
  koTimer: number; // >0 during death topple animation
  fireTicks: number;
  walkPhase: number;
  orbitAngle: number;
  mesh: Group;
  limbs: Group[];
  head?: Group;
  bodyMesh: Mesh;
  baseColor: number;
}

export interface ProjectileEntity {
  id: number;
  kind: 'player_arrow' | 'skeleton_arrow' | 'fireball' | 'ender_pearl';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  life: number;
  mesh: Mesh;
}

export interface DroppedItemEntity {
  id: number;
  itemId: string;
  count: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  mesh: Mesh;
}

export interface MobStepCallbacks {
  onPlayerDamaged: (rawDamage: number, sourceName: string, knockX: number, knockZ: number) => void;
  onCreeperExplode: (x: number, y: number, z: number, radiusVoxels: number) => void;
  onCreeperHiss: () => void;
  onPickupItem: (itemId: string, count: number) => boolean;
  onMobKilled: (mob: MobEntity) => void;
  onEnderPearlLand: (x: number, y: number, z: number) => void;
  onArrowShoot: () => void;
}

const _mat4 = new Matrix4();
const _pos = new Vector3();
const _quat = new Quaternion();
const _scale = new Vector3();
const _color = new Color();

export class MobAndParticleManager {
  readonly mobs: MobEntity[] = [];
  readonly projectiles: ProjectileEntity[] = [];
  readonly drops: DroppedItemEntity[] = [];

  private readonly scene: Scene;
  private nextId = 1;
  private spawnTimer = 2.0;

  // Shared geometries & materials for zero per-entity allocation bloat
  private readonly unitBox = new BoxGeometry(1, 1, 1);
  private readonly itemBox = new BoxGeometry(0.24, 0.24, 0.24);
  private readonly arrowGeo = new BoxGeometry(0.08, 0.08, 0.45);
  private readonly fireballGeo = new BoxGeometry(0.32, 0.32, 0.32);

  // Zero-GC Pooled Particle Ring Buffer using VOXL InstancedMesh
  private readonly maxParticles: number;
  private readonly particleMesh: InstancedMesh;
  private readonly pActive: Uint8Array;
  private readonly pPos: Float32Array;
  private readonly pVel: Float32Array;
  private readonly pLife: Float32Array;
  private readonly pMaxLife: Float32Array;
  private readonly pSize: Float32Array;
  private readonly pGravity: Float32Array;

  constructor(scene: Scene, isSoftwareGl: boolean) {
    this.scene = scene;
    this.maxParticles = isSoftwareGl ? 96 : 240;

    const pMat = new MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new InstancedMesh(this.unitBox, pMat, this.maxParticles);
    this.particleMesh.setMaxCount(this.maxParticles);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.name = 'VoxlPooledParticles';
    this.scene.add(this.particleMesh);

    this.pActive = new Uint8Array(this.maxParticles);
    this.pPos = new Float32Array(this.maxParticles * 3);
    this.pVel = new Float32Array(this.maxParticles * 3);
    this.pLife = new Float32Array(this.maxParticles);
    this.pMaxLife = new Float32Array(this.maxParticles);
    this.pSize = new Float32Array(this.maxParticles);
    this.pGravity = new Float32Array(this.maxParticles);

    // Zero out all particle scales initially
    _mat4.makeScale(0, 0, 0);
    for (let i = 0; i < this.maxParticles; i++) {
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  spawnParticles(
    x: number,
    y: number,
    z: number,
    hexColor: number,
    count: number,
    speed = 3.2,
    size = 0.12,
    gravity = 12,
    lifetime = 0.65,
  ): void {
    for (let n = 0; n < count; n++) {
      const slot = this.particleMesh.recycleInstance();
      if (slot < 0) return;
      this.pActive[slot] = 1;
      const o = slot * 3;
      this.pPos[o] = x + (Math.random() - 0.5) * 0.25;
      this.pPos[o + 1] = y + (Math.random() - 0.5) * 0.25;
      this.pPos[o + 2] = z + (Math.random() - 0.5) * 0.25;
      this.pVel[o] = (Math.random() - 0.5) * speed * 1.4;
      this.pVel[o + 1] = Math.random() * speed + 1.0;
      this.pVel[o + 2] = (Math.random() - 0.5) * speed * 1.4;
      this.pMaxLife[slot] = lifetime * (0.7 + Math.random() * 0.5);
      this.pLife[slot] = this.pMaxLife[slot];
      this.pSize[slot] = size * (0.7 + Math.random() * 0.6);
      this.pGravity[slot] = gravity;
      this.particleMesh.setColorAt(slot, _color.setHex(hexColor));
    }
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  spawnDrop(itemId: string, count: number, x: number, y: number, z: number): void {
    if (this.drops.length > 64) {
      const oldest = this.drops.shift();
      if (oldest) {
        this.scene.remove(oldest.mesh);
        (oldest.mesh.material as MeshLambertMaterial).dispose();
      }
    }
    const def = getItemDef(itemId);
    const mat = new MeshLambertMaterial({
      color: def ? new Color(def.color) : 0xffffff,
    });
    const mesh = new Mesh(this.itemBox, mat);
    mesh.position.set(x, y, z);
    this.scene.add(mesh);

    this.drops.push({
      id: this.nextId++,
      itemId,
      count,
      x,
      y,
      z,
      vx: (Math.random() - 0.5) * 2.2,
      vy: 3.4 + Math.random() * 1.5,
      vz: (Math.random() - 0.5) * 2.2,
      age: 0,
      mesh,
    });
  }

  spawnProjectile(
    kind: ProjectileEntity['kind'],
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    speed: number,
    damage: number,
  ): void {
    const colorMap: Record<ProjectileEntity['kind'], number> = {
      player_arrow: 0xd9c298,
      skeleton_arrow: 0xe6e0cf,
      fireball: 0xff6b1a,
      ender_pearl: 0x1fc4ab,
    };
    const mat = new MeshBasicMaterial({ color: colorMap[kind] });
    const geo = kind === 'fireball' || kind === 'ender_pearl' ? this.fireballGeo : this.arrowGeo;
    const mesh = new Mesh(geo, mat);
    mesh.position.set(x, y, z);
    this.scene.add(mesh);

    this.projectiles.push({
      id: this.nextId++,
      kind,
      x,
      y,
      z,
      vx: dirX * speed,
      vy: dirY * speed,
      vz: dirZ * speed,
      damage,
      life: 5.0,
      mesh,
    });
  }

  /**
   * Builds a composite multi-part articulated 3D voxel mob mesh (6-12 distinct parts, pivoted at bottom).
   */
  spawnMob(kind: MobKind, x: number, y: number, z: number): MobEntity {
    const root = new Group();
    root.position.set(x, y, z);

    const limbs: Group[] = [];
    let headGroup: Group | undefined;

    const addPart = (
      parent: Group,
      w: number,
      h: number,
      d: number,
      px: number,
      py: number,
      pz: number,
      hex: number,
      emissiveHex?: number,
    ): Mesh => {
      const mat = new MeshLambertMaterial({
        color: hex,
        emissive: emissiveHex ?? 0x000000,
      });
      const m = new Mesh(this.unitBox, mat);
      m.scale.set(w, h, d);
      m.position.set(px, py, pz);
      parent.add(m);
      return m;
    };

    const addLimb = (
      w: number,
      h: number,
      d: number,
      pivotX: number,
      pivotY: number,
      pivotZ: number,
      hex: number,
    ): Group => {
      const g = new Group();
      g.position.set(pivotX, pivotY, pivotZ);
      addPart(g, w, h, d, 0, -h * 0.5, 0, hex);
      root.add(g);
      limbs.push(g);
      return g;
    };

    let bodyMesh!: Mesh;
    let baseColor = 0xffffff;
    let hostile = false;
    let maxHp = 10;
    let speed = 2.0;
    let attackDamage = 0;
    let halfWidth = 0.36;
    let height = 1.0;

    switch (kind) {
      case 'pig': {
        baseColor = 0xf09fa4;
        maxHp = 10;
        speed = 2.1;
        height = 0.85;
        bodyMesh = addPart(root, 0.65, 0.45, 0.9, 0, 0.52, 0, baseColor);
        headGroup = new Group();
        headGroup.position.set(0, 0.62, 0.48);
        addPart(headGroup, 0.48, 0.44, 0.44, 0, 0, 0.14, 0xf2a8ad);
        addPart(headGroup, 0.22, 0.16, 0.1, 0, -0.06, 0.38, 0xd87983); // snout
        addPart(headGroup, 0.08, 0.08, 0.04, -0.14, 0.06, 0.36, 0x1a1a1a);
        addPart(headGroup, 0.08, 0.08, 0.04, 0.14, 0.06, 0.36, 0x1a1a1a);
        root.add(headGroup);
        addLimb(0.18, 0.32, 0.18, -0.2, 0.32, 0.28, 0xe28d93);
        addLimb(0.18, 0.32, 0.18, 0.2, 0.32, 0.28, 0xe28d93);
        addLimb(0.18, 0.32, 0.18, -0.2, 0.32, -0.28, 0xe28d93);
        addLimb(0.18, 0.32, 0.18, 0.2, 0.32, -0.28, 0xe28d93);
        break;
      }
      case 'cow': {
        baseColor = 0x593d2b;
        maxHp = 12;
        speed = 1.9;
        height = 1.25;
        halfWidth = 0.45;
        bodyMesh = addPart(root, 0.72, 0.56, 1.05, 0, 0.78, 0, baseColor);
        addPart(root, 0.74, 0.26, 0.34, 0, 0.84, 0.1, 0xdad5cd); // cow spot
        headGroup = new Group();
        headGroup.position.set(0, 0.96, 0.58);
        addPart(headGroup, 0.46, 0.46, 0.42, 0, 0, 0.14, 0x4f3524);
        addPart(headGroup, 0.08, 0.18, 0.08, -0.22, 0.24, 0.12, 0xd9d2c5); // horn
        addPart(headGroup, 0.08, 0.18, 0.08, 0.22, 0.24, 0.12, 0xd9d2c5); // horn
        addPart(headGroup, 0.08, 0.08, 0.04, -0.13, 0.04, 0.36, 0x111111);
        addPart(headGroup, 0.08, 0.08, 0.04, 0.13, 0.04, 0.36, 0x111111);
        root.add(headGroup);
        addLimb(0.18, 0.52, 0.18, -0.22, 0.52, 0.36, 0x452e20);
        addLimb(0.18, 0.52, 0.18, 0.22, 0.52, 0.36, 0x452e20);
        addLimb(0.18, 0.52, 0.18, -0.22, 0.52, -0.36, 0x452e20);
        addLimb(0.18, 0.52, 0.18, 0.22, 0.52, -0.36, 0x452e20);
        break;
      }
      case 'sheep': {
        baseColor = 0xf0f2f5;
        maxHp = 8;
        speed = 2.0;
        height = 1.1;
        bodyMesh = addPart(root, 0.72, 0.56, 0.96, 0, 0.7, 0, baseColor);
        headGroup = new Group();
        headGroup.position.set(0, 0.88, 0.5);
        addPart(headGroup, 0.42, 0.4, 0.44, 0, 0, 0.14, 0xdcc6b0);
        addPart(headGroup, 0.44, 0.16, 0.34, 0, 0.2, 0.1, 0xf2f4f7); // wool cap
        addPart(headGroup, 0.07, 0.07, 0.04, -0.12, 0.03, 0.36, 0x181818);
        addPart(headGroup, 0.07, 0.07, 0.04, 0.12, 0.03, 0.36, 0x181818);
        root.add(headGroup);
        addLimb(0.16, 0.44, 0.16, -0.2, 0.44, 0.3, 0xcab09a);
        addLimb(0.16, 0.44, 0.16, 0.2, 0.44, 0.3, 0xcab09a);
        addLimb(0.16, 0.44, 0.16, -0.2, 0.44, -0.3, 0xcab09a);
        addLimb(0.16, 0.44, 0.16, 0.2, 0.44, -0.3, 0xcab09a);
        break;
      }
      case 'chicken': {
        baseColor = 0xf5f7fa;
        maxHp = 5;
        speed = 2.4;
        halfWidth = 0.25;
        height = 0.65;
        bodyMesh = addPart(root, 0.38, 0.32, 0.46, 0, 0.38, 0, baseColor);
        headGroup = new Group();
        headGroup.position.set(0, 0.56, 0.22);
        addPart(headGroup, 0.24, 0.26, 0.24, 0, 0, 0.06, 0xf8f9fb);
        addPart(headGroup, 0.14, 0.08, 0.14, 0, -0.02, 0.22, 0xe8a838); // beak
        addPart(headGroup, 0.08, 0.1, 0.08, 0, -0.1, 0.18, 0xd63232); // wattle
        root.add(headGroup);
        addLimb(0.06, 0.24, 0.06, -0.1, 0.24, 0, 0xe8a838);
        addLimb(0.06, 0.24, 0.06, 0.1, 0.24, 0, 0xe8a838);
        break;
      }
      case 'zombie': {
        hostile = true;
        baseColor = 0x458046;
        maxHp = 20;
        speed = 2.8;
        attackDamage = 4;
        height = 1.75;
        bodyMesh = addPart(root, 0.56, 0.68, 0.3, 0, 1.02, 0, 0x2e7a8c); // tunic
        headGroup = new Group();
        headGroup.position.set(0, 1.56, 0);
        addPart(headGroup, 0.46, 0.46, 0.46, 0, 0, 0, baseColor);
        addPart(headGroup, 0.1, 0.07, 0.04, -0.11, 0.03, 0.24, 0x162417);
        addPart(headGroup, 0.1, 0.07, 0.04, 0.11, 0.03, 0.24, 0x162417);
        root.add(headGroup);
        // Outstretched arms
        addPart(root, 0.18, 0.18, 0.58, -0.37, 1.22, 0.24, baseColor);
        addPart(root, 0.18, 0.18, 0.58, 0.37, 1.22, 0.24, baseColor);
        addLimb(0.22, 0.68, 0.22, -0.14, 0.68, 0, 0x3b3578);
        addLimb(0.22, 0.68, 0.22, 0.14, 0.68, 0, 0x3b3578);
        break;
      }
      case 'skeleton': {
        hostile = true;
        baseColor = 0xdcd9ce;
        maxHp = 18;
        speed = 3.0;
        attackDamage = 4;
        height = 1.75;
        bodyMesh = addPart(root, 0.44, 0.66, 0.22, 0, 1.02, 0, baseColor);
        headGroup = new Group();
        headGroup.position.set(0, 1.56, 0);
        addPart(headGroup, 0.44, 0.44, 0.44, 0, 0, 0, 0xe8e4d8);
        addPart(headGroup, 0.1, 0.09, 0.04, -0.1, 0.02, 0.23, 0x141414);
        addPart(headGroup, 0.1, 0.09, 0.04, 0.1, 0.02, 0.23, 0x141414);
        root.add(headGroup);
        addPart(root, 0.11, 0.11, 0.54, -0.3, 1.22, 0.22, baseColor);
        addPart(root, 0.11, 0.11, 0.54, 0.3, 1.22, 0.22, baseColor);
        addPart(root, 0.08, 0.56, 0.08, 0.3, 1.22, 0.48, 0x8a5d32); // bow
        addLimb(0.12, 0.68, 0.12, -0.13, 0.68, 0, baseColor);
        addLimb(0.12, 0.68, 0.12, 0.13, 0.68, 0, baseColor);
        break;
      }
      case 'creeper': {
        hostile = true;
        baseColor = 0x4ca843;
        maxHp = 16;
        speed = 3.1;
        attackDamage = 14;
        height = 1.65;
        bodyMesh = addPart(root, 0.48, 0.82, 0.32, 0, 0.82, 0, baseColor);
        headGroup = new Group();
        headGroup.position.set(0, 1.44, 0);
        addPart(headGroup, 0.48, 0.48, 0.48, 0, 0, 0, 0x52b848);
        addPart(headGroup, 0.11, 0.11, 0.04, -0.11, 0.06, 0.25, 0x111111);
        addPart(headGroup, 0.11, 0.11, 0.04, 0.11, 0.06, 0.25, 0x111111);
        addPart(headGroup, 0.16, 0.14, 0.04, 0, -0.08, 0.25, 0x111111);
        root.add(headGroup);
        addLimb(0.2, 0.42, 0.2, -0.14, 0.42, 0.16, 0x3b8c34);
        addLimb(0.2, 0.42, 0.2, 0.14, 0.42, 0.16, 0x3b8c34);
        addLimb(0.2, 0.42, 0.2, -0.14, 0.42, -0.16, 0x3b8c34);
        addLimb(0.2, 0.42, 0.2, 0.14, 0.42, -0.16, 0x3b8c34);
        break;
      }
      case 'spider': {
        hostile = true;
        baseColor = 0x2e292b;
        maxHp = 14;
        speed = 4.0;
        attackDamage = 3;
        halfWidth = 0.5;
        height = 0.72;
        bodyMesh = addPart(root, 0.62, 0.42, 0.78, 0, 0.44, -0.18, baseColor);
        headGroup = new Group();
        headGroup.position.set(0, 0.44, 0.34);
        addPart(headGroup, 0.44, 0.36, 0.4, 0, 0, 0, 0x242022);
        addPart(headGroup, 0.08, 0.07, 0.04, -0.11, 0.04, 0.21, 0xff2222, 0xbb0000);
        addPart(headGroup, 0.08, 0.07, 0.04, 0.11, 0.04, 0.21, 0xff2222, 0xbb0000);
        root.add(headGroup);
        for (let i = 0; i < 4; i++) {
          const lz = -0.3 + i * 0.22;
          addLimb(0.5, 0.08, 0.08, -0.45, 0.34, lz, 0x242022);
          addLimb(0.5, 0.08, 0.08, 0.45, 0.34, lz, 0x242022);
        }
        break;
      }
      case 'enderman': {
        hostile = true;
        baseColor = 0x16141d;
        maxHp = 36;
        speed = 3.8;
        attackDamage = 6;
        height = 2.6;
        bodyMesh = addPart(root, 0.48, 0.85, 0.26, 0, 1.72, 0, baseColor);
        headGroup = new Group();
        headGroup.position.set(0, 2.38, 0);
        addPart(headGroup, 0.46, 0.46, 0.46, 0, 0, 0, 0x1c1824);
        addPart(headGroup, 0.12, 0.06, 0.04, -0.11, 0.02, 0.24, 0xe84aff, 0xb822e0);
        addPart(headGroup, 0.12, 0.06, 0.04, 0.11, 0.02, 0.24, 0xe84aff, 0xb822e0);
        root.add(headGroup);
        addLimb(0.11, 1.35, 0.11, -0.32, 2.08, 0, 0x121017);
        addLimb(0.11, 1.35, 0.11, 0.32, 2.08, 0, 0x121017);
        addLimb(0.12, 1.32, 0.12, -0.14, 1.32, 0, 0x121017);
        addLimb(0.12, 1.32, 0.12, 0.14, 1.32, 0, 0x121017);
        break;
      }
      case 'blaze': {
        hostile = true;
        baseColor = 0xffae24;
        maxHp = 22;
        speed = 2.6;
        attackDamage = 5;
        height = 1.6;
        bodyMesh = addPart(root, 0.34, 0.85, 0.34, 0, 0.9, 0, 0xd96b16, 0x883300);
        headGroup = new Group();
        headGroup.position.set(0, 1.48, 0);
        addPart(headGroup, 0.42, 0.42, 0.42, 0, 0, 0, 0xffc633, 0xaa6600);
        addPart(headGroup, 0.1, 0.07, 0.04, -0.1, 0.04, 0.22, 0xffffff, 0xffffff);
        addPart(headGroup, 0.1, 0.07, 0.04, 0.1, 0.04, 0.22, 0xffffff, 0xffffff);
        root.add(headGroup);
        for (let i = 0; i < 4; i++) {
          const ang = (i * Math.PI) / 2;
          addLimb(0.1, 0.56, 0.1, Math.cos(ang) * 0.45, 1.15, Math.sin(ang) * 0.45, 0xffd24d);
        }
        break;
      }
      case 'ender_dragon': {
        hostile = true;
        baseColor = 0x1e1a26;
        maxHp = 180;
        speed = 7.5;
        attackDamage = 9;
        halfWidth = 1.8;
        height = 2.2;
        bodyMesh = addPart(root, 1.5, 1.1, 3.2, 0, 1.1, 0, 0x1a1721);
        // Spine spikes
        for (let i = -1; i <= 1; i++) {
          addPart(root, 0.24, 0.4, 0.32, 0, 1.8, i * 0.9, 0x4b4459);
        }
        headGroup = new Group();
        headGroup.position.set(0, 1.3, 2.0);
        addPart(headGroup, 0.95, 0.78, 1.25, 0, 0, 0.4, 0x201c29);
        addPart(headGroup, 0.18, 0.1, 0.06, -0.26, 0.12, 1.04, 0xff42f0, 0xd41ce0);
        addPart(headGroup, 0.18, 0.1, 0.06, 0.26, 0.12, 1.04, 0xff42f0, 0xd41ce0);
        root.add(headGroup);
        // Tail
        addPart(root, 0.55, 0.48, 2.2, 0, 1.0, -2.5, 0x1d1a24);
        // Articulated wings
        const leftWing = new Group();
        leftWing.position.set(-0.75, 1.3, 0.2);
        addPart(leftWing, 3.4, 0.14, 1.5, -1.7, 0, 0, 0x2c2438);
        root.add(leftWing);
        limbs.push(leftWing);

        const rightWing = new Group();
        rightWing.position.set(0.75, 1.3, 0.2);
        addPart(rightWing, 3.4, 0.14, 1.5, 1.7, 0, 0, 0x2c2438);
        root.add(rightWing);
        limbs.push(rightWing);
        break;
      }
    }

    this.scene.add(root);

    const mob: MobEntity = {
      id: this.nextId++,
      kind,
      hostile,
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: Math.random() * Math.PI * 2,
      hp: maxHp,
      maxHp,
      halfWidth,
      height,
      speed,
      attackDamage,
      aiTimer: 1 + Math.random() * 2,
      wanderYaw: Math.random() * Math.PI * 2,
      attackCooldown: 0.8,
      telegraphTimer: 0,
      hurtFlash: 0,
      koTimer: 0,
      fireTicks: 0,
      walkPhase: Math.random() * 6,
      orbitAngle: Math.random() * Math.PI * 2,
      mesh: root,
      limbs,
      head: headGroup,
      bodyMesh,
      baseColor,
    };
    this.mobs.push(mob);
    return mob;
  }

  getActiveBoss(): MobEntity | null {
    for (const m of this.mobs) {
      if (m.kind === 'ender_dragon' && m.koTimer === 0 && m.hp > 0) return m;
    }
    return null;
  }

  hitMob(
    mob: MobEntity,
    damage: number,
    knockX: number,
    knockZ: number,
    ignite: boolean,
    callbacks: MobStepCallbacks,
  ): boolean {
    if (mob.koTimer > 0) return false;
    mob.hp -= damage;
    mob.hurtFlash = 0.22;
    mob.vx += knockX * 6.5;
    mob.vy = Math.max(mob.vy, 4.2);
    mob.vz += knockZ * 6.5;
    if (ignite) mob.fireTicks = 4.0;

    // Panic passive mobs
    if (!mob.hostile) {
      mob.wanderYaw = Math.atan2(knockX, knockZ);
      mob.aiTimer = 3.0;
    }

    this.spawnParticles(mob.x, mob.y + mob.height * 0.6, mob.z, 0xd63636, 10, 4.0, 0.11);

    if (mob.hp <= 0) {
      mob.hp = 0;
      mob.koTimer = 0.42;
      this.dropMobLoot(mob);
      callbacks.onMobKilled(mob);
      return true;
    }
    return false;
  }

  private dropMobLoot(mob: MobEntity): void {
    const x = mob.x;
    const y = mob.y + 0.5;
    const z = mob.z;
    switch (mob.kind) {
      case 'pig':
        this.spawnDrop('raw_pork', 2, x, y, z);
        break;
      case 'cow':
        this.spawnDrop('raw_beef', 2, x, y, z);
        this.spawnDrop('leather', 1 + (Math.random() > 0.4 ? 1 : 0), x + 0.2, y, z);
        break;
      case 'sheep':
        this.spawnDrop('wool', 2, x, y, z);
        this.spawnDrop('raw_pork', 1, x - 0.2, y, z);
        break;
      case 'chicken':
        this.spawnDrop('feather', 2, x, y, z);
        break;
      case 'zombie':
        this.spawnDrop('rotten_flesh', 1, x, y, z);
        if (Math.random() < 0.22) this.spawnDrop('iron_ingot', 1, x, y, z);
        break;
      case 'skeleton':
        this.spawnDrop('bone', 2, x, y, z);
        this.spawnDrop('arrow', 3, x + 0.2, y, z);
        break;
      case 'creeper':
        this.spawnDrop('gunpowder', 2, x, y, z);
        break;
      case 'spider':
        this.spawnDrop('string', 2, x, y, z);
        break;
      case 'enderman':
        this.spawnDrop('ender_pearl', 1 + (Math.random() > 0.5 ? 1 : 0), x, y, z);
        break;
      case 'blaze':
        this.spawnDrop('blaze_rod', 2, x, y, z);
        break;
      case 'ender_dragon':
        this.spawnDrop('diamond', 8, x, y + 1, z);
        this.spawnDrop('emerald', 6, x + 0.5, y + 1, z);
        break;
    }
  }

  clearAllEntities(): void {
    for (const m of this.mobs) {
      this.disposeGroup(m.mesh);
    }
    this.mobs.length = 0;

    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
      (p.mesh.material as MeshBasicMaterial).dispose();
    }
    this.projectiles.length = 0;

    for (const d of this.drops) {
      this.scene.remove(d.mesh);
      (d.mesh.material as MeshLambertMaterial).dispose();
    }
    this.drops.length = 0;
  }

  private disposeGroup(group: Group): void {
    this.scene.remove(group);
    const disposeRec = (obj: Group | Mesh) => {
      for (const ch of obj.children) {
        disposeRec(ch as Group | Mesh);
      }
      if ((obj as Mesh).isMesh) {
        const mat = (obj as Mesh).material as { dispose?: () => void } | Array<{ dispose?: () => void }> | undefined;
        if (mat && !Array.isArray(mat) && typeof mat.dispose === 'function') mat.dispose();
      }
    };
    disposeRec(group);
  }

  /**
   * Ray-sphere test to find the closest living mob in player's melee attack cone.
   */
  findMobInCrosshair(
    origin: Vector3,
    dir: Vector3,
    maxDist: number,
  ): MobEntity | null {
    let best: MobEntity | null = null;
    let bestT = maxDist;
    for (const m of this.mobs) {
      if (m.koTimer > 0) continue;
      const cx = m.x - origin.x;
      const cy = m.y + m.height * 0.55 - origin.y;
      const cz = m.z - origin.z;
      const proj = cx * dir.x + cy * dir.y + cz * dir.z;
      if (proj < 0 || proj > bestT) continue;
      const perpSq = cx * cx + cy * cy + cz * cz - proj * proj;
      const hitRad = Math.max(m.halfWidth * 1.45, 0.58);
      if (perpSq <= hitRad * hitRad) {
        bestT = proj;
        best = m;
      }
    }
    return best;
  }

  step(
    dt: number,
    player: PlayerState,
    isNight: boolean,
    isCreative: boolean,
    isPlaying: boolean,
    getVoxel: VoxelSampler,
    findGroundY: (wx: number, wz: number) => number,
    callbacks: MobStepCallbacks,
  ): void {
    this.stepParticles(dt);
    this.stepDrops(dt, player, getVoxel, callbacks);
    this.stepProjectiles(dt, player, isCreative, getVoxel, callbacks);

    // Dynamic Mob Spawning (respects dimension, time of day, and clean mob cap)
    if (isPlaying) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 3.5;
        this.maintainPopulation(player, isNight, findGroundY);
      }
    }

    // Step all mobs with attack token budget (max 3 active hostile melee attackers at once)
    let meleeTokens = 3;
    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i];

      // Despawn very distant regular mobs (keep Ender Dragon)
      const distPlayer = Math.hypot(m.x - player.x, m.z - player.z);
      if (m.kind !== 'ender_dragon' && distPlayer > 54) {
        this.disposeGroup(m.mesh);
        this.mobs.splice(i, 1);
        continue;
      }

      // KO topple transition
      if (m.koTimer > 0) {
        m.koTimer -= dt;
        m.mesh.rotation.z = (1 - Math.max(0, m.koTimer) / 0.42) * (Math.PI * 0.5);
        if (m.koTimer <= 0) {
          this.spawnParticles(m.x, m.y + 0.5, m.z, 0xdde5ee, 10, 2.2, 0.14, -2, 0.5);
          this.disposeGroup(m.mesh);
          this.mobs.splice(i, 1);
        }
        continue;
      }

      // Hit flash visual feedback
      if (m.hurtFlash > 0) {
        m.hurtFlash = Math.max(0, m.hurtFlash - dt);
        (m.bodyMesh.material as MeshLambertMaterial).emissive.setHex(m.hurtFlash > 0 ? 0xaa2222 : 0x000000);
      }

      // Sunlight burn on Zombies & Skeletons during daytime in Overworld
      if (
        !isNight &&
        player.dimension === DimensionId.Overworld &&
        (m.kind === 'zombie' || m.kind === 'skeleton')
      ) {
        m.fireTicks = Math.max(m.fireTicks, 1.5);
      }

      if (m.fireTicks > 0) {
        m.fireTicks -= dt;
        if (Math.random() < dt * 3) {
          this.spawnParticles(m.x, m.y + m.height * 0.7, m.z, 0xff7722, 2, 1.4, 0.1, -3, 0.4);
          m.hp -= 1;
          if (m.hp <= 0) {
            m.koTimer = 0.35;
            this.dropMobLoot(m);
            continue;
          }
        }
      }

      m.attackCooldown = Math.max(0, m.attackCooldown - dt);
      const dx = player.x - m.x;
      const dy = player.y - m.y;
      const dz = player.z - m.z;
      const horizDist = Math.hypot(dx, dz) || 0.001;

      if (m.kind === 'ender_dragon') {
        this.stepEnderDragon(m, dt, player, isPlaying, isCreative, callbacks);
      } else if (m.kind === 'blaze') {
        this.stepBlaze(m, dt, player, dx, dy, dz, horizDist, isPlaying, isCreative, callbacks);
      } else if (!m.hostile || !isPlaying || isCreative || horizDist > 24) {
        this.stepWander(m, dt);
        this.integrateMobGroundPhysics(m, dt, getVoxel);
      } else {
        // Distinct hostile AI policies
        if (m.kind === 'creeper') {
          this.stepCreeper(m, dt, dx, dz, horizDist, callbacks);
        } else if (m.kind === 'skeleton') {
          this.stepSkeleton(m, dt, player, dx, dy, dz, horizDist, callbacks);
        } else if (m.kind === 'enderman') {
          this.stepEnderman(m, dt, player, dx, dz, horizDist, findGroundY, callbacks);
        } else if (m.kind === 'spider') {
          this.stepSpider(m, dt, dx, dz, horizDist, meleeTokens > 0, callbacks);
          if (horizDist < 5) meleeTokens--;
        } else {
          // Zombie relentless chaser
          this.stepZombie(m, dt, dx, dz, horizDist, meleeTokens > 0, callbacks);
          if (horizDist < 5) meleeTokens--;
        }
        this.integrateMobGroundPhysics(m, dt, getVoxel);
      }

      // Sync visual transform & gait-synced limb swing
      m.mesh.position.set(m.x, m.y, m.z);
      m.mesh.rotation.y = m.yaw;
      const moveSpeed = Math.hypot(m.vx, m.vz);
      m.walkPhase += moveSpeed * dt * 3.4;
      if (m.kind === 'ender_dragon') {
        const flap = Math.sin(m.walkPhase * 1.4) * 0.55;
        if (m.limbs[0]) m.limbs[0].rotation.z = flap;
        if (m.limbs[1]) m.limbs[1].rotation.z = -flap;
      } else if (m.kind === 'blaze') {
        for (let l = 0; l < m.limbs.length; l++) {
          const ang = m.orbitAngle + (l * Math.PI) / 2;
          m.limbs[l].position.set(Math.cos(ang) * 0.45, 1.15 + Math.sin(ang * 2) * 0.1, Math.sin(ang) * 0.45);
        }
      } else {
        const amp = Math.min(0.65, moveSpeed * 0.18);
        for (let l = 0; l < m.limbs.length; l++) {
          const sign = l % 2 === 0 ? 1 : -1;
          m.limbs[l].rotation.x = Math.sin(m.walkPhase) * amp * sign;
        }
      }
    }
  }

  private stepWander(m: MobEntity, dt: number): void {
    m.aiTimer -= dt;
    if (m.aiTimer <= 0) {
      m.aiTimer = 2.0 + Math.random() * 3.5;
      if (Math.random() < 0.35) {
        m.vx = 0;
        m.vz = 0;
      } else {
        m.wanderYaw = Math.random() * Math.PI * 2;
      }
    }
    const moving = m.aiTimer > 0.6;
    const spd = moving ? m.speed * 0.6 : 0;
    m.vx += (Math.sin(m.wanderYaw) * spd - m.vx) * Math.min(1, dt * 6);
    m.vz += (Math.cos(m.wanderYaw) * spd - m.vz) * Math.min(1, dt * 6);
    m.yaw = m.wanderYaw;
  }

  private stepZombie(
    m: MobEntity,
    dt: number,
    dx: number,
    dz: number,
    dist: number,
    hasToken: boolean,
    callbacks: MobStepCallbacks,
  ): void {
    const dirX = dx / dist;
    const dirZ = dz / dist;
    m.yaw = Math.atan2(dirX, dirZ);
    const desiredSpd = hasToken || dist > 3.2 ? m.speed : m.speed * 0.35;
    m.vx += (dirX * desiredSpd - m.vx) * Math.min(1, dt * 7);
    m.vz += (dirZ * desiredSpd - m.vz) * Math.min(1, dt * 7);

    if (dist < 1.35 && m.attackCooldown <= 0 && hasToken) {
      m.attackCooldown = 1.15;
      callbacks.onPlayerDamaged(m.attackDamage, 'Zombie', dirX, dirZ);
    }
  }

  private stepCreeper(
    m: MobEntity,
    dt: number,
    dx: number,
    dz: number,
    dist: number,
    callbacks: MobStepCallbacks,
  ): void {
    const dirX = dx / dist;
    const dirZ = dz / dist;
    m.yaw = Math.atan2(dirX, dirZ);

    if (dist < 2.6 || m.telegraphTimer > 0) {
      if (m.telegraphTimer === 0) {
        callbacks.onCreeperHiss();
      }
      m.telegraphTimer += dt;
      m.vx *= 0.85;
      m.vz *= 0.85;
      // Swell & flash white telegraph before detonation
      const pulse = 1 + Math.sin(m.telegraphTimer * 28) * 0.1 + m.telegraphTimer * 0.14;
      m.mesh.scale.set(pulse, pulse, pulse);
      const flash = Math.floor(m.telegraphTimer * 12) % 2 === 0;
      (m.bodyMesh.material as MeshLambertMaterial).emissive.setHex(flash ? 0xffffff : 0x336622);

      if (dist > 4.8 && m.telegraphTimer < 0.9) {
        // Player escaped fuse radius!
        m.telegraphTimer = 0;
        m.mesh.scale.set(1, 1, 1);
        (m.bodyMesh.material as MeshLambertMaterial).emissive.setHex(0x000000);
      } else if (m.telegraphTimer >= 1.25) {
        callbacks.onCreeperExplode(m.x, m.y + 0.6, m.z, 14);
        m.hp = 0;
        m.koTimer = 0.01;
      }
    } else {
      m.vx += (dirX * m.speed - m.vx) * Math.min(1, dt * 7);
      m.vz += (dirZ * m.speed - m.vz) * Math.min(1, dt * 7);
    }
  }

  private stepSkeleton(
    m: MobEntity,
    dt: number,
    player: PlayerState,
    dx: number,
    dy: number,
    dz: number,
    dist: number,
    callbacks: MobStepCallbacks,
  ): void {
    const dirX = dx / dist;
    const dirZ = dz / dist;
    m.yaw = Math.atan2(dirX, dirZ);

    // Kiter AI: keep 6..11m optimal bow range, strafe sideways
    const strafeDir = m.id % 2 === 0 ? 1 : -1;
    let moveX = -dirZ * strafeDir * 0.6;
    let moveZ = dirX * strafeDir * 0.6;
    if (dist > 11) {
      moveX += dirX;
      moveZ += dirZ;
    } else if (dist < 5.5) {
      moveX -= dirX;
      moveZ -= dirZ;
    }
    const ml = Math.hypot(moveX, moveZ) || 1;
    m.vx += ((moveX / ml) * m.speed * 0.85 - m.vx) * Math.min(1, dt * 6);
    m.vz += ((moveZ / ml) * m.speed * 0.85 - m.vz) * Math.min(1, dt * 6);

    // Telegraph bow draw then fire arrow
    if (dist < 16 && m.attackCooldown <= 0) {
      m.telegraphTimer += dt;
      (m.bodyMesh.material as MeshLambertMaterial).emissive.setHex(0x444422);
      if (m.telegraphTimer >= 0.55) {
        m.telegraphTimer = 0;
        m.attackCooldown = 2.1;
        (m.bodyMesh.material as MeshLambertMaterial).emissive.setHex(0x000000);
        const aimY = player.y + 1.1 - (m.y + 1.35);
        const aimLen = Math.hypot(dx, aimY, dz) || 1;
        this.spawnProjectile(
          'skeleton_arrow',
          m.x + dirX * 0.5,
          m.y + 1.35,
          m.z + dirZ * 0.5,
          dx / aimLen,
          aimY / aimLen + 0.08,
          dz / aimLen,
          14.5,
          m.attackDamage,
        );
        callbacks.onArrowShoot();
      }
    }
  }

  private stepSpider(
    m: MobEntity,
    dt: number,
    dx: number,
    dz: number,
    dist: number,
    hasToken: boolean,
    callbacks: MobStepCallbacks,
  ): void {
    const dirX = dx / dist;
    const dirZ = dz / dist;
    m.yaw = Math.atan2(dirX, dirZ);

    // Leaping Charger: crouch telegraph at 3.5..6m then leap!
    if (dist > 2.4 && dist < 5.8 && m.attackCooldown <= 0 && hasToken) {
      m.telegraphTimer += dt;
      m.mesh.scale.set(1.12, 0.78, 1.12);
      if (m.telegraphTimer >= 0.35) {
        m.telegraphTimer = 0;
        m.mesh.scale.set(1, 1, 1);
        m.attackCooldown = 1.6;
        m.vx = dirX * 7.8;
        m.vy = 5.4;
        m.vz = dirZ * 7.8;
      }
    } else {
      m.vx += (dirX * m.speed - m.vx) * Math.min(1, dt * 7);
      m.vz += (dirZ * m.speed - m.vz) * Math.min(1, dt * 7);
    }

    if (dist < 1.3 && m.attackCooldown <= 0.4) {
      m.attackCooldown = 1.1;
      callbacks.onPlayerDamaged(m.attackDamage, 'Spider', dirX, dirZ);
    }
  }

  private stepEnderman(
    m: MobEntity,
    dt: number,
    player: PlayerState,
    dx: number,
    dz: number,
    dist: number,
    findGroundY: (wx: number, wz: number) => number,
    callbacks: MobStepCallbacks,
  ): void {
    const provoked = m.hp < m.maxHp || dist < 6.5;
    if (!provoked) {
      this.stepWander(m, dt);
      return;
    }
    const dirX = dx / dist;
    const dirZ = dz / dist;
    m.yaw = Math.atan2(dirX, dirZ);

    // Teleport flanker every ~3.5s
    m.aiTimer -= dt;
    if (m.aiTimer <= 0 && dist > 3.5) {
      m.aiTimer = 3.5;
      this.spawnParticles(m.x, m.y + 1.2, m.z, 0xc93aff, 12, 3.0, 0.12, -1, 0.5);
      const ang = Math.random() * Math.PI * 2;
      const nx = player.x + Math.cos(ang) * 3.8;
      const nz = player.z + Math.sin(ang) * 3.8;
      const gy = findGroundY(nx, nz);
      m.x = nx;
      m.y = gy;
      m.z = nz;
      this.spawnParticles(m.x, m.y + 1.2, m.z, 0xc93aff, 12, 3.0, 0.12, -1, 0.5);
    }

    m.vx += (dirX * m.speed - m.vx) * Math.min(1, dt * 8);
    m.vz += (dirZ * m.speed - m.vz) * Math.min(1, dt * 8);

    if (dist < 1.6 && m.attackCooldown <= 0) {
      m.attackCooldown = 1.2;
      callbacks.onPlayerDamaged(m.attackDamage, 'Enderman', dirX, dirZ);
    }
  }

  private stepBlaze(
    m: MobEntity,
    dt: number,
    player: PlayerState,
    dx: number,
    dy: number,
    dz: number,
    dist: number,
    isPlaying: boolean,
    isCreative: boolean,
    callbacks: MobStepCallbacks,
  ): void {
    m.orbitAngle += dt * 4.5;
    const targetY = player.y + 2.2 + Math.sin(m.orbitAngle * 0.5) * 0.6;
    m.y += (targetY - m.y) * Math.min(1, dt * 2.5);
    if (!isPlaying || isCreative || dist > 26) return;

    const dirX = dx / dist;
    const dirZ = dz / dist;
    m.yaw = Math.atan2(dirX, dirZ);
    if (dist > 9) {
      m.x += dirX * m.speed * dt;
      m.z += dirZ * m.speed * dt;
    }

    if (dist < 18 && m.attackCooldown <= 0) {
      m.attackCooldown = 2.4;
      const aimY = dy + 0.8;
      const len = Math.hypot(dx, aimY, dz) || 1;
      this.spawnProjectile(
        'fireball',
        m.x + dirX * 0.6,
        m.y + 1.1,
        m.z + dirZ * 0.6,
        dx / len,
        aimY / len,
        dz / len,
        11.0,
        m.attackDamage,
      );
      callbacks.onArrowShoot();
    }
  }

  private stepEnderDragon(
    m: MobEntity,
    dt: number,
    player: PlayerState,
    isPlaying: boolean,
    isCreative: boolean,
    callbacks: MobStepCallbacks,
  ): void {
    m.orbitAngle += dt * 0.55;
    m.walkPhase += dt * 4.0;
    const orbitR = 7.5;
    const targetX = Math.cos(m.orbitAngle) * orbitR;
    const targetZ = Math.sin(m.orbitAngle) * orbitR;
    const swoop = m.attackCooldown < 0.8 ? -2.2 : 0;
    const targetY = 8.4 + Math.sin(m.orbitAngle * 2) * 1.4 + swoop;

    const dx = targetX - m.x;
    const dy = targetY - m.y;
    const dz = targetZ - m.z;
    m.vx = dx * 1.4;
    m.vy = dy * 1.4;
    m.vz = dz * 1.4;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    m.z += m.vz * dt;
    m.yaw = Math.atan2(m.vx, m.vz);

    if (isPlaying && !isCreative && m.attackCooldown <= 0) {
      m.attackCooldown = 3.6;
      const pdx = player.x - m.x;
      const pdy = player.y + 1.0 - m.y;
      const pdz = player.z - m.z;
      const len = Math.hypot(pdx, pdy, pdz) || 1;
      if (len < 34) {
        this.spawnProjectile(
          'fireball',
          m.x,
          m.y,
          m.z,
          pdx / len,
          pdy / len,
          pdz / len,
          12.5,
          m.attackDamage,
        );
        callbacks.onArrowShoot();
      }
    }
  }

  private integrateMobGroundPhysics(m: MobEntity, dt: number, getVoxel: VoxelSampler): void {
    m.vy = Math.max(-24, m.vy - 22 * dt);

    const nextX = m.x + m.vx * dt;
    const nextZ = m.z + m.vz * dt;

    const footVy = Math.floor((m.y + 0.05) / VOXEL_SIZE);
    const headVy = Math.floor((m.y + m.height) / VOXEL_SIZE);
    const probeVx = Math.floor(nextX / VOXEL_SIZE);
    const probeVz = Math.floor(nextZ / VOXEL_SIZE);
    const maxStep = Math.max(1, Math.round(0.5 / VOXEL_SIZE));

    const isClearAt = (baseFootVy: number, baseHeadVy: number): boolean => {
      const midVy = Math.floor((baseFootVy + baseHeadVy) * 0.5);
      return (
        !isBlockSolid(getVoxel(probeVx, baseFootVy, probeVz)) &&
        !isBlockSolid(getVoxel(probeVx, midVy, probeVz)) &&
        !isBlockSolid(getVoxel(probeVx, baseHeadVy, probeVz))
      );
    };

    if (isClearAt(footVy, headVy)) {
      m.x = nextX;
      m.z = nextZ;
    } else {
      let stepped = false;
      for (let s = 1; s <= maxStep; s++) {
        if (isClearAt(footVy + s, headVy + s)) {
          m.x = nextX;
          m.z = nextZ;
          m.y += s * VOXEL_SIZE;
          stepped = true;
          break;
        }
      }
      if (!stepped) {
        // Bounce off obstacle when wandering
        m.wanderYaw += Math.PI * 0.65;
        m.vx = 0;
        m.vz = 0;
      }
    }

    const nextY = m.y + m.vy * dt;
    const groundCheckVy = Math.floor(nextY / VOXEL_SIZE);
    const curVx = Math.floor(m.x / VOXEL_SIZE);
    const curVz = Math.floor(m.z / VOXEL_SIZE);
    if (m.vy < 0 && isBlockSolid(getVoxel(curVx, groundCheckVy, curVz))) {
      m.y = (groundCheckVy + 1) * VOXEL_SIZE;
      m.vy = 0;
    } else {
      m.y = nextY;
    }
  }

  private stepDrops(
    dt: number,
    player: PlayerState,
    getVoxel: VoxelSampler,
    callbacks: MobStepCallbacks,
  ): void {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      if (d.age > 90) {
        this.scene.remove(d.mesh);
        (d.mesh.material as MeshLambertMaterial).dispose();
        this.drops.splice(i, 1);
        continue;
      }

      d.vy = Math.max(-16, d.vy - 18 * dt);
      d.x += d.vx * dt;
      d.z += d.vz * dt;
      d.vx *= Math.pow(0.2, dt);
      d.vz *= Math.pow(0.2, dt);

      const nextY = d.y + d.vy * dt;
      const gvy = Math.floor((nextY - 0.12) / VOXEL_SIZE);
      if (d.vy < 0 && isBlockSolid(getVoxel(Math.floor(d.x / VOXEL_SIZE), gvy, Math.floor(d.z / VOXEL_SIZE)))) {
        d.y = (gvy + 1) * VOXEL_SIZE + 0.14;
        d.vy = 0;
      } else {
        d.y = nextY;
      }

      // Magnetize toward player when within 2.0m
      const dx = player.x - d.x;
      const dy = player.y + 0.7 - d.y;
      const dz = player.z - d.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 2.1 && d.age > 0.25) {
        d.x += (dx / (dist || 1)) * 7.5 * dt;
        d.y += (dy / (dist || 1)) * 7.5 * dt;
        d.z += (dz / (dist || 1)) * 7.5 * dt;
      }
      if (dist < 0.85 && d.age > 0.25) {
        if (callbacks.onPickupItem(d.itemId, d.count)) {
          this.scene.remove(d.mesh);
          (d.mesh.material as MeshLambertMaterial).dispose();
          this.drops.splice(i, 1);
          continue;
        }
      }

      d.mesh.position.set(d.x, d.y + Math.sin(d.age * 3.5) * 0.06, d.z);
      d.mesh.rotation.y = d.age * 2.2;
    }
  }

  private stepProjectiles(
    dt: number,
    player: PlayerState,
    isCreative: boolean,
    getVoxel: VoxelSampler,
    callbacks: MobStepCallbacks,
  ): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.kind !== 'fireball') {
        p.vy -= 14 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);

      let remove = p.life <= 0;

      // World block hit
      if (!remove && isBlockSolid(getVoxel(Math.floor(p.x / VOXEL_SIZE), Math.floor(p.y / VOXEL_SIZE), Math.floor(p.z / VOXEL_SIZE)))) {
        if (p.kind === 'ender_pearl') {
          callbacks.onEnderPearlLand(p.x, p.y + 0.6, p.z);
        } else if (p.kind === 'fireball') {
          this.spawnParticles(p.x, p.y, p.z, 0xff7b24, 14, 4.5, 0.14);
        }
        remove = true;
      }

      // Player hit (enemy projectiles)
      if (!remove && !isCreative && (p.kind === 'skeleton_arrow' || p.kind === 'fireball')) {
        const d = Math.hypot(p.x - player.x, p.y - (player.y + 0.9), p.z - player.z);
        if (d < 0.72) {
          const spd = Math.hypot(p.vx, p.vz) || 1;
          callbacks.onPlayerDamaged(p.damage, p.kind === 'fireball' ? 'Fireball' : 'Skeleton Arrow', p.vx / spd, p.vz / spd);
          remove = true;
        }
      }

      // Mob hit (player arrow)
      if (!remove && p.kind === 'player_arrow') {
        for (const m of this.mobs) {
          if (m.koTimer > 0) continue;
          const d = Math.hypot(p.x - m.x, p.y - (m.y + m.height * 0.55), p.z - m.z);
          if (d < Math.max(m.halfWidth + 0.35, 0.7)) {
            const spd = Math.hypot(p.vx, p.vz) || 1;
            this.hitMob(m, p.damage, p.vx / spd, p.vz / spd, false, callbacks);
            remove = true;
            break;
          }
        }
      }

      if (remove) {
        this.scene.remove(p.mesh);
        (p.mesh.material as MeshBasicMaterial).dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  private stepParticles(dt: number): void {
    let anyActive = false;
    for (let i = 0; i < this.maxParticles; i++) {
      if (this.pActive[i] === 0) continue;
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) {
        this.pActive[i] = 0;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        anyActive = true;
        continue;
      }
      anyActive = true;
      const o = i * 3;
      this.pVel[o + 1] -= this.pGravity[i] * dt;
      this.pPos[o] += this.pVel[o] * dt;
      this.pPos[o + 1] += this.pVel[o + 1] * dt;
      this.pPos[o + 2] += this.pVel[o + 2] * dt;

      const t = this.pLife[i] / Math.max(0.01, this.pMaxLife[i]);
      const s = this.pSize[i] * Math.min(1, t * 1.4);
      _pos.set(this.pPos[o], this.pPos[o + 1], this.pPos[o + 2]);
      _scale.set(s, s, s);
      _mat4.compose(_pos, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
    }
    if (anyActive) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private maintainPopulation(
    player: PlayerState,
    isNight: boolean,
    findGroundY: (wx: number, wz: number) => number,
  ): void {
    if (player.dimension === DimensionId.End) {
      if (!this.getActiveBoss()) {
        this.spawnMob('ender_dragon', 0, 16, -10);
      }
      const endermen = this.mobs.filter((m) => m.kind === 'enderman').length;
      if (endermen < 3) {
        const ang = Math.random() * Math.PI * 2;
        const r = 8 + Math.random() * 10;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        this.spawnMob('enderman', x, findGroundY(x, z), z);
      }
      return;
    }

    if (player.dimension === DimensionId.Nether) {
      if (this.mobs.length < 7) {
        const ang = Math.random() * Math.PI * 2;
        const r = 10 + Math.random() * 10;
        const x = player.x + Math.cos(ang) * r;
        const z = player.z + Math.sin(ang) * r;
        const kind: MobKind = Math.random() < 0.65 ? 'blaze' : 'skeleton';
        this.spawnMob(kind, x, findGroundY(x, z) + (kind === 'blaze' ? 2 : 0), z);
      }
      return;
    }

    // Overworld population
    const passiveCount = this.mobs.filter((m) => !m.hostile).length;
    const hostileCount = this.mobs.filter((m) => m.hostile).length;

    if (passiveCount < 7) {
      const ang = Math.random() * Math.PI * 2;
      const r = 9 + Math.random() * 16;
      const x = player.x + Math.cos(ang) * r;
      const z = player.z + Math.sin(ang) * r;
      const gy = findGroundY(x, z);
      if (gy > 8.2) {
        const pool: MobKind[] = ['pig', 'cow', 'sheep', 'chicken'];
        this.spawnMob(pool[Math.floor(Math.random() * pool.length)], x, gy, z);
      }
    }

    if (isNight && hostileCount < 8) {
      const ang = Math.random() * Math.PI * 2;
      const r = 13 + Math.random() * 14;
      const x = player.x + Math.cos(ang) * r;
      const z = player.z + Math.sin(ang) * r;
      const gy = findGroundY(x, z);
      if (gy > 7.5) {
        const roll = Math.random();
        const kind: MobKind =
          roll < 0.34
            ? 'zombie'
            : roll < 0.6
              ? 'skeleton'
              : roll < 0.78
                ? 'creeper'
                : roll < 0.92
                  ? 'spider'
                  : 'enderman';
        this.spawnMob(kind, x, gy, z);
      }
    }
  }

  dispose(): void {
    this.clearAllEntities();
    this.scene.remove(this.particleMesh);
    this.particleMesh.dispose();
    this.unitBox.dispose();
    this.itemBox.dispose();
    this.arrowGeo.dispose();
    this.fireballGeo.dispose();
  }
}
