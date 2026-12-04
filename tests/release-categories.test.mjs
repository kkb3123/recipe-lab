import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const read = path => readFileSync(new URL(path,import.meta.url),'utf8');
const { R, primaryCategoryGroups, verifiedReleaseRecipeIds } = runInNewContext(
  read('../public/recipe-catalog.js')+';({R,primaryCategoryGroups,verifiedReleaseRecipeIds})'
);

test('assigns each recipe exactly one of the 12 representative categories', () => {
  assert.equal(Object.keys(primaryCategoryGroups).length,12);
  const assigned = Object.values(primaryCategoryGroups).flat();
  assert.equal(new Set(assigned).size,assigned.length);
  assert.deepEqual(assigned.sort((a,b)=>a-b),Array.from(R,recipe=>recipe.id).sort((a,b)=>a-b));
  assert.ok(primaryCategoryGroups['찜·수육'].includes(75));
});

test('keeps the release ledger in sync with documented official-source eligibility', () => {
  const byId = new Map(R.map(recipe=>[recipe.id,recipe]));
  for (const id of verifiedReleaseRecipeIds) {
    const recipe = byId.get(id);
    assert.ok(recipe && !recipe.recreation && recipe.sourceUrl && recipe.steps.length && recipe.ingredients.length);
  }
  assert.equal(verifiedReleaseRecipeIds.has(75),false);
  const doc = read('../docs/development.md');
  for (const [category,ids] of Object.entries(primaryCategoryGroups)) {
    const verified = ids.filter(id=>verifiedReleaseRecipeIds.has(id)).length;
    const progress = (verified/30*100).toFixed(1);
    const row = doc.split('\n').find(line=>line.startsWith(`| ${category} |`));
    assert.ok(row,category);
    const [,listed,count,change,target,missing,rate] = row.split('|').slice(1,-1).map(cell=>cell.trim());
    assert.match(change,/^[+-]?\d+$/);
    assert.deepEqual([listed,count,target,missing,rate],
      [String(ids.length),String(verified),'30',String(Math.max(0,30-verified)),progress+'%'],category);
  }
});

test('keeps the synthetic load-test catalog out of the public bundle',()=>{
  assert.ok(R.every(recipe=>recipe.id<10000 && !recipe.name.startsWith('규모검사용')));
});

test('keeps legacy adaptations with source differences out of official release totals', ()=>{
  for(const id of [41,42,43,44,45]) assert.equal(verifiedReleaseRecipeIds.has(id),false);
});
