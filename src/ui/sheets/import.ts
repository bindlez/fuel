import { monthDay } from '../../lib/date';
import { addImportedEntries } from '../../lib/store';
import { escapeHtml, kcal as fmtKcal } from '../../lib/format';
import {
  CsvImportError,
  MAX_CSV_BYTES,
  parseDiaryCsv,
  type CsvImportResult,
} from '../../lib/import-csv';
import { icon, must, openSheet, toast } from '../dom';

function formatLabel(format: CsvImportResult['format']): string {
  return format === 'myfitnesspal'
    ? 'MyFitnessPal'
    : format === 'cronometer'
      ? 'Cronometer'
      : 'Tracker CSV';
}

/**
 * Import a diary CSV from another tracker as snapshot entries. The file is read
 * on this device and never uploaded; unknown foods are stored by name.
 */
export function openCsvImportSheet(options: { onImported?: () => void } = {}): void {
  let parsed: CsvImportResult | null = null;

  const { panel, close } = openSheet({
    label: 'Import a tracker export',
    className: 'sheet--import',
  });

  panel.innerHTML = `
    <header class="sheet__head">
      <div class="sheet__headtext">
        <h2 class="sheet__title">Import a tracker export</h2>
        <p class="sheet__sub">MyFitnessPal or Cronometer diary CSV</p>
      </div>
      <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
    </header>
    <div class="sheet__body">
      <p class="sheet__copy">Fuel already imports its own backup. You can also bring a food diary from another tracker: export a CSV from MyFitnessPal or Cronometer, choose it here, and every row becomes a meal entry with the calories and macros it had.</p>
      <label class="field field--wide">
        <span class="field__label">CSV file</span>
        <input class="field__input" id="csv-file" type="file" accept=".csv,text/csv" />
      </label>
      <div id="csv-status" aria-live="polite">
        <p class="fine fine--dim">The file stays on this device. Fuel does not look up foods online and does not change your targets.</p>
      </div>
    </div>
    <footer class="sheet__foot" id="csv-foot" hidden>
      <button class="btn btn--primary btn--block" type="button" id="csv-import" disabled>Import meals</button>
    </footer>`;

  const input = must<HTMLInputElement>(panel, '#csv-file');
  const status = must<HTMLElement>(panel, '#csv-status');
  const foot = must<HTMLElement>(panel, '#csv-foot');
  const importButton = must<HTMLButtonElement>(panel, '#csv-import');

  const paintError = (message: string): void => {
    parsed = null;
    foot.hidden = true;
    importButton.disabled = true;
    status.innerHTML = `
      <div class="notice">
        <p class="notice__title">Could not import that file</p>
        <p class="notice__body">${escapeHtml(message)}</p>
      </div>`;
  };

  const paintPreview = (result: CsvImportResult): void => {
    parsed = result;
    const first = result.firstDate;
    const last = result.lastDate;
    const range =
      first && last
        ? first === last
          ? monthDay(first)
          : `${monthDay(first)} to ${monthDay(last)}`
        : 'No dates';
    const preview = result.rows.slice(0, 5);
    status.innerHTML = `
      <ul class="import-counts">
        <li><b>${result.rows.length}</b><span>${result.rows.length === 1 ? 'meal' : 'meals'} ready</span></li>
        <li><b>${result.rejected}</b><span>${result.rejected === 1 ? 'row' : 'rows'} skipped</span></li>
        <li><b>${fmtKcal(result.totalKcal)}</b><span>kcal in the file</span></li>
        <li><b>${escapeHtml(formatLabel(result.format))}</b><span>source format</span></li>
      </ul>
      <p class="fine">${escapeHtml(range)}</p>
      <ul class="items">
        ${preview
          .map(
            (row) => `
          <li class="item">
            <div class="item__main item__main--static">
              <span class="item__name">${escapeHtml(row.name)}</span>
              <span class="item__sub">${escapeHtml(row.meal[0].toUpperCase() + row.meal.slice(1))} · ${escapeHtml(monthDay(row.date))}</span>
            </div>
            <span class="item__kcal">${fmtKcal(row.kcal)}</span>
          </li>`
          )
          .join('')}
      </ul>
      ${result.rows.length > preview.length ? `<p class="fine fine--dim">Plus ${result.rows.length - preview.length} more ${result.rows.length - preview.length === 1 ? 'row' : 'rows'}.</p>` : ''}
      <p class="fine fine--dim">Rows already in your diary with the same date, meal, name and calories are skipped. Imported meals keep the values in the file; they are not linked to a food or recipe.</p>`;
    foot.hidden = false;
    importButton.disabled = false;
    importButton.textContent = `Import ${result.rows.length} ${result.rows.length === 1 ? 'meal' : 'meals'}`;
  };

  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) {
      paintError('That file is larger than 5 MB. Export a shorter date range and try again.');
      return;
    }
    parsed = null;
    foot.hidden = true;
    status.innerHTML = '<p class="fine fine--dim">Reading the file…</p>';
    const reader = new FileReader();
    reader.onerror = () => paintError('Fuel could not read that file. Try again.');
    reader.onabort = () => paintError('The read was cancelled.');
    reader.onload = () => {
      try {
        if (typeof reader.result !== 'string') throw new CsvImportError('empty');
        paintPreview(parseDiaryCsv(reader.result, { byteLength: file.size }));
      } catch (error) {
        paintError(
          error instanceof CsvImportError
            ? error.message
            : 'That file is not a diary export Fuel can read.'
        );
      }
    };
    reader.readAsText(file);
  });

  importButton.addEventListener('click', () => {
    if (!parsed) return;
    const result = addImportedEntries(parsed.rows);
    close();
    toast(
      result.added
        ? `${result.added} ${result.added === 1 ? 'meal' : 'meals'} imported${result.skipped ? ` · ${result.skipped} already here` : ''}`
        : 'Those meals are already in your diary'
    );
    options.onImported?.();
  });
}
