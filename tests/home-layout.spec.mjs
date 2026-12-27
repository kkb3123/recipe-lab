import { expect, test } from '@playwright/test';

test('keeps recipe discovery and household shortcuts accessible by keyboard', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('#splash')).toBeHidden();
  for (const width of [360,390,412,1440]) {
    await page.setViewportSize({width,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const shortcuts = page.getByRole('region',{name:'빠른 메뉴'});
  for (const [name, selector] of [['냉장고','#fridgeDialog'],['식단 관리','#mealPlan']]) {
    const button = shortcuts.getByRole('button',{name,exact:true});
    await button.focus();
    await button.press('Enter');
    const dialog = page.locator(selector);
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  }
  await shortcuts.getByRole('button',{name:'즐겨찾기',exact:true}).click();
  await expect(page.locator('#listTitle')).toHaveText('내 즐겨찾기');
});
