import { ingredientId } from './fridge-model.js';
import { dateKey } from './meal-plan-model.js';
import { allergens,allergenSource,assessIngredient,forthcomingAllergens,exclusionKey,exclusionStatuses,journalKey,readPersonal,validJournalEntry,validPreference } from './personal-data.js';

const by=id=>document.getElementById(id);
const exclusions=()=>readPersonal(localStorage,exclusionKey).filter(validPreference);
const journal=()=>readPersonal(localStorage,journalKey).filter(validJournalEntry);
const recipeMap=new Map(R.map(recipe=>[recipe.id,recipe]));
const filter=by('ingredientExclusions');
const modal=by('recipeJournal');
let currentRecipe;
let editing;
let matchCache=[];
const warning='재료표 기준 정보입니다. 포장 원재료와 교차 접촉 가능성을 확인해 주세요.';

function element(tag,text) {
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}
function button(text,action) {
  const node=element('button',text);
  node.type='button';
  node.onclick=action;
  return node;
}
function showAssessment(recipe,target,choices) {
  const list=element('ul','');
  for (const {kind,label} of choices) list.append(element('li',label+' · '+exclusionStatuses[assessIngredient(recipe,kind,label)]));
  target.replaceChildren(element('p',warning),list);
}
function refreshPreferences() {
  matchCache=exclusions();
  const effective=element('optgroup','');effective.label='현재 표시 대상';
  const upcoming=element('optgroup','');upcoming.label='2028년 시행 예정 · 지금 제외 가능';
  effective.append(...allergens.map(name=>new Option(name,name)));
  upcoming.append(...forthcomingAllergens.map(name=>new Option(name,name)));
  by('excludeAllergen').replaceChildren(effective,upcoming);
  by('exclusionSaved').replaceChildren(...matchCache.map(item=>{
    const row=element('li',item.label+' ');
    row.append(button(item.label+' 제외 해제',()=>savePreferences(matchCache.filter(other=>other!==item))));
    return row;
  }));
  const details=by('allergenDetails');
  if (details?.open && selected) renderDetail();
}
function savePreferences(items) {
  try {localStorage.setItem(exclusionKey,JSON.stringify(items));refreshPreferences();draw();}
  catch {by('exclusionStatus').textContent='설정을 저장하지 못했어요.';}
}
window.recipeMeetsExclusions=recipe=>!matchCache.some(({kind,label})=>assessIngredient(recipe,kind,label)==='present');
window.recipeExclusionsActive=()=>matchCache.length>0;
window.exclusionReviewNeeded=recipe=>matchCache.some(({kind,label})=>['check','unknown'].includes(assessIngredient(recipe,kind,label)));
function addPreference(kind,label) {
  const item={kind,label:label.trim()};
  if (!validPreference(item) || matchCache.some(other=>other.kind===kind && ingredientId(other.label)===ingredientId(item.label))) return;
  savePreferences([...matchCache,item]);
}
by('addExcludedAllergen').onclick=()=>addPreference('allergen',by('excludeAllergen').value);
by('excludeForm').onsubmit=event=>{
  event.preventDefault();
  addPreference('ingredient',by('excludeName').value);
  by('excludeName').value='';
};
by('clearExcluded').onclick=()=>savePreferences([]);
window.addEventListener('storage',event=>{if(event.key===exclusionKey){refreshPreferences();draw();}});
filter.querySelector('a').href=allergenSource;
refreshPreferences();
if(matchCache.length)draw();

function renderDetail() {
  const choices=[...[...allergens,...forthcomingAllergens].map(label=>({kind:'allergen',label})),...matchCache.filter(item=>item.kind==='ingredient')];
  showAssessment(selected,by('allergenDetailsList'),choices);
}
document.addEventListener('toggle',event=>{
  if(event.target.id==='allergenDetails' && event.target.open && selected) renderDetail();
},true);

function chooseRecord(recipe,entry) {
  currentRecipe=recipe;
  editing=entry?.id;
  by('journalForm').hidden=!recipe;
  by('journalRecipe').textContent=recipe?.name ?? '';
  by('journalDate').value=entry?.date ?? dateKey(new Date());
  by('journalRating').value=entry?.rating ?? '5';
  by('journalNote').value=entry?.note ?? '';
  by('journalAgain').checked=entry?.again ?? false;
}
function renderJournal() {
  const records=journal().reverse().sort((a,b)=>b.date.localeCompare(a.date));
  if(!records.length) {
    by('journalList').replaceChildren(element('li','저장한 기록이 없어요.'));
    return;
  }
  by('journalList').replaceChildren(...records.map(entry=>{
    const recipe=recipeMap.get(entry.recipeId);
    const row=element('li','');
    row.append(element('strong',(recipe?.name || '레시피 '+entry.recipeId)+' · '+entry.date+' · 내 평점 '+entry.rating+'/5'),
      element('p',entry.note),element('small',entry.again?'다시 만들고 싶어요':''));
    if(recipe)row.append(button('기록 수정',()=>{chooseRecord(recipe,entry);by('journalDate').focus();}));
    row.append(button('기록 삭제',()=>{
      if(!confirm('이 개인 요리 기록을 삭제할까요?'))return;
      saveJournal(journal().filter(item=>item.id!==entry.id));
      if(editing===entry.id)chooseRecord(currentRecipe);
    }));
    return row;
  }));
}
function saveJournal(entries) {
  try {localStorage.setItem(journalKey,JSON.stringify(entries));renderJournal();by('journalStatus').textContent='기록을 저장했어요.';return true;}
  catch {by('journalStatus').textContent='기록을 저장하지 못했어요.';return false;}
}
function openJournal(recipe) {
  chooseRecord(recipe);
  renderJournal();
  by('journalStatus').textContent='';
  modal.showModal();
}
by('journalForm').onsubmit=event=>{
  event.preventDefault();
  if(!currentRecipe)return;
  const item={id:editing || crypto.randomUUID(),recipeId:currentRecipe.id,date:by('journalDate').value,
    rating:Number(by('journalRating').value),note:by('journalNote').value,again:by('journalAgain').checked};
  if(!validJournalEntry(item))return;
  if(saveJournal([...journal().filter(other=>other.id!==item.id),item]))chooseRecord(currentRecipe);
};
by('openPersonalJournal').onclick=()=>openJournal();
by('closePersonalJournal').onclick=()=>modal.close();
modal.addEventListener('keydown',event=>{if(event.key==='Escape')event.stopPropagation();});
by('detail').addEventListener('click',event=>{if(event.target.closest('#openRecipeJournal')&&selected)openJournal(selected);});
window.openCompletedRecipeJournal=id=>openJournal(recipeMap.get(id));
