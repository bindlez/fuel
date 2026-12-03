import { dayLabel } from '../../lib/date';
import { escapeHtml, kcal as fmtKcal } from '../../lib/format';
import {
  getState,
  logPlate,
  MEALS,
  MEAL_LABEL,
  platesSorted,
  removeEntries,
  removePlate,
  type Meal,
} from '../../lib/store';
import { confirmSheet, icon, openSheet, toast } from '../dom';

/**
 * Plates are named snapshots of a meal or day: no ingredient maths, no recipe
 * entry required. A plate logs the values it held when it was saved.
 */
export function openPlateSheet(options: { date: string; meal: Meal; sourceDate?: string }): void {
  const { panel, close } = openSheet({
    label: 'Plates',
    className: 'sheet--plate',
  });
  const date = options.date;
  const defaultMeal = options.meal;

  function paint(): void {
    const plates = platesSorted();
    panel.innerHTML = `
      <header class="sheet__head">
        <div class="sheet__headtext">
          <h2 class="sheet__title">Plates</h2>
          <p class="sheet__sub">${escapeHtml(dayLabel(date))} · saved combos, logged in one tap</p>
        </div>
        <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
      </header>
      <div class="sheet__body">
        ${
          plates.length
            ? `<ul class="plate-list">${plates
                .map((plate) => {
                  const kcal = plate.items.reduce((sum, item) => sum + item.kcal, 0);
                  return `<li class="plate" data-plate="${escapeHtml(plate.id)}">
                    <div class="plate__main">
                      <span class="plate__name">${escapeHtml(plate.name)}</span>
                      <span class="plate__meta">${plate.items.length} ${plate.items.length === 1 ? 'item' : 'items'} · ${fmtKcal(kcal)} kcal</span>
                    </div>
                    <select class="plate__meal" data-plate-meal="${escapeHtml(plate.id)}" aria-label="Meal for ${escapeHtml(plate.name)}">
                      ${MEALS.map(
                        (meal) =>
                          `<option value="${meal}" ${meal === defaultMeal ? 'selected' : ''}>${MEAL_LABEL[meal]}</option>`
                      ).join('')}
                    </select>
                    <button class="btn btn--primary btn--sm" type="button" data-plate-add="${escapeHtml(plate.id)}">Add</button>
                    <button class="iconbtn iconbtn--danger iconbtn--sm" type="button" data-plate-del="${escapeHtml(plate.id)}" aria-label="Delete ${escapeHtml(plate.name)}">${icon('trash', 15)}</button>
                  </li>`;
                })
                .join('')}</ul>`
            : `<div class="empty empty--tight">
                 <p class="empty__title">No plates yet</p>
                 <p class="empty__body">Save a meal from Repeat → “Save as plate”, then log the whole combo into any meal in one tap.</p>
               </div>`
        }
        <p class="fine fine--dim">A plate owns the nutrition it held when saved. Editing the original foods later will not reprice it.</p>
      </div>`;

    panel.querySelectorAll<HTMLButtonElement>('[data-plate-add]').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.dataset.plateAdd ?? '';
        const select = panel.querySelector<HTMLSelectElement>(`[data-plate-meal="${id}"]`);
        const meal = (select?.value as Meal) || defaultMeal;
        const entries = logPlate(id, date, meal);
        if (!entries.length) return;
        const kcal = entries.reduce((sum, entry) => sum + entry.kcal, 0);
        close();
        toast(`${entries.length} ${entries.length === 1 ? 'item' : 'items'} added to ${MEAL_LABEL[meal].toLowerCase()} · ${fmtKcal(kcal)} kcal`, {
          label: 'Undo',
          run: () => {
            removeEntries(entries.map((entry) => entry.id));
            toast('Plate removed');
          },
        });
      });
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-plate-del]').forEach((button) => {
      button.addEventListener('click', async () => {
        const plate = getState().plates.find((item) => item.id === button.dataset.plateDel);
        if (!plate) return;
        const ok = await confirmSheet({
          title: 'Delete this plate?',
          body: `“${escapeHtml(plate.name)}” will be removed. Meals already logged keep their nutrition.`,
          confirm: 'Delete plate',
          danger: true,
        });
        if (!ok) return;
        removePlate(plate.id);
        toast('Plate deleted');
        paint();
      });
    });
  }

  paint();
}

