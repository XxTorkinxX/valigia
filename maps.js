// Mappe e luoghi (tappa 5)
// - La mappa è MapLibre (libreria gratuita, in vendor/maplibre) con lo stile gratuito di OpenFreeMap.
// - Indirizzi e luoghi vengono da Geoapify (piano gratuito: 3.000 crediti al giorno).
//   La chiave la incolla Ivan nelle Impostazioni dell'app e resta salvata solo sul telefono.

const KEY_STORE = 'valigia.geoapifyKey';
export const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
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
  if (res.status === 400) throw new GeoError('bad', 'Il servizio dei luoghi non ha capito la ricerca.');
  if (!res.ok) throw new GeoError('server', `Il servizio dei luoghi non risponde (errore ${res.status}). Riprova tra poco.`);
  return res.json();
}

const bias = (near) => (hasCoords(near) ? { bias: `proximity:${near.lon},${near.lat}` } : {});
// Se sappiamo in che Paese è il viaggio, si cerca solo lì (es. "Disneyland" in Giappone, non in America)
const only = (near) => (near && /^[a-z]{2}$/.test(near.cc || '') ? { filter: `countrycode:${near.cc}` } : {});
// Orari, sito e telefono: Geoapify li dà a volte direttamente, a volte nei dati originali di OpenStreetMap
const extra = (r) => {
  const raw = (r.datasource && r.datasource.raw) || {};
  const str = (...v) => { const x = v.find((y) => typeof y === 'string' && y.trim()); return x ? x.trim() : ''; };
  return {
    hours: str(r.opening_hours, raw.opening_hours),
    website: str(r.website, raw.website, raw['contact:website'], raw.url),
    phone: str(r.contact && r.contact.phone, r.phone, raw.phone, raw['contact:phone']),
  };
};
const cleanPlace = (r) => ({
  ...extra(r),
  placeId: r.place_id || '',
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
  ...tags(r),
});
// Qualche dato in più per i suggerimenti di Esplora (tappa 7): luogo famoso, cucina, diete
function tags(r) {
  const raw = (r.datasource && r.datasource.raw) || {};
  const cat = r.catering || {};
  const diet = cat.diet || {};
  const yes = (v) => v === true || v === 'yes' || v === 'only';
  return {
    famous: !!(raw.wikidata || raw.wikipedia || (r.wiki_and_media && (r.wiki_and_media.wikidata || r.wiki_and_media.wikipedia))),
    cuisine: String(cat.cuisine || raw.cuisine || '').toLowerCase(),
    veg: yes(diet.vegetarian) || yes(raw['diet:vegetarian']) || (r.categories || []).some((c) => c.startsWith('vegetarian')),
    vegan: yes(diet.vegan) || yes(raw['diet:vegan']) || (r.categories || []).some((c) => c.startsWith('vegan')),
    glutenFree: yes(diet.gluten_free) || yes(raw['diet:gluten_free']) || (r.categories || []).includes('gluten_free'),
  };
}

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
// alt = categorie di riserva se Geoapify non accetta quelle principali
export const PLACE_TYPES = [
  { value: 'catering.restaurant', label: 'Ristoranti', icon: '🍽️', kind: 'cibo' },
  { value: 'catering.cafe,catering.ice_cream', label: 'Bar e gelati', icon: '☕', kind: 'cibo' },
  { value: 'tourism.sights,tourism.attraction', label: 'Da vedere', icon: '🏛️', kind: 'visita' },
  { value: 'entertainment.museum', label: 'Musei', icon: '🖼️', kind: 'visita' },
  { value: 'leisure.park,leisure.playground', label: 'Parchi e giochi', icon: '🌳', kind: 'natura' },
  { value: 'commercial.supermarket', label: 'Supermercati', icon: '🛒', kind: 'shopping' },
  { value: 'healthcare.pharmacy', label: 'Farmacie', icon: '💊', kind: 'altro' },
  { value: 'service.vehicle.fuel,parking.cars', label: 'Benzina e parcheggi', icon: '⛽', kind: 'altro' },
  { value: 'beach', label: 'Spiagge', icon: '🏖️', kind: 'natura' },
  { value: 'entertainment.theme_park,entertainment.water_park,entertainment.zoo,entertainment.aquarium', alt: 'entertainment.theme_park', label: 'Parchi divertimento', icon: '🎢', kind: 'svago' },
  { value: 'service.financial.atm', alt: 'service.financial', label: 'Bancomat', icon: '🏧', kind: 'altro', unnamed: 'Bancomat' },
  { value: 'amenity.toilet', label: 'Bagni pubblici', icon: '🚻', kind: 'altro', unnamed: 'Bagno pubblico' },
  { value: 'healthcare.hospital', label: 'Ospedali', icon: '🏥', kind: 'altro' },
  { value: 'public_transport', alt: 'railway.train,railway.subway,railway.tram', label: 'Stazioni e fermate', icon: '🚉', kind: 'altro' },
];
const placesFrom = (data) => (data.features || []).map((f) => cleanPlace(f.properties || {})).filter(hasCoords);
export async function nearby(type, center, radius = 1500) {
  const params = (categories) => ({
    categories, filter: `circle:${center.lon},${center.lat},${radius}`,
    bias: `proximity:${center.lon},${center.lat}`, limit: 30, lang: 'it',
  });
  let data;
  try {
    data = await call('/v2/places', params(type.value));
  } catch (e) {
    if (e.kind !== 'bad' || !type.alt) throw e;
    data = await call('/v2/places', params(type.alt));
  }
  // Bancomat e bagni spesso non hanno un nome: si usa quello del tipo
  return placesFrom(data).map((p) => ({ ...p, name: p.name || type.unnamed || '' }))
    .filter((p) => p.name)
    .map((p) => ({ ...p, distance: metersBetween(center, p) }));
}

// Esplora (tappa 7): tanti tipi di luogo insieme, intorno a un punto. 40 risultati = 2 crediti.
export async function explore(categories, alt, center, radius, conditions = '') {
  const params = (cats) => ({
    categories: cats, filter: `circle:${center.lon},${center.lat},${radius}`,
    bias: `proximity:${center.lon},${center.lat}`, limit: 40, lang: 'it', ...(conditions ? { conditions } : {}),
  });
  let data;
  try {
    data = await call('/v2/places', params(categories));
  } catch (e) {
    if (e.kind !== 'bad' || !alt) throw e;
    data = await call('/v2/places', params(alt));
  }
  return placesFrom(data).filter((p) => p.name).map((p) => ({ ...p, distance: metersBetween(center, p) }));
}

// Ricerca per nome intorno a un punto (es. "ramen", "Starbucks"): 2 crediti.
// Si chiede sia all'elenco dei luoghi sia alla ricerca indirizzi, poi si uniscono i risultati.
const NAME_CATEGORIES = 'catering,commercial,entertainment,tourism,leisure,accommodation,service,healthcare,activity,heritage,rental,amenity,beach,airport,religion';
export async function searchByName(text, center, radius = 4000) {
  const circle = `circle:${center.lon},${center.lat},${radius}`;
  const prox = `proximity:${center.lon},${center.lat}`;
  const [a, b] = await Promise.allSettled([
    call('/v2/places', { categories: NAME_CATEGORIES, name: text, filter: circle, bias: prox, limit: 20, lang: 'it' }),
    call('/v1/geocode/search', { text, filter: circle, bias: prox, limit: 10, lang: 'it', format: 'json' }),
  ]);
  if (a.status === 'rejected' && b.status === 'rejected') throw (b.reason.kind === 'bad' ? a.reason : b.reason);
  const list = [
    ...(a.status === 'fulfilled' ? placesFrom(a.value) : []),
    ...(b.status === 'fulfilled' ? (b.value.results || []).map(cleanPlace).filter(hasCoords) : []),
  ].filter((p) => p.name);
  const seen = new Set();
  return list.map((p) => ({ ...p, distance: metersBetween(center, p) }))
    .filter((p) => p.distance <= radius * 1.2)
    .filter((p) => {
      const k = p.placeId || `${p.name.toLowerCase()}|${p.lat.toFixed(4)}|${p.lon.toFixed(4)}`;
      const k2 = `${p.name.toLowerCase()}|${p.lat.toFixed(3)}|${p.lon.toFixed(3)}`;
      if (seen.has(k) || seen.has(k2)) return false;
      seen.add(k); seen.add(k2);
      return true;
    })
    .sort((x, y) => x.distance - y.distance)
    .slice(0, 25);
}

// Orari, sito e telefono di un luogo (1 credito, solo quando li apri e non li conosciamo già)
const detailsCache = new Map();
export async function placeDetails(placeId) {
  if (!placeId) return null;
  if (detailsCache.has(placeId)) return detailsCache.get(placeId);
  const data = await call('/v2/place-details', { id: placeId, features: 'details', lang: 'it' });
  const f = (data.features || []).find((x) => x.properties && (x.properties.feature_type === 'details' || !x.properties.feature_type));
  const r = f ? extra(f.properties) : { hours: '', website: '', phone: '' };
  detailsCache.set(placeId, r);
  return r;
}

// Orari di OpenStreetMap ("Mo-Fr 09:00-18:00; Sa 10:00-14:00") scritti in italiano, una riga per parte
const DAY_IT = { Mo: 'Lun', Tu: 'Mar', We: 'Mer', Th: 'Gio', Fr: 'Ven', Sa: 'Sab', Su: 'Dom', PH: 'Festivi', SH: 'Vacanze scolastiche' };
const MONTH_IT = { Jan: 'gen', Feb: 'feb', Mar: 'mar', Apr: 'apr', May: 'mag', Jun: 'giu', Jul: 'lug', Aug: 'ago', Sep: 'set', Oct: 'ott', Nov: 'nov', Dec: 'dic' };
export function hoursLines(s) {
  const t = String(s || '').trim();
  if (!t) return [];
  if (/^24\/7$/.test(t)) return ['Sempre aperto (24 ore su 24)'];
  return t.split(/\s*;\s*|\s*\|\|\s*/).filter(Boolean).slice(0, 8).map((part) => part
    .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)\b/g, (d) => DAY_IT[d])
    .replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, (m) => MONTH_IT[m])
    .replace(/\b(off|closed)\b/gi, 'chiuso')
    .replace(/24\/7/g, 'sempre aperto')
    .replace(/"([^"]*)"/g, '($1)')
    .replace(/-(?=\D)/g, '–')
    .replace(/,(?=\S)/g, ', '));
}

// Distanza in linea d'aria tra due punti, in metri
export function metersBetween(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

// Dove sono adesso (chiede il permesso la prima volta)
let lastPos = null;
export const knownPosition = () => lastPos;
export function myPosition() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) { reject(new GeoError('nogps', 'Questo telefono non sa dirmi dove sei.')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => { lastPos = { lat: p.coords.latitude, lon: p.coords.longitude }; resolve(lastPos); },
      (e) => reject(new GeoError('nogps', e.code === 1
        ? 'Non ho il permesso di sapere dove sei. Tocca il lucchetto accanto all\'indirizzo in Chrome (o Impostazioni del telefono → App → Chrome → Autorizzazioni) e permetti la posizione.'
        : 'Non riesco a trovare dove sei: controlla che la posizione (GPS) del telefono sia accesa e riprova.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });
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

// Il pallino blu "sei qui"
export function addMeDot(map, p) {
  const el = document.createElement('div');
  el.className = 'me-dot';
  el.title = 'Sei qui';
  return new window.maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([p.lon, p.lat]).addTo(map);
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
