import {test,expect} from '@playwright/test';

for (const size of [360,500]) {
  test(`keeps a ${size}-recipe catalog responsive with bounded rendering and browser back`,async ({page},info)=>{
    await page.route('**/recipe-catalog.js',async route=>{
      const response=await route.fetch();
      const catalog=await response.text();
      const fixture=`
        {
          const categories=Object.keys(primaryCategoryGroups);
          const template=R[0];
          for(let n=R.length;n<${size};n++){
            const id=10000+n, category=categories[n%categories.length];
            R.push({...template,id,name:'규모검사용 '+n,chef:'류수영',country:'한식',time:18,
              ingredients:[{name:'검수대파',amount:1,unit:'대'}]});
            primaryCategoryById.set(id,category);
            primaryCategoryGroups[category].push(id);
          }
        }`;
      await route.fulfill({response,body:catalog+fixture});
    });
    await page.goto('/');
    const grid=page.locator('#recipes article');
    await expect(grid).toHaveCount(96);
    await expect(page.locator('#count')).toContainText(`${size}개`);
    expect(await page.evaluate(()=>Object.values(primaryCategoryGroups).flat().length)).toBe(size);
    expect(await page.locator('#recipes img').count()).toBeLessThan(96);
    const start=Date.now();
    await page.locator('#moreRecipes').click();
    await expect(grid).toHaveCount(192);
    const moreMs=Date.now()-start;
    await page.locator('#search').fill('규모검사용');
    await expect(grid).toHaveCount(96);
    const category=page.locator('#types').getByRole('button',{name:'면 요리',exact:true});
    await category.click();
    await page.locator('#searchOptions > summary').click();
    await page.locator('#categories').getByRole('button',{name:'한식',exact:true}).click();
    await page.locator('#ingredientFilter').fill('검수대파');
    await page.locator('#timeFilter').fill('18');
    const count=await page.evaluate(()=>R.filter(recipe=>recipe.id>=10000&&primaryCategoryById.get(recipe.id)==='면 요리').length);
    await expect(grid).toHaveCount(count);
    await expect(page.locator('#count')).toContainText(`${count}개`);
    const infoCard=grid.nth(4).locator('.recipe-info');
    await infoCard.scrollIntoViewIfNeeded();
    const scroll=await page.evaluate(()=>scrollY);
    await infoCard.click();
    await expect(page.locator('#modal')).toHaveClass(/open/);
    await page.goBack();
    await expect(page.locator('#modal')).not.toHaveClass(/open/);
    await expect(page.locator('#search')).toHaveValue('규모검사용');
    await expect(category).toHaveAttribute('aria-pressed','true');
    await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(scroll);
    await page.locator('#resetSearch').click();
    const photographed=page.locator('#recipes [data-id="3"]');
    await photographed.scrollIntoViewIfNeeded();
    await expect.poll(()=>photographed.locator('img').evaluate(image=>image.naturalWidth)).toBeGreaterThan(0);
    await info.attach('scale-measurement',{body:JSON.stringify({size,moreMs,filtered:count,renderedFirst:96}),contentType:'application/json'});
  });
}
