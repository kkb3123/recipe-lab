import { buildIngredientCatalog, fridgeKey } from './fridge-model.js';
import { entriesFor, meals, shiftDate, mealPlanKey, emptyPlan } from './meal-plan-model.js';
import { compareNeeds, convertQuantity, roundQuantity, quantityKey, usageFromRecipe } from './pantry-quantity-model.js';
import { exclusionKey, assessIngredient } from './personal-data.js';
import { validateBackup } from './data-backup.js';

// Preview only. Never accept a client flag as proof of payment in production.
export const previewPrice = 3900;
export function previewEnd(now) {
  const end = new Date(now);
  const day = end.getDate();
  end.setDate(1);
  end.setMonth(end.getMonth()+1);
  end.setDate(Math.min(day, new Date(end.getFullYear(),end.getMonth()+1,0).getDate()));
  return end.valueOf();
}
export const hasPlus = (until, now=Date.now()) => Number.isFinite(until) && until>now;
export function readPlanner(storage) {
  const keys = [mealPlanKey, fridgeKey, quantityKey, exclusionKey, 'recipeLabFavorites'];
  const raw = keys.map(key=>storage.getItem(key));
  const data = Object.fromEntries(keys.map((key,i)=>[key,JSON.parse(raw[i])]));
  // Use the same validation rules as backup restore, without reading private journals.
  validateBackup({app:'recipe-lab',version:4,data:{
    ...data,recipeLabShoppingV13:null,recipeLabJournalV1:null,recipeLabCookingSessionsV1:null
  }});
  return { token:JSON.stringify(raw), plan:data[mealPlanKey]??emptyPlan(),
    pantry:data[fridgeKey]??[], stock:data[quantityKey]?.stock??{},
    preferences:data[exclusionKey]??[], favorites:data.recipeLabFavorites??[] };
}

function reserve(stock,rows) {
  for (const item of rows) {
    if (!Object.hasOwn(stock,item.id)) continue;
    const saved = stock[item.id];
    const used = item.amount===null ? null : convertQuantity(item.amount,item.unit,saved.unit);
    // A qualitative or incompatible earlier portion leaves the remainder uncertain.
    if (used===null) {
      if (saved.amount>0) delete stock[item.id];
    } else stock[item.id] = {...saved,amount:roundQuantity(Math.max(0,saved.amount-used))};
  }
}

export function propose(recipes,context,options,until=0) {
  const {plan,pantry,stock,preferences,favorites} = context;
  const {start,days,meal,mode,fast=false,prefer=false,omit=[]} = options;
  if (!hasPlus(until) && (days!==1 || fast || prefer || meal==='전체')) throw Error('프리미엄 체험이 필요해요.');
  if (![1,3,7].includes(days) || ![...meals,'전체'].includes(meal) ||
      !['present','exact','extra'].includes(mode) || !/^\d{4}-\d{2}-\d{2}$/.test(start) ||
      shiftDate(start,0)!==start) throw Error('날짜와 조건을 확인해 주세요.');
  const dates = Array.from({length:days},(_,i)=>shiftDate(start,i));
  if (dates.some(date=>date.length!==10)) throw Error('날짜를 확인해 주세요.');
  const targets = dates.flatMap(day=>(meal==='전체'?meals:[meal]).map(m=>day+'/'+m));
  const empty = targets.filter(key=>!Object.hasOwn(plan.slots,key));
  const occupied = targets.length-empty.length;
  const selected = new Set(pantry.filter(id=>stock[id]?.amount!==0));
  const remaining = Object.fromEntries(Object.entries(stock).filter(([id])=>selected.has(id)));
  const booked = entriesFor(plan,dates,new Map(recipes.map(r=>[r.id,r])));
  const used = new Set([...booked.map(e=>e.recipe.id),...omit]);
  reserve(remaining,compareNeeds(booked.flatMap(e=>e.items),remaining));
  const basic = new Set(buildIngredientCatalog(recipes).filter(i=>i.category==='기본 양념').map(i=>i.id));
  const candidates = recipes.filter(r=>!used.has(r.id) &&
    (!fast || (r.time>0 && r.time<=20)) &&
    preferences.every(p=>assessIngredient(r,p.kind,p.label)==='absent'))
    .map(recipe=>({recipe, items:usageFromRecipe(recipe,plan.family).filter(i=>!i.optional)}));
  const suggestions=[];
  let lastMain = new Set();
  for (const key of empty) {
    let best;
    for (const {recipe,items} of candidates) {
      if (used.has(recipe.id)) continue;
      const rows = compareNeeds(items,remaining);
      const missing=[], uncertain=[], matched=[];
      for (const row of rows) {
        if (!selected.has(row.id) || row.shortage>0 || row.stored?.amount===0) {
          missing.push({...row,need:row.shortage??row.amount});
        } else {
          if (row.shortage===null) uncertain.push(row);
          matched.push(row);
        }
      }
      const main = matched.filter(item=>!basic.has(item.id));
      if (!main.length || missing.length>(mode==='extra'?2:0) || (mode==='exact' && uncertain.length)) continue;
      const repeated = main.filter(i=>lastMain.has(i.id)).length;
      const light = ['간식','디저트','분식'].includes(recipe.type) || /토스트|호빵/.test(recipe.name);
      const mealPenalty = !key.endsWith('/아침') && light ? 6 : 0;
      const score = -missing.length*100 + 20*matched.length/rows.length - mealPenalty - 3*repeated +
        (prefer && favorites.includes(recipe.id)?8:0) + Math.min(main.length,5) - 4*uncertain.length/rows.length;
      if (!best || score>best.score) best={key,recipe,rows,missing,uncertain,score};
    }
    if (!best) break;
    lastMain = new Set(best.rows.filter(i=>!basic.has(i.id)).map(i=>i.id));
    used.add(best.recipe.id);
    reserve(remaining,best.rows);
    suggestions.push(best);
  }
  return {suggestions, occupied, vacant:empty.length-suggestions.length};
}

export function commitPlan(storage,context,result,options,until) {
  if (!hasPlus(until) && (options.days!==1 || options.fast || options.prefer ||
      options.meal==='전체' || result.suggestions.length>1)) throw Error('체험이 끝났어요. 무료 한 끼를 다시 선택해 주세요.');
  if (!result.suggestions.length || readPlanner(storage).token!==context.token)
    throw Error('재료나 식단이 바뀌었어요. 다시 추천받아 주세요.');
  const slots={...context.plan.slots};
  for (const {key,recipe} of result.suggestions) {
    if (Object.hasOwn(slots,key)) throw Error('이미 저장된 끼니가 있어요.');
    slots[key]={id:recipe.id,servings:null};
  }
  const next={...context.plan,slots};
  storage.setItem(mealPlanKey,JSON.stringify(next));
  return next;
}
