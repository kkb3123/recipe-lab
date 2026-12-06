import assert from 'node:assert/strict';
import { mkdtempSync,readFileSync,writeFileSync,rmSync,mkdirSync,copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import {registerBatch,recipeHash} from '../scripts/register-recipes.mjs';

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'recipe-register-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  const path=join(dir,'recipe-catalog.js');
  copyFileSync(new URL('../public/recipe-catalog.js',import.meta.url),path);
  const original=readFileSync(path,'utf8');
  const getState=()=>JSON.parse(runInNewContext(readFileSync(path,'utf8')+
    ';JSON.stringify({recipes:R,photos:REVIEWED_PHOTOS,official:[...verifiedReleaseRecipeIds]})'));
  mkdirSync(join(dir,'assets'));
  writeFileSync(join(dir,'photo-credits.html'),'<li id="photo-501">테스트</li><li id="photo-502">테스트</li>');
  const item=(id=501)=>({
    action:'add',category:'밥 요리',sourceType:'official-video',servingsStatus:'stated',conversionNote:'원문 계량 유지',
    recipe:{id,name:'배치 검수 '+id,chef:'검수',country:'한식',type:'밥',emoji:'🍚',difficulty:'쉬움',time:12,baseServings:2,
      sourceTitle:'공식 원문',sourceUrl:`https://www.youtube.com/watch?v=Dec6_00${id}a`,
      ingredients:[{name:'밥',amount:200,unit:'g'}],steps:['밥을 담습니다.'],prep:[],tip:'따뜻하게 담습니다.',sourceNote:'원문 2인분'},
    photo:{url:`assets/recipe-${id}.webp`,thumbnail:`assets/recipe-${id}.webp`,rights:'ai-generated',
      credit:'AI 참고 이미지',source:'https://example.com/photo',license:'프로젝트 생성 이미지'},
  });
  for(const id of [501,502])copyFileSync(new URL('../public/assets/recipe-3-card.webp',import.meta.url),join(dir,item(id).photo.thumbnail));
  return {dir,path,original,item,getState};
}

test('dry run reports additions without changing catalog bytes',t=>{
  const {dir,path,original,item}=fixture(t);
  const result=registerBatch(dir,{items:[item()]});
  assert.equal(result.changes[0].status,'added');
  assert.equal(result.categories['밥 요리'].delta,1);
  assert.equal(readFileSync(path,'utf8'),original);
});

test('apply is idempotent and leaves official verification for a separate review',t=>{
  const {dir,path,item,getState}=fixture(t);
  const before=getState().official;
  registerBatch(dir,{items:[item()]},{apply:true});
  assert.equal(getState().recipes.filter(({id})=>id===501).length,1);
  assert.deepEqual(getState().official,before);
  const applied=readFileSync(path,'utf8');
  assert.equal(registerBatch(dir,{items:[item()]},{apply:true}).changes[0].status,'unchanged');
  assert.equal(readFileSync(path,'utf8'),applied);
  const collision=item();collision.recipe.tip='변경';
  assert.throws(()=>registerBatch(dir,{items:[collision]},{apply:true}),/collision/);
});

test('rejects duplicate batch IDs and normalized recipe names',t=>{
  const {dir,path,original,item}=fixture(t);
  assert.throws(()=>registerBatch(dir,{items:[item(),item()]},{apply:true}),/Duplicate batch ID/);
  const copy=item(502);copy.recipe.name='배치 검수-501';
  assert.throws(()=>registerBatch(dir,{items:[item(),copy]},{apply:true}),/Duplicate title/);
  assert.equal(readFileSync(path,'utf8'),original);
});

test('rejects bad amounts, mismatched units and missing photos without partial writes',t=>{
  const {dir,path,original,item}=fixture(t);
  const bad=item(502);bad.recipe.ingredients[0].amount=-1;
  assert.throws(()=>registerBatch(dir,{items:[item(),bad]},{apply:true}),/ingredient quantity/);
  const split=item(502);split.splits=[{step:0,name:'밥',amount:1,unit:'컵'}];
  assert.throws(()=>registerBatch(dir,{items:[item(),split]},{apply:true}),/unit/);
  rmSync(join(dir,item(502).photo.thumbnail));
  assert.throws(()=>registerBatch(dir,{items:[item(),item(502)]},{apply:true}),/ENOENT/);
  assert.equal(readFileSync(path,'utf8'),original);
});

test('corrections preserve ID and photo metadata and reject stale baselines',t=>{
  const {dir,item,getState}=fixture(t);
  registerBatch(dir,{items:[item()]},{apply:true});
  const old=getState().recipes.find(({id})=>id===501);
  const update=item();update.action='correct';update.beforeHash=recipeHash(old);update.recipe.time=15;
  registerBatch(dir,{items:[update]},{apply:true});
  assert.equal(getState().recipes.find(({id})=>id===501).time,15);
  assert.equal(registerBatch(dir,{items:[update]},{apply:true}).changes[0].status,'unchanged');
  update.recipe.time=16;
  assert.throws(()=>registerBatch(dir,{items:[update]},{apply:true}),/baseline mismatch/);
  assert.deepEqual(getState().photos[501],update.photo);
});
