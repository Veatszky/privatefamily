/* Service worker Private Family (build 202612262359): aset statis saja. */
const V = 'pf-202612262359';
const ASET = ['./', 'index.html', 'css/style.css?v=202612262359', 'js/config.js?v=202612262359', 'js/app.js?v=202612262359', 'js/vendor/qrcode.min.js?v=202612262359'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(ASET)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  if (r.mode === 'navigate') { e.respondWith(fetch(r).then(x => { const cp = x.clone(); caches.open(V).then(c => c.put('index.html', cp)); return x; }).catch(() => caches.match('index.html'))); return; }
  e.respondWith(caches.match(r).then(hit => { const net = fetch(r).then(x => { if (x.ok) { const cp = x.clone(); caches.open(V).then(c => c.put(r, cp)); } return x; }).catch(() => hit); return hit || net; }));
});
