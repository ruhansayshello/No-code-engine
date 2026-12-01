import type { WorldSaveData } from './types';

const DB_NAME = 'voxl_10cm_survival_db';
const DB_VERSION = 1;
const STORE_NAME = 'worlds';
const PRIMARY_SLOT = 'primary_world';
const META_LS_KEY = 'voxl_10cm_survival_meta_v1';

export interface SaveSlotSummary {
  seed: number;
  dayCount: number;
  savedAt: number;
  gameMode: string;
  dimension: string;
  playTimeSeconds: number;
}

function openDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function getSavedWorldSummary(): SaveSlotSummary | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(META_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SaveSlotSummary;
    if (typeof parsed.seed !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function saveWorldToStorage(save: WorldSaveData): Promise<boolean> {
  const summary: SaveSlotSummary = {
    seed: save.seed,
    dayCount: save.dayCount,
    savedAt: save.savedAt,
    gameMode: save.gameMode,
    dimension: save.player.dimension,
    playTimeSeconds: save.stats.playTimeSeconds,
  };

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(META_LS_KEY, JSON.stringify(summary));
    }
  } catch {
    // ignore quota error on summary
  }

  const db = await openDB();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(save, PRIMARY_SLOT);
        tx.oncomplete = () => {
          db.close();
          resolve(true);
        };
        tx.onerror = () => {
          db.close();
          resolve(false);
        };
      } catch {
        db.close();
        resolve(false);
      }
    });
  }

  // Fallback to localStorage if IndexedDB unavailable
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('voxl_10cm_survival_fallback_v1', JSON.stringify(save));
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function loadWorldFromStorage(): Promise<WorldSaveData | null> {
  const db = await openDB();
  if (db) {
    const data = await new Promise<WorldSaveData | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(PRIMARY_SLOT);
        req.onsuccess = () => {
          db.close();
          resolve((req.result as WorldSaveData | undefined) ?? null);
        };
        req.onerror = () => {
          db.close();
          resolve(null);
        };
      } catch {
        db.close();
        resolve(null);
      }
    });
    if (data && data.version === 1) return data;
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('voxl_10cm_survival_fallback_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as WorldSaveData;
        if (parsed && parsed.version === 1) return parsed;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export async function clearSavedWorld(): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(META_LS_KEY);
      localStorage.removeItem('voxl_10cm_survival_fallback_v1');
    }
  } catch {
    // ignore
  }
  const db = await openDB();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(PRIMARY_SLOT);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  }
}
