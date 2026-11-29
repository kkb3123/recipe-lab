import { foods } from './nutrition-data.js';

export const nutrients = {
  energy:['열량','kcal'], carbs:['탄수화물','g'], protein:['단백질','g'], fat:['지방','g'],
  saturated:['포화지방','g'], sugars:['당류','g'], fibre:['식이섬유','g'], sodium:['나트륨','mg'],
};

// Use exact recipe ingredient names. Omissions keep the result partial.
export const pilots = {
  52: { 소면:'207' },
  53: { 연어:'2410' },
  56: { '홀 토마토':'1233', 버터:'3336' },
  57: { 파스타면:'215', 버터:'3336' },
  58: { 버터:'3336' },
  59: {},
  60: {},
  62: { 파스타면:'215', 버터:'3336' },
};
export function grams(ingredient) {
  if (!Number.isFinite(ingredient.amount) || ingredient.amount <= 0) return null;
  return ingredient.unit === 'g' ? ingredient.amount : ingredient.unit === 'kg' ? ingredient.amount * 1000 : null;
}

export function calculateNutrition(ingredients, mapping, factor = 1, omitSodium = []) {
  const rows = ingredients.map(ingredient => {
    const food = Object.hasOwn(mapping,ingredient.name) ? foods[mapping[ingredient.name]] : null;
    return { name:ingredient.name, food, grams:grams(ingredient) };
  });
  const values = {};
  for (const key of Object.keys(nutrients)) {
    const known = rows.filter(row => row.grams !== null && Number.isFinite(row.food?.per100g[key]) &&
      (key !== 'sodium' || !omitSodium.includes(row.name)));
    const total = known.reduce((sum,row) => sum + row.grams / 100 * row.food.per100g[key],0);
    values[key] = {
      amount: known.length ? total * factor : null,
      status: !known.length ? 'unknown' : known.length === rows.length ? 'complete' : 'partial',
    };
  }
  return { values, rows };
}

export function recipeNutrition(recipe, quantity, scope = 'serving') {
  if (!Object.hasOwn(pilots,recipe.id) || !Number.isFinite(recipe.baseServings) ||
      !Number.isFinite(quantity) || quantity <= 0) return null;
  return calculateNutrition(recipe.ingredients,pilots[recipe.id],(scope === 'serving' ? 1 : quantity) / recipe.baseServings,
    recipe.id === 52 ? ['소면'] : ['버터']);
}

export function nutrientMatches(result, conditions) {
  const keys = ['energy','protein','sodium'].filter(key => Number.isFinite(conditions[key]));
  if (conditions.documented && !Object.values(result?.values ?? {}).some(value => value.amount !== null)) return false;
  return keys.every(key => {
    const value = result?.values[key];
    return value?.status === 'complete' &&
      (key === 'protein' ? value.amount >= conditions[key] : value.amount <= conditions[key]);
  });
}

export function sumNutrition(results) {
  return Object.fromEntries(Object.keys(nutrients).map(key => {
    const values = results.map(result => result?.values[key]);
    const known = values.filter(value => Number.isFinite(value?.amount));
    const amount = known.length ? known.reduce((sum,value) => sum + value.amount,0) : null;
    const status = !known.length ? 'unknown' : known.length === values.length && known.every(value => value.status === 'complete') ? 'complete' : 'partial';
    return [key,{ amount,status }];
  }));
}

export function macroShares(values) {
  const contributions = [values.carbs,values.protein,values.fat];
  if (contributions.some(value => !Number.isFinite(value?.amount))) return null;
  const calories = contributions.map(({amount},i) => amount * (i === 2 ? 9 : 4));
  const total = calories.reduce((a,b) => a+b,0);
  return total > 0 ? calories.map(value => 100*value/total) : null;
}

export function displayNumber(value) {
  return new Intl.NumberFormat('ko-KR',{maximumFractionDigits:1}).format(value);
}
