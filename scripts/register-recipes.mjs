import assert from 'node:assert/strict';
import { createHash,randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, openSync, closeSync, renameSync, unlinkSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { isDeepStrictEqual } from 'node:util';
import { assertNewRecipe, normalizedTitle } from './recipe-quality.mjs';

const recipeLine = /^const R=(.*);$/m;
const photoLine = /^const REVIEWED_PHOTOS = Object.freeze\((.*)\);$/m;
const categoryBlock = /^const primaryCategoryGroups = Object.freeze\(\{\n[\s\S]*?^\}\);$/m;
const text = value => typeof value === 'string' && value.trim() && !/[<>]/u.test(value);
export const recipeHash = recipe => createHash('sha256').update(JSON.stringify(recipe)).digest('hex');

function loadCatalog(source) {
  assert.ok(recipeLine.test(source)&&photoLine.test(source)&&categoryBlock.test(source),'Unsupported catalog layout');
  const categories = JSON.parse(runInNewContext(source+';JSON.stringify(primaryCategoryGroups)',{},{timeout:1000}));
  for(const [category,ids] of Object.entries(categories)) {
    assert.ok(text(category)&&Array.isArray(ids),'Invalid catalog category');
  }
  return {recipes:JSON.parse(source.match(recipeLine)[1]),photos:JSON.parse(source.match(photoLine)[1]),categories};
}

function validateItem(item, categories) {
  const {action,recipe,category,sourceType,servingsStatus,conversionNote,photo,splits=[]}=item;
  assert.ok(action==='add'||action==='correct','Invalid batch action');
  assert.ok(Object.hasOwn(categories,category),'Unknown primary category');
  assert.ok(['official-post','official-video','reconstruction'].includes(sourceType),'Invalid source type');
  assert.equal(Boolean(recipe?.recreation),sourceType==='reconstruction','Source type and recipe attribution disagree');
  assert.ok(['stated','not-stated'].includes(servingsStatus)&&
    (recipe?.baseServings===null)===(servingsStatus==='not-stated'),'Serving status mismatch');
  assert.ok(text(conversionNote),'Missing conversion record');
  assertNewRecipe(recipe,photo);
  assert.ok([recipe.name,recipe.chef || recipe.name,recipe.country,recipe.type,recipe.emoji,recipe.difficulty,
    recipe.sourceTitle,recipe.tip,recipe.sourceNote].every(text),'Invalid recipe text');
  assert.ok(Array.isArray(recipe.prep)&&[...recipe.prep,...recipe.steps].every(text),'Invalid preparation or step text');
  assert.ok(recipe.ingredients.every(item=>text(item.name)&&text(item.unit)&&
    (item.amount===null?text(item.quantityText):(item.unit!=='원문'&&(!Object.hasOwn(item,'quantityText')||text(item.quantityText))))),'Invalid ingredient fields');
  assert.ok(Array.isArray(splits),'Invalid split quantities');
  const totals=new Map();
  for(const {step,name,amount,unit} of splits){
    const entry=recipe.ingredients.find(ingredient=>ingredient.name===name);
    assert.ok(Number.isInteger(step)&&step>=0&&step<recipe.steps.length,'Invalid split step');
    assert.ok(entry&&Number.isFinite(entry.amount)&&entry.unit===unit&&Number.isFinite(amount)&&amount>0,'Ingredient unit or split mismatch');
    const total=(totals.get(name)??0)+amount;
    assert.ok(total<=entry.amount+1e-8,'Split quantity exceeds ingredient total');
    totals.set(name,total);
  }
  return {...recipe,sourceType,servingsStatus,conversionNote};
}

export function registerBatch(publicDir, batch, {apply=false}={}) {
  const catalogPath=resolve(publicDir,'recipe-catalog.js');
  const lockPath=catalogPath+'.register-lock';
  let lock;
  let temporary;
  try {
    if(apply)lock=openSync(lockPath,'wx',0o600);
    const original=readFileSync(catalogPath,'utf8');
    const {recipes,photos,categories}=loadCatalog(original);
    const counts=Object.fromEntries(Object.entries(categories).map(([name,ids])=>[name,ids.length]));
    const categoryById=new Map(Object.entries(categories).flatMap(([name,ids])=>ids.map(id=>[id,name])));
    const credits=readFileSync(resolve(publicDir,'photo-credits.html'),'utf8');
    assert.ok(Array.isArray(batch?.items)&&batch.items.length>0,'Batch items required');
    const ids=new Set();
    const changes=[];
    const warnings=[];
    const similar=name=>normalizedTitle(name.replace(/^(?:류수영|백종원|어남선생|평생|초간단)\s*/u,''));
    for(const item of batch.items) {
      const next=validateItem(item,categories);
      const {id}=next;
      const {category,photo,action}=item;
      assert.ok(!ids.has(id),`Duplicate batch ID ${id}`);
      ids.add(id);
      assert.equal(photo.thumbnail,`assets/recipe-${id}.webp`,'Unexpected photo path');
      assert.ok(['ai-generated','commons'].includes(photo.rights),'Missing supported photo rights');
      assert.ok(text(photo.credit)&&text(photo.license),'Invalid photo credit or license');
      const origin=new URL(photo.source);
      assert.equal(origin.protocol,'https:','Invalid photo provenance');
      if(photo.rights==='ai-generated'){
        assert.equal(photo.url,photo.thumbnail,'AI photo must use the reviewed local file');
        assert.match(photo.credit,/AI/u,'AI photo label required');
      } else {
        assert.equal(origin.hostname,'commons.wikimedia.org','Commons credit must identify the source');
        assert.equal(new URL(photo.license).hostname,'creativecommons.org','Commons license URL required');
        assert.equal(new URL(photo.url).hostname,'commons.wikimedia.org','Invalid Commons image URL');
      }
      const image=readFileSync(resolve(publicDir,photo.thumbnail));
      assert.ok(image.length<150_000&&image.toString('ascii',8,12)==='WEBP',`Invalid photo file ${id}`);
      assert.ok(credits.includes(`id="photo-${id}"`),`Missing photo credit ${id}`);
      const index=recipes.findIndex(recipe=>recipe.id===id);
      const prior=recipes[index];
      if(prior&&isDeepStrictEqual(prior,next)&&categoryById.get(id)===category&&isDeepStrictEqual(photos[id],photo)){
        changes.push({id,name:next.name,category,status:'unchanged'});
        continue;
      }
      if(action==='add')assert.ok(!prior,`Recipe ID collision ${id}`);
      else {
        assert.ok(prior&&item.beforeHash===recipeHash(prior),`Correction baseline mismatch ${id}`);
        assert.equal(next.name,prior.name,'Correction must preserve recipe name');
        assert.equal(next.chef,prior.chef,'Correction must preserve chef');
        assert.deepEqual(photo,photos[id],'Correction must preserve photo metadata');
      }
      for(const other of recipes){
        if(other.id===id)continue;
        assert.notEqual(normalizedTitle(other.name),normalizedTitle(next.name),`Duplicate title ${next.name}`);
        if(next.sourceUrl!==prior?.sourceUrl)assert.notEqual(other.sourceUrl,next.sourceUrl,`Duplicate source ${next.sourceUrl}`);
        if(similar(other.name)===similar(next.name))warnings.push({id,possibleDuplicate:other.id});
      }
      if(prior)categories[categoryById.get(id)]=categories[categoryById.get(id)].filter(key=>key!==id);
      categories[category].push(id);
      categories[category].sort((a,b)=>a-b);
      if(prior)recipes[index]=next;
      else recipes.push(next);
      photos[id]=photo;
      changes.push({id,name:next.name,category,status:action==='add'?'added':'corrected',previousCategory:categoryById.get(id)});
    }
    const categoriesDelta=Object.fromEntries(Object.entries(categories).map(([name,ids])=>[name,
      {before:counts[name],after:ids.length,delta:ids.length-counts[name]}]));
    const changed=changes.some(({status})=>status!=='unchanged');
    if(apply&&changed){
      const groups='const primaryCategoryGroups = Object.freeze({\n'+Object.entries(categories)
        .map(([label,keys])=>`  ${JSON.stringify(label)}: ${JSON.stringify(keys)},`).join('\n')+'\n});';
      const output=original.replace(recipeLine,()=>`const R=${JSON.stringify(recipes)};`)
        .replace(photoLine,()=>`const REVIEWED_PHOTOS = Object.freeze(${JSON.stringify(photos)});`)
        .replace(categoryBlock,()=>groups);
      loadCatalog(output);
      temporary=catalogPath+'.register-'+randomUUID()+'.tmp';
      writeFileSync(temporary,output,{flag:'wx',mode:statSync(catalogPath).mode&0o777});
      assert.equal(readFileSync(catalogPath,'utf8'),original,'Catalog changed during registration');
      renameSync(temporary,catalogPath);
      temporary=undefined;
    }
    return {mode:apply?'apply':'dry-run',changes,categories:categoriesDelta,warnings};
  } finally {
    if(temporary) { try { unlinkSync(temporary); } catch(error) { if(error.code!=='ENOENT')throw error; } }
    if(lock!==undefined){closeSync(lock);unlinkSync(lockPath);}
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try {
    const [file,flag='--dry-run',extra]=process.argv.slice(2);
    assert.ok(file&&!extra&&['--dry-run','--apply'].includes(flag),'Usage: node scripts/register-recipes.mjs batch.json [--dry-run|--apply]');
    const dir=fileURLToPath(new URL('../public/',import.meta.url));
    const report=registerBatch(dir,JSON.parse(readFileSync(file,'utf8')),{apply:flag==='--apply'});
    console.log(JSON.stringify(report,null,2));
  } catch(error) {
    console.error(error.message);
    process.exitCode=1;
  }
}
