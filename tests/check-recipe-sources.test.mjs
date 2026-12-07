import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkSource } from '../scripts/check-recipe-sources.mjs';

function probe(statuses){
  return checkSource('https://example.com/recipe',{
    request:async()=>new Response(null,{status:statuses.shift()}),
    pause:async()=>{},
  });
}

test('retries temporary source errors without declaring loss',async()=>{
  assert.deepEqual(await probe([503,200]),{status:'reachable',attempts:[503,200]});
  assert.deepEqual(await probe([429,503]),{status:'temporary-or-unknown',attempts:[429,503]});
});

test('distinguishes explicit removal, ambiguous not-found and access restrictions',async()=>{
  assert.deepEqual(await probe([410]),{status:'gone',attempts:[410]});
  assert.deepEqual(await probe([404,404]),{status:'not-found-review',attempts:[404,404]});
  assert.deepEqual(await probe([403]),{status:'access-restricted',attempts:[403]});
});
