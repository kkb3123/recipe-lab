export const cookingSessionsKey = 'recipeLabCookingSessionsV1';

export function recipeDataVersion(recipe) {
  const data = JSON.stringify([recipe.id,recipe.baseServings,recipe.ingredients,recipe.steps]);
  let hash = 2166136261;
  for (let index = 0; index < data.length; index++) {
    hash = Math.imul(hash ^ data.charCodeAt(index),16777619);
  }
  return (hash >>> 0).toString(16);
}

const clockValue = value => Number.isFinite(value) && value >= 0;
export function isCurrentSession(session, recipe) {
  return session?.recipeId === recipe.id && typeof session.token === 'string' &&
    session.dataVersion === recipeDataVersion(recipe) &&
    (recipe.baseServings === null ? session.servings === null :
      Number.isInteger(session.servings) && session.servings > 0 && session.servings <= 99) &&
    Number.isInteger(session.step) && session.step >= 0 && session.step <= recipe.steps.length &&
    Array.isArray(session.completedSteps) && session.completedSteps.every(step =>
      Number.isInteger(step) && step >= 0 && step < recipe.steps.length) &&
    clockValue(session.deadline) && clockValue(session.remaining) &&
    typeof session.timerEnded === 'boolean' && typeof session.deducted === 'boolean';
}

export function createCookingSession(recipe, servings, token) {
  return { recipeId:recipe.id,dataVersion:recipeDataVersion(recipe),token,
    servings:recipe.baseServings === null ? null : servings,step:0,completedSteps:[],
    deadline:0,remaining:0,timerEnded:false,deducted:false };
}

export function getCookingSessions(storage) {
  const saved = JSON.parse(storage.getItem(cookingSessionsKey) || '{}');
  if (!saved || Array.isArray(saved) || typeof saved !== 'object') throw Error('Invalid cooking history');
  return saved;
}

export function sessionTimer(session, now) {
  if (!session.deadline) return { remaining:session.remaining,ended:session.timerEnded };
  return { remaining:Math.max(0,session.deadline-now),ended:session.deadline<=now };
}

export function finishStep(session, recipe) {
  if (session.step >= recipe.steps.length) return session;
  return { ...session,step:session.step+1,completedSteps:[...new Set([...session.completedSteps,session.step])] };
}

export function cookingDeductionUpdate(records, session) {
  const current = records[session.recipeId];
  if (!current || current.token !== session.token || current.dataVersion !== session.dataVersion || current.deducted) return null;
  return { ...records,[session.recipeId]:{...current,deducted:true} };
}

export function cookingIssueReport(recipe, appVersion, stage, note) {
  return [
    '레시피 연구소 오류 보고서',
    '레시피 ID · '+recipe.id,
    '레시피 · '+recipe.name,
    '앱 버전 · '+appVersion,
    '레시피 데이터 버전 · '+recipeDataVersion(recipe),
    (recipe.recreation?'참고 영상':'공식 출처')+' · '+(recipe.sourceUrl||'등록된 공식 링크 없음'),
    '문제 단계 · '+stage,
    '사용자 메모 · '+note.trim(),
  ].join('\n');
}
