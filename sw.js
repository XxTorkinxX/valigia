const CACHE = 'valigia-v11';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'db.js', 'attachments.js', 'maps.js', 'weather.js', 'explore.js', 'manifest.webmanifest',
  'vendor/maplibre/maplibre-gl.js', 'vendor/maplibre/maplibre-gl.css',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
// Prima la rete (chiedendo sempre la versione nuova, non quella tenuta da Chrome), poi la copia salvata se sei offline
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // Mappe e ricerche di luoghi (altri siti) vanno sempre in rete: non riempiono la memoria del telefono
  if (new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
