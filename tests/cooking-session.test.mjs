import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cookingDeductionUpdate,cookingIssueReport,createCookingSession,finishStep,isCurrentSession,recipeDataVersion,sessionTimer } from '../public/cooking-session-model.js';

const r={id:75,name:'미원 수육',baseServings:4,ingredients:[{name:'돼지고기',amount:800,unit:'g'}],
  steps:['가열','뜸'],recreation:true,sourceUrl:'https://www.youtube.com/watch?v=Zh92ofOGAqY'};

test('copies chosen servings, tracks steps once and detects changed recipe data',()=>{
  const initial=createCookingSession(r,3,'test');
  const second=finishStep(initial,r);
  assert.deepEqual(second.completedSteps,[0]);
  assert.deepEqual(finishStep({...second,step:0},r).completedSteps,[0]);
  assert.equal(second.servings,3);
  assert.equal(isCurrentSession(second,r),true);
  assert.equal(isCurrentSession(second,{...r,steps:['수정','뜸']}),false);
  assert.equal(createCookingSession({...r,baseServings:null},3,'test').servings,null);
});

test('restores absolute deadlines and deducts at most once per saved session',()=>{
  const s={...createCookingSession(r,4,'test'),step:2,deadline:1300,remaining:1000};
  assert.deepEqual(sessionTimer(s,1200),{remaining:100,ended:false});
  assert.deepEqual(sessionTimer(s,1400),{remaining:0,ended:true});
  const records={75:s,76:{token:'other',deducted:false}};
  const updated=cookingDeductionUpdate(records,s);
  assert.equal(updated[75].deducted,true);
  assert.equal(updated[76],records[76]);
  assert.equal(cookingDeductionUpdate(updated,s),null);
  assert.equal(cookingDeductionUpdate(records,{...s,token:'wrong'}),null);
});

test('reconstruction reports keep the reference distinct from official sources',()=>{
  const report=cookingIssueReport(r,'1.7.0-dev.2','조리 2단계',' 재현 확인 ');
  assert.match(report,/레시피 ID · 75/);
  assert.ok(report.includes(recipeDataVersion(r)));
  assert.match(report,/참고 영상 · https:\/\/www.youtube.com\/watch\?v=Zh92ofOGAqY/);
  assert.match(report,/사용자 메모 · 재현 확인$/);
});
