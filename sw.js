const CACHE = 'valigia-v12';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'db.js', 'attachments.js', 'maps.js', 'weather.js', 'explore.js', 'offline.js', 'manifest.webmanifest',
  'vendor/maplibre/maplibre-gl.js', 'vendor/maplibre/maplibre-gl.css',
  'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
// Le mappe salvate per l'offline (valigia-map-...) non si cancellano quando l'app si aggiorna
const KEEP = (k) => k === CACHE || k.startsWith('valigia-map-');
const MAP_HOST = 'tiles.openfreemap.org';
const MAP_COMMON = 'valigia-map-common';
// Uguale a tileKey in offline.js: toglie la data dei dati dall'indirizzo del riquadro
const tileKey = (url) => url.replace(/^(https:\/\/tiles\.openfreemap\.org\/[^/?]+)\/[^/?]+\/(\d+\/\d+\/\d+\.(?:pbf|png))$/, '$1/offline/$2');

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => !KEEP(k)).map((k) => caches.delete(k)))));
  self.clients.claim();
});

// Mappa: i riquadri salvati si usano subito (anche online, si risparmia rete);
// stile, simboli e caratteri prima dalla rete, poi dalla copia salvata se sei offline
function mapFetch(req) {
  const key = tileKey(req.url);
  if (key !== req.url) {
    return caches.match(key).then((hit) => hit || fetch(req));
  }
  return fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(MAP_COMMON).then((c) => c.put(req.url, copy)); }
    return res;
  }).catch(() => caches.match(req.url).then((r) => r || Response.error()));
}

// Prima la rete (chiedendo sempre la versione nuova, non quella tenuta da Chrome), poi la copia salvata se sei offline
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.hostname === MAP_HOST) { e.respondWith(mapFetch(e.request)); return; }
  // Ricerche di luoghi e meteo (altri siti) vanno sempre in rete
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
