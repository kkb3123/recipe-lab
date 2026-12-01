import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

test('shows known nutrition, scales the whole recipe, and protects original portions',async ({page},info)=>{
  await page.goto('/');
  await page.getByRole('textbox',{name:'레시피 검색'}).fill('어묵국수');
  const card = page.locator('#recipes [data-id="52"] .recipe-info');
  await card.focus();
  await page.keyboard.press('Enter');
  const details = page.locator('#recipeNutrition');
  await details.locator('summary').click();
  await expect(details).toContainText('370 kcal · 부분 계산');
  await expect(details).toContainText('A0180010001a');
  await details.getByLabel('영양정보 기준').selectOption('total');
  await expect(details).toContainText('740 kcal · 부분 계산');
  await page.locator('#plus').click();
  await expect(details).toContainText('1,110 kcal · 부분 계산');
  if(process.env.RECIPE_LAB_CAPTURE_DIR){
    await mkdir(process.env.RECIPE_LAB_CAPTURE_DIR,{recursive:true});
    await details.scrollIntoViewIfNeeded();
    await page.screenshot({path:join(process.env.RECIPE_LAB_CAPTURE_DIR,info.project.name+'-nutrition.png')});
  }
  await page.keyboard.press('Escape');
  await page.locator('#search').fill('만원찜닭');
  await page.locator('#recipes [data-id="54"] .recipe-info').click();
  await details.locator('summary').click();
  await expect(details.getByLabel('영양정보 기준')).toBeDisabled();
  await expect(details).toContainText('방송 원본 분량');
});

test('filters documented and complete values without losing ordinary search', async({page})=>{
  await page.goto('/');
  await page.locator('#searchOptions > summary').click();
  const filters=page.locator('#nutritionFilters');
  await filters.locator('summary').click();
  await filters.getByLabel('영양정보가 있는 레시피만').check();
  await expect(page.locator('#recipes .recipe')).toHaveCount(6);
  await page.locator('#search').fill('토마토');
  await expect(page.locator('#recipes [data-id="56"]')).toBeVisible();
  await expect(page.locator('#recipes [data-id="12"]')).toHaveCount(0);
  await filters.getByLabel('최대 열량 (kcal)').fill('10000');
  await expect(page.locator('#empty')).toBeVisible();
  await filters.getByRole('button',{name:'영양 조건 초기화'}).click();
  await expect(page.locator('#recipes [data-id="12"]')).toBeVisible();
});

test('shows partial meal totals and fits nutrition controls at 360 and 390 pixels',async({page})=>{
  await page.goto('/');
  await page.evaluate(()=>localStorage.setItem('recipeLabMealPlanV1',JSON.stringify({
    family:3,slots:{'2026-11-29/아침':{id:52,servings:3},'2026-11-29/점심':{id:54,servings:null}},submitted:{},
  })));
  await page.locator('#openMealPlan').click();
  await page.getByLabel('기준 날짜',{exact:true}).fill('2026-11-29');
  const panel=page.locator('#mealNutrition');
  await panel.locator('summary').click();
  await panel.getByLabel('분석 기간').selectOption('day');
  await panel.getByRole('button',{name:'영양 합계 보기'}).click();
  await expect(panel).toContainText('2끼니');
  await expect(panel).toContainText('370 kcal · 부분 계산');
  await panel.getByLabel('조리량 기준').selectOption('total');
  await panel.getByRole('button',{name:'영양 합계 보기'}).click();
  await expect(panel).toContainText('1,110 kcal · 부분 계산');
  for (const width of [360,390]) {
    await page.setViewportSize({width,height:820});
    expect(await panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  }
});
