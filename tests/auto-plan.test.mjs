import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readPlanner,propose,commitPlan,previewEnd,hasPlus} from '../public/auto-plan-model.js';
import {mealPlanKey,emptyPlan} from '../public/meal-plan-model.js';
import {fridgeKey} from '../public/fridge-model.js';
import {exportBackup,validateBackup} from '../public/data-backup.js';
const egg=(id,extra={})=>({id,name:'달걀'+id,baseServings:1,time:10,ingredients:[{name:'계란',amount:1,unit:'개'}],...extra});
const menus=[egg(1),egg(2),egg(3)];
const form={start:'2026-12-31',days:1,meal:'저녁',mode:'present'};
const multi={...form,days:3};
const plus=previewEnd(new Date());
function fixture(){
  const data=new Map([[fridgeKey,'["달걀"]']]);
  const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  return {storage,ctx:readPlanner(storage)};
}
test('free singles are repeatable, bulk, favorites and speed require active preview',()=>{
  const {ctx}=fixture();
  for(let i=0;i<5;i++)assert.equal(propose(menus,ctx,form).suggestions.length,1);
  for(const opts of [multi,{...form,fast:true},{...form,prefer:true},{...form,meal:'전체'}])
    assert.throws(()=>propose(menus,ctx,opts),/프리미엄/);
  assert.equal(propose(menus,ctx,multi,plus).suggestions.length,3);
});
test('calendar month ends clamp to leap day and exact expiry revokes features',()=>{
  const end=previewEnd(new Date(2028,0,31,13));
  assert.equal(end,new Date(2028,1,29,13).valueOf());
  assert.equal(hasPlus(end,end-1),true);
  assert.equal(hasPlus(end,end),false);
  const {storage,ctx}=fixture();
  assert.throws(()=>commitPlan(storage,ctx,propose(menus,ctx,multi,plus),multi,0),/체험/);
  assert.equal(storage.getItem(mealPlanKey),null);
});
test('reserve portions once, skip occupied slots, preserve submitted and pantry',()=>{
  const {ctx}=fixture();
  ctx.plan.slots['2027-01-01/저녁']={id:1,servings:1};
  ctx.plan.submitted['2027-01-01/저녁']=['[1,1]'];
  ctx.stock.달걀={amount:3,unit:'개'};
  const copy=structuredClone(ctx);
  const res=propose(menus,ctx,multi,plus);
  assert.equal(res.occupied,1);assert.equal(res.vacant,1);
  assert.equal(res.suggestions[0].key,'2026-12-31/저녁');
  assert.equal(res.suggestions[0].recipe.id,2);
  assert.deepEqual(copy,ctx);
});
test('quantity zero, unknown and incompatible are distinct',()=>{
  const {ctx}=fixture();
  for(const value of [undefined,{amount:1,unit:'g'}]){
    if(value)ctx.stock.달걀=value;
    assert.equal(propose(menus,ctx,form).suggestions[0].uncertain.length,1);
    assert.equal(propose(menus,ctx,{...form,mode:'exact'}).suggestions.length,0);
  }
  ctx.stock.달걀={amount:0,unit:'개'};
  assert.equal(propose(menus,ctx,form).suggestions.length,0);
});
test('compatible stock units, original portions, aggregated needs and optional items',()=>{
  const {ctx}=fixture();
  ctx.pantry=['감자'];ctx.stock.감자={amount:0.5,unit:'kg'};
  const r=egg(12,{baseServings:null,ingredients:[{name:'감자',amount:250,unit:'g'},{name:'감자',amount:250,unit:'g'},{name:'밥',amount:1,unit:'공기',optional:true}]});
  const out=propose([r, {...r,id:13}],ctx,{...multi,mode:'exact'},plus);
  assert.equal(out.suggestions.length,1);assert.equal(out.suggestions[0].rows[0].amount,500);
});
test('allergen, uncertain ingredients, and exclusions do not pass automation',()=>{
  const {ctx}=fixture();ctx.preferences=[{kind:'allergen',label:'난류'}];
  assert.equal(propose(menus,ctx,form).suggestions.length,0);
  ctx.pantry=['두부'];assert.equal(propose([egg(4,{ingredients:[{name:'두부',amount:1,unit:'모'}]})],ctx,form).suggestions.length,0);
});
test('up to two missing ingredients and at least one main match required',()=>{
  const {ctx}=fixture();const recipe=egg(1);
  for(const name of ['양파','당근'])recipe.ingredients.push({name,amount:1,unit:'개'});
  const opts={...form,mode:'extra'};
  assert.equal(propose([recipe],ctx,form).suggestions.length,0);
  assert.deepEqual(propose([recipe],ctx,opts).suggestions[0].missing.map(m=>m.need),[2,2]);
  recipe.ingredients.push({name:'콩',amount:5,unit:'g'});
  assert.equal(propose([recipe],ctx,opts).suggestions.length,0);
  ctx.pantry=['간장'];assert.equal(propose(menus,ctx,opts).suggestions.length,0);
});
test('prefer favorites, filter time, omit ids and keep all meals unique',()=>{
  const {ctx}=fixture();ctx.favorites=[2];
  const list=[...menus,egg(4,{time:21})];
  const out=propose(list,ctx,{...multi,meal:'전체',prefer:true,fast:true,omit:[3]},plus);
  assert.deepEqual(out.suggestions.map(s=>s.recipe.id),[2,1]);
  assert.equal(out.vacant,7);
});
test('commit once, restore v4, no other local key changes',()=>{
  const {storage,ctx}=fixture();
  const result=propose(menus,ctx,multi,plus);
  const next=commitPlan(storage,ctx,result,multi,plus);
  assert.equal(Object.keys(next.slots).length,3);
  assert.deepEqual(validateBackup(exportBackup(storage))[mealPlanKey],next);
  assert.equal(storage.getItem(fridgeKey),'["달걀"]');
  assert.throws(()=>commitPlan(storage,ctx,result,multi,plus),/바뀌/);
});
test('stale suggestions and invalid local data fail without overwriting',()=>{
  const {storage,ctx}=fixture();
  const result=propose(menus,ctx,form);
  storage.setItem(mealPlanKey,JSON.stringify({...emptyPlan(),family:4}));
  assert.throws(()=>commitPlan(storage,ctx,result,form),/바뀌/);
  storage.setItem(mealPlanKey,'{"slots":null}');
  assert.throws(()=>readPlanner(storage));
  assert.equal(storage.getItem(mealPlanKey),'{"slots":null}');
});
test('rotate primary ingredients when another equally stocked recipe is available',()=>{
  const {ctx}=fixture();ctx.pantry.push('감자');
  const potato=egg(3,{ingredients:[{name:'감자',amount:1,unit:'개'}]});
  const result=propose([egg(1),egg(2),potato],ctx,multi,plus);
  assert.deepEqual(result.suggestions.map(i=>i.recipe.id),[1,3,2]);
});
