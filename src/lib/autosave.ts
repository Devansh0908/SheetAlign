import { GuideSettings, SheetConfig, SheetPage } from '../types';
import { AUTOSAVE_KEY } from './presets';

export interface AutosavePayload {
  sheet: SheetConfig;
  guides: GuideSettings;
  pages: SheetPage[];
  savedAt: string;
}

const DB_NAME = 'sheetalign_db';
const DB_VERSION = 1;
const STORE_NAME = 'autosave';
const RECORD_KEY = 'latest';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

export async function saveAutosave(payload: AutosavePayload): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(payload, RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    });
    db.close();
  } catch {
    // Fallback to localStorage for smaller payloads
    try {
      const serialized = JSON.stringify(payload);
      if (serialized.length < 3_500_000) {
        localStorage.setItem(AUTOSAVE_KEY, serialized);
      }
    } catch {
      // Ignore quota errors
    }
  }
}

export async function loadAutosave(): Promise<AutosavePayload | null> {
  try {
    const db = await openDb();
    const result = await new Promise<AutosavePayload | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
      req.onsuccess = () => resolve(req.result as AutosavePayload | undefined);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
    });
    db.close();
    if (result && Array.isArray(result.pages) && result.pages.length > 0) {
      return result;
    }
  } catch {
    // Fall through to localStorage fallback
  }

  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AutosavePayload;
    if (parsed && Array.isArray(parsed.pages) && parsed.pages.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore corrupt localStorage data
  }
  return null;
}

export async function clearAutosave(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore
  }
  try {
    localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    // Ignore
  }
}
