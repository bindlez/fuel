import {
  CATEGORY_LABEL,
  type Food,
  type FoodCategory,
  CATEGORIES,
} from '../../data/foods';
import {
  escapeHtml,
  kcal as fmtKcal,
  grams as fmtG,
  clamp,
  formatPortion,
  GRAMS_PER_OZ,
} from '../../lib/format';
import { recordLog, recordSearch } from '../../lib/perf';
import { scaleFood, scaleSnapshot } from '../../lib/nutrition';
import {
  addEntryFromFood,
  addQuickEntry,
  allFoods,
  findFood,
  foodIndex,
  getState,
  isFavorite,
  MEAL_LABEL,
  MEALS,
  favoriteFoods,
  recentFoods,
  recipesAsFoods,
  removeEntry,
  removeRecipe,
  targets,
  toggleFavorite,
  totalsFor,
  updateEntry,
  usageBoosts,
  type Entry,
  type Meal,
} from '../../lib/store';
import { searchFoods } from '../../lib/search';
import { dayLabel } from '../../lib/date';
import { confirmSheet, icon, must, openSheet, toast } from '../dom';
import { createRecipeBuilder, type RecipeBuilder } from '../recipe-builder';

export function openFoodSheet(options: { date: string; meal: Meal; entry?: Entry }): void {
  const date = options.date;
  const units = getState().settings.profile.units;
  const imperial = units === 'imperial';
  const editing: Entry | null = options.entry ?? null;
  const editingFood = editing ? findFood(editing.foodId) ?? null : null;

  let meal: Meal = editing?.meal ?? options.meal;
  let query = '';
  let category: FoodCategory | null = null;
  let selected: Food | null = editingFood;
  let gramsValue = editing?.grams ?? editingFood?.sg ?? 100;
  let quickOpen = false;
  let builder: RecipeBuilder | null = null;

  const { panel, close, dialog } = openSheet({
    label: editing ? 'Edit food entry' : 'Log food',
    className: 'sheet--food',
    beforeClose: () => builder?.canDiscard() ?? true,
  });

  panel.innerHTML = `
    <header class="sheet__head">
      <div class="sheet__headtext">
        <h2 class="sheet__title" id="sheet-title">${editing ? 'Edit entry' : 'Log food'}</h2>
        <p class="sheet__sub" id="sheet-sub"></p>
      </div>
      <div class="sheet__headactions">
        ${editing ? '' : '<button class="btn btn--ghost btn--sm" type="button" id="quick-start">Quick add</button>'}
        <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
      </div>
    </header>
    <div class="sheet__bar" id="sheet-bar">
      <div class="chips" id="meal-chips" role="group" aria-label="Meal"></div>
      <div class="search" id="search-row">
        ${icon('search')}
        <input class="search__input" id="food-query" type="search" inputmode="search" autocomplete="off" spellcheck="false" placeholder="Search ${allFoods().length} foods" aria-label="Search foods" />
        <button class="search__clear" id="search-clear" type="button" aria-label="Clear search" hidden>${icon('close', 15)}</button>
      </div>
    </div>
    <div class="sheet__body" id="sheet-body"></div>
    <footer class="sheet__foot" id="sheet-foot" hidden></footer>`;

  const titleEl = must<HTMLElement>(panel, '#sheet-title');
  const sub = must<HTMLElement>(panel, '#sheet-sub');
  const bar = must<HTMLElement>(panel, '#sheet-bar');
  const quickStart = panel.querySelector<HTMLButtonElement>('#quick-start');
  const mealChips = must<HTMLElement>(panel, '#meal-chips');
  const searchRow = must<HTMLElement>(panel, '#search-row');
  const input = must<HTMLInputElement>(panel, '#food-query');
  const clearButton = must<HTMLButtonElement>(panel, '#search-clear');
  const body = must<HTMLElement>(panel, '#sheet-body');
  const foot = must<HTMLElement>(panel, '#sheet-foot');

  builder = createRecipeBuilder({
    body,
    units,
    editing: Boolean(editing),
    onOpen: enterRecipeChrome,
    onClose: exitRecipeChrome,
    onSaved: recipeSaved,
  });

  function paintSub(): void {
    const logged = totalsFor(date).kcal;
    sub.textContent = `${dayLabel(date)} · ${fmtKcal(logged)} kcal logged · target ${fmtKcal(targets().kcal)}`;
  }

  function paintMeals(): void {
    mealChips.innerHTML = MEALS.map(
      (option) =>
        `<button class="chip ${option === meal ? 'is-on' : ''}" type="button" data-meal="${option}">${MEAL_LABEL[option]}</button>`
    ).join('');
    mealChips.querySelectorAll<HTMLButtonElement>('[data-meal]').forEach((button) => {
      button.addEventListener('click', () => {
        meal = button.dataset.meal as Meal;
        paintMeals();
        paintFooter();
      });
    });
  }

  function resultRow(food: Food): string {
    const serving = scaleFood(food, food.sg);
    return `
      <li class="result ${selected?.id === food.id ? 'is-on' : ''}">
        <button class="result__main" type="button" data-pick="${escapeHtml(food.id)}">
          <span class="result__name">${escapeHtml(food.name)}</span>
          <span class="result__meta">${escapeHtml(food.sl)} · ${formatPortion(food.sg, units)} · ${serving.p} P</span>
        </button>
        <span class="result__kcal">${fmtKcal(serving.kcal)}<small>kcal</small></span>
        <button class="result__add" type="button" data-add="${escapeHtml(food.id)}" aria-label="Add ${escapeHtml(food.name)}">${icon('plus', 18)}</button>
      </li>`;
  }

  /** Recipe rows swap the one-tap add for management, so a recipe is logged via the footer. */
  function recipeRow(food: Food): string {
    const serving = scaleFood(food, food.sg);
    return `
      <li class="result ${selected?.id === food.id ? 'is-on' : ''}">
        <button class="result__main" type="button" data-pick="${escapeHtml(food.id)}">
          <span class="result__name">${escapeHtml(food.name)}</span>
          <span class="result__meta">${escapeHtml(food.sl)} · ${formatPortion(food.sg, units)} · ${serving.p} P</span>
        </button>
        <span class="result__kcal">${fmtKcal(serving.kcal)}<small>kcal</small></span>
        <button class="result__add" type="button" data-edit-recipe="${escapeHtml(food.id)}" aria-label="Edit ${escapeHtml(food.name)}">${icon('edit', 17)}</button>
        <button class="result__add result__add--del" type="button" data-del-recipe="${escapeHtml(food.id)}" aria-label="Delete ${escapeHtml(food.name)}">${icon('trash', 17)}</button>
      </li>`;
  }

  function listSection(label: string, foods: Food[]): string {
    if (!foods.length) return '';
    return `<p class="section-label">${label}</p><ul class="results">${foods.map(resultRow).join('')}</ul>`;
  }

  function bindResults(): void {
    body.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((button) => {
      button.addEventListener('click', () => {
        const food = findFood(button.dataset.pick);
        if (!food) return;
        selected = food;
        gramsValue = food.sg;
        paintBody();
        paintFooter();
      });
    });
    body.querySelectorAll<HTMLButtonElement>('[data-add]').forEach((button) => {
      button.addEventListener('click', () => {
        const food = findFood(button.dataset.add);
        if (!food) return;
        addFood(food, food.sg);
      });
    });
    body.querySelectorAll<HTMLButtonElement>('[data-edit-recipe]').forEach((button) => {
      button.addEventListener('click', () => openRecipeBuilder(button.dataset.editRecipe));
    });
    body.querySelectorAll<HTMLButtonElement>('[data-del-recipe]').forEach((button) => {
      button.addEventListener('click', async () => {
        const id = button.dataset.delRecipe ?? '';
        const food = findFood(id);
        if (!food) return;
        const ok = await confirmSheet({
          title: 'Delete this recipe?',
          body: `“${escapeHtml(food.name)}” will be removed. Meals already logged keep their nutrition.`,
          confirm: 'Delete',
          danger: true,
        });
        if (!ok) return;
        removeRecipe(id);
        if (selected?.id === id) {
          selected = null;
          paintFooter();
        }
        paintSub();
        paintBody();
        toast('Recipe deleted');
      });
    });
  }

  function bindNewRecipe(): void {
    body.querySelectorAll<HTMLButtonElement>('[data-new-recipe]').forEach((button) => {
      button.addEventListener('click', () => openRecipeBuilder());
    });
  }

  /** Keep the builder out of entry-editing mode, where its chrome does not belong. */
  function openRecipeBuilder(recipeId?: string): void {
    if (editing) return;
    builder?.open(recipeId);
  }

  function paintBody(): void {
    if (builder?.isOpen()) {
      searchRow.hidden = true;
      return;
    }

    if (quickStart) quickStart.hidden = false;

    if (editing && editingFood) {
      // Editing is a focused task: hide search so a keystroke cannot retarget the entry.
      searchRow.hidden = true;
      const loggedGrams = editing.grams ?? editingFood.sg;
      body.innerHTML = `<p class="section-label">Editing</p>
        <ul class="results"><li class="result is-on">
          <div class="result__main">
            <span class="result__name">${escapeHtml(editing.name)}</span>
            <span class="result__meta">Logged ${formatPortion(loggedGrams, units)} · ${fmtG(editing.p)} P</span>
          </div>
          <span class="result__kcal">${fmtKcal(editing.kcal)}<small>logged</small></span>
        </li></ul>
        <p class="fine fine--dim edit-hint">Adjust the portion or meal below. A changed portion scales these logged values, not the food's current ones.</p>`;
      return;
    }

    if (editing && !editingFood) {
      searchRow.hidden = true;
      body.innerHTML = quickEditMarkup(editing);
      bindQuickEdit(editing);
      return;
    }

    if (quickOpen) {
      searchRow.hidden = true;
      if (selected) {
        selected = null;
        paintFooter();
      }
      body.innerHTML = quickFormMarkup();
      bindQuickForm();
      body.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
      return;
    }

    searchRow.hidden = false;
    if (query.trim()) {
      const started = performance.now();
      const results = searchFoods(foodIndex(), query, usageBoosts(), 50);
      recordSearch(performance.now() - started);
      body.innerHTML = results.length
        ? `<ul class="results">${results.map(resultRow).join('')}</ul>`
        : `<div class="empty empty--tight">
             <p class="empty__title">Nothing matches “${escapeHtml(query)}”</p>
             <p class="empty__body">Add it as quick calories — it takes a second.</p>
             <button class="btn btn--primary" type="button" data-quick>Quick add</button>
           </div>`;
      body.querySelector('[data-quick]')?.addEventListener('click', () => {
        quickOpen = true;
        paintBody();
      });
      bindResults();
      return;
    }

    if (category) {
      const isRecipes = category === 'recipes';
      const items = allFoods().filter((food) => food.cat === category);
      body.innerHTML = `
        <p class="section-label">${CATEGORY_LABEL[category]}
          ${isRecipes ? '<button class="linkbtn" type="button" data-new-recipe>new</button>' : ''}
          <button class="linkbtn" type="button" data-clear-cat>clear</button>
        </p>
        ${
          items.length
            ? `<ul class="results">${items
                .map((food) => (isRecipes ? recipeRow(food) : resultRow(food)))
                .join('')}</ul>`
            : isRecipes
              ? `<div class="empty empty--tight">
                   <p class="empty__title">No recipes yet</p>
                   <p class="empty__body">Combine foods once, then log the whole dish in one tap.</p>
                   <button class="btn btn--primary" type="button" data-new-recipe>New recipe</button>
                 </div>`
              : `<p class="fine fine--dim">Nothing here yet.</p>`
        }`;
      body.querySelector('[data-clear-cat]')?.addEventListener('click', () => {
        category = null;
        paintBody();
      });
      bindNewRecipe();
      bindResults();
      return;
    }

    const recents = recentFoods(6);
    const favorites = favoriteFoods();
    const recipes = recipesAsFoods();
    const hasFoods = Boolean(recents.length || favorites.length || recipes.length);
    // The empty state already offers Quick add; one call to action is enough.
    if (quickStart) quickStart.hidden = !hasFoods;
    const browse = `
      <p class="section-label">Browse
        ${hasFoods ? '<button class="linkbtn" type="button" data-new-recipe>New recipe</button>' : ''}
      </p>
      <div class="chips chips--wrap">
        ${CATEGORIES.map(
          (item) => `<button class="chip" type="button" data-cat="${item}">${CATEGORY_LABEL[item]}</button>`
        ).join('')}
      </div>`;

    body.innerHTML =
      listSection('Recently logged', recents) +
      (recipes.length
        ? `<p class="section-label">My recipes</p><ul class="results">${recipes
            .slice(0, 3)
            .map(recipeRow)
            .join('')}</ul>`
        : '') +
      listSection('Favourites', favorites.slice(0, 6)) +
      browse;

    if (!hasFoods) {
      body.insertAdjacentHTML(
        'afterbegin',
        `<div class="empty empty--tight">
           <p class="empty__title">Find your first food</p>
           <p class="empty__body">Search the local database, quick add a label, or build a recipe once and log it in one tap.</p>
           <div class="row row--wrap">
             <button class="btn btn--primary" type="button" data-quick>Quick add</button>
             <button class="btn btn--ghost" type="button" data-new-recipe>New recipe</button>
           </div>
         </div>`
      );
      body.querySelector('[data-quick]')?.addEventListener('click', () => {
        quickOpen = true;
        paintBody();
      });
    }

    body.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((button) => {
      button.addEventListener('click', () => {
        category = button.dataset.cat as FoodCategory;
        if (selected) {
          selected = null;
          paintFooter();
        }
        paintBody();
      });
    });
    bindNewRecipe();
    bindResults();
  }

  /* ------------------------------------------------------------- recipe -- */

  /** Recipe mode owns the sheet chrome; the builder paints its own form. */
  function enterRecipeChrome(existing: boolean): void {
    quickOpen = false;
    selected = null;
    gramsValue = 100;
    titleEl.textContent = existing ? 'Edit recipe' : 'New recipe';
    sub.textContent = existing
      ? 'Change an ingredient or serving; the maths follows.'
      : 'Name it, add ingredients, set servings.';
    bar.hidden = true;
    if (quickStart) quickStart.hidden = true;
    dialog.setAttribute('aria-label', existing ? 'Edit recipe' : 'New recipe');
    foot.hidden = true;
    foot.innerHTML = '';
    body.innerHTML = '';
  }

  function restoreSearchChrome(): void {
    titleEl.textContent = editing ? 'Edit entry' : 'Log food';
    bar.hidden = false;
    if (quickStart) quickStart.hidden = false;
    dialog.setAttribute('aria-label', editing ? 'Edit food entry' : 'Log food');
    paintSub();
  }

  function exitRecipeChrome(): void {
    restoreSearchChrome();
    paintBody();
    paintFooter();
    input.focus();
  }

  function recipeSaved(food: Food | null, wasEditing: boolean): void {
    restoreSearchChrome();
    query = '';
    input.value = '';
    clearButton.hidden = true;
    // An edit returns to the list it came from; a new recipe goes to the root.
    if (!wasEditing) category = null;
    selected = food;
    gramsValue = food?.sg ?? 100;
    paintBody();
    paintFooter();
    foot.querySelector<HTMLElement>('#confirm')?.focus();
  }

  /* --------------------------------------------------------------- quick -- */

  function quickEditMarkup(entry: Entry): string {
    return `
      <form class="quick" id="quick-edit">
        <p class="section-label">${entry.grams ? 'Logged entry' : 'Quick entry'}</p>
        <label class="field field--wide">
          <span class="field__label">Name</span>
          <input class="field__input field__input--text" name="name" type="text" maxlength="60" value="${escapeHtml(entry.name)}" required />
        </label>
        <label class="field">
          <span class="field__label">Calories</span>
          <input class="field__input" name="kcal" type="number" inputmode="numeric" min="0" step="1" value="${Math.round(entry.kcal)}" />
        </label>
        <p class="fine fine--dim">${
          entry.grams
            ? "This entry's food is no longer in your library, so the portion cannot be recalculated. The logged nutrition stays."
            : 'This entry was typed in directly, so it has no portion size.'
        }</p>
        <div class="row row--end">
          <button class="btn btn--ghost btn--danger-text" type="button" data-delete-current>Delete</button>
          <button class="btn btn--primary" type="submit">Save entry</button>
        </div>
      </form>`;
  }

  function bindQuickEdit(entry: Entry): void {
    const form = body.querySelector<HTMLFormElement>('#quick-edit');
    form?.addEventListener('submit', (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const name = String(data.get('name') ?? '').trim();
      const kcalValue = Number(data.get('kcal')) || 0;
      if (!name) return;
      const started = performance.now();
      updateEntry(entry.id, { name, kcal: kcalValue, meal });
      recordLog(performance.now() - started);
      close();
      toast('Entry updated');
    });
    form?.querySelector('[data-delete-current]')?.addEventListener('click', async () => {
      const ok = await confirmSheet({
        title: 'Delete this entry?',
        body: `“${escapeHtml(entry.name)}” will be removed from ${dayLabel(date)}.`,
        confirm: 'Delete',
        danger: true,
      });
      if (!ok) return;
      removeEntry(entry.id);
      close();
      toast('Entry deleted');
    });
  }

  function quickFormMarkup(): string {
    return `
      <form class="quick" id="quick-form" novalidate>
        <div class="quick__head">
          <p class="section-label">Quick calories</p>
          <button class="linkbtn" type="button" data-back>Back to search</button>
        </div>
        <label class="field field--wide">
          <span class="field__label">What was it?</span>
          <input class="field__input field__input--text" name="name" type="text" maxlength="60" autocomplete="off" required placeholder="Restaurant burger" />
        </label>
        <div class="pf__grid">
          <label class="field"><span class="field__label">Calories</span><input class="field__input" name="kcal" type="number" inputmode="numeric" min="0" step="1" placeholder="0" /></label>
          <label class="field"><span class="field__label">Protein g</span><input class="field__input" name="p" type="number" inputmode="decimal" min="0" step="0.1" placeholder="0" /></label>
          <label class="field"><span class="field__label">Carbs g</span><input class="field__input" name="c" type="number" inputmode="decimal" min="0" step="0.1" placeholder="0" /></label>
          <label class="field"><span class="field__label">Fat g</span><input class="field__input" name="f" type="number" inputmode="decimal" min="0" step="0.1" placeholder="0" /></label>
        </div>
        <label class="check"><input type="checkbox" name="save" /> <span>Save this to my foods for next time</span></label>
        <p class="fine fine--dim">Leave calories blank and they will be estimated from the macros.</p>
        <div class="row row--end">
          <button class="btn btn--primary" type="submit">Add to ${MEAL_LABEL[meal].toLowerCase()}</button>
        </div>
      </form>`;
  }

  function bindQuickForm(): void {
    body.querySelector('[data-back]')?.addEventListener('click', () => {
      quickOpen = false;
      paintBody();
    });
    const form = body.querySelector<HTMLFormElement>('#quick-form');
    form?.addEventListener('submit', (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const name = String(data.get('name') ?? '').trim();
      if (!name) {
        form.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
        return;
      }
      const p = Math.max(0, Number(data.get('p')) || 0);
      const c = Math.max(0, Number(data.get('c')) || 0);
      const f = Math.max(0, Number(data.get('f')) || 0);
      let k = Math.max(0, Number(data.get('kcal')) || 0);
      if (!k && (p || c || f)) k = Math.round(p * 4 + c * 4 + f * 9);

      const started = performance.now();
      addQuickEntry({ name, kcal: k, p, c, f }, date, meal, Boolean(data.get('save')));
      recordLog(performance.now() - started);

      paintSub();
      quickOpen = false;
      paintBody();
      toast(`${name} added · ${fmtKcal(k)} kcal`);
    });
  }

  /* ------------------------------------------------------------- portion -- */

  function paintFooter(): void {
    if (!selected) {
      foot.hidden = true;
      foot.innerHTML = '';
      return;
    }
    foot.hidden = false;
    const preview =
      editing && editing.grams
        ? scaleSnapshot(editing, editing.grams, gramsValue)
        : scaleFood(selected, gramsValue);
    const favorite = isFavorite(selected.id);
    const portionName = editing ? editing.name : selected.name;
    const step = imperial ? '0.1' : '1';
    const inputValue = imperial
      ? (gramsValue / GRAMS_PER_OZ).toFixed(1)
      : String(Math.round(gramsValue));

    foot.innerHTML = `
      <div class="portion">
        <div class="portion__top">
          <span class="portion__name">${escapeHtml(portionName)}</span>
          <span class="portion__kcal">${fmtKcal(preview.kcal)} <small>kcal</small></span>
        </div>
        <div class="portion__controls">
          ${
            editing && editing.grams
              ? `<button class="chip ${Math.abs(gramsValue - editing.grams) < 0.5 ? 'is-on' : ''}" type="button" data-grams="${editing.grams}">Logged</button>`
              : `<button class="chip ${gramsValue === selected.sg ? 'is-on' : ''}" type="button" data-grams="${selected.sg}">${escapeHtml(selected.sl)}</button>`
          }
          <button class="chip ${gramsValue === 100 ? 'is-on' : ''}" type="button" data-grams="100">100 g</button>
          <label class="portion__field">
            <input id="grams-input" type="number" inputmode="decimal" min="${imperial ? 0.1 : 1}" max="3000" step="${step}" value="${inputValue}" aria-label="Portion" />
            <span>${imperial ? 'oz' : 'g'}</span>
          </label>
        </div>
        <div class="portion__actions">
          <button class="iconbtn ${favorite ? 'is-on' : ''}" type="button" id="favorite" aria-label="${favorite ? 'Remove favourite' : 'Add favourite'}" aria-pressed="${favorite}">${icon('star')}</button>
          ${editing ? `<button class="iconbtn iconbtn--danger" type="button" id="delete" aria-label="Delete entry">${icon('trash')}</button>` : ''}
          <button class="btn btn--primary" type="button" id="confirm">${editing ? 'Save entry' : `Add to ${MEAL_LABEL[meal].toLowerCase()}`}</button>
        </div>
      </div>`;

    foot.querySelectorAll<HTMLButtonElement>('[data-grams]').forEach((button) => {
      button.addEventListener('click', () => {
        gramsValue = Number(button.dataset.grams);
        paintFooter();
      });
    });

    const gramsInput = foot.querySelector<HTMLInputElement>('#grams-input');
    gramsInput?.addEventListener('input', () => {
      const raw = Number(gramsInput.value);
      if (!Number.isFinite(raw) || raw <= 0) return;
      gramsValue = clamp(imperial ? raw * GRAMS_PER_OZ : raw, 1, 3000);
      const previewNode = foot.querySelector<HTMLElement>('.portion__kcal');
      if (previewNode) {
        const kcalNow =
          editing && editing.grams
            ? scaleSnapshot(editing, editing.grams, gramsValue).kcal
            : scaleFood(selected!, gramsValue).kcal;
        previewNode.innerHTML = `${fmtKcal(kcalNow)} <small>kcal</small>`;
      }
      foot.querySelectorAll<HTMLButtonElement>('[data-grams]').forEach((button) => {
        const value = Number(button.dataset.grams);
        button.classList.toggle('is-on', Math.abs(value - gramsValue) < 0.5);
      });
    });

    gramsInput?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        confirmAdd();
      }
    });

    foot.querySelector('#favorite')?.addEventListener('click', () => {
      const now = toggleFavorite(selected!.id);
      toast(now ? 'Added to favourites' : 'Removed from favourites');
      paintFooter();
    });

    foot.querySelector('#confirm')?.addEventListener('click', confirmAdd);
    foot.querySelector('#delete')?.addEventListener('click', async () => {
      const ok = await confirmSheet({
        title: 'Delete this entry?',
        body: `“${escapeHtml(editing?.name ?? '')}” will be removed from ${dayLabel(date)}.`,
        confirm: 'Delete',
        danger: true,
      });
      if (!ok || !editing) return;
      removeEntry(editing.id);
      close();
      toast('Entry deleted');
    });
  }

  function addFood(food: Food, amount: number): void {
    const started = performance.now();
    addEntryFromFood(food, amount, date, meal);
    recordLog(performance.now() - started);
    paintSub();
    toast(`${food.name} · ${fmtKcal(scaleFood(food, amount).kcal)} kcal`);
  }

  function confirmAdd(): void {
    if (!selected) return;
    if (editing) {
      const started = performance.now();
      const patch: { meal: Meal; grams?: number } = { meal };
      // An untouched portion saves nothing new; never re-price the snapshot.
      if (editing.grams !== undefined && Math.round(gramsValue) !== editing.grams) {
        patch.grams = gramsValue;
      }
      updateEntry(editing.id, patch);
      recordLog(performance.now() - started);
      close();
      toast('Entry updated');
      return;
    }
    addFood(selected, gramsValue);
    selected = null;
    paintBody();
    paintFooter();
  }

  input.addEventListener('input', () => {
    query = input.value;
    category = null;
    clearButton.hidden = !query;
    // A changed query invalidates any previous pick: never log the old food.
    if (selected) {
      selected = null;
      paintFooter();
    }
    paintBody();
  });

  clearButton.addEventListener('click', () => {
    query = '';
    input.value = '';
    clearButton.hidden = true;
    if (selected) {
      selected = null;
      paintFooter();
    }
    input.focus();
    paintBody();
  });

  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (selected) {
      confirmAdd();
      return;
    }
    const top = searchFoods(foodIndex(), query, usageBoosts(), 1)[0];
    if (top) addFood(top, top.sg);
  });

  quickStart?.addEventListener('click', () => {
    quickOpen = true;
    paintBody();
  });

  paintSub();
  paintMeals();
  paintBody();
  paintFooter();
  if (!editing) input.focus();
}