import { EXERCISES, EXERCISE_BY_ID, type Exercise } from '../../data/exercises';
import { dayLabel, todayKey } from '../../lib/date';
import { escapeHtml } from '../../lib/format';
import { addStrengthSession, type StrengthExercise, type StrengthSession } from '../../lib/store';
import { lastRestSeconds, startRest } from '../../lib/rest';
import { confirmSheet, icon, must, openSheet, toast } from '../dom';

function blankExercise(exercise: Exercise): StrengthExercise {
  return {
    id: exercise.id,
    name: exercise.name,
    sets: [{ reps: 8, kg: 0 }],
  };
}

export function openStrengthSheet(options?: { date?: string; from?: StrengthSession }): void {
  const initial = options?.from;
  // A repeat is a fresh session today, not an edit of the workout being copied.
  let date = options?.date ?? todayKey();
  const exercises: StrengthExercise[] = initial
    ? initial.exercises.map((exercise) => ({
        id: exercise.id,
        name: exercise.name,
        sets: exercise.sets.map((set) => ({ ...set })),
      }))
    : [];
  let name = initial ? `${initial.name} copy`.slice(0, 80) : 'Strength session';
  let minutes = initial?.minutes ?? 45;
  let dirty = false;

  const { panel, close } = openSheet({
    label: 'Log strength workout',
    className: 'sheet--strength',
    beforeClose: () => {
      if (!dirty) return true;
      return confirmSheet({
        title: 'Discard this workout?',
        body: 'Sets you have entered will be lost.',
        confirm: 'Discard workout',
        danger: true,
      });
    },
  });
  panel.innerHTML = `
    <header class="sheet__head">
      <div class="sheet__headtext">
        <h2 class="sheet__title">${initial ? 'Repeat workout' : 'Log strength'}</h2>
        <p class="sheet__sub"><span id="session-day">${dayLabel(date)}</span> · sets, reps and load</p>
      </div>
      <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
    </header>
    <div class="sheet__body">
      <form id="strength-form" novalidate>
        <div class="pf__grid pf__grid--tight">
          <label class="field field--wide"><span class="field__label">Session name</span><input class="field__input field__input--text" id="session-name" type="text" maxlength="60" value="${escapeHtml(name)}" /></label>
          <label class="field"><span class="field__label">Date</span><input class="field__input" id="session-date" type="date" value="${date}" max="${todayKey()}" /></label>
          <label class="field"><span class="field__label">Minutes</span><input class="field__input" id="session-minutes" type="number" inputmode="numeric" min="1" max="600" step="1" value="${minutes}" /></label>
        </div>

        <p class="section-label">Exercises</p>
        <div id="exercise-list" class="strength-list"></div>

        <div class="strength-add">
          <select class="field__input" id="exercise-select" aria-label="Choose an exercise">
            ${EXERCISES.map((exercise) => `<option value="${exercise.id}">${escapeHtml(exercise.name)} · ${exercise.group}</option>`).join('')}
          </select>
          <button class="btn btn--ghost" type="button" id="add-exercise">${icon('plus', 16)} Add</button>
        </div>
      </form>
    </div>
    <footer class="sheet__foot">
      <button class="btn btn--primary btn--block" type="button" id="save-session">Save workout</button>
    </footer>`;

  const form = must<HTMLFormElement>(panel, '#strength-form');
  const list = must<HTMLElement>(panel, '#exercise-list');
  const select = must<HTMLSelectElement>(panel, '#exercise-select');
  const nameInput = must<HTMLInputElement>(panel, '#session-name');
  const dateInput = must<HTMLInputElement>(panel, '#session-date');
  const minutesInput = must<HTMLInputElement>(panel, '#session-minutes');

  function paintList(): void {
    if (!exercises.length) {
      list.innerHTML = `<div class="empty empty--tight"><p class="empty__body">Add your first exercise. One set is enough to start.</p></div>`;
      return;
    }
    list.innerHTML = exercises
      .map(
        (exercise, exerciseIndex) => `
        <section class="strength-block">
          <div class="strength-block__head">
            <div>
              <h3 class="strength-block__title">${escapeHtml(exercise.name)}</h3>
              <span class="strength-block__meta">${exercise.sets.length} ${exercise.sets.length === 1 ? 'set' : 'sets'}</span>
            </div>
            <button class="iconbtn iconbtn--danger iconbtn--sm" type="button" data-remove-ex="${exerciseIndex}" aria-label="Remove ${escapeHtml(exercise.name)}">${icon('trash', 15)}</button>
          </div>
          <div class="strength-sets">
            <div class="strength-sets__labels"><span>Set</span><span>kg</span><span>reps</span><span></span><span></span></div>
            ${exercise.sets
              .map(
                (set, setIndex) => `
                <div class="strength-set">
                  <span class="strength-set__n">${setIndex + 1}</span>
                  <input class="strength-set__input" type="number" inputmode="decimal" min="0" max="1000" step="0.5" value="${set.kg}" data-ex="${exerciseIndex}" data-set="${setIndex}" data-field="kg" aria-label="${escapeHtml(exercise.name)} set ${setIndex + 1} kilograms" />
                  <input class="strength-set__input" type="number" inputmode="numeric" min="0" max="1000" step="1" value="${set.reps}" data-ex="${exerciseIndex}" data-set="${setIndex}" data-field="reps" aria-label="${escapeHtml(exercise.name)} set ${setIndex + 1} reps" />
                  <button class="iconbtn iconbtn--sm" type="button" data-rest-set="${exerciseIndex}:${setIndex}" aria-label="Start rest after ${escapeHtml(exercise.name)} set ${setIndex + 1}" title="Start rest">${icon('timer', 14)}</button>
                  <button class="iconbtn iconbtn--sm" type="button" data-remove-set="${exerciseIndex}:${setIndex}" aria-label="Remove set ${setIndex + 1}">${icon('minus', 14)}</button>
                </div>`
              )
              .join('')}
          </div>
          <button class="linkbtn strength-block__add" type="button" data-add-set="${exerciseIndex}">${icon('plus', 14)} Add set</button>
        </section>`
      )
      .join('');
  }

  list.addEventListener('input', (event) => {
    const input = (event.target as HTMLElement).closest<HTMLInputElement>('[data-field]');
    if (!input) return;
    const exercise = exercises[Number(input.dataset.ex)];
    const set = exercise?.sets[Number(input.dataset.set)];
    if (!set) return;
    const value = Number(input.value);
    if (!Number.isFinite(value) || value < 0) return;
    dirty = true;
    if (input.dataset.field === 'kg') set.kg = Math.min(1_000, Math.round(value * 10) / 10);
    else set.reps = Math.min(1_000, Math.round(value));
  });

  list.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const restSet = target.closest<HTMLButtonElement>('[data-rest-set]');
    if (restSet) {
      const [exerciseIndex, setIndex] = String(restSet.dataset.restSet).split(':').map(Number);
      const exercise = exercises[exerciseIndex];
      if (!exercise) return;
      const seconds = lastRestSeconds();
      startRest(seconds, `${exercise.name} · set ${setIndex + 1}`);
      toast(`Rest started · ${seconds}s after ${exercise.name}`);
      return;
    }
    const removeEx = target.closest<HTMLButtonElement>('[data-remove-ex]');
    if (removeEx) {
      exercises.splice(Number(removeEx.dataset.removeEx), 1);
      dirty = true;
      paintList();
      return;
    }
    const removeSet = target.closest<HTMLButtonElement>('[data-remove-set]');
    if (removeSet) {
      const [exerciseIndex, setIndex] = String(removeSet.dataset.removeSet).split(':').map(Number);
      const exercise = exercises[exerciseIndex];
      if (!exercise) return;
      exercise.sets.splice(setIndex, 1);
      if (!exercise.sets.length) exercises.splice(exerciseIndex, 1);
      dirty = true;
      paintList();
      return;
    }
    const addSet = target.closest<HTMLButtonElement>('[data-add-set]');
    if (addSet) {
      const exercise = exercises[Number(addSet.dataset.addSet)];
      if (!exercise) return;
      const last = exercise.sets[exercise.sets.length - 1];
      exercise.sets.push(last ? { ...last } : { reps: 8, kg: 0 });
      dirty = true;
      paintList();
    }
  });

  panel.querySelector('#add-exercise')?.addEventListener('click', () => {
    const exercise = EXERCISE_BY_ID.get(select.value);
    if (!exercise) return;
    const existing = exercises.find((item) => item.id === exercise.id);
    if (existing) {
      const last = existing.sets[existing.sets.length - 1];
      existing.sets.push(last ? { ...last } : { reps: 8, kg: 0 });
      toast(`${exercise.name} · set added`);
    } else {
      exercises.push(blankExercise(exercise));
    }
    dirty = true;
    paintList();
    panel.querySelector('.sheet__body')?.scrollTo({ top: panel.querySelector('.sheet__body')?.scrollHeight ?? 0, behavior: 'smooth' });
  });

  nameInput.addEventListener('input', () => {
    name = nameInput.value.slice(0, 80);
    dirty = true;
  });
  dateInput.addEventListener('change', () => {
    if (!dateInput.value) return;
    date = dateInput.value;
    dirty = true;
    const day = panel.querySelector<HTMLElement>('#session-day');
    if (day) day.textContent = dayLabel(date);
  });
  minutesInput.addEventListener('input', () => {
    const value = Number(minutesInput.value);
    if (Number.isFinite(value) && value > 0) {
      minutes = value;
      dirty = true;
    }
  });

  panel.querySelector('#save-session')?.addEventListener('click', () => {
    const cleaned = exercises
      .map((exercise) => ({
        ...exercise,
        sets: exercise.sets.filter((set) => set.reps > 0),
      }))
      .filter((exercise) => exercise.sets.length);
    if (!cleaned.length) {
      toast('Add at least one set with reps');
      return;
    }
    const saved = addStrengthSession({ date, name, minutes, exercises: cleaned });
    if (!saved) {
      toast('Add at least one set with reps');
      return;
    }
    toast(`${saved.name} saved · ${saved.exercises.length} ${saved.exercises.length === 1 ? 'exercise' : 'exercises'}`);
    close();
  });

  form.addEventListener('submit', (event) => event.preventDefault());
  paintList();
  if (!initial) nameInput.select();
}