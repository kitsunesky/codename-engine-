import type {
  StoredCharacterAsset,
  StoredStageAsset,
  StoredWeekAsset,
} from '../types/codenameXml';

const DB_NAME = 'codename_engine_web_mods';
const DB_VERSION = 2; // Upgraded from v1 (mods only) to v2 (+ characters, stages, weeks)
const MODS_STORE = 'mods';
const CHARS_STORE = 'characters';
const STAGES_STORE = 'stages';
const WEEKS_STORE = 'weeks';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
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
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putItem<T>(storeName: string, item: T): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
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

async function getAllItems<T>(storeName: string): Promise<T[]> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => {
        db.close();
        resolve((req.result as T[]) ?? []);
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

async function deleteItem(storeName: string, id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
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

export const saveCharacterAsset = (asset: StoredCharacterAsset) => putItem(CHARS_STORE, asset);
export const loadAllCharacters = () => getAllItems<StoredCharacterAsset>(CHARS_STORE);
export const deleteCharacterAsset = (id: string) => deleteItem(CHARS_STORE, id);

export const saveStageAsset = (asset: StoredStageAsset) => putItem(STAGES_STORE, asset);
export const loadAllStages = () => getAllItems<StoredStageAsset>(STAGES_STORE);
export const deleteStageAsset = (id: string) => deleteItem(STAGES_STORE, id);

export const saveWeekAsset = (asset: StoredWeekAsset) => putItem(WEEKS_STORE, asset);
export const loadAllWeeks = () => getAllItems<StoredWeekAsset>(WEEKS_STORE);
export const deleteWeekAsset = (id: string) => deleteItem(WEEKS_STORE, id);
