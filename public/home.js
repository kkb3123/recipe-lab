import { ingredientId } from './fridge-model.js';
import { cookingSessionsKey, getCookingSessions, isCurrentSession } from './cooking-session-model.js';

const byId = id => document.getElementById(id);
const tabs = [...document.querySelectorAll('[data-tab]')];
const my = byId('homeMy');

const ingredientFilter = byId('ingredientFilter');
const ingredientShortcuts = byId('quickIngredients');
const ingredientFamilies = new Map([
  ['돼지고기', /돼지고기|돼지앞다리|삼겹살|목살|항정살/],
  ['소고기', /소고기|쇠고기|소불고기|소양지/],
  ['닭고기', /닭고기|닭다리|닭가슴살|닭정육|닭날개|손질닭|닭볶음탕용닭|^닭$/],
  ['달걀', /달걀|계란/],
  ['두부', /두부/],
  ['감자', /^(?:손질한|껍질벗긴)?감자$/],
  ['양파', /양파/],
  ['김치', /김치(?!국물)/],
]);
const ingredientTerms = value => value.split(/[,，+]/u).map(word=>word.trim()).filter(Boolean);
const normalizedIngredients = new WeakMap();
window.recipeIngredientMatches = (recipe,value) => {
  let names = normalizedIngredients.get(recipe);
  if (!names) {
    names = recipe.ingredients.map(({name})=>ingredientId(name.replace(/\([^)]*\)/gu,'')));
    normalizedIngredients.set(recipe,names);
  }
  return ingredientTerms(value).every(word=>{
    const id = ingredientId(word);
    const family = ingredientFamilies.get(id);
    return names.some(name=>family ? family.test(name) : name.includes(id));
  });
};
ingredientShortcuts.replaceChildren(...[...ingredientFamilies.keys()].filter(name=>
  R.some(recipe=>window.recipeIngredientMatches(recipe,name))
).map(name=>{
  const button=document.createElement('button');
  button.type='button';
  button.textContent=name;
  button.setAttribute('aria-pressed','false');
  button.onclick=()=>{
    const terms=ingredientTerms(ingredientFilter.value);
    const retained=terms.filter(word=>ingredientId(word)!==name);
    if (retained.length===terms.length) retained.push(name);
    ingredientFilter.value=retained.join(', ');
    ingredientFilter.dispatchEvent(new Event('input'));
    ingredientShortcuts.scrollIntoView({block:'nearest'});
  };
  return button;
}));
ingredientFilter.addEventListener('input',()=>{
  const selected=new Set(ingredientTerms(ingredientFilter.value).map(ingredientId));
  for(const button of ingredientShortcuts.children){
    const active=selected.has(button.textContent);
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  }
});

function activate(tab) {
  for (const button of tabs) {
    const selected = tab === button.dataset.tab;
    button.classList.toggle('active', selected);
    if (selected) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
}

const goToRecipes = () => byId('recipeResults').scrollIntoView({ block:'start' });
const actions = {
  home() { byId('allBtn').click(); window.scrollTo({ top:0 }); },
  recipes() { byId('allBtn').click(); goToRecipes(); },
  fridge() { byId('openFridge').click(); },
  meal() { byId('openMealPlan').click(); },
  my() { my.showModal(); },
  shopping() {
    const panel = byId('v13Panel');
    if (panel.classList.contains('hidden')) byId('v13Shopping').click();
    else panel.scrollIntoView({block:'center'});
  },
  favorites() { byId('favBtn').click(); activate('recipes'); goToRecipes(); },
  exclusions() {
    byId('searchOptions').open = true;
    byId('ingredientExclusions').open = true;
    byId('ingredientExclusions').querySelector('summary').focus();
  },
};

document.addEventListener('click', event => {
  const button = event.target.closest('[data-tab],[data-action],#homeMy [data-target]');
  if (!button) return;
  if (my.contains(button)) my.close();
  const { tab, action, target } = button.dataset;
  if (tab) activate(tab);
  if (target) byId(target).click();
  else actions[tab || action]?.();
});

document.querySelectorAll('button[data-tab],button[data-action]').forEach(button => { button.disabled = false; });

for (const id of ['fridgeDialog','mealPlan','homeMy']) {
  byId(id).addEventListener('close', () => {
    if (tabs.some(button => button.classList.contains('active') && ['fridge','meal','my'].includes(button.dataset.tab))) activate('home');
  });
}

function refreshResume() {
  let sessions = {};
  try { sessions = getCookingSessions(localStorage); } catch {}
  byId('resumeAtHome').hidden = !R.some(recipe => {
    const session = sessions[recipe.id];
    return isCurrentSession(session,recipe) && session.step < recipe.steps.length;
  });
}
refreshResume();
byId('cookingMode').addEventListener('close', refreshResume);
byId('cookingHistory').addEventListener('close', refreshResume);
window.addEventListener('storage', event => {
  if (event.key === cookingSessionsKey || event.key === null) refreshResume();
});

const status = byId('offlineStatus');
if ('serviceWorker' in navigator) {
  function report() {
    status.textContent = navigator.onLine ? '오프라인 열람 준비 완료' : '오프라인 상태 · 이 기기에서 저장된 기능을 사용할 수 있어요.';
  }
  status.textContent = '오프라인 열람을 준비하고 있어요.';
  const prepare = () => {
    clearTimeout(idlePreparation);
    window.removeEventListener('pointerdown',prepare);
    window.removeEventListener('keydown',prepare);
    navigator.serviceWorker.register('./recipe-worker.js').then(registration => {
      if (registration.active) return report();
      const worker = registration.installing || registration.waiting;
      if (!worker) throw Error('Offline installation did not start');
      worker.addEventListener('statechange',() => {
        if (worker.state === 'activated') report();
        if (worker.state === 'redundant') unavailable();
      });
    }).catch(unavailable);
  };
  function unavailable() {
    status.textContent = '오프라인 준비에 실패했어요. 인터넷 연결 후 다시 열어 주세요.';
  }
  const idlePreparation = setTimeout(prepare,8000);
  window.addEventListener('pointerdown',prepare,{once:true});
  window.addEventListener('keydown',prepare,{once:true});
  navigator.serviceWorker.getRegistration().then(registration => {
    if (registration?.active) report();
  }).catch(unavailable);
  window.addEventListener('online',() => { if (navigator.serviceWorker.controller) report(); });
  window.addEventListener('offline',() => { if (navigator.serviceWorker.controller) report(); });
} else {
  status.textContent = '이 브라우저에서는 오프라인 열람을 지원하지 않아요.';
}
