import { dayLabel, todayKey } from '../../lib/date';
import { escapeHtml } from '../../lib/format';
import { getState, removeMeasurement, saveMeasurement } from '../../lib/store';
import { confirmSheet, icon, must, openSheet, toast } from '../dom';

const FIELDS = [
  { key: 'waist', label: 'Waist' },
  { key: 'hips', label: 'Hips' },
  { key: 'chest', label: 'Chest' },
  { key: 'arm', label: 'Arm' },
  { key: 'thigh', label: 'Thigh' },
] as const;

export function openMeasurementSheet(options?: { date?: string }): void {
  const date = options?.date ?? todayKey();
  const imperial = getState().settings.profile.units === 'imperial';
  const existing = getState().measurements.find((log) => log.date === date);
  const unit = imperial ? 'in' : 'cm';
  const display = (cm: number | undefined): string =>
    cm === undefined ? '' : (imperial ? cm / 2.54 : cm).toFixed(1);

  const { panel, close } = openSheet({ label: 'Log measurements', className: 'sheet--measure' });
  panel.innerHTML = `
    <header class="sheet__head">
      <div class="sheet__headtext">
        <h2 class="sheet__title">Body measurements</h2>
        <p class="sheet__sub">${escapeHtml(dayLabel(date))} · optional, trend over time</p>
      </div>
      <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
    </header>
    <div class="sheet__body">
      <form class="measure-form" id="measure-form">
        <div class="pf__grid pf__grid--tight">
          ${FIELDS.map(
            (field) => `<label class="field">
              <span class="field__label">${field.label} (${unit})</span>
              <input class="field__input" name="${field.key}" type="number" inputmode="decimal" min="0" max="${imperial ? 200 : 500}" step="0.1" value="${display(existing?.[field.key])}" placeholder="—" />
            </label>`
          ).join('')}
        </div>
        <p class="fine fine--dim">Measure relaxed, at the same point each time. Blank fields stay blank; nothing is required.</p>
        <div class="row row--end">
          ${existing ? `<button class="btn btn--ghost btn--danger-text" type="button" id="delete-measure">Delete this check-in</button>` : ''}
          <button class="btn btn--primary" type="submit">Save measurements</button>
        </div>
      </form>
    </div>`;

  const form = must<HTMLFormElement>(panel, '#measure-form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const values: Record<string, number> = {};
    for (const field of FIELDS) {
      const raw = Number(data.get(field.key));
      if (!Number.isFinite(raw) || raw <= 0) continue;
      values[field.key] = imperial ? raw * 2.54 : raw;
    }
    if (!Object.keys(values).length) {
      toast('Add at least one measurement');
      return;
    }
    saveMeasurement(date, values);
    toast('Measurements saved');
    close();
  });

  panel.querySelector('#delete-measure')?.addEventListener('click', async () => {
    const ok = await confirmSheet({
      title: 'Delete this check-in?',
      body: `${escapeHtml(dayLabel(date))} body measurements will be removed. This cannot be undone.`,
      confirm: 'Delete check-in',
      danger: true,
    });
    if (!ok) return;
    removeMeasurement(date);
    toast('Measurement removed');
    close();
  });

  const firstInput = panel.querySelector<HTMLInputElement>('input[name="waist"]');
  if (firstInput) requestAnimationFrame(() => firstInput.focus());
}