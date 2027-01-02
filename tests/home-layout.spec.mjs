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

test('keeps an immediate search when the initial list is still scheduled', async ({page}) => {
  await page.addInitScript(() => {
    const realIdle = window.requestIdleCallback;
    window.requestIdleCallback = (callback, options) => {
      if (callback.name === 'initialResults') {
        window.releaseInitialResults = callback;
        return 0;
      }
      return realIdle(callback, options);
    };
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => Boolean(window.releaseInitialResults))).toBe(true);
  await page.locator('#search').fill('김치우동');
  const cards = page.locator('#recipes article');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toHaveAttribute('data-id','1');
  await page.evaluate(() => window.releaseInitialResults());
  await expect(cards).toHaveCount(1);
  await expect(page.locator('#listTitle')).toHaveText('검색 결과');
});
