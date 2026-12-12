// Mappa offline della zona del viaggio (tappa 8)
// OpenFreeMap permette di salvare la mappa sul telefono se ogni scaricamento:
//  - resta sotto i 3.000 riquadri e i 50 MB,
//  - fa al massimo 4 richieste insieme,
//  - è avviato dalla persona (niente scaricamenti automatici).
// Se la zona è grande, la persona può avviare un secondo scaricamento che continua da dove si era fermato.
//
// I riquadri finiscono in una cache del browser per viaggio ("valigia-map-ID"); stile, simboli e caratteri
// in "valigia-map-common". Il service worker (sw.js) li usa quando la mappa li chiede.

import { STYLE_URL, hasCoords } from './maps.js';

const COMMON = 'valigia-map-common';
const cacheName = (tripId) => `valigia-map-${tripId}`;
const metaKey = (tripId) => `valigia.offlineMap.${tripId}`;

export const MAX_TILES = 3000;
export const MAX_BYTES = 50 * 1024 * 1024;
const PARALLEL = 4;
const MAX_Z = 14; // oltre lo zoom 14 la mappa ingrandisce gli stessi riquadri
const GLYPH_RANGES = ['0-255', '256-511', '512-767', '768-1023', '1024-1279', '8192-8447'];

// Gli indirizzi dei riquadri contengono la data dei dati (cambia ogni settimana):
// la togliamo, così la mappa salvata funziona anche dopo un aggiornamento. Uguale in sw.js.
export const tileKey = (url) => url.replace(/^(https:\/\/tiles\.openfreemap\.org\/[^/?]+)\/[^/?]+\/(\d+\/\d+\/\d+\.(?:pbf|png))$/, '$1/offline/$2');

export const cachesOk = () => 'caches' in window;

export function getInfo(tripId) {
  try { return JSON.parse(localStorage.getItem(metaKey(tripId)) || 'null'); } catch { return null; }
}
const setInfo = (tripId, v) => localStorage.setItem(metaKey(tripId), JSON.stringify(v));

export async function removeMap(tripId) {
  localStorage.removeItem(metaKey(tripId));
  if (cachesOk()) await caches.delete(cacheName(tripId));
  // Se nessun viaggio ha più la mappa, via anche stile e caratteri
  const any = Object.keys(localStorage).some((k) => k.startsWith('valigia.offlineMap.'));
  if (!any && cachesOk()) await caches.delete(COMMON);
}

// ---------- Quali riquadri servono ----------
const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat, z) => {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};
const boxAround = (p, km) => {
  const dLat = km / 111;
  const dLon = km / (111 * Math.max(0.2, Math.cos((p.lat * Math.PI) / 180)));
  return { w: p.lon - dLon, e: p.lon + dLon, s: p.lat - dLat, n: p.lat + dLat };
};
function tilesOf(box, z, out) {
  const max = 2 ** z - 1;
  const x0 = Math.max(0, lon2x(box.w, z)), x1 = Math.min(max, lon2x(box.e, z));
  const y0 = Math.max(0, lat2y(box.n, z)), y1 = Math.min(max, lat2y(box.s, z));
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.add(`${z}/${x}/${y}`);
}
const countOf = (box, z) => (lon2x(box.e, z) - lon2x(box.w, z) + 1) * (lat2y(box.s, z) - lat2y(box.n, z) + 1);

// I punti del viaggio: centro della destinazione, tappe, alloggi e prenotazioni, "Da vedere"
export function tripPoints(trip) {
  const pts = [];
  if (hasCoords(trip.geo)) pts.push({ ...trip.geo, main: true });
  (trip.stops || []).forEach((x) => { if (hasCoords(x)) pts.push(x); });
  (trip.bookings || []).forEach((b) => { if (hasCoords(b)) pts.push(b); });
  (trip.wishlist || []).forEach((w) => { if (hasCoords(w)) pts.push(w); });
  return pts.map((p) => ({ lat: +p.lat, lon: +p.lon, main: !!p.main }));
}

// Lista dei riquadri in ordine di importanza: prima la visione d'insieme, poi il dettaglio vicino ai punti.
// Così, se ci si ferma al limite, si ha comunque una mappa utile di tutta la zona.
export function planTiles(points) {
  if (!points.length) return [];
  const main = points.find((p) => p.main) || points[0];
  const all = {
    w: Math.min(...points.map((p) => p.lon)), e: Math.max(...points.map((p) => p.lon)),
    s: Math.min(...points.map((p) => p.lat)), n: Math.max(...points.map((p) => p.lat)),
  };
  const groups = [];
  const add = (fn) => { const s = new Set(); fn(s); groups.push(s); };
  // 1. Tutta la zona del viaggio, poco dettagliata
  const wide = { w: all.w - 0.3, e: all.e + 0.3, s: all.s - 0.2, n: all.n + 0.2 };
  for (let z = 0; z <= 10; z++) { if (countOf(wide, z) > 300) break; add((s) => tilesOf(wide, z, s)); }
  // 2. La città di destinazione
  for (let z = 8; z <= 12; z++) add((s) => tilesOf(boxAround(main, z <= 10 ? 25 : 15), z, s));
  // 3. Intorno a ogni punto, sempre più nel dettaglio
  [[12, 5], [13, 3], [14, 1.5]].forEach(([z, km]) => add((s) => points.forEach((p) => tilesOf(boxAround(p, km), z, s))));
  // 4. La città al massimo dettaglio
  add((s) => tilesOf(boxAround(main, 8), 13, s));
  add((s) => tilesOf(boxAround(main, 4), MAX_Z, s));
  const seen = new Set(), out = [];
  groups.forEach((g) => g.forEach((t) => { if (!seen.has(t)) { seen.add(t); out.push(t); } }));
  return out;
}

// ---------- Scaricamento ----------
async function getJson(url, cache) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`errore ${res.status}`);
  await cache.put(url, res.clone());
  return res.json();
}
const fill = (tpl, map) => tpl.replace(/\{(\w+)\}/g, (_, k) => (k in map ? map[k] : `{${k}}`));

// Stile, simboli e caratteri della mappa (pochi file, piccoli)
async function saveBasics(cache) {
  const style = await getJson(STYLE_URL, cache);
  const sources = [];
  for (const [id, src] of Object.entries(style.sources || {})) {
    if (src.type !== 'vector' && src.type !== 'raster') continue;
    let tiles = src.tiles, maxzoom = src.maxzoom;
    if (src.url) {
      const tj = await getJson(src.url, cache);
      tiles = tj.tiles;
      maxzoom = maxzoom ?? tj.maxzoom;
    }
    if (tiles && tiles[0]) sources.push({ id, tpl: tiles[0], maxzoom: Math.min(maxzoom ?? MAX_Z, MAX_Z) });
  }
  const extra = [];
  const sprites = Array.isArray(style.sprite) ? style.sprite.map((s) => s.url) : style.sprite ? [style.sprite] : [];
  sprites.forEach((s) => ['', '@2x'].forEach((r) => extra.push(`${s}${r}.json`, `${s}${r}.png`)));
  if (style.glyphs) {
    const stacks = new Set();
    (style.layers || []).forEach((l) => { const f = l.layout && l.layout['text-font']; if (Array.isArray(f) && f.every((x) => typeof x === 'string')) stacks.add(f.join(',')); });
    stacks.forEach((fs) => GLYPH_RANGES.forEach((r) => extra.push(fill(style.glyphs, { fontstack: encodeURIComponent(fs).replace(/%2C/g, ','), range: r }))));
  }
  let bytes = 0;
  await runPool(extra, async (url) => {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (res.ok) { const b = await res.clone().blob(); bytes += b.size; await cache.put(url, res); }
    } catch { /* un carattere mancante non blocca la mappa */ }
  });
  return { sources, bytes };
}

async function runPool(items, worker, shouldStop = () => false) {
  let i = 0;
  const next = async () => {
    while (i < items.length && !shouldStop()) { const item = items[i++]; await worker(item); }
  };
  await Promise.all(Array.from({ length: PARALLEL }, next));
}

// Scarica la mappa della zona del viaggio. onProgress({ done, total, bytes })
// Restituisce { complete, tiles, bytes, missing }
export async function downloadMap(trip, onProgress = () => {}, signal = null) {
  if (!cachesOk()) throw new Error('Questo browser non permette di salvare la mappa.');
  if (!navigator.onLine) throw new Error('Sei offline: per scaricare la mappa serve internet (meglio il Wi-Fi).');
  const points = tripPoints(trip);
  if (!points.length) throw new Error('Il viaggio non ha ancora posizioni sulla mappa: aggiungi la destinazione o qualche tappa con l\'indirizzo.');
  const common = await caches.open(COMMON);
  const tiles = await caches.open(cacheName(trip.id));
  let basics;
  try { basics = await saveBasics(common); } catch { throw new Error('Non riesco a raggiungere il servizio delle mappe. Riprova tra poco.'); }

  const plan = planTiles(points);
  // Tutte le "fonti" di riquadri (la mappa vera e il rilievo per gli zoom bassi)
  const urls = [];
  plan.forEach((t) => {
    const z = +t.split('/')[0];
    basics.sources.forEach((s) => { if (z <= s.maxzoom) { const [, x, y] = t.split('/'); urls.push(fill(s.tpl, { z, x, y })); } });
  });
  // Salta quelli già salvati (un secondo scaricamento continua da dove si era fermato)
  const todo = [];
  for (const u of urls) if (!(await tiles.match(tileKey(u)))) todo.push(u);

  let bytes = basics.bytes, done = 0, fetched = 0, failed = 0;
  // Ci si ferma un po' prima dei 50 MB: intanto possono arrivare ancora 3 riquadri già chiesti
  const stop = () => (signal && signal.aborted) || fetched >= MAX_TILES || bytes >= MAX_BYTES * 0.9;
  onProgress({ done, total: todo.length, bytes });
  await runPool(todo, async (u) => {
    try {
      fetched++;
      const res = await fetch(u);
      if (!res.ok) { failed++; return; }
      const blob = await res.blob();
      bytes += blob.size;
      await tiles.put(tileKey(u), new Response(blob, { headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/x-protobuf' } }));
      done++;
    } catch { failed++; }
    onProgress({ done, total: todo.length, bytes });
  }, stop);

  const saved = (await tiles.keys()).length;
  const missing = todo.length - done;
  const prev = getInfo(trip.id) || {};
  const info = { at: new Date().toISOString(), tiles: saved, bytes: (prev.bytes || 0) + bytes, complete: missing === 0, missing };
  setInfo(trip.id, info);
  return { ...info, aborted: !!(signal && signal.aborted), failed };
}

// Quanto occupa più o meno (in MB, arrotondato)
export const mbLabel = (bytes) => `${Math.max(0.1, bytes / 1048576).toFixed(bytes > 10485760 ? 0 : 1).replace('.', ',')} MB`;
