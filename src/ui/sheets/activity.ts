import { ACTIVITIES, type Activity } from '../../data/activities';
import { dayLabel } from '../../lib/date';
import { escapeHtml, kcal as fmtKcal, kg as fmtKg, clamp } from '../../lib/format';
import { exerciseBurn } from '../../lib/nutrition';
import { addWorkout, getState } from '../../lib/store';
import { icon, must, openSheet, toast } from '../dom';

export function openActivitySheet(options: { date: string }): void {
  const date = options.date;
  const weightKg = getState().settings.profile.weightKg;
  let query = '';
  let selected: Activity | null = null;
  let minutes = 30;

  const { panel, close } = openSheet({ label: 'Add activity', className: 'sheet--activity' });
  panel.innerHTML = `
    <header class="sheet__head">
      <div class="sheet__headtext">
        <h2 class="sheet__title">Add activity</h2>
        <p class="sheet__sub">${dayLabel(date)} · burn estimated from ${fmtKg(weightKg)} kg</p>
      </div>
      <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
    </header>
    <div class="sheet__bar">
      <div class="search">
        ${icon('search')}
        <input class="search__input" id="activity-query" type="search" autocomplete="off" spellcheck="false" placeholder="Search ${ACTIVITIES.length} activities" aria-label="Search activities" />
      </div>
    </div>
    <div class="sheet__body" id="activity-body"></div>
    <footer class="sheet__foot" id="activity-foot" hidden></footer>`;

  const input = must<HTMLInputElement>(panel, '#activity-query');
  const body = must<HTMLElement>(panel, '#activity-body');
  const foot = must<HTMLElement>(panel, '#activity-foot');

  function matches(): Activity[] {
    const needle = query.trim().toLowerCase();
    if (!needle) return ACTIVITIES;
    return ACTIVITIES.filter((activity) => activity.name.toLowerCase().includes(needle));
  }

  function paintBody(): void {
    const items = matches();
    body.innerHTML = items.length
      ? `<ul class="results">${items
          .map(
            (activity) => `
          <li class="result ${selected?.id === activity.id ? 'is-on' : ''}">
            <button class="result__main" type="button" data-pick="${activity.id}">
              <span class="result__name">${escapeHtml(activity.name)}</span>
              <span class="result__meta">${activity.met.toFixed(1)} MET · ${fmtKcal(exerciseBurn(activity.met, weightKg, 30))} kcal / 30 min</span>
            </button>
            <span class="result__kcal">${activity.met.toFixed(1)}<small>MET</small></span>
            <button class="result__add" type="button" data-pick="${activity.id}" aria-label="Select ${escapeHtml(activity.name)}">${icon('plus', 18)}</button>
          </li>`
          )
          .join('')}</ul>`
      : `<div class="empty empty--tight"><p class="empty__title">No activity matches</p><p class="empty__body">Pick the closest option — precision here matters far less than consistency.</p></div>`;

    body.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((button) => {
      button.addEventListener('click', () => {
        const activity = ACTIVITIES.find((item) => item.id === button.dataset.pick);
        if (!activity) return;
        selected = activity;
        paintBody();
        paintFoot();
      });
    });
  }

  function paintFoot(): void {
    if (!selected) {
      foot.hidden = true;
      foot.innerHTML = '';
      return;
    }
    const burn = exerciseBurn(selected.met, weightKg, minutes);
    foot.hidden = false;
    foot.innerHTML = `
      <div class="portion">
        <div class="portion__top">
          <span class="portion__name">${escapeHtml(selected.name)}</span>
          <span class="portion__kcal">${fmtKcal(burn)} <small>kcal</small></span>
        </div>
        <div class="portion__controls">
          ${[15, 30, 45, 60]
            .map(
              (value) =>
                `<button class="chip ${minutes === value ? 'is-on' : ''}" type="button" data-minutes="${value}">${value} min</button>`
            )
            .join('')}
          <label class="portion__field">
            <input id="minutes-input" type="number" inputmode="numeric" min="1" max="600" step="1" value="${minutes}" aria-label="Minutes" />
            <span>min</span>
          </label>
        </div>
        <div class="portion__actions">
          <button class="btn btn--primary btn--block" type="button" id="log-activity">Log ${fmtKcal(burn)} kcal burned</button>
        </div>
      </div>`;

    foot.querySelectorAll<HTMLButtonElement>('[data-minutes]').forEach((button) => {
      button.addEventListener('click', () => {
        minutes = Number(button.dataset.minutes);
        paintFoot();
      });
    });

    const minutesInput = foot.querySelector<HTMLInputElement>('#minutes-input');
    minutesInput?.addEventListener('input', () => {
      const value = Number(minutesInput.value);
      if (!Number.isFinite(value) || value <= 0) return;
      minutes = clamp(Math.round(value), 1, 600);
      const burnNode = foot.querySelector<HTMLElement>('.portion__kcal');
      if (burnNode) burnNode.innerHTML = `${fmtKcal(exerciseBurn(selected!.met, weightKg, minutes))} <small>kcal</small>`;
      const logButton = foot.querySelector<HTMLButtonElement>('#log-activity');
      if (logButton) logButton.textContent = `Log ${fmtKcal(exerciseBurn(selected!.met, weightKg, minutes))} kcal burned`;
      foot.querySelectorAll<HTMLButtonElement>('[data-minutes]').forEach((button) => {
        button.classList.toggle('is-on', Number(button.dataset.minutes) === minutes);
      });
    });

    foot.querySelector('#log-activity')?.addEventListener('click', () => {
      if (!selected) return;
      addWorkout({
        date,
        name: selected.name,
        minutes,
        kcal: exerciseBurn(selected.met, weightKg, minutes),
      });
      toast(`${selected.name} · ${fmtKcal(exerciseBurn(selected.met, weightKg, minutes))} kcal`);
      close();
    });
  }

  input.addEventListener('input', () => {
    query = input.value;
    paintBody();
  });

  paintBody();
  paintFoot();
  input.focus();
}
