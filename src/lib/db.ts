/**
 * Persistence. Writes are write-behind: the in-memory store is authoritative
 * and the disk catches up on a short timer, so a log action never awaits I/O.
 */
import type { AppState } from './store';

const DB_NAME = 'fuel';
const DB_VERSION = 1;
const STORE = 'kv';
const KEY = 'state';
const LS_KEY = 'fuel.state.v1';

type Mode = 'idb' | 'localstorage';
let mode: Mode = 'idb';
let dbPromise: Promise<IDBDatabase> | null = null;
let pending: AppState | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
    request.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
  return dbPromise;
}

/** Synchronous mirror read: lets a warm start render before IndexedDB opens. */
export function readMirror(): AppState | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as AppState) : null;
  } catch {
    return null;
  }
}

export async function load(): Promise<AppState | null> {
  let fromIdb: AppState | null = null;
  try {
    const db = await openDb();
    const value = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(KEY);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('read failed'));
    });
    if (value && typeof value === 'object') fromIdb = value as AppState;
  } catch {
    mode = 'localstorage';
  }

  const fromLs = readMirror();

  // The mirror is written synchronously and can be newer than the last
  // completed IndexedDB transaction (for example when a page is killed).
  if (!fromIdb) return fromLs;
  if (!fromLs) return fromIdb;
  return (fromIdb.savedAt ?? 0) >= (fromLs.savedAt ?? 0) ? fromIdb : fromLs;
}

function writeNow(state: AppState): void {
  // Mirror in localStorage as a safety net: a few KB, synchronous and instant.
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch {
    /* quota or private mode — ignore, IndexedDB is the primary store */
  }

  if (mode === 'localstorage') return;

  openDb()
    .then(
      (db) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).put(state, KEY);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        })
    )
    .catch(() => {
      mode = 'localstorage';
    });
}

/** Queue a save; bursts collapse into one disk write. */
export function save(state: AppState): void {
  pending = state;
  if (timer !== null) return;
  timer = setTimeout(() => {
    timer = null;
    if (pending) {
      writeNow(pending);
      pending = null;
    }
  }, 120);
}

/** Flush immediately when the page is being hidden or closed. */
export function flush(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  if (pending) {
    writeNow(pending);
    pending = null;
  }
}

export function storageLabel(): string {
  return mode === 'idb' ? 'IndexedDB' : 'localStorage';
}

/* --------------------------------------------------------- data safety -- */

export type PersistenceState = 'granted' | 'denied' | 'unsupported';

let persistence: PersistenceState | null = null;

/** Cached result of the storage-persistence request, for a synchronous render. */
export function persistenceStatus(): PersistenceState | null {
  return persistence;
}

/**
 * Ask the browser to keep Fuel's storage out of its eviction pool. Chrome and
 * Safari usually decide silently; the result is only ever informational.
 */
export async function requestPersistence(): Promise<PersistenceState> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    persistence = 'unsupported';
    return persistence;
  }
  try {
    const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    persistence = already || (await navigator.storage.persist()) ? 'granted' : 'denied';
  } catch {
    persistence = 'denied';
  }
  return persistence;
}

export interface StorageUsage {
  usage: number;
  quota: number;
}

/** Bytes used and available, or null where the browser does not report them. */
export async function storageUsage(): Promise<StorageUsage | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const estimate = await navigator.storage.estimate();
    return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
  } catch {
    return null;
  }
}
