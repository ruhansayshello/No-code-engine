import {
  addItemToSlots,
  canCraftRecipe,
  craftRecipe,
  equipArmorFromSlot,
  removeItemFromSlots,
} from './inventory';
import {
  ADVANCEMENTS,
  CRAFTING_RECIPES,
  getEnchantmentOffersForItem,
  getItemDef,
  SMELTING_RECIPES,
} from './recipes';
import { xpRequiredForLevel } from './physics';
import type { HudSnapshot, VoxlSurvivalGame } from './gameEngine';
import { VOXEL_SIZE, type ItemStack } from './types';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Renders a crisp inline pixel-art SVG icon for any item stack matching its 1px voxel palette.
 */
function renderItemIconSvg(itemId: string): string {
  const def = getItemDef(itemId);
  if (!def) return '';
  const c = def.color;
  const a = def.accentColor ?? '#3b2e22';

  switch (def.iconShape) {
    case 'pickaxe':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="3" y="2" width="10" height="3" fill="${c}"/>
        <rect x="2" y="4" width="2" height="2" fill="${c}"/>
        <rect x="12" y="4" width="2" height="2" fill="${c}"/>
        <rect x="7" y="5" width="2" height="9" fill="#8b5d34"/>
      </svg>`;
    case 'axe':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="4" y="2" width="7" height="6" fill="${c}"/>
        <rect x="3" y="4" width="3" height="4" fill="${c}"/>
        <rect x="7" y="5" width="2" height="9" fill="#8b5d34"/>
      </svg>`;
    case 'shovel':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="5" y="2" width="6" height="5" fill="${c}"/>
        <rect x="7" y="7" width="2" height="7" fill="#8b5d34"/>
      </svg>`;
    case 'sword':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="7" y="1" width="2" height="9" fill="${c}"/>
        <rect x="4" y="9" width="8" height="2" fill="#6b4b2b"/>
        <rect x="7" y="11" width="2" height="4" fill="#8b5d34"/>
      </svg>`;
    case 'hoe':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="4" y="2" width="7" height="3" fill="${c}"/>
        <rect x="4" y="5" width="2" height="2" fill="${c}"/>
        <rect x="8" y="5" width="2" height="9" fill="#8b5d34"/>
      </svg>`;
    case 'armor':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="3" y="3" width="10" height="9" fill="${c}"/>
        <rect x="6" y="3" width="4" height="3" fill="#181c22"/>
        <rect x="4" y="12" width="3" height="2" fill="${c}"/>
        <rect x="9" y="12" width="3" height="2" fill="${c}"/>
      </svg>`;
    case 'shield':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="3" y="2" width="10" height="12" fill="${a}"/>
        <rect x="5" y="4" width="6" height="8" fill="${c}"/>
      </svg>`;
    case 'bow':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="4" y="2" width="2" height="12" fill="${a}"/>
        <rect x="6" y="2" width="3" height="2" fill="${c}"/>
        <rect x="9" y="4" width="2" height="8" fill="${c}"/>
        <rect x="6" y="12" width="3" height="2" fill="${c}"/>
      </svg>`;
    case 'arrow':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="10" y="2" width="4" height="4" fill="${a}"/>
        <rect x="5" y="6" width="6" height="2" fill="${c}"/>
        <rect x="2" y="9" width="4" height="4" fill="#eef2f6"/>
      </svg>`;
    case 'torch':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="6" y="2" width="4" height="4" fill="${c}"/>
        <rect x="7" y="1" width="2" height="2" fill="#fff5b8"/>
        <rect x="7" y="6" width="2" height="8" fill="${a}"/>
      </svg>`;
    case 'food':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="4" y="4" width="8" height="8" fill="${c}"/>
        <rect x="6" y="2" width="2" height="2" fill="#5aa83c"/>
        <rect x="6" y="6" width="2" height="2" fill="#ffffff" opacity="0.45"/>
      </svg>`;
    case 'ingot':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="2" y="6" width="12" height="5" fill="${c}"/>
        <rect x="4" y="4" width="8" height="2" fill="${c}"/>
        <rect x="4" y="6" width="8" height="1" fill="#ffffff" opacity="0.45"/>
      </svg>`;
    case 'gem':
    case 'orb':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="4" y="3" width="8" height="10" fill="${c}"/>
        <rect x="3" y="5" width="10" height="6" fill="${c}"/>
        <rect x="6" y="5" width="3" height="3" fill="${def.accentColor ?? '#ffffff'}" opacity="0.75"/>
      </svg>`;
    case 'stick':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="7" y="2" width="2" height="12" fill="${c}"/>
      </svg>`;
    case 'bucket':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="3" y="4" width="10" height="9" fill="#b8c1cc"/>
        <rect x="5" y="4" width="6" height="4" fill="${c}"/>
      </svg>`;
    case 'bed':
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="2" y="7" width="12" height="5" fill="${c}"/>
        <rect x="2" y="6" width="4" height="3" fill="${a}"/>
        <rect x="2" y="12" width="2" height="2" fill="#8b5d34"/>
        <rect x="12" y="12" width="2" height="2" fill="#8b5d34"/>
      </svg>`;
    default:
      // Crisp 1px isometric voxel block icon
      return `<svg viewBox="0 0 16 16" class="mc-icon-svg" aria-hidden="true">
        <rect x="2" y="2" width="12" height="12" fill="${c}"/>
        <rect x="2" y="2" width="12" height="3" fill="${def.accentColor ?? '#ffffff'}" opacity="${def.accentColor ? '0.9' : '0.22'}"/>
        <rect x="2" y="11" width="12" height="3" fill="#000000" opacity="0.24"/>
      </svg>`;
  }
}

function renderSlotContent(stack: ItemStack | null): string {
  if (!stack) return '';
  const def = getItemDef(stack.itemId);
  const enchanted = Boolean(stack.enchantments && stack.enchantments.length > 0);
  let durBar = '';
  if (stack.durability !== undefined && stack.maxDurability && stack.durability < stack.maxDurability) {
    const pct = Math.max(0, Math.min(100, Math.round((stack.durability / stack.maxDurability) * 100)));
    const barColor = pct > 50 ? '#5ad454' : pct > 22 ? '#f0c43e' : '#e04242';
    durBar = `<div class="mc-dur-track"><div class="mc-dur-fill" style="width:${pct}%;background:${barColor}"></div></div>`;
  }
  const countBadge = stack.count > 1 ? `<span class="mc-slot-count">${stack.count}</span>` : '';
  return `<div class="mc-slot-inner ${enchanted ? 'mc-enchanted' : ''}" title="${escapeHtml(def?.name ?? stack.itemId)}">
    ${renderItemIconSvg(stack.itemId)}
    ${countBadge}
    ${durBar}
  </div>`;
}

function renderHearts(hp: number, maxHp: number): string {
  const count = Math.ceil(maxHp / 2);
  let html = '';
  for (let i = 0; i < count; i++) {
    const val = hp - i * 2;
    const fill = val >= 2 ? '#e23636' : val >= 1 ? '#e23636' : 'none';
    const halfClip = val >= 1 && val < 2;
    html += `<svg viewBox="0 0 11 10" class="mc-pip-svg" aria-hidden="true">
      <path d="M2 1h2v1h1v1h1V2h1V1h2v1h1v3H9v1H8v1H7v1H6v1H5V8H4V7H3V6H2V5H1V2h1V1z" fill="#1b1214" stroke="#0d0a0c" stroke-width="0.6"/>
      ${
        halfClip
          ? `<path d="M2 2h2v1h1v5H4V7H3V6H2V5H2V2z" fill="${fill}"/>`
          : fill !== 'none'
            ? `<path d="M2 2h2v1h1v1h1V3h1V2h2v3H8v1H7v1H6v1H5V7H4V6H3V5H2V2z" fill="${fill}"/><rect x="2" y="2" width="1" height="1" fill="#ff9e9e"/>`
            : ''
      }
    </svg>`;
  }
  return html;
}

function renderArmor(armor: number): string {
  if (armor <= 0) return '';
  let html = '';
  for (let i = 0; i < 10; i++) {
    const val = armor - i * 2;
    const fill = val >= 2 ? '#c9d4e0' : val >= 1 ? '#8fa0b3' : '#262b33';
    html += `<svg viewBox="0 0 10 10" class="mc-pip-svg" aria-hidden="true">
      <path d="M2 1h6v4L5 9 2 5V1z" fill="${fill}" stroke="#101318" stroke-width="0.9"/>
    </svg>`;
  }
  return html;
}

function renderHunger(hunger: number): string {
  let html = '';
  for (let i = 0; i < 10; i++) {
    const val = hunger - i * 2;
    const fill = val >= 2 ? '#c97a38' : val >= 1 ? '#995c2b' : '#261e18';
    html += `<svg viewBox="0 0 10 10" class="mc-pip-svg" aria-hidden="true">
      <rect x="2" y="2" width="5" height="5" fill="${fill}" stroke="#120c08" stroke-width="0.9"/>
      <rect x="6" y="6" width="3" height="2" fill="${val >= 1 ? '#e8dfd0' : '#3a332e'}"/>
    </svg>`;
  }
  return html;
}

function renderOxygen(oxygen: number, maxOxygen: number): string {
  if (oxygen >= maxOxygen) return '';
  let html = '';
  for (let i = 0; i < 10; i++) {
    const filled = oxygen > i;
    html += `<svg viewBox="0 0 10 10" class="mc-pip-svg" aria-hidden="true">
      <rect x="2" y="2" width="6" height="6" fill="${filled ? '#54b7f5' : '#182b3b'}" stroke="#0b1824" stroke-width="0.9"/>
      ${filled ? '<rect x="3" y="3" width="2" height="2" fill="#d4f0ff"/>' : ''}
    </svg>`;
  }
  return html;
}

/**
 * Custom inline <svg> VOXL CRAFT 1px-voxel crest title lockup.
 */
function renderTitleEmblemSvg(): string {
  return `<svg viewBox="0 0 420 96" class="mc-title-svg" role="img" aria-label="VOXL CRAFT 10cm Voxel Survival">
    <defs>
      <filter id="mc-pixel-shadow" x="-5%" y="-5%" width="115%" height="125%">
        <feDropShadow dx="0" dy="5" stdDeviation="0" flood-color="#14110f" flood-opacity="0.9"/>
      </filter>
    </defs>
    <!-- 10cm Voxel Grass Block Crest -->
    <g transform="translate(18, 16)" filter="url(#mc-pixel-shadow)">
      <rect x="0" y="0" width="56" height="56" fill="#7d5636" stroke="#18120e" stroke-width="3"/>
      <rect x="3" y="3" width="50" height="17" fill="#59a841"/>
      <rect x="3" y="20" width="12" height="6" fill="#59a841"/>
      <rect x="24" y="20" width="14" height="8" fill="#59a841"/>
      <rect x="44" y="20" width="9" height="5" fill="#59a841"/>
      <rect x="9" y="34" width="8" height="8" fill="#634227"/>
      <rect x="34" y="38" width="10" height="8" fill="#634227"/>
      <rect x="19" y="45" width="8" height="6" fill="#946842"/>
      <rect x="3" y="3" width="50" height="4" fill="#7cd45d"/>
    </g>
    <!-- Chiseled Voxel Title Typography -->
    <text x="92" y="54" font-family="'Plus Jakarta Sans', sans-serif" font-weight="800" font-size="44" letter-spacing="2" fill="#f7f4eb" stroke="#1b1714" stroke-width="6" paint-order="stroke fill" filter="url(#mc-pixel-shadow)">VOXL CRAFT</text>
    <text x="94" y="78" font-family="'JetBrains Mono', monospace" font-weight="600" font-size="13" letter-spacing="3.5" fill="#e8d39b" stroke="#1b1714" stroke-width="3" paint-order="stroke fill">10CM VOXEL SURVIVAL</text>
  </svg>`;
}

export class SurvivalHudUI {
  private readonly root: HTMLElement;
  private readonly game: VoxlSurvivalGame;
  private lastSnap: HudSnapshot | null = null;
  private selectedInvSlot: number | null = null;
  private craftCategory = 'all';
  private titleSeedInput = 48271;
  private titleMode: 'survival' | 'creative' = 'survival';

  // Separate persistent sub-layers so high-frequency HUD updates never destroy open modals or Title inputs!
  private readonly titleLayer: HTMLDivElement;
  private readonly playingHudLayer: HTMLDivElement;
  private readonly modalLayer: HTMLDivElement;
  private readonly overlayTintLayer: HTMLDivElement;

  private lastScreen = '';
  private lastModal = '';
  private lastModalSignature = '';

  constructor(container: HTMLElement, game: VoxlSurvivalGame) {
    this.root = container;
    this.game = game;

    this.overlayTintLayer = document.createElement('div');
    this.overlayTintLayer.className = 'mc-screen-tint';
    this.root.appendChild(this.overlayTintLayer);

    this.playingHudLayer = document.createElement('div');
    this.playingHudLayer.className = 'mc-hud-layer';
    this.root.appendChild(this.playingHudLayer);

    this.modalLayer = document.createElement('div');
    this.modalLayer.className = 'mc-modal-layer';
    this.root.appendChild(this.modalLayer);

    this.titleLayer = document.createElement('div');
    this.titleLayer.className = 'mc-title-layer';
    this.root.appendChild(this.titleLayer);

    this.root.addEventListener('click', this.handleClick);
    this.root.addEventListener('change', this.handleChange);
  }

  update(snap: HudSnapshot): void {
    this.lastSnap = snap;

    // Damage vignette & underwater tint
    let bg = 'transparent';
    if (snap.hurtFlashAlpha > 0.02) {
      bg = `rgba(210, 32, 32, ${(snap.hurtFlashAlpha * 0.55).toFixed(2)})`;
    } else if (snap.underwaterTint && snap.screen === 'playing') {
      bg = 'rgba(26, 92, 178, 0.34)';
    } else if (snap.screen === 'playing' && snap.player.health <= 4 && snap.gameMode === 'survival') {
      bg = 'radial-gradient(circle, transparent 58%, rgba(190, 20, 20, 0.38) 100%)';
    }
    this.overlayTintLayer.style.background = bg;

    // Title screen (only re-render on screen transition or save summary change)
    if (snap.screen === 'title') {
      this.titleLayer.style.display = 'flex';
      this.playingHudLayer.style.display = 'none';
      this.modalLayer.style.display = 'none';
      if (this.lastScreen !== 'title') {
        this.titleSeedInput = snap.seed;
        this.titleMode = snap.gameMode;
        this.renderTitleScreen(snap);
      }
      this.lastScreen = snap.screen;
      this.lastModal = 'none';
      return;
    }

    this.titleLayer.style.display = 'none';
    this.playingHudLayer.style.display = 'block';
    this.renderPlayingHud(snap);

    // Status / Interactive Modals
    if (snap.screen === 'paused') {
      this.modalLayer.style.display = 'flex';
      if (this.lastScreen !== 'paused') {
        this.renderPauseModal(snap);
      }
    } else if (snap.screen === 'gameover') {
      this.modalLayer.style.display = 'flex';
      if (this.lastScreen !== 'gameover') {
        this.renderGameOverModal(snap);
      }
    } else if (snap.modal !== 'none') {
      this.modalLayer.style.display = 'flex';
      const sig = this.computeModalSignature(snap);
      if (this.lastModal !== snap.modal || this.lastModalSignature !== sig || this.lastScreen !== snap.screen) {
        this.lastModalSignature = sig;
        this.renderGameplayModal(snap);
      }
    } else {
      this.modalLayer.style.display = 'none';
      this.selectedInvSlot = null;
    }

    this.lastScreen = snap.screen;
    this.lastModal = snap.modal;
  }

  private computeModalSignature(snap: HudSnapshot): string {
    const invKey = snap.inventory.slots
      .map((s) => (s ? `${s.itemId}:${s.count}:${s.enchantments?.length ?? 0}` : '_'))
      .join(',');
    const armorKey = [
      snap.inventory.armor.helmet?.itemId ?? '_',
      snap.inventory.armor.chestplate?.itemId ?? '_',
      snap.inventory.armor.leggings?.itemId ?? '_',
      snap.inventory.armor.boots?.itemId ?? '_',
      snap.inventory.offhand?.itemId ?? '_',
    ].join('|');
    const f = snap.activeFurnace;
    const fKey = f
      ? `${f.input?.itemId ?? '_'}:${f.input?.count ?? 0}:${f.fuel?.itemId ?? '_'}:${f.fuel?.count ?? 0}:${f.output?.itemId ?? '_'}:${f.output?.count ?? 0}:${Math.round(f.cookProgress * 10)}:${Math.round(f.burnTime)}`
      : '';
    const c = snap.activeChest;
    const cKey = c ? c.slots.map((s) => (s ? `${s.itemId}:${s.count}` : '_')).join(',') : '';
    return `${snap.modal}|${this.craftCategory}|${this.selectedInvSlot}|${snap.player.xpLevel}|${invKey}|${armorKey}|${fKey}|${cKey}|${snap.advancements.length}`;
  }

  private renderTitleScreen(snap: HudSnapshot): void {
    const saved = snap.savedSummary;
    const continueBtn = saved
      ? `<button type="button" class="mc-btn mc-btn-secondary" data-action="continue-world">
          Continue World (Day ${saved.dayCount})
        </button>`
      : '';

    this.titleLayer.innerHTML = `
      <div class="mc-title-stage">
        <div class="mc-title-top">
          ${renderTitleEmblemSvg()}
        </div>

        <div class="mc-title-panel">
          <div class="mc-title-actions">
            <button type="button" class="mc-btn mc-btn-primary" data-start="true" data-action="start-new">
              Start Survival
            </button>
            ${continueBtn}
          </div>

          <div class="mc-title-options">
            <label class="mc-field">
              <span>World Seed</span>
              <input type="number" class="mc-input" data-field="seed" value="${this.titleSeedInput}" aria-label="World Seed" />
            </label>
            <div class="mc-mode-group" role="group" aria-label="Game Mode">
              <button type="button" class="mc-seg-btn ${this.titleMode === 'survival' ? 'active' : ''}" data-action="set-mode" data-mode="survival">Survival</button>
              <button type="button" class="mc-seg-btn ${this.titleMode === 'creative' ? 'active' : ''}" data-action="set-mode" data-mode="creative">Creative</button>
            </div>
          </div>
        </div>

        <div class="mc-title-hints">
          WASD Move · Space Jump · Left-Click Mine / Attack · Right-Click Place / Use · E Inventory · B 10cm/30cm/50cm Brush · P Pause
        </div>
      </div>
    `;
  }

  private renderPlayingHud(snap: HudSnapshot): void {
    const p = snap.player;
    const held = snap.inventory.slots[snap.selectedHotbar];
    const heldDef = held ? getItemDef(held.itemId) : undefined;
    const xpReq = xpRequiredForLevel(p.xpLevel);
    const xpPct = Math.min(100, Math.round((p.xp / Math.max(1, xpReq)) * 100));

    const vx = Math.floor(p.x / VOXEL_SIZE);
    const vy = Math.floor(p.y / VOXEL_SIZE);
    const vz = Math.floor(p.z / VOXEL_SIZE);
    const brushCm = snap.brushSize * 10;

    const bossHtml = snap.boss
      ? `<div class="mc-boss-bar" aria-label="Boss Health">
          <div class="mc-boss-label">${escapeHtml(snap.boss.name)} · ${snap.boss.hp} / ${snap.boss.maxHp}</div>
          <div class="mc-boss-track"><div class="mc-boss-fill" style="width:${Math.round((snap.boss.hp / snap.boss.maxHp) * 100)}%"></div></div>
        </div>`
      : '';

    const toastHtml = snap.recentToast
      ? `<div class="mc-toast" role="status">
          <div class="mc-toast-title">${escapeHtml(snap.recentToast.title)}</div>
          <div class="mc-toast-sub">${escapeHtml(snap.recentToast.subtitle)}</div>
        </div>`
      : '';

    const miningBar =
      snap.miningProgress > 0.01
        ? `<div class="mc-mine-progress"><div class="mc-mine-fill" style="width:${Math.round(snap.miningProgress * 100)}%"></div></div>`
        : '';

    const vitalsHtml =
      snap.gameMode === 'survival'
        ? `<div class="mc-vitals-row">
            <div class="mc-vitals-left">
              ${snap.armorPoints > 0 ? `<div class="mc-pip-row" aria-label="Armor ${snap.armorPoints}">${renderArmor(snap.armorPoints)}</div>` : ''}
              <div class="mc-pip-row" aria-label="Health ${Math.ceil(p.health)} of ${p.maxHealth}">${renderHearts(p.health, p.maxHealth)}</div>
            </div>
            <div class="mc-vitals-right">
              ${p.oxygen < p.maxOxygen ? `<div class="mc-pip-row" aria-label="Oxygen ${Math.ceil(p.oxygen)}">${renderOxygen(p.oxygen, p.maxOxygen)}</div>` : ''}
              <div class="mc-pip-row" aria-label="Hunger ${Math.ceil(p.hunger)} of ${p.maxHunger}">${renderHunger(p.hunger)}</div>
            </div>
          </div>`
        : '';

    let hotbarSlots = '';
    for (let i = 0; i < 9; i++) {
      const s = snap.inventory.slots[i];
      const active = i === snap.selectedHotbar ? 'active' : '';
      hotbarSlots += `<button type="button" class="mc-hotbar-slot ${active}" data-action="select-hotbar" data-slot="${i}" aria-label="Hotbar slot ${i + 1}${s ? ' ' + escapeHtml(getItemDef(s.itemId)?.name ?? s.itemId) : ''}">
        <span class="mc-slot-key">${i + 1}</span>
        ${renderSlotContent(s)}
      </button>`;
    }

    const dimLabel =
      snap.dimension === 'overworld' ? snap.biomeName : snap.dimension === 'nether' ? 'The Nether' : 'The End';

    this.playingHudLayer.innerHTML = `
      <!-- Top-Left Compact World Strip -->
      <div class="mc-top-left">
        <span class="mc-meta-strong">Day ${snap.dayCount}</span>
        <span class="mc-meta-sep">·</span>
        <span>${escapeHtml(snap.timeLabel)}</span>
        <span class="mc-meta-sep">·</span>
        <span>${escapeHtml(dimLabel)}</span>
        <span class="mc-meta-sep">·</span>
        <span class="mc-mono">${vx}, ${vy}, ${vz}</span>
        ${snap.weather !== 'clear' ? `<span class="mc-meta-sep">·</span><span>${snap.weather === 'thunder' ? 'Storm' : 'Rain'}</span>` : ''}
      </div>

      <!-- Top-Right Compact Utility Actions -->
      <div class="mc-top-right">
        <button type="button" class="mc-util-btn" data-action="toggle-brush" tabindex="-1" title="Cycle 10cm / 30cm / 50cm Voxel Brush [B]" aria-label="Brush size ${brushCm}cm">${brushCm}cm</button>
        <button type="button" class="mc-util-btn" data-action="open-inventory" tabindex="-1" title="Inventory & Crafting [E]" aria-label="Inventory">Inv [E]</button>
        <button type="button" class="mc-util-btn" data-action="open-guide" tabindex="-1" title="Advancements & Guide [G]" aria-label="Guide">Goals (${snap.advancements.length}/${ADVANCEMENTS.length})</button>
        <button type="button" class="mc-util-btn" data-action="save-world" tabindex="-1" title="Save World" aria-label="Save World">Save</button>
        <button type="button" class="mc-util-btn" data-action="toggle-mute" tabindex="-1" title="Mute Audio [M]" aria-label="Toggle Mute">${snap.muted ? 'Muted' : 'Sound'}</button>
        <button type="button" class="mc-util-btn" data-action="pause-game" tabindex="-1" title="Pause [P]" aria-label="Pause">Pause</button>
      </div>

      ${bossHtml}
      ${toastHtml}

      <!-- Exact Center Crosshair & Mining Gauge -->
      ${
        snap.modal === 'none'
          ? `<div class="mc-crosshair" aria-hidden="true">
              <div class="mc-ch-h"></div>
              <div class="mc-ch-v"></div>
              ${miningBar}
              ${snap.targetBlockName ? `<div class="mc-target-label">${escapeHtml(snap.targetBlockName)}</div>` : ''}
            </div>`
          : ''
      }

      <!-- Bottom Survival Dock (Hearts, Armor, Hunger, XP, 9-Slot Hotbar) -->
      <div class="mc-bottom-dock">
        <div class="mc-held-caption">${heldDef ? escapeHtml(heldDef.name) : snap.gameMode === 'creative' ? 'Creative Hand' : 'Empty Hand'}${snap.player.isBlocking ? ' · Blocking' : ''}</div>
        ${vitalsHtml}
        <div class="mc-xp-row" aria-label="Experience Level ${p.xpLevel}">
          <div class="mc-xp-track"><div class="mc-xp-fill" style="width:${xpPct}%"></div></div>
          <span class="mc-xp-level">${p.xpLevel}</span>
        </div>
        <div class="mc-hotbar" role="toolbar" aria-label="Hotbar">
          ${hotbarSlots}
        </div>
      </div>
    `;
  }

  private renderGameplayModal(snap: HudSnapshot): void {
    if (snap.modal === 'inventory' || snap.modal === 'crafting_table') {
      this.renderInventoryAndCraftingModal(snap, snap.modal === 'crafting_table');
    } else if (snap.modal === 'furnace') {
      this.renderFurnaceModal(snap);
    } else if (snap.modal === 'chest') {
      this.renderChestModal(snap);
    } else if (snap.modal === 'enchanting') {
      this.renderEnchantingModal(snap);
    } else if (snap.modal === 'guide') {
      this.renderGuideModal(snap);
    }
  }

  private renderInventoryAndCraftingModal(snap: HudSnapshot, isTable: boolean): void {
    const categories = ['all', 'essentials', 'tools', 'armor', 'building', 'food', 'redstone', 'endgame'];
    const filteredRecipes = CRAFTING_RECIPES.filter((r) => {
      if (!isTable && r.requiresTable) return false;
      if (this.craftCategory !== 'all' && r.category !== this.craftCategory) return false;
      return true;
    }).sort((a, b) => {
      const ca = canCraftRecipe(snap.inventory.slots, a, isTable) ? 0 : 1;
      const cb = canCraftRecipe(snap.inventory.slots, b, isTable) ? 0 : 1;
      return ca - cb;
    });

    const catButtons = categories
      .map(
        (cat) =>
          `<button type="button" class="mc-cat-btn ${this.craftCategory === cat ? 'active' : ''}" data-action="set-craft-cat" data-cat="${cat}">${cat[0].toUpperCase() + cat.slice(1)}</button>`,
      )
      .join('');

    const recipeListHtml = filteredRecipes
      .map((r) => {
        const craftable = canCraftRecipe(snap.inventory.slots, r, isTable);
        const resDef = getItemDef(r.resultItemId);
        const ingText = r.ingredients
          .map((ing) => `${ing.count} ${getItemDef(ing.itemId)?.name ?? ing.itemId}`)
          .join(' + ');
        return `<button type="button" class="mc-recipe-row ${craftable ? 'craftable' : 'locked'}" data-action="craft-recipe" data-recipe="${r.id}" ${craftable ? '' : 'disabled'}>
          <span class="mc-recipe-icon">${renderItemIconSvg(r.resultItemId)}</span>
          <span class="mc-recipe-info">
            <span class="mc-recipe-name">${escapeHtml(resDef?.name ?? r.resultItemId)}${r.resultCount > 1 ? ` ×${r.resultCount}` : ''}</span>
            <span class="mc-recipe-ing">${escapeHtml(ingText)}</span>
          </span>
          <span class="mc-recipe-cta">${craftable ? 'Craft' : 'Need'}</span>
        </button>`;
      })
      .join('');

    const armorSlots = [
      { key: 'helmet', label: 'Head', item: snap.inventory.armor.helmet },
      { key: 'chestplate', label: 'Chest', item: snap.inventory.armor.chestplate },
      { key: 'leggings', label: 'Legs', item: snap.inventory.armor.leggings },
      { key: 'boots', label: 'Feet', item: snap.inventory.armor.boots },
      { key: 'offhand', label: 'Shield', item: snap.inventory.offhand },
    ]
      .map(
        (a) => `<button type="button" class="mc-inv-slot mc-armor-slot" data-action="unequip-armor" data-armor="${a.key}" aria-label="${a.label} armor slot">
          ${a.item ? renderSlotContent(a.item) : `<span class="mc-armor-placeholder">${a.label}</span>`}
        </button>`,
      )
      .join('');

    let invGrid = '';
    for (let i = 9; i < 36; i++) {
      const sel = this.selectedInvSlot === i ? 'selected' : '';
      invGrid += `<button type="button" class="mc-inv-slot ${sel}" data-action="click-inv-slot" data-slot="${i}" aria-label="Backpack slot ${i - 8}">${renderSlotContent(snap.inventory.slots[i])}</button>`;
    }
    let hotbarGrid = '';
    for (let i = 0; i < 9; i++) {
      const sel = this.selectedInvSlot === i ? 'selected' : '';
      hotbarGrid += `<button type="button" class="mc-inv-slot ${sel}" data-action="click-inv-slot" data-slot="${i}" aria-label="Hotbar slot ${i + 1}">${renderSlotContent(snap.inventory.slots[i])}</button>`;
    }

    this.modalLayer.innerHTML = `
      <div class="mc-modal-card mc-modal-wide" role="dialog" aria-label="${isTable ? 'Crafting Table' : 'Inventory and Crafting'}">
        <div class="mc-modal-header">
          <h2>${isTable ? 'Crafting Table (3×3)' : 'Survival Inventory & Pocket Crafting (2×2)'}</h2>
          <button type="button" class="mc-close-btn" data-action="close-modal" aria-label="Close">Close [E]</button>
        </div>

        <div class="mc-inv-layout">
          <div class="mc-inv-left">
            <div class="mc-section-label">Equipment & Armor (${snap.armorPoints}/20 Armor) · Click armor item to equip</div>
            <div class="mc-armor-row">${armorSlots}</div>

            <div class="mc-section-label">Backpack (Click two slots to swap · Click armor/shield to equip)</div>
            <div class="mc-inv-grid">${invGrid}</div>

            <div class="mc-section-label">Hotbar (1–9)</div>
            <div class="mc-inv-grid">${hotbarGrid}</div>
          </div>

          <div class="mc-inv-right">
            <div class="mc-section-label">${isTable ? 'All Crafting Recipes' : 'Pocket Recipes (Place a Crafting Table for Tools & Armor)'}</div>
            <div class="mc-cat-bar">${catButtons}</div>
            <div class="mc-recipe-list">${recipeListHtml}</div>
          </div>
        </div>
      </div>
    `;
  }

  private renderFurnaceModal(snap: HudSnapshot): void {
    const f = snap.activeFurnace;
    if (!f) return;
    const burnPct = f.maxBurnTime > 0 ? Math.min(100, Math.round((f.burnTime / f.maxBurnTime) * 100)) : 0;
    const cookPct = f.cookTotal > 0 ? Math.min(100, Math.round((f.cookProgress / f.cookTotal) * 100)) : 0;

    let invHtml = '';
    for (let i = 0; i < 36; i++) {
      const s = snap.inventory.slots[i];
      invHtml += `<button type="button" class="mc-inv-slot" data-action="furnace-load-from-inv" data-slot="${i}" aria-label="Load inventory slot ${i + 1}">${renderSlotContent(s)}</button>`;
    }

    const recipeHint = SMELTING_RECIPES.map(
      (r) => `${getItemDef(r.inputItemId)?.name} -> ${getItemDef(r.outputItemId)?.name}`,
    ).join(' · ');

    this.modalLayer.innerHTML = `
      <div class="mc-modal-card mc-modal-wide" role="dialog" aria-label="Furnace">
        <div class="mc-modal-header">
          <h2>Stone Furnace</h2>
          <button type="button" class="mc-close-btn" data-action="close-modal">Close [Esc]</button>
        </div>

        <div class="mc-furnace-stage">
          <div class="mc-furnace-col">
            <span class="mc-section-label">Input (Ore / Raw Meat / Sand)</span>
            <button type="button" class="mc-inv-slot mc-slot-lg" data-action="furnace-take" data-part="input" aria-label="Furnace input">${renderSlotContent(f.input)}</button>
            <div class="mc-furnace-meter">
              <span>Fuel Burn</span>
              <div class="mc-meter-bar"><div class="mc-meter-fill mc-fire" style="width:${burnPct}%"></div></div>
            </div>
            <span class="mc-section-label">Fuel (Coal / Wood / Lava)</span>
            <button type="button" class="mc-inv-slot mc-slot-lg" data-action="furnace-take" data-part="fuel" aria-label="Furnace fuel">${renderSlotContent(f.fuel)}</button>
          </div>

          <div class="mc-furnace-arrow">
            <div class="mc-meter-bar"><div class="mc-meter-fill mc-cook" style="width:${cookPct}%"></div></div>
            <span>${cookPct}% Smelting</span>
          </div>

          <div class="mc-furnace-col">
            <span class="mc-section-label">Output (Click to collect)</span>
            <button type="button" class="mc-inv-slot mc-slot-lg" data-action="furnace-take" data-part="output" aria-label="Furnace output">${renderSlotContent(f.output)}</button>
          </div>
        </div>

        <div class="mc-furnace-hint">Click any ore, raw meat, sand, or coal below to load into Furnace · ${escapeHtml(recipeHint)}</div>
        <div class="mc-inv-grid mc-inv-grid-9">${invHtml}</div>
      </div>
    `;
  }

  private renderChestModal(snap: HudSnapshot): void {
    const c = snap.activeChest;
    if (!c) return;
    let chestHtml = '';
    for (let i = 0; i < 27; i++) {
      chestHtml += `<button type="button" class="mc-inv-slot" data-action="chest-take" data-slot="${i}" aria-label="Chest slot ${i + 1}">${renderSlotContent(c.slots[i])}</button>`;
    }
    let invHtml = '';
    for (let i = 0; i < 36; i++) {
      invHtml += `<button type="button" class="mc-inv-slot" data-action="chest-store" data-slot="${i}" aria-label="Store inventory slot ${i + 1}">${renderSlotContent(snap.inventory.slots[i])}</button>`;
    }

    this.modalLayer.innerHTML = `
      <div class="mc-modal-card mc-modal-wide" role="dialog" aria-label="Storage Chest">
        <div class="mc-modal-header">
          <h2>Storage Chest</h2>
          <button type="button" class="mc-close-btn" data-action="close-modal">Close [Esc]</button>
        </div>
        <div class="mc-section-label">Chest Contents (Click item to take into your inventory)</div>
        <div class="mc-inv-grid mc-inv-grid-9">${chestHtml}</div>
        <div class="mc-section-label">Your Inventory (Click item to store in chest)</div>
        <div class="mc-inv-grid mc-inv-grid-9">${invHtml}</div>
      </div>
    `;
  }

  private renderEnchantingModal(snap: HudSnapshot): void {
    const held = snap.inventory.slots[snap.selectedHotbar];
    const offers = getEnchantmentOffersForItem(held);
    const lapisCount = snap.inventory.slots.reduce((acc, s) => acc + (s?.itemId === 'lapis' ? s.count : 0), 0);

    const offersHtml =
      offers.length === 0
        ? `<div class="mc-empty-note">Hold a Tool, Weapon, or Armor piece in your active hotbar slot to see enchantments.</div>`
        : offers
            .map((o) => {
              const canAfford =
                snap.gameMode === 'creative' ||
                (snap.player.xpLevel >= o.levelCost && lapisCount >= o.lapisCost);
              return `<button type="button" class="mc-recipe-row ${canAfford ? 'craftable' : 'locked'}" data-action="apply-enchant" data-enchant="${o.id}" ${canAfford ? '' : 'disabled'}>
                <span class="mc-recipe-info">
                  <span class="mc-recipe-name">${escapeHtml(o.label)}</span>
                  <span class="mc-recipe-ing">Cost: ${o.levelCost} XP Levels + ${o.lapisCost} Lapis Lazuli</span>
                </span>
                <span class="mc-recipe-cta">${canAfford ? 'Enchant' : 'Locked'}</span>
              </button>`;
            })
            .join('');

    this.modalLayer.innerHTML = `
      <div class="mc-modal-card" role="dialog" aria-label="Enchanting Table">
        <div class="mc-modal-header">
          <h2>Enchanting Table</h2>
          <button type="button" class="mc-close-btn" data-action="close-modal">Close [Esc]</button>
        </div>
        <div class="mc-section-label">Active Item: ${escapeHtml(held ? getItemDef(held.itemId)?.name ?? held.itemId : 'None')} · Your XP Level: ${snap.player.xpLevel} · Lapis: ${lapisCount}</div>
        <div class="mc-recipe-list">${offersHtml}</div>
      </div>
    `;
  }

  private renderGuideModal(snap: HudSnapshot): void {
    const unlocked = new Set(snap.advancements);
    const rows = ADVANCEMENTS.map((a) => {
      const done = unlocked.has(a.id);
      return `<div class="mc-adv-row ${done ? 'done' : ''}">
        <span class="mc-adv-check">${done ? '✓' : '○'}</span>
        <div>
          <div class="mc-adv-title">${escapeHtml(a.title)}</div>
          <div class="mc-adv-desc">${escapeHtml(a.description)}</div>
        </div>
      </div>`;
    }).join('');

    this.modalLayer.innerHTML = `
      <div class="mc-modal-card mc-modal-wide" role="dialog" aria-label="Survival Progression and Advancements">
        <div class="mc-modal-header">
          <h2>Survival Advancements (${snap.advancements.length} / ${ADVANCEMENTS.length})</h2>
          <button type="button" class="mc-close-btn" data-action="close-modal">Close [G]</button>
        </div>
        <div class="mc-guide-tip">
          Tip: Explore the Ruined Obsidian Portal ahead of spawn and the Timber Outpost nearby for starter supplies! Light the Obsidian Arch with Flint &amp; Steel to enter The Nether, hunt Blazes &amp; Endermen to craft an Eye of Ender, and right-click it to battle the Ender Dragon!
        </div>
        <div class="mc-adv-grid">${rows}</div>
      </div>
    `;
  }

  private renderPauseModal(snap: HudSnapshot): void {
    const mins = Math.floor(snap.stats.playTimeSeconds / 60);
    this.modalLayer.innerHTML = `
      <div class="mc-modal-card" role="dialog" aria-label="Game Paused">
        <div class="mc-modal-header">
          <h2>Game Paused</h2>
        </div>
        <div class="mc-stat-strip">
          <div class="mc-stat-box"><span>Day</span><strong>${snap.dayCount}</strong></div>
          <div class="mc-stat-box"><span>Mined</span><strong>${snap.stats.blocksMined}</strong></div>
          <div class="mc-stat-box"><span>Playtime</span><strong>${mins}m</strong></div>
        </div>
        <div class="mc-modal-stack">
          <button type="button" class="mc-btn mc-btn-primary" data-action="resume-game">Resume Survival</button>
          <button type="button" class="mc-btn mc-btn-secondary" data-action="save-world">Save World</button>
          <button type="button" class="mc-btn mc-btn-secondary" data-action="toggle-gamemode">Switch to ${snap.gameMode === 'survival' ? 'Creative' : 'Survival'} Mode</button>
          <button type="button" class="mc-btn mc-btn-secondary" data-action="return-title">Save &amp; Title Screen</button>
        </div>
      </div>
    `;
  }

  private renderGameOverModal(snap: HudSnapshot): void {
    this.modalLayer.innerHTML = `
      <div class="mc-modal-card mc-gameover-card" role="dialog" aria-label="You Died">
        <h2 class="mc-death-title">You Died</h2>
        <p class="mc-death-cause">${escapeHtml(snap.deathCause)}</p>
        <div class="mc-stat-strip">
          <div class="mc-stat-box"><span>Days</span><strong>${snap.stats.daysSurvived}</strong></div>
          <div class="mc-stat-box"><span>Mobs Slain</span><strong>${snap.stats.mobsSlain}</strong></div>
          <div class="mc-stat-box"><span>XP Level</span><strong>${snap.player.xpLevel}</strong></div>
        </div>
        <div class="mc-modal-stack">
          <button type="button" class="mc-btn mc-btn-primary" data-start="true" data-action="respawn">Respawn at Spawn / Bed</button>
          <button type="button" class="mc-btn mc-btn-secondary" data-action="return-title">Title Screen</button>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // EVENT DELEGATION
  // =========================================================================

  private handleChange = (e: Event): void => {
    const target = e.target as HTMLInputElement | null;
    if (!target) return;
    if (target.dataset.field === 'seed') {
      const val = Number(target.value);
      if (Number.isFinite(val)) {
        this.titleSeedInput = Math.floor(val);
        this.game.seed = this.titleSeedInput;
      }
    }
  };

  private handleClick = (e: MouseEvent): void => {
    const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (!action) return;

    if (el instanceof HTMLButtonElement) el.blur();

    switch (action) {
      case 'start-new':
        this.game.startNewGame(this.titleSeedInput, this.titleMode);
        break;
      case 'continue-world':
        void this.game.continueSavedWorld();
        break;
      case 'set-mode': {
        const mode = el.dataset.mode === 'creative' ? 'creative' : 'survival';
        this.titleMode = mode;
        this.game.gameMode = mode;
        if (this.lastSnap) this.renderTitleScreen(this.lastSnap);
        break;
      }
      case 'select-hotbar':
        this.game.selectHotbarSlot(Number(el.dataset.slot ?? 0));
        break;
      case 'toggle-brush':
        this.game.toggleBrushSize();
        break;
      case 'open-inventory':
        this.game.openModal('inventory');
        break;
      case 'open-guide':
        this.game.openModal('guide');
        break;
      case 'save-world':
        void this.game.saveWorldNow(false);
        break;
      case 'toggle-mute':
        this.game.toggleMute();
        break;
      case 'pause-game':
        this.game.setScreen('paused');
        break;
      case 'resume-game':
        this.game.setScreen('playing');
        break;
      case 'toggle-gamemode':
        this.game.toggleGameMode();
        this.game.setScreen('playing');
        break;
      case 'return-title':
        void this.game.saveWorldNow(true);
        this.game.setScreen('title');
        break;
      case 'respawn':
        this.game.respawnPlayer();
        break;
      case 'close-modal':
        this.game.closeModal();
        break;
      case 'set-craft-cat':
        this.craftCategory = el.dataset.cat ?? 'all';
        this.game.notifyStateMutated();
        break;
      case 'craft-recipe': {
        const rec = CRAFTING_RECIPES.find((r) => r.id === el.dataset.recipe);
        if (!rec) break;
        const hasTable = this.game.modal === 'crafting_table';
        if (craftRecipe(this.game.inventory.slots, rec, hasTable)) {
          this.game.sound.playCraft();
          this.game.stats.itemsCrafted += rec.resultCount;
          if (rec.resultItemId === 'crafting_table') this.game.unlockAdvancement('benchmarking');
          if (rec.resultItemId === 'furnace') this.game.unlockAdvancement('hot_topic');
          this.game.notifyStateMutated();
        }
        break;
      }
      case 'click-inv-slot': {
        const idx = Number(el.dataset.slot ?? -1);
        if (idx < 0 || idx >= 36) break;
        const stack = this.game.inventory.slots[idx];
        // Quick-equip armor or shield on single click when nothing selected
        if (this.selectedInvSlot === null && stack) {
          const def = getItemDef(stack.itemId);
          if (def?.armorSlot || def?.toolCategory === 'shield') {
            if (equipArmorFromSlot(this.game.inventory, idx)) {
              this.game.sound.playCraft();
              if (stack.itemId.startsWith('iron_') || stack.itemId.startsWith('diamond_')) {
                this.game.unlockAdvancement('suit_up');
              }
              this.game.notifyStateMutated();
              break;
            }
          }
          this.selectedInvSlot = idx;
          this.game.notifyStateMutated();
        } else if (this.selectedInvSlot !== null) {
          if (this.selectedInvSlot !== idx) {
            const tmp = this.game.inventory.slots[this.selectedInvSlot];
            this.game.inventory.slots[this.selectedInvSlot] = this.game.inventory.slots[idx];
            this.game.inventory.slots[idx] = tmp;
          }
          this.selectedInvSlot = null;
          this.game.notifyStateMutated();
        }
        break;
      }
      case 'unequip-armor': {
        const key = el.dataset.armor;
        if (key === 'offhand' && this.game.inventory.offhand) {
          const left = addItemToSlots(this.game.inventory.slots, this.game.inventory.offhand.itemId, 1);
          if (left === 0) this.game.inventory.offhand = null;
        } else if (key === 'helmet' || key === 'chestplate' || key === 'leggings' || key === 'boots') {
          const piece = this.game.inventory.armor[key];
          if (piece) {
            const emptyIdx = this.game.inventory.slots.findIndex((s) => s === null);
            if (emptyIdx >= 0) {
              this.game.inventory.slots[emptyIdx] = piece;
              this.game.inventory.armor[key] = null;
            }
          }
        }
        this.game.notifyStateMutated();
        break;
      }
      case 'furnace-load-from-inv': {
        const f = this.game.getActiveFurnace();
        const idx = Number(el.dataset.slot ?? -1);
        if (!f || idx < 0) break;
        const s = this.game.inventory.slots[idx];
        if (!s) break;
        const def = getItemDef(s.itemId);
        const isSmeltable = SMELTING_RECIPES.some((r) => r.inputItemId === s.itemId);
        const isFuel = Boolean(def?.fuelTicks && def.fuelTicks > 0);

        if (isSmeltable && (!f.input || f.input.itemId === s.itemId)) {
          if (!f.input) {
            f.input = s;
            this.game.inventory.slots[idx] = null;
          } else {
            const space = 64 - f.input.count;
            const move = Math.min(space, s.count);
            f.input.count += move;
            s.count -= move;
            if (s.count <= 0) this.game.inventory.slots[idx] = null;
          }
        } else if (isFuel && (!f.fuel || f.fuel.itemId === s.itemId)) {
          if (!f.fuel) {
            f.fuel = s;
            this.game.inventory.slots[idx] = null;
          } else {
            const space = 64 - f.fuel.count;
            const move = Math.min(space, s.count);
            f.fuel.count += move;
            s.count -= move;
            if (s.count <= 0) this.game.inventory.slots[idx] = null;
          }
        }
        this.game.notifyStateMutated();
        break;
      }
      case 'furnace-take': {
        const f = this.game.getActiveFurnace();
        const part = el.dataset.part as 'input' | 'fuel' | 'output' | undefined;
        if (!f || !part) break;
        const s = f[part];
        if (!s) break;
        const left = addItemToSlots(this.game.inventory.slots, s.itemId, s.count);
        if (left === 0) {
          if (part === 'output' && s.itemId === 'iron_ingot') {
            this.game.unlockAdvancement('acquire_hardware');
          }
          f[part] = null;
          this.game.sound.playPickup();
        } else {
          s.count = left;
        }
        this.game.notifyStateMutated();
        break;
      }
      case 'chest-take': {
        const c = this.game.getActiveChest();
        const idx = Number(el.dataset.slot ?? -1);
        if (!c || idx < 0 || !c.slots[idx]) break;
        const s = c.slots[idx]!;
        const left = addItemToSlots(this.game.inventory.slots, s.itemId, s.count);
        if (left === 0) {
          c.slots[idx] = null;
          this.game.sound.playPickup();
        } else {
          s.count = left;
        }
        this.game.notifyStateMutated();
        break;
      }
      case 'chest-store': {
        const c = this.game.getActiveChest();
        const idx = Number(el.dataset.slot ?? -1);
        if (!c || idx < 0 || !this.game.inventory.slots[idx]) break;
        const s = this.game.inventory.slots[idx]!;
        const left = addItemToSlots(c.slots, s.itemId, s.count);
        if (left === 0) {
          this.game.inventory.slots[idx] = null;
        } else {
          s.count = left;
        }
        this.game.notifyStateMutated();
        break;
      }
      case 'apply-enchant': {
        const held = this.game.inventory.slots[this.game.selectedHotbar];
        const offer = getEnchantmentOffersForItem(held).find((o) => o.id === el.dataset.enchant);
        if (!held || !offer) break;
        if (this.game.gameMode === 'survival') {
          if (this.game.player.xpLevel < offer.levelCost) break;
          if (!removeItemFromSlots(this.game.inventory.slots, 'lapis', offer.lapisCost)) break;
          this.game.player.xpLevel -= offer.levelCost;
        }
        if (!held.enchantments) held.enchantments = [];
        held.enchantments.push({ ...offer.enchantment });
        this.game.sound.playLevelUp();
        this.game.unlockAdvancement('enchanter');
        this.game.pushToast('Item Enchanted!', `${getItemDef(held.itemId)?.name} gained ${offer.label}`);
        this.game.notifyStateMutated();
        break;
      }
    }
  };

  dispose(): void {
    this.root.removeEventListener('click', this.handleClick);
    this.root.removeEventListener('change', this.handleChange);
  }
}
