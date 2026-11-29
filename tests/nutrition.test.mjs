import assert from 'node:assert/strict';
import { test } from 'node:test';
import { foods, source } from '../public/nutrition-data.js';
import { calculateNutrition, displayNumber, grams, macroShares, nutrientMatches, nutrients, recipeNutrition, sumNutrition } from '../public/nutrition-model.js';

test('preserves official 10.4 food codes, preparation states and all nutrient fields', () => {
  assert.equal(source.version,'10.4');
  assert.equal(source.form,'Excel');
  assert.match(source.license,/제1유형/);
  assert.equal(new URL(source.url).hostname,'www.nics.go.kr');
  assert.equal(foods[207].code,'A0180010001a');
  assert.equal(foods[207].per100g.energy,370);
  assert.equal(foods[2410].per100g.saturated,null);
  for (const food of Object.values(foods)) {
    assert.match(food.code,/^[A-Z][A-Za-z0-9]+$/);
    assert.ok(food.name && food.state && food.origin);
    assert.deepEqual(Object.keys(food.per100g).sort(),Object.keys(nutrients).sort());
    assert.ok(Object.values(food.per100g).every(value=>value===null || Number.isFinite(value) && value>=0));
  }
});

test('scales 100g without rounding intermediate values and refuses household-unit conversion', () => {
  assert.equal(grams({amount:1,unit:'큰술'}),null);
  assert.equal(grams({amount:3,unit:'개'}),null);
  assert.equal(grams({amount:.25,unit:'kg'}),250);
  const recipe = {id:52,baseServings:2,ingredients:[{name:'소면',amount:200,unit:'g'},{name:'사각어묵',amount:200,unit:'g'}]};
  assert.deepEqual(recipeNutrition(recipe,3).values.energy,{amount:370,status:'partial'});
  assert.deepEqual(recipeNutrition(recipe,3,'total').values.energy,{amount:1110,status:'partial'});
  assert.deepEqual(recipeNutrition(recipe,3).values.sodium,{amount:null,status:'unknown'});
  assert.equal(recipeNutrition({...recipe,baseServings:null},3),null);
  const small = calculateNutrition([{name:'연어',amount:125,unit:'g'}],{연어:'2410'}).values;
  assert.equal(displayNumber(small.protein.amount),'25.8');
  assert.equal(small.sugars.amount,null);
  assert.ok(macroShares(small).every(Number.isFinite));
});

test('numeric filters require completed values and meal sums preserve unknowns', () => {
  const completed = calculateNutrition([{name:'연어',amount:200,unit:'g'}],{연어:'2410'});
  assert.ok(nutrientMatches(completed,{energy:220,protein:40,sodium:200}));
  assert.ok(!nutrientMatches(completed,{energy:210}));
  const partial = calculateNutrition([{name:'연어',amount:200,unit:'g'},{name:'쌀',amount:1,unit:'공기'}],{연어:'2410'});
  assert.ok(!nutrientMatches(partial,{protein:20}));
  assert.ok(nutrientMatches(partial,{documented:true}));
  assert.ok(!nutrientMatches(null,{documented:true}));
  assert.deepEqual(sumNutrition([completed,partial,null]).energy,{amount:424,status:'partial'});
  assert.deepEqual(sumNutrition([completed,null]).sugars,{amount:null,status:'unknown'});
});
