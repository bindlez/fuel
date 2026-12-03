import { dayLabel, monthDay } from '../../lib/date';
import { kg as fmtKg, kgToLb, lbToKg, escapeHtml } from '../../lib/format';
import {
  getState,
  latestWeight,
  removeWeight,
  setWeight,
  weightsSorted,
} from '../../lib/store';
import { confirmSheet, icon, must, openSheet, toast } from '../dom';

export function openWeightSheet(options: { date: string }): void {
  const date = options.date;
  const imperial = getState().settings.profile.units === 'imperial';
  const existing = getState().weights.find((log) => log.date === date);
  const currentKg = existing?.kg ?? latestWeight()?.kg ?? getState().settings.profile.weightKg;
  const display = imperial ? kgToLb(currentKg) : currentKg;
  const unit = imperial ? 'lb' : 'kg';

  const { panel, close } = openSheet({ label: 'Log weight', className: 'sheet--weight' });
  panel.innerHTML = `
    <header class="sheet__head">
      <div class="sheet__headtext">
        <h2 class="sheet__title">Log weight</h2>
        <p class="sheet__sub">${dayLabel(date)} · one decimal is plenty</p>
      </div>
      <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
    </header>
    <div class="sheet__body">
      <form class="weight-form" id="weight-form">
        <div class="weight-form__input">
          <input id="weight-value" type="number" inputmode="decimal" min="${imperial ? 66 : 30}" max="${imperial ? 880 : 400}" step="0.1" value="${display.toFixed(1)}" aria-label="Weight in ${unit}" />
          <span>${unit}</span>
        </div>
        <button class="btn btn--primary btn--block" type="submit">Save weight</button>
      </form>
      <p class="section-label">Recent</p>
      <ul class="results results--plain" id="weight-history"></ul>
    </div>`;

  const form = must<HTMLFormElement>(panel, '#weight-form');
  const input = must<HTMLInputElement>(panel, '#weight-value');
  const history = must<HTMLElement>(panel, '#weight-history');

  function paintHistory(): void {
    const rows = weightsSorted().slice(-8).reverse();
    if (!rows.length) {
      history.innerHTML = `<li class="empty empty--tight"><p class="empty__body">No weight logged yet.</p></li>`;
      return;
    }
    history.innerHTML = rows
      .map((log) => {
        const value = imperial ? kgToLb(log.kg) : log.kg;
        return `<li class="history">
          <span class="history__date">${escapeHtml(monthDay(log.date))}</span>
          <span class="history__value">${value.toFixed(1)} ${unit}</span>
          <button class="iconbtn iconbtn--danger iconbtn--sm" type="button" data-remove="${log.date}" aria-label="Delete weight for ${escapeHtml(monthDay(log.date))}">${icon('close', 16)}</button>
        </li>`;
      })
      .join('');
    history.querySelectorAll<HTMLButtonElement>('[data-remove]').forEach((button) => {
      button.addEventListener('click', async () => {
        const dateToRemove = button.dataset.remove ?? '';
        const rows = weightsSorted();
        const removed = rows.find((log) => log.date === dateToRemove);
        if (!removed) return;
        const isOnlyLog = rows.length === 1;
        const profileTracks = Math.abs(getState().settings.profile.weightKg - removed.kg) < 0.05;
        // Imported/v1 logs have no saved pre-history weight. Say plainly that
        // the profile stays put instead of silently pretending it was restored.
        const legacyNote =
          isOnlyLog && profileTracks && removed.profileBefore === undefined
            ? ` This log has no earlier baseline, so your profile weight will stay at ${(imperial ? kgToLb(removed.kg) : removed.kg).toFixed(1)} ${unit}; change it in Settings → Profile if needed.`
            : '';
        const ok = await confirmSheet({
          title: 'Delete this weigh-in?',
          body: `${escapeHtml(monthDay(removed.date))} · ${(imperial ? kgToLb(removed.kg) : removed.kg).toFixed(1)} ${unit} will be removed.${legacyNote}`,
          confirm: 'Delete weigh-in',
          danger: true,
        });
        if (!ok) return;
        removeWeight(dateToRemove);
        paintHistory();
        toast('Weight entry removed', {
          label: 'Undo',
          run: () => {
            setWeight(removed.date, removed.kg);
            paintHistory();
            toast('Weight restored');
          },
        });
      });
    });
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const raw = Number(input.value);
    if (!Number.isFinite(raw) || raw <= 0) return;
    const kgValue = imperial ? lbToKg(raw) : raw;
    setWeight(date, kgValue);
    close();
    toast(`Weight logged · ${fmtKg(kgValue)} kg`);
  });

  paintHistory();
  requestAnimationFrame(() => input.select());
}
