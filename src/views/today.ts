import { addDays, dayLabel, longDate, todayKey } from '../lib/date';
import {
  escapeHtml,
  kcal as fmtKcal,
  grams as fmtG,
  kg as fmtKg,
  kgToLb,
  pct,
  formatPortion,
} from '../lib/format';
import {
  MEALS,
  MEAL_LABEL,
  addWorkout,
  burnedFor,
  entriesForMeal,
  getState,
  latestWeight,
  loadSampleDay,
  removeEntry,
  removeWorkout,
  restoreEntry,
  targets,
  totalsFor,
  weeklyWeightChange,
  workoutsFor,
} from '../lib/store';
import { icon, toast } from '../ui/dom';
import { openActivitySheet } from '../ui/sheets/activity';
import { openFoodSheet } from '../ui/sheets/food';
import { openWeightSheet } from '../ui/sheets/weight';

const RING_R = 56;
const RING_C = 2 * Math.PI * RING_R;

function ringMarkup(progress: number, over: boolean, remaining: number): string {
  const offset = RING_C * (1 - Math.min(1, progress));
  return `
    <div class="ring ${over ? 'ring--over' : ''}">
      <svg class="ring__svg" viewBox="0 0 128 128" role="img" aria-label="${Math.round(progress * 100)}% of today's budget">
        <circle class="ring__track" cx="64" cy="64" r="${RING_R}"></circle>
        <circle class="ring__fill" cx="64" cy="64" r="${RING_R}" stroke-dasharray="${RING_C.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" transform="rotate(-90 64 64)"></circle>
      </svg>
      <div class="ring__center">
        <b>${fmtKcal(Math.abs(remaining))}</b>
        <span>${over ? 'over' : 'kcal left'}</span>
      </div>
    </div>`;
}

export function renderToday(host: HTMLElement, date: string, go: (date: string) => void): void {
  const state = getState();
  const target = targets();
  const totals = totalsFor(date);
  const burned = burnedFor(date);
  const budget = target.kcal + burned;
  const remaining = budget - totals.kcal;
  const over = remaining < 0;
  const progress = budget > 0 ? totals.kcal / budget : 0;
  const today = todayKey();
  const entryCount = MEALS.reduce((count, meal) => count + entriesForMeal(date, meal).length, 0);
  const workouts = workoutsFor(date);
  const weight = latestWeight();
  const weeklyChange = weeklyWeightChange();
  const imperial = state.settings.profile.units === 'imperial';
  const weightValue = weight ? weight.kg : state.settings.profile.weightKg;
  const isPast = date < today;
  const subline = longDate(date);

  host.innerHTML = `
    <header class="head head--today">
      <div class="datebar">
        <button class="iconbtn" type="button" data-prev aria-label="Previous day">${icon('left')}</button>
        <div class="datebar__mid">
          <span class="datebar__label">${escapeHtml(dayLabel(date))}</span>
          <span class="datebar__sub">${escapeHtml(subline)}</span>
          <input class="datebar__input" type="date" value="${date}" max="${today}" aria-label="Choose a date" />
        </div>
        <button class="iconbtn" type="button" data-next aria-label="Next day" ${date >= today ? 'disabled' : ''}>${icon('right')}</button>
      </div>
    </header>

    <section class="hero" aria-label="Energy budget">
      ${ringMarkup(progress, over, remaining)}
      <div class="hero__side">
        <div class="hero__stats">
          <div class="stat"><span class="stat__k">Food</span><span class="stat__v">${fmtKcal(totals.kcal)}</span></div>
          <div class="stat"><span class="stat__k">Target</span><span class="stat__v">${fmtKcal(target.kcal)}</span></div>
          <div class="stat"><span class="stat__k">Training</span><span class="stat__v">${fmtKcal(burned)}</span></div>
        </div>
        <p class="hero__note">Target + training − food</p>
        <div class="macros">
          <div class="macro macro--p">
            <div class="macro__top"><span>Protein</span><b>${fmtG(totals.p)}<i>/${target.protein} g</i></b></div>
            <div class="macro__bar"><i style="width:${pct(totals.p, target.protein)}%"></i></div>
          </div>
          <div class="macro macro--c">
            <div class="macro__top"><span>Carbs</span><b>${fmtG(totals.c)}<i>/${target.carbs} g</i></b></div>
            <div class="macro__bar"><i style="width:${pct(totals.c, target.carbs)}%"></i></div>
          </div>
          <div class="macro macro--f">
            <div class="macro__top"><span>Fat</span><b>${fmtG(totals.f)}<i>/${target.fat} g</i></b></div>
            <div class="macro__bar"><i style="width:${pct(totals.f, target.fat)}%"></i></div>
          </div>
          <div class="macro macro--fiber">
            <div class="macro__top"><span>Fibre</span><b>${fmtG(totals.fiber)}<i>/${target.fiber} g</i></b></div>
            <div class="macro__bar"><i style="width:${pct(totals.fiber, target.fiber)}%"></i></div>
          </div>
        </div>
      </div>
    </section>

    ${
      entryCount === 0 && workouts.length === 0
        ? `<div class="notice">
             <p class="notice__title">${isPast ? 'Nothing logged this day.' : 'A blank day is a clean slate.'}</p>
             <p class="notice__body">Search the local food database, or quick add a label in seconds.</p>
             <div class="row row--wrap">
               <button class="btn btn--primary" type="button" data-log>${icon('plus', 16)} Log food</button>
               <button class="btn btn--ghost" type="button" data-sample>Load a sample day</button>
             </div>
           </div>`
        : ''
    }

    <section class="card card--meals" aria-label="Meals">
      ${MEALS.map((meal) => {
        const items = entriesForMeal(date, meal);
        const mealKcal = items.reduce((sum, item) => sum + item.kcal, 0);
        return `
          <div class="meal">
            <div class="meal__head">
              <h2 class="meal__title">${MEAL_LABEL[meal]}</h2>
              <span class="meal__total">${items.length ? `${fmtKcal(mealKcal)} kcal` : ''}</span>
              <button class="iconbtn meal__add" type="button" data-add="${meal}" aria-label="Add to ${MEAL_LABEL[meal]}">${icon('plus', 18)}</button>
            </div>
            ${
              items.length
                ? `<ul class="items">${items
                    .map(
                      (item) => `
                  <li class="item">
                    <button class="item__main" type="button" data-edit="${escapeHtml(item.id)}">
                      <span class="item__name">${escapeHtml(item.name)}</span>
                      <span class="item__sub">${item.grams ? formatPortion(item.grams, state.settings.profile.units) : 'quick entry'} · ${fmtG(item.p)} P</span>
                    </button>
                    <span class="item__kcal">${fmtKcal(item.kcal)}</span>
                    <button class="item__del" type="button" data-del="${escapeHtml(item.id)}" aria-label="Remove ${escapeHtml(item.name)}">${icon('close', 15)}</button>
                  </li>`
                    )
                    .join('')}</ul>`
                : `<button class="meal__empty" type="button" data-add="${meal}">Add ${MEAL_LABEL[meal].toLowerCase()}</button>`
            }
          </div>`;
      }).join('')}
    </section>

    <div class="stack">
      <section class="card" aria-label="Training">
        <div class="card__head">
          <h2 class="card__title">${icon('activity', 16)} Training</h2>
          <span class="card__meta">${fmtKcal(burned)} kcal</span>
        </div>
        ${
          workouts.length
            ? `<ul class="items">${workouts
                .map(
                  (workout) => `
              <li class="item">
                <div class="item__main item__main--static">
                  <span class="item__name">${escapeHtml(workout.name)}</span>
                  <span class="item__sub">${workout.minutes} min</span>
                </div>
                <span class="item__kcal">${fmtKcal(workout.kcal)}</span>
                <button class="item__del" type="button" data-del-workout="${escapeHtml(workout.id)}" aria-label="Remove ${escapeHtml(workout.name)}">${icon('close', 15)}</button>
              </li>`
                )
                .join('')}</ul>`
            : ''
        }
        <button class="btn btn--ghost btn--block" type="button" data-add-workout>${icon('plus', 16)} Add activity</button>
      </section>

      <section class="card" aria-label="Weight">
        <div class="card__head">
          <h2 class="card__title">${icon('scale', 16)} Weight</h2>
          <span class="card__meta">${
            weeklyChange === null
              ? 'No trend yet'
              : `${weeklyChange > 0 ? '+' : '−'}${
                  imperial
                    ? `${kgToLb(Math.abs(weeklyChange)).toFixed(1)} lb`
                    : `${fmtKg(Math.abs(weeklyChange))} kg`
                } / week`
          }</span>
        </div>
        <div class="weight-now">
          <b>${imperial ? kgToLb(weightValue).toFixed(1) : fmtKg(weightValue)}</b>
          <span>${imperial ? 'lb' : 'kg'}</span>
        </div>
        <p class="fine">${weight ? `Last logged ${escapeHtml(dayLabel(weight.date).toLowerCase())}` : 'Log your weight to start a trend line.'}</p>
        <button class="btn btn--ghost btn--block" type="button" data-add-weight>${icon('plus', 16)} Log weight</button>
      </section>
    </div>`;

  const query = <T extends Element>(selector: string) => host.querySelector<T>(selector);

  query('[data-prev]')?.addEventListener('click', () => go(addDays(date, -1)));
  query('[data-next]')?.addEventListener('click', () => {
    if (date < today) go(addDays(date, 1));
  });
  query<HTMLInputElement>('.datebar__input')?.addEventListener('change', (event) => {
    const value = (event.target as HTMLInputElement).value;
    if (!value) return;
    go(value > today ? today : value);
  });

  host.querySelectorAll<HTMLButtonElement>('[data-add]').forEach((button) => {
    button.addEventListener('click', () => {
      openFoodSheet({ date, meal: button.dataset.add as (typeof MEALS)[number] });
    });
  });

  query('[data-log]')?.addEventListener('click', () => {
    openFoodSheet({ date, meal: 'breakfast' });
  });

  query('[data-sample]')?.addEventListener('click', () => {
    loadSampleDay(date);
    toast('Sample day loaded — clear it in Settings → Data.');
  });

  host.querySelectorAll<HTMLButtonElement>('[data-edit]').forEach((button) => {
    button.addEventListener('click', () => {
      const entry = getState().entries.find((item) => item.id === button.dataset.edit);
      if (entry) openFoodSheet({ date, meal: entry.meal, entry });
    });
  });

  host.querySelectorAll<HTMLButtonElement>('[data-del]').forEach((button) => {
    button.addEventListener('click', () => {
      const id = button.dataset.del ?? '';
      const entry = getState().entries.find((item) => item.id === id);
      if (!entry) return;
      removeEntry(id);
      toast(`${entry.name} removed`, {
        label: 'Undo',
        run: () => {
          restoreEntry(entry);
          toast('Restored');
        },
      });
    });
  });

  query('[data-add-workout]')?.addEventListener('click', () => openActivitySheet({ date }));

  host.querySelectorAll<HTMLButtonElement>('[data-del-workout]').forEach((button) => {
    button.addEventListener('click', () => {
      const id = button.dataset.delWorkout ?? '';
      const workout = getState().workouts.find((item) => item.id === id);
      if (!workout) return;
      removeWorkout(id);
      toast(`${workout.name} removed`, {
        label: 'Undo',
        run: () => {
          addWorkout({
            date: workout.date,
            name: workout.name,
            minutes: workout.minutes,
            kcal: workout.kcal,
          });
          toast('Restored');
        },
      });
    });
  });

  query('[data-add-weight]')?.addEventListener('click', () => openWeightSheet({ date }));
}
