import { cookingSessionsKey } from './cooking-session-model.js';
import { exclusionKey, journalKey, validJournalEntry, validPreference } from './personal-data.js';
import { fridgeKey } from './fridge-model.js';
import { mealPlanKey, meals } from './meal-plan-model.js';
import { quantityKey } from './pantry-quantity-model.js';

const favoritesKey = 'recipeLabFavorites';
export const shoppingKey = 'recipeLabShoppingV13';
const keys = [favoritesKey, shoppingKey, fridgeKey, quantityKey, mealPlanKey];
const extendedKeys = [...keys, exclusionKey, journalKey];
const sessionKeys = [...extendedKeys,cookingSessionsKey];
const plain = value => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype;
const safe = text => typeof text === 'string' && text.length > 0 && text.length <= 512 &&
  !['__proto__','prototype','constructor'].includes(text);
const id = value => Number.isSafeInteger(value) && value > 0;
const portion = value => Number.isInteger(value) && value >= 1 && value <= 30;
const slotKey = key => {
  const match = /^(\d{4}-\d{2}-\d{2})\/(.+)$/.exec(key);
  if (!match || !meals.includes(match[2])) return false;
  const date = new Date(match[1] + 'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0,10) === match[1];
};
const map = (value,test) => plain(value) && Object.entries(value).every(([key,val]) => safe(key) && test(val,key));
const nonnegative = value => Number.isFinite(value) && value >= 0;
const step = value => Number.isSafeInteger(value) && value >= 0;
const validators = {
  [cookingSessionsKey]: x => map(x, (v,k) => plain(v) && id(v.recipeId) && k === String(v.recipeId) &&
    safe(v.token) && typeof v.dataVersion === 'string' && /^[0-9a-f]{1,8}$/.test(v.dataVersion) &&
    (v.servings === null || (id(v.servings) && v.servings <= 99)) && step(v.step) &&
    Array.isArray(v.completedSteps) && v.completedSteps.every(step) &&
    nonnegative(v.deadline) && nonnegative(v.remaining) && typeof v.timerEnded === 'boolean' &&
    typeof v.deducted === 'boolean'),
  [exclusionKey]: x => Array.isArray(x) && x.every(validPreference),
  [journalKey]: x => Array.isArray(x) && x.every(validJournalEntry) && new Set(x.map(entry=>entry.id)).size===x.length,
  [favoritesKey]: x => Array.isArray(x) && x.every(id),
  [shoppingKey]: x => map(x, v => plain(v) && safe(v.label) && typeof v.done === 'boolean'),
  [fridgeKey]: x => Array.isArray(x) && x.every(safe),
  [quantityKey]: x => plain(x) && map(x.stock, v => plain(v) && Number.isFinite(v.amount) &&
    v.amount >= 0 && safe(v.unit)) && map(x.receipts, v => v === true),
  [mealPlanKey]: x => plain(x) && portion(x.family) && map(x.slots, (v,k) => slotKey(k) &&
    plain(v) && id(v.id) && (v.servings === null || portion(v.servings))) &&
    map(x.submitted, (v,k) => slotKey(k) && Array.isArray(v) && v.every(safe)),
};

export function exportBackup(storage) {
  return { app: 'recipe-lab', version: 4, data: Object.fromEntries(sessionKeys.map(key =>
    [key, JSON.parse(storage.getItem(key) ?? 'null')])) };
}

export function validateBackup(payload) {
  if (!plain(payload) || payload.app !== 'recipe-lab') throw Error('레시피 연구소 백업 파일이 아닙니다.');
  if (payload.version === 1 && validators[favoritesKey](payload.favorites)) return { [favoritesKey]: payload.favorites };
  const accepted = payload.version === 2 ? keys : payload.version === 3 ? extendedKeys : payload.version === 4 ? sessionKeys : null;
  if (!accepted || !plain(payload.data) ||
      Object.keys(payload.data).length !== accepted.length ||
      !accepted.every(key => Object.hasOwn(payload.data,key) &&
        (payload.data[key] === null || validators[key](payload.data[key])))) {
    throw Error('지원하지 않거나 손상된 백업입니다.');
  }
  return payload.data;
}

export function writeStorage(storage, updates) {
  const previous = Object.fromEntries(Object.keys(updates).map(key => [key,storage.getItem(key)]));
  const written = [];
  try {
    for (const [key,value] of Object.entries(updates)) {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key,JSON.stringify(value));
      written.push(key);
    }
  } catch (error) {
    // Restore only the keys already changed by this transaction.
    for (const key of written.reverse()) {
      if (previous[key] === null) storage.removeItem(key);
      else storage.setItem(key,previous[key]);
    }
    throw error;
  }
}

export function importBackup(storage, payload) {
  const updates = {...validateBackup(payload)};
  const restored = updates[cookingSessionsKey];
  if (restored) {
    let current;
    try { current = JSON.parse(storage.getItem(cookingSessionsKey)); } catch {}
    updates[cookingSessionsKey] = Object.fromEntries(Object.entries(restored).map(([id, session]) => {
      const previous = current?.[id];
      if (previous?.token !== session.token || previous.dataVersion !== session.dataVersion || !previous.deducted) return [id, session];
      return [id, {...session,deducted:true}];
    }));
  }
  writeStorage(storage,updates);
}
