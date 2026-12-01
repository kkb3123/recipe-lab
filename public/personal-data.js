import { ingredientId } from './fridge-model.js';

export const exclusionKey = 'recipeLabExclusionsV1';
export const journalKey = 'recipeLabJournalV1';
export const allergenSource = 'https://www.law.go.kr/flDownload.do?bylClsCd=110201&flSeq=147458089&gubun=';
const declarations = {
  난류:'달걀|계란|달걀 노른자|달걀지단', 우유:'우유|흰우유|생크림|버터|체다치즈|크림치즈|파르메산 치즈',
  메밀:'메밀|메밀가루', 땅콩:'땅콩', 대두:'대두|콩나물', 밀:'밀|밀가루', 고등어:'고등어',
  게:'게|꽃게|게살', 새우:'새우|새우살|냉동새우|건새우', 돼지고기:'돼지고기|돼지고기 앞다리살|돼지 앞다리살|다진 돼지고기|삼겹살|통삼겹살|냉동 삼겹살|대패삼겹살|항정살|돼지 목살 얇은 슬라이스',
  복숭아:'복숭아', 토마토:'토마토|방울토마토|홀 토마토', 아황산류:'아황산류', 호두:'호두',
  닭고기:'닭고기|닭다리살|닭가슴살|닭 정육|닭볶음탕용 닭', 쇠고기:'소고기|쇠고기|소고기 양지|소고기 국거리|소고기 불고깃감|소고기 얇은 슬라이스|소갈비|채끝등심',
  오징어:'오징어|손질 오징어', 조개류:'굴|전복|홍합|바지락|바지락살|조개', 잣:'잣',
};
const direct = new Map(Object.entries(declarations).map(([name,values])=>[name,new Set(values.split('|').map(ingredientId))]));
export const allergens = [...direct.keys()];
export const forthcomingAllergens = ['참깨','들깨','아몬드','캐슈너트'];
direct.set('참깨',new Set(['참깨','통깨']));
direct.set('들깨',new Set(['들깨','통들깨']));
direct.set('아몬드',new Set(['아몬드']));
direct.set('캐슈너트',new Set(['캐슈너트','캐슈넛']));
const plainIngredients = new Set(Object.values(declarations).flatMap(value=>value.split('|')).concat(
  '물|찬물|양파|대파|쪽파|무|당근|감자|마늘|다진 마늘|생강|다진 생강|오이|배추|애호박|밥|쌀|설탕|소금|굵은소금|후추|통후추|고춧가루|고운고춧가루|통깨|참깨|들깨|아몬드|캐슈너트|참기름|들기름|올리브유|미나리|느타리버섯|버섯|아보카도|상추|청양고추|깻잎'.split('|')
).map(ingredientId));
const composite = /쯔유|간장|고추장|쌈장|된장|소스|육수|분말|스프|어묵|맛살|햄|스팸|소시지|두부|떡|맛술|미림|술|액젓|참치액|김치|면|빵|치즈|배음료|조미/u;
export const exclusionStatuses = { present:'재료 포함 확인', check:'원재료 추가 확인 필요', absent:'재료표에서 확인되지 않음', unknown:'정보 미확인' };

export function assessIngredient(recipe,kind,label) {
  if (!Array.isArray(recipe.ingredients) || !recipe.ingredients.length) return 'unknown';
  const match = kind === 'allergen' ? direct.get(label) : new Set([ingredientId(label)]);
  if (!match) return 'unknown';
  const names = recipe.ingredients.map(item=>item.name);
  if (names.some(name=>typeof name==='string' && match.has(ingredientId(name)))) return 'present';
  if (names.some(name=>typeof name==='string' && composite.test(name))) return 'check';
  if (names.some(name=>typeof name!=='string' || !plainIngredients.has(ingredientId(name)))) return 'unknown';
  return 'absent';
}
export function readPersonal(storage,key) {
  try { const value=JSON.parse(storage.getItem(key)); return Array.isArray(value)?value:[]; }
  catch { return []; }
}
export function validPreference(value) {
  return value && (value.kind==='allergen' ? direct.has(value.label) :
    value.kind==='ingredient' && typeof value.label==='string' && value.label.trim().length>0 && value.label.length<=60);
}
export function validJournalEntry(entry) {
  if (!entry || typeof entry.id!=='string' || !/^[a-zA-Z0-9-]{1,64}$/.test(entry.id) ||
      !Number.isSafeInteger(entry.recipeId) || entry.recipeId<1 ||
      !Number.isInteger(entry.rating) || entry.rating<1 || entry.rating>5 ||
      typeof entry.note!=='string' || entry.note.length>1600 || typeof entry.again!=='boolean' ||
      typeof entry.date!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) return false;
  const date=new Date(entry.date+'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0,10)===entry.date;
}
