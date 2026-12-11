/**
 * Optional automatic backup. The user chooses a folder once; the browser
 * keeps that folder handle in IndexedDB. After a store change Fuel overwrites
 * a dated JSON file in the folder. Nothing is uploaded and the handle never
 * leaves this browser origin.
 */

import { deleteKv, readKv, writeKv } from './db';
import { todayKey } from './date';
import { backupJson } from './export';
import { getState, markExported, subscribeCommits } from './store';

export type AutoBackupPermission = 'granted' | 'prompt' | 'denied' | 'unsupported';

export interface AutoBackupStatus {
  supported: boolean;
  initialized: boolean;
  folderName: string | null;
  /** True when the folder handle is stored in IndexedDB, not only in memory. */
  remembered: boolean;
  permission: AutoBackupPermission;
  lastAt: number | null;
  error: string | null;
  saving: boolean;
}

export interface AutoBackupChoice {
  ok: boolean;
  reason?: 'unsupported' | 'cancelled' | 'denied' | 'failed';
  remembered: boolean;
}

interface BackupWritable {
  write(data: string | Blob): Promise<void>;
  close(): Promise<void>;
  abort?(): Promise<void>;
}

interface BackupFileHandle {
  createWritable(): Promise<BackupWritable>;
}

export interface BackupDirectoryHandle {
  name: string;
  kind: string;
  queryPermission?(options?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission?(options?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<BackupFileHandle>;
}

interface DirectoryPicker {
  (options?: { id?: string; mode?: 'read' | 'readwrite' }): Promise<BackupDirectoryHandle>;
}

export const AUTO_BACKUP_DELAY_MS = 1_500;

const FOLDER_KEY = 'backup-folder';
const LAST_KEY = 'fuel.backup.auto.last';
const ENABLED_KEY = 'fuel.backup.auto.enabled';

let folder: BackupDirectoryHandle | null = null;
let folderName: string | null = null;
let remembered = false;
let permission: AutoBackupPermission = supportsAutoBackup() ? 'prompt' : 'unsupported';
let initialized = false;
let lastAt: number | null = readLastAt();
let lastError: string | null = null;
let saving = false;
let initPromise: Promise<void> | null = null;
let unsubscribe: (() => void) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;
let again = false;
let marking = false;
let flushBound = false;
const statusListeners = new Set<() => void>();

export function supportsAutoBackup(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as Window & { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
  );
}

/** The one dated file this folder gets per local day. */
export function backupFileName(date = todayKey()): string {
  return `fuel-${date}.json`;
}

/** Write text through a File System Access handle. Kept separate so it can be tested. */
export async function writeBackupFile(
  directory: BackupDirectoryHandle,
  text: string,
  name = backupFileName()
): Promise<void> {
  const file = await directory.getFileHandle(name, { create: true });
  const writable = await file.createWritable();
  try {
    await writable.write(text);
    await writable.close();
  } catch (error) {
    try {
      await writable.abort?.();
    } catch {
      /* the original failure is the useful one */
    }
    throw error;
  }
}

export function autoBackupStatus(): AutoBackupStatus {
  const supported = supportsAutoBackup();
  return {
    supported,
    initialized,
    folderName,
    remembered,
    permission: supported ? permission : 'unsupported',
    lastAt,
    error: lastError,
    saving,
  };
}

/** Observe status changes so a visible Settings card can repaint in place. */
export function subscribeAutoBackup(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

function emitStatus(): void {
  for (const listener of statusListeners) listener();
}

/**
 * Restore the stored folder after a reload. A browser may change the handle
 * permission to `prompt`; in that case the Settings screen offers a reconnect
 * button, because permission requests need a user gesture.
 */
export function initAutoBackup(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      if (!supportsAutoBackup()) {
        permission = 'unsupported';
        return;
      }
      bindFlush();
      if (readEnabled() === false) {
        permission = 'prompt';
        await clearStoredFolder();
        return;
      }
      const stored = await readStoredFolder();
      if (!stored) {
        permission = 'prompt';
        return;
      }
      folder = stored;
      folderName = stored.name || 'Backup folder';
      remembered = true;
      permission = await checkPermission(stored);
      watch();
      if (permission === 'granted') {
        const state = getState();
        // A closed tab can leave the final change unwritten. Catch it up once.
        if (!lastAt || (state.savedAt ?? 0) > lastAt) schedule(1_200);
      }
    } finally {
      initialized = true;
      emitStatus();
    }
  })();
  return initPromise;
}

export async function chooseAutoBackupFolder(): Promise<AutoBackupChoice> {
  if (!supportsAutoBackup()) {
    return { ok: false, reason: 'unsupported', remembered: false };
  }
  try {
    const pickerWindow = window as Window & { showDirectoryPicker?: DirectoryPicker };
    if (!pickerWindow.showDirectoryPicker) {
      return { ok: false, reason: 'unsupported', remembered: false };
    }
    const handle = await pickerWindow.showDirectoryPicker({
      id: 'fuel-backup',
      mode: 'readwrite',
    });
    let allowed = await checkPermission(handle);
    if (allowed !== 'granted') allowed = await checkPermission(handle, true);
    if (allowed !== 'granted') {
      permission = allowed;
      lastError = 'Folder access was not granted. Export JSON remains the fallback.';
      emitStatus();
      return { ok: false, reason: 'denied', remembered: false };
    }

    folder = handle;
    folderName = handle.name || 'Backup folder';
    permission = 'granted';
    lastError = null;
    remembered = await storeStoredFolder(handle);
    setEnabled(true);
    emitStatus();
    watch();
    const ok = await runBackup();
    return { ok, reason: ok ? undefined : 'failed', remembered };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return { ok: false, reason: 'cancelled', remembered: false };
    }
    lastError = backupErrorMessage(error);
    emitStatus();
    return { ok: false, reason: 'failed', remembered: false };
  }
}

/** Re-request permission from a click, then write immediately. */
export async function reconnectAutoBackup(): Promise<boolean> {
  if (!folder) return false;
  const allowed = await checkPermission(folder, true);
  permission = allowed;
  if (allowed !== 'granted') {
    lastError = 'Folder access was not granted. Use Export JSON as the fallback.';
    emitStatus();
    return false;
  }
  lastError = null;
  emitStatus();
  watch();
  return runBackup();
}

export async function backupNow(): Promise<boolean> {
  await initAutoBackup();
  return runBackup();
}

/**
 * Stop scheduling writes without deleting any file. The folder handle is
 * removed from this browser, but the JSON files already written stay where
 * the user put them.
 */
export async function stopAutoBackup(): Promise<void> {
  setEnabled(false);
  clearScheduled();
  unwatch();
  folder = null;
  folderName = null;
  remembered = false;
  permission = 'prompt';
  lastError = null;
  // Repaint before the IndexedDB delete so a slow or failed delete cannot
  // leave the card looking enabled. The tombstone already blocks a reload.
  emitStatus();
  await clearStoredFolder();
}

/** Write a pending debounced change before the page hides, when possible. */
export async function flushAutoBackup(): Promise<void> {
  if (timer === null || !folder || permission !== 'granted') return;
  clearScheduled();
  await runBackup();
}

async function runBackup(): Promise<boolean> {
  if (running) {
    again = true;
    return false;
  }
  if (!folder) return false;
  clearScheduled();
  running = true;
  saving = true;
  emitStatus();
  try {
    const allowed = await checkPermission(folder);
    permission = allowed;
    if (allowed !== 'granted') {
      lastError =
        allowed === 'denied'
          ? 'Folder access is blocked. Choose the folder again or use Export JSON.'
          : 'Folder access needs a reconnect before the next backup.';
      return false;
    }

    const text = backupJson(getState());
    await writeBackupFile(folder, text);

    lastError = null;
    lastAt = Date.now();
    saveLastAt(lastAt);
    // A background write must not rebuild the whole screen. Record the
    // timestamp silently; the status listener repaints the visible card.
    // The `marking` guard stops this commit from scheduling another write.
    saving = false;
    marking = true;
    markExported({ silent: true });
    lastAt = Math.max(lastAt, getState().savedAt ?? 0, Date.now());
    saveLastAt(lastAt);
    return true;
  } catch (error) {
    const name = error && typeof error === 'object' ? (error as { name?: string }).name : '';
    if (name === 'NotAllowedError' || name === 'NotFoundError') permission = 'prompt';
    lastError = backupErrorMessage(error);
    return false;
  } finally {
    saving = false;
    running = false;
    marking = false;
    if (again) {
      again = false;
      schedule(400);
    }
    emitStatus();
  }
}

function schedule(delay = AUTO_BACKUP_DELAY_MS): void {
  if (!folder || permission !== 'granted') return;
  clearScheduled();
  timer = setTimeout(() => {
    timer = null;
    void runBackup();
  }, delay);
}

function clearScheduled(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
}

function watch(): void {
  if (unsubscribe) return;
  unsubscribe = subscribeCommits(() => {
    if (marking) return;
    schedule();
  });
}

function unwatch(): void {
  if (!unsubscribe) return;
  unsubscribe();
  unsubscribe = null;
}

function bindFlush(): void {
  if (flushBound || typeof document === 'undefined') return;
  flushBound = true;
  window.addEventListener('pagehide', () => {
    void flushAutoBackup();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushAutoBackup();
  });
}

async function checkPermission(
  handle: BackupDirectoryHandle,
  request = false
): Promise<PermissionState> {
  try {
    if (request && handle.requestPermission) {
      return await handle.requestPermission({ mode: 'readwrite' });
    }
    if (handle.queryPermission) return await handle.queryPermission({ mode: 'readwrite' });
    return 'granted';
  } catch {
    return 'denied';
  }
}

function backupErrorMessage(error: unknown): string {
  const name = error && typeof error === 'object' ? (error as { name?: string }).name : '';
  if (name === 'NotAllowedError') return 'Folder access expired. Reconnect in Settings.';
  if (name === 'NotFoundError') return 'That backup folder is gone. Choose another folder.';
  if (name === 'QuotaExceededError') return 'The backup folder is full. Export JSON instead.';
  return 'Could not write the backup file. Use Export JSON as the fallback.';
}

function readLastAt(): number | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LAST_KEY);
    const value = raw ? Number(raw) : NaN;
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function saveLastAt(at: number): void {
  try {
    localStorage.setItem(LAST_KEY, String(at));
  } catch {
    /* the written file still exists; the timestamp is only a status line */
  }
}

/**
 * A local tombstone makes Stop survive a failed IndexedDB delete. Without it
 * a reload could silently restore a folder the user has switched off.
 */
function readEnabled(): boolean | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(ENABLED_KEY);
    return raw === '1' ? true : raw === '0' ? false : null;
  } catch {
    return null;
  }
}

function setEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    /* IndexedDB deletion is the fallback when localStorage is unavailable */
  }
}

async function readStoredFolder(): Promise<BackupDirectoryHandle | null> {
  const value = await readKv<BackupDirectoryHandle>(FOLDER_KEY);
  return value && typeof value.getFileHandle === 'function' ? value : null;
}

async function storeStoredFolder(handle: BackupDirectoryHandle): Promise<boolean> {
  return writeKv(FOLDER_KEY, handle);
}

async function clearStoredFolder(): Promise<void> {
  await deleteKv(FOLDER_KEY);
}
