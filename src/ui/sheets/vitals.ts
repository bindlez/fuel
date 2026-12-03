import { dayLabel, todayKey } from '../../lib/date';
import { escapeHtml } from '../../lib/format';
import { removeVitals, saveVitals, vitalsFor, type VitalKey } from '../../lib/store';
import { confirmSheet, icon, must, openSheet, toast } from '../dom';

const FIELDS: Array<{ key: VitalKey; label: string; unit: string; min: number; max: number; step: number }> = [
  { key: 'bodyFat', label: 'Body fat', unit: '%', min: 1, max: 75, step: 0.1 },
  { key: 'restingHr', label: 'Resting heart rate', unit: 'bpm', min: 20, max: 250, step: 1 },
  { key: 'systolic', label: 'Blood pressure · systolic', unit: 'mmHg', min: 50, max: 300, step: 1 },
  { key: 'diastolic', label: 'Blood pressure · diastolic', unit: 'mmHg', min: 30, max: 200, step: 1 },
  { key: 'sleepHours', label: 'Sleep', unit: 'h', min: 0.1, max: 24, step: 0.1 },
];

function display(key: VitalKey, value: number | undefined): string {
  if (value === undefined) return '';
  return key === 'bodyFat' || key === 'sleepHours' ? value.toFixed(1) : String(value);
}

/** Optional health metrics that sit beside measurements in Progress. */
export function openVitalsSheet(options?: { date?: string }): void {
  const date = options?.date ?? todayKey();
  const existing = vitalsFor(date);
  const { panel, close } = openSheet({ label: 'Log vitals', className: 'sheet--vitals' });

  panel.innerHTML = `
    <header class="sheet__head">
      <div class="sheet__headtext">
        <h2 class="sheet__title">Vitals</h2>
        <p class="sheet__sub">${escapeHtml(dayLabel(date))} · optional health check-in</p>
      </div>
      <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
    </header>
    <div class="sheet__body">
      <form class="measure-form" id="vitals-form">
        <div class="pf__grid pf__grid--tight">
          ${FIELDS.map(
            (field) => `<label class="field">
              <span class="field__label">${field.label} (${field.unit})</span>
              <input class="field__input" name="${field.key}" type="number" inputmode="decimal" min="${field.min}" max="${field.max}" step="${field.step}" value="${display(field.key, existing?.[field.key])}" placeholder="—" />
            </label>`
          ).join('')}
        </div>
        <p class="fine fine--dim">One check-in per day. Blank fields clear that metric; keep at least one. Blood pressure needs both numbers. These are personal trends, not a diagnosis.</p>
        <div class="row row--end">
          ${existing ? `<button class="btn btn--ghost btn--danger-text" type="button" id="delete-vitals">Delete this check-in</button>` : ''}
          <button class="btn btn--primary" type="submit">Save vitals</button>
        </div>
      </form>
    </div>`;

  const form = must<HTMLFormElement>(panel, '#vitals-form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const values: Partial<Record<VitalKey, number>> = {};
    for (const field of FIELDS) {
      const raw = Number(data.get(field.key));
      if (!Number.isFinite(raw) || raw <= 0) continue;
      values[field.key] = raw;
    }
    const hasSystolic = values.systolic !== undefined;
    const hasDiastolic = values.diastolic !== undefined;
    if (hasSystolic !== hasDiastolic) {
      toast('Enter both blood pressure numbers');
      return;
    }
    if (!Object.keys(values).length) {
      toast('Add at least one vital');
      return;
    }
    saveVitals(date, values);
    toast('Vitals saved');
    close();
  });

  panel.querySelector('#delete-vitals')?.addEventListener('click', async () => {
    const ok = await confirmSheet({
      title: 'Delete this check-in?',
      body: `${escapeHtml(dayLabel(date))} vitals will be removed. This cannot be undone.`,
      confirm: 'Delete check-in',
      danger: true,
    });
    if (!ok) return;
    removeVitals(date);
    toast('Vitals removed');
    close();
  });

  const firstInput = panel.querySelector<HTMLInputElement>('input[name="bodyFat"]');
  if (firstInput) requestAnimationFrame(() => firstInput.focus());
}