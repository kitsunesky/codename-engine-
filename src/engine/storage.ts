import {
  DEFAULT_KEYBINDS,
  DEFAULT_OPTIONS,
  type EngineOptions,
  type ScoreRecord,
  type StoredModRecord,
} from '../types/codename';

const OPTIONS_KEY = 'codename_web_options_v1';
const SCORES_KEY = 'codename_web_scores_v1';
const DB_NAME = 'codename_engine_web_mods';
const DB_VERSION = 2;
const MODS_STORE = 'mods';
const CHARS_STORE = 'characters';
const STAGES_STORE = 'stages';
const WEEKS_STORE = 'weeks';

export function loadOptions(): EngineOptions {
  try {
    const raw = localStorage.getItem(OPTIONS_KEY);
    if (!raw) return { ...DEFAULT_OPTIONS, keyBinds: { ...DEFAULT_KEYBINDS } };
    const parsed = JSON.parse(raw) as Partial<EngineOptions>;
    return {
      ...DEFAULT_OPTIONS,
      ...parsed,
      keyBinds: {
        ...DEFAULT_KEYBINDS,
        ...(parsed.keyBinds ?? {}),
      },
    };
  } catch {
    return { ...DEFAULT_OPTIONS, keyBinds: { ...DEFAULT_KEYBINDS } };
  }
}

export function saveOptions(options: EngineOptions): void {
  try {
    localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
  } catch {
    // ignore storage quota errors
  }
}

export type ScoreMap = Record<string, ScoreRecord>;

export function makeScoreKey(songId: string, difficulty: string): string {
  return `${songId}::${difficulty.toLowerCase()}`;
}

export function loadScores(): ScoreMap {
  try {
    const raw = localStorage.getItem(SCORES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as ScoreMap;
  } catch {
    return {};
  }
}

export function saveScoreIfBest(
  songId: string,
  difficulty: string,
  candidate: Omit<ScoreRecord, 'playedAt'>,
): { isNewBest: boolean; scores: ScoreMap } {
  const scores = loadScores();
  const key = makeScoreKey(songId, difficulty);
  const existing = scores[key];
  const roundedScore = Math.round(candidate.score);
  const isNewBest = !existing || roundedScore > existing.score;

  if (isNewBest) {
    scores[key] = {
      score: roundedScore,
      accuracy: candidate.accuracy,
      rank: candidate.rank,
      misses: candidate.misses,
      maxCombo: candidate.maxCombo,
      playedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(SCORES_KEY, JSON.stringify(scores));
    } catch {
      // ignore
    }
  }

  return { isNewBest, scores };
}

function openModsDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MODS_STORE)) {
        db.createObjectStore(MODS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(CHARS_STORE)) {
        db.createObjectStore(CHARS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STAGES_STORE)) {
        db.createObjectStore(STAGES_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(WEEKS_STORE)) {
        db.createObjectStore(WEEKS_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveModToDB(mod: StoredModRecord): Promise<void> {
  const db = await openModsDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MODS_STORE, 'readwrite');
    tx.objectStore(MODS_STORE).put(mod);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function loadAllModsFromDB(): Promise<StoredModRecord[]> {
  try {
    const db = await openModsDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(MODS_STORE, 'readonly');
      const req = tx.objectStore(MODS_STORE).getAll();
      req.onsuccess = () => {
        db.close();
        resolve((req.result as StoredModRecord[]) ?? []);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return [];
  }
}

export async function getModAudioFromDB(id: string): Promise<StoredModRecord | null> {
  try {
    const db = await openModsDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(MODS_STORE, 'readonly');
      const req = tx.objectStore(MODS_STORE).get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as StoredModRecord) ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return null;
  }
}

export async function deleteModFromDB(id: string): Promise<void> {
  const db = await openModsDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MODS_STORE, 'readwrite');
    tx.objectStore(MODS_STORE).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
