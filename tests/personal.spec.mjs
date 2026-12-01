import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {test,expect} from '@playwright/test';

test('ingredient exclusions compose with search and persist and reset',async({page})=>{
  await page.goto('/');
  const search=page.getByRole('textbox',{name:'레시피 검색'});
  await search.fill('김치우동');
  const card=page.locator('#recipes [data-id="1"]');
  await expect(card).toBeVisible();
  await page.locator('#searchOptions > summary').click();
  const filters=page.locator('#ingredientExclusions');
  await filters.locator('summary').press('Enter');
  await filters.getByLabel('직접 제외할 재료').fill('우동면');
  await filters.getByRole('button',{name:'재료 제외',exact:true}).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await search.fill('김치우동');
  await expect(card).toHaveCount(0);
  await page.locator('#searchOptions > summary').click();
  await filters.locator('summary').click();
  await filters.getByRole('button',{name:'제외 설정 초기화'}).click();
  await expect(card).toBeVisible();
  await card.locator('.recipe-info').click();
  await page.locator('#allergenDetails summary').click();
  await expect(page.locator('#allergenDetails')).toContainText('밀 · 원재료 추가 확인 필요');
  await page.keyboard.press('Escape');
  await search.fill('파스타');
  await page.locator('#nutritionFilters summary').click();
  await page.getByLabel('영양정보가 있는 레시피만').check();
  await page.locator('#chefs').getByRole('button',{name:'류수영',exact:true}).click();
  const pasta=page.locator('#recipes [data-id="57"]');
  await expect(pasta).toBeVisible();
  await page.locator('#excludeAllergen').selectOption('우유');
  await page.locator('#addExcludedAllergen').click();
  await expect(pasta).toHaveCount(0);

});

test('journals are private, editable and durable without editing recipes',async({page},info)=>{
  await page.goto('/');
  await page.locator('#search').fill('김치우동');
  await page.locator('#recipes [data-id="1"] .recipe-info').click();
  await page.locator('#openRecipeJournal').click();
  const journal=page.locator('#recipeJournal');
  await journal.getByLabel('조리한 날짜').fill('2026-12-01');
  await journal.getByLabel('개인 평점').selectOption('4');
  await journal.getByLabel('개인 메모').fill('다음엔 양파를 먼저 준비');
  await journal.getByLabel('다시 만들고 싶어요').check();
  await journal.getByRole('button',{name:'개인 기록 저장'}).click();
  await expect(journal).toContainText('내 평점 4/5');
  const dir=process.env.RECIPE_LAB_CAPTURE_DIR;
  if(dir){await mkdir(dir,{recursive:true});await page.screenshot({path:join(dir,info.project.name+'-personal.png')});}
  await page.reload();
  await page.locator('#openPersonalJournal').click();
  await expect(journal).toContainText('다음엔 양파를 먼저 준비');
  await journal.getByRole('button',{name:'기록 수정'}).click();
  await journal.getByLabel('개인 메모').fill('수정한 메모');
  await journal.getByRole('button',{name:'개인 기록 저장'}).click();
  await expect(journal).toContainText('수정한 메모');
  for(const width of [360,390,412]){
    await page.setViewportSize({width,height:820});
    expect(await journal.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  }
  page.once('dialog',d=>d.accept());
  await journal.getByRole('button',{name:'기록 삭제'}).click();
  await expect(journal).toContainText('저장한 기록이 없어요.');
  await journal.getByRole('button',{name:'닫기'}).click();
  await page.locator('#search').fill('김치우동');
  await page.locator('#recipes [data-id="1"] .recipe-info').click();
  await expect(page.locator('#detail')).not.toContainText('수정한 메모');
});

test('personal journal is available from a finished cooking session',async({page})=>{
  await page.goto('/');
  await page.locator('#search').fill('콘치즈');
  await page.locator('#recipes [data-id="79"] .recipe-info').click();
  await page.locator('#startCooking').click();
  for(let i=0;i<3;i++)await page.locator('#cookingNext').click();
  await page.locator('#cookingJournal').click();
  await expect(page.locator('#journalRecipe')).toHaveText('콘치즈');
  await page.getByLabel('개인 메모').fill('조리 완료 후 기록');
  await page.getByRole('button',{name:'개인 기록 저장'}).click();
  await expect(page.locator('#journalList')).toContainText('조리 완료 후 기록');
});
