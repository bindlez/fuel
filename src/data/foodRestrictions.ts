/**
 * Restriction registry. Only foods with predictable ingredients are curated
 * (plain whole foods and a few standard pantry items). Mixed dishes and
 * ambiguous packaged foods deliberately have no entry: they resolve to
 * unknown and are excluded whenever a restriction is active.
 */
import { FOODS, FOOD_BY_ID } from './foods';
import {
  ALLERGEN_IDS,
  type AllergenId,
  type DietClass,
  type StoredRestrictions,
} from '../lib/coach/types';

interface TagSpec {
  contains?: AllergenId[];
  may?: AllergenId[];
  diet: DietClass;
}

function makeTags(spec: TagSpec): StoredRestrictions {
  const allergens: Partial<Record<AllergenId, 'contains' | 'may-contain' | 'free'>> = {};
  for (const allergen of ALLERGEN_IDS) {
    allergens[allergen] = spec.contains?.includes(allergen)
      ? 'contains'
      : spec.may?.includes(allergen)
        ? 'may-contain'
        : 'free';
  }
  return { allergens, diet: spec.diet };
}

const CURATED: Record<string, StoredRestrictions> = {};

/**
 * Independent curation decisions. These are the foods we have explicitly
 * decided not to tag because they are mixed, packaged or otherwise not
 * predictable enough. A new food is not in this set, so it defaults to
 * "needs curation" and the coverage gate fails until someone either tags it
 * or records it here as a composite.
 */
const COMPOSITE_FOOD_IDS = new Set([
  'plant-protein-powder', 'bread-white', 'bread-whole-wheat', 'sourdough-bread',
  'flour-tortilla', 'bagel', 'english-muffin', 'dark-chocolate-70', 'milk-chocolate',
  'potato-chips', 'granola', 'corn-flakes', 'protein-bar', 'granola-bar',
  'vanilla-ice-cream', 'hummus', 'salsa', 'mayonnaise', 'ketchup', 'ranch-dressing',
  'strawberry-jam', 'cheese-pizza', 'french-fries', 'hamburger', 'salmon-avocado-roll',
  'beer', 'red-wine', 'sports-drink', 'protein-shake-ready-to-drink', 'rotisserie-chicken',
  'turkey-bacon', 'beef-jerky', 'chicken-sausage', 'veggie-burger', 'omelette-cheese',
  'gnocchi', 'rye-bread', 'pita-bread', 'naan', 'ciabatta', 'croissant', 'crumpet',
  'pancakes', 'waffle', 'mashed-potato', 'hash-browns', 'taco-shell', 'breadcrumbs',
  'muesli', 'bran-flakes', 'weetabix', 'cheerios', 'instant-oatmeal-dry',
  'bagel-whole-wheat', 'whipped-cream', 'frozen-yogurt', 'tzatziki', 'guacamole',
  'pesto', 'crackers-wheat', 'pretzels', 'tortilla-chips', 'chocolate-chip-cookie',
  'brownie', 'doughnut', 'blueberry-muffin', 'chocolate-pudding', 'trail-mix',
  'rice-crackers', 'barbecue-sauce', 'soy-sauce', 'mustard', 'hot-sauce',
  'balsamic-vinegar', 'pickles', 'popcorn-microwave', 'ice-cream-chocolate', 'sorbet',
  'dark-chocolate-85', 'chicken-nuggets', 'fish-fingers', 'baked-beans', 'chicken-curry',
  'lasagna', 'quiche', 'tomato-soup', 'falafel', 'spring-roll', 'sushi-salmon-nigiri',
  'burrito', 'chicken-wrap', 'peanut-butter-sandwich', 'smoothie-berry', 'gin', 'vodka',
  'whiskey', 'prosecco', 'cider', 'stout', 'energy-drink', 'lager', 'vegetarian-mince',
  'beef-meatballs', 'chicken-goujons', 'breaded-white-fish', 'wheat-cereal-square',
  'flaked-cereal-wheat', 'fruit-and-fibre-cereal', 'baguette', 'burger-bun',
  'hot-dog-bun', 'brioche-bun', 'wholemeal-wrap', 'wholemeal-tortilla', 'oatcakes',
  'instant-noodles', 'oven-chips', 'granary-bread', 'white-bread-roll',
  'sweet-potato-mashed', 'protein-yoghurt-vanilla', 'yoghurt-drink', 'skyr-vanilla',
  'cheese-spread', 'margarine', 'cheese-sandwich', 'ham-sandwich', 'tuna-sandwich',
  'chicken-sandwich', 'egg-mayonnaise-sandwich', 'blt-sandwich', 'bacon-roll',
  'sausage-roll', 'cornish-pasty', 'meat-pie', 'sausage-pork', 'hot-dog', 'cheeseburger',
  'chicken-burger', 'chicken-kebab', 'pepperoni-pizza', 'garlic-bread', 'nachos',
  'quesadilla', 'beef-taco', 'fried-rice', 'pad-thai', 'ramen', 'chow-mein',
  'mac-and-cheese', 'cottage-pie', 'chilli-con-carne', 'chickpea-curry', 'dal',
  'coleslaw', 'potato-salad', 'california-roll', 'flapjack', 'digestive-biscuit',
  'rich-tea-biscuit', 'pain-au-chocolat', 'chocolate-spread', 'custard', 'ice-lolly',
  'baked-crisps', 'caesar-salad', 'garden-salad', 'chicken-caesar-salad',
  'vegetable-soup', 'chicken-soup', 'lentil-soup', 'gravy', 'roast-potatoes',
  'yorkshire-pudding', 'stuffing', 'fish-and-chips', 'falafel-wrap', 'halloumi-wrap',
  'burrito-bowl', 'poke-bowl', 'green-smoothie', 'ale', 'rose-wine', 'mojito',
  'energy-drink-sugar-free',
]);

function add(ids: string[], spec: TagSpec): void {
  for (const id of ids) {
    if (CURATED[id]) continue;
    CURATED[id] = makeTags(spec);
  }
}

/* ---------------------------------------------------------------- produce -- */

const produce = FOODS.filter(
  (food) =>
    food.cat === 'produce' &&
    food.id !== 'coconut-fresh' &&
    // Mashed sweet potato may contain butter or milk; leave it unknown.
    food.id !== 'sweet-potato-mashed'
).map((food) => food.id);
add(produce, { diet: 'vegan' });
// Coconut is labelled as a tree nut in the US even though it is a fruit.
add(['coconut-fresh'], { contains: ['tree-nut'], diet: 'vegan' });

/* ----------------------------------------------------------------- protein -- */

add(
  [
    'chicken-breast-raw',
    'chicken-thigh-roasted',
    'chicken-wings-roasted',
    'turkey-breast-roasted',
    'ground-beef-85-lean',
    'ground-turkey-93-lean',
    'sirloin-steak',
    'pork-loin-roasted',
    'beef-mince-95-lean',
    'beef-mince-90-lean',
    'ribeye-steak',
    'beef-brisket-cooked',
    'pork-chop',
    'pork-tenderloin',
    'lamb-leg-roasted',
    'turkey-mince-93-lean',
    'chicken-drumstick-roasted',
    'duck-breast-roasted',
    'beef-liver',
    'turkey-breast-sliced',
    'beef-rump-steak',
    'pork-belly',
    'lamb-chop',
    'chicken-tenderloin',
    'turkey-whole-roasted',
    'chicken-breast-cooked',
  ],
  { diet: 'omnivore' }
);
// Cured meats can carry a gluten-containing filler or glaze.
add(['bacon', 'ham-sliced'], { may: ['gluten'], diet: 'omnivore' });

add(
  [
    'salmon-baked',
    'tuna-canned-in-water',
    'cod-baked',
    'sardines-canned',
    'tuna-canned-in-oil',
    'mackerel-baked',
    'trout-baked',
    'tilapia-baked',
    'smoked-salmon',
    'anchovies-canned',
  ],
  { contains: ['fish'], diet: 'pescatarian' }
);
add(['shrimp-cooked', 'scallops-seared', 'mussels-cooked', 'crab-meat'], {
  contains: ['shellfish'],
  diet: 'pescatarian',
});
add(['eggs-whole', 'egg-whites'], { contains: ['egg'], diet: 'vegetarian' });
add(['scrambled-eggs'], { contains: ['egg'], may: ['milk'], diet: 'vegetarian' });
add(['tofu-firm', 'tempeh', 'edamame-shelled', 'tofu-silken'], {
  contains: ['soy'],
  diet: 'vegan',
});
add(['black-beans-cooked', 'chickpeas-cooked', 'lentils-cooked'], { diet: 'vegan' });
add(['whey-protein-powder'], { contains: ['milk'], may: ['soy'], diet: 'vegetarian' });
add(['seitan'], { contains: ['gluten'], may: ['soy'], diet: 'vegan' });
add(['paneer', 'halloumi'], { contains: ['milk'], diet: 'vegetarian' });

/* ------------------------------------------------------------------ dairy -- */

const DAIRY_SPECIAL: Record<string, TagSpec> = {
  'almond-milk-unsweetened': { contains: ['tree-nut'], diet: 'vegan' },
  'oat-milk': { may: ['gluten'], diet: 'vegan' },
  'soy-milk-unsweetened': { contains: ['soy'], diet: 'vegan' },
  'coconut-milk-canned': { contains: ['tree-nut'], diet: 'vegan' },
};
// Plain dairy only. Flavoured yoghurts, frozen yogurt, yoghurt drinks and
// cheese spreads commonly carry soy, gluten or other additions; those stay
// unknown rather than borrowing the plain-milk tag.
add(
  [
    'greek-yogurt-nonfat',
    'greek-yogurt-whole',
    'skyr',
    'cottage-cheese-2',
    'milk-2',
    'milk-whole',
    'cheddar-cheese',
    'mozzarella-part-skim',
    'parmesan',
    'feta',
    'cream-cheese',
    'butter',
    'milk-skim',
    'milk-1',
    'kefir',
    'ricotta',
    'brie',
    'blue-cheese',
    'gouda',
    'swiss-cheese',
    'string-cheese',
    'sour-cream',
    'cream-heavy',
    'yogurt-plain-whole',
    'cottage-cheese-full-fat',
    'cheddar-reduced-fat',
    'camembert',
    'cream-cheese-light',
    'creme-fraiche',
    'buttermilk',
    'milk-lactose-free',
  ],
  { contains: ['milk'], diet: 'vegetarian' }
);
for (const [id, spec] of Object.entries(DAIRY_SPECIAL)) add([id], spec);

/* ------------------------------------------------------------------- fats -- */

add(
  ['olive-oil', 'avocado-oil', 'canola-oil', 'sunflower-oil'],
  { diet: 'vegan' }
);
add(['coconut-oil'], { contains: ['tree-nut'], diet: 'vegan' });
add(['sesame-oil', 'tahini', 'sesame-seeds'], {
  contains: ['sesame'],
  diet: 'vegan',
});
add(
  [
    'almonds',
    'walnuts',
    'cashews',
    'pistachios',
    'brazil-nuts',
    'macadamia-nuts',
    'pecans',
    'hazelnuts',
    'pine-nuts',
    'almond-butter',
    'cashew-butter',
    'coconut-flakes-unsweetened',
  ],
  { contains: ['tree-nut'], diet: 'vegan' }
);
add(['mixed-nuts'], { contains: ['tree-nut'], may: ['peanut'], diet: 'vegan' });
add(['peanut-butter', 'peanuts-roasted'], { contains: ['peanut'], diet: 'vegan' });
add(['chia-seeds', 'flaxseed-ground', 'pumpkin-seeds', 'sunflower-seeds', 'hemp-seeds'], {
  diet: 'vegan',
});
add(['olives'], { diet: 'vegan' });

/* ------------------------------------------------------------------ carbs -- */

add(
  [
    'white-rice-cooked',
    'brown-rice-cooked',
    'quinoa-cooked',
    'potato-baked',
    'sweet-potato-baked',
    'rice-cakes',
    'basmati-rice-cooked',
    'sushi-rice-cooked',
    'wild-rice-cooked',
    'rice-noodles-cooked',
    'polenta-cooked',
    'buckwheat-cooked',
    'millet-cooked',
    'potato-boiled',
    'white-rice-dry',
    'basmati-rice-dry',
    'cream-of-rice-dry',
    'puffed-rice-cereal',
    'sweetcorn-canned',
    'plantain-fried',
  ],
  { diet: 'vegan' }
);
// Oats are naturally gluten-free but commonly cross-contaminated.
add(['oats-dry', 'porridge-oats-cooked'], { may: ['gluten'], diet: 'vegan' });
add(['corn-tortilla'], { may: ['gluten'], diet: 'vegan' });
add(['barley-cooked', 'bulgur-cooked', 'couscous-cooked'], {
  contains: ['gluten'],
  diet: 'vegan',
});
add(['flour'], { contains: ['gluten'], diet: 'vegan' });
add(['pasta-cooked', 'whole-wheat-pasta-cooked', 'pasta-dry'], {
  contains: ['gluten'],
  may: ['egg'],
  diet: 'vegan',
});
add(['egg-noodles-cooked'], { contains: ['gluten', 'egg'], diet: 'vegetarian' });
// Most soba and udon sold as noodles include wheat.
add(['soba-noodles-cooked', 'udon-noodles-cooked'], {
  contains: ['gluten'],
  diet: 'vegan',
});

/* ----------------------------------------------------------------- drinks -- */

add(
  [
    'black-coffee',
    'tea-brewed',
    'green-tea',
    'espresso',
    'sparkling-water',
    'orange-juice',
    'apple-juice',
    'cola',
    'diet-cola',
    'lemonade',
    'tonic-water',
    'coconut-water',
    'kombucha',
    'iced-tea-lemon',
    'orange-squash',
  ],
  { diet: 'vegan' }
);
add(['soy-latte'], { contains: ['soy'], diet: 'vegan' });
add(['coconut-milk-drink'], { contains: ['tree-nut'], diet: 'vegan' });
add(
  [
    'latte-whole-milk',
    'cappuccino',
    'flat-white',
    'coffee-with-milk',
    'tea-with-milk',
  ],
  { contains: ['milk'], diet: 'vegetarian' }
);
add(
  ['mocha', 'iced-coffee-milk', 'milkshake', 'hot-chocolate', 'chai-latte', 'chocolate-milkshake'],
  { contains: ['milk'], may: ['soy'], diet: 'vegetarian' }
);

/* ----------------------------------------------------------------- snacks -- */

add(['maple-syrup', 'sugar', 'popcorn-air-popped'], { diet: 'vegan' });
add(['honey'], { diet: 'vegetarian' });

/* ------------------------------------------------------------------ report -- */

/** Derived from decisions, never from the tag map. */
export const SINGLE_INGREDIENT_IDS: readonly string[] = Object.freeze(
  FOODS.filter((food) => !COMPOSITE_FOOD_IDS.has(food.id)).map((food) => food.id)
);

export function curatedRestrictionsFor(foodId: string): StoredRestrictions | undefined {
  return CURATED[foodId];
}

export interface RestrictionCoverage {
  total: number;
  singleCount: number;
  singleTagged: number;
  compositeCount: number;
  compositeUnknown: number;
  /** Explicit composite ids that do not exist in the food database. */
  missingFoods: string[];
  /** Foods classified as single-ingredient that have no curated entry. */
  untaggedSingles: string[];
  /** Composite ids that accidentally received a curated entry. */
  taggedComposites: string[];
  /** Curated ids that do not exist in the food database. */
  unknownIds: string[];
}

/**
 * The coverage gate. A curated single must exist and carry tags; everything
 * else must stay unknown. Tests fail if a new single-ingredient food is added
 * without a decision or a composite is accidentally tagged as safe.
 */
export function restrictionCoverage(foods: readonly { id: string }[] = FOODS): RestrictionCoverage {
  const single = foods.filter((food) => !COMPOSITE_FOOD_IDS.has(food.id));
  const curatedIds = Object.keys(CURATED);
  const composite = foods.filter((food) => COMPOSITE_FOOD_IDS.has(food.id));
  const singleIds = single.map((food) => food.id);
  return {
    total: foods.length,
    singleCount: single.length,
    singleTagged: single.filter((food) => Boolean(CURATED[food.id])).length,
    compositeCount: composite.length,
    compositeUnknown: composite.filter((food) => !CURATED[food.id]).length,
    missingFoods: [...COMPOSITE_FOOD_IDS].filter((id) => !FOOD_BY_ID.has(id)),
    untaggedSingles: singleIds.filter((id) => !CURATED[id]),
    taggedComposites: composite.filter((food) => Boolean(CURATED[food.id])).map((food) => food.id),
    unknownIds: curatedIds.filter((id) => !FOOD_BY_ID.has(id)),
  };
}
