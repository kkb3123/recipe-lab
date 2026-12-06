import assert from 'node:assert/strict';

export const normalizedTitle = value => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function assertNewRecipe(recipe, photo) {
  for (const field of ['name', 'difficulty', 'sourceTitle', 'tip', 'sourceNote']) {
    assert.ok(typeof recipe[field] === 'string' && recipe[field].trim(), `Missing ${field}`);
  }
  if (recipe.recreation) {
    assert.equal(recipe.chef, '', 'Do not attribute a reconstruction to the original chef');
    assert.match(recipe.sourceNote, /가정용 재현/);
  } else assert.ok(recipe.chef?.trim(), 'Missing chef');
  assert.ok(Number.isInteger(recipe.id) && recipe.id > 0, 'Invalid ID');
  assert.ok((recipe.baseServings === null && /인분.*미기재/.test(recipe.sourceNote)) || (Number.isInteger(recipe.baseServings) && recipe.baseServings > 0), 'Missing serving count');
  assert.ok(Number.isFinite(recipe.time) && recipe.time > 0, 'Missing cooking time');
  assert.ok(recipe.steps?.length && recipe.steps.every(step => typeof step === 'string' && step.trim()), 'Missing cooking steps');
  assert.ok(recipe.ingredients?.length && recipe.ingredients.every(item =>
    item.name?.trim() && (item.amount === null ? item.unit === "원문" && item.quantityText?.trim() : Number.isFinite(item.amount) && item.amount > 0) && item.unit?.trim()), 'Missing ingredient quantity');
  assert.ok(recipe.sourceUrl?.trim(), 'Missing official source URL');
  const source = new URL(recipe.sourceUrl);
  assert.equal(source.protocol, 'https:');
  assert.ok(!source.username && !source.password);
  assert.ok(source.hostname.endsWith('.kbs.co.kr') || source.hostname === 'kbs.co.kr' ||
    (source.hostname === 'www.youtube.com' && source.pathname === '/watch' && /^[\w-]{11}$/.test(source.searchParams.get('v') ?? '')),
  'Expected a KBS page or a specific YouTube video');
  assert.ok(photo?.credit && photo?.source && photo?.license && photo?.thumbnail, 'Missing documented photo permission');
}

