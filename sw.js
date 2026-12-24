// Apre l'app anche senza rete; prezzi e ricerche passano sempre da internet.
// Le carte sono in localStorage: qui si salvano solo i file dell'app.
const C = 'carte-v5', FILES = ['./', 'motore.js?v=4', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
// "reload" salta la memoria del browser: pagina e motore salvati insieme sono sempre della stessa versione
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('carte-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
const saved = async q => (await caches.match(q)) || (q.mode === 'navigate' ? caches.match('./') : undefined);
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(async r => {
    if (!r.ok) return (await saved(e.request)) || r;
    const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k)));
    return r;
  }).catch(async () => (await saved(e.request)) || Response.error()));
});
