import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
const releaseVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url),'utf8')).version;

test('keeps MY actions, category search and mobile widths available', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.locator('#resumeAtHome')).toBeHidden();
  const capture = process.env.RECIPE_LAB_CAPTURE_DIR;
  if (capture) {
    await mkdir(capture,{recursive:true});
    await page.locator('#popularGrid img').first().evaluate(image=>image.decode());
    await page.screenshot({path:join(capture,info.project.name+'-home-redesign.png')});
  }
  await page.locator('.home-menu').click();
  const my = page.locator('#homeMy');
  await expect(my).toBeVisible();
  await my.getByRole('button',{name:'식재료 제외 설정'}).click();
  await expect(my).toBeHidden();
  await expect(page.locator('#ingredientExclusions')).toHaveJSProperty('open',true);
  await page.locator('#searchOptions > summary').click();
  await page.locator('.quick-links').getByRole('button',{name:'장보기'}).click();
  await expect(page.locator('#v13Panel')).toBeVisible();
  await page.locator('#v13Close').click();
  const card = page.locator('#popularGrid .home-card').first();
  await card.locator('.home-heart').click();
  await expect(card.locator('.home-heart')).toHaveAttribute('aria-pressed','true');
  for (const width of [360,390,412]) {
    await page.setViewportSize({width,height:800});
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect((await page.locator('.quick-links button').first().boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
});

test('loads the app offline with saved favorites, shopping and independent cooking sessions', async ({ page, context }) => {
  await page.goto('/');
  await page.keyboard.press('Shift');
  await expect.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active))).toBe(true);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.evaluate(async () => {
    const {createCookingSession,cookingSessionsKey} = await import('/cooking-session-model.js');
    const first = createCookingSession(R[0],2,'first');
    const second = createCookingSession(R[1],2,'second');
    localStorage.setItem(cookingSessionsKey,JSON.stringify({[first.recipeId]:{...first,remaining:120000},[second.recipeId]:{...second,remaining:60000}}));
    localStorage.setItem('recipeLabFavorites','[1]');
    localStorage.setItem('recipeLabShoppingV13','{"양파|개":{"label":"양파 1 개","done":true}}');
  });
  await context.setOffline(true);
  try {
    await page.goto('/?pwa=1');
    await expect(page.locator('#homeRecipeCount')).toBeVisible();
    await page.locator('#openCookingHistory').click();
    await expect(page.locator('#cookingHistory')).toContainText('김치우동');
    await expect(page.locator('#cookingHistory')).toContainText('김치찌개');
    await page.locator('#closeCookingHistory').click();
    await page.locator('.quick-links [data-action="favorites"]').click();
    await expect(page.locator('#recipes article')).toHaveCount(1);
    await page.locator('.quick-links [data-action="shopping"]').click();
    await expect(page.locator('#v13Panel input[type="checkbox"]').first()).toBeChecked();
    await page.locator('#v13Close').click();
    await page.locator('#openMealPlan').click();
    await page.locator('#mealAuto').click();
    await expect(page.locator('#autoPlan')).toBeVisible();
    await page.locator('#apClose').click();
    await page.locator('#closeMealPlan').click();
    await context.setOffline(false);
    await page.reload();
    await expect(page.locator('#homeRecipeCount')).toBeVisible();
    await expect(page.locator('#resumeAtHome')).toBeVisible();
  } finally { await context.setOffline(false); }
});

test('keeps the old offline release after a failed update and activates the next valid release without forced reload', async ({page,context}) => {
  const {createServer} = await import('node:http');
  const {readFile} = await import('node:fs/promises');
  const mime = {html:'text/html',css:'text/css',js:'text/javascript',png:'image/png',
    webmanifest:'application/manifest+json',webp:'image/webp'};
  let release = releaseVersion;
  let rejectAsset = false;
  const server = createServer(async (request,response) => {
    const path = new URL(request.url,'http://localhost').pathname.slice(1) || 'index.html';
    try {
      if (rejectAsset && path === 'home.css') throw Error('missing update asset');
      const extension = path.split('.').at(-1);
      let body = await readFile(new URL('../public/'+path,import.meta.url));
      if (['recipe-worker.js','index.html'].includes(path)) body = body.toString().replaceAll(releaseVersion,release);
      response.writeHead(200,{'Content-Type':mime[extension] || 'application/octet-stream','Cache-Control':'max-age=0'});
      response.end(body);
    } catch { response.writeHead(503).end(); }
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base = 'http://127.0.0.1:'+server.address().port+'/';
  const version = p => p.locator('meta[name="recipe-lab-version"]');
  async function updateAndWait() {
    return page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      const installing = new Promise(resolve => {
        registration.addEventListener('updatefound',() => {
          const worker = registration.installing;
          worker.addEventListener('statechange',() => {
            if (['installed','redundant'].includes(worker.state)) resolve(worker.state);
          });
        },{once:true});
      });
      await registration.update();
      return installing;
    });
  }
  try {
    await page.goto(base);
    await page.keyboard.press('Shift');
    await expect.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active))).toBe(true);
    await page.reload();
    await page.evaluate(()=>localStorage.setItem('recipeLabFavorites','[1]'));
    release = 'test-broken';
    rejectAsset = true;
    expect(await updateAndWait()).toBe('redundant');
    await context.setOffline(true);
    await page.reload();
    await expect(version(page)).toHaveAttribute('content',releaseVersion);
    await context.setOffline(false);
    rejectAsset = false;
    release = 'test-next';
    expect(await updateAndWait()).toBe('installed');
    await expect(version(page)).toHaveAttribute('content',releaseVersion);
    await page.goto('about:blank');
    await page.goto(base);
    await expect(version(page)).toHaveAttribute('content','test-next');
    expect(await page.evaluate(()=>localStorage.getItem('recipeLabFavorites'))).toBe('[1]');
  } finally {
    await context.setOffline(false);
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
  }
});

test('combines representative category, cuisine, ingredient and time without changing saved favorites', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('recipeLabFavorites','[75]'));
  await page.goto('/');
  await expect(page.locator('#categoryGallery button')).toHaveCount(12);
  await page.locator('#categoryGallery').getByRole('button',{name:'찜·수육',exact:true}).click();
  await expect(page.locator('#recipes [data-id="75"]')).toBeVisible();
  await expect(page.locator('#types').getByRole('button',{name:'찜·수육',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.locator('#searchOptions > summary').click();
  await page.locator('#categories').getByRole('button',{name:'한식',exact:true}).click();
  await page.locator('#ingredientFilter').fill('통삼겹살');
  await page.locator('#timeFilter').fill('90');
  await expect(page.locator('#recipes article')).toHaveCount(2);
  await expect(page.locator('#recipes [data-id="75"]')).toBeVisible();
  await expect(page.locator('#recipes [data-id="98"]')).toBeVisible();
  await page.locator('#timeFilter').fill('10');
  await expect(page.locator('#empty')).toBeVisible();
  await page.locator('#resetSearch').click();
  await expect(page.locator('#ingredientFilter')).toHaveValue('');
  await expect(page.locator('#timeFilter')).toHaveValue('');
  await expect(page.locator('#recipes article')).toHaveCount(48);
  expect(await page.evaluate(()=>localStorage.getItem('recipeLabFavorites'))).toBe('[75]');
});

test('ingredient shortcuts use aliases and combine with the saved exclusion settings', async ({page})=>{
  await page.goto('/');
  const quick=page.getByRole('group',{name:'주재료 바로가기'});
  const egg=quick.getByRole('button',{name:'달걀',exact:true});
  await egg.click();
  await expect(egg).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#recipes [data-id="89"]')).toBeAttached();
  await page.locator('#searchOptions > summary').click();
  await page.locator('#ingredientFilter').fill('계란, 양파');
  await expect(egg).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#recipes [data-id="89"]')).toBeAttached();
  await expect(page.locator('#recipes [data-id="1"]')).toHaveCount(0);
  await page.locator('#ingredientExclusions > summary').click();
  await page.locator('#excludeName').fill('양배추');
  await page.locator('#excludeForm button').click();
  await expect(page.locator('#recipes [data-id="89"]')).toHaveCount(0);
  await page.reload();
  await egg.click();
  await expect(page.locator('#recipes [data-id="89"]')).toHaveCount(0);
});
