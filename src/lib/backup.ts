/** Backup age maths, kept pure so the nudge can be tested without a browser. */

import { DAY_MS, fromKey } from './date';

export interface BackupAge {
  days: number;
  /** Whether the age is measured from the last export or the first log. */
  since: 'export' | 'first-log';
}

/**
 * How long the diary has gone without a JSON backup. A user who has never
 * exported is measured from their earliest entry, so the app does not nag on
 * the first day or before there is anything worth losing.
 */
export function backupAge(
  lastExportAt: number,
  earliestLogDate: string | null,
  now: number
): BackupAge | null {
  if (Number.isFinite(lastExportAt) && lastExportAt > 0) {
    return { days: Math.max(0, Math.floor((now - lastExportAt) / DAY_MS)), since: 'export' };
  }
  if (!earliestLogDate) return null;
  const start = fromKey(earliestLogDate).getTime();
  if (!Number.isFinite(start)) return null;
  return { days: Math.max(0, Math.floor((now - start) / DAY_MS)), since: 'first-log' };
}

/** The nudge appears after a month without a backup. */
export const BACKUP_REMINDER_DAYS = 30;
