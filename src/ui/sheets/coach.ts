import {
  ALLERGEN_IDS,
  ALLERGEN_LABEL,
  DIET_IDS,
  DIET_LABEL,
  type AllergenId,
  type DietId,
} from '../../lib/coach/types';
import {
  coachSafety,
  getState,
  saveCoachSetup,
  setCoachStatus,
} from '../../lib/store';
import { escapeHtml } from '../../lib/format';
import { icon, openSheet, toast } from '../dom';

/**
 * Restriction setup. The sheet deliberately keeps the mental model small:
 * choose a diet and allergens, mark a medical caution if it applies, and turn
 * the coach on. The safety gate decides whether it can actually run.
 */
export function openCoachSetupSheet(): void {
  const initial = getState().settings.coach;
  let diet: DietId | 'none' = initial.restrictions.diet;
  let allergens = new Set<AllergenId>(initial.restrictions.allergens);
  let medicalCaution = initial.medicalCaution;

  const { panel, close } = openSheet({
    label: 'Food coach setup',
    className: 'sheet--coach',
  });

  function paint(): void {
    const state = getState();
    const status = state.settings.coach.status;
    const safety = coachSafety();
    const active = status === 'active';
    const paused = status === 'paused';
    const selected = allergens.size;

    panel.innerHTML = `
      <header class="sheet__head">
        <div class="sheet__headtext">
          <h2 class="sheet__title">Food coach</h2>
          <p class="sheet__sub">Suggestions, never a target change</p>
        </div>
        <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
      </header>
      <div class="sheet__body coach-setup">
        <p class="sheet__copy">Tell Fuel what must be excluded. “What fits?” then offers up to three realistic servings that fit the calories left and pass every rule. It is not medical advice and it never changes your target.</p>

        <p class="section-label">Diet</p>
        <div class="chips chips--wrap" role="group" aria-label="Diet rule">
          <button class="chip ${diet === 'none' ? 'is-on' : ''}" type="button" data-coach-diet="none" aria-pressed="${diet === 'none'}">No diet rule</button>
          ${DIET_IDS.map(
            (option) =>
              `<button class="chip ${diet === option ? 'is-on' : ''}" type="button" data-coach-diet="${option}" aria-pressed="${diet === option}">${DIET_LABEL[option]}</button>`
          ).join('')}
        </div>

        <p class="section-label">Allergens to exclude</p>
        <div class="chips chips--wrap" role="group" aria-label="Allergens to exclude">
          ${ALLERGEN_IDS.map(
            (allergen) =>
              `<button class="chip ${allergens.has(allergen) ? 'is-on' : ''}" type="button" data-coach-allergen="${allergen}" aria-pressed="${allergens.has(allergen)}">${ALLERGEN_LABEL[allergen]}</button>`
          ).join('')}
        </div>
        <p class="fine fine--dim">${selected ? `${selected} ${selected === 1 ? 'allergen' : 'allergens'} selected.` : 'No allergens selected.'} Unknown and “may contain” foods are always excluded when a rule applies.</p>

        <label class="pref coach-setup__caution">
          <span><b>Medical caution</b><small>I have a medical condition, am pregnant, or have a history of disordered eating.</small></span>
          <input type="checkbox" data-coach-medical ${medicalCaution ? 'checked' : ''} />
        </label>

        ${
          safety.blocks.length
            ? `<div class="coach-safety coach-safety--block" role="alert">
                 <b>Coach cannot turn on</b>
                 <ul>${safety.blocks.map((finding) => `<li>${escapeHtml(finding.message)}</li>`).join('')}</ul>
               </div>`
            : ''
        }
        ${
          safety.cautions.length
            ? `<div class="coach-safety coach-safety--note">
                 <b>Maintenance-only</b>
                 <ul>${safety.cautions.map((finding) => `<li>${escapeHtml(finding.message)}</li>`).join('')}</ul>
               </div>`
            : ''
        }

        <div class="coach-setup__actions">
          <button class="btn btn--primary" type="button" data-coach-save>${active ? 'Save changes' : paused ? 'Save and resume' : status === 'blocked' ? 'Save and re-check' : 'Turn on coach'}</button>
          ${active ? `<button class="btn btn--ghost" type="button" data-coach-pause>Pause</button>` : ''}
          ${status !== 'unset' ? `<button class="btn btn--ghost btn--danger-text" type="button" data-coach-off>Turn off</button>` : ''}
        </div>
        <p class="fine fine--dim">Status: ${status === 'unset' ? 'not set up' : status}. Restrictions stay on this device. A blocked coach never shows suggestions.</p>
      </div>`;

    panel.querySelectorAll<HTMLButtonElement>('[data-coach-diet]').forEach((button) => {
      button.addEventListener('click', () => {
        const value = button.dataset.coachDiet;
        diet = value === 'none' ? 'none' : (value as DietId);
        paint();
      });
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-coach-allergen]').forEach((button) => {
      button.addEventListener('click', () => {
        const allergen = button.dataset.coachAllergen as AllergenId;
        if (allergens.has(allergen)) allergens.delete(allergen);
        else allergens.add(allergen);
        paint();
      });
    });
    panel.querySelector<HTMLInputElement>('[data-coach-medical]')?.addEventListener('change', (event) => {
      medicalCaution = (event.target as HTMLInputElement).checked;
      paint();
    });
    panel.querySelector('[data-coach-save]')?.addEventListener('click', () => {
      const result = saveCoachSetup({
        restrictions: { diet, allergens: [...allergens] },
        medicalCaution,
        activate: true,
      });
      if (!result.allowed) {
        paint();
        return;
      }
      close();
      toast('Food coach on');
    });
    panel.querySelector('[data-coach-pause]')?.addEventListener('click', () => {
      setCoachStatus('paused');
      close();
      toast('Food coach paused');
    });
    panel.querySelector('[data-coach-off]')?.addEventListener('click', () => {
      setCoachStatus('unset');
      close();
      toast('Food coach off');
    });
  }

  paint();
}
