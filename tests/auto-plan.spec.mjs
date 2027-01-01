import {test,expect} from '@playwright/test';

async function seed(page) {
  await page.goto('/');
  await page.evaluate(()=>{
    localStorage.recipeLabPantryV1=JSON.stringify(['달걀','밥','간장','대파','물','닭다리살','쯔유(3배농축)','양파','식용유','느타리버섯','설탕','소금','토마토']);
    localStorage.recipeLabFavorites='[5]';
    localStorage.recipeLabShoppingV13=JSON.stringify({'감자|개':{label:'감자 2 개',done:true}});
  });
  await page.reload();
}
test('free recommendation respects occupied slots and stale stock',async({page})=>{
  await seed(page);
  await page.locator('#openFridge').click();
  await page.locator('#fridgeAuto').click();
  await page.locator('#apRun').click();
  await expect(page.locator('#apResults article')).toHaveCount(1);
  await page.evaluate(()=>{localStorage.recipeLabPantryV1='[]';});
  await page.locator('#apSave').click();
  await expect(page.locator('#apMsg')).toContainText('바뀌');
  await page.locator('#apRun').click();
  await expect(page.locator('#apMsg')).toContainText('먼저 추가');
  expect(await page.evaluate(()=>localStorage.getItem('recipeLabMealPlanV1'))).toBeNull();
});
test('premium preview saves unique dinners, preserves shopping and returns to free',async({page})=>{
  await seed(page);
  await page.locator('#openMealPlan').click();
  await page.locator('#mealDate').fill('2026-12-14');
  await page.locator('#mealAuto').click();
  await page.locator('#apStart').fill('2026-12-14');
  await page.locator('[data-days="3"]').click();
  await expect(page.locator('#apSwitch')).toBeVisible();
  await expect(page.locator('#apExtras')).toBeHidden();
  await page.locator('#apSwitch').click();
  await page.locator('#apPrefer').check();
  await page.locator('#apRun').click();
  await expect(page.locator('#apResults article')).toHaveCount(3);
  await expect(page.locator('#apResults h3').first()).toHaveText('계란볶음밥');
  await page.locator('#apSave').click();
  await expect(page.locator('#mealStatus')).toContainText('3끼');
  const slots=await page.evaluate(()=>JSON.parse(localStorage.recipeLabMealPlanV1).slots);
  expect(new Set(Object.values(slots).map(s=>s.id)).size).toBe(3);
  await page.locator('#mealAuto').click();
  await page.locator('#apSummary').click();
  await page.locator('#apSwitch').click();
  await page.locator('#apRun').click();
  await expect(page.locator('#apMsg')).toContainText('기존 1끼 유지');
  await expect(page.locator('#apSave')).toBeHidden();
  await page.reload();
  expect(await page.evaluate(()=>JSON.parse(localStorage.recipeLabMealPlanV1).slots)).toEqual(slots);
  expect(await page.evaluate(()=>JSON.parse(localStorage.recipeLabShoppingV13)['감자|개'].done)).toBe(true);
  expect(await page.evaluate(()=>localStorage.recipeLabFavorites)).toBe('[5]');
});
test('planner fits narrow screens and has no checkout',async({page})=>{
  await seed(page);
  await page.locator('#openMealPlan').click();
  await page.locator('#mealAuto').click();
  await page.locator('[data-days="7"]').click();
  await page.locator('#apSwitch').click();
  await page.locator('#apRun').click();
  for(const width of [360,390,412]){
    await page.setViewportSize({width,height:800});
    expect(await page.locator('#autoPlan').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  }
  expect(await page.locator('#autoPlan iframe,#autoPlan form,#autoPlan a').count()).toBe(0);
});

test('loads the planner only on demand and keeps one dialog when opened again', async ({page}) => {
  const modules = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/auto-plan.js') modules.push(request.url());
  });
  await page.goto('/');
  await page.locator('#openMealPlan').click();
  await expect(page.locator('#mealPlan')).toBeVisible();
  expect(modules).toHaveLength(0);
  await expect(page.locator('#autoPlan')).toHaveCount(0);
  await page.locator('#mealAuto').click();
  await expect(page.locator('#autoPlan')).toBeVisible();
  await page.locator('#apClose').click();
  await page.locator('#mealAuto').click();
  await expect(page.locator('#autoPlan')).toBeVisible();
  await expect(page.locator('#autoPlan')).toHaveCount(1);
  expect(modules).toHaveLength(1);
});
