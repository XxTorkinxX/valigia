// Mappe e luoghi (tappa 5)
// - La mappa è MapLibre (libreria gratuita, in vendor/maplibre) con lo stile gratuito di OpenFreeMap.
// - Indirizzi e luoghi vengono da Geoapify (piano gratuito: 3.000 crediti al giorno).
//   La chiave la incolla Ivan nelle Impostazioni dell'app e resta salvata solo sul telefono.

const KEY_STORE = 'valigia.geoapifyKey';
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const API = 'https://api.geoapify.com';
export const DEFAULT_CENTER = { lat: 41.9, lon: 12.5 }; // Roma, se non sappiamo dove guardare

export const getKey = () => (localStorage.getItem(KEY_STORE) || '').trim();
export const setKey = (k) => { const v = String(k || '').trim(); if (v) localStorage.setItem(KEY_STORE, v); else localStorage.removeItem(KEY_STORE); };
export const hasKey = () => !!getKey();
export const hasCoords = (x) => !!x && Number.isFinite(x.lat) && Number.isFinite(x.lon);

// ---------- Geoapify ----------
export class GeoError extends Error {
  constructor(kind, msg) { super(msg); this.kind = kind; }
}

async function call(path, params, key = getKey()) {
  if (!key) throw new GeoError('nokey', 'Manca la chiave di Geoapify: aggiungila nelle Impostazioni.');
  if (!navigator.onLine) throw new GeoError('offline', 'Sei offline: per cercare luoghi serve internet.');
  const q = new URLSearchParams({ ...params, apiKey: key });
  let res;
  try {
    res = await fetch(`${API}${path}?${q}`);
  } catch {
    throw new GeoError('offline', 'Non riesco a collegarmi: controlla la connessione.');
  }
  if (res.status === 401 || res.status === 403) throw new GeoError('badkey', 'La chiave di Geoapify non è valida: ricontrollala nelle Impostazioni.');
  if (res.status === 429) throw new GeoError('limit', 'Per oggi sono finite le ricerche gratuite. Riprova domani.');
  if (res.status === 400 && path.startsWith('/v1/routing')) throw new GeoError('noroute', 'Non trovo una strada tra questi due punti.');
  if (!res.ok) throw new GeoError('server', `Il servizio dei luoghi non risponde (errore ${res.status}). Riprova tra poco.`);
  return res.json();
}

const bias = (near) => (hasCoords(near) ? { bias: `proximity:${near.lon},${near.lat}` } : {});
// Se sappiamo in che Paese è il viaggio, si cerca solo lì (es. "Disneyland" in Giappone, non in America)
const only = (near) => (near && /^[a-z]{2}$/.test(near.cc || '') ? { filter: `countrycode:${near.cc}` } : {});
const cleanPlace = (r) => ({
  name: r.name || r.address_line1 || '',
  address: r.formatted || [r.address_line1, r.address_line2].filter(Boolean).join(', '),
  line1: r.address_line1 || r.name || '',
  line2: r.address_line2 || '',
  lat: +r.lat, lon: +r.lon,
  type: r.result_type || '',
  cc: (r.country_code || '').toLowerCase(),
  country: r.country || '',
  categories: r.categories || [],
  distance: Number.isFinite(r.distance) ? r.distance : null,
});

// Suggerimenti mentre si scrive un indirizzo
// everywhere = true: cerca in tutto il mondo anche se il viaggio ha un Paese
export async function autocomplete(text, near, everywhere = false) {
  const data = await call('/v1/geocode/autocomplete', { text, lang: 'it', limit: 5, format: 'json', ...bias(near), ...(everywhere ? {} : only(near)) });
  return (data.results || []).map(cleanPlace).filter(hasCoords);
}
// Trova le coordinate di un indirizzo scritto a mano
export async function geocode(text, near) {
  const data = await call('/v1/geocode/search', { text, lang: 'it', limit: 1, format: 'json', ...bias(near), ...only(near) });
  const r = (data.results || []).map(cleanPlace).filter(hasCoords);
  if (!r.length && only(near).filter) return geocode(text, { lat: near.lat, lon: near.lon }); // non trovato nel Paese: riprova ovunque
  return r[0] || null;
}
// Da un punto sulla mappa all'indirizzo
export async function reverse(lat, lon) {
  const data = await call('/v1/geocode/reverse', { lat, lon, lang: 'it', format: 'json' });
  const r = (data.results || []).map(cleanPlace);
  return r[0] || null;
}
// Luoghi vicini di una categoria
export const PLACE_TYPES = [
  { value: 'catering.restaurant', label: 'Ristoranti', icon: '🍽️', kind: 'cibo' },
  { value: 'catering.cafe,catering.ice_cream', label: 'Bar e gelati', icon: '☕', kind: 'cibo' },
  { value: 'tourism.sights,tourism.attraction', label: 'Da vedere', icon: '🏛️', kind: 'visita' },
  { value: 'entertainment.museum', label: 'Musei', icon: '🖼️', kind: 'visita' },
  { value: 'leisure.park,leisure.playground', label: 'Parchi e giochi', icon: '🌳', kind: 'natura' },
  { value: 'commercial.supermarket', label: 'Supermercati', icon: '🛒', kind: 'shopping' },
  { value: 'healthcare.pharmacy', label: 'Farmacie', icon: '💊', kind: 'altro' },
  { value: 'service.vehicle.fuel,parking.cars', label: 'Benzina e parcheggi', icon: '⛽', kind: 'altro' },
];
export async function nearby(categories, center, radius = 1500) {
  const data = await call('/v2/places', {
    categories, filter: `circle:${center.lon},${center.lat},${radius}`,
    bias: `proximity:${center.lon},${center.lat}`, limit: 30, lang: 'it',
  });
  return (data.features || []).map((f) => cleanPlace(f.properties || {})).filter((p) => p.name && hasCoords(p));
}
// Distanza e tempo da un punto all'altro (tappa 6). Costa 1 credito per ogni coppia di tappe.
// "Mezzi" usa una stima di Geoapify (approximated_transit): orari veri solo su Google Maps.
const ROUTE_MODES = { walk: 'walk', drive: 'drive', transit: 'approximated_transit' };
export async function route(a, b, mode = 'walk') {
  const data = await call('/v1/routing', {
    waypoints: `${a.lat},${a.lon}|${b.lat},${b.lon}`, mode: ROUTE_MODES[mode] || 'walk', format: 'json',
  });
  const r = (data.results || [])[0];
  if (!r || !Number.isFinite(r.distance) || !Number.isFinite(r.time)) throw new GeoError('noroute', 'Non trovo una strada tra questi due punti.');
  return { distance: Math.round(r.distance), time: Math.round(r.time) };
}

// Prova la chiave con una ricerca piccolissima
export async function testKey(key) {
  await call('/v1/geocode/autocomplete', { text: 'Roma', limit: 1, format: 'json' }, key.trim());
}

// ---------- Mappa ----------
let libPromise = null;
export function loadMapLibre() {
  if (window.maplibregl) return Promise.resolve(window.maplibregl);
  if (!libPromise) {
    libPromise = new Promise((resolve, reject) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = 'vendor/maplibre/maplibre-gl.css';
      document.head.appendChild(css);
      const s = document.createElement('script');
      s.src = 'vendor/maplibre/maplibre-gl.js';
      s.onload = () => resolve(window.maplibregl);
      s.onerror = () => { libPromise = null; reject(new Error('Non riesco a caricare la mappa.')); };
      document.head.appendChild(s);
    });
  }
  return libPromise;
}

// Le mappe aperte vanno chiuse quando si cambia schermata (il telefono ne regge poche alla volta)
let liveMaps = [];
export function closeMaps() { liveMaps.forEach((m) => { try { m.remove(); } catch { /* già chiusa */ } }); liveMaps = []; }

export async function createMap(el, { center = DEFAULT_CENTER, zoom = 12, interactive = true, locate = true } = {}) {
  const ml = await loadMapLibre();
  if (!el.isConnected) return null; // nel frattempo l'utente ha cambiato schermata
  const map = new ml.Map({
    container: el, style: STYLE_URL, center: [center.lon, center.lat], zoom,
    interactive, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
  });
  map.once('load', () => { map.__ready = true; });
  map.touchZoomRotate?.disableRotation();
  if (interactive) {
    map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
    if (locate && 'geolocation' in navigator) {
      map.addControl(new ml.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false }), 'top-right');
    }
  }
  liveMaps.push(map);
  return map;
}

export function pinElement(label, { color = '#0e7490', done = false, small = false } = {}) {
  const el = document.createElement('div');
  el.className = `pin ${done ? 'done' : ''} ${small ? 'small' : ''}`;
  el.style.setProperty('--pin', color);
  // MapLibre sposta l'elemento esterno: la goccia ruotata sta dentro, il numero torna dritto
  el.innerHTML = `<div class="pin-body"><span>${label}</span></div>`;
  return el;
}

export function addPin(map, p, label, opts = {}) {
  const el = pinElement(label, opts);
  const marker = new window.maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lon, p.lat]).addTo(map);
  if (opts.onClick) el.addEventListener('click', (e) => { e.stopPropagation(); opts.onClick(); });
  return marker;
}

// Linea che unisce le tappe nell'ordine del giorno (una per giorno, ognuna col suo colore)
export function drawLines(map, lines) {
  const apply = () => {
    (map.getStyle().layers || []).filter((l) => l.id.startsWith('route-')).forEach((l) => { map.removeLayer(l.id); map.removeSource(l.id); });
    lines.filter((ln) => ln.points.length > 1).forEach((ln, i) => {
      const id = `route-${i}`;
      map.addSource(id, { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ln.points.map((p) => [p.lon, p.lat]) } } });
      map.addLayer({ id, type: 'line', source: id, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ln.color || '#0e7490', 'line-width': 3, 'line-dasharray': [2, 1.5], 'line-opacity': 0.8 } });
    });
  };
  if (map.__ready) apply(); else map.once('load', apply);
}

export function fitTo(map, points, { maxZoom = 15, padding = 50 } = {}) {
  if (!points.length) return;
  if (points.length === 1) { map.jumpTo({ center: [points[0].lon, points[0].lat], zoom: Math.min(maxZoom, 15) }); return; }
  const lons = points.map((p) => p.lon), lats = points.map((p) => p.lat);
  map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding, maxZoom, duration: 0 });
}

export const distLabel = (m) => (m == null ? '' : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
