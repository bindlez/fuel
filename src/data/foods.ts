/** Food database: a curated starter set of common whole foods, per 100 g. */

export type FoodCategory =
  | 'protein'
  | 'carbs'
  | 'produce'
  | 'dairy'
  | 'fats'
  | 'snacks'
  | 'drinks'
  | 'recipes';

export interface Food {
  id: string;
  name: string;
  /** kcal per 100 g */
  kcal: number;
  /** protein g per 100 g */
  p: number;
  /** carbohydrate g per 100 g */
  c: number;
  /** fat g per 100 g */
  f: number;
  /** fibre g per 100 g */
  fiber: number;
  /** grams in the default serving */
  sg: number;
  /** label for the default serving */
  sl: string;
  cat: FoodCategory;
}

export const CATEGORY_LABEL: Record<FoodCategory, string> = {
  protein: 'Protein',
  carbs: 'Carbs',
  produce: 'Produce',
  dairy: 'Dairy',
  fats: 'Fats',
  snacks: 'Snacks',
  drinks: 'Drinks',
  recipes: 'Recipes',
};

type Row = [
  name: string,
  kcal: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  servingGrams: number,
  servingLabel: string,
  category: FoodCategory,
];

/* prettier-ignore */
const ROWS: Row[] = [
  // Protein
  ['Chicken breast, raw', 120, 22.5, 0, 2.6, 0, 150, '1 breast', 'protein'],
  ['Chicken thigh, roasted', 209, 18.6, 0, 15.1, 0, 110, '1 thigh', 'protein'],
  ['Chicken wings, roasted', 203, 30.5, 0, 8.1, 0, 90, '3 wings', 'protein'],
  ['Turkey breast, roasted', 135, 29.9, 0, 1.3, 0, 120, '4 slices', 'protein'],
  ['Ground beef, 85% lean', 250, 26, 0, 15, 0, 113, '4 oz', 'protein'],
  ['Ground turkey, 93% lean', 176, 20, 0, 10, 0, 113, '4 oz', 'protein'],
  ['Sirloin steak', 271, 25, 0, 19, 0, 170, '6 oz', 'protein'],
  ['Pork loin, roasted', 242, 27, 0, 14, 0, 140, '5 oz', 'protein'],
  ['Bacon', 541, 37, 1.4, 42, 0, 12, '1 slice', 'protein'],
  ['Salmon, baked', 208, 20.4, 0, 13.4, 0, 150, '1 fillet', 'protein'],
  ['Tuna, canned in water', 116, 25.5, 0, 0.8, 0, 85, '1 can', 'protein'],
  ['Shrimp, cooked', 99, 24, 0.2, 0.3, 0, 100, '3 oz', 'protein'],
  ['Cod, baked', 82, 17.8, 0, 0.7, 0, 150, '1 fillet', 'protein'],
  ['Sardines, canned', 208, 24.6, 0, 11.5, 0, 90, '1 tin', 'protein'],
  ['Eggs, whole', 143, 12.6, 0.7, 9.5, 0, 50, '1 large', 'protein'],
  ['Egg whites', 52, 10.9, 0.7, 0.2, 0, 33, '1 white', 'protein'],
  ['Tofu, firm', 144, 17.3, 2.8, 8.7, 2.3, 100, '3.5 oz', 'protein'],
  ['Tempeh', 192, 20.3, 7.6, 10.8, 0, 100, '3.5 oz', 'protein'],
  ['Edamame, shelled', 121, 11.9, 8.9, 5.2, 5.2, 155, '1 cup', 'protein'],
  ['Black beans, cooked', 132, 8.9, 23.7, 0.5, 8.7, 172, '1 cup', 'protein'],
  ['Chickpeas, cooked', 164, 8.9, 27.4, 2.6, 7.6, 164, '1 cup', 'protein'],
  ['Lentils, cooked', 116, 9, 20.1, 0.4, 7.9, 198, '1 cup', 'protein'],
  ['Whey protein powder', 400, 80, 8, 6, 0, 30, '1 scoop', 'protein'],
  ['Plant protein powder', 375, 75, 8, 5, 2, 30, '1 scoop', 'protein'],

  // Carbs
  ['White rice, cooked', 130, 2.7, 28.2, 0.3, 0.4, 158, '1 cup', 'carbs'],
  ['Brown rice, cooked', 123, 2.7, 25.6, 1, 1.6, 195, '1 cup', 'carbs'],
  ['Quinoa, cooked', 120, 4.4, 21.3, 1.9, 2.8, 185, '1 cup', 'carbs'],
  ['Oats, dry', 389, 16.9, 66.3, 6.9, 10.6, 40, '½ cup', 'carbs'],
  ['Pasta, cooked', 158, 5.8, 30.9, 0.9, 1.8, 140, '1 cup', 'carbs'],
  ['Whole wheat pasta, cooked', 124, 5.3, 26.5, 0.5, 3.9, 140, '1 cup', 'carbs'],
  ['Bread, white', 265, 9, 49, 3.2, 2.7, 28, '1 slice', 'carbs'],
  ['Bread, whole wheat', 247, 13, 41, 3.4, 6.8, 28, '1 slice', 'carbs'],
  ['Sourdough bread', 289, 11.7, 56.5, 1.7, 2.4, 50, '1 slice', 'carbs'],
  ['Flour tortilla', 304, 8, 51, 8, 2.8, 45, '1 tortilla', 'carbs'],
  ['Bagel', 257, 10.5, 50.5, 1.5, 2.1, 100, '1 bagel', 'carbs'],
  ['English muffin', 235, 7.7, 46, 2, 2.7, 57, '1 muffin', 'carbs'],
  ['Potato, baked', 93, 2.5, 21.2, 0.1, 2.2, 173, '1 medium', 'carbs'],
  ['Sweet potato, baked', 90, 2, 20.7, 0.2, 3.3, 130, '1 medium', 'carbs'],
  ['Rice cakes', 387, 8.2, 81.5, 2.8, 4.2, 9, '1 cake', 'carbs'],
  ['Couscous, cooked', 112, 3.8, 23.2, 0.2, 1.4, 157, '1 cup', 'carbs'],

  // Produce
  ['Banana', 89, 1.1, 22.8, 0.3, 2.6, 118, '1 medium', 'produce'],
  ['Apple', 52, 0.3, 13.8, 0.2, 2.4, 182, '1 medium', 'produce'],
  ['Blueberries', 57, 0.7, 14.5, 0.3, 2.4, 148, '1 cup', 'produce'],
  ['Strawberries', 32, 0.7, 7.7, 0.3, 2, 144, '1 cup', 'produce'],
  ['Raspberries', 52, 1.2, 11.9, 0.7, 6.5, 123, '1 cup', 'produce'],
  ['Grapes', 69, 0.7, 18.1, 0.2, 0.9, 151, '1 cup', 'produce'],
  ['Orange', 47, 0.9, 11.8, 0.1, 2.4, 131, '1 medium', 'produce'],
  ['Pineapple', 50, 0.5, 13.1, 0.1, 1.4, 165, '1 cup', 'produce'],
  ['Mango', 60, 0.8, 15, 0.4, 1.6, 165, '1 cup', 'produce'],
  ['Watermelon', 30, 0.6, 7.6, 0.2, 0.4, 152, '1 cup', 'produce'],
  ['Avocado', 160, 2, 8.5, 14.7, 6.7, 150, '1 avocado', 'produce'],
  ['Tomato', 18, 0.9, 3.9, 0.2, 1.2, 123, '1 medium', 'produce'],
  ['Spinach', 23, 2.9, 3.6, 0.4, 2.2, 30, '1 cup', 'produce'],
  ['Broccoli', 34, 2.8, 6.6, 0.4, 2.6, 91, '1 cup', 'produce'],
  ['Carrot', 41, 0.9, 9.6, 0.2, 2.8, 61, '1 medium', 'produce'],
  ['Bell pepper', 31, 1, 6, 0.3, 2.1, 119, '1 medium', 'produce'],
  ['Onion', 40, 1.1, 9.3, 0.1, 1.7, 110, '1 medium', 'produce'],
  ['Cucumber', 15, 0.7, 3.6, 0.1, 0.5, 104, '1 cup sliced', 'produce'],
  ['Romaine lettuce', 17, 1.2, 3.3, 0.3, 2.1, 47, '1 cup', 'produce'],
  ['Mushrooms', 22, 3.1, 3.3, 0.3, 1, 70, '1 cup', 'produce'],
  ['Zucchini', 17, 1.2, 3.1, 0.3, 1, 124, '1 medium', 'produce'],
  ['Cauliflower', 25, 1.9, 5, 0.3, 2, 107, '1 cup', 'produce'],
  ['Green beans', 31, 1.8, 7, 0.1, 2.7, 100, '1 cup', 'produce'],
  ['Peas', 81, 5.4, 14.5, 0.4, 5.7, 145, '1 cup', 'produce'],
  ['Corn', 86, 3.3, 19, 1.4, 2.7, 145, '1 cup', 'produce'],
  ['Kale', 35, 2.9, 4.4, 1.5, 4.1, 67, '1 cup', 'produce'],

  // Dairy
  ['Greek yogurt, nonfat', 59, 10.2, 3.6, 0.4, 0, 170, '1 cup', 'dairy'],
  ['Greek yogurt, whole', 97, 9, 3.9, 5, 0, 170, '1 cup', 'dairy'],
  ['Skyr', 63, 11, 4, 0.2, 0, 150, '1 cup', 'dairy'],
  ['Cottage cheese, 2%', 84, 11, 4.3, 2.3, 0, 113, '½ cup', 'dairy'],
  ['Milk, 2%', 50, 3.3, 4.8, 2, 0, 240, '1 cup', 'dairy'],
  ['Milk, whole', 61, 3.2, 4.8, 3.3, 0, 240, '1 cup', 'dairy'],
  ['Almond milk, unsweetened', 15, 0.6, 0.6, 1.2, 0.3, 240, '1 cup', 'dairy'],
  ['Oat milk', 47, 1, 7.3, 1.5, 0.8, 240, '1 cup', 'dairy'],
  ['Cheddar cheese', 403, 24.9, 1.3, 33.1, 0, 28, '1 slice', 'dairy'],
  ['Mozzarella, part-skim', 254, 24.3, 3.1, 16, 0, 28, '1 slice', 'dairy'],
  ['Parmesan', 392, 35.8, 3.2, 25.8, 0, 10, '1 tbsp', 'dairy'],
  ['Feta', 264, 14.2, 4.1, 21.3, 0, 28, '1 oz', 'dairy'],
  ['Cream cheese', 342, 6.2, 4.1, 34, 0, 28, '2 tbsp', 'dairy'],
  ['Butter', 717, 0.9, 0.1, 81, 0, 14, '1 tbsp', 'dairy'],

  // Fats
  ['Olive oil', 884, 0, 0, 100, 0, 14, '1 tbsp', 'fats'],
  ['Avocado oil', 884, 0, 0, 100, 0, 14, '1 tbsp', 'fats'],
  ['Coconut oil', 862, 0, 0, 100, 0, 14, '1 tbsp', 'fats'],
  ['Almonds', 579, 21.2, 21.6, 49.9, 12.5, 28, '1 oz', 'fats'],
  ['Walnuts', 654, 15.2, 13.7, 65.2, 6.7, 28, '1 oz', 'fats'],
  ['Cashews', 553, 18.2, 30.2, 43.8, 3.3, 28, '1 oz', 'fats'],
  ['Pistachios', 560, 20.2, 27.2, 45.3, 10.6, 28, '1 oz', 'fats'],
  ['Peanut butter', 588, 25, 20, 50, 6, 32, '2 tbsp', 'fats'],
  ['Almond butter', 614, 21, 18.8, 55.5, 10.3, 32, '2 tbsp', 'fats'],
  ['Chia seeds', 486, 16.5, 42.1, 30.7, 34.4, 12, '1 tbsp', 'fats'],
  ['Flaxseed, ground', 534, 18.3, 28.9, 42.2, 27.3, 10, '1 tbsp', 'fats'],
  ['Pumpkin seeds', 559, 30.2, 10.7, 49, 6, 28, '1 oz', 'fats'],
  ['Sunflower seeds', 584, 20.8, 20, 51.5, 8.6, 28, '1 oz', 'fats'],
  ['Olives', 115, 0.8, 6.3, 10.7, 3.2, 34, '10 olives', 'fats'],

  // Snacks
  ['Dark chocolate, 70%', 598, 7.8, 45.9, 42.6, 10.9, 28, '1 oz', 'snacks'],
  ['Milk chocolate', 535, 7.6, 59.4, 29.7, 3.4, 28, '1 oz', 'snacks'],
  ['Potato chips', 536, 7, 53, 34.6, 4.4, 28, '1 oz', 'snacks'],
  ['Popcorn, air-popped', 387, 12.9, 77.8, 4.5, 14.5, 8, '1 cup', 'snacks'],
  ['Granola', 471, 10.3, 64, 20, 7, 50, '½ cup', 'snacks'],
  ['Corn flakes', 357, 7.5, 84, 0.4, 3, 28, '1 cup', 'snacks'],
  ['Protein bar', 350, 30, 35, 10, 8, 60, '1 bar', 'snacks'],
  ['Granola bar', 471, 10, 64, 20, 5, 40, '1 bar', 'snacks'],
  ['Vanilla ice cream', 207, 3.5, 24, 11, 0.7, 66, '½ cup', 'snacks'],
  ['Hummus', 166, 7.9, 14.3, 9.6, 6, 30, '2 tbsp', 'snacks'],
  ['Salsa', 36, 1.5, 7, 0.2, 1.9, 32, '2 tbsp', 'snacks'],
  ['Mayonnaise', 680, 1, 0.6, 75, 0, 14, '1 tbsp', 'snacks'],
  ['Ketchup', 101, 1, 26, 0.1, 0.3, 17, '1 tbsp', 'snacks'],
  ['Ranch dressing', 450, 1, 6, 47, 0, 30, '2 tbsp', 'snacks'],
  ['Honey', 304, 0.3, 82.4, 0, 0.2, 21, '1 tbsp', 'snacks'],
  ['Maple syrup', 260, 0, 67, 0, 0, 20, '1 tbsp', 'snacks'],
  ['Strawberry jam', 250, 0.4, 65, 0.1, 1.1, 20, '1 tbsp', 'snacks'],
  ['Sugar', 387, 0, 100, 0, 0, 4, '1 tsp', 'snacks'],
  ['Cheese pizza', 266, 11, 33, 10, 2.3, 107, '1 slice', 'snacks'],
  ['French fries', 312, 3.4, 41, 15, 3.8, 117, 'medium serving', 'snacks'],
  ['Hamburger', 254, 12.9, 24.7, 11.5, 1.6, 110, '1 burger', 'snacks'],
  ['Salmon avocado roll', 160, 6, 25, 4, 2.5, 200, '6 pieces', 'snacks'],

  // Drinks
  ['Black coffee', 1, 0.1, 0, 0, 0, 240, '1 cup', 'drinks'],
  ['Latte, whole milk', 43, 2.3, 4.2, 1.7, 0, 350, 'medium', 'drinks'],
  ['Cappuccino', 33, 1.8, 3.2, 1.4, 0, 240, '1 cup', 'drinks'],
  ['Orange juice', 45, 0.7, 10.4, 0.2, 0.2, 248, '1 cup', 'drinks'],
  ['Apple juice', 46, 0.1, 11.3, 0.1, 0.2, 248, '1 cup', 'drinks'],
  ['Cola', 42, 0, 10.6, 0, 0, 355, '1 can', 'drinks'],
  ['Diet cola', 0, 0, 0, 0, 0, 355, '1 can', 'drinks'],
  ['Beer', 43, 0.5, 3.6, 0, 0, 355, '1 can', 'drinks'],
  ['Red wine', 85, 0.1, 2.6, 0, 0, 147, '1 glass', 'drinks'],
  ['Sports drink', 26, 0, 6.5, 0, 0, 591, '1 bottle', 'drinks'],
  ['Protein shake, ready to drink', 60, 9, 3, 1.2, 0, 330, '1 bottle', 'drinks'],
  ['Sparkling water', 0, 0, 0, 0, 0, 355, '1 can', 'drinks'],
];

function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export const FOODS: Food[] = ROWS.map(([name, kcalV, p, c, f, fiber, sg, sl, cat]) => ({
  id: slug(name),
  name,
  kcal: kcalV,
  p,
  c,
  f,
  fiber,
  sg,
  sl,
  cat,
}));

export const FOOD_BY_ID: Map<string, Food> = new Map(FOODS.map((food) => [food.id, food]));

export const CATEGORIES = Object.keys(CATEGORY_LABEL) as FoodCategory[];
