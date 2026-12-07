import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';

export async function checkSource(url,{request=fetch,pause=()=>new Promise(resolve=>setTimeout(resolve,750))}={}){
  const attempts=[];
  for(let retry=0;retry<2;retry++){
    try{
      const response=await request(url,{signal:AbortSignal.timeout(8000)});
      attempts.push(response.status);
      await response.body?.cancel();
      if(response.ok)return {status:'reachable',attempts};
      if(response.status===410)return {status:'gone',attempts};
      if([401,403].includes(response.status))return {status:'access-restricted',attempts};
      if(response.status!==404&&response.status!==408&&response.status!==429&&response.status<500){
        return {status:'manual-review',attempts};
      }
    }catch(error){attempts.push(error.name);}
    if(retry===0)await pause();
  }
  return {status:attempts.every(status=>status===404)?'not-found-review':'temporary-or-unknown',attempts};
}

async function main(){
  const data=readFileSync(new URL('../public/recipe-catalog.js',import.meta.url),'utf8');
  const official=runInNewContext(data+';R.filter(recipe=>verifiedReleaseRecipeIds.has(recipe.id))',{},{timeout:2000});
  const ids=process.argv.slice(2).map(Number);
  if(ids.some(id=>!official.some(recipe=>recipe.id===id)))throw Error('Specify only official recipe IDs');
  const results=[];
  for(const recipe of official.filter(recipe=>!ids.length||ids.includes(recipe.id))){
    const result=recipe.sourceUrl?await checkSource(recipe.sourceUrl):{status:'missing',attempts:[]};
    results.push({id:recipe.id,url:recipe.sourceUrl,...result});
  }
  console.log(JSON.stringify({checkedAt:new Date().toISOString(),results},null,2));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{await main();}catch(error){console.error(error.message);process.exitCode=1;}
}
