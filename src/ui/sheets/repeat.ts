import { addDays, dayLabel, todayKey } from '../../lib/date';
import { escapeHtml, kcal as fmtKcal } from '../../lib/format';
import {
  copyDay,
  entriesForMeal,
  getState,
  MEALS,
  MEAL_LABEL,
  removeEntries,
  repeatMeal,
  savePlate,
  type Entry,
  type Meal,
} from '../../lib/store';
import { icon, must, openSheet, toast } from '../dom';

export function openRepeatSheet(options: {
  mode: 'meal' | 'day';
  targetDate: string;
  sourceDate?: string;
  sourceMeal?: Meal;
  targetMeal?: Meal;
}): void {
  const today = todayKey();
  const targetDate = options.targetDate;
  const isDay = options.mode === 'day';
  let sourceDate = options.sourceDate ?? addDays(targetDate, -1);
  let target = targetDate;
  let sourceMeal: Meal =
    options.sourceMeal ??
    MEALS.find((meal) => entriesForMeal(sourceDate, meal).length > 0) ??
    'breakfast';
  let targetMeal: Meal = options.targetMeal ?? sourceMeal;

  const { panel, close } = openSheet({
    label: isDay ? 'Copy a day' : 'Repeat a meal',
    className: 'sheet--repeat',
  });

  panel.innerHTML = `
    <header class="sheet__head">
      <div class="sheet__headtext">
        <h2 class="sheet__title">${isDay ? 'Copy a day' : 'Repeat a meal'}</h2>
        <p class="sheet__sub">Food entries only · copies keep the nutrition recorded when each item was logged.</p>
      </div>
      <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
    </header>
    <div class="sheet__body">
      <div class="repeat-form" id="repeat-form"></div>
    </div>
    <footer class="sheet__foot" id="repeat-foot"></footer>`;

  const form = must<HTMLElement>(panel, '#repeat-form');
  const foot = must<HTMLElement>(panel, '#repeat-foot');

  function sourceEntries(): Entry[] {
    if (isDay) return getState().entries.filter((entry) => entry.date === sourceDate);
    return entriesForMeal(sourceDate, sourceMeal);
  }

  function targetEntries(): Entry[] {
    if (isDay) return getState().entries.filter((entry) => entry.date === target);
    return entriesForMeal(target, targetMeal);
  }

  function dateField(label: string, value: string, id: string): string {
    return `<label class="field repeat-date">
      <span class="field__label">${label}</span>
      <input class="field__input" id="${id}" type="date" value="${value}" max="${today}" />
    </label>`;
  }

  function mealChips(selectedValue: Meal, attr: 'data-source-meal' | 'data-target-meal'): string {
    return `<div class="chips chips--wrap">
      ${MEALS.map(
        (meal) =>
          `<button class="chip ${meal === selectedValue ? 'is-on' : ''}" type="button" ${attr}="${meal}">${MEAL_LABEL[meal]}</button>`
      ).join('')}
    </div>`;
  }

  function preview(): string {
    const source = sourceEntries();
    const targetItems = targetEntries();
    const kcal = source.reduce((sum, entry) => sum + entry.kcal, 0);
    const same =
      isDay ? sourceDate === target : sourceDate === target && sourceMeal === targetMeal;
    const targetLabel = isDay ? dayLabel(target) : `${MEAL_LABEL[targetMeal]} on ${dayLabel(target)}`;
    const sourceLabel = isDay ? dayLabel(sourceDate) : `${MEAL_LABEL[sourceMeal]} on ${dayLabel(sourceDate)}`;
    const byMeal = new Map<Meal, { count: number; kcal: number }>();
    for (const entry of source) {
      const row = byMeal.get(entry.meal) ?? { count: 0, kcal: 0 };
      row.count++;
      row.kcal += entry.kcal;
      byMeal.set(entry.meal, row);
    }

    if (!source.length) {
      return `<div class="repeat-preview repeat-preview--empty">
        <p class="empty__title">Nothing logged there</p>
        <p class="empty__body">Choose a ${isDay ? 'day' : 'meal'} with at least one food entry.</p>
      </div>`;
    }

    return `<div class="repeat-preview">
      <div class="repeat-preview__top">
        <span class="section-label">From ${escapeHtml(sourceLabel)}</span>
        <span class="repeat-preview__total">${source.length} ${source.length === 1 ? 'item' : 'items'} · ${fmtKcal(kcal)} kcal</span>
      </div>
      <ul class="repeat-preview__rows">
        ${[...byMeal]
          .map(
            ([meal, row]) =>
              `<li><span>${MEAL_LABEL[meal]}</span><b>${row.count} ${row.count === 1 ? 'item' : 'items'}</b><span>${fmtKcal(row.kcal)} kcal</span></li>`
          )
          .join('')}
      </ul>
      <p class="repeat-preview__target">${same
        ? 'Choose a different destination; this would duplicate the source into itself.'
        : `${targetItems.length ? `Adds to ${targetItems.length} existing ${targetItems.length === 1 ? 'item' : 'items'} in ${escapeHtml(targetLabel)}.` : `${escapeHtml(targetLabel)} is empty.`}`}</p>
      <p class="fine fine--dim">Food, portion and macros are copied exactly as logged. Editing the original or its recipe later will not reprice the copies.</p>
    </div>`;
  }

  function actionLabel(count: number): string {
    if (isDay) return `Copy ${count} ${count === 1 ? 'entry' : 'entries'} to ${dayLabel(target)}`;
    return `Add ${count} ${count === 1 ? 'item' : 'items'} to ${MEAL_LABEL[targetMeal].toLowerCase()}`;
  }

  function paint(): void {
    const source = sourceEntries();
    const same =
      isDay ? sourceDate === target : sourceDate === target && sourceMeal === targetMeal;
    form.innerHTML = `
      ${
        isDay
          ? ''
          : `<p class="section-label">From</p>
             ${dateField('Day', sourceDate, 'repeat-from')}
             ${mealChips(sourceMeal, 'data-source-meal')}
             <p class="section-label">To</p>
             ${dateField('Day', target, 'repeat-to')}
             ${mealChips(targetMeal, 'data-target-meal')}`
      }
      ${isDay ? `<div class="repeat-dates">${dateField('From day', sourceDate, 'repeat-from')}<div class="repeat-date-arrow" aria-hidden="true">${icon('arrow', 16)}</div>${dateField('To day', target, 'repeat-to')}</div>` : ''}
      <div id="repeat-preview">${preview()}</div>
      ${
        source.length
          ? `<div class="plate-save">
               <input class="field__input field__input--text" id="plate-name" type="text" maxlength="60" value="${escapeHtml(isDay ? `${dayLabel(sourceDate)} plate` : `${MEAL_LABEL[sourceMeal]} usual`)}" aria-label="Plate name" />
               <button class="btn btn--ghost" type="button" id="save-plate">${icon('star', 16)} Save as plate</button>
             </div>`
          : ''
      }`;

    foot.innerHTML = `<button class="btn btn--primary btn--block" type="button" id="repeat-copy" ${
      !source.length || same ? 'disabled' : ''
    }>${actionLabel(source.length)}</button>`;

    form.querySelector('#repeat-from')?.addEventListener('change', (event) => {
      const value = (event.target as HTMLInputElement).value;
      if (!value) return;
      sourceDate = value > today ? today : value;
      paint();
    });
    form.querySelector('#repeat-to')?.addEventListener('change', (event) => {
      const value = (event.target as HTMLInputElement).value;
      if (!value) return;
      target = value > today ? today : value;
      paint();
    });
    form.querySelectorAll<HTMLButtonElement>('[data-source-meal]').forEach((button) => {
      button.addEventListener('click', () => {
        sourceMeal = button.dataset.sourceMeal as Meal;
        paint();
      });
    });
    form.querySelectorAll<HTMLButtonElement>('[data-target-meal]').forEach((button) => {
      button.addEventListener('click', () => {
        targetMeal = button.dataset.targetMeal as Meal;
        paint();
      });
    });

    form.querySelector('#save-plate')?.addEventListener('click', () => {
      const nameInput = form.querySelector<HTMLInputElement>('#plate-name');
      const plate = savePlate(nameInput?.value ?? '', sourceEntries());
      if (!plate) return;
      const button = form.querySelector<HTMLButtonElement>('#save-plate');
      if (button) {
        button.textContent = 'Saved';
        button.disabled = true;
      }
      toast(`“${plate.name}” saved · ${plate.items.length} ${plate.items.length === 1 ? 'item' : 'items'}`);
    });

    foot.querySelector('#repeat-copy')?.addEventListener('click', () => {
      const copied =
        isDay ? copyDay(sourceDate, target) : repeatMeal(sourceDate, target, sourceMeal, targetMeal);
      if (!copied.length) return;
      close();
      const label = isDay
        ? `${copied.length} ${copied.length === 1 ? 'entry' : 'entries'} copied`
        : `${copied.length} ${copied.length === 1 ? 'item' : 'items'} added to ${MEAL_LABEL[targetMeal].toLowerCase()}`;
      toast(label, {
        label: 'Undo',
        run: () => {
          removeEntries(copied.map((entry) => entry.id));
          toast('Copy undone');
        },
      });
    });
  }

  paint();
  panel.querySelector<HTMLInputElement>('#repeat-from')?.focus();
}
