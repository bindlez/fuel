/** Local file export. No server, no upload: a Blob and a download link. */

import { todayKey } from './date';
import { journalCsv } from './journal';
import { getState, markExported, type Settings } from './store';

export function downloadText(content: string, type: string, name: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Full JSON backup. Records the export time in state so the nudge can clear. */
export function exportJson(): void {
  markExported();
  const state = getState();
  // Coach restrictions are device-local and may reveal health information.
  // They are intentionally absent from a portable backup.
  const backupSettings: Partial<Settings> = { ...state.settings };
  delete backupSettings.coach;
  const payload = {
    app: 'fuel',
    version: 3,
    exportedAt: new Date().toISOString(),
    state: { ...state, settings: backupSettings },
  };
  downloadText(JSON.stringify(payload, null, 2), 'application/json', `fuel-${todayKey()}.json`);
}

/** One flat CSV journal. Not counted as a full backup: it cannot be re-imported. */
export function exportCsv(): void {
  downloadText(journalCsv(getState()), 'text/csv;charset=utf-8', `fuel-${todayKey()}.csv`);
}
