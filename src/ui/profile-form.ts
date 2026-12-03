import {
  ACTIVITY_LABEL,
  ACTIVITY_FACTOR,
  GOAL_LABEL,
  bmi,
  bmiBand,
  bmr,
  tdee,
  type ActivityKey,
  type Goal,
  type Sex,
} from '../lib/nutrition';
import { getState, targets, updateProfile } from '../lib/store';
import { escapeHtml, kcal as fmtKcal, kg as fmtKg, kgToLb, lbToKg } from '../lib/format';

function unitValue(kgValue: number, units: 'metric' | 'imperial'): string {
  return units === 'imperial' ? (kgToLb(kgValue)).toFixed(1) : kgValue.toFixed(1);
}

/**
 * Renders editable profile fields into `host` and keeps the store in sync.
 * Numeric edits are silent so the form is never rebuilt while typing;
 * `onChange` lets the host refresh derived readouts.
 */
export function mountProfileForm(host: HTMLElement, onChange: () => void): void {
  const profile = getState().settings.profile;
  const imperial = profile.units === 'imperial';
  const heightCm = profile.heightCm;
  const feet = Math.floor(heightCm / 30.48);
  const inches = Math.round((heightCm - feet * 30.48) / 2.54);

  host.innerHTML = `
    <div class="pf">
      <div class="pf__units">
        <span class="field__label">Units</span>
        <div class="seg seg--sm" role="group" aria-label="Units">
          <button type="button" class="seg__btn ${imperial ? '' : 'is-on'}" data-units="metric">kg · cm</button>
          <button type="button" class="seg__btn ${imperial ? 'is-on' : ''}" data-units="imperial">lb · ft</button>
        </div>
      </div>

      <div class="pf__grid">
        <label class="field">
          <span class="field__label">Age</span>
          <span class="field__wrap"><input class="field__input" name="age" type="number" inputmode="numeric" min="13" max="100" step="1" value="${profile.age}" /><i class="field__unit">yr</i></span>
        </label>
        ${
          imperial
            ? `<label class="field">
                <span class="field__label">Height</span>
                <span class="field__pair">
                  <input class="field__input" name="feet" type="number" inputmode="numeric" min="3" max="8" step="1" value="${feet}" /><i class="field__unit">ft</i>
                  <input class="field__input" name="inches" type="number" inputmode="numeric" min="0" max="11" step="1" value="${inches}" /><i class="field__unit">in</i>
                </span>
              </label>`
            : `<label class="field">
                <span class="field__label">Height</span>
                <span class="field__wrap"><input class="field__input" name="height" type="number" inputmode="numeric" min="100" max="250" step="1" value="${heightCm}" /><i class="field__unit">cm</i></span>
              </label>`
        }
        <label class="field">
          <span class="field__label">Weight</span>
          <span class="field__wrap"><input class="field__input" name="weight" type="number" inputmode="decimal" min="30" max="400" step="0.1" value="${unitValue(profile.weightKg, profile.units)}" /><i class="field__unit">${imperial ? 'lb' : 'kg'}</i></span>
        </label>
        <label class="field">
          <span class="field__label">Goal weight</span>
          <span class="field__wrap"><input class="field__input" name="goal" type="number" inputmode="decimal" min="${imperial ? 66 : 30}" max="${imperial ? 880 : 400}" step="0.1" value="${profile.goalWeightKg !== undefined ? unitValue(profile.goalWeightKg, profile.units) : ''}" placeholder="optional" /><i class="field__unit">${imperial ? 'lb' : 'kg'}</i></span>
        </label>
      </div>

      <div class="pf__row">
        <span class="field__label">Sex</span>
        <div class="seg seg--sm" role="group" aria-label="Sex">
          <button type="button" class="seg__btn ${profile.sex === 'female' ? 'is-on' : ''}" data-sex="female">Female</button>
          <button type="button" class="seg__btn ${profile.sex === 'male' ? 'is-on' : ''}" data-sex="male">Male</button>
        </div>
      </div>

      <label class="field field--wide">
        <span class="field__label">Activity</span>
        <select class="field__select" name="activity">
          ${(Object.keys(ACTIVITY_LABEL) as ActivityKey[])
            .map(
              (key) =>
                `<option value="${key}" ${profile.activity === key ? 'selected' : ''}>${escapeHtml(ACTIVITY_LABEL[key])} (×${ACTIVITY_FACTOR[key].toFixed(2)})</option>`
            )
            .join('')}
        </select>
      </label>

      <div class="pf__row">
        <span class="field__label">Goal</span>
        <div class="seg seg--sm" role="group" aria-label="Goal">
          ${(Object.keys(GOAL_LABEL) as Goal[])
            .map(
              (goal) =>
                `<button type="button" class="seg__btn ${profile.goal === goal ? 'is-on' : ''}" data-goal="${goal}">${GOAL_LABEL[goal]}</button>`
            )
            .join('')}
        </div>
      </div>

      <div class="pf__rate" ${profile.goal === 'maintain' ? 'hidden' : ''}>
        <div class="pf__row pf__row--split">
          <span class="field__label">Rate</span>
          <output class="pf__rateout" id="rate-out">${profile.rateKgPerWeek.toFixed(2)} kg / week</output>
        </div>
        <input class="range" name="rate" type="range" min="0.1" max="1" step="0.05" value="${profile.rateKgPerWeek}" aria-label="Weekly rate" />
      </div>
    </div>`;

  const q = <T extends Element>(selector: string) => host.querySelector<T>(selector);

  q<HTMLInputElement>('input[name="age"]')?.addEventListener('input', (event) => {
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value) && value >= 13 && value <= 100) {
      updateProfile({ age: Math.round(value) }, true);
      onChange();
    }
  });

  if (imperial) {
    const commitHeight = () => {
      const ft = Number(q<HTMLInputElement>('input[name="feet"]')?.value ?? feet);
      const inch = Number(q<HTMLInputElement>('input[name="inches"]')?.value ?? inches);
      const cm = ft * 30.48 + inch * 2.54;
      if (cm >= 100 && cm <= 250) {
        updateProfile({ heightCm: Math.round(cm) }, true);
        onChange();
      }
    };
    q<HTMLInputElement>('input[name="feet"]')?.addEventListener('input', commitHeight);
    q<HTMLInputElement>('input[name="inches"]')?.addEventListener('input', commitHeight);
  } else {
    q<HTMLInputElement>('input[name="height"]')?.addEventListener('input', (event) => {
      const value = Number((event.target as HTMLInputElement).value);
      if (Number.isFinite(value) && value >= 100 && value <= 250) {
        updateProfile({ heightCm: Math.round(value) }, true);
        onChange();
      }
    });
  }

  q<HTMLInputElement>('input[name="weight"]')?.addEventListener('input', (event) => {
    const value = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(value) || value <= 0) return;
    const kgValue = imperial ? lbToKg(value) : value;
    if (kgValue >= 30 && kgValue <= 400) {
      updateProfile({ weightKg: Math.round(kgValue * 10) / 10 }, true);
      onChange();
    }
  });

  q<HTMLInputElement>('input[name="goal"]')?.addEventListener('input', (event) => {
    const raw = (event.target as HTMLInputElement).value.trim();
    if (!raw) {
      updateProfile({ goalWeightKg: undefined }, true);
      onChange();
      return;
    }
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) return;
    const kgValue = imperial ? lbToKg(value) : value;
    if (kgValue >= 30 && kgValue <= 400) {
      updateProfile({ goalWeightKg: Math.round(kgValue * 10) / 10 }, true);
      onChange();
    }
  });

  q<HTMLSelectElement>('select[name="activity"]')?.addEventListener('change', (event) => {
    updateProfile({ activity: (event.target as HTMLSelectElement).value as ActivityKey }, true);
    onChange();
  });

  host.querySelectorAll<HTMLButtonElement>('[data-sex]').forEach((button) => {
    button.addEventListener('click', () => {
      updateProfile({ sex: button.dataset.sex as Sex }, true);
      host.querySelectorAll('[data-sex]').forEach((other) => other.classList.toggle('is-on', other === button));
      onChange();
    });
  });

  host.querySelectorAll<HTMLButtonElement>('[data-goal]').forEach((button) => {
    button.addEventListener('click', () => {
      const goal = button.dataset.goal as Goal;
      updateProfile({ goal }, true);
      host.querySelectorAll('[data-goal]').forEach((other) => other.classList.toggle('is-on', other === button));
      const rate = q<HTMLElement>('.pf__rate');
      if (rate) rate.hidden = goal === 'maintain';
      onChange();
    });
  });

  q<HTMLInputElement>('input[name="rate"]')?.addEventListener('input', (event) => {
    const value = Number((event.target as HTMLInputElement).value);
    updateProfile({ rateKgPerWeek: Math.round(value * 100) / 100 }, true);
    const output = q<HTMLOutputElement>('#rate-out');
    if (output) output.textContent = `${value.toFixed(2)} kg / week`;
    onChange();
  });

  host.querySelectorAll<HTMLButtonElement>('[data-units]').forEach((button) => {
    button.addEventListener('click', () => {
      const units = button.dataset.units as 'metric' | 'imperial';
      if (units === getState().settings.profile.units) return;
      updateProfile({ units }, true);
      mountProfileForm(host, onChange);
      onChange();
    });
  });
}

/** Read-only summary of the current energy and macro targets. */
export function targetsMarkup(): string {
  const t = targets();
  const profile = getState().settings.profile;
  const netCarbs = getState().settings.habits.netCarbs;
  const bmiValue = bmi(profile);
  const rateLine =
    profile.goal === 'maintain'
      ? 'at maintenance'
      : `${profile.rateKgPerWeek.toFixed(2)} kg / week`;

  return `
    <div class="target-preview">
      <div class="target-preview__main">
        <b>${fmtKcal(t.kcal)}</b>
        <span>kcal per day</span>
      </div>
      <dl class="target-preview__list">
        <div><dt>Protein</dt><dd>${t.protein} g</dd></div>
        <div><dt>${netCarbs ? 'Net carbs' : 'Carbs'}</dt><dd>${netCarbs ? Math.max(0, t.carbs - t.fiber) : t.carbs} g</dd></div>
        <div><dt>Fat</dt><dd>${t.fat} g</dd></div>
        <div><dt>Fibre</dt><dd>${t.fiber} g</dd></div>
      </dl>
      <p class="fine">
        Resting ${fmtKcal(bmr(profile))} · maintenance ${fmtKcal(tdee(profile))} kcal · ${rateLine}
        · BMI ${fmtKg(bmiValue)} (${bmiBand(bmiValue)})
      </p>
      <p class="fine fine--dim">
        Mifflin–St Jeor, ${ACTIVITY_LABEL[profile.activity].split(' — ')[0].toLowerCase()} activity,
        protein ${profile.goal === 'lose' ? '2.0' : '1.8'} g/kg, fat ≥ 0.7 g/kg${netCarbs ? ', carbs net of fibre' : ''}.
      </p>
    </div>`;
}

