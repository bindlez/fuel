import type { Food } from '../../data/foods';
import {
  ALLERGEN_IDS,
  ALLERGEN_LABEL,
  type AllergenId,
  type DietClass,
  type StoredRestrictions,
} from '../../lib/coach/types';
import { escapeHtml, kcal as fmtKcal } from '../../lib/format';
import { scaleFood } from '../../lib/nutrition';
import {
  addCustomFood,
  getState,
  removeCustomFood,
  updateCustomFood,
} from '../../lib/store';
import { confirmSheet, icon, must, openSheet, toast } from '../dom';

interface Draft {
  name: string;
  sl: string;
  sg: number;
  kcal: number;
  p: number;
  c: number;
  f: number;
  fiber: number;
  sugar: number;
  satFat: number;
  sodium: number;
  restrictionDiet: DietClass;
  allergenFree: boolean;
  allergens: AllergenId[];
}

function draftFromFood(food?: Food): Draft {
  if (!food) {
    return {
      name: '',
      sl: '1 serving',
      sg: 100,
      kcal: 0,
      p: 0,
      c: 0,
      f: 0,
      fiber: 0,
      sugar: 0,
      satFat: 0,
      sodium: 0,
      restrictionDiet: 'unknown',
      allergenFree: false,
      allergens: [],
    };
  }
  const factor = food.sg / 100;
  const scale = (value: number | undefined): number =>
    value === undefined ? 0 : Math.round(value * factor * 10) / 10;
  const allergens = ALLERGEN_IDS.filter(
    (allergen) => food.restrictions?.allergens?.[allergen] === 'contains'
  );
  return {
    name: food.name,
    sl: food.sl,
    sg: food.sg,
    kcal: Math.round(food.kcal * factor * 10) / 10,
    p: Math.round(food.p * factor * 10) / 10,
    c: Math.round(food.c * factor * 10) / 10,
    f: Math.round(food.f * factor * 10) / 10,
    fiber: Math.round(food.fiber * factor * 10) / 10,
    sugar: scale(food.sugar),
    satFat: scale(food.satFat),
    sodium: scale(food.sodium),
    restrictionDiet: food.restrictions?.diet ?? 'unknown',
    allergenFree:
      Boolean(food.restrictions) &&
      ALLERGEN_IDS.every((allergen) => {
        const state = food.restrictions?.allergens?.[allergen];
        return state === 'free' || state === 'contains';
      }),
    allergens,
  };
}

export function openFoodsSheet(): void {
  let editing: Food | null = null;
  let mode: 'list' | 'form' = 'list';
  let dirty = false;
  const { panel } = openSheet({
    label: 'My foods',
    className: 'sheet--foods',
    beforeClose: () => {
      if (mode !== 'form' || !dirty) return true;
      return confirmSheet({
        title: 'Discard this food?',
        body: 'The label details you entered will be lost.',
        confirm: 'Discard food',
        danger: true,
      });
    },
  });

  function paint(): void {
    if (mode === 'form') {
      paintForm();
      return;
    }
    const foods = getState().customFoods;
    panel.innerHTML = `
      <header class="sheet__head">
        <div class="sheet__headtext"><h2 class="sheet__title">My foods</h2><p class="sheet__sub">${foods.length} ${foods.length === 1 ? 'food' : 'foods'} · searchable in every meal</p></div>
        <div class="sheet__headactions">
          <button class="btn btn--ghost btn--sm" type="button" id="new-food">${icon('plus', 15)} New</button>
          <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
        </div>
      </header>
      <div class="sheet__body">
        ${foods.length
          ? `<ul class="food-manage">${foods
              .map(
                (food) => `<li class="food-manage__row">
                  <div class="food-manage__main">
                    <span class="food-manage__name">${escapeHtml(food.name)}</span>
                    <span class="food-manage__meta">${escapeHtml(food.sl)} · ${fmtKcal(scaleFood(food, food.sg).kcal)} kcal</span>
                  </div>
                  <button class="iconbtn iconbtn--sm" type="button" data-edit-food="${escapeHtml(food.id)}" aria-label="Edit ${escapeHtml(food.name)}">${icon('edit', 15)}</button>
                  <button class="iconbtn iconbtn--danger iconbtn--sm" type="button" data-delete-food="${escapeHtml(food.id)}" aria-label="Delete ${escapeHtml(food.name)}">${icon('trash', 15)}</button>
                </li>`
              )
              .join('')}</ul>`
          : `<div class="empty empty--tight"><p class="empty__title">No custom foods yet</p><p class="empty__body">Add a label once and it becomes searchable offline with your own serving size.</p><button class="btn btn--primary" type="button" id="new-food-empty">${icon('plus', 16)} Create a food</button></div>`}
        <p class="fine fine--dim">Nutrition is entered per serving. Fuel converts it to the per-100 g values used by the diary, so portions stay consistent.</p>
      </div>`;

    panel.querySelectorAll<HTMLButtonElement>('[data-edit-food]').forEach((button) => {
      button.addEventListener('click', () => {
        editing = foods.find((food) => food.id === button.dataset.editFood) ?? null;
        mode = 'form';
        paint();
      });
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-delete-food]').forEach((button) => {
      button.addEventListener('click', async () => {
        const food = foods.find((item) => item.id === button.dataset.deleteFood);
        if (!food) return;
        const usedBy = getState().recipes.filter((recipe) =>
          recipe.ingredients.some((ingredient) => ingredient.foodId === food.id)
        ).length;
        if (usedBy) {
          toast(`Used by ${usedBy} ${usedBy === 1 ? 'recipe' : 'recipes'} — edit the recipe first`);
          return;
        }
        const ok = await confirmSheet({
          title: 'Delete this food?',
          body: `${escapeHtml(food.name)} will be removed from your custom foods. Logged entries keep their nutrition.`,
          confirm: 'Delete food',
          danger: true,
        });
        if (!ok) return;
        const result = removeCustomFood(food.id);
        if (!result.ok && result.usedBy) {
          toast(`Used by ${result.usedBy} ${result.usedBy === 1 ? 'recipe' : 'recipes'} — edit the recipe first`);
          return;
        }
        if (!result.ok) return;
        toast(`${food.name} removed`);
        paint();
      });
    });
    panel.querySelector('#new-food')?.addEventListener('click', () => {
      editing = null;
      mode = 'form';
      paint();
    });
    panel.querySelector('#new-food-empty')?.addEventListener('click', () => {
      editing = null;
      mode = 'form';
      paint();
    });
  }

  function paintForm(): void {
    dirty = false;
    const draft = draftFromFood(editing ?? undefined);
    panel.innerHTML = `
      <header class="sheet__head">
        <div class="sheet__headtext"><h2 class="sheet__title">${editing ? 'Edit food' : 'New food'}</h2><p class="sheet__sub">Enter the label exactly as it reads</p></div>
        <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
      </header>
      <div class="sheet__body">
        <form id="food-form" class="food-form" novalidate>
          <label class="field field--wide"><span class="field__label">Name</span><input class="field__input field__input--text" name="name" type="text" maxlength="80" value="${escapeHtml(draft.name)}" placeholder="Greek yogurt, my brand" required /></label>
          <div class="pf__grid pf__grid--tight">
            <label class="field"><span class="field__label">Serving label</span><input class="field__input field__input--text" name="sl" type="text" maxlength="40" value="${escapeHtml(draft.sl)}" placeholder="1 tub" /></label>
            <label class="field"><span class="field__label">Serving grams</span><input class="field__input" name="sg" type="number" inputmode="decimal" min="1" max="5000" step="1" value="${draft.sg}" /></label>
          </div>
          <p class="section-label">Per serving</p>
          <div class="pf__grid pf__grid--tight">
            <label class="field"><span class="field__label">Calories</span><input class="field__input" name="kcal" type="number" inputmode="numeric" min="0" max="10000" step="1" value="${draft.kcal}" /></label>
            <label class="field"><span class="field__label">Protein g</span><input class="field__input" name="p" type="number" inputmode="decimal" min="0" max="1000" step="0.1" value="${draft.p}" /></label>
            <label class="field"><span class="field__label">Carbs g</span><input class="field__input" name="c" type="number" inputmode="decimal" min="0" max="1000" step="0.1" value="${draft.c}" /></label>
            <label class="field"><span class="field__label">Fat g</span><input class="field__input" name="f" type="number" inputmode="decimal" min="0" max="1000" step="0.1" value="${draft.f}" /></label>
            <label class="field"><span class="field__label">Fibre g</span><input class="field__input" name="fiber" type="number" inputmode="decimal" min="0" max="1000" step="0.1" value="${draft.fiber}" /></label>
          </div>
          <p class="section-label">Optional, if the label shows them</p>
          <div class="pf__grid pf__grid--tight">
            <label class="field"><span class="field__label">Sugars g</span><input class="field__input" name="sugar" type="number" inputmode="decimal" min="0" max="1000" step="0.1" value="${draft.sugar || ''}" placeholder="—" /></label>
            <label class="field"><span class="field__label">Sat fat g</span><input class="field__input" name="satFat" type="number" inputmode="decimal" min="0" max="1000" step="0.1" value="${draft.satFat || ''}" placeholder="—" /></label>
            <label class="field"><span class="field__label">Sodium mg</span><input class="field__input" name="sodium" type="number" inputmode="numeric" min="0" max="100000" step="1" value="${draft.sodium || ''}" placeholder="—" /></label>
          </div>
          <p class="section-label">Restriction tags</p>
          <p class="fine fine--dim">Optional. A custom food without tags is treated as unknown and will not be suggested when a rule applies. Tag what the label confirms; Fuel never guesses.</p>
          <label class="field field--wide"><span class="field__label">Diet class</span>
            <select class="field__input" name="restrictionDiet">
              <option value="unknown" ${draft.restrictionDiet === 'unknown' ? 'selected' : ''}>Not checked</option>
              <option value="vegan" ${draft.restrictionDiet === 'vegan' ? 'selected' : ''}>Vegan</option>
              <option value="vegetarian" ${draft.restrictionDiet === 'vegetarian' ? 'selected' : ''}>Vegetarian</option>
              <option value="pescatarian" ${draft.restrictionDiet === 'pescatarian' ? 'selected' : ''}>Pescatarian</option>
              <option value="omnivore" ${draft.restrictionDiet === 'omnivore' ? 'selected' : ''}>Omnivore</option>
            </select>
          </label>
          <label class="check"><input type="checkbox" name="allergenFree" ${draft.allergenFree ? 'checked' : ''} /> The label confirms no allergens except the ones ticked below</label>
          <div class="coach-allergens">
            ${ALLERGEN_IDS.map(
              (allergen) => `<label class="check"><input type="checkbox" name="allergen" value="${allergen}" ${draft.allergens.includes(allergen) ? 'checked' : ''} /> ${ALLERGEN_LABEL[allergen]}</label>`
            ).join('')}
          </div>
          <p class="fine fine--dim">Leave these blank when the label does not show them; Fuel then leaves them out of totals instead of counting a false zero. Values are saved on this device only, and a custom food can still be used in recipes.</p>
          <div class="row row--end">
            <button class="btn btn--ghost" type="button" id="cancel-food">Cancel</button>
            <button class="btn btn--primary" type="submit">${editing ? 'Save changes' : 'Create food'}</button>
          </div>
        </form>
      </div>`;

    const form = must<HTMLFormElement>(panel, '#food-form');
    form.addEventListener('input', () => {
      dirty = true;
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const name = String(data.get('name') ?? '').trim();
      const rawSg = Number(data.get('sg'));
      if (!name || !Number.isFinite(rawSg) || rawSg <= 0) {
        toast('Add a name and serving grams');
        return;
      }
      // Clamp once and use the same serving size for the label and the
      // per-100 g conversion, so a 9,999 g typo cannot produce mismatched data.
      const sg = Math.min(5_000, rawSg);
      const factor = 100 / sg;
      const rawDiet = String(data.get('restrictionDiet') ?? 'unknown');
      const diet: DietClass = ['unknown', 'vegan', 'vegetarian', 'pescatarian', 'omnivore'].includes(
        rawDiet
      )
        ? (rawDiet as DietClass)
        : 'unknown';
      const allergenFree = data.get('allergenFree') === 'on';
      const contains = new Set(
        data
          .getAll('allergen')
          .filter((value): value is AllergenId =>
            (ALLERGEN_IDS as readonly string[]).includes(String(value))
          )
      );
      let restrictions: StoredRestrictions | undefined;
      if (diet !== 'unknown' || allergenFree || contains.size > 0) {
        const allergens: NonNullable<StoredRestrictions['allergens']> = {};
        for (const allergen of ALLERGEN_IDS) {
          allergens[allergen] = contains.has(allergen)
            ? 'contains'
            : allergenFree
              ? 'free'
              : 'unknown';
        }
        restrictions = { diet, allergens };
      }
      const input = {
        name,
        sl: String(data.get('sl') ?? '').trim() || `${Math.round(sg)} g`,
        sg,
        kcal: Math.max(0, Number(data.get('kcal')) || 0) * factor,
        p: Math.max(0, Number(data.get('p')) || 0) * factor,
        c: Math.max(0, Number(data.get('c')) || 0) * factor,
        f: Math.max(0, Number(data.get('f')) || 0) * factor,
        fiber: Math.max(0, Number(data.get('fiber')) || 0) * factor,
        sugar: Math.max(0, Number(data.get('sugar')) || 0) * factor,
        satFat: Math.max(0, Number(data.get('satFat')) || 0) * factor,
        sodium: Math.max(0, Number(data.get('sodium')) || 0) * factor,
        restrictions,
      };
      const saved = editing ? updateCustomFood(editing.id, input) : addCustomFood(input);
      if (!saved) {
        toast('That food could not be saved');
        return;
      }
      toast(editing ? 'Food updated' : 'Food created');
      dirty = false;
      editing = null;
      mode = 'list';
      paint();
    });
    panel.querySelector('#cancel-food')?.addEventListener('click', () => {
      dirty = false;
      editing = null;
      mode = 'list';
      paint();
    });
    const nameInput = panel.querySelector<HTMLInputElement>('input[name="name"]');
    if (nameInput) requestAnimationFrame(() => nameInput.focus());
  }

  paint();
}

