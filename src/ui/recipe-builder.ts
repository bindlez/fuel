import type { Food } from '../data/foods';
import {
  escapeHtml,
  kcal as fmtKcal,
  grams as fmtG,
  clamp,
  formatPortion,
  GRAMS_PER_OZ,
} from '../lib/format';
import { recordSearch } from '../lib/perf';
import { scaleFood } from '../lib/nutrition';
import { recipeFood, recipeNutrition, type RecipeIngredient } from '../lib/recipes';
import {
  addRecipe,
  findFood,
  foodIndex,
  recentFoods,
  recipeById,
  recipeCoachStatus,
  updateRecipe,
  usageBoosts,
} from '../lib/store';
import { searchFoods } from '../lib/search';
import { confirmSheet, icon, must, toast } from './dom';
import { openRecipeTrustSheet } from './sheets/recipeTrust';

type Draft = { name: string; servings: number; ingredients: RecipeIngredient[] };

export interface RecipeBuilderHost {
  /** The food sheet's body: the builder owns its contents while open. */
  body: HTMLElement;
  units: 'metric' | 'imperial';
  /** The sheet is editing a logged entry, where recipes do not belong. */
  editing: boolean;
  /** Switch the sheet chrome into recipe mode before the form paints. */
  onOpen: (existing: boolean) => void;
  /** Restore search chrome after a cancel. */
  onClose: () => void;
  /** Hand the saved recipe food back so the host can select it and repaint. */
  onSaved: (food: Food | null, wasEditing: boolean) => void;
}

export interface RecipeBuilder {
  open: (recipeId?: string) => void;
  isOpen: () => boolean;
  /** False means the user chose to keep editing. */
  canDiscard: () => Promise<boolean>;
}

/**
 * The inline recipe builder. It knows nothing about the food sheet's search,
 * quick-add, entry editing or footer: the host supplies the body and chrome
 * callbacks, and the builder owns the draft and its form.
 */
export function createRecipeBuilder(host: RecipeBuilderHost): RecipeBuilder {
  const body = host.body;
  const units = host.units;
  const imperial = units === 'imperial';

  let draft: Draft | null = null;
  let editingRecipeId: string | null = null;
  let query = '';
  let dirty = false;

  /** Ingredients resolve to foods and custom foods, never to another recipe. */
  const ingredientLookup = (id: string): Food | undefined => {
    const food = findFood(id);
    return food && food.cat !== 'recipes' ? food : undefined;
  };

  function open(recipeId?: string): void {
    if (host.editing) return;
    const existing = recipeId ? recipeById(recipeId) : undefined;
    editingRecipeId = existing?.id ?? null;
    draft = existing
      ? {
          name: existing.name,
          servings: existing.servings,
          ingredients: existing.ingredients.map((item) => ({ ...item })),
        }
      : { name: '', servings: 4, ingredients: [] };
    query = '';
    dirty = false;
    host.onOpen(Boolean(existing));
    paintForm();
  }

  function isOpen(): boolean {
    return draft !== null;
  }

  async function canDiscard(): Promise<boolean> {
    if (!draft || !dirty) return true;
    return confirmSheet({
      title: 'Discard this recipe?',
      body: 'The name, ingredients or servings you changed will be lost.',
      confirm: 'Discard',
      danger: true,
    });
  }

  async function cancel(): Promise<void> {
    if (!(await canDiscard())) return;
    reset();
    host.onClose();
  }

  function reset(): void {
    draft = null;
    editingRecipeId = null;
    query = '';
    dirty = false;
  }

  function paintForm(): void {
    if (!draft) return;
    body.innerHTML = `
      <form class="recipe" id="recipe-form" novalidate>
        <div class="recipe__meta">
          <label class="field">
            <span class="field__label">Recipe name</span>
            <input class="field__input field__input--text" id="recipe-name" type="text" maxlength="80" autocomplete="off" placeholder="Chicken rice bowl" value="${escapeHtml(draft.name)}" />
          </label>
          <label class="field">
            <span class="field__label">Servings</span>
            <input class="field__input" id="recipe-servings" type="number" inputmode="numeric" min="1" max="100" step="1" value="${draft.servings}" />
          </label>
        </div>

        <div id="recipe-list"></div>

        <div id="recipe-coach"></div>

        <div class="recipe__find">
          <label class="field">
            <span class="field__label">Add an ingredient</span>
            <input class="field__input field__input--text" id="recipe-find" type="search" autocomplete="off" spellcheck="false" placeholder="Search foods" />
          </label>
          <p class="section-label" id="recipe-choice-label">Recently logged</p>
          <ul class="results results--compact" id="recipe-results"></ul>
        </div>

        <div class="recipe__summary" id="recipe-summary"></div>

        <div class="recipe__actions">
          <button class="btn btn--ghost" type="button" id="recipe-cancel">Cancel</button>
          <button class="btn btn--primary" type="submit" id="recipe-save" aria-keyshortcuts="Control+Enter Meta+Enter" disabled>${editingRecipeId ? 'Save changes' : 'Save recipe'}</button>
        </div>
      </form>`;

    const nameInput = must<HTMLInputElement>(body, '#recipe-name');
    const servingsInput = must<HTMLInputElement>(body, '#recipe-servings');
    const findInput = must<HTMLInputElement>(body, '#recipe-find');
    const form = must<HTMLFormElement>(body, '#recipe-form');

    nameInput.addEventListener('input', paintSummary);
    servingsInput.addEventListener('input', paintSummary);
    servingsInput.addEventListener('change', () => {
      if (draft) servingsInput.value = String(draft.servings);
    });
    // Enter moves from the recipe details to its ingredients instead of doing nothing.
    for (const field of [nameInput, servingsInput]) {
      field.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        findInput.focus();
      });
    }

    findInput.addEventListener('input', () => {
      query = findInput.value;
      paintChoices();
    });
    findInput.addEventListener('keydown', (event) => {
      // Enter adds the top hit; Ctrl/Cmd+Enter belongs to Save, never both.
      if (event.key !== 'Enter' || event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      const pool = query.trim()
        ? searchFoods(foodIndex(), query, usageBoosts(), 8)
        : recentFoods(6);
      const top = pool.find((food) => food.cat !== 'recipes');
      if (top) addIngredient(top);
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      save();
    });
    // Save from anywhere in the form without reaching for the button.
    form.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        save();
      }
    });
    // Any real edit makes the draft worth protecting. Searching is not an edit.
    form.addEventListener('input', (event) => {
      if ((event.target as HTMLElement | null)?.id === 'recipe-find') return;
      dirty = true;
    });
    body.querySelector('#recipe-cancel')?.addEventListener('click', () => {
      void cancel();
    });

    paintList();
    paintCoach();
    paintChoices();
    paintSummary();
    nameInput.focus();
  }

  /**
   * Coach trust belongs to the saved recipe. Keep the entry point here so a
   * legacy recipe is discoverable where it is edited, while the reset of the
   * rebuild flow lives in its own focused sheet.
   */
  function paintCoach(): void {
    const target = body.querySelector<HTMLElement>('#recipe-coach');
    if (!target) return;
    const existing = editingRecipeId ? recipeById(editingRecipeId) : null;
    if (!existing) {
      target.innerHTML = `<p class="fine fine--dim recipe__coach-note">New recipes are checked against their ingredients when saved. An untagged ingredient will need a local tag before “What fits?” can use the recipe.</p>`;
      return;
    }
    const status = recipeCoachStatus(existing.id);
    const checked = Boolean(status?.checked);
    const missing = status?.missing ?? 0;
    const missingFoods = status?.missingFoods ?? 0;
    const label = checked
      ? 'checked'
      : missingFoods
        ? 'needs edit'
        : status?.listConfirmed
          ? 'tags missing'
          : 'not checked';
    const detail = checked
      ? 'Every ingredient is checked. “What fits?” still applies your active rules.'
      : missingFoods
        ? `${missingFoods} ${missingFoods === 1 ? 'ingredient is' : 'ingredients are'} no longer in your foods. Edit the recipe to remove ${missingFoods === 1 ? 'it' : 'them'}, then check again.`
        : missing
          ? `${missing} ${missing === 1 ? 'ingredient still needs' : 'ingredients still need'} tags before “What fits?” can use this recipe.`
          : 'Hidden from “What fits?” until you confirm its ingredients.';
    target.innerHTML = `<div class="recipe-coach ${checked ? 'is-ok' : 'is-warn'}">
      <div class="recipe-coach__text">
        <b>Coach ${label}</b>
        <span>${detail}</span>
      </div>
      <button class="linkbtn" type="button" data-recipe-trust>Review ingredients</button>
    </div>`;
    target.querySelector('[data-recipe-trust]')?.addEventListener('click', () => {
      // Repaint on close so a confirmation made in the sheet is reflected here.
      openRecipeTrustSheet(existing.id, () => {
        paintCoach();
        // openSheet restores focus after onClose; one task later the freshly
        // painted coach control is the right place for keyboard focus. A
        // timeout is used rather than rAF because background tabs pause rAF.
        window.setTimeout(() => {
          body.querySelector<HTMLButtonElement>('[data-recipe-trust]')?.focus();
        }, 0);
      });
    });
  }

  function paintList(): void {
    const current = draft;
    const target = body.querySelector<HTMLElement>('#recipe-list');
    if (!current || !target) return;

    if (!current.ingredients.length) {
      target.innerHTML = `<p class="fine fine--dim recipe__hint">No ingredients yet. Search below — tapping a result adds its default serving.</p>`;
      return;
    }

    const factor = imperial ? GRAMS_PER_OZ : 1;
    const step = imperial ? '0.1' : '1';
    const min = imperial ? '0.1' : '1';
    const unit = imperial ? 'oz' : 'g';

    target.innerHTML = `<p class="section-label">Ingredients · ${current.ingredients.length}</p>
      <ul class="ingredients">${current.ingredients
        .map((item) => {
          const food = findFood(item.foodId);
          if (!food) {
            return `<li class="ingredient ingredient--missing">
              <span class="ingredient__name">Missing food<i>No longer in your foods — remove it to save</i></span>
              <button class="iconbtn iconbtn--sm iconbtn--danger" type="button" data-ing-del="${escapeHtml(item.foodId)}" aria-label="Remove missing ingredient">${icon('close', 16)}</button>
            </li>`;
          }
          const shown = imperial ? (item.grams / factor).toFixed(1) : String(Math.round(item.grams));
          const kcalValue = scaleFood(food, item.grams).kcal;
          return `<li class="ingredient">
            <span class="ingredient__name">${escapeHtml(food.name)}<i>${fmtKcal(kcalValue)} kcal</i></span>
            <label class="ingredient__field">
              <input type="number" inputmode="decimal" min="${min}" max="${imperial ? '176' : '5000'}" step="${step}" value="${shown}" data-ing="${escapeHtml(food.id)}" aria-label="${imperial ? 'Ounces' : 'Grams'} of ${escapeHtml(food.name)}" />
              <span>${unit}</span>
            </label>
            <button class="iconbtn iconbtn--sm iconbtn--danger" type="button" data-ing-del="${escapeHtml(food.id)}" aria-label="Remove ${escapeHtml(food.name)}">${icon('close', 16)}</button>
          </li>`;
        })
        .join('')}</ul>`;

    target.querySelectorAll<HTMLInputElement>('[data-ing]').forEach((field) => {
      field.addEventListener('input', () => {
        const raw = Number(field.value);
        const item = current.ingredients.find((entry) => entry.foodId === field.dataset.ing);
        if (!item || !Number.isFinite(raw) || raw <= 0) return;
        item.grams = clamp(raw * factor, 1, 5_000);
        // Keep the row's calorie label live without replacing the focused input.
        const label = field.closest('.ingredient')?.querySelector<HTMLElement>('.ingredient__name i');
        const food = findFood(field.dataset.ing);
        if (label && food) label.textContent = `${fmtKcal(scaleFood(food, item.grams).kcal)} kcal`;
        paintSummary();
      });
      field.addEventListener('change', () => {
        paintList();
        paintSummary();
      });
    });

    target.querySelectorAll<HTMLButtonElement>('[data-ing-del]').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.dataset.ingDel;
        dirty = true;
        current.ingredients = current.ingredients.filter((item) => item.foodId !== id);
        paintList();
        paintSummary();
      });
    });
  }

  function paintChoices(): void {
    const current = draft;
    const target = body.querySelector<HTMLElement>('#recipe-results');
    const label = body.querySelector<HTMLElement>('#recipe-choice-label');
    if (!current || !target || !label) return;

    const term = query.trim();
    const started = performance.now();
    const results = term
      ? searchFoods(foodIndex(), term, usageBoosts(), 8).filter((food) => food.cat !== 'recipes')
      : recentFoods(6).filter((food) => food.cat !== 'recipes');
    if (term) recordSearch(performance.now() - started);

    label.hidden = !results.length && !term;
    label.textContent = term ? 'Matches' : 'Recently logged';

    if (!results.length) {
      target.innerHTML = `<li class="choice choice--empty">${
        term ? 'No match. Try another word.' : 'Search above to add your first ingredient.'
      }</li>`;
      return;
    }

    target.innerHTML = results
      .map((food) => {
        const serving = scaleFood(food, food.sg);
        return `<li><button class="choice" type="button" data-ing-add="${escapeHtml(food.id)}">
          <span class="choice__main">
            <span class="choice__name">${escapeHtml(food.name)}</span>
            <span class="choice__meta">${escapeHtml(food.sl)} · ${formatPortion(food.sg, units)} · ${fmtKcal(serving.kcal)} kcal</span>
          </span>
          <span class="choice__plus">${icon('plus', 16)}</span>
        </button></li>`;
      })
      .join('');

    target.querySelectorAll<HTMLButtonElement>('[data-ing-add]').forEach((button) => {
      button.addEventListener('click', () => {
        const food = findFood(button.dataset.ingAdd);
        if (food) addIngredient(food);
      });
    });
  }

  function addIngredient(food: Food): void {
    if (!draft || food.cat === 'recipes') return;
    dirty = true;
    const amount = Math.max(1, Math.round(food.sg));
    const existing = draft.ingredients.find((item) => item.foodId === food.id);
    if (existing) existing.grams = Math.min(5_000, existing.grams + amount);
    else draft.ingredients.push({ foodId: food.id, grams: amount });

    query = '';
    const find = body.querySelector<HTMLInputElement>('#recipe-find');
    if (find) {
      find.value = '';
      find.focus();
    }
    paintList();
    paintChoices();
    paintSummary();
  }

  function paintSummary(): void {
    const current = draft;
    const summary = body.querySelector<HTMLElement>('#recipe-summary');
    const saveButton = body.querySelector<HTMLButtonElement>('#recipe-save');
    const nameInput = body.querySelector<HTMLInputElement>('#recipe-name');
    const servingsInput = body.querySelector<HTMLInputElement>('#recipe-servings');
    if (!current || !summary || !saveButton) return;

    current.name = nameInput?.value.trim() ?? '';
    const servingsRaw = Number(servingsInput?.value);
    current.servings = Number.isFinite(servingsRaw) ? clamp(Math.round(servingsRaw), 1, 100) : 1;
    const missing = current.ingredients.filter((item) => !ingredientLookup(item.foodId));
    saveButton.disabled = !current.name || current.ingredients.length === 0 || missing.length > 0;

    // Preview the exact derived food that Save will create, so the numbers here
    // and the numbers in the footer can never disagree.
    const draftRecipe = { ...current, id: 'recipe-draft', createdAt: 0 };
    const nutrition = recipeNutrition(draftRecipe, ingredientLookup);
    const food = recipeFood(draftRecipe, ingredientLookup);
    if (!nutrition || !food) {
      summary.innerHTML = missing.length
        ? `<span class="fine--warn">Remove the missing ${missing.length === 1 ? 'ingredient' : 'ingredients'} before saving.</span>`
        : `<span class="fine fine--dim">Add ingredients to see the nutrition per serving.</span>`;
      return;
    }
    const serving = scaleFood(food, food.sg);
    summary.innerHTML = `<b>${fmtKcal(serving.kcal)} kcal</b> <span>per serving</span>
      <p>${fmtG(serving.p)} P · ${fmtG(serving.c)} C · ${fmtG(serving.f)} F</p>
      <i>${fmtG(nutrition.grams)} g total · ${current.servings} ${current.servings === 1 ? 'serving' : 'servings'} · ${formatPortion(food.sg, units)} each</i>`;
  }

  function save(): void {
    const current = draft;
    if (!current) return;
    const nameInput = body.querySelector<HTMLInputElement>('#recipe-name');
    const servingsInput = body.querySelector<HTMLInputElement>('#recipe-servings');
    const name = nameInput?.value.trim() ?? '';
    if (!name) {
      nameInput?.focus();
      return;
    }
    if (!current.ingredients.length) {
      body.querySelector<HTMLInputElement>('#recipe-find')?.focus();
      return;
    }
    if (current.ingredients.some((item) => !ingredientLookup(item.foodId))) {
      toast('Remove the missing ingredient first');
      paintList();
      return;
    }

    const payload = {
      name,
      servings: Number(servingsInput?.value) || 1,
      ingredients: current.ingredients,
    };
    const wasEditing = Boolean(editingRecipeId);
    const recipe =
      wasEditing && editingRecipeId
        ? updateRecipe(editingRecipeId, payload)
        : addRecipe(payload);
    if (!recipe) {
      toast('Could not save this recipe');
      return;
    }

    const food = findFood(recipe.id) ?? null;
    const servings = recipe.servings;
    reset();
    host.onSaved(food, wasEditing);
    toast(
      wasEditing
        ? 'Recipe updated'
        : `Recipe saved · ${servings} ${servings === 1 ? 'serving' : 'servings'}`
    );
  }

  return { open, isOpen, canDiscard };
}
