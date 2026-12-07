import {
  ALLERGEN_IDS,
  ALLERGEN_LABEL,
  DIET_LABEL,
  isAllergenState,
  type AllergenId,
  type AllergenState,
  type DietClass,
  type ResolvedRestrictions,
  type StoredRestrictions,
} from '../../lib/coach/types';
import { escapeHtml } from '../../lib/format';
import {
  getState,
  rebuildRecipeRestrictions,
  recipeRebuildReportFor,
  setCoachOverride,
} from '../../lib/store';
import { confirmSheet, icon, openSheet, toast } from '../dom';

const DIET_OPTIONS: Array<{ value: DietClass; label: string }> = [
  { value: 'unknown', label: 'Not checked' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'pescatarian', label: 'Pescatarian' },
  { value: 'omnivore', label: 'Omnivore' },
];

const ALLERGEN_OPTIONS: Array<{ value: AllergenState; label: string }> = [
  { value: 'unknown', label: 'Not checked' },
  { value: 'free', label: 'Free' },
  { value: 'may-contain', label: 'May contain' },
  { value: 'contains', label: 'Contains' },
];

function optionMarkup(
  options: Array<{ value: string; label: string }>,
  selected: string
): string {
  return options
    .map(
      (option) =>
        `<option value="${option.value}" ${option.value === selected ? 'selected' : ''}>${option.label}</option>`
    )
    .join('');
}

function tagSummary(tags: ResolvedRestrictions): string {
  const diet =
    tags.diet === 'omnivore'
      ? 'Omnivore'
      : tags.diet === 'unknown'
        ? 'Diet not checked'
        : DIET_LABEL[tags.diet];
  const contains = ALLERGEN_IDS.filter((id) => tags.allergens[id] === 'contains').map(
    (id) => ALLERGEN_LABEL[id]
  );
  const may = ALLERGEN_IDS.filter((id) => tags.allergens[id] === 'may-contain').map(
    (id) => ALLERGEN_LABEL[id]
  );
  const bits = [diet];
  if (contains.length) bits.push(`contains ${contains.join(', ')}`);
  if (may.length) bits.push(`may contain ${may.join(', ')}`);
  if (!contains.length && !may.length) bits.push('no allergens flagged');
  return bits.join(' · ');
}

function tagEditor(foodId: string, name: string, tags: ResolvedRestrictions): string {
  const hasOverride = Boolean(getState().settings.coach.overrides[foodId]);
  return `<details class="trust-tag" data-tag-id="${escapeHtml(foodId)}">
    <summary>Tag ${escapeHtml(name)}</summary>
    <form class="trust-tag__form" data-tag-form="${escapeHtml(foodId)}">
      <label class="field field--wide">
        <span class="field__label">Diet class</span>
        <select class="field__input" name="diet">
          ${optionMarkup(DIET_OPTIONS, tags.diet)}
        </select>
      </label>
      <p class="section-label">Allergens</p>
      <div class="trust-tag__grid">
        ${ALLERGEN_IDS.map(
          (allergen) => `<label class="field">
            <span class="field__label">${ALLERGEN_LABEL[allergen]}</span>
            <select class="field__input" name="${allergen}">
              ${optionMarkup(ALLERGEN_OPTIONS, tags.allergens[allergen])}
            </select>
          </label>`
        ).join('')}
      </div>
      <p class="fine fine--dim">Only add what you know. “Not checked” stays unknown and keeps this recipe out of “What fits?” until every ingredient is checked. A saved tag applies to this food everywhere on this device.</p>
      <div class="row row--end">
        ${hasOverride ? `<button class="btn btn--ghost btn--sm" type="button" data-tag-clear="${escapeHtml(foodId)}">Clear my tags</button>` : ''}
        <button class="btn btn--primary btn--sm" type="submit">Save tags</button>
      </div>
    </form>
  </details>`;
}

/**
 * The explicit legacy-recipe rebuild flow. It shows every ingredient through
 * the fail-closed resolver, lets the user tag an unknown food locally, and
 * only then confirms the recipe for “What fits?”.
 */
export function openRecipeTrustSheet(recipeId: string, onClose?: () => void): void {
  const { panel } = openSheet({
    label: 'Recipe coach check',
    className: 'sheet--coach',
    onClose,
  });

  // A tag save replaces the sheet body. Preserve the open editor and the
  // scroll position so a multi-ingredient check can continue where it was.
  let openTagId: string | null = null;
  let scrollTop = 0;

  function paint(): void {
    const currentBody = panel.querySelector<HTMLElement>('.sheet__body');
    if (currentBody) scrollTop = currentBody.scrollTop;
    const report = recipeRebuildReportFor(recipeId);
    if (!report) {
      panel.innerHTML = `
        <header class="sheet__head">
          <div class="sheet__headtext"><h2 class="sheet__title">Recipe not found</h2></div>
          <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
        </header>
        <div class="sheet__body"><p class="sheet__copy">This recipe was removed. Close this panel to continue.</p></div>`;
      return;
    }

    const unresolved = report.unresolved.length;
    const checked = report.listConfirmed && report.tagsComplete;
    const listConfirmedOnly = report.listConfirmed && !report.tagsComplete;
    const hasMissing = report.ingredients.some((item) => !item.exists);
    panel.innerHTML = `
      <header class="sheet__head">
        <div class="sheet__headtext">
          <h2 class="sheet__title">Coach check</h2>
          <p class="sheet__sub">${escapeHtml(report.name)}</p>
        </div>
        <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
      </header>
      <div class="sheet__body coach-setup">
        ${
          checked
            ? `<div class="coach-safety coach-safety--note">
                 <b>Ingredients checked</b>
                 <p>“What fits?” can use this recipe when every ingredient passes your active rules. Confirming never changes your target.</p>
               </div>`
            : hasMissing
              ? `<div class="coach-safety coach-safety--warn">
                   <b>Ingredient no longer exists</b>
                   <p>One or more ingredients were removed from your foods. A missing ingredient cannot be tagged. Close this check and edit the recipe to remove it, then check again.</p>
                 </div>`
              : listConfirmedOnly
                ? `<div class="coach-safety coach-safety--note">
                     <b>Ingredient list confirmed</b>
                     <p>The list is confirmed, but some ingredients still have no tags. Tag them below; the recipe stays out of “What fits?” until every one is checked.</p>
                   </div>`
                : report.tagsComplete
                  ? `<p class="sheet__copy">Every ingredient is checked. Confirm the list once to use this recipe in “What fits?”. Nothing changes until you confirm.</p>`
                  : `<p class="sheet__copy">Not all of this recipe’s ingredients are checked, so it is hidden from “What fits?”. Review each ingredient and tag anything the app does not know. Nothing changes until you confirm.</p>`
        }

        <p class="section-label">Ingredients · ${report.ingredients.length}</p>
        <ul class="trust-list">
          ${report.ingredients
            .map(
              (item) => `<li class="trust-row ${item.known ? 'is-known' : 'is-unknown'}">
                <div class="trust-row__main">
                  <span class="trust-row__name">${escapeHtml(item.name)}</span>
                  <span class="trust-row__meta">${
                    item.known
                      ? escapeHtml(tagSummary(item.tags))
                      : escapeHtml(item.missing.join(' · '))
                  }</span>
                  ${
                    item.conflicts.length
                      ? `<span class="trust-row__conflict">Still excluded by your rules: ${escapeHtml(
                          item.conflicts.join(' · ')
                        )}</span>`
                      : ''
                  }
                </div>
                ${
                  item.known
                    ? '<span class="trust-row__ok">Checked</span>'
                    : item.exists
                      ? tagEditor(item.foodId, item.name, item.tags)
                      : '<span class="trust-row__conflict">No longer in your foods. Edit the recipe to remove it.</span>'
                }
              </li>`
            )
            .join('')}
        </ul>

        ${
          checked
            ? `<button class="btn btn--primary btn--block" type="button" data-close>Done</button>`
            : hasMissing
              ? `<p class="fine fine--dim">A missing ingredient cannot be tagged. Close this check and edit the recipe, then confirm.</p>
                 <button class="btn btn--ghost btn--block" type="button" data-close>Close</button>`
              : listConfirmedOnly
                ? `<p class="fine fine--dim">${unresolved} ${unresolved === 1 ? 'ingredient still needs' : 'ingredients still need'} a tag decision. The recipe stays out of suggestions until every one is checked.</p>
                   <button class="btn btn--ghost btn--block" type="button" data-close>Close</button>`
                : `<button class="btn btn--primary btn--block" type="button" data-confirm ${report.canConfirm ? '' : 'disabled'}>Confirm ingredients</button>
                   <p class="fine fine--dim">${
                     unresolved
                       ? `${unresolved} ${unresolved === 1 ? 'ingredient still needs' : 'ingredients still need'} a tag decision. The recipe stays out of suggestions until every one is checked.`
                       : 'Every ingredient is checked. Confirming only unlocks coach use; it does not change your target.'
                   }</p>`
        }
        <p class="fine fine--dim">Tag decisions stay on this device. The recipe itself can still be logged, planned and exported as before.</p>
      </div>`;

    const body = panel.querySelector<HTMLElement>('.sheet__body');
    if (openTagId) {
      const open = [...panel.querySelectorAll<HTMLDetailsElement>('.trust-tag')].find(
        (element) => element.dataset.tagId === openTagId
      );
      if (open) {
        open.open = true;
        open.querySelector<HTMLSelectElement>('select')?.focus({ preventScroll: true });
      }
    }
    // Restore after the focus call so a focused select cannot scroll the body.
    if (body) body.scrollTop = scrollTop;

    panel.querySelectorAll<HTMLFormElement>('[data-tag-form]').forEach((form) => {
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const data = new FormData(form);
        const rawDiet = String(data.get('diet') ?? 'unknown');
        const diet =
          rawDiet === 'vegan' ||
          rawDiet === 'vegetarian' ||
          rawDiet === 'pescatarian' ||
          rawDiet === 'omnivore'
            ? rawDiet
            : 'unknown';
        const allergens: Partial<Record<AllergenId, AllergenState>> = {};
        for (const id of ALLERGEN_IDS) {
          const state = String(data.get(id) ?? 'unknown');
          if (isAllergenState(state) && state !== 'unknown') allergens[id] = state;
        }
        const tags: StoredRestrictions = {};
        if (diet !== 'unknown') tags.diet = diet;
        if (Object.keys(allergens).length) tags.allergens = allergens;
        if (!tags.diet && !tags.allergens) {
          toast('Choose a tag, or clear the local tags');
          return;
        }
        openTagId = form.dataset.tagForm ?? '';
        setCoachOverride(openTagId, tags);
        toast('Tags saved for this food');
        paint();
      });
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-tag-clear]').forEach((button) => {
      button.addEventListener('click', async () => {
        const foodId = button.dataset.tagClear ?? '';
        const confirmed = await confirmSheet({
          title: 'Clear local tags?',
          body: 'This removes the tags you added for this food everywhere on this device. The recipe may return to “not checked”.',
          confirm: 'Clear tags',
          danger: true,
        });
        if (!confirmed) return;
        openTagId = foodId;
        setCoachOverride(foodId, null);
        toast('Local tags cleared');
        paint();
      });
    });
    panel.querySelector('[data-confirm]')?.addEventListener('click', () => {
      const outcome = rebuildRecipeRestrictions(recipeId);
      if (!outcome) {
        toast('Recipe not found');
        return;
      }
      if (!outcome.ok) {
        toast('Tag every ingredient first');
        paint();
        return;
      }
      toast('Recipe checked for the coach');
      paint();
    });
  }

  paint();
}
