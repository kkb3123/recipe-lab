import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { assertNewRecipe, normalizedTitle as normalized } from '../scripts/recipe-quality.mjs';

const read = path => readFileSync(new URL(path, import.meta.url));
const hash = data => createHash('sha256').update(data).digest('hex');
const recordHash = data => hash(JSON.stringify(data));
const html = read('../public/index.html').toString();
const catalog = read('../public/recipe-catalog.js').toString();
const recipes = JSON.parse(catalog.match(/^const R=(.*);$/m)[1]);
const photos = JSON.parse(catalog.match(/^const REVIEWED_PHOTOS = Object.freeze\((.*)\);$/m)[1]);
const baseline = JSON.parse(read('./baseline.json'));
const beforeCorrections = new Map(JSON.parse(read('./fixtures/pre-correction-recipes.json')).map(recipe=>[recipe.id,recipe]));
const verifiedIds = runInNewContext(catalog+';verifiedReleaseRecipeIds');

test('preserves all baseline recipes', () => {
  assert.equal(baseline.length, 51);
  const byId = new Map(recipes.map(recipe => [recipe.id, recipe]));
  for (const entry of baseline) {
    assert.ok(byId.has(entry.id), entry.name);
    const current=byId.get(entry.id);
    const original=beforeCorrections.get(entry.id);
    assert.equal(recordHash(original ?? current), entry.recipeHash, entry.name);
    if (original) {
      assert.equal(current.name,original.name);
      assert.equal(current.chef,original.chef);
      assertNewRecipe(current,photos[current.id]);
    }
  }
});

test('rejects duplicate IDs and normalized names, including the ten existing Ryu recipes', () => {
  const names = new Set();
  const ids = new Set();
  assert.equal(baseline.filter(entry => entry.chef === '류수영').length, 10);
  for (const recipe of recipes) {
    assert.ok(!ids.has(recipe.id), `Duplicate ID: ${recipe.id}`);
    ids.add(recipe.id);
    const name = normalized(recipe.name);
    assert.ok(name && !names.has(name), `Duplicate or empty title: ${recipe.name}`);
    names.add(name);
  }
});

test('preserves manifest and icons', () => {
  for (const line of read('./assets.sha256').toString().trim().split('\n')) {
    const [checksum, path] = line.split(/\s+/);
    assert.equal(hash(read('../public/' + path)), checksum, path);
  }
});

test('publishes only attributed photo thumbnails and includes every referenced local icon', () => {
  const credits = read('../public/photo-credits.html').toString();
  const publicEntries = readdirSync(new URL('../public/', import.meta.url), { recursive: true });
  const images = publicEntries.filter(path => /\.(?:avif|bmp|gif|jpe?g|webp)$/i.test(path));
  const featuredCards = [1,3].map(id=>[id,`assets/recipe-${id}-card.webp`]);
  assert.deepEqual(images.sort(), [...Object.values(photos).map(photo => photo.thumbnail),
    ...featuredCards.map(([,path])=>path)].sort());
  for(const [id,path] of featuredCards){
    assert.ok(html.includes(path) && photos[id].license);
    assert.ok(read('../public/'+path).length<40_000);
  }
  assert.doesNotMatch(html, /photos\//);
  assert.match(html, /href="photo-credits\.html"/);
  for (const [id, photo] of Object.entries(photos)) {
    assert.equal(photo.thumbnail, `assets/recipe-${id}.webp`);
    const thumbnail = read('../public/' + photo.thumbnail);
    assert.equal(thumbnail.toString('ascii', 8, 12), 'WEBP');
    assert.ok(thumbnail.length < 150_000, `Photo ${id} exceeds the image size budget`);
    const credit = credits.split('\n').find(line => line.includes(`id="photo-${id}"`));
    if (photo.rights === 'ai-generated') {
      assert.equal(photo.url, photo.thumbnail);
      assert.ok(photo.source.startsWith('https://github.com/kkb3123/recipe-lab/blob/main/docs/recipe-photo-queue.md#'));
      assert.match(photo.credit, /AI 생성/);
      assert.match(credit, /AI 생성 참고 이미지.*OpenAI ImageGen/);
      const original = recipes.find(recipe => String(recipe.id) === id).sourceUrl;
      if (original) assert.ok(credit.includes(new URL(original).hostname));
    } else {
      assert.equal(photo.rights, 'commons');
      assert.equal(new URL(photo.url).hostname, 'commons.wikimedia.org');
      assert.equal(new URL(photo.source).hostname, 'commons.wikimedia.org');
      assert.equal(new URL(photo.license).hostname, 'creativecommons.org');
      assert.ok(credit?.includes(photo.license), `Missing license credit for photo ${id}`);
      assert.ok(credit.includes(photo.source), `Missing source credit for photo ${id}`);
    }
  }
  for (const path of new Set(html.match(/icons\/[a-z0-9.-]+\.png/gi))) {
    assert.ok(read('../public/' + path).length > 0, path);
  }
});

test('checks required ingredients, original source URLs and photo credits for new recipes', () => {
  const baselineIds = new Set(baseline.map(item => item.id));
  const additions = recipes.filter(item => !baselineIds.has(item.id));
  assert.equal(new Set(additions.map(recipe => recipe.sourceUrl)).size, additions.length, 'Duplicate official post');
  for (const recipe of additions) assertNewRecipe(recipe, photos[recipe.id]);

  // Exercise the acceptance checks even when today's candidate list is empty.
  const sample = {
    id: 999, name: '테스트', chef: '테스트', difficulty: '쉬움', sourceTitle: '테스트',
    tip: '테스트', sourceNote: '테스트', baseServings: 1, time: 10,
    steps: ['테스트'], ingredients: [{ name: '테스트', amount: 1, unit: '개' }],
    sourceUrl: 'https://www.youtube.com/watch?v=91KSUbId_fE',
  };
  const photo = { credit: '테스트', source: '테스트', license: '테스트', thumbnail: '테스트' };
  assert.doesNotThrow(() => assertNewRecipe(sample, photo));
  assert.throws(() => assertNewRecipe({ ...sample, ingredients: [{ name: '테스트' }] }, photo), /quantity/);
  assert.throws(() => assertNewRecipe({ ...sample, sourceUrl: 'https://www.youtube.com/' }, photo), /specific YouTube/);
  assert.throws(() => assertNewRecipe({ ...sample, sourceUrl: 'http://vod.kbs.co.kr/' }, photo), /https/);
  assert.throws(() => assertNewRecipe(sample, null), /photo permission/);
});

test('checks official-release sources and flags ambiguous step references and duplicate candidates',t=>{
  const byId=new Map(recipes.map(recipe=>[recipe.id,recipe]));
  for(const id of verifiedIds){
    const recipe=byId.get(id);
    assert.ok(recipe?.sourceUrl&&recipe.sourceTitle,`Missing official source for ${id}`);
    assert.ok(photos[id]?.thumbnail,`Missing registered photo for ${id}`);
    assert.ok(read('../public/'+photos[id].thumbnail).length>0,`Missing photo file for ${id}`);
  }
  const amounts=runInNewContext(read('../public/verified-step-amounts.js').toString()+';VERIFIED_STEP_AMOUNTS');
  for(const [id,steps] of Object.entries(amounts)){
    const recipe=byId.get(Number(id));
    assert.ok(recipe,`Split amounts reference missing recipe ${id}`);
    const totals=new Map();
    for(const [index,entries] of Object.entries(steps)){
      assert.ok(Number.isInteger(Number(index))&&Number(index)>=0&&Number(index)<recipe.steps.length,`Invalid step ${id}/${index}`);
      for(const [name,amount,unit] of entries){
        const ingredient=recipe.ingredients.find(item=>normalized(item.name)===normalized(name));
        if(!ingredient){
          t.diagnostic(`검수 경고 [${id}] 단계 ${Number(index)+1} 재료 ‘${name}’의 재료표 명칭 확인`);
          continue;
        }
        if(amount===null||ingredient.amount===null)continue;
        if(unit!==ingredient.unit){
          t.diagnostic(`검수 경고 [${id}] ‘${name}’ 분할량 단위와 총량 비교 필요`);
          continue;
        }
        totals.set(ingredient,(totals.get(ingredient)??0)+amount);
      }
    }
    for(const [ingredient,total] of totals)if(total>ingredient.amount+1e-8){
      t.diagnostic(`검수 경고 [${id}] ‘${ingredient.name}’ 분할량 합계 ${total} ${ingredient.unit}, 재료표 ${ingredient.amount} ${ingredient.unit}`);
    }
  }
  const signatures=new Map();
  for(const recipe of recipes){
    const key=normalized(recipe.name.replace(/^(?:류수영|백종원|어남선생|평생|초간단)\s*/u,''));
    if(signatures.has(key))t.diagnostic(`검수 경고 중복 후보 [${signatures.get(key)}]·[${recipe.id}] ‘${recipe.name}’`);
    signatures.set(key,recipe.id);
  }
});
