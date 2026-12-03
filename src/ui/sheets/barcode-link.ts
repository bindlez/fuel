import type { Food } from '../../data/foods';
import { escapeHtml, kcal as fmtKcal, formatPortion } from '../../lib/format';
import { barcodeLabel } from '../../lib/barcode';
import { scaleFood } from '../../lib/nutrition';
import { searchFoods } from '../../lib/search';
import {
  allFoods,
  favoriteFoods,
  findFood,
  foodIndex,
  getState,
  linkBarcode,
  lookupBarcode,
  recentFoods,
  usageBoosts,
} from '../../lib/store';
import { icon, must, openSheet, toast } from '../dom';

/**
 * One-time teaching step for an unknown code. The link lives in IndexedDB with
 * the rest of the app; nothing is looked up online.
 */
export function openBarcodeLinkSheet(options: {
  code: string;
  onLinked: (food: Food) => void;
}): void {
  const units = getState().settings.profile.units;
  const existing = lookupBarcode(options.code);
  let query = '';
  let selected: Food | null = null;

  const { panel, close } = openSheet({
    label: 'Link barcode',
    className: 'sheet--barcode-link',
  });

  panel.innerHTML = `
    <header class="sheet__head">
      <div class="sheet__headtext">
        <h2 class="sheet__title" id="sheet-title">Link this barcode</h2>
        <p class="sheet__sub">${barcodeLabel(options.code)}</p>
      </div>
      <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
    </header>
    <div class="sheet__bar">
      <div class="search" id="barcode-search-row">
        ${icon('search')}
        <input class="search__input" id="barcode-food-query" type="search" inputmode="search" autocomplete="off" spellcheck="false" placeholder="Search ${allFoods().length} foods" aria-label="Search foods to link" />
        <button class="search__clear" id="barcode-search-clear" type="button" aria-label="Clear search" hidden>${icon('close', 15)}</button>
      </div>
    </div>
    <div class="sheet__body" id="barcode-link-body"></div>
    <footer class="sheet__foot" id="barcode-link-foot" hidden></footer>`;

  const input = must<HTMLInputElement>(panel, '#barcode-food-query');
  const clearButton = must<HTMLButtonElement>(panel, '#barcode-search-clear');
  const body = must<HTMLElement>(panel, '#barcode-link-body');
  const foot = must<HTMLElement>(panel, '#barcode-link-foot');

  function row(food: Food): string {
    const serving = scaleFood(food, food.sg);
    return `
      <li class="result ${selected?.id === food.id ? 'is-on' : ''}">
        <button class="result__main" type="button" data-link-pick="${escapeHtml(food.id)}">
          <span class="result__name">${escapeHtml(food.name)}</span>
          <span class="result__meta">${escapeHtml(food.sl)} · ${formatPortion(food.sg, units)} · ${serving.p} P</span>
        </button>
        <span class="result__kcal">${fmtKcal(serving.kcal)}<small>kcal</small></span>
        <button class="result__check" type="button" data-link-pick="${escapeHtml(food.id)}" aria-label="${selected?.id === food.id ? 'Selected' : 'Select'} ${escapeHtml(food.name)}">${icon(selected?.id === food.id ? 'check' : 'plus', 18)}</button>
      </li>`;
  }

  function paint(): void {
    const sections: string[] = [];
    if (query.trim()) {
      const results = searchFoods(foodIndex(), query, usageBoosts(), 50);
      if (results.length) {
        sections.push(`<ul class="results">${results.map(row).join('')}</ul>`);
      } else {
        sections.push(`
          <div class="empty empty--tight">
            <p class="empty__title">Nothing matches “${escapeHtml(query)}”</p>
            <p class="empty__body">Try a shorter name, or link the code to a food you create first.</p>
          </div>`);
      }
    } else {
      const recents = recentFoods(8);
      const favorites = favoriteFoods().slice(0, 8);
      if (recents.length) {
        sections.push(`<p class="section-label">Recently logged</p><ul class="results">${recents.map(row).join('')}</ul>`);
      }
      if (favorites.length) {
        sections.push(`<p class="section-label">Favourites</p><ul class="results">${favorites.map(row).join('')}</ul>`);
      }
      if (!recents.length && !favorites.length) {
        sections.push(`
          <div class="empty empty--tight">
            <p class="empty__title">Choose the food this code belongs to</p>
            <p class="empty__body">Search all ${allFoods().length} foods. Once linked, scanning this code opens that food's portion sheet.</p>
          </div>`);
      }
    }

    if (existing && existing.id !== selected?.id) {
      sections.unshift(`
        <div class="barcode-existing">
          ${icon('info', 16)}
          <p>Currently linked to <b>${escapeHtml(existing.name)}</b>. Choosing another food replaces that link.</p>
        </div>`);
    }

    const scrollTop = body.scrollTop;
    body.innerHTML = sections.join('');
    body.scrollTop = scrollTop;
    body.querySelectorAll<HTMLButtonElement>('[data-link-pick]').forEach((button) => {
      button.addEventListener('click', () => {
        const food = findFood(button.dataset.linkPick);
        if (!food) return;
        selected = food;
        paint();
        paintFooter();
      });
    });
  }

  function paintFooter(): void {
    if (!selected) {
      foot.hidden = true;
      foot.innerHTML = '';
      return;
    }
    const serving = scaleFood(selected, selected.sg);
    foot.hidden = false;
    foot.innerHTML = `
      <div class="portion">
        <div class="portion__top">
          <span class="portion__name">${escapeHtml(selected.name)}</span>
          <span class="portion__kcal">${fmtKcal(serving.kcal)} <small>kcal</small></span>
        </div>
        <p class="fine fine--dim">Remember this code on this device and open the portion sheet.</p>
        <div class="portion__actions">
          <button class="btn btn--ghost" type="button" data-close>Cancel</button>
          <button class="btn btn--primary" type="button" id="barcode-link-confirm">Use this food</button>
        </div>
      </div>`;
    foot.querySelector('#barcode-link-confirm')?.addEventListener('click', () => {
      if (!selected) return;
      const link = linkBarcode(options.code, selected.id);
      if (!link) {
        toast('That code could not be linked');
        return;
      }
      const food = selected;
      close();
      toast(`Barcode linked to ${food.name}`);
      options.onLinked(food);
    });
  }

  input.addEventListener('input', () => {
    query = input.value;
    clearButton.hidden = !query;
    paint();
  });

  clearButton.addEventListener('click', () => {
    query = '';
    input.value = '';
    clearButton.hidden = true;
    input.focus();
    paint();
  });

  paint();
  paintFooter();
  input.focus();
}
