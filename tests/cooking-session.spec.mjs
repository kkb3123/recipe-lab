import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect,test } from '@playwright/test';
const releaseVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url),'utf8')).version;

async function selectRecipe(page,id,query){
  await page.locator('#search').fill(query);
  await page.locator('#recipes [data-id="'+id+'"] .recipe-info').click();
}

test('restores independent cooking sessions and expired timers, then deletes one record',async({page},info)=>{
  await page.clock.install({time:new Date('2026-12-01T10:00:00Z')});
  await page.goto('/');
  await selectRecipe(page,75,'성시경 수육');
  await expect(page.locator('#detail')).toContainText('가정용 재현');
  await page.locator('#plus').click();
  await page.locator('#startCooking').click();
  const cook=page.locator('#cookingMode');
  await expect(cook.locator('#cookingIngredientHeading')).toContainText('3인분');
  await cook.getByRole('button',{name:'다음 단계'}).click();
  await cook.locator('#cookingDuration').fill('1');
  await cook.locator('#cookingTimerAction').click();
  await cook.locator('#cookingExit').click();
  await page.keyboard.press('Escape');
  await selectRecipe(page,77,'사골 없는 사골떡국');
  await cook.locator('#cookingProgress').isVisible();
  await page.locator('#startCooking').click();
  await expect(cook.locator('#cookingIngredientHeading')).toContainText('방송 원본 분량');
  await cook.getByRole('button',{name:'다음 단계'}).click();
  await cook.getByRole('button',{name:'다음 단계'}).click();
  await cook.locator('#cookingDuration').fill('5');
  await cook.locator('#cookingTimerAction').click();
  await page.clock.fastForward(62_000);
  await page.reload();
  await page.locator('#openCookingHistory').click();
  const history=page.locator('#cookingHistory');
  await expect(history).toContainText('타이머 종료');
  await expect(history).toContainText('타이머 약 4분');
  const dir=process.env.RECIPE_LAB_CAPTURE_DIR;
  if(dir){
    await mkdir(dir,{recursive:true});
    await page.screenshot({path:join(dir,info.project.name+'-cooking-resume.png')});
  }
  await history.getByRole('button',{name:'성시경 스타일 미원 수육 이어하기'}).click();
  await expect(cook.locator('#cookingProgress')).toHaveText('2 / 5단계');
  await expect(cook.locator('#cookingSavedProgress')).toHaveText('완료 단계 1 / 5');
  await expect(cook.locator('#cookingTimerStatus')).toContainText('타이머가 끝났어요');
  await cook.locator('#cookingExit').click();
  await page.locator('#openCookingHistory').click();
  page.once('dialog',dialog=>dialog.accept());
  await history.getByRole('button',{name:'성시경 스타일 미원 수육 기록 삭제'}).click();
  await expect(history.getByText('성시경 스타일 미원 수육',{exact:false})).toHaveCount(0);
  await history.getByRole('button',{name:'15분 사골떡국 이어하기'}).click();
  await expect(cook.locator('#cookingProgress')).toHaveText('3 / 8단계');
  await expect(cook.locator('#cookingTimerAction')).toHaveText('일시정지');
});

test('resumed completion never deducts pantry ingredients twice',async({page})=>{
  await page.goto('/');
  await page.evaluate(()=>localStorage.setItem('recipeLabPantryQuantitiesV1',
    JSON.stringify({stock:{양파:{amount:4,unit:'개'}},receipts:{}})));
  await selectRecipe(page,54,'만원찜닭');
  await page.locator('#startCooking').click();
  const cook=page.locator('#cookingMode');
  for(let step=0;step<8;step++) await cook.getByRole('button',{name:'다음 단계'}).click();
  await cook.getByRole('button',{name:'요리 완료'}).click();
  const apply=cook.getByRole('button',{name:'확인 가능한 사용량 차감'});
  page.once('dialog',dialog=>dialog.accept());
  await apply.click();
  await expect(apply).toBeDisabled();
  await page.reload();
  await page.locator('.home-menu').click();
  await page.getByRole('button',{name:'요리 세션 기록'}).click();
  await page.getByRole('button',{name:'만원찜닭 이어하기'}).click();
  await expect(apply).toBeDisabled();
  await expect(cook.locator('#cookingStockReview')).toContainText('재료 차감이 이미 완료');
  const amount=await page.evaluate(()=>JSON.parse(localStorage.getItem('recipeLabPantryQuantitiesV1')).stock.양파.amount);
  expect(amount).toBe(3);
});

test('reports the right source and cooking stage and fits 360, 390 and 412 pixel layouts',async({page})=>{
  await page.goto('/');
  await selectRecipe(page,78,'당장 레시피 두부 김치');
  await page.locator('#openCookingIssue').click();
  const report=page.locator('#cookingIssue');
  await report.getByLabel('문제 발생 단계').selectOption('조리 2단계');
  await report.getByLabel('사용자 메모').fill('양념을 다시 확인하고 싶어요.');
  const output=await report.getByLabel('보고서 내용').inputValue();
  expect(output).toContain('레시피 ID · 78');
  expect(output).toContain('앱 버전 · '+releaseVersion);
  expect(output).toContain('id=1362328');
  expect(output).toContain('문제 단계 · 조리 2단계');
  expect(output).toContain('양념을 다시 확인하고 싶어요.');
  for(const width of [360,390,412]){
    await page.setViewportSize({width,height:820});
    expect(await report.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  }
});

test('rejects pre-correction sessions and starts the corrected recipe at step one',async({page})=>{
  const {readFile}=await import('node:fs/promises');
  const {createCookingSession}=await import('../public/cooking-session-model.js');
  const old=JSON.parse(await readFile(new URL('./fixtures/pre-correction-recipes.json',import.meta.url),'utf8'));
  const saved=Object.fromEntries(old.map(recipe=>[recipe.id,{
    ...createCookingSession(recipe,2,'legacy-'+recipe.id),step:1,completedSteps:[0],
  }]));
  await page.addInitScript(records=>localStorage.setItem('recipeLabCookingSessionsV1',JSON.stringify(records)),saved);
  await page.goto('/');
  await page.locator('.home-menu').click();
  await page.getByRole('button',{name:'요리 세션 기록'}).click();
  const history=page.locator('#cookingHistory');
  await expect(history.getByText(/레시피 변경 또는 기록/)).toHaveCount(old.length);
  await expect(history.getByRole('button',{name:/이어하기/})).toHaveCount(0);
  await page.locator('#closeCookingHistory').click();
  for(const recipe of old){
    await selectRecipe(page,recipe.id,recipe.name);
    await page.locator('#startCooking').click();
    await expect(page.locator('#cookingProgress')).toHaveText(/^1 \/ \d+단계$/);
    await page.locator('#cookingExit').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#modal')).not.toHaveClass(/open/);
  }
});
