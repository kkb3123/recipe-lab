function prepFor(r){return r.prep}
function stepsFor(r){return r.steps}

// v5.2: Only explicitly reviewed photos are displayed. Never guess via image search.
// Register additional reviewed images here, with local file and rights metadata.
const photoCache = {};
function applyPhoto(r,elements=document.querySelectorAll('[data-photo="'+r.id+'"]')){
 const p=photoCache[r.id];if(!p)return;
 elements.forEach(el=>{
  if(el.querySelector('img'))return;
  const img=document.createElement('img');img.width=600;img.height=400;img.alt=r.name+' 완성 요리 참고 이미지';img.loading='lazy';img.decoding='async';
  img.onload=()=>{el.classList.add('has-photo');};img.onerror=()=>{img.remove();el.classList.remove('has-photo');};img.src=p.thumbnail||p.url;el.prepend(img);
 });
 const a=document.getElementById('photoCredit');
 if(a&&selected?.id===r.id){a.textContent=p.credit;if(p.source){a.href="photo-credits.html#photo-"+r.id}else{a.removeAttribute('href')}}
}
function fetchPhoto(r){
 const p=REVIEWED_PHOTOS[r.id];
 if(!p)return Promise.resolve(null);
 photoCache[r.id]=p;applyPhoto(r);return Promise.resolve(p);
}
let recipePhotoObserver;
function loadPhotos(list){
 const byId=new Map(list.filter(recipe=>REVIEWED_PHOTOS[recipe.id]).map(recipe=>[String(recipe.id),recipe]));
 const load=el=>{
  const recipe=byId.get(el.dataset.photo);
  if(recipe){photoCache[recipe.id]=REVIEWED_PHOTOS[recipe.id];applyPhoto(recipe,[el]);}
 };
 recipePhotoObserver?.disconnect();
 if('IntersectionObserver' in window){
  recipePhotoObserver=new IntersectionObserver(entries=>{
   for(const {isIntersecting,target} of entries){
    if(isIntersecting){recipePhotoObserver.unobserve(target);load(target);}
   }
  },{rootMargin:'320px'});
 }
 document.querySelectorAll('#recipes [data-photo]').forEach(el=>{
  if(byId.has(el.dataset.photo)){
   if(recipePhotoObserver)recipePhotoObserver.observe(el);
   else load(el);
  }
 });
}

const $=id=>document.getElementById(id);let country='전체',type='전체',chef='전체',favsOnly=false,selected=null,servings=2;const cats=['전체','한식','일식','중식','양식'];const chefs=['전체','정호영','백종원','류수영','이연복','최현석','성시경','강레오','김강우'];const types=['전체',...Object.keys(primaryCategoryGroups)];let favorites;try{favorites=JSON.parse(localStorage.getItem('recipeLabFavorites')||'[]')}catch{favorites=[]}const save=()=>{try{localStorage.setItem('recipeLabFavorites',JSON.stringify(favorites))}catch{}};function chips(id,values,current,onSelect){
 const group=$(id);
 if(!group.firstElementChild){
   group.innerHTML=values.map(value=>`<button type="button" data-value="${value}">${value}</button>`).join('');
   group.addEventListener('click',event=>{
     const button=event.target.closest('[data-value]');
     if(button)onSelect(button.dataset.value);
   });
 }
 for(const button of group.children){
   const selected=button.dataset.value===current;
   button.classList.toggle('active',selected);
   button.setAttribute('aria-pressed',String(selected));
 }
}
const recipeSearchAliases={75:'성시경 수육 미원 보쌈',76:'평생 육개장',77:'사골 없는 사골떡국 사골 없이 떡국',78:'당장레시피 두부김치 당장 레시피 두부 김치'};
function searchKey(value){return value.normalize('NFKC').toLowerCase().replace(/[\s·_-]+/gu,'')}
const recipeSearchIndex = new Map();
function matchesRecipeQuery(recipe,query,compact){
 let indexed=recipeSearchIndex.get(recipe.id);
 if(!indexed){
   const text=[recipe.name,recipe.country,recipe.type,primaryCategoryById.get(recipe.id),recipe.chef||'',recipeSearchAliases[recipe.id]||'',...recipe.ingredients.map(item=>item.name)].join(' ').toLowerCase();
   indexed={text,compact:searchKey(text)};
   recipeSearchIndex.set(recipe.id,indexed);
 }
 return indexed.text.includes(query)||Boolean(compact&&indexed.compact.includes(compact));
}
let initialResultsPending=true;
function draw(keepExpanded=false){initialResultsPending=false;chips('categories',cats,country,v=>{country=v;favsOnly=false;updateNav();draw()});chips('chefs',chefs,chef,v=>{chef=v;favsOnly=false;updateNav();draw()});chips('types',types,type,v=>{type=v;draw()});const q=$('search').value.trim().toLowerCase(), compact=searchKey(q);
 const ingredient=$('ingredientFilter').value.trim();
 const maxMinutes=$('timeFilter').valueAsNumber;
 positionRecipeResults(Boolean(q||ingredient||Number.isFinite(maxMinutes))||($('searchOptions').open && (Boolean(window.nutritionFilterActive?.())||Boolean(window.recipeExclusionsActive?.()))));
 let list=R.filter(r=>(window.recipeMeetsNutrition?.(r)??true)&&(window.recipeMeetsExclusions?.(r)??true)&&(country==='전체'||r.country===country)&&(type==='전체'||primaryCategoryById.get(r.id)===type)&&(chef==='전체'||r.chef===chef)&&(!favsOnly||favorites.includes(r.id))&&(!q||matchesRecipeQuery(r,q,compact))&&(!ingredient||(window.recipeIngredientMatches?.(r,ingredient) ?? r.ingredients.some(item=>searchKey(item.name).includes(searchKey(ingredient)))))&&(!Number.isFinite(maxMinutes)||(Number.isFinite(r.time)&&r.time<=maxMinutes)));if($('sort').value==='quick')list.sort((a,b)=>a.time-b.time);if($('sort').value==='name')list.sort((a,b)=>a.name.localeCompare(b.name,'ko'));$('listTitle').textContent=(q||ingredient||Number.isFinite(maxMinutes))||window.nutritionFilterActive?.()||window.recipeExclusionsActive?.()?'검색 결과':favsOnly?'내 즐겨찾기':chef!=='전체'?chef+' 레시피':type!=='전체'?type:country==='전체'?'모든 레시피':country+' 레시피';$('count').textContent=list.length+'개의 레시피';
 $('empty').classList.toggle('hidden',list.length>0);
 const unfiltered = !q && !ingredient && !Number.isFinite(maxMinutes) &&
   !favsOnly && country==='전체' && type==='전체' && chef==='전체' &&
   $('sort').value==='default' && !window.nutritionFilterActive?.() &&
   !window.recipeExclusionsActive?.();
 if (keepExpanded!==true) visibleLimit=unfiltered ? homePageSize : pageSize;
 matchedRecipes=list;
 renderRecipes();
}
const homePageSize=48;
const pageSize=96;
let visibleLimit=homePageSize;
let matchedRecipes=[];
const recipeGrid=$('recipes');
const moreRecipes=$('moreRecipes');
function renderRecipes(append=false){
 const shown=matchedRecipes.slice(0,visibleLimit);
 const offset=append?recipeGrid.childElementCount:0;
 if(!append) recipeGrid.replaceChildren();
 recipeGrid.insertAdjacentHTML('beforeend',shown.slice(offset).map(r=>`<article class="recipe" data-id="${r.id}"><div class="visual" data-photo="${r.id}"><span class="food-placeholder">${r.name}</span><button class="heart ${favorites.includes(r.id)?'saved':''}" data-fav="${r.id}" aria-label="즐겨찾기">${favorites.includes(r.id)?'♥':'♡'}</button></div><div class="recipe-info" tabindex="0" role="button"><span class="tag">${r.country} · ${primaryCategoryById.get(r.id)}${r.chef?' · '+r.chef:''}</span><h3>${r.name}</h3>${r.recreation?'<small>가정용 재현</small>':''}${window.exclusionReviewNeeded?.(r)?'<small>제외 재료 확인 필요</small>':''}<p>⏱ ${r.time}분 · ${r.difficulty||'쉬운 가정식'}</p>${REVIEWED_PHOTOS[r.id]?.rights==='ai-generated'?'<small>AI 생성 참고 이미지</small>':''}</div></article>`).join(''));
 moreRecipes.hidden=shown.length>=matchedRecipes.length;
 loadPhotos(shown);
 if(append)recipeGrid.children[offset]?.querySelector('.recipe-info').focus({preventScroll:true});
}
moreRecipes.onclick=()=>{visibleLimit+=pageSize;renderRecipes(true);};
recipeGrid.addEventListener('click',event=>{
 const card=event.target.closest('.recipe');
 if(!card)return;
 if(event.target.closest('[data-fav]'))toggleFav(+card.dataset.id);
 else openRecipe(+card.dataset.id,card.querySelector('.recipe-info'));
});
recipeGrid.addEventListener('keydown',event=>{
 const info=event.target.closest('.recipe-info');
 if(!info||!['Enter',' '].includes(event.key))return;
 event.preventDefault();
 openRecipe(+info.closest('.recipe').dataset.id,info);
});
function toggleFav(id){favorites=favorites.includes(id)?favorites.filter(x=>x!==id):[...favorites,id];save();draw(true);syncHomeFavorites();if(selected?.id===id)detail()}function fmt(n){return Number(n.toFixed(2)).toLocaleString('ko-KR')}function recipeAmount(recipe,ingredient,portion){
 return ingredient.amount===null?null:recipe.baseServings===null?ingredient.amount:ingredient.amount*portion/(recipe.baseServings||1);
}
function recipeQuantity(recipe,ingredient,portion){
 const value=recipeAmount(recipe,ingredient,portion);
 return value===null||(recipe.baseServings===null&&ingredient.quantityText)?ingredient.quantityText:fmt(value)+' '+ingredient.unit;
}
function recipePortion(recipe,portion){
 return recipe.baseServings===null?'방송 원본 분량':portion+'인분';
}
function detail(){let r=selected;$('detail').innerHTML=`<div class="detail-photo" data-photo="${r.id}"><span class="food-placeholder">${r.name}</span></div><div class="detail-head"><span class="tag">${r.country} · ${primaryCategoryById.get(r.id)}${r.chef?' · '+r.chef:''}</span><h2>${r.name}</h2><div class="detail-meta">⏱ 약 ${r.time}분 · ${r.difficulty||'가정식 레시피'}</div></div><div class="detail-body"><a class="photo-credit" id="photoCredit" target="_blank" rel="noopener"></a><div class="portion"><b>인분 조절</b><button id="minus" ${r.baseServings===null?'disabled':''}>−</button><strong>${recipePortion(r,servings)}</strong><button id="plus" ${r.baseServings===null?'disabled':''}>+</button></div><h3>준비 재료</h3>${r.ingredients.map(x=>`<div class="ingredient"><span>${x.name}${x.optional?' (선택)':''}</span><b>${recipeQuantity(r,x,servings)}</b></div>`).join('')}<details id="allergenDetails"><summary>재료·알레르기 정보</summary><div id="allergenDetailsList"></div></details><details id="recipeNutrition"><summary>영양정보</summary>
<label for="recipeNutritionScope">영양정보 기준</label>
<select id="recipeNutritionScope" ${r.baseServings===null?'disabled':''}><option value="serving">1인분</option><option value="total">전체 조리량</option></select>
<p>추정치이며 제품과 조리법에 따라 달라집니다. 부분 계산은 확인된 재료만 합산합니다.</p>
<div id="recipeNutritionValues"></div></details><details id="recipeStockComparison"><summary>필요·보유·부족 수량</summary><div id="recipeStockList"></div></details><h3>재료 손질 · 사전 준비</h3><ol class="steps">${prepFor(r).map(s=>`<li>${s}</li>`).join('')}</ol><h3>차근차근 조리하기</h3><ol class="steps cook-steps">${stepsFor(r).map(s=>`<li><label class="step-check"><input type="checkbox"><span>${s}</span></label></li>`).join('')}</ol><h3>연구소 팁</h3><div class="note">💡 ${r.tip}</div><p class="source">※ ${r.baseServings===null?'방송 원문에 기준 인분이 없어 원본 계량을 사용합니다.':'재료는 '+(r.baseServings||1)+'인분 기준이며 인분 변경 시 비례 계산됩니다.'} 조리 시간은 화력과 양에 따라 달라집니다. ${r.chef?'공개된 원본을 참고해 연구소가 새로 정리한 조리 안내이며 셰프의 공식 인증을 받은 콘텐츠는 아닙니다.':'연구소 자체 작성 기본 레시피입니다.'}</p>${r.sourceNote?'<p class="source">검수 메모: '+r.sourceNote+'</p>':''}${r.sourceUrl?'<p><a class="source-link" href="'+r.sourceUrl+'" target="_blank" rel="noopener noreferrer">▶ '+(r.recreation?'참고 영상':'원본 확인')+' · '+r.sourceTitle+'</a></p>':''}<div class="actions"><button class="primary" type="button" id="startCooking">요리 시작</button><button type="button" id="openRecipeJournal">개인 요리 기록</button><button type="button" id="openCookingIssue">오류 보고서</button><button class="primary" id="detailFav">${favorites.includes(r.id)?'♥ 즐겨찾기 해제':'♡ 즐겨찾기 저장'}</button><button class="secondary" id="copy">재료 목록 복사</button><button class="secondary" id="print">인쇄하기</button></div></div>`;fetchPhoto(r);document.querySelectorAll('.step-check input').forEach(x=>x.addEventListener('change',()=>x.closest('li').classList.toggle('done',x.checked)));$('minus').onclick=()=>{servings=Math.max(1,servings-1);detail()};$('plus').onclick=()=>{servings=Math.min(12,servings+1);detail()};$('detailFav').onclick=()=>toggleFav(r.id);$('copy').onclick=async()=>{let t=`${r.name} (${recipePortion(r,servings)})\n`+r.ingredients.map(x=>`${x.name}: ${recipeQuantity(r,x,servings)}`).join('\n');try{await navigator.clipboard.writeText(t);$('copy').textContent='복사 완료!'}catch{window.prompt('재료 목록을 복사하세요',t)}};$('print').onclick=()=>window.print()}let detailReturn;
function openRecipe(id,trigger=document.activeElement,{fromHistory=false}={}){
 const recipe=R.find(r=>r.id===id);
 if(!recipe)return;
 if(!selected)detailReturn={x:window.scrollX,y:window.scrollY,trigger};
 if(!fromHistory){
   const state={...history.state,recipeLabDetail:id};
   if(selected)history.replaceState(state,'');
   else history.pushState(state,'');
 }
 selected=recipe;
 servings=2;
 detail();
 $('modal').classList.add('open');
 document.body.style.overflow='hidden';
 $('close').focus({preventScroll:true});
}
function hideRecipe(){
 if(!selected)return;
 $('modal').classList.remove('open');
 document.body.style.overflow='';
 selected=null;
 const returnPoint=detailReturn;
 detailReturn=null;
 if(returnPoint){
   returnPoint.trigger?.focus({preventScroll:true});
   window.scrollTo({left:returnPoint.x,top:returnPoint.y,behavior:'instant'});
 }
}
function close(){
 if(!selected)return;
 hideRecipe();
 if(history.state?.recipeLabDetail)history.back();
}
window.addEventListener('popstate',event=>{
 const id=event.state?.recipeLabDetail;
 if(id)openRecipe(id,document.activeElement,{fromHistory:true});
 else hideRecipe();
});
if(history.state?.recipeLabDetail){
 const {recipeLabDetail,...state}=history.state;
 history.replaceState(state,'');
}
function updateNav(){$('allBtn').classList.toggle('active',!favsOnly);$('favBtn').classList.toggle('active',favsOnly)}$('allBtn').onclick=()=>{favsOnly=false;country='전체';type='전체';chef='전체';updateNav();draw()};$('favBtn').onclick=()=>{favsOnly=true;country='전체';type='전체';chef='전체';updateNav();draw()};$('search').oninput=draw;
$('search').form.onsubmit=event=>{
 event.preventDefault();
 draw();
 if($('search').value.trim()) $('search').form.scrollIntoView({block:'start'});
};
$('sort').onchange=draw;$('close').onclick=close;$('modal').onclick=e=>{if(e.target===$('modal'))close()};document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
// Yield a paint before the initial off-screen list. User input still draws immediately.
const initialResults = () => { if (initialResultsPending) draw(); };
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    if (!initialResultsPending) return;
    if ('requestIdleCallback' in window) requestIdleCallback(initialResults, {timeout: 180});
    else setTimeout(initialResults, 0);
  });
});
function positionRecipeResults(searching){
 const discovery=$('recipeDiscovery'), results=$('recipeResults');
 if(searching && discovery.previousElementSibling!==results) discovery.before(results);
 if(!searching && discovery.nextElementSibling!==results) discovery.after(results);
}
function syncHomeFavorites(){
 document.querySelectorAll('[data-home-fav]').forEach(button=>{
   const saved=favorites.includes(+button.dataset.homeFav);
   button.setAttribute('aria-pressed',String(saved));
   button.textContent=saved?'♥':'♡';
 });
}
function warmHomeInit(){
 $('homeRecipeCount').textContent='집밥 레시피 '+R.length+'가지';
 const cards=(root,recipes,priority=false)=>{
  if(!priority)$(root).insertAdjacentHTML('beforeend',recipes.map(r=>{
   const photo=REVIEWED_PHOTOS[r.id];
   return `<article class="home-card"><button class="home-recipe" data-pop="${r.id}" type="button"><span class="home-photo" data-photo="${r.id}"><span class="food-placeholder">${r.name}</span></span><strong>${r.name}</strong><small>${[r.chef,r.time ? r.time+'분' : ''].filter(Boolean).join(' · ')}</small>${photo?.rights==='ai-generated'?'<small>AI 참고 이미지</small>':''}</button><button class="home-heart" data-home-fav="${r.id}" type="button" aria-label="${r.name} 즐겨찾기"></button></article>`;
  }).join(''));
  if(priority)for(const image of $(root).querySelectorAll('.home-photo img')){
   const frame=image.closest('.home-photo');
   const fallback=()=>{image.remove();frame.classList.remove('has-photo');};
   image.addEventListener('error',fallback,{once:true});
   if(image.complete && !image.naturalWidth)fallback();
  }
  $(root).querySelectorAll('[data-pop]').forEach(button=>{button.onclick=()=>openRecipe(+button.dataset.pop,button);button.disabled=false;});
  $(root).querySelectorAll('[data-home-fav]').forEach(button=>{button.onclick=()=>toggleFav(+button.dataset.homeFav);button.disabled=false;});
  syncHomeFavorites();
  const photos=new Map(recipes.map(recipe=>[String(recipe.id),recipe]));
  const load=el=>{
    const recipe=photos.get(el.dataset.photo);
    photoCache[recipe.id]=REVIEWED_PHOTOS[recipe.id];
    applyPhoto(recipe,[el]);
  };
  const observer='IntersectionObserver' in window ? new IntersectionObserver(entries=>{
    for(const {isIntersecting,target} of entries)if(isIntersecting){observer.unobserve(target);load(target);}
  },{rootMargin:'120px'}) : null;
  $(root).querySelectorAll('.home-photo:not(.has-photo)').forEach(el=>observer?observer.observe(el):load(el));
 };
 const getById=id=>R.find(recipe=>recipe.id===id);
 cards('popularGrid',[3,1,15,14].map(getById).filter(Boolean),true);
 cards('recentGrid',R.slice(-4).reverse());
 const month=new Date().getMonth()+1;
 const winter=month>=11||month<=2;
 $('seasonTitle').textContent=winter?'따뜻한 겨울 집밥':'계절별 추천 요리';
 cards('seasonGrid',(winter?R.filter(r=>['국·탕','찌개·전골'].includes(primaryCategoryById.get(r.id)) && REVIEWED_PHOTOS[r.id]):R.filter(r=>r.type==='반찬' && REVIEWED_PHOTOS[r.id])).slice(0,4));
 const group=Object.keys(primaryCategoryGroups);
 $('categoryGallery').innerHTML=group.map(t=>`<button type="button" data-category-type="${t}">${t}</button>`).join('');
 $('categoryGallery').addEventListener('click',event=>{
  const target=event.target.closest('[data-category-type]');
  if(!target)return;
  type=target.dataset.categoryType;
  draw();
  $('recipeResults').scrollIntoView({block:'start'});
 });
 $('ingredientFilter').oninput=draw;
 $('timeFilter').oninput=draw;
 $('resetSearch').onclick=()=>{
  $('ingredientFilter').value='';
  $('ingredientFilter').dispatchEvent(new Event('input'));
  $('timeFilter').value='';
  $('search').value='';
  $('sort').value='default';
  $('allBtn').click();
  $('clearNutrition').click();
  $('search').focus();
 };
}
warmHomeInit();
// v13: shopping list and favorites backup. No external services; stored on this device.
(function(){
 const key='recipeLabShoppingV13';
 const read=()=>{try{return JSON.parse(localStorage.getItem(key)||'{}')}catch{return {}}};
 const write=x=>{try{localStorage.setItem(key,JSON.stringify(x))}catch{}};
 const wholePurchaseUnits=new Set(['개','장','대','모','마리']);
 function shoppingLabel(key,label){
  const [name,unit]=key.split('|');
  if(!wholePurchaseUnits.has(unit) || !label.startsWith(name+' ') || !label.endsWith(' '+unit)) return label;
  const quantity=Number(label.slice(name.length+1,-unit.length-1));
  if(!Number.isFinite(quantity) || quantity<=0 || Number.isInteger(quantity)) return label;
  return `${name} ${Math.ceil(quantity)}${unit} (필요량 ${quantity}${unit})`;
 }
 const safe=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const toolbar=document.createElement('div');toolbar.className='v13-tools';
 toolbar.innerHTML='<button type="button" id="v13Shopping">🛒 장보기 목록</button><button type="button" id="v13Backup">♡ 즐겨찾기 백업</button><button type="button" id="v13Restore">↥ 즐겨찾기 복원</button><button type="button" id="openPersonalJournal">내 요리 기록</button><button type="button" id="backupAllData">통합 백업</button><button type="button" id="restoreAllData">통합 복원</button><input id="allDataFile" type="file" accept="application/json,.json" hidden><input id="v13File" type="file" accept="application/json,.json" hidden>';
 $('chefs').closest('section').before(toolbar);
 const panel=document.createElement('section');panel.className='v13-panel hidden';panel.id='v13Panel';toolbar.insertAdjacentElement('afterend',panel);
 function download(name,data){const blob=new Blob([data],{type:'application/json;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)}
 function render(){const data=read(),entries=Object.entries(data);panel.innerHTML='<h3>우리 집 장보기 목록</h3><div class="v13-count">'+entries.filter(([k,v])=>!v.done).length+'개 남음 · 기기에 저장됩니다</div>'+(entries.length?entries.map(([k,v])=>'<label><input type="checkbox" data-shop="'+safe(k)+'" '+(v.done?'checked':'')+'><span class="'+(v.done?'checked':'')+'">'+safe(shoppingLabel(k,v.label))+'</span></label>').join(''):'<p>레시피 상세 화면에서 「장보기 목록에 담기」를 눌러주세요.</p>')+'<div class="v13-actions"><button id="v13Copy" type="button">목록 복사</button><button id="registerPantryPurchases" type="button">완료 항목 냉장고 등록</button><button id="v13Clear" type="button">완료 항목 지우기</button><button id="v13Close" type="button">닫기</button></div>';
 panel.querySelectorAll('[data-shop]').forEach(el=>el.onchange=()=>{const x=read();if(x[el.dataset.shop])x[el.dataset.shop].done=el.checked;write(x);render()});
 panel.querySelector('#v13Clear').onclick=()=>{const x=read(),removed=Object.keys(x).filter(k=>x[k].done);removed.forEach(k=>delete x[k]);write(x);window.dispatchEvent(new CustomEvent('recipe-shopping-cleared',{detail:removed}));render()};
 panel.querySelector('#v13Close').onclick=()=>panel.classList.add('hidden');
 panel.querySelector('#v13Copy').onclick=async()=>{const t=Object.entries(read()).filter(([,item])=>!item.done).map(([key,item])=>'□ '+shoppingLabel(key,item.label)).join('\n');try{await navigator.clipboard.writeText(t);alert('장보기 목록을 복사했어요.')}catch{prompt('복사하세요',t)}};
 }
 window.addEventListener('recipe-shopping-updated',()=>{if(!panel.classList.contains('hidden'))render()});
 document.getElementById('v13Shopping').onclick=()=>{render();panel.classList.toggle('hidden');if(!panel.classList.contains('hidden'))panel.scrollIntoView({behavior:'smooth',block:'center'})};
 document.getElementById('v13Backup').onclick=()=>{let ids=[];try{ids=JSON.parse(localStorage.getItem('recipeLabFavorites')||'[]')}catch{}download('recipe-lab-favorites.json',JSON.stringify({app:'recipe-lab',version:1,favorites:ids},null,2))};
 const input=document.getElementById('v13File');document.getElementById('v13Restore').onclick=()=>input.click();
 input.onchange=async()=>{try{const obj=JSON.parse(await input.files[0].text());if(obj.app!=='recipe-lab'||!Array.isArray(obj.favorites))throw Error('파일 형식이 맞지 않습니다');const ids=[...new Set(obj.favorites.filter(Number.isInteger))];if(!confirm('현재 즐겨찾기를 백업 파일의 '+ids.length+'개 항목으로 바꿀까요?'))return;localStorage.setItem('recipeLabFavorites',JSON.stringify(ids));location.reload()}catch(e){alert('복원할 수 없습니다: '+e.message)}finally{input.value=''}};
 // Attach to the existing detail rendering without modifying recipe data or portion calculations.
 const orig=window.detail;if(typeof orig==='function'){
 window.detail=function(){orig();const actions=document.querySelector('#detail .actions');if(!actions)return;
 const b=document.createElement('button');b.type='button';b.className='v13-shop-btn';b.textContent='🛒 장보기 목록에 담기';actions.prepend(b);
 b.onclick=()=>{if(!selected)return;const r=selected,x=read();const amounts=new Map();for(const i of r.ingredients){const k=i.name+'|'+i.unit,amount=recipeAmount(r,i,servings);amounts.set(k,amount===null?i.quantityText:(typeof amounts.get(k)==='number'?amounts.get(k):0)+amount);}
 for(const [k,value] of amounts){const [name,unit]=k.split('|');const quantity=typeof value==='number'?Number(value.toFixed(2))+' '+unit:value;x[k]={label:name+' '+quantity,done:false};}write(x);b.textContent='✓ 장보기 목록에 담았어요';};
 }
 }
})();
