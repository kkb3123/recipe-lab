import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allergens, assessIngredient, journalKey, exclusionKey } from '../public/personal-data.js';
import { exportBackup, importBackup } from '../public/data-backup.js';

test('distinguishes declared ingredients, package checks, absent and unknown',()=>{
  const recipe=(...names)=>({ingredients:names.map(name=>({name}))});
  assert.equal(allergens.length,19);
  assert.equal(assessIngredient(recipe('계란','간장'),'allergen','난류'),'present');
  assert.equal(assessIngredient(recipe('쯔유(3배 농축)','대파'),'allergen','밀'),'check');
  assert.equal(assessIngredient(recipe('사각어묵'),'allergen','밀'),'check');
  assert.equal(assessIngredient(recipe('무','설탕'),'allergen','밀'),'absent');
  assert.equal(assessIngredient(recipe(),'allergen','밀'),'unknown');
  assert.equal(assessIngredient(recipe('양파'),'ingredient','양 파'),'present');
});

test('backs up personal data in v3 and preserves it when restoring v2 or favorites',()=>{
  const storage=new Map();
  const api={getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
  const records=[{id:'one',recipeId:52,date:'2026-12-01',note:'내 메모',rating:4,again:true}];
  const prefs=[{kind:'ingredient',label:'양파'}];
  api.setItem(journalKey,JSON.stringify(records));
  api.setItem(exclusionKey,JSON.stringify(prefs));
  const exported=exportBackup(api);
  assert.equal(exported.version,4);
  const {recipeLabCookingSessionsV1,...v3data}=exported.data;
  const v3={...exported,version:3,data:v3data};
  const { [journalKey]:oldJournal, [exclusionKey]:oldPrefs, ...v2data }=v3.data;
  importBackup(api,{app:'recipe-lab',version:2,data:v2data});
  importBackup(api,{app:'recipe-lab',version:1,favorites:[1]});
  assert.deepEqual(exportBackup(api).data[journalKey],records);
  assert.deepEqual(exportBackup(api).data[exclusionKey],prefs);
  api.removeItem(journalKey);
  importBackup(api,v3);
  assert.deepEqual(exportBackup(api).data[journalKey],oldJournal);
  assert.throws(()=>importBackup(api,{...v3,data:{...v3.data,[journalKey]:[{...records[0],rating:6}]}}));
  assert.deepEqual(exportBackup(api).data[journalKey],records);
});
