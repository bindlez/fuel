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
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (db: IDBDatabase) => {
      if (settled) {
        db.close();
        return;
      }
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(db);
    };
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      reject(error);
    };
    // A corrupt or blocked database must not hold the first paint forever.
    timer = setTimeout(() => fail(new Error('IndexedDB open timed out')), 1500);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => finish(request.result);
    request.onerror = () => fail(request.error ?? new Error('IndexedDB open failed'));
    request.onblocked = () => fail(new Error('IndexedDB blocked'));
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
    // Opening can succeed while a read transaction stalls (a wedged browser
    // profile or a corrupt database). Do not hold first paint behind it.
    const value = await new Promise<unknown>((resolve, reject) => {
      let settled = false;
      let readTimer: ReturnType<typeof setTimeout> | undefined;
      const finish = (next: unknown) => {
        if (settled) return;
        settled = true;
        if (readTimer) clearTimeout(readTimer);
        resolve(next);
      };
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        if (readTimer) clearTimeout(readTimer);
        reject(error);
      };
      try {
        const tx = db.transaction(STORE, 'readonly');
        const request = tx.objectStore(STORE).get(KEY);
        request.onsuccess = () => finish(request.result);
        request.onerror = () => fail(request.error ?? new Error('read failed'));
        tx.onabort = () => fail(tx.error ?? new Error('read aborted'));
        tx.onerror = () => fail(tx.error ?? new Error('read failed'));
        readTimer = setTimeout(() => fail(new Error('IndexedDB read timed out')), 1500);
      } catch (error) {
        fail(error);
      }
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

/**
 * Read one auxiliary value from the same key-value store. The diary state
 * remains under `state`; small handles and preferences use their own keys.
 */
export async function readKv<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise<T | null>((resolve, reject) => {
      let settled = false;
      let readTimer: ReturnType<typeof setTimeout> | undefined;
      const finish = (value: T | null): void => {
        if (settled) return;
        settled = true;
        if (readTimer) clearTimeout(readTimer);
        resolve(value);
      };
      const fail = (error: unknown): void => {
        if (settled) return;
        settled = true;
        if (readTimer) clearTimeout(readTimer);
        reject(error);
      };
      try {
        const tx = db.transaction(STORE, 'readonly');
        const request = tx.objectStore(STORE).get(key);
        request.onsuccess = () => finish((request.result as T | undefined) ?? null);
        request.onerror = () => fail(request.error ?? new Error('read failed'));
        tx.onabort = () => fail(tx.error ?? new Error('read aborted'));
        tx.onerror = () => fail(tx.error ?? new Error('read failed'));
        readTimer = setTimeout(() => fail(new Error('read timed out')), 1_500);
      } catch (error) {
        fail(error);
      }
    });
  } catch {
    return null;
  }
}

/** Store one auxiliary value in the same key-value store. */
export async function writeKv(key: string, value: unknown): Promise<boolean> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('write aborted'));
    });
    return true;
  } catch {
    return false;
  }
}

/** Remove one auxiliary value. */
export async function deleteKv(key: string): Promise<boolean> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('delete failed'));
      tx.onabort = () => reject(tx.error ?? new Error('delete aborted'));
    });
    return true;
  } catch {
    return false;
  }
}

/** Update only the synchronous mirror; never touch IndexedDB. */
export function writeMirror(state: AppState): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch {
    /* quota or private mode — ignore, IndexedDB is the primary store */
  }
}

function writeNow(state: AppState): void {
  // Mirror in localStorage as a safety net: a few KB, synchronous and instant.
  writeMirror(state);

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
