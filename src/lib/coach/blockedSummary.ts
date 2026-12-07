/**
 * The one place that turns typed compound blocks into the sentence Today
 * shows. Keeping the pluralisation here makes each reason testable and stops
 * the view from claiming every hidden recipe has unchecked tags.
 */
import type { CompoundBlock } from './whatFits';

export interface BlockedSummary {
  recipes: number;
  plates: number;
  text: string;
  showRecipes: boolean;
  showPlates: boolean;
}

function compoundLabel(recipes: number, plates: number): string {
  return [
    recipes ? `${recipes} ${recipes === 1 ? 'recipe' : 'recipes'}` : '',
    plates ? `${plates} ${plates === 1 ? 'saved plate' : 'saved plates'}` : '',
  ]
    .filter(Boolean)
    .join(' and ');
}

function countReason(blocks: CompoundBlock[], reason: CompoundBlock['reason']) {
  return {
    recipes: blocks.filter(
      (item) => item.reason === reason && item.key.startsWith('recipe:')
    ).length,
    plates: blocks.filter(
      (item) => item.reason === reason && item.key.startsWith('plate:')
    ).length,
  };
}

function clause(
  counts: { recipes: number; plates: number },
  one: string,
  many: string
): string | null {
  const total = counts.recipes + counts.plates;
  if (!total) return null;
  return `${compoundLabel(counts.recipes, counts.plates)} ${total === 1 ? one : many}`;
}

export function summarizeBlocked(blocks: CompoundBlock[]): BlockedSummary | null {
  if (!blocks.length) return null;
  const recipes = blocks.filter((item) => item.key.startsWith('recipe:')).length;
  const plates = blocks.length - recipes;
  const total = blocks.length;
  const unconfirmed = countReason(blocks, 'unconfirmed');
  const unchecked = countReason(blocks, 'unchecked');
  const unresolved = countReason(blocks, 'unresolved');
  const parts = [
    // A plate has no confirmation of its own: the recipe inside it does.
    unconfirmed.recipes
      ? clause(
          { recipes: unconfirmed.recipes, plates: 0 },
          'is fully tagged but needs your confirmation',
          'are fully tagged but need your confirmation'
        )
      : null,
    unconfirmed.plates
      ? clause(
          { recipes: 0, plates: unconfirmed.plates },
          'is built from a recipe that needs your confirmation',
          'are built from recipes that need your confirmation'
        )
      : null,
    clause(
      unchecked,
      'has ingredients without tags',
      'have ingredients without tags'
    ),
    clause(
      unresolved,
      'has an item that is not a saved food',
      'have items that are not saved foods'
    ),
  ].filter((part): part is string => Boolean(part));

  return {
    recipes,
    plates,
    text: `${compoundLabel(recipes, plates)} ${
      total === 1 ? 'is' : 'are'
    } hidden from suggestions. ${parts.join('; ')}.`,
    showRecipes: recipes > 0,
    showPlates: plates > 0,
  };
}
