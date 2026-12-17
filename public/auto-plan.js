import { dateKey } from './meal-plan-model.js';
import { readPlanner, propose, commitPlan, previewPrice, previewEnd, hasPlus } from './auto-plan-model.js';

const markup = `
<div class="ap-head">
  <div><small>레시피 연구소  /  식단 관리</small><h2 id="apTitle">냉장고로 식단 짜기</h2></div>
  <button type="button" id="apClose">닫기</button>
</div>
<div class="ap-stock"><span id="apInfo"></span><button id="apEdit" type="button">재료 변경</button></div>
<div class="ap-body">
  <div class="ap-grid">
    <label>시작 날짜<input id="apStart" type="date" min="1000-01-01" max="9999-12-24"></label>
    <label>끼니<select id="apMeal"><option>아침</option><option>점심</option><option selected>저녁</option><option value="전체">하루 세 끼</option></select></label>
  </div>
  <fieldset><legend>추천 기간</legend><div class="ap-seg">
    <button type="button" data-days="1" aria-pressed="true">하루</button>
    <button type="button" data-days="3" aria-pressed="false">3일</button>
    <button type="button" data-days="7" aria-pressed="false">7일</button>
  </div></fieldset>
  <label>재료 조건<select id="apMode">
    <option value="present">있는 재료만 · 수량 미확인 포함</option>
    <option value="exact">수량까지 충분한 메뉴만</option>
    <option value="extra">부족한 재료 최대 2개 허용</option>
  </select></label>
  <div id="apExtras" hidden><label><input type="checkbox" id="apFast"> 20분 이내</label><label><input type="checkbox" id="apPrefer"> 즐겨찾기 우선</label></div>
  <details id="apOffer"><summary id="apSummary"></summary>
    <p>무료로 한 끼씩 횟수 제한 없이 추천받고 일주일 식단을 직접 편집할 수 있어요.</p>
    <p>프리미엄은 3일·7일 식단, 하루 세 끼, 20분 이내와 즐겨찾기 우선 옵션을 열어 줍니다.</p>
    <p id="apUntil"></p>
    <button id="apSwitch" type="button"></button>
    <p>개발용 체험입니다. 결제·자동 갱신 없이 이 화면을 새로고침하면 무료로 돌아갑니다. 저장한 식단은 유지됩니다.</p>
  </details>
  <p class="ap-caption">기본 양념도 선택한 것만 계산해요. 기간 내 기존 식단은 그대로 두고, 재료는 미리 차감하지 않아요.</p>
  <p id="apWarning" hidden></p>
  <button id="apRun" type="button" class="ap-primary">메뉴 추천받기</button>
  <p id="apMsg" role="status" tabindex="-1"></p>
  <div id="apResults"></div>
  <button id="apSave" type="button" class="ap-primary" hidden></button>
</div>`;

export function installAutoPlan({recipes,storage,edit,saved}) {
  const panel=document.createElement('dialog');
  panel.id='autoPlan';
  panel.setAttribute('aria-labelledby','apTitle');
  panel.innerHTML=markup;
  document.body.append(panel);
  const by=id=>panel.querySelector('#ap'+id);
  const buttons=[...panel.querySelectorAll('[data-days]')];
  const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
  let until=0,days=1,context,options,result,pending;
  let omit=[];
  function reset() {
    by('Results').replaceChildren();
    by('Save').hidden=true;
    by('Msg').textContent='';
    result=null;
  }
  function announce(text) {
    by('Msg').textContent=text;
    by('Msg').focus();
  }
  function period(n) {
    days=n;
    for (const b of buttons) b.setAttribute('aria-pressed',String(Number(b.dataset.days)===n));
    reset();
  }
  function refresh() {
    const paid=hasPlus(until);
    if (!paid) {
      period(1);
      by('Prefer').checked=by('Fast').checked=false;
      if (by('Meal').value==='전체') by('Meal').value='저녁';
    }
    by('Extras').hidden=!paid;
    by('Summary').textContent=(paid?'프리미엄 체험 중':'무료 이용 중 · 프리미엄 보기')+'  /  월 '+previewPrice.toLocaleString('ko-KR')+'원(안)';
    by('Switch').textContent=paid?'무료로 돌아가기':'프리미엄 체험 켜기 · 결제 없음';
    by('Until').textContent=paid?'이용 종료 예시 · '+dateKey(new Date(until)):'';
    buttons.slice(1).forEach(b=>b.textContent=b.dataset.days+'일'+(paid?'':' · PLUS'));
    by('Meal').querySelector('[value="전체"]').textContent='하루 세 끼'+(paid?'':' · PLUS');
  }
  function offer(request) {
    pending=request;
    by('Offer').open=true;
    by('Switch').focus();
  }
  by('Switch').onclick=()=>{
    const enable=!hasPlus(until);
    until=enable?previewEnd(new Date()):0;
    reset();
    refresh();
    if (enable && pending) pending();
    pending=null;
    by('Offer').open=false;
    by('Run').focus();
    announce(enable?'프리미엄 체험을 켰어요. 실제 청구액은 0원입니다.':'무료로 돌아왔어요. 저장된 식단은 그대로예요.');
  };
  by('Offer').addEventListener('toggle',()=>{if(!by('Offer').open) pending=null;});
  for (const button of buttons) button.onclick=()=>{
    const n=Number(button.dataset.days);
    if(n>1 && !hasPlus(until)) return offer(()=>period(n));
    pending=null;
    period(n);
  };
  for (const name of ['Meal','Start','Mode','Fast','Prefer']) by(name).onchange=()=>{
    pending=null;
    reset();
    if (by('Meal').value==='전체' && !hasPlus(until)) {
      by('Meal').value='저녁';
      offer(()=>{by('Meal').value='전체';});
    }
  };
  function read() {
    context=readPlanner(storage);
    const count=context.pantry.filter(id=>context.stock[id]?.amount!==0).length;
    by('Info').textContent='보유 재료 '+count+'종  ·  가족 '+context.plan.family+'인분';
    by('Warning').hidden=!context.preferences.length;
    by('Warning').textContent='제외 설정 적용 중 · 포함·추가 확인·정보 미확인 메뉴는 추천에서 제외해요. 실제 포장 원재료도 확인해 주세요.';
    return count;
  }
  const quantity=(n,unit)=>Number(n.toFixed(3))+' '+unit;
  function show() {
    reset();
    try {
      if (!read()) return announce('냉장고에 재료를 먼저 추가해 주세요. 수량이 0인 재료는 제외해요.');
      if (!by('Start').checkValidity() || !by('Start').value) return announce('시작 날짜를 확인해 주세요.');
      options={start:by('Start').value,days,meal:by('Meal').value,mode:by('Mode').value,
        fast:by('Fast').checked,prefer:by('Prefer').checked,omit};
      result=propose(recipes,context,options,until);
    } catch (e) {
      return announce(e.message.includes('프리미엄')?e.message:'저장된 식단·재료 또는 날짜를 확인해 주세요. 기존 데이터는 그대로예요.');
    }
    const {suggestions,occupied,vacant}=result;
    const host=by('Results');
    for (const {key,recipe,rows,missing,uncertain} of suggestions) {
      const card=node('article','');
      const [date,meal]=key.split('/');
      const serving=recipe.baseServings===null?'방송 원본 분량':context.plan.family+'인분';
      card.append(node('small',date.slice(5).replace('-','월 ')+'일 '+meal+'  /  '+serving+(recipe.time?' · '+recipe.time+'분':'')),node('h3',recipe.name));
      if(missing.length) card.append(node('p','부족 · '+missing.map(i=>i.name+' '+(i.need===null?i.quantityText:quantity(i.need,i.unit))).join(', ')));
      if(uncertain.length) card.append(node('p','수량 확인 · '+uncertain.map(i=>i.name).join(', ')));
      if(!missing.length && !uncertain.length) card.append(node('p','재료와 수량이 모두 충분해요.'));
      const detail=node('details','');
      detail.append(node('summary','필요한 재료 '+rows.length+'종 보기'),node('p',rows.map(i=>i.name+' '+(i.amount===null?i.quantityText:quantity(i.amount,i.unit))).join(' · ')));
      const skip=node('button','이번 추천에서 빼기');
      skip.type='button';
      skip.setAttribute('aria-label',recipe.name+' 이번 추천에서 빼기');
      skip.onclick=()=>{omit.push(recipe.id);show();};
      card.append(detail,skip);
      host.append(card);
    }
    by('Save').hidden=!suggestions.length;
    by('Save').textContent=suggestions.length+'끼 식단에 저장';
    const status=['추천 '+suggestions.length+'끼',occupied?'기존 '+occupied+'끼 유지':'',vacant?'조건에 맞는 메뉴가 없어 '+vacant+'끼 비움':''].filter(Boolean).join(' · ');
    announce(status+(vacant?'\n재료 조건을 바꾸거나 냉장고를 확인해 주세요.':'')+(omit.length?'\n다시 추천받으면 뺀 메뉴도 포함됩니다.':''));
  }
  by('Run').onclick=()=>{omit=[];show();};
  by('Save').onclick=()=>{
    if (!result) return;
    let next;
    try {next=commitPlan(storage,context,result,options,until);}
    catch(e) {by('Save').hidden=true;return announce(e.message.includes('다시')?e.message:'식단을 저장하지 못했어요. 저장 공간을 확인해 주세요.');}
    const start=options.start,count=result.suggestions.length;
    reset();panel.close();saved(next,start,count);
  };
  by('Close').onclick=()=>panel.close();
  by('Edit').onclick=()=>{panel.close();edit();};
  panel.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  return start=>{
    pending=null;
    by('Start').value=start||dateKey(new Date());
    by('Offer').open=false;
    reset();refresh();
    panel.showModal();
    panel.scrollTop=0;
    try {read();} catch {by('Info').textContent='저장 정보 확인 필요';announce('식단이나 재료 정보를 읽을 수 없어요. 기존 데이터는 그대로예요.');}
  };
}
