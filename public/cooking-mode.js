import { renderCookingStock } from './pantry-quantity.js';
import { usageFromRecipe } from './pantry-quantity-model.js';
import { cookingDeductionUpdate, cookingIssueReport, cookingSessionsKey, createCookingSession,
  finishStep, getCookingSessions, isCurrentSession, sessionTimer } from './cooking-session-model.js';
let stockReceipt;
let session;
let cookingServings;
let persisted = false;
let timerEnded = false;
const dialog = document.querySelector('#cookingMode');
const find = selector => dialog.querySelector(selector);
const title = find('h2');
const progress = find('#cookingProgress');
const instruction = find('#cookingInstruction');
const ingredients = find('#cookingIngredients');
const previous = find('#cookingPrevious');
const next = find('#cookingNext');
const duration = find('#cookingDuration');
const clock = find('#cookingClock');
const timerAction = find('#cookingTimerAction');
const timerStatus = find('#cookingTimerStatus');
const history = document.querySelector('#cookingHistory');
const historyList = history.querySelector('ul');
const issue = document.querySelector('#cookingIssue');
const wakeStatus = find('#cookingWakeStatus');

let recipe;
let index;
let remaining = 0;
let deadline = 0;
let interval;
let wakeLock;
let wakeRequest = false;
let largeText = false;

function showStep({ focus = false } = {}) {
  const complete = index === recipe.steps.length;
  title.textContent = complete ? '요리 완료' : recipe.name;
  progress.textContent = complete ? `${recipe.steps.length}단계 완료` : `${index + 1} / ${recipe.steps.length}단계`;
  instruction.textContent = complete ? '모든 조리 단계를 마쳤어요.' : recipe.steps[index];
  previous.disabled = index === 0;
  next.textContent = complete ? '레시피로 돌아가기' : index === recipe.steps.length - 1 ? '요리 완료' : '다음 단계';
  find('#cookingIngredientSection').hidden = complete;
  const review = find('#cookingStockReview');
  review.hidden = !complete;
  const journalButton = find('#cookingJournal');
  journalButton.hidden = !complete;
  journalButton.onclick = () => window.openCompletedRecipeJournal(recipe.id);
  if (complete) renderCookingStock(review,usageFromRecipe(recipe,cookingServings),stockReceipt);
  find('#cookingSavedProgress').textContent = '완료 단계 ' + session.completedSteps.length + ' / ' + recipe.steps.length;
  ingredients.replaceChildren();
  if (!complete) {
    // Older recipes store prose steps. Exact mentions are shown first and the
    // full ingredient list remains available for grouped references.
    const stepText = recipe.steps[index];
    const matched = recipe.ingredients.filter(ingredient => {
      const name = ingredient.name.split('(')[0].trim();
      const literal = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const delimiters = '[ ,·/&:;.!?~–—+]';
      return new RegExp(`(?:^|${delimiters})${literal}(?:(?:으로|로|에서|에|은|는|이|가|을|를|과|와|도|만|부터|까지))?(?=$|${delimiters})`).test(stepText);
    });
    const exact = (VERIFIED_STEP_AMOUNTS[recipe.id]?.[index] ?? []).map(([name, amount, unit]) => ({
      name, amount, unit, ...(amount === null ? {quantityText: unit} : {}),
    }));
    const remaining = matched.filter(item => !exact.some(part => part.name === item.name));
    find('#cookingIngredientHeading').textContent = `이 단계에서 언급된 재료 · ${recipePortion(recipe,cookingServings)}`;
    ingredients.append(...exact.map(item => ingredientRow(item, '단계 투입량 · ')),
      ...remaining.map(item => ingredientRow(item, '전체 기준 · ')));
    find('#cookingIngredientEmpty').hidden = ingredients.children.length > 0;
    find('#cookingQuantityNote').hidden = remaining.length === 0;
    find('#cookingAllIngredients').replaceChildren(...recipe.ingredients.map(item => ingredientRow(item)));
  }
  if (focus) progress.focus();
}

function ingredientRow(ingredient, prefix = '') {
  const item = document.createElement('li');
  item.textContent = `${prefix}${ingredient.name} ${recipeQuantity(recipe,ingredient,cookingServings)}`;
  return item;
}

function refreshTimer() {
  if (deadline) {
    remaining = Math.max(0, deadline - Date.now());
    if (remaining === 0) {
      deadline = 0;
      timerEnded = true;
      clearInterval(interval);
      timerStatus.textContent = '타이머가 끝났어요.';
      saveSession();
    }
  }
  const seconds = Math.ceil(remaining / 1000);
  clock.textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  timerAction.textContent = deadline ? '일시정지' : remaining ? '재개' : '시작';
}

function resetTimer() {
  clearInterval(interval);
  deadline = 0;
  remaining = 0;
  timerEnded = false;
  timerStatus.textContent = '';
  duration.setCustomValidity('');
  refreshTimer();
  if (dialog.open) saveSession();
}

function startTimer() {
  const minutes = duration.valueAsNumber;
  if (!remaining && (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440)) {
    duration.setCustomValidity('0분 초과, 1440분 이하의 시간을 입력하세요.');
    duration.reportValidity();
    return;
  }
  duration.setCustomValidity('');
  remaining ||= minutes * 60000;
  deadline = Date.now() + remaining;
  timerEnded = false;
  timerStatus.textContent = '';
  interval = setInterval(refreshTimer, 250);
  refreshTimer();
  saveSession();
}

function saveSession() {
  if (!session) return;
  const status = find('#cookingSaveStatus');
  try {
    const sessions = getCookingSessions(localStorage);
    const previous = sessions[session.recipeId];
    if (persisted && previous?.token !== session.token) throw Error('Session changed');
    session = { ...session,step:index,deadline,remaining,timerEnded,deducted:Boolean(session.deducted || previous?.deducted) };
    localStorage.setItem(cookingSessionsKey,JSON.stringify({...sessions,[session.recipeId]:session}));
    persisted = true;
    status.textContent = '';
  } catch {
    status.textContent = '요리 기록을 저장하지 못했어요. 이 화면에서만 계속할 수 있습니다.';
  }
}

function openSession(nextRecipe, portion) {
  if (dialog.open) return;
  recipe = nextRecipe;
  let prior;
  try { prior = getCookingSessions(localStorage)[recipe.id]; } catch {}
  persisted = isCurrentSession(prior,recipe);
  session = persisted ? prior : createCookingSession(recipe,portion,crypto.randomUUID());
  cookingServings = session.servings;
  index = session.step;
  const clock = sessionTimer(session,Date.now());
  remaining = clock.remaining;
  deadline = clock.ended ? 0 : session.deadline;
  timerEnded = clock.ended;
  duration.value = '5';
  timerStatus.textContent = timerEnded ? '타이머가 끝났어요.' : '';
  refreshTimer();
  if (deadline) interval = setInterval(refreshTimer,250);
  saveSession();
  stockReceipt = {
    rendered:false,
    deducted:session.deducted,
    prepare:() => {
      const updates = cookingDeductionUpdate(getCookingSessions(localStorage),session);
      return updates ? { [cookingSessionsKey]:updates } : null;
    },
    saved:() => { session.deducted = true; },
  };
  find('#cookingIngredientsDetails').open = false;
  showStep();
  wakeStatus.textContent = '';
  dialog.showModal();
  progress.focus();
  void keepScreenOn();
}

async function keepScreenOn() {
  if (!dialog.open || document.visibilityState !== 'visible' || wakeLock || wakeRequest) return;
  if (!navigator.wakeLock) {
    wakeStatus.textContent = '이 브라우저는 화면 꺼짐 방지를 지원하지 않아요.';
    return;
  }
  wakeRequest = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (!dialog.open || document.visibilityState !== 'visible') {
      await lock.release();
      return;
    }
    wakeLock = lock;
    wakeStatus.textContent = '화면 꺼짐 방지 사용 중';
    lock.addEventListener('release', () => {
      if (wakeLock !== lock) return;
      wakeLock = undefined;
      if (dialog.open) wakeStatus.textContent = '화면 꺼짐 방지가 해제됐어요.';
    }, { once: true });
  } catch {
    if (dialog.open) wakeStatus.textContent = '화면 꺼짐 방지를 켤 수 없어요. 기기 설정을 확인해 주세요.';
  } finally {
    wakeRequest = false;
  }
}

document.querySelector('#detail').addEventListener('click', event => {
  if (event.target.closest('#startCooking') && selected) openSession(selected,servings);
  if (event.target.closest('#openCookingIssue') && selected) openIssue(selected);
});

find('#cookingExit').onclick = () => dialog.close();
previous.onclick = () => { index--; saveSession(); showStep({ focus:true }); };
next.onclick = () => {
  if (index === recipe.steps.length) { dialog.close(); return; }
  session = finishStep(session,recipe);
  index = session.step;
  saveSession();
  showStep({ focus:true });
};
find('#cookingTextSize').onclick = event => {
  largeText = !largeText;
  dialog.classList.toggle('cooking-large', largeText);
  event.currentTarget.setAttribute('aria-pressed', String(largeText));
};
for (const button of dialog.querySelectorAll('[data-minutes]')) {
  button.onclick = () => { duration.value = button.dataset.minutes; resetTimer(); };
}
duration.oninput = resetTimer;
find('#cookingTimerReset').onclick = resetTimer;
timerAction.onclick = () => {
  refreshTimer();
  if (deadline) {
    deadline = 0;
    clearInterval(interval);
    refreshTimer();
    saveSession();
  } else {
    startTimer();
  }
};
dialog.addEventListener('keydown', event => {
  // Escape should close the cooking dialog without closing the underlying recipe.
  if (event.key === 'Escape') event.stopPropagation();
});
dialog.addEventListener('close', () => {
  clearInterval(interval);
  const lock = wakeLock;
  wakeLock = undefined;
  if (lock) void lock.release().catch(() => {});
  const action = document.querySelector('#modal.open #startCooking') || document.querySelector('#openCookingHistory');
  action?.focus();
});
document.addEventListener('visibilitychange', () => {
  if (!dialog.open || document.visibilityState !== 'visible') return;
  refreshTimer();
  void keepScreenOn();
});

function buildButton(label,action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.onclick = action;
  return button;
}

function renderHistory() {
  historyList.replaceChildren();
  try {
    for (const [id,record] of Object.entries(getCookingSessions(localStorage))) {
      const candidate = R.find(item => String(item.id) === id);
      const item = document.createElement('li');
      const current = candidate && isCurrentSession(record,candidate);
      const timer = current ? sessionTimer(record,Date.now()) : null;
      const label = document.createElement('span');
      label.textContent = (candidate?.name || '레시피 '+id) + ' · ' +
        (current ? recipePortion(candidate,record.servings) + ' · 완료 ' + record.completedSteps.length + ' / '+candidate.steps.length +
          (timer.ended ? ' · 타이머 종료' : timer.remaining ? ' · 타이머 약 '+Math.ceil(timer.remaining/60000)+'분' : '') :
          '레시피 변경 또는 기록을 읽을 수 없음');
      item.append(label);
      if (current) item.append(buildButton(candidate.name+' 이어하기',() => {
        history.close();
        openSession(candidate,record.servings);
      }));
      item.append(buildButton((candidate?.name || id)+' 기록 삭제',() => {
        if (!confirm('이 요리의 진행 단계와 타이머 기록을 삭제할까요? 이미 차감한 냉장고 수량은 유지됩니다.')) return;
        try {
          const sessions = getCookingSessions(localStorage);
          delete sessions[id];
          localStorage.setItem(cookingSessionsKey,JSON.stringify(sessions));
          renderHistory();
        } catch { history.querySelector('[role="status"]').textContent = '기록을 삭제하지 못했어요.'; }
      }));
      historyList.append(item);
    }
    history.querySelector('[role="status"]').textContent = historyList.children.length ? '' : '저장된 요리 기록이 없어요.';
  } catch { history.querySelector('[role="status"]').textContent = '요리 기록을 읽을 수 없어요.'; }
}

document.querySelector('#openCookingHistory').onclick = () => {
  renderHistory();
  history.showModal();
};
document.querySelector('#closeCookingHistory').onclick = () => history.close();

function openIssue(currentRecipe) {
  const stage = issue.querySelector('#issueStage');
  stage.replaceChildren(new Option('레시피 전체'),new Option('재료·준비'),
    ...currentRecipe.steps.map((_,i) => new Option('조리 '+(i+1)+'단계')));
  const note = issue.querySelector('#issueNote');
  note.value = '';
  const output = issue.querySelector('#issueOutput');
  const status = issue.querySelector('[role="status"]');
  const update = () => {
    output.value = cookingIssueReport(currentRecipe,document.querySelector('meta[name="recipe-lab-version"]').content,stage.value,note.value);
    status.textContent = '';
  };
  stage.onchange = note.oninput = update;
  update();
  issue.querySelector('#copyCookingIssue').onclick = async () => {
    try {
      await navigator.clipboard.writeText(output.value);
      status.textContent = '보고서를 복사했어요.';
    } catch {
      output.focus();
      output.select();
      status.textContent = '선택된 보고서를 직접 복사해 주세요.';
    }
  };
  issue.showModal();
}
issue.querySelector('#closeCookingIssue').onclick = () => issue.close();
for (const overlay of [history,issue]) overlay.addEventListener('keydown',event => {
  if (event.key === 'Escape') event.stopPropagation();
});
