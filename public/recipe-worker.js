const VERSION = '1.9.0-dev.1';
const PREFIX = 'recipe-lab-offline-';
const CACHE = PREFIX + VERSION;
const scope = new URL(self.registration.scope);
const core = [
  'index.html','recipe-catalog.js','recipe-app.js','manifest.webmanifest','photo-credits.html',
  'home.css','cooking-mode.css','fridge.css','meal-plan.css','pantry-quantity.css','nutrition.css',
  'home.js','cooking-mode.js','cooking-session-model.js','data-backup.js','fridge-model.js','fridge.js',
  'auto-plan.css','auto-plan-model.js','auto-plan.js',
  'meal-plan-model.js','meal-plan.js','nutrition-data.js','nutrition-model.js','nutrition.js',
  'pantry-quantity-model.js','pantry-quantity.js','personal-data.js','personal.js','verified-step-amounts.js',
  'assets/recipe-1-card.webp','assets/recipe-3-card.webp','icons/icon-64.png','icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png',
];
const url = path => new URL(path,scope).href;

function eligible(response, path) {
  if (!response.ok || response.redirected || response.type !== 'basic' || response.url !== url(path)) return false;
  if (/\b(?:private|no-store)\b/i.test(response.headers.get('cache-control') || '')) return false;
  const mime = response.headers.get('content-type') || '';
  if (path.endsWith('.html')) return mime.startsWith('text/html');
  if (path.endsWith('.js')) return /(?:javascript|ecmascript)/.test(mime);
  if (path.endsWith('.css')) return mime.startsWith('text/css');
  if (path.endsWith('.png')) return mime.startsWith('image/png');
  if (path.endsWith('.webmanifest')) return /(?:manifest\+json|application\/json|application\/octet-stream)/.test(mime);
  return mime.startsWith('image/webp');
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const responses = await Promise.all(core.map(async path => {
        const response = await fetch(url(path),{ credentials:'omit', cache:'reload', redirect:'error' });
        if (!eligible(response,path)) throw new Error('Invalid app asset: '+path);
        if (path === 'index.html' && !(await response.clone().text()).includes('<meta name="recipe-lab-version" content="'+VERSION+'">')) {
          throw new Error('The app and worker versions differ');
        }
        return [path,response];
      }));
      const cache = await caches.open(CACHE);
      for (const [path,response] of responses) await cache.put(url(path),response);
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(PREFIX) && key !== CACHE)
    .map(key => caches.delete(key)))));
});

self.addEventListener('fetch', event => {
  const {request} = event;
  const incoming = new URL(request.url);
  if (request.method !== 'GET' || !incoming.href.startsWith(scope.href) || request.headers.has('Authorization')) return;
  let path = incoming.pathname.slice(scope.pathname.length);
  if (request.mode === 'navigate' && (path === '' || path === 'index.html') &&
      (incoming.search === '' || incoming.search === '?pwa=1')) path = 'index.html';
  else if (incoming.search) return;
  const photo = /^assets\/recipe-\d+\.webp$/.test(path);
  if (!core.includes(path) && !photo) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(url(path));
    if (cached) return cached;
    if (!photo) return fetch(request);
    const response = await fetch(url(path),{ credentials:'omit',redirect:'error' });
    if (eligible(response,path)) {
      try { await cache.put(url(path),response.clone()); } catch {}
    }
    return response;
  })());
});
