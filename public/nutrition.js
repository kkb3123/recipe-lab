import { source } from './nutrition-data.js';
import { displayNumber, macroShares, nutrientMatches, nutrients, recipeNutrition, sumNutrition } from './nutrition-model.js';

const byId = id => document.getElementById(id);
const statusText = { complete:'계산 완료', partial:'부분 계산', unknown:'미확인' };
const controls = { energy:byId('maxEnergy'), protein:byId('minProtein'), sodium:byId('maxSodium') };
const conditions = () => ({
  ...Object.fromEntries(Object.entries(controls).map(([key,node]) =>
    [key,node.validity.valid && node.value !== '' ? node.valueAsNumber : null])),
  documented:byId('nutritionDocumented').checked,
});
window.nutritionFilterActive = () => Object.values(conditions()).some(value => value === true || Number.isFinite(value));
window.recipeMeetsNutrition = recipe => !window.nutritionFilterActive() ||
  nutrientMatches(recipeNutrition(recipe,recipe.baseServings),conditions());

function node(tag,text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

export function renderNutritionValues(target, values) {
  const list = node('dl','');
  for (const [key,[name,unit]] of Object.entries(nutrients)) {
    const {amount,status} = values[key];
    list.append(node('dt',name),node('dd',amount === null ? statusText[status] :
      displayNumber(amount) + ' ' + unit + ' · ' + statusText[status]));
  }
  target.replaceChildren(list);
}

function renderRecipe() {
  const target = byId('recipeNutritionValues');
  const scope = byId('recipeNutritionScope').value;
  const result = recipeNutrition(selected,servings,scope);
  if (!result) {
    target.textContent = selected.baseServings === null ?
      '방송 원본 분량입니다. 기준 인분과 영양 추정치가 확인되지 않았습니다.' : '이 레시피의 영양정보는 아직 미확인입니다.';
    return;
  }
  renderNutritionValues(target,result.values);
  const shares = macroShares(result.values);
  if (shares) target.append(node('p','확인된 재료의 열량 비율 · 탄수화물 ' + displayNumber(shares[0]) +
    '% · 단백질 ' + displayNumber(shares[1]) + '% · 지방 ' + displayNumber(shares[2]) + '%'));
  const mapped = result.rows.filter(row => row.food && row.grams !== null);
  if (mapped.length) {
    const list = node('ul','');
    for (const row of mapped) list.append(node('li',row.name + ' → ' + row.food.name + ' (' + row.food.code + ')'));
    target.append(node('p','계산에 사용한 식품 코드'),list);
  }
  const unresolved = result.rows.filter(row => !row.food || row.grams === null).map(row => row.name);
  if (unresolved.length) target.append(node('p','계산에서 제외한 재료 · ' + unresolved.join(', ')));
  const link = node('a',source.name + ' ' + source.version + ' Excel · ' + source.license);
  link.href = source.url;
  target.append(link);
}

document.addEventListener('toggle',event => {
  if (event.target.id === 'recipeNutrition' && event.target.open && selected) renderRecipe();
}, true);
document.addEventListener('input',event => {
  if (event.target.id === 'recipeNutritionScope' && selected) renderRecipe();
});
const nutritionFilters = byId('nutritionFilters');
nutritionFilters.addEventListener('input',() => {
  byId('nutritionNotice').textContent = Object.values(controls).some(node => !node.validity.valid) ?
    '0 이상의 값을 입력해 주세요.' : '수치 조건은 해당 영양성분이 계산 완료인 1인분 값만 사용합니다.';
  draw();
});
byId('clearNutrition').onclick = () => {
  for (const node of Object.values(controls)) node.value = '';
  byId('nutritionDocumented').checked = false;
  byId('nutritionNotice').textContent = '영양 조건을 초기화했어요.';
  draw();
};

document.addEventListener('click',event => {
  if (!event.target.closest('#plus,#minus') || !byId('recipeNutrition')?.open) return;
  const scope = byId('recipeNutritionScope').value;
  requestAnimationFrame(() => {
    byId('recipeNutritionScope').value = scope;
    byId('recipeNutrition').open = true;
    renderRecipe();
  });
},true);
