import { getAllTrips, getTrip, saveTrip, saveTrips, deleteTrip,
  getFile, saveFile, saveFiles, deleteFile, getFilesOfTrip, deleteFilesOfTrip } from './db.js';
import { prepareAttachment, blobToDataUrl, dataUrlToBlob } from './attachments.js';
import * as M from './maps.js';
import * as W from './weather.js';
import * as X from './explore.js';
import * as O from './offline.js';

const APP_VERSION = '0.9 · pronta per il viaggio';

// ---------- Dimensione del testo (tappa 8) ----------
const TEXT_SIZES = [
  { value: 'normale', label: 'Normale', px: 16 },
  { value: 'grande', label: 'Grande', px: 18 },
  { value: 'enorme', label: 'Molto grande', px: 20 },
];
const textSize = () => TEXT_SIZES.find((t) => t.value === localStorage.getItem('valigia.textSize')) || TEXT_SIZES[0];
const applyTextSize = () => { document.documentElement.style.fontSize = `${textSize().px}px`; };
applyTextSize();

// ---------- Avviso "sei offline" ----------
function updateOnlineBar() {
  let bar = document.getElementById('offline-bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'offline-bar';
    bar.className = 'offline-bar';
    bar.setAttribute('role', 'status');
    bar.textContent = '📴 Sei offline: vedi tutto quello che è salvato sul telefono.';
    document.getElementById('topbar').after(bar);
  }
  bar.hidden = navigator.onLine;
}
window.addEventListener('online', updateOnlineBar);
window.addEventListener('offline', updateOnlineBar);

// ---------- Service worker e installazione ----------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js'));
}
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const card = document.getElementById('install-card');
  if (card) card.hidden = false;
});
window.addEventListener('appinstalled', () => { deferredPrompt = null; });

// ---------- Costanti ----------
const AGE_BANDS = [
  { value: 'adulto', label: 'Adulto' },
  { value: '0-3', label: 'Bimbo 0-3 anni' },
  { value: '4-10', label: 'Bambino 4-10' },
  { value: '11-17', label: 'Ragazzo 11-17' },
  { value: 'over65', label: 'Over 65' },
];
const CATEGORIES = [
  { value: 'alloggio', label: 'Alloggio', icon: '🏨' },
  { value: 'trasporti', label: 'Trasporti', icon: '🚆' },
  { value: 'cibo', label: 'Cibo', icon: '🍝' },
  { value: 'attivita', label: 'Attività e biglietti', short: 'Attività', icon: '🎟️' },
  { value: 'shopping', label: 'Shopping', icon: '🛍️' },
  { value: 'altro', label: 'Altro', icon: '📦' },
];
const catOf = (v) => CATEGORIES.find((c) => c.value === v) || CATEGORIES[CATEGORIES.length - 1];
const BOOKING_TYPES = [
  { value: 'volo', label: 'Volo', icon: '✈️', cat: 'trasporti',
    title: ['Volo', 'es. TAP TP833 Roma → Lisbona'], provider: 'Compagnia aerea', from: 'Aeroporto di partenza', to: 'Aeroporto di arrivo', start: 'Partenza', end: 'Arrivo' },
  { value: 'alloggio', label: 'Alloggio', icon: '🏨', cat: 'alloggio',
    title: ['Nome della struttura', 'es. Hotel Lisboa Centro'], provider: 'Prenotato su', from: 'Indirizzo', to: null, start: 'Check-in', end: 'Check-out' },
  { value: 'trasporto', label: 'Trasporto', icon: '🚆', cat: 'trasporti',
    title: ['Cosa', 'es. Treno Lisbona → Porto, auto a noleggio'], provider: 'Compagnia', from: 'Da', to: 'A', start: 'Partenza', end: 'Arrivo' },
  { value: 'biglietto', label: 'Biglietto', icon: '🎟️', cat: 'attivita',
    title: ['Cosa', 'es. Oceanario di Lisbona'], provider: 'Venditore', from: 'Luogo', to: null, start: 'Quando', end: 'Fine (facoltativa)' },
];
const typeOf = (v) => BOOKING_TYPES.find((t) => t.value === v) || BOOKING_TYPES[3];
// Tipi di tappa dell'itinerario (solo per l'icona)
const STOP_KINDS = [
  { value: 'visita', label: 'Visita', icon: '🏛️' },
  { value: 'cibo', label: 'Cibo', icon: '🍽️' },
  { value: 'natura', label: 'Natura', icon: '🌳' },
  { value: 'svago', label: 'Svago', icon: '🎡' },
  { value: 'shopping', label: 'Shopping', icon: '🛍️' },
  { value: 'altro', label: 'Altro', icon: '📍' },
];
const kindOf = (v) => STOP_KINDS.find((k) => k.value === v) || STOP_KINDS[STOP_KINDS.length - 1];
const DURATIONS = [30, 60, 90, 120, 180, 240, 480];
const COLORS = ['#2563eb', '#db2777', '#16a34a', '#ea580c', '#7c3aed', '#0891b2', '#ca8a04', '#dc2626'];

// ---------- Utilità ----------
const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const ageLabel = (v) => (AGE_BANDS.find((a) => a.value === v) || AGE_BANDS[0]).label;

function parseDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function todayStr() {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
const DAY = 86400000;
function addDays(d, n) {
  const x = parseDate(d); x.setDate(x.getDate() + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / DAY);
const nowTime = () => new Date().toTimeString().slice(0, 5);

// ---------- Soldi (gli importi sono salvati in centesimi, così i conti tornano sempre) ----------
const moneyFmt = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const money = (cents) => moneyFmt.format((cents || 0) / 100);
// "12,50" o "12.5" -> 1250 centesimi; null se non è un importo valido
function parseAmount(str) {
  let t = String(str ?? '').trim().replace(/\s|€/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); // 1.250,50 -> 1250.50
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const cents = Math.round(parseFloat(t) * 100);
  return cents > 0 && cents < 100000000 ? cents : null;
}
const amountInput = (cents) => (cents ? (cents / 100).toFixed(2).replace('.', ',').replace(/,00$/, '') : '');
const expensesOf = (trip) => (Array.isArray(trip.expenses) ? trip.expenses : []);
const bookingsOf = (trip) => (Array.isArray(trip.bookings) ? trip.bookings : []);
// Itinerario: le tappe stanno in trip.stops; "day" è il numero del giorno (1 = primo giorno),
// così se cambi le date del viaggio l'itinerario si sposta con lui. L'ordine nel giorno è l'ordine nell'elenco.
const stopsOf = (trip) => (Array.isArray(trip.stops) ? trip.stops : []);
const tripDays = (trip) => daysBetween(trip.startDate, trip.endDate) + 1;
const dayDate = (trip, n) => addDays(trip.startDate, n - 1);
const stopsOfDay = (trip, n) => stopsOf(trip).filter((x) => x.day === n);
const dayTitle = (trip, n) => (trip.dayTitles && trip.dayTitles[n]) || '';
const durLabel = (m) => (m >= 480 ? 'Giornata intera' : m === 240 ? 'Mezza giornata' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}`);
const placeQuery = (st, trip) => st.address || [st.name, trip.destination].filter(Boolean).join(', ');
// Come si spostano sul posto (si sceglie nell'Itinerario, vale per tutto il viaggio)
const TRAVEL_MODES = [
  { value: 'walk', label: 'A piedi', icon: '🚶', gmaps: 'walking' },
  { value: 'drive', label: 'Auto', icon: '🚗', gmaps: 'driving' },
  { value: 'transit', label: 'Mezzi', icon: '🚇', gmaps: 'transit' },
];
const modeOf = (trip) => TRAVEL_MODES.find((m) => m.value === trip.travelMode) || TRAVEL_MODES[0];
// "Portami qui": Google Maps con il percorso dal punto in cui sei (o da "from") col mezzo scelto
const directionsLink = (q, trip, from = '') => `https://www.google.com/maps/dir/?api=1${from ? `&origin=${encodeURIComponent(from)}` : ''}&destination=${encodeURIComponent(q)}${trip ? `&travelmode=${modeOf(trip).gmaps}` : ''}`;
// Con la posizione salvata sulla mappa "Portami qui" porta al punto esatto
const navTarget = (st, trip) => (M.hasCoords(st) ? `${st.lat},${st.lon}` : placeQuery(st, trip));

// ---------- Spostamenti tra le tappe (tappa 6) ----------
// Calcolati una volta con Geoapify e salvati nel viaggio (trip.legs), così si vedono anche offline.
// La chiave cambia se una tappa cambia posizione o si cambia mezzo: allora si ricalcola.
const legId = (a, b, mode) => `${a.id}>${b.id}>${mode}`;
const legSig = (a, b) => [a.lat, a.lon, b.lat, b.lon].map((n) => n.toFixed(5)).join(',');
function savedLeg(trip, a, b, mode = modeOf(trip).value) {
  if (!M.hasCoords(a) || !M.hasCoords(b)) return null;
  const l = trip.legs && trip.legs[legId(a, b, mode)];
  return l && l.sig === legSig(a, b) ? l : null;
}
const timeLabel = (sec) => { const m = Math.max(1, Math.round(sec / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const pairsOf = (stops) => stops.slice(1).map((b, i) => [stops[i], b]);

// La riga tra due tappe: "🚶 12 min · 900 m" (+ eventuali avvisi) e il link al percorso
function legHtml(trip, a, b, state = '') {
  const mode = modeOf(trip);
  const route = `<a class="leg-go" href="${directionsLink(navTarget(b, trip), trip, navTarget(a, trip))}" target="_blank" rel="noopener">Percorso ›</a>`;
  if (!M.hasCoords(a) || !M.hasCoords(b)) return `<span class="leg-main muted">${mode.icon} Tempo non calcolabile: manca la posizione</span>${route}`;
  const l = savedLeg(trip, a, b);
  if (!l) {
    const why = state === 'busy' ? 'Calcolo…' : !M.hasKey() ? 'Tempo non calcolato (serve la chiave Geoapify)' : !navigator.onLine ? 'Tempo non calcolato: sei offline' : state || 'Calcolo…';
    return `<span class="leg-main muted">${mode.icon} ${esc(why)}</span>${route}`;
  }
  if (l.none) return `<span class="leg-main muted">${mode.icon} Nessuna strada trovata ${mode.value === 'walk' ? 'a piedi' : mode.value === 'drive' ? 'in auto' : 'con i mezzi'}</span>${route}`;
  const notes = [];
  // Oltre quanto avete detto nel questionario (di base mezz'ora) suggeriamo un mezzo
  if (mode.value === 'walk' && l.time > X.walkLimitMin(trip) * 60) notes.push('Lungo a piedi: forse conviene un mezzo');
  if (a.time && a.duration && a.duration < 480 && b.time) {
    const arrive = toMin(a.time) + a.duration + Math.round(l.time / 60);
    if (arrive > toMin(b.time) + 5) notes.push(`Arrivereste verso le ${fromMin(arrive)}, dopo le ${b.time}`);
  }
  return `<span class="leg-main"><b>${mode.icon} ${timeLabel(l.time)}</b> · ${M.distLabel(l.distance)}${mode.value === 'transit' ? ' <span class="muted">(stima)</span>' : ''}</span>${route}
    ${notes.map((n) => `<span class="leg-warn">⚠️ ${esc(n)}</span>`).join('')}`;
}
const legRow = (trip, a, b) => `<div class="leg" data-leg="${esc(`${a.id}>${b.id}`)}">${legHtml(trip, a, b)}</div>`;

// Totale degli spostamenti di un giorno (solo quelli già calcolati)
function legsTotal(trip, stops) {
  let time = 0, dist = 0, n = 0;
  pairsOf(stops).forEach(([a, b]) => { const l = savedLeg(trip, a, b); if (l && !l.none) { time += l.time; dist += l.distance; n++; } });
  return n ? { time, dist, n } : null;
}

function legsTotalText(trip, stops) {
  const t = legsTotal(trip, stops);
  if (!t) return M.hasKey() ? '' : 'Per vedere i tempi tra una tappa e l\'altra aggiungi la chiave gratuita di Geoapify in <a class="link" href="#/impostazioni">Impostazioni</a>.';
  const all = pairsOf(stops).length;
  return `Spostamenti del giorno: <b>${timeLabel(t.time)}</b> · ${M.distLabel(t.dist)}${t.n < all ? ` (${t.n} su ${all} calcolati)` : ''}`;
}

// Calcola quelli che mancano (uno alla volta) e aggiorna le righe sullo schermo man mano
async function fillLegs(trip, stops, onDone) {
  const mode = modeOf(trip).value;
  const todo = pairsOf(stops).filter(([a, b]) => M.hasCoords(a) && M.hasCoords(b) && !savedLeg(trip, a, b, mode));
  if (!todo.length || !M.hasKey() || !navigator.onLine) return;
  const hash = location.hash;
  const fresh = {};
  for (const [a, b] of todo) {
    if (location.hash !== hash) break; // l'utente è andato altrove
    const row = document.querySelector(`[data-leg="${CSS.escape(`${a.id}>${b.id}`)}"]`);
    if (row) row.innerHTML = legHtml(trip, a, b, 'busy');
    let leg;
    try {
      const r = await M.route(a, b, mode);
      leg = { sig: legSig(a, b), distance: r.distance, time: r.time };
    } catch (e) {
      if (e.kind === 'noroute') leg = { sig: legSig(a, b), none: true };
      else { if (row) row.innerHTML = legHtml(trip, a, b, e.message); if (e.kind !== 'server') break; continue; }
    }
    trip.legs = { ...(trip.legs || {}), [legId(a, b, mode)]: leg };
    fresh[legId(a, b, mode)] = leg;
    if (row) row.innerHTML = legHtml(trip, a, b);
  }
  if (!Object.keys(fresh).length) return;
  // Salvo sul viaggio più recente (nel frattempo potrebbe essere cambiato) e tolgo i calcoli di tappe che non esistono più
  const saved = await getTrip(trip.id);
  if (!saved) return;
  const ids = new Set(stopsOf(saved).map((x) => x.id));
  const legs = { ...(saved.legs || {}), ...fresh };
  Object.keys(legs).forEach((k) => { const [f, t] = k.split('>'); if (!ids.has(f) || !ids.has(t)) delete legs[k]; });
  saved.legs = legs;
  await saveTrip(saved);
  if (onDone && location.hash === hash) onDone();
}
// Mette la tappa nel suo giorno: se ha un orario, prima della prima tappa con orario più tardi; altrimenti in fondo
function placeStop(trip, stop) {
  const list = stopsOf(trip).filter((x) => x !== stop);
  const same = list.filter((x) => x.day === stop.day);
  let at = list.length;
  const later = stop.time ? same.find((x) => x.time && x.time > stop.time) : null;
  if (later) at = list.indexOf(later);
  else if (same.length) at = list.indexOf(same[same.length - 1]) + 1;
  list.splice(at, 0, stop);
  trip.stops = list;
}
const bookingKey = (b) => b.startDate + (b.startTime || '00:00');
const bookingEnd = (b) => b.endDate || b.startDate;
const sortBookings = (list) => list.slice().sort((a, b) => bookingKey(a).localeCompare(bookingKey(b)) || a.createdAt.localeCompare(b.createdAt));
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const isTime = (s) => /^\d{2}:\d{2}$/.test(s);
const shortDay = (d) => parseDate(d).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
const mapsLink = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
const safeLink = (u) => { const t = String(u || '').trim(); if (!t) return ''; const v = /^https?:\/\//i.test(t) ? t : `https://${t}`; try { return new URL(v).href; } catch { return ''; } };
const totalOf = (list) => list.reduce((s, e) => s + e.amount, 0);
const budgetLevel = (spent, budget) => (!budget ? '' : spent > budget ? 'over' : spent >= budget * 0.8 ? 'warn' : 'ok');
function formatDay(d) {
  const s = parseDate(d).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function formatRange(start, end) {
  const s = parseDate(start), e = parseDate(end);
  const full = { day: 'numeric', month: 'short', year: 'numeric' };
  if (start === end) return s.toLocaleDateString('it-IT', full);
  if (s.getFullYear() === e.getFullYear()) {
    if (s.getMonth() === e.getMonth()) return `${s.getDate()}–${e.toLocaleDateString('it-IT', full)}`;
    return `${s.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })} – ${e.toLocaleDateString('it-IT', full)}`;
  }
  return `${s.toLocaleDateString('it-IT', full)} – ${e.toLocaleDateString('it-IT', full)}`;
}

// Stato del viaggio rispetto a oggi
function tripStatus(trip) {
  const today = todayStr();
  const total = daysBetween(trip.startDate, trip.endDate) + 1;
  if (today < trip.startDate) {
    const n = daysBetween(today, trip.startDate);
    return { kind: 'future', label: n === 1 ? 'Parte domani' : `Tra ${n} giorni`, total };
  }
  if (today > trip.endDate) return { kind: 'past', label: 'Concluso', total };
  const day = daysBetween(trip.startDate, today) + 1;
  return { kind: 'now', label: `In corso · giorno ${day} di ${total}`, day, total };
}

function sortTrips(trips) {
  const rank = { now: 0, future: 1, past: 2 };
  return trips.slice().sort((a, b) => {
    const ra = rank[tripStatus(a).kind], rb = rank[tripStatus(b).kind];
    if (ra !== rb) return ra - rb;
    if (ra === 2) return b.startDate.localeCompare(a.startDate); // conclusi: dal più recente
    return a.startDate.localeCompare(b.startDate);
  });
}

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 2600);
}

// Finestra di conferma dell'app (al posto di quella di sistema)
function confirmBox(message, okLabel = 'Conferma', danger = false) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <p>${esc(message)}</p>
        <div class="row">
          <button class="btn secondary" data-a="no">Annulla</button>
          <button class="btn ${danger ? 'danger' : ''}" data-a="ok">${esc(okLabel)}</button>
        </div>
      </div>`;
    wrap.addEventListener('click', (e) => {
      const a = e.target.dataset.a;
      if (a || e.target === wrap) { wrap.remove(); resolve(a === 'ok'); }
    });
    document.body.appendChild(wrap);
  });
}

// Avviso con un solo pulsante
function infoBox(title, message) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `
      <div class="modal" role="alertdialog" aria-modal="true">
        <h2>${esc(title)}</h2>
        <p>${esc(message)}</p>
        <button class="btn" data-a="ok">Ho capito</button>
      </div>`;
    wrap.addEventListener('click', (e) => {
      if (e.target.dataset.a || e.target === wrap) { wrap.remove(); resolve(); }
    });
    document.body.appendChild(wrap);
  });
}

function setHeader(title, { back = null, action = '' } = {}) {
  document.getElementById('topbar').innerHTML = `
    ${back ? `<a class="icon-btn" href="${back}" aria-label="Indietro">←</a>` : ''}
    <h1>${esc(title)}</h1>
    ${action}`;
}

// ---------- Backup ----------
function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
// formato 2 (tappa 3): dentro il file ci sono anche gli allegati dei biglietti
async function backupData(trips) {
  const files = [];
  for (const t of trips) {
    for (const f of await getFilesOfTrip(t.id)) {
      files.push({
        id: f.id, tripId: f.tripId, name: f.name, mime: f.mime, createdAt: f.createdAt, totalPages: f.totalPages,
        data: await blobToDataUrl(f.blob),
        pages: await Promise.all((f.pages || []).map(blobToDataUrl)),
      });
    }
  }
  return { app: 'valigia', formato: 2, esportatoIl: new Date().toISOString(), trips, files };
}
const safeName = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'viaggio';

async function exportAll() {
  const trips = await getAllTrips();
  if (!trips.length) { toast('Non ci sono viaggi da esportare'); return; }
  toast('Preparo il backup…');
  downloadJson(await backupData(trips), `valigia-backup-${todayStr()}.json`);
  toast('Backup salvato nei Download');
}
async function exportOne(trip) {
  downloadJson(await backupData([trip]), `valigia-${safeName(trip.name)}-${todayStr()}.json`);
  toast('Backup salvato nei Download');
}

function isValidTrip(t) {
  return t && typeof t.id === 'string' && typeof t.name === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(t.startDate) && /^\d{4}-\d{2}-\d{2}$/.test(t.endDate) && Array.isArray(t.participants);
}
// Tiene solo le spese scritte bene (i backup della tappa 1 non ne hanno: va bene lo stesso)
function cleanImported(t) {
  const expenses = Array.isArray(t.expenses) ? t.expenses.filter((e) =>
    e && typeof e.id === 'string' && Number.isInteger(e.amount) && e.amount > 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(e.date)) : [];
  const budget = Number.isInteger(t.budget) && t.budget > 0 ? t.budget : null;
  const bookings = Array.isArray(t.bookings) ? t.bookings.filter((b) =>
    b && typeof b.id === 'string' && typeof b.title === 'string' && BOOKING_TYPES.some((x) => x.value === b.type) &&
    isDate(b.startDate)).map((b) => ({
      ...b,
      price: Number.isInteger(b.price) && b.price > 0 ? b.price : null,
      files: Array.isArray(b.files) ? b.files.filter((f) => typeof f === 'string') : [],
      createdAt: b.createdAt || new Date().toISOString(),
      ...cleanCoords(b),
    })) : [];
  const stops = Array.isArray(t.stops) ? t.stops.filter((x) =>
    x && typeof x.id === 'string' && typeof x.name === 'string' && Number.isInteger(x.day)).map((x) => ({
      ...x,
      time: isTime(x.time) ? x.time : '',
      duration: Number.isInteger(x.duration) && x.duration > 0 ? x.duration : null,
      done: x.done === true,
      createdAt: x.createdAt || new Date().toISOString(),
      ...cleanCoords(x),
    })) : [];
  const dayTitles = {};
  if (t.dayTitles && typeof t.dayTitles === 'object') {
    Object.entries(t.dayTitles).forEach(([k, v]) => { if (/^\d+$/.test(k) && typeof v === 'string' && v.trim()) dayTitles[k] = v.trim().slice(0, 40); });
  }
  // Tempi tra le tappe già calcolati (tappa 6): si tengono solo quelli scritti bene
  const legs = {};
  if (t.legs && typeof t.legs === 'object') {
    Object.entries(t.legs).forEach(([k, l]) => {
      if (!/^[^>]+>[^>]+>(walk|drive|transit)$/.test(k) || !l || typeof l.sig !== 'string') return;
      if (l.none === true) legs[k] = { sig: l.sig, none: true };
      else if (Number.isFinite(l.distance) && Number.isFinite(l.time)) legs[k] = { sig: l.sig, distance: l.distance, time: l.time };
    });
  }
  const out = { ...t, expenses, budget, bookings, stops, dayTitles, legs };
  // Questionario e "Da vedere" (tappa 7)
  const prefs = X.cleanPrefs(t.prefs);
  if (prefs) out.prefs = prefs; else delete out.prefs;
  out.wishlist = Array.isArray(t.wishlist) ? t.wishlist.filter((w) => w && typeof w.name === 'string' && M.hasCoords(w)).map((w) => ({
    id: typeof w.id === 'string' ? w.id : uid(), placeId: typeof w.placeId === 'string' ? w.placeId : '', name: w.name.slice(0, 80),
    address: typeof w.address === 'string' ? w.address.slice(0, 160) : '', lat: w.lat, lon: w.lon,
    kind: STOP_KINDS.some((k) => k.value === w.kind) ? w.kind : 'visita', icon: typeof w.icon === 'string' ? w.icon.slice(0, 4) : '📍',
    why: typeof w.why === 'string' ? w.why.slice(0, 60) : '', addedAt: typeof w.addedAt === 'string' ? w.addedAt : '',
  })) : [];
  if (!TRAVEL_MODES.some((m) => m.value === t.travelMode)) delete out.travelMode;
  if (M.hasCoords(t.geo)) {
    out.geo = { lat: t.geo.lat, lon: t.geo.lon };
    if (/^[a-z]{2}$/.test(t.geo.cc || '')) out.geo.cc = t.geo.cc;
    if (typeof t.geo.country === 'string') out.geo.country = t.geo.country.slice(0, 60);
  } else delete out.geo;
  return out;
}
// Le coordinate si tengono solo se sono numeri veri
function cleanCoords(x) {
  const ok = M.hasCoords(x) && Math.abs(x.lat) <= 90 && Math.abs(x.lon) <= 180;
  return { lat: ok ? x.lat : undefined, lon: ok ? x.lon : undefined };
}

async function importFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { toast('Questo file non è un backup di Valigia'); return; }
  const trips = Array.isArray(data?.trips) ? data.trips.filter(isValidTrip).map(cleanImported) : [];
  if (data?.app !== 'valigia' || !trips.length) { toast('Questo file non è un backup di Valigia'); return; }
  const existing = new Set((await getAllTrips()).map((t) => t.id));
  const dup = trips.filter((t) => existing.has(t.id)).length;
  if (dup) {
    const ok = await confirmBox(
      dup === 1
        ? "Un viaggio del backup è già nell'app: verrà sostituito con la versione del backup. Continuare?"
        : `${dup} viaggi del backup sono già nell'app: verranno sostituiti con la versione del backup. Continuare?`,
      'Importa');
    if (!ok) return;
  }
  const ids = new Set(trips.map((t) => t.id));
  const files = (Array.isArray(data.files) ? data.files : [])
    .filter((f) => f && typeof f.id === 'string' && ids.has(f.tripId))
    .map((f) => ({
      id: f.id, tripId: f.tripId, name: String(f.name || 'allegato'), mime: String(f.mime || ''),
      createdAt: f.createdAt, totalPages: f.totalPages,
      blob: dataUrlToBlob(f.data), pages: (Array.isArray(f.pages) ? f.pages : []).map(dataUrlToBlob).filter(Boolean),
    }))
    .filter((f) => f.blob);
  for (const t of trips) if (existing.has(t.id)) await deleteFilesOfTrip(t.id);
  await saveTrips(trips);
  if (files.length) await saveFiles(files);
  toast(trips.length === 1 ? 'Importato 1 viaggio' : `Importati ${trips.length} viaggi`);
  render();
}

// ---------- Schermata: I miei viaggi ----------
async function renderHome() {
  setHeader('🧳 I miei viaggi');
  const trips = sortTrips(await getAllTrips());
  const cards = trips.map((t) => {
    const st = tripStatus(t);
    const n = t.participants.length;
    return `
      <a class="card trip-card ${st.kind}" href="#/viaggio/${encodeURIComponent(t.id)}">
        <div class="trip-title">${esc(t.name)}</div>
        ${t.destination ? `<div class="trip-dest">📍 ${esc(t.destination)}</div>` : ''}
        <div class="trip-meta">📅 ${formatRange(t.startDate, t.endDate)} · 👥 ${n} ${n === 1 ? 'persona' : 'persone'}</div>
        <span class="badge ${st.kind}">${st.label}</span>
      </a>`;
  }).join('');

  $app.innerHTML = `
    ${trips.length ? cards : `
      <section class="card empty">
        <div class="empty-icon">🗺️</div>
        <h2>Nessun viaggio, per ora</h2>
        <p>Tocca il pulsante <b>+</b> in basso per creare il primo viaggio.</p>
      </section>`}
    <section class="card" id="install-card" ${deferredPrompt ? '' : 'hidden'}>
      <h2>Installa l'app</h2>
      <p>Aggiungila alla schermata Home per aprirla come un'app vera.</p>
      <button class="btn" id="install-btn">Installa Valigia</button>
    </section>
    <a class="card settings-link" href="#/impostazioni">
      <h2>⚙️ Impostazioni</h2>
      <p class="muted">Dimensione del testo · ${M.hasKey() ? 'Ricerca di indirizzi e luoghi attiva ✓' : 'Per cercare indirizzi e luoghi aggiungi la chiave gratuita di Geoapify. Tocca qui.'}</p>
    </a>
    <section class="card">
      <h2>Backup</h2>
      <p class="muted">I viaggi sono salvati solo su questo telefono. Ogni tanto esporta un backup: è un file che puoi conservare o mandare a un altro telefono.</p>
      <div class="row">
        <button class="btn secondary" id="export-btn">⬇️ Esporta</button>
        <button class="btn secondary" id="import-btn">⬆️ Importa</button>
      </div>
      <input type="file" id="import-file" accept=".json,application/json" hidden>
    </section>
    <p class="version">Versione ${APP_VERSION}</p>
    <a class="fab" href="#/nuovo" aria-label="Nuovo viaggio">+</a>`;

  document.getElementById('export-btn').onclick = exportAll;
  const fileInput = document.getElementById('import-file');
  document.getElementById('import-btn').onclick = () => fileInput.click();
  fileInput.onchange = () => { if (fileInput.files[0]) importFile(fileInput.files[0]); fileInput.value = ''; };
  document.getElementById('install-btn').onclick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    document.getElementById('install-card').hidden = true;
  };
}

// ---------- Partecipanti (usato in creazione e modifica) ----------
function participantsEditor(container, participants) {
  function draw() {
    container.innerHTML = participants.map((p, i) => `
      <div class="person" data-i="${i}">
        <span class="dot" style="background:${p.color}"></span>
        <div class="person-fields">
          <input type="text" class="p-name" placeholder="Nome" value="${esc(p.name)}" maxlength="40" aria-label="Nome persona ${i + 1}">
          <select class="p-age" aria-label="Età persona ${i + 1}">
            ${AGE_BANDS.map((a) => `<option value="${a.value}" ${a.value === p.age ? 'selected' : ''}>${a.label}</option>`).join('')}
          </select>
        </div>
        <button type="button" class="icon-btn remove" aria-label="Togli persona ${i + 1}">✕</button>
      </div>`).join('') + `
      <button type="button" class="btn secondary add-person">+ Aggiungi persona</button>`;

    container.querySelectorAll('.person').forEach((row) => {
      const p = participants[+row.dataset.i];
      row.querySelector('.p-name').oninput = (e) => { p.name = e.target.value; };
      row.querySelector('.p-age').onchange = (e) => { p.age = e.target.value; };
      row.querySelector('.remove').onclick = () => { participants.splice(+row.dataset.i, 1); draw(); };
    });
    container.querySelector('.add-person').onclick = () => {
      participants.push(newPerson(participants));
      draw();
      const inputs = container.querySelectorAll('.p-name');
      inputs[inputs.length - 1].focus();
    };
  }
  draw();
}
function newPerson(list) {
  const used = new Set(list.map((p) => p.color));
  const color = COLORS.find((c) => !used.has(c)) || COLORS[list.length % COLORS.length];
  return { id: uid(), name: '', age: 'adulto', color };
}
const cleanParticipants = (list) => list.map((p) => ({ ...p, name: p.name.trim() })).filter((p) => p.name);

// ---------- Schermata: Nuovo viaggio (3 passaggi) ----------
function renderNew() {
  setHeader('Nuovo viaggio', { back: '#/' });
  const draft = { name: '', destination: '', startDate: '', endDate: '', participants: [] };
  draft.participants.push(newPerson(draft.participants));
  let step = 1;

  function draw() {
    $app.innerHTML = `
      <div class="steps">${[1, 2, 3].map((n) => `<span class="${n <= step ? 'on' : ''}"></span>`).join('')}</div>
      <p class="step-label">Passaggio ${step} di 3</p>
      <form class="card form" id="wiz" novalidate>
        ${step === 1 ? `
          <h2>Dove andate?</h2>
          <label>Nome del viaggio<input type="text" id="f-name" value="${esc(draft.name)}" placeholder="es. Lisbona 2027" maxlength="60"></label>
          <label>Destinazione<input type="text" id="f-dest" value="${esc(draft.destination)}" placeholder="es. Lisbona, Portogallo" maxlength="80"></label>
        ` : ''}
        ${step === 2 ? `
          <h2>Quando?</h2>
          <label>Data di andata<input type="date" id="f-start" value="${draft.startDate}"></label>
          <label>Data di ritorno<input type="date" id="f-end" value="${draft.endDate}"></label>
          <p class="muted" id="f-days"></p>
        ` : ''}
        ${step === 3 ? `
          <h2>Chi viaggia?</h2>
          <p class="muted">Nome e fascia d'età di ogni persona. Puoi cambiarli anche dopo.</p>
          <div id="people"></div>
        ` : ''}
        <p class="error" id="err" hidden></p>
      </form>
      <div class="bottom-actions">
        ${step > 1 ? '<button class="btn secondary" id="prev">Indietro</button>' : ''}
        <button class="btn" id="next">${step < 3 ? 'Avanti' : 'Crea viaggio'}</button>
      </div>`;

    const err = (msg) => { const e = document.getElementById('err'); e.textContent = msg; e.hidden = false; };
    const form = document.getElementById('wiz');
    form.onsubmit = (e) => { e.preventDefault(); document.getElementById('next').click(); };

    if (step === 1) document.getElementById('f-name').focus();
    if (step === 2) {
      const s = document.getElementById('f-start'), en = document.getElementById('f-end');
      const upd = () => {
        draft.startDate = s.value; draft.endDate = en.value;
        if (s.value && !en.value) en.min = s.value;
        const d = document.getElementById('f-days');
        d.textContent = s.value && en.value && en.value >= s.value ? `${daysBetween(s.value, en.value) + 1} giorni` : '';
      };
      s.onchange = () => { en.min = s.value; if (en.value && en.value < s.value) en.value = ''; upd(); };
      en.onchange = upd;
      upd();
    }
    if (step === 3) participantsEditor(document.getElementById('people'), draft.participants);

    const prev = document.getElementById('prev');
    if (prev) prev.onclick = () => { step--; draw(); };
    document.getElementById('next').onclick = async () => {
      if (step === 1) {
        draft.name = document.getElementById('f-name').value.trim();
        draft.destination = document.getElementById('f-dest').value.trim();
        if (!draft.name) return err('Scrivi un nome per il viaggio.');
      }
      if (step === 2) {
        if (!draft.startDate || !draft.endDate) return err('Scegli la data di andata e quella di ritorno.');
        if (draft.endDate < draft.startDate) return err('Il ritorno non può essere prima dell\'andata.');
      }
      if (step === 3) {
        const people = cleanParticipants(draft.participants);
        if (!people.length) return err('Aggiungi almeno una persona con il nome.');
        const now = new Date().toISOString();
        const trip = {
          id: uid(), name: draft.name, destination: draft.destination,
          startDate: draft.startDate, endDate: draft.endDate,
          currency: 'EUR', participants: people, budget: null, expenses: [], bookings: [], stops: [], dayTitles: {}, createdAt: now,
        };
        await saveTrip(trip);
        // Subito dopo: il questionario (si può rimandare con "Più tardi")
        location.replace(`#/viaggio/${encodeURIComponent(trip.id)}/questionario/inizio`);
        return;
      }
      step++; draw();
    };
  }
  draw();
}

// ---------- Schede in basso del viaggio ----------
const TABS = [
  { key: 'oggi', label: 'Oggi', icon: '📅' },
  { key: 'itinerario', label: 'Itinerario', icon: '🗺️' },
  { key: 'esplora', label: 'Esplora', icon: '🧭' },
  { key: 'prenotazioni', label: 'Prenotaz.', icon: '🎫' },
  { key: 'spese', label: 'Spese', icon: '💶' },
];
function tabBar(id, active) {
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  const nav = document.createElement('nav');
  nav.className = 'tabbar';
  nav.innerHTML = TABS.map((t) => `
    <button type="button" class="tab ${t.key === active ? 'on' : ''} ${t.soon ? 'soon' : ''}" data-k="${t.key}">
      <span class="tab-icon">${t.icon}</span><span class="tab-label">${t.label}</span>
    </button>`).join('');
  nav.onclick = (e) => {
    const b = e.target.closest('.tab');
    if (!b || b.dataset.k === active) return;
    const t = TABS.find((x) => x.key === b.dataset.k);
    if (t.soon) { toast(`${t.label}: arriva in una delle prossime tappe`); return; }
    // Cambiare scheda non allunga la cronologia: Indietro riporta ai viaggi
    location.replace(t.key === 'oggi' ? base : `${base}/${t.key}`);
  };
  return nav;
}
function tripHeader(trip) {
  setHeader(trip.name, {
    back: '#/',
    action: `<a class="icon-btn" href="#/viaggio/${encodeURIComponent(trip.id)}/modifica" aria-label="Impostazioni viaggio">⚙️</a>`,
  });
}
function budgetBar(spent, budget) {
  if (!budget) return '';
  const lvl = budgetLevel(spent, budget);
  const pct = Math.round((spent / budget) * 100);
  const left = budget - spent;
  return `
    <div class="bar ${lvl}"><span style="width:${Math.min(100, pct)}%"></span></div>
    <div class="bar-meta"><span>${pct}% del budget di ${money(budget)}</span>
      <b class="${lvl}">${left >= 0 ? `Restano ${money(left)}` : `Sforato di ${money(-left)}`}</b></div>`;
}

// ---------- Pulsante "+" comune: Spesa, Tappa, Prenotazione ----------
function fabMenu(id, day = null) {
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  const box = document.createElement('div');
  box.innerHTML = `
    <button type="button" class="fab with-tabs" id="fab" aria-label="Aggiungi" aria-expanded="false">+</button>
    <div class="sheet-wrap" id="fab-sheet" hidden>
      <div class="sheet" role="menu">
        <a class="sheet-item" role="menuitem" href="${base}/spese/nuova"><span>💶</span>Spesa</a>
        <a class="sheet-item" role="menuitem" href="${base}/tappe/nuova${day ? `/${day}` : ''}"><span>📍</span>Tappa</a>
        <a class="sheet-item" role="menuitem" href="${base}/prenotazioni/nuova"><span>🎫</span>Prenotazione</a>
      </div>
    </div>`;
  const fab = box.querySelector('#fab'), sheet = box.querySelector('#fab-sheet');
  const toggle = (open) => { sheet.hidden = !open; fab.classList.toggle('open', open); fab.setAttribute('aria-expanded', String(open)); };
  fab.onclick = () => toggle(sheet.hidden);
  sheet.onclick = (e) => { if (e.target === sheet) toggle(false); };
  return box;
}

// Le prenotazioni che toccano un certo giorno (partenze, arrivi, check-in, check-out, notti in albergo)
function bookingEventsOn(trip, date) {
  const ev = [];
  bookingsOf(trip).forEach((b) => {
    const end = b.endDate && b.endDate !== b.startDate ? b.endDate : '';
    const isStay = b.type === 'alloggio';
    if (b.startDate === date) ev.push({ b, time: b.startTime, label: isStay ? 'Check-in' : end || b.endTime ? (b.type === 'biglietto' ? 'Inizio' : 'Partenza') : '' });
    else if (end === date) ev.push({ b, time: b.endTime, label: isStay ? 'Check-out' : b.type === 'biglietto' ? 'Fine' : 'Arrivo' });
    else if (isStay && end && b.startDate < date && date < end) ev.push({ b, time: '', label: 'Pernottamento' });
  });
  return ev.sort((a, c) => (a.time || '99').localeCompare(c.time || '99'));
}
function bookingEventsCard(trip, date, title) {
  const ev = bookingEventsOn(trip, date);
  if (!ev.length) return '';
  const base = `#/viaggio/${encodeURIComponent(trip.id)}`;
  return `
    <section class="card">
      <h2>${title}</h2>
      ${ev.map(({ b, time, label }) => `
        <div class="bk-mini-row">
          <a class="bk-mini" href="${base}/prenotazioni/${encodeURIComponent(b.id)}">
            <span>${typeOf(b.type).icon}</span>
            <div class="exp-main"><div class="exp-title">${esc(b.title)}</div>
              <div class="bk-sub">${[label, time].filter(Boolean).join(' · ') || 'Prenotazione'}</div></div>
            ${b.code ? `<span class="code-chip">${esc(b.code)}</span>` : ''}
          </a>
          ${b.files?.length ? `<a class="ticket-btn" href="${base}/prenotazioni/${encodeURIComponent(b.id)}/file/${encodeURIComponent(b.files[0])}" aria-label="Apri il biglietto">🎫<span>Apri</span></a>` : ''}
        </div>`).join('')}
    </section>`;
}
const stopWhen = (st) => [st.time || 'Orario libero', st.duration ? durLabel(st.duration) : ''].filter(Boolean).join(' · ');

// ---------- Scheda: Oggi ----------
async function renderToday(id) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  tripHeader(trip);
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  const st = tripStatus(trip);
  const exp = expensesOf(trip);
  const spent = totalOf(exp);
  const todaySpent = totalOf(exp.filter((e) => e.date === todayStr()));
  const spendCard = `
    <a class="card spend-summary" href="${base}/spese">
      <h2>💶 Spese</h2>
      <div class="spend-row"><span>Oggi</span><b>${money(todaySpent)}</b></div>
      <div class="spend-row"><span>Totale viaggio</span><b>${money(spent)}</b></div>
      ${budgetBar(spent, trip.budget)}
    </a>`;
  const peopleCard = `
    <section class="card">
      <h2>Chi viaggia</h2>
      <ul class="people-list">
        ${trip.participants.map((p) => `
          <li><span class="dot" style="background:${p.color}"></span><b>${esc(p.name)}</b><span class="muted">${ageLabel(p.age)}</span></li>`).join('')}
      </ul>
    </section>`;
  let html = '';
  let fabDay = null;

  if (st.kind === 'now') {
    const n = st.day;
    fabDay = n;
    const stops = stopsOfDay(trip, n);
    const next = stops.find((x) => !x.done);
    const prev = next ? stops[stops.indexOf(next) - 1] : null;
    const title = dayTitle(trip, n);
    html = `
      <section class="card today-head">
        <div class="today-day">Giorno ${n} di ${st.total}</div>
        <div class="muted">${formatDay(todayStr())}${title ? ` · <b>${esc(title)}</b>` : ''}</div>
      </section>
      <section class="card weather-card" id="meteo" hidden></section>
      ${next ? `
        <section class="card next-card">
          <div class="next-label">Prossima tappa</div>
          <a class="next-name" href="${base}/tappe/${encodeURIComponent(next.id)}">${kindOf(next.kind).icon} ${esc(next.name)}</a>
          <div class="next-when">🕒 ${stopWhen(next)}</div>
          ${next.address ? `<div class="next-addr">📍 ${esc(next.address)}</div>` : ''}
          ${prev ? `<div class="next-from">Da "${esc(prev.name)}"</div>${legRow(trip, prev, next)}` : ''}
          <div class="row gap-top">
            <a class="btn" href="${directionsLink(navTarget(next, trip), trip)}" target="_blank" rel="noopener">${modeOf(trip).icon} Portami qui</a>
            <button class="btn secondary" data-done="${esc(next.id)}">✓ Fatta</button>
          </div>
        </section>` : stops.length ? `
        <section class="card next-card center">
          <div class="empty-icon">🎉</div>
          <h2>Tutte le tappe di oggi sono fatte</h2>
          <p class="muted">Bella giornata! Se vuoi, aggiungi qualcos'altro col pulsante +.</p>
        </section>` : `
        <section class="card empty">
          <div class="empty-icon">🗺️</div>
          <h2>Nessuna tappa per oggi</h2>
          <p>Aggiungi le cose da fare oggi: le vedrai qui, una dopo l'altra.</p>
          <a class="btn" href="${base}/tappe/nuova/${n}">+ Aggiungi una tappa</a>
        </section>`}
      ${stops.length ? `
        <section class="card">
          <h2>Le tappe di oggi</h2>
          ${stops.map((x, i) => `
            <div class="today-stop ${x.done ? 'done' : ''} ${x === next ? 'is-next' : ''}">
              <button class="check" data-done="${esc(x.id)}" aria-label="${x.done ? 'Segna come da fare' : 'Segna come fatta'}">${x.done ? '✓' : i + 1}</button>
              <a class="exp-main" href="${base}/tappe/${encodeURIComponent(x.id)}">
                <div class="exp-title">${esc(x.name)}</div>
                <div class="bk-sub">${stopWhen(x)}</div>
              </a>
            </div>`).join('')}
          <a class="link-more" href="${base}/itinerario/${n}">Apri l'itinerario →</a>
        </section>` : ''}
      ${bookingEventsCard(trip, todayStr(), '🎫 Prenotazioni di oggi')}
      ${spendCard}
      ${nextBookingsCard(trip)}
      ${peopleCard}`;
  } else {
    const first = st.kind === 'future' ? stopsOfDay(trip, 1) : [];
    html = `
      <section class="card">
        ${trip.destination ? `<div class="trip-dest big">📍 ${esc(trip.destination)}</div>` : ''}
        <div class="trip-meta">📅 ${formatRange(trip.startDate, trip.endDate)} · ${st.total} ${st.total === 1 ? 'giorno' : 'giorni'}</div>
        <span class="badge ${st.kind}">${st.label}</span>
      </section>
      ${st.kind === 'future' ? '<section class="card weather-card" id="meteo" hidden></section>' : ''}
      ${st.kind === 'future' ? `
        <a class="card spend-summary" href="${base}/itinerario/1">
          <h2>🗺️ Primo giorno</h2>
          ${first.length ? first.slice(0, 4).map((x, i) => `
            <div class="spend-row"><span>${i + 1}. ${esc(x.name)}</span><span class="muted">${x.time || ''}</span></div>`).join('')
            + (first.length > 4 ? `<div class="muted small">e altre ${first.length - 4}…</div>` : '')
            : `<p class="muted">Ancora nessuna tappa. Tocca qui per preparare l'itinerario giorno per giorno (${stopsOf(trip).length ? `${stopsOf(trip).length} tappe negli altri giorni` : 'vuoto'}).</p>`}
        </a>
        ${nextBookingsCard(trip)}` : `
        <a class="card spend-summary" href="${base}/itinerario/1">
          <h2>🗺️ Itinerario</h2>
          <p class="muted">${stopsOf(trip).length} ${stopsOf(trip).length === 1 ? 'tappa' : 'tappe'} in ${st.total} ${st.total === 1 ? 'giorno' : 'giorni'}. Tocca per rivederlo.</p>
        </a>`}
      ${spendCard}
      ${peopleCard}`;
  }
  $app.innerHTML = offlineNudge(trip, st) + html;
  $app.appendChild(fabMenu(id, fabDay));
  $app.appendChild(tabBar(id, 'oggi'));
  if (fabDay) fillLegs(trip, stopsOfDay(trip, fabDay));
  fillWeather(trip, st);
  $app.querySelectorAll('[data-done]').forEach((b) => {
    b.onclick = async () => {
      const x = stopsOf(trip).find((s) => s.id === b.dataset.done);
      if (!x) return;
      x.done = !x.done;
      await saveTrip(trip);
      if (x.done) toast(`Fatta: ${x.name}`);
      render();
    };
  });
}

// Nei giorni prima della partenza (e durante il viaggio) ricorda di salvare la mappa per l'offline
function offlineNudge(trip, st) {
  if (!O.cachesOk() || O.getInfo(trip.id)) return '';
  if (st.kind === 'past' || (st.kind === 'future' && daysBetween(todayStr(), trip.startDate) > 10)) return '';
  if (!O.tripPoints(trip).length) return '';
  return `
    <a class="card nudge-card" href="#/viaggio/${encodeURIComponent(trip.id)}/offline">
      <span class="nudge-icon">📴</span>
      <div><b>Prepara il viaggio per l'offline</b><div class="muted small">Salva la mappa della zona sul telefono, così la vedi anche senza internet. Tocca qui.</div></div>
    </a>`;
}

// ---------- Pronto per l'offline (tappa 8) ----------
let mapDownload = null; // { tripId, ctrl, progress } mentre si scarica
async function renderOffline(id) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  setHeader('Pronto per l\'offline', { back: base });
  const info = O.getInfo(id);
  const points = O.tripPoints(trip);
  const noPos = stopsOf(trip).filter((x) => x.day >= 1 && x.day <= tripDays(trip) && !M.hasCoords(x) && (x.address || x.name));
  const files = bookingsOf(trip).reduce((n, b) => n + (b.files?.length || 0), 0);
  const busy = mapDownload && mapDownload.tripId === id;
  const when = info ? new Date(info.at).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

  $app.innerHTML = `
    <section class="card">
      <h2>✅ Funziona anche senza internet</h2>
      <ul class="check-list">
        <li>Itinerario, Oggi e tempi di spostamento già calcolati</li>
        <li>Prenotazioni, codici e allegati (biglietti, PDF)${files ? `: ${files === 1 ? '1 file salvato' : `${files} file salvati`}` : ''}</li>
        <li>Spese e budget: puoi anche aggiungerne di nuove</li>
        <li>"Da vedere" e l'ultimo meteo salvato</li>
      </ul>
      <p class="muted small">Serve internet per: cercare luoghi e indirizzi nuovi, Esplora, calcolare tempi nuovi, aggiornare il meteo. "Portami qui" apre Google Maps: offline funziona solo se hai scaricato la zona anche in Google Maps.</p>
    </section>
    <section class="card" id="map-card">
      <h2>🗺️ Mappa della zona</h2>
      ${!O.cachesOk() ? '<p class="muted">Questo browser non permette di salvare la mappa.</p>' : !points.length ? `
        <p class="muted">Il viaggio non ha ancora posizioni sulla mappa. Aggiungi la destinazione o qualche tappa con l'indirizzo, poi torna qui.</p>` : `
        <p id="map-state">${info ? `${info.complete ? '✅ Salvata' : '⚠️ Salvata in parte'} il ${when}: ${info.tiles} riquadri, circa ${O.mbLabel(info.bytes)}.` : 'Non ancora salvata. Senza internet la mappa resterebbe grigia.'}</p>
        ${info && !info.complete ? '<p class="muted small">La zona è grande: OpenFreeMap permette di scaricare al massimo 50 MB per volta. Tocca "Continua" per salvare il resto.</p>' : ''}
        <div id="map-progress" ${busy ? '' : 'hidden'}><div class="bar"><span id="map-bar" style="width:0%"></span></div><div class="bar-meta"><span id="map-pct"></span><button type="button" class="linklike" id="map-stop">Ferma</button></div></div>
        <div id="map-actions" ${busy ? 'hidden' : ''}>
          ${!info ? '<button class="btn" id="map-dl">⬇️ Scarica la mappa</button>'
            : `<div class="row">${info.complete ? '<button class="btn secondary" id="map-re">🔄 Aggiorna</button>' : '<button class="btn" id="map-dl">⬇️ Continua</button>'}<button class="btn secondary" id="map-rm">🗑️ Elimina</button></div>`}
        </div>
        <p class="muted small gap-top">Meglio col Wi-Fi: può occupare fino a 50 MB. Comprende il centro della destinazione, le tappe, gli alloggi e i luoghi "Da vedere": se ne aggiungi altri, tocca "Aggiorna".</p>`}
    </section>
    ${noPos.length ? `
    <section class="card">
      <h2>📍 Tappe senza posizione</h2>
      <p class="muted">${noPos.length === 1 ? '1 tappa non ha ancora la posizione: non compare sulla mappa e non ha' : `${noPos.length} tappe non hanno ancora la posizione: non compaiono sulla mappa e non hanno`} i tempi di spostamento.</p>
      <ul class="small">${noPos.slice(0, 5).map((x) => `<li>G${x.day} · ${esc(x.name)}</li>`).join('')}${noPos.length > 5 ? `<li>e altre ${noPos.length - 5}…</li>` : ''}</ul>
      <button class="btn secondary" id="find-pos">🔎 Trova le posizioni</button>
      <p class="muted small" id="pos-msg" hidden></p>
    </section>` : ''}`;

  const prog = document.getElementById('map-progress');
  const showProgress = (p) => {
    const bar = document.getElementById('map-bar'), pct = document.getElementById('map-pct');
    if (!bar || !p) return;
    const v = p.total ? Math.round((p.done / p.total) * 100) : 0;
    bar.style.width = `${v}%`;
    pct.textContent = `${v}% · ${O.mbLabel(p.bytes)}`;
  };
  if (busy) { showProgress(mapDownload.progress); mapDownload.onProgress = showProgress; }
  const start = async (fresh) => {
    if (!navigator.onLine) { infoBox('Sei offline', 'Per scaricare la mappa serve internet (meglio il Wi-Fi).'); return; }
    if (fresh) await O.removeMap(id);
    const ctrl = new AbortController();
    mapDownload = { tripId: id, ctrl, progress: null, onProgress: showProgress };
    document.getElementById('map-actions').hidden = true;
    prog.hidden = false;
    try {
      const fresh2 = await getTrip(id);
      const r = await O.downloadMap(fresh2, (p) => { mapDownload.progress = p; mapDownload.onProgress?.(p); }, ctrl.signal);
      toast(r.aborted ? 'Scaricamento fermato: quello salvato resta' : r.complete ? 'Mappa salvata: ora si vede anche offline' : 'Salvata una parte: tocca "Continua" per il resto');
    } catch (e) {
      infoBox('Mappa non scaricata', e.message);
    }
    mapDownload = null;
    if (location.hash === `${base}/offline`) render();
  };
  const on = (elId, fn) => { const b = document.getElementById(elId); if (b) b.onclick = fn; };
  on('map-dl', () => start(false));
  on('map-re', () => start(true));
  on('map-stop', () => mapDownload?.ctrl.abort());
  on('map-rm', async () => {
    if (!await confirmBox('Eliminare la mappa salvata di questo viaggio? Libera spazio sul telefono; potrai riscaricarla quando vuoi.', 'Elimina', true)) return;
    await O.removeMap(id);
    toast('Mappa offline eliminata');
    render();
  });
  on('find-pos', async () => {
    const msg = document.getElementById('pos-msg');
    const say = (t) => { msg.textContent = t; msg.hidden = false; };
    if (!M.hasKey()) { say('Serve la chiave di Geoapify: aggiungila nelle Impostazioni.'); return; }
    if (!navigator.onLine) { say('Sei offline: per cercare le posizioni serve internet.'); return; }
    say('Cerco…');
    const fresh = await getTrip(id);
    const near = await tripCenter(fresh);
    let found = 0;
    for (const x of stopsOf(fresh).filter((y) => noPos.some((n) => n.id === y.id))) {
      try { if (await findStopCoords(x, fresh, near)) found++; } catch (e) { say(e.message); break; }
    }
    if (found) await saveTrip(fresh);
    toast(found ? `Trovate ${found} posizioni su ${noPos.length}` : 'Nessuna posizione trovata: prova a scrivere l\'indirizzo nella tappa');
    render();
  });
}

// ---------- Meteo nella schermata Oggi (Open-Meteo, gratis e senza chiave) ----------
// Giorni da mostrare: durante il viaggio da oggi in avanti, prima della partenza i giorni del viaggio
// che rientrano nelle previsioni (16 giorni). Al massimo 7.
function weatherDates(trip, st) {
  const today = todayStr();
  const last = addDays(today, W.MAX_DAYS - 1);
  const from = st.kind === 'now' ? today : trip.startDate;
  const out = [];
  for (let d = from; d <= trip.endDate && d <= last && out.length < 7; d = addDays(d, 1)) out.push(d);
  return out;
}
async function weatherPlace(trip, st) {
  if (st.kind === 'now') {
    const here = placedOf(stopsOfDay(trip, st.day))[0];
    if (here) return here;
  }
  if (M.hasCoords(trip.geo)) return trip.geo;
  if (M.hasKey()) { const c = await tripCenter(trip); if (c) return c; }
  return trip.destination ? W.findCity(trip.destination) : null;
}
async function fillWeather(trip, st) {
  const card = document.getElementById('meteo');
  if (!card || (st.kind !== 'now' && st.kind !== 'future')) return;
  const dates = weatherDates(trip, st);
  if (!dates.length) return;
  let place = null, fc = null;
  try {
    place = await weatherPlace(trip, st);
    if (!place) return; // non sappiamo dove: niente meteo
    fc = await W.forecast(place.lat, place.lon);
  } catch (e) {
    console.warn('meteo', e);
    if (!card.isConnected) return;
    card.innerHTML = '<h2>🌤️ Meteo</h2><p class="muted small">Meteo non disponibile in questo momento (sei offline?).</p>';
    card.hidden = false;
    return;
  }
  if (!card.isConnected) return;
  const byDate = new Map(fc.days.map((x) => [x.date, x]));
  const days = dates.map((d) => byDate.get(d)).filter(Boolean);
  if (!days.length) return;
  const tomorrow = addDays(todayStr(), 1);
  const dayName = (d) => (d === todayStr() ? 'Oggi' : d === tomorrow ? 'Domani' : parseDate(d).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric' }));
  const when = new Date(fc.at).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const where = trip.destination ? ` a ${esc(trip.destination.split(',')[0])}` : '';
  card.innerHTML = `
    <h2>🌤️ Meteo${where}</h2>
    <div class="weather-strip">${days.map((x) => {
      const w = W.describe(x.code);
      return `<div class="weather-day" title="${esc(w.label)}">
        <div class="wd-name">${dayName(x.date)}</div>
        <div class="wd-icon" aria-hidden="true">${w.icon}</div>
        <div class="wd-label">${esc(w.label)}</div>
        <div class="wd-temp"><b>${Math.round(x.max)}°</b> <span class="muted">${Math.round(x.min)}°</span></div>
        ${Number.isFinite(x.rain) ? `<div class="wd-rain">💧 ${x.rain}%</div>` : ''}
      </div>`;
    }).join('')}</div>
    ${st.kind === 'future' && trip.endDate > addDays(todayStr(), W.MAX_DAYS - 1) ? '<p class="muted small gap-top">Gli altri giorni compaiono quando mancano meno di 2 settimane.</p>' : ''}
    <p class="powered">${fc.old ? `Previsione salvata il ${when} (ora sei offline) · ` : ''}Dati meteo <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a></p>`;
  card.hidden = false;
}

// ---------- Scheda: Itinerario ----------
async function renderItinerary(id, dayParam) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  tripHeader(trip);
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  const total = tripDays(trip);
  const st = tripStatus(trip);
  const outside = stopsOf(trip).filter((x) => x.day < 1 || x.day > total);
  let day = dayParam === 'fuori' && outside.length ? 'fuori' : parseInt(dayParam, 10);
  if (day !== 'fuori' && !(day >= 1 && day <= total)) day = st.kind === 'now' ? st.day : 1;
  const isOut = day === 'fuori';
  const stops = isOut ? outside : stopsOfDay(trip, day);
  const date = isOut ? null : dayDate(trip, day);
  const title = isOut ? '' : dayTitle(trip, day);

  const chips = [];
  for (let n = 1; n <= total; n++) {
    const d = dayDate(trip, n);
    const c = stopsOfDay(trip, n).length;
    chips.push(`
      <button type="button" class="day-chip ${n === day ? 'on' : ''} ${d === todayStr() ? 'today' : ''}" data-d="${n}">
        <b>G${n}</b><span>${parseDate(d).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}</span>
        <i>${c ? `${c} ${c === 1 ? 'tappa' : 'tappe'}` : '—'}</i>
      </button>`);
  }
  if (outside.length) {
    chips.push(`<button type="button" class="day-chip warn ${isOut ? 'on' : ''}" data-d="fuori"><b>⚠️</b><span>Fuori date</span><i>${outside.length}</i></button>`);
  }

  $app.innerHTML = `
    <div class="day-strip" id="days">${chips.join('')}</div>
    ${isOut ? `
      <section class="card">
        <h2>⚠️ Tappe fuori date</h2>
        <p class="muted">Queste tappe erano in giorni che non fanno più parte del viaggio, perché hai cambiato le date. Aprile una alla volta e scegli "Sposta in un altro giorno".</p>
      </section>` : `
      <section class="card itin-head">
        <div class="itin-head-main">
          <div class="today-day">Giorno ${day}${date === todayStr() ? ' · oggi' : ''}</div>
          <div class="muted">${formatDay(date)}</div>
          ${title ? `<div class="itin-title">${esc(title)}</div>` : ''}
        </div>
        <button class="icon-btn edit-title" id="title-btn" aria-label="Dai un nome al giorno">✏️</button>
      </section>
      ${bookingEventsCard(trip, date, '🎫 Prenotazioni del giorno')}
      ${dayMapCard(stops, base, day)}`}
    <section class="card">
      ${isOut ? '' : '<h2>📍 Tappe</h2>'}
      ${!isOut && stops.length > 1 ? `
        <div class="mode-pick" id="mode-pick" role="group" aria-label="Come vi spostate">
          ${TRAVEL_MODES.map((m) => `<button type="button" class="mode ${m.value === modeOf(trip).value ? 'on' : ''}" data-m="${m.value}">${m.icon} ${m.label}</button>`).join('')}
        </div>
        <p class="legs-total" id="legs-total">${legsTotalText(trip, stops)}</p>` : ''}
      ${stops.length ? `
        <div class="stop-list" id="stops">
          ${stops.map((x, i) => `${!isOut && i ? legRow(trip, stops[i - 1], x) : ''}
            <div class="stop-row ${x.done ? 'done' : ''}" data-id="${esc(x.id)}">
              <a class="stop-link" href="${base}/tappe/${encodeURIComponent(x.id)}">
                <span class="stop-num">${x.done ? '✓' : i + 1}</span>
                <div class="exp-main">
                  <div class="exp-title">${kindOf(x.kind).icon} ${esc(x.name)}</div>
                  <div class="bk-sub">${isOut ? `Era il giorno ${x.day} · ` : ''}${stopWhen(x)}</div>
                  ${x.address ? `<div class="bk-sub">${esc(x.address)}</div>` : ''}
                </div>
              </a>
              ${!isOut && stops.length > 1 ? '<span class="drag-handle" role="button" aria-label="Trascina per riordinare">⠿</span>' : ''}
            </div>`).join('')}
        </div>
        ${!isOut && stops.length > 1 ? '<p class="muted small center">Per cambiare l\'ordine tieni il dito su ⠿ e trascina su o giù.</p>' : ''}
      ` : '<p class="muted">Nessuna tappa in questo giorno.</p>'}
      ${!isOut && X.paceOf(trip) && stops.length > X.paceOf(trip).max ? `<p class="leg-warn pace-warn">⚠️ ${stops.length} tappe in un giorno: con un ritmo ${X.paceOf(trip).label.toLowerCase()} ne bastano ${X.paceOf(trip).sub.replace(' al giorno', '')}. Forse conviene spostarne qualcuna.</p>` : ''}
      ${isOut ? '' : `<a class="btn secondary block gap-top" href="${base}/tappe/nuova/${day}">+ Aggiungi tappa</a>`}
      ${!isOut && wishOf(trip).length ? `<button type="button" class="btn secondary block gap-top" id="from-wish">⭐ Aggiungi da "Da vedere" (${wishOf(trip).length})</button>` : ''}
      ${!isOut ? `<a class="link-more center-link" href="${base}/esplora">🧭 Cerca idee in Esplora</a>` : ''}
    </section>`;
  $app.appendChild(fabMenu(id, isOut ? null : day));
  $app.appendChild(tabBar(id, 'itinerario'));

  const strip = document.getElementById('days');
  strip.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  window.scrollTo(0, 0);
  strip.onclick = (e) => {
    const c = e.target.closest('.day-chip');
    if (!c || c.classList.contains('on')) return;
    location.replace(`${base}/itinerario/${c.dataset.d}`);
  };
  const tb = document.getElementById('title-btn');
  if (tb) tb.onclick = () => dayTitleDialog(trip, day);
  const fw = document.getElementById('from-wish');
  if (fw) fw.onclick = () => wishPickDialog(trip, day);
  if (!isOut) setupDayMap(trip, stops, base, day);
  const mp = document.getElementById('mode-pick');
  if (mp) mp.onclick = async (e) => {
    const b = e.target.closest('.mode');
    if (!b || b.classList.contains('on')) return;
    const fresh = await getTrip(trip.id);
    if (!fresh) return;
    fresh.travelMode = b.dataset.m;
    await saveTrip(fresh);
    toast(`Spostamenti: ${modeOf(fresh).label.toLowerCase()}`);
    render();
  };
  if (!isOut) {
    fillLegs(trip, stops, () => {
      const t = document.getElementById('legs-total');
      if (t) t.innerHTML = legsTotalText(trip, stops);
    });
  }
  const list = document.getElementById('stops');
  if (list && !isOut) {
    enableDrag(list, async (ids) => {
      const others = stopsOf(trip).filter((x) => x.day !== day);
      const map = new Map(stops.map((x) => [x.id, x]));
      trip.stops = [...others, ...ids.map((k) => map.get(k)).filter(Boolean)];
      await saveTrip(trip);
      toast('Ordine salvato');
      render();
    });
  }
}

// Riordino col dito: si tiene premuto il simbolo ⠿ e si trascina
function enableDrag(list, onDrop) {
  let drag = null;
  const rows = () => [...list.querySelectorAll('.stop-row')];
  const renumber = () => rows().forEach((r, i) => { const n = r.querySelector('.stop-num'); if (n && n.textContent !== '✓') n.textContent = i + 1; });
  list.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('.drag-handle');
    if (!h || drag) return;
    e.preventDefault();
    const item = h.closest('.stop-row');
    h.setPointerCapture(e.pointerId);
    // le righe dei tempi tra le tappe si tolgono mentre si trascina (dopo vengono ricalcolate)
    const legs = [...list.querySelectorAll('.leg')].map((l) => [l, l.nextElementSibling]);
    legs.forEach(([l]) => l.remove());
    drag = { item, pid: e.pointerId, startY: e.pageY, before: rows().map((r) => r.dataset.id).join(), legs };
    item.classList.add('dragging');
    if (navigator.vibrate) navigator.vibrate(15);
  });
  window.addEventListener('pointermove', move);
  function move(e) {
    if (!list.isConnected) { window.removeEventListener('pointermove', move); return; }
    if (!drag || e.pointerId !== drag.pid) return;
    e.preventDefault();
    // vicino ai bordi dello schermo la pagina scorre da sola
    if (e.clientY < 90) window.scrollBy(0, -10);
    else if (e.clientY > window.innerHeight - 110) window.scrollBy(0, 10);
    const y = e.clientY + window.scrollY;
    const { item } = drag;
    let dy = y - drag.startY;
    const prev = item.previousElementSibling, next = item.nextElementSibling;
    if (next && dy > next.offsetHeight / 2) {
      const top = item.offsetTop; list.insertBefore(next, item); drag.startY += item.offsetTop - top; renumber();
    } else if (prev && dy < -prev.offsetHeight / 2) {
      const top = item.offsetTop; list.insertBefore(item, prev); drag.startY += item.offsetTop - top; renumber();
    }
    dy = y - drag.startY;
    item.style.transform = `translateY(${dy}px)`;
  }
  const end = (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const { item, before, legs } = drag;
    drag = null;
    item.style.transform = '';
    item.classList.remove('dragging');
    const ids = rows().map((r) => r.dataset.id);
    if (ids.join() !== before) onDrop(ids);
    else legs.forEach(([l, nextRow]) => list.insertBefore(l, nextRow));
  };
  // ascoltati su tutta la finestra: se il dito si alza fuori dall'elenco il trascinamento finisce lo stesso
  list.addEventListener('pointerdown', () => {
    if (!drag) return;
    const stop = (e) => { if (drag && e.pointerId !== drag.pid) return; window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); end(e); };
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  });
}

function dayTitleDialog(trip, n) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `
    <form class="modal form" novalidate>
      <h2>Nome del giorno ${n}</h2>
      <p class="muted">Facoltativo: un titolo per ricordare il giorno, per esempio "Belém" o "Gita a Sintra".</p>
      <label>Nome<input type="text" id="t-name" value="${esc(dayTitle(trip, n))}" maxlength="40" placeholder="es. Centro storico"></label>
      <div class="row">
        <button type="button" class="btn secondary" data-a="no">Annulla</button>
        <button type="submit" class="btn">Salva</button>
      </div>
    </form>`;
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.dataset.a === 'no') wrap.remove(); });
  wrap.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const v = wrap.querySelector('#t-name').value.trim();
    trip.dayTitles = { ...(trip.dayTitles || {}) };
    if (v) trip.dayTitles[n] = v; else delete trip.dayTitles[n];
    await saveTrip(trip);
    wrap.remove();
    render();
  };
  document.body.appendChild(wrap);
  wrap.querySelector('#t-name').focus();
}

// Finestra per scegliere un giorno del viaggio
function pickDayDialog(trip, current, title) {
  return new Promise((resolve) => {
    const total = tripDays(trip);
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    const btns = [];
    for (let n = 1; n <= total; n++) {
      btns.push(`<button type="button" class="day-pick ${n === current ? 'on' : ''}" data-d="${n}"><b>G${n}</b><span>${shortDay(dayDate(trip, n))}</span></button>`);
    }
    wrap.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <h2>${esc(title)}</h2>
        <div class="day-grid">${btns.join('')}</div>
        <button class="btn secondary gap-top" data-a="no">Annulla</button>
      </div>`;
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('.day-pick');
      if (b) { wrap.remove(); resolve(+b.dataset.d); return; }
      if (e.target === wrap || e.target.dataset.a === 'no') { wrap.remove(); resolve(null); }
    });
    document.body.appendChild(wrap);
  });
}

// ---------- Schermata: dettaglio tappa ----------
async function renderStop(id, sid) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  const x = stopsOf(trip).find((s) => s.id === sid);
  if (!x) { location.replace(`${base}/itinerario`); return; }
  const total = tripDays(trip);
  const inTrip = x.day >= 1 && x.day <= total;
  const sUrl = `${base}/tappe/${encodeURIComponent(x.id)}`;
  setHeader('Tappa', {
    back: `${base}/itinerario/${inTrip ? x.day : 'fuori'}`,
    action: `<a class="icon-btn" href="${sUrl}/modifica" aria-label="Modifica tappa">✏️</a>`,
  });
  const k = kindOf(x.kind);
  const q = placeQuery(x, trip);
  const gq = x.address ? [x.name, x.address].join(', ') : q;
  const sameDay = inTrip ? stopsOfDay(trip, x.day) : [];
  const prevStop = sameDay[sameDay.indexOf(x) - 1] || null;
  $app.innerHTML = `
    <section class="card bk-head">
      <div class="bk-big-icon">${k.icon}</div>
      <div>
        <h2>${esc(x.name)}</h2>
        <div class="muted">${inTrip ? `Giorno ${x.day} · ${formatDay(dayDate(trip, x.day))}` : `⚠️ Fuori dalle date del viaggio (era il giorno ${x.day})`}</div>
      </div>
    </section>
    ${x.done ? '<p class="center done-note">✅ Fatta</p>' : ''}
    ${M.hasCoords(x) ? `<a class="card map-card" href="${base}/mappa/${inTrip ? x.day : 'tutto'}" aria-label="Apri la mappa"><div class="mini-map" id="stop-map"></div></a>` : ''}
    <section class="card">
      <div class="info-row"><span class="muted">Orario</span><b>${x.time || 'Libero'}</b></div>
      ${x.duration ? `<div class="info-row"><span class="muted">Durata</span><b>${durLabel(x.duration)}</b></div>` : ''}
      ${x.address ? `<div class="info-row"><span class="muted">Indirizzo</span><a class="place" href="${mapsLink(x.address)}" target="_blank" rel="noopener">${esc(x.address)} <span>🗺️</span></a></div>` : ''}
      <div class="info-row"><span class="muted">Tipo</span><b>${k.label}</b></div>
      ${x.note ? `<div class="note">${esc(x.note)}</div>` : ''}
    </section>
    ${prevStop ? `<section class="card"><div class="next-from">Dalla tappa prima, "${esc(prevStop.name)}"</div>${legRow(trip, prevStop, x)}</section>` : ''}
    <a class="btn block gap" href="${directionsLink(navTarget(x, trip), trip)}" target="_blank" rel="noopener">${modeOf(trip).icon} Portami qui</a>
    <button class="btn secondary block gap" id="done">${x.done ? '↩️ Segna come da fare' : '✓ Segna come fatta'}</button>
    <button class="btn secondary block gap" id="move">📅 Sposta in un altro giorno</button>
    <a class="btn secondary block gap" href="${mapsLink(gq)}" target="_blank" rel="noopener">🌐 Apri su Google Maps (foto e recensioni)</a>
    <button class="btn danger block gap" id="del">🗑️ Elimina tappa</button>`;
  if (M.hasCoords(x)) showMiniMap(document.getElementById('stop-map'), x, kindOf(x.kind).icon);
  if (prevStop) fillLegs(trip, [prevStop, x]);

  document.getElementById('done').onclick = async () => {
    x.done = !x.done;
    await saveTrip(trip);
    toast(x.done ? 'Segnata come fatta' : 'Segnata come da fare');
    render();
  };
  document.getElementById('move').onclick = async () => {
    const n = await pickDayDialog(trip, inTrip ? x.day : null, 'Sposta in quale giorno?');
    if (!n || n === x.day) return;
    x.day = n;
    placeStop(trip, x);
    await saveTrip(trip);
    toast(`Spostata al giorno ${n}`);
    render();
  };
  document.getElementById('del').onclick = async () => {
    if (!await confirmBox(`Eliminare la tappa "${x.name}"?`, 'Elimina', true)) return;
    trip.stops = stopsOf(trip).filter((s) => s !== x);
    await saveTrip(trip);
    toast('Tappa eliminata');
    location.replace(`${base}/itinerario/${inTrip ? x.day : 'fuori'}`);
  };
}

// ---------- Schermata: nuova tappa / modifica ----------
async function renderStopForm(id, sid, dayParam) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  const total = tripDays(trip);
  const existing = sid ? stopsOf(trip).find((s) => s.id === sid) : null;
  if (sid && !existing) { location.replace(`${base}/itinerario`); return; }
  const st = tripStatus(trip);
  let day = existing ? existing.day : parseInt(dayParam, 10);
  if (!existing && !(day >= 1 && day <= total)) day = st.kind === 'now' ? st.day : 1;
  setHeader(existing ? 'Modifica tappa' : 'Nuova tappa', { back: existing ? `${base}/tappe/${encodeURIComponent(sid)}` : `${base}/itinerario/${day}` });
  let kind = existing ? kindOf(existing.kind).value : 'visita';

  const dayOptions = [];
  if (existing && !(day >= 1 && day <= total)) dayOptions.push(`<option value="${day}" selected>Fuori date (era il giorno ${day})</option>`);
  for (let n = 1; n <= total; n++) {
    dayOptions.push(`<option value="${n}" ${n === day ? 'selected' : ''}>Giorno ${n} · ${shortDay(dayDate(trip, n))}</option>`);
  }
  $app.innerHTML = `
    <form class="form" id="stop-form" novalidate>
      <section class="card">
        <label>Cosa fate<input type="text" id="s-name" value="${esc(existing?.name)}" placeholder="es. Torre di Belém" maxlength="80"></label>
        <label>Giorno<select id="s-day">${dayOptions.join('')}</select></label>
        <div class="two">
          <label>Orario (facoltativo)<input type="time" id="s-time" value="${existing?.time || (!existing && !stopsOfDay(trip, day).length && X.startOf(trip) ? X.startOf(trip).time : '')}"></label>
          <label>Durata<select id="s-dur">
            <option value="">—</option>
            ${DURATIONS.map((m) => `<option value="${m}" ${existing?.duration === m ? 'selected' : ''}>${durLabel(m)}</option>`).join('')}
          </select></label>
        </div>
      </section>
      <section class="card">
        <h2>Tipo</h2>
        <div class="choice-grid" id="kinds">
          ${STOP_KINDS.map((k) => `<button type="button" class="choice ${k.value === kind ? 'on' : ''}" data-v="${k.value}"><span>${k.icon}</span>${k.label}</button>`).join('')}
        </div>
      </section>
      <section class="card">
        <div class="ac-wrap">
          <label>Indirizzo o luogo (facoltativo)<input type="text" id="s-addr" value="${esc(existing?.address)}" placeholder="es. Avenida Brasília, Lisbona" maxlength="160" autocomplete="off"></label>
          <div class="ac-list" id="ac" hidden></div>
        </div>
        <div class="pos-row">
          <span class="small" id="pos-status"></span>
          <button type="button" class="btn secondary small-btn" id="pick-map">📍 Scegli sulla mappa</button>
        </div>
        <p class="muted small">Serve per "Portami qui" e per vedere la tappa sulla mappa. ${M.hasKey() ? 'Mentre scrivi compaiono dei suggerimenti: scegline uno.' : `Se lo lasci vuoto, Google Maps cerca il nome della tappa${trip.destination ? ` a ${esc(trip.destination)}` : ''}.`}</p>
        <label>Note<textarea id="s-note" rows="3" maxlength="500" placeholder="es. chiuso il lunedì, prenotare il pranzo">${esc(existing?.note)}</textarea></label>
      </section>
      <p class="error" id="err" hidden></p>
      ${existing ? '<button type="button" class="btn danger block" id="del">🗑️ Elimina tappa</button>' : ''}
    </form>
    <div class="bottom-actions"><button class="btn" id="save">${existing ? 'Salva modifiche' : 'Aggiungi tappa'}</button></div>`;

  if (!existing) document.getElementById('s-name').focus();

  // Posizione sulla mappa: dai suggerimenti mentre si scrive, o scegliendo il punto sulla mappa
  let coords = M.hasCoords(existing) ? { lat: existing.lat, lon: existing.lon } : null;
  let coordsFor = existing?.address || '';
  const addr = document.getElementById('s-addr');
  const ac = document.getElementById('ac');
  const posStatus = document.getElementById('pos-status');
  const updatePos = () => {
    posStatus.textContent = coords ? '✓ Posizione sulla mappa' : 'Nessuna posizione sulla mappa';
    posStatus.className = `small ${coords ? 'ok-msg' : 'muted'}`;
  };
  updatePos();
  let near = trip.geo || placedOf(stopsOf(trip))[0] || null;
  if (M.hasKey() && !near?.cc) tripCenter(trip).then((c) => { if (c) near = c; });
  let timer = null, seq = 0, picks = [], everywhere = false;
  const hideAc = () => { ac.hidden = true; ac.innerHTML = ''; };
  addr.oninput = () => {
    if (addr.value.trim() !== coordsFor) { coords = null; updatePos(); }
    clearTimeout(timer);
    const t = addr.value.trim();
    if (!M.hasKey() || t.length < 3) { seq++; hideAc(); return; }
    timer = setTimeout(async () => {
      const my = ++seq;
      try {
        const inCountry = !everywhere && !!near?.cc;
        picks = await M.autocomplete(t, near, everywhere);
        if (my !== seq) return;
        const where = near?.country || 'nel Paese del viaggio';
        ac.innerHTML = (picks.length ? picks.map((p, i) => `
          <button type="button" class="ac-item" data-i="${i}"><b>${esc(p.line1)}</b><span class="muted small">${esc(p.line2)}</span></button>`).join('')
          : `<div class="ac-empty muted small">Nessun suggerimento${inCountry ? ` in ${esc(where)}` : ''}: prova a scrivere anche la città.</div>`)
          + (inCountry ? `<button type="button" class="ac-world">🌍 Non è qui? Cerca fuori da ${esc(where)}</button>` : '')
          + '<div class="powered">Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a></div>';
        ac.hidden = false;
      } catch (e) {
        if (my !== seq) return;
        ac.innerHTML = `<div class="ac-empty error small">${esc(e.message)}</div>`;
        ac.hidden = false;
      }
    }, 350);
  };
  // pointerdown + preventDefault: il campo non perde il fuoco prima della scelta
  ac.addEventListener('pointerdown', (e) => { if (e.target.closest('.ac-item, .ac-world')) e.preventDefault(); });
  ac.addEventListener('click', (e) => {
    if (e.target.closest('.ac-world')) { everywhere = true; addr.oninput(); return; }
    const b = e.target.closest('.ac-item');
    if (!b) return;
    const p = picks[+b.dataset.i];
    addr.value = p.address.slice(0, 160);
    coords = { lat: p.lat, lon: p.lon };
    coordsFor = addr.value.trim();
    const nameInput = document.getElementById('s-name');
    if (!nameInput.value.trim() && p.name) nameInput.value = p.name.slice(0, 80);
    seq++;
    hideAc();
    updatePos();
  });
  addr.addEventListener('blur', () => setTimeout(hideAc, 200));
  document.getElementById('pick-map').onclick = async () => {
    hideAc();
    const start = coords ? { ...coords, exact: true } : (near || await tripCenter(trip) || M.DEFAULT_CENTER);
    const pt = await pickOnMap(start);
    if (!pt) return;
    coords = pt;
    if (!addr.value.trim() && M.hasKey()) {
      try { const r = await M.reverse(pt.lat, pt.lon); if (r && r.address) addr.value = r.address.slice(0, 160); } catch { /* resta senza indirizzo */ }
    }
    coordsFor = addr.value.trim();
    updatePos();
    toast('Posizione scelta');
  };

  const kinds = document.getElementById('kinds');
  kinds.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    kind = b.dataset.v;
    kinds.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  };
  const save = async () => {
    const err = (msg) => { const el = document.getElementById('err'); el.textContent = msg; el.hidden = false; el.scrollIntoView({ block: 'center' }); };
    const name = document.getElementById('s-name').value.trim();
    if (!name) return err('Scrivi cosa fate, per esempio "Museo" o "Pranzo".');
    const newDay = parseInt(document.getElementById('s-day').value, 10);
    const time = document.getElementById('s-time').value;
    const dur = parseInt(document.getElementById('s-dur').value, 10);
    clearTimeout(timer); seq++; hideAc();
    const address = addr.value.trim();
    if (!coords && address && M.hasKey()) {
      // Indirizzo scritto a mano senza scegliere un suggerimento: provo a trovarlo io
      const sb = document.getElementById('save');
      sb.disabled = true; sb.textContent = 'Cerco l\'indirizzo…';
      try { const r = await M.geocode(address, near); if (r) coords = { lat: r.lat, lon: r.lon }; } catch { /* si salva lo stesso, senza posizione */ }
      sb.disabled = false; sb.textContent = existing ? 'Salva modifiche' : 'Aggiungi tappa';
    }
    const rec = {
      name, day: newDay, time: isTime(time) ? time : '', duration: dur > 0 ? dur : null, kind,
      address, note: document.getElementById('s-note').value.trim(),
      lat: coords ? coords.lat : undefined, lon: coords ? coords.lon : undefined,
    };
    if (existing) {
      const moved = existing.day !== newDay;
      Object.assign(existing, rec);
      if (moved) placeStop(trip, existing);
    } else {
      placeStop(trip, { id: uid(), ...rec, done: false, createdAt: new Date().toISOString() });
    }
    await saveTrip(trip);
    toast(existing ? 'Tappa salvata' : `Tappa aggiunta al giorno ${newDay}`);
    goBackTo(existing ? `${base}/tappe/${encodeURIComponent(existing.id)}` : `${base}/itinerario/${newDay}`);
  };
  document.getElementById('save').onclick = save;
  document.getElementById('stop-form').onsubmit = (e) => { e.preventDefault(); save(); };
  const del = document.getElementById('del');
  if (del) del.onclick = async () => {
    if (!await confirmBox(`Eliminare la tappa "${existing.name}"?`, 'Elimina', true)) return;
    trip.stops = stopsOf(trip).filter((s) => s !== existing);
    await saveTrip(trip);
    toast('Tappa eliminata');
    location.replace(`${base}/itinerario/${existing.day}`);
  };
}

// ---------- Scheda: Spese ----------
async function renderExpenses(id) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  tripHeader(trip);
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  const exp = expensesOf(trip).slice().sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')) || b.createdAt.localeCompare(a.createdAt));
  const spent = totalOf(exp);
  const people = new Map(trip.participants.map((p) => [p.id, p]));

  const byCat = CATEGORIES.map((c) => ({ ...c, total: totalOf(exp.filter((e) => catOf(e.category).value === c.value)) }))
    .filter((c) => c.total > 0).sort((a, b) => b.total - a.total);
  const byPerson = trip.participants.map((p) => ({ ...p, total: totalOf(exp.filter((e) => e.payerId === p.id)) })).filter((p) => p.total > 0);

  const days = [];
  exp.forEach((e) => {
    let d = days[days.length - 1];
    if (!d || d.date !== e.date) { d = { date: e.date, items: [] }; days.push(d); }
    d.items.push(e);
  });

  $app.innerHTML = `
    <section class="card total-card">
      <div class="muted">Totale speso</div>
      <div class="big-total">${money(spent)}</div>
      ${trip.budget ? budgetBar(spent, trip.budget) : '<p class="muted">Nessun budget impostato.</p>'}
      <button class="btn secondary" id="budget-btn">${trip.budget ? '✏️ Cambia budget' : '🎯 Imposta un budget'}</button>
    </section>
    ${exp.length ? `
      <section class="card">
        <h2>Per categoria</h2>
        ${byCat.map((c) => `
          <div class="cat-row">
            <span class="cat-icon">${c.icon}</span>
            <div class="cat-main">
              <div class="cat-line"><span>${c.label}</span><b>${money(c.total)}</b></div>
              <div class="mini-bar"><span style="width:${Math.max(2, Math.round((c.total / spent) * 100))}%"></span></div>
            </div>
          </div>`).join('')}
      </section>
      ${trip.participants.length > 1 ? `
        <section class="card">
          <h2>Chi ha pagato</h2>
          <ul class="people-list">
            ${byPerson.map((p) => `<li><span class="dot" style="background:${p.color}"></span><b>${esc(p.name)}</b><span class="amount">${money(p.total)}</span></li>`).join('')}
          </ul>
        </section>` : ''}
      <h2 class="section-title">Tutte le spese</h2>
      ${days.map((d) => `
        <section class="card day-card">
          <div class="day-head"><b>${formatDay(d.date)}</b><span class="muted">${money(totalOf(d.items))}</span></div>
          ${d.items.map((e) => {
            const c = catOf(e.category);
            const p = people.get(e.payerId);
            return `
              <a class="exp-row" href="${base}/spese/${encodeURIComponent(e.id)}">
                <span class="cat-icon">${c.icon}</span>
                <div class="exp-main">
                  <div class="exp-title">${esc(e.note || c.label)}</div>
                  <div class="exp-sub">${p ? `<span class="dot sm" style="background:${p.color}"></span>${esc(p.name)}` : 'Persona tolta dal viaggio'}${e.time ? ` · ${e.time}` : ''}</div>
                </div>
                <b class="amount">${money(e.amount)}</b>
              </a>`;
          }).join('')}
        </section>`).join('')}
    ` : `
      <section class="card empty">
        <div class="empty-icon">💶</div>
        <h2>Ancora nessuna spesa</h2>
        <p>Tocca il pulsante <b>+</b> per segnare la prima.</p>
      </section>`}
`;
  $app.appendChild(fabMenu(id));
  $app.appendChild(tabBar(id, 'spese'));
  document.getElementById('budget-btn').onclick = () => budgetDialog(trip);
}

function budgetDialog(trip) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `
    <form class="modal form" novalidate>
      <h2>Budget del viaggio</h2>
      <p class="muted">Quanto pensate di spendere in tutto? L'app ti avvisa all'80% e quando lo superi.</p>
      <label>Budget in euro<input type="text" inputmode="decimal" id="b-amount" value="${amountInput(trip.budget)}" placeholder="es. 2000"></label>
      <p class="error" id="b-err" hidden></p>
      <div class="row">
        ${trip.budget ? '<button type="button" class="btn secondary" data-a="clear">Togli budget</button>' : '<button type="button" class="btn secondary" data-a="no">Annulla</button>'}
        <button type="submit" class="btn">Salva</button>
      </div>
    </form>`;
  const close = () => wrap.remove();
  wrap.addEventListener('click', async (e) => {
    const a = e.target.dataset.a;
    if (e.target === wrap || a === 'no') close();
    if (a === 'clear') { trip.budget = null; await saveTrip(trip); close(); toast('Budget tolto'); render(); }
  });
  wrap.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const cents = parseAmount(wrap.querySelector('#b-amount').value);
    if (!cents) { const el = wrap.querySelector('#b-err'); el.textContent = 'Scrivi un importo, per esempio 1500.'; el.hidden = false; return; }
    trip.budget = cents;
    await saveTrip(trip);
    close(); toast('Budget salvato'); render();
  };
  document.body.appendChild(wrap);
  wrap.querySelector('#b-amount').focus();
}

// ---------- Schermata: nuova spesa / modifica spesa ----------
async function renderExpenseForm(id, expId) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  const list = expensesOf(trip);
  const existing = expId ? list.find((e) => e.id === expId) : null;
  if (expId && !existing) { location.replace(`${base}/spese`); return; }
  setHeader(existing ? 'Modifica spesa' : 'Nuova spesa', { back: `${base}/spese` });

  const lastPayer = trip.participants.some((p) => p.id === trip.lastPayerId) ? trip.lastPayerId : trip.participants[0].id;
  const form = {
    category: existing ? catOf(existing.category).value : '',
    payerId: existing ? existing.payerId : lastPayer,
  };
  const payers = trip.participants.slice();
  if (existing && !payers.some((p) => p.id === existing.payerId)) form.payerId = '';

  $app.innerHTML = `
    <form class="form" id="exp-form" novalidate>
      <section class="card">
        <label class="amount-label">Importo
          <div class="amount-wrap"><input type="text" inputmode="decimal" id="e-amount" value="${amountInput(existing?.amount)}" placeholder="0,00" autocomplete="off"><span>€</span></div>
        </label>
      </section>
      <section class="card">
        <h2>Categoria</h2>
        <div class="choice-grid" id="cats">
          ${CATEGORIES.map((c) => `<button type="button" class="choice ${c.value === form.category ? 'on' : ''}" data-v="${c.value}"><span>${c.icon}</span>${c.short || c.label}</button>`).join('')}
        </div>
      </section>
      <section class="card">
        <h2>Chi ha pagato</h2>
        <div class="chips" id="payers">
          ${payers.map((p) => `<button type="button" class="chip ${p.id === form.payerId ? 'on' : ''}" data-v="${p.id}" style="--c:${p.color}"><span class="dot sm" style="background:${p.color}"></span>${esc(p.name)}</button>`).join('')}
        </div>
      </section>
      <details class="card" ${existing && (existing.note || existing.date !== todayStr()) ? 'open' : ''}>
        <summary>Descrizione e data (facoltative)</summary>
        <label>Descrizione<input type="text" id="e-note" value="${esc(existing?.note)}" placeholder="es. Pranzo al mercato" maxlength="60"></label>
        <label>Giorno<input type="date" id="e-date" value="${existing ? existing.date : todayStr()}"></label>
      </details>
      <p class="error" id="err" hidden></p>
      ${existing ? '<button type="button" class="btn danger block" id="del">🗑️ Elimina spesa</button>' : ''}
    </form>
    <div class="bottom-actions"><button class="btn" id="save">${existing ? 'Salva modifiche' : 'Aggiungi spesa'}</button></div>`;

  const amountEl = document.getElementById('e-amount');
  if (!existing) amountEl.focus();
  const pick = (boxId, key) => {
    const box = document.getElementById(boxId);
    box.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      form[key] = b.dataset.v;
      box.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    };
  };
  pick('cats', 'category');
  pick('payers', 'payerId');

  const save = async () => {
    const err = (msg) => { const el = document.getElementById('err'); el.textContent = msg; el.hidden = false; el.scrollIntoView({ block: 'center' }); };
    const amount = parseAmount(amountEl.value);
    if (!amount) { err('Scrivi l\'importo, per esempio 12,50.'); return; }
    if (!form.category) { err('Scegli una categoria.'); return; }
    if (!form.payerId) { err('Scegli chi ha pagato.'); return; }
    const date = document.getElementById('e-date').value || todayStr();
    const note = document.getElementById('e-note').value.trim();
    const before = totalOf(list);
    if (existing) {
      Object.assign(existing, { amount, category: form.category, payerId: form.payerId, date, note });
    } else {
      list.push({ id: uid(), amount, currency: 'EUR', category: form.category, payerId: form.payerId, date, time: nowTime(), note, createdAt: new Date().toISOString() });
    }
    trip.expenses = list;
    trip.lastPayerId = form.payerId;
    await saveTrip(trip);
    const after = totalOf(list);
    toast(existing ? 'Spesa modificata' : `Spesa aggiunta: ${money(amount)}`);
    goBackTo(`${base}/spese`);
    // Avvisi del budget: solo quando si supera la soglia, non a ogni spesa
    budgetWarning(trip, before, after);
  };
  document.getElementById('save').onclick = save;
  document.getElementById('exp-form').onsubmit = (e) => { e.preventDefault(); save(); };
  const del = document.getElementById('del');
  if (del) del.onclick = async () => {
    const ok = await confirmBox(`Eliminare questa spesa di ${money(existing.amount)}?`, 'Elimina', true);
    if (!ok) return;
    trip.expenses = list.filter((e) => e !== existing);
    await saveTrip(trip);
    toast('Spesa eliminata');
    goBackTo(`${base}/spese`);
  };
}

// ---------- Prenotazioni (tappa 3) ----------
// Le prenotazioni stanno dentro il record del viaggio (trip.bookings); i file allegati
// stanno nell'archivio "files" e la prenotazione ne tiene solo gli id (booking.files).

// Indirizzi temporanei delle immagini mostrate: si liberano a ogni cambio di schermata
let liveUrls = [];
function objUrl(blob) { const u = URL.createObjectURL(blob); liveUrls.push(u); return u; }
function releaseUrls() { liveUrls.forEach((u) => URL.revokeObjectURL(u)); liveUrls = []; }

function bookingWhen(b, which = 'start') {
  const d = which === 'start' ? b.startDate : b.endDate;
  const t = which === 'start' ? b.startTime : b.endTime;
  if (!d) return '';
  return `${shortDay(d)}${t ? `, ${t}` : ''}`;
}
function bookingPlaces(b) {
  if (b.from && b.to) return `${esc(b.from)} → ${esc(b.to)}`;
  return esc(b.from || b.to || '');
}
function bookingRow(base, b) {
  const t = typeOf(b.type);
  const nights = b.type === 'alloggio' && b.endDate && b.endDate > b.startDate ? daysBetween(b.startDate, b.endDate) : 0;
  const time = b.type === 'alloggio'
    ? `${shortDay(b.startDate)}${b.endDate && b.endDate !== b.startDate ? ` – ${shortDay(b.endDate)}` : ''}${nights ? ` · ${nights} ${nights === 1 ? 'notte' : 'notti'}` : ''}`
    : `${b.startTime || 'Orario da definire'}${b.endTime ? ` – ${b.endTime}` : ''}${b.endDate && b.endDate !== b.startDate ? ` (${shortDay(b.endDate)})` : ''}`;
  const places = bookingPlaces(b);
  return `
    <a class="bk-row" href="${base}/prenotazioni/${encodeURIComponent(b.id)}">
      <span class="cat-icon">${t.icon}</span>
      <div class="exp-main">
        <div class="exp-title">${esc(b.title)}</div>
        <div class="bk-sub">${time}</div>
        ${places ? `<div class="bk-sub">${places}</div>` : ''}
        ${b.code || b.files?.length ? `<div class="bk-tags">
          ${b.code ? `<span class="code-chip">${esc(b.code)}</span>` : ''}
          ${b.files?.length ? `<span class="muted">📎 ${b.files.length}</span>` : ''}
        </div>` : ''}
      </div>
    </a>`;
}

// Riquadro nella scheda Oggi: le prossime prenotazioni
function nextBookingsCard(trip) {
  const today = todayStr();
  const list = sortBookings(bookingsOf(trip)).filter((b) => bookingEnd(b) >= today);
  const base = `#/viaggio/${encodeURIComponent(trip.id)}`;
  if (!bookingsOf(trip).length) {
    return `<a class="card spend-summary" href="${base}/prenotazioni"><h2>🎫 Prenotazioni</h2><p class="muted">Nessuna prenotazione. Tocca qui per aggiungere voli, alloggi e biglietti.</p></a>`;
  }
  if (!list.length) {
    return `<a class="card spend-summary" href="${base}/prenotazioni"><h2>🎫 Prenotazioni</h2><p class="muted">Tutte le prenotazioni sono già passate.</p></a>`;
  }
  const shown = list.slice(0, 2);
  return `
    <section class="card">
      <h2>🎫 Prossime prenotazioni</h2>
      ${shown.map((b) => `
        <a class="bk-mini" href="${base}/prenotazioni/${encodeURIComponent(b.id)}">
          <span>${typeOf(b.type).icon}</span>
          <div class="exp-main"><div class="exp-title">${esc(b.title)}</div>
            <div class="bk-sub">${b.startDate === today ? 'Oggi' : shortDay(b.startDate)}${b.startTime ? `, ${b.startTime}` : ''}</div></div>
          ${b.code ? `<span class="code-chip">${esc(b.code)}</span>` : ''}
        </a>`).join('')}
      <a class="link-more" href="${base}/prenotazioni">Tutte le prenotazioni (${bookingsOf(trip).length}) →</a>
    </section>`;
}

// ---------- Scheda: elenco prenotazioni ----------
async function renderBookings(id) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  tripHeader(trip);
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  const today = todayStr();
  const all = sortBookings(bookingsOf(trip));
  const next = all.filter((b) => bookingEnd(b) >= today);
  const past = all.filter((b) => bookingEnd(b) < today);
  const paid = totalOf(all.filter((b) => b.price).map((b) => ({ amount: b.price })));

  const days = [];
  next.forEach((b) => {
    let d = days[days.length - 1];
    if (!d || d.date !== b.startDate) { d = { date: b.startDate, items: [] }; days.push(d); }
    d.items.push(b);
  });

  $app.innerHTML = `
    ${all.length ? `
      <section class="card bk-summary">
        <div class="bk-counts">${BOOKING_TYPES.map((t) => {
          const n = all.filter((b) => b.type === t.value).length;
          return n ? `<span>${t.icon} ${n} ${n === 1 ? t.label.toLowerCase() : { volo: 'voli', alloggio: 'alloggi', trasporto: 'trasporti', biglietto: 'biglietti' }[t.value]}</span>` : '';
        }).join('')}</div>
        ${paid ? `<div class="muted">Pagato in tutto: <b>${money(paid)}</b></div>` : ''}
      </section>
      ${days.map((d) => `
        <section class="card day-card">
          <div class="day-head"><b>${d.date === today ? 'Oggi · ' : ''}${formatDay(d.date)}</b></div>
          ${d.items.map((b) => bookingRow(base, b)).join('')}
        </section>`).join('')}
      ${!next.length ? '<p class="muted center">Nessuna prenotazione in arrivo.</p>' : ''}
      ${past.length ? `
        <details class="card day-card past-box">
          <summary>Già passate (${past.length})</summary>
          ${past.slice().reverse().map((b) => bookingRow(base, b)).join('')}
        </details>` : ''}
    ` : `
      <section class="card empty">
        <div class="empty-icon">🎫</div>
        <h2>Ancora nessuna prenotazione</h2>
        <p>Tocca il pulsante <b>+</b> per aggiungere un volo, un alloggio, un treno o un biglietto. Puoi allegare la foto o il PDF del biglietto e aprirlo anche senza internet.</p>
      </section>`}
    <a class="fab with-tabs" href="${base}/prenotazioni/nuova" aria-label="Aggiungi prenotazione">+</a>`;
  $app.appendChild(tabBar(id, 'prenotazioni'));
}

// ---------- Schermata: dettaglio prenotazione ----------
async function renderBooking(id, bid) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  const b = bookingsOf(trip).find((x) => x.id === bid);
  if (!b) { location.replace(`${base}/prenotazioni`); return; }
  const t = typeOf(b.type);
  const bUrl = `${base}/prenotazioni/${encodeURIComponent(b.id)}`;
  setHeader(t.label, {
    back: `${base}/prenotazioni`,
    action: `<a class="icon-btn" href="${bUrl}/modifica" aria-label="Modifica prenotazione">✏️</a>`,
  });
  const files = (await Promise.all((b.files || []).map(getFile))).filter(Boolean);
  const expense = b.expenseId ? expensesOf(trip).find((e) => e.id === b.expenseId) : null;
  const link = safeLink(b.link);

  $app.innerHTML = `
    <section class="card bk-head">
      <div class="bk-big-icon">${t.icon}</div>
      <div>
        <h2>${esc(b.title)}</h2>
        ${b.provider ? `<div class="muted">${esc(t.provider)}: ${esc(b.provider)}</div>` : ''}
      </div>
    </section>
    ${b.code ? `
      <section class="card code-card">
        <div class="muted">Codice prenotazione</div>
        <div class="code-big" id="code">${esc(b.code)}</div>
        <button class="btn secondary" id="copy">📋 Copia il codice</button>
      </section>` : ''}
    ${files.length ? `
      <section class="card">
        <h2>Biglietti e documenti</h2>
        <div class="thumbs">
          ${files.map((f) => `
            <a class="thumb" href="${bUrl}/file/${encodeURIComponent(f.id)}">
              <img src="${objUrl(f.pages?.[0] || f.blob)}" alt="">
              <span>${f.mime === 'application/pdf' ? 'PDF' : 'Foto'}</span>
            </a>`).join('')}
        </div>
        <p class="muted small">Tocca per aprire a schermo intero. Funziona anche senza internet.</p>
      </section>` : ''}
    <section class="card">
      <div class="info-row"><span class="muted">${t.start}</span><b>${bookingWhen(b, 'start')}</b></div>
      ${b.endDate ? `<div class="info-row"><span class="muted">${t.end.replace(' (facoltativa)', '')}</span><b>${bookingWhen(b, 'end')}</b></div>` : ''}
      ${b.from ? `<div class="info-row"><span class="muted">${t.from}</span><a class="place" href="${mapsLink(b.from)}" target="_blank" rel="noopener">${esc(b.from)} <span>🗺️</span></a></div>` : ''}
      ${b.to ? `<div class="info-row"><span class="muted">${t.to}</span><a class="place" href="${mapsLink(b.to)}" target="_blank" rel="noopener">${esc(b.to)} <span>🗺️</span></a></div>` : ''}
      ${b.price ? `<div class="info-row"><span class="muted">Prezzo pagato</span><b>${money(b.price)}</b></div>` : ''}
      ${b.note ? `<div class="note">${esc(b.note)}</div>` : ''}
    </section>
    ${link ? `<a class="btn secondary block gap" href="${esc(link)}" target="_blank" rel="noopener">🌐 Apri il sito della prenotazione</a>` : ''}
    ${b.price ? (expense
      ? `<p class="muted center">✅ Già segnata nelle spese (${money(expense.amount)})</p>`
      : '<button class="btn secondary block gap" id="to-exp">💶 Aggiungi alle spese</button>') : ''}
    <button class="btn secondary block gap" id="add-file">📎 Allega foto o PDF</button>
    <input type="file" id="file-in" accept="image/*,application/pdf" hidden>
    <button class="btn danger block gap" id="del">🗑️ Elimina prenotazione</button>`;

  const copy = document.getElementById('copy');
  if (copy) copy.onclick = () => copyText(b.code);
  const toExp = document.getElementById('to-exp');
  if (toExp) toExp.onclick = async () => { if (await offerExpense(trip, b, true)) render(); };
  const fileIn = document.getElementById('file-in');
  document.getElementById('add-file').onclick = () => fileIn.click();
  fileIn.onchange = async () => {
    const f = fileIn.files[0];
    fileIn.value = '';
    if (!f) return;
    const prepared = await prepareWithFeedback(f);
    if (!prepared) return;
    const rec = { id: uid(), tripId: id, ...prepared, createdAt: new Date().toISOString() };
    await saveFile(rec);
    b.files = [...(b.files || []), rec.id];
    await saveTrip(trip);
    toast('Allegato salvato');
    render();
  };
  document.getElementById('del').onclick = () => deleteBooking(trip, b);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Codice copiato');
  } catch {
    const el = document.getElementById('code');
    if (el) { const r = document.createRange(); r.selectNodeContents(el); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
    toast('Tieni premuto sul codice per copiarlo');
  }
}

// Mostra "Preparo il file…" mentre riduce la foto o legge il PDF
async function prepareWithFeedback(file) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = '<div class="modal center"><div class="spinner"></div><p>Preparo il file…</p></div>';
  document.body.appendChild(wrap);
  try {
    return await prepareAttachment(file);
  } catch (e) {
    console.error(e);
    wrap.remove();
    await infoBox('File non allegato', e.message || 'Questo file non si riesce ad aprire.');
    return null;
  } finally {
    wrap.remove();
  }
}

async function deleteBooking(trip, b) {
  const ok = await confirmBox(`Eliminare "${b.title}"? Anche gli allegati verranno cancellati.`, 'Elimina', true);
  if (!ok) return;
  const expense = b.expenseId ? expensesOf(trip).find((e) => e.id === b.expenseId) : null;
  if (expense && await confirmBox(`Togliere anche la spesa collegata di ${money(expense.amount)}?`, 'Togli la spesa')) {
    trip.expenses = expensesOf(trip).filter((e) => e !== expense);
  }
  for (const fid of b.files || []) await deleteFile(fid);
  trip.bookings = bookingsOf(trip).filter((x) => x !== b);
  await saveTrip(trip);
  toast('Prenotazione eliminata');
  location.replace(`#/viaggio/${encodeURIComponent(trip.id)}/prenotazioni`);
}

// Propone di segnare il prezzo della prenotazione tra le spese. Restituisce true se l'ha aggiunta.
function offerExpense(trip, b, direct = false) {
  return new Promise((resolve) => {
    const payers = trip.participants;
    let payerId = payers.some((p) => p.id === trip.lastPayerId) ? trip.lastPayerId : payers[0].id;
    const cat = catOf(typeOf(b.type).cat);
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <h2>${direct ? 'Aggiungi alle spese' : 'Aggiungere anche alle spese?'}</h2>
        <p>${money(b.price)} in <b>${cat.icon} ${cat.short || cat.label}</b>, così il totale del viaggio comprende anche questa prenotazione.</p>
        ${payers.length > 1 ? `
          <p class="muted small">Chi ha pagato?</p>
          <div class="chips" id="o-payers">
            ${payers.map((p) => `<button type="button" class="chip ${p.id === payerId ? 'on' : ''}" data-v="${p.id}" style="--c:${p.color}"><span class="dot sm" style="background:${p.color}"></span>${esc(p.name)}</button>`).join('')}
          </div>` : ''}
        <div class="row gap-top">
          <button class="btn secondary" data-a="no">${direct ? 'Annulla' : 'No, grazie'}</button>
          <button class="btn" data-a="ok">Aggiungi</button>
        </div>
      </div>`;
    const box = wrap.querySelector('#o-payers');
    if (box) box.onclick = (e) => {
      const c = e.target.closest('button');
      if (!c) return;
      payerId = c.dataset.v;
      box.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === c));
    };
    wrap.addEventListener('click', async (e) => {
      const a = e.target.dataset.a;
      if (!a && e.target !== wrap) return;
      wrap.remove();
      if (a !== 'ok') { resolve(false); return; }
      const exp = {
        id: uid(), amount: b.price, currency: 'EUR', category: cat.value, payerId,
        date: todayStr(), time: nowTime(), note: b.title.slice(0, 60), bookingId: b.id, createdAt: new Date().toISOString(),
      };
      const before = totalOf(expensesOf(trip));
      trip.expenses = [...expensesOf(trip), exp];
      trip.lastPayerId = payerId;
      b.expenseId = exp.id;
      await saveTrip(trip);
      toast(`Spesa aggiunta: ${money(b.price)}`);
      budgetWarning(trip, before, before + b.price);
      resolve(true);
    });
    document.body.appendChild(wrap);
  });
}

// ---------- Schermata: nuova prenotazione / modifica ----------
async function renderBookingForm(id, bid) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  const list = bookingsOf(trip);
  const existing = bid ? list.find((b) => b.id === bid) : null;
  if (bid && !existing) { location.replace(`${base}/prenotazioni`); return; }
  setHeader(existing ? 'Modifica prenotazione' : 'Nuova prenotazione', { back: existing ? `${base}/prenotazioni/${encodeURIComponent(bid)}` : `${base}/prenotazioni` });

  const d = existing ? { ...existing, price: amountInput(existing.price) } : {
    type: '', title: '', provider: '', from: '', to: '', startDate: trip.startDate, startTime: '',
    endDate: '', endTime: '', code: '', link: '', price: '', note: '',
  };
  // Allegati: quelli già salvati (id) e quelli nuovi (in memoria finché non si salva)
  const kept = (await Promise.all((existing?.files || []).map(getFile))).filter(Boolean);
  const added = [];
  const removed = [];

  function readFields() {
    const v = (k) => { const el = document.getElementById(`b-${k}`); return el ? el.value : d[k]; };
    ['title', 'provider', 'from', 'to', 'startDate', 'startTime', 'endDate', 'endTime', 'code', 'link', 'price', 'note'].forEach((k) => { d[k] = v(k); });
  }

  function draw() {
    const t = d.type ? typeOf(d.type) : null;
    $app.innerHTML = `
      <form class="form" id="bk-form" novalidate>
        <section class="card">
          <h2>Che cosa hai prenotato?</h2>
          <div class="choice-grid four" id="types">
            ${BOOKING_TYPES.map((x) => `<button type="button" class="choice ${x.value === d.type ? 'on' : ''}" data-v="${x.value}"><span>${x.icon}</span>${x.label}</button>`).join('')}
          </div>
        </section>
        ${t ? `
          <section class="card">
            <label>${t.title[0]}<input type="text" id="b-title" value="${esc(d.title)}" placeholder="${esc(t.title[1])}" maxlength="80"></label>
            <label>${t.from}<input type="text" id="b-from" value="${esc(d.from)}" maxlength="120"></label>
            ${t.to ? `<label>${t.to}<input type="text" id="b-to" value="${esc(d.to)}" maxlength="120"></label>` : ''}
            <div class="two">
              <label>${t.start}<input type="date" id="b-startDate" value="${d.startDate}"></label>
              <label>Ora<input type="time" id="b-startTime" value="${d.startTime}"></label>
            </div>
            <div class="two">
              <label>${t.end}<input type="date" id="b-endDate" value="${d.endDate}" min="${d.startDate}"></label>
              <label>Ora<input type="time" id="b-endTime" value="${d.endTime}"></label>
            </div>
          </section>
          <section class="card">
            <label>Codice prenotazione<input type="text" id="b-code" value="${esc(d.code)}" placeholder="es. XK7P2Q" maxlength="40" autocapitalize="characters" autocomplete="off" spellcheck="false"></label>
            <label>Prezzo pagato (facoltativo)
              <div class="amount-wrap small"><input type="text" inputmode="decimal" id="b-price" value="${esc(d.price)}" placeholder="0,00" autocomplete="off"><span>€</span></div>
            </label>
          </section>
          <section class="card">
            <h2>Biglietto o conferma</h2>
            <div class="thumbs" id="thumbs"></div>
            <button type="button" class="btn secondary" id="add-file">📎 Allega foto o PDF</button>
            <input type="file" id="file-in" accept="image/*,application/pdf" hidden>
            <p class="muted small">Puoi fotografare il biglietto o scegliere il PDF della conferma. Le foto vengono ridotte per occupare poco spazio.</p>
          </section>
          <details class="card" ${d.provider || d.link || d.note ? 'open' : ''}>
            <summary>Altri dettagli (facoltativi)</summary>
            <label>${t.provider}<input type="text" id="b-provider" value="${esc(d.provider)}" maxlength="60"></label>
            <label>Sito o link della prenotazione<input type="url" id="b-link" value="${esc(d.link)}" placeholder="https://…" maxlength="500" inputmode="url"></label>
            <label>Note<textarea id="b-note" rows="3" maxlength="500" placeholder="es. bagaglio da stiva incluso, posti 12A-12B">${esc(d.note)}</textarea></label>
          </details>
          <p class="error" id="err" hidden></p>
          ${existing ? '<button type="button" class="btn danger block" id="del">🗑️ Elimina prenotazione</button>' : ''}
        ` : '<p class="muted center">Scegli il tipo per continuare.</p>'}
      </form>
      ${t ? `<div class="bottom-actions"><button class="btn" id="save">${existing ? 'Salva modifiche' : 'Salva prenotazione'}</button></div>` : ''}`;

    document.getElementById('types').onclick = (e) => {
      const btn = e.target.closest('button');
      if (!btn || btn.dataset.v === d.type) return;
      const first = !d.type;
      if (d.type) readFields();
      d.type = btn.dataset.v;
      draw();
      if (first) document.getElementById('b-title').focus();
    };
    if (!t) return;
    drawThumbs();
    const sd = document.getElementById('b-startDate'), ed = document.getElementById('b-endDate');
    sd.onchange = () => { ed.min = sd.value; if (ed.value && ed.value < sd.value) ed.value = ''; };
    const fileIn = document.getElementById('file-in');
    document.getElementById('add-file').onclick = () => fileIn.click();
    fileIn.onchange = async () => {
      const f = fileIn.files[0];
      fileIn.value = '';
      if (!f) return;
      const prepared = await prepareWithFeedback(f);
      if (prepared) { added.push({ id: uid(), ...prepared }); drawThumbs(); }
    };
    document.getElementById('save').onclick = save;
    document.getElementById('bk-form').onsubmit = (e) => { e.preventDefault(); save(); };
    const del = document.getElementById('del');
    if (del) del.onclick = () => deleteBooking(trip, existing);
  }

  function drawThumbs() {
    const box = document.getElementById('thumbs');
    const all = [...kept.map((f) => ({ f, isNew: false })), ...added.map((f) => ({ f, isNew: true }))];
    box.innerHTML = all.map(({ f }) => `
      <div class="thumb">
        <img src="${objUrl(f.pages?.[0] || f.blob)}" alt="">
        <span>${f.mime === 'application/pdf' ? 'PDF' : 'Foto'}</span>
        <button type="button" class="thumb-x" data-id="${f.id}" aria-label="Togli allegato">✕</button>
      </div>`).join('');
    box.hidden = !all.length;
    box.onclick = (e) => {
      const x = e.target.closest('.thumb-x');
      if (!x) return;
      const i = added.findIndex((f) => f.id === x.dataset.id);
      if (i >= 0) added.splice(i, 1);
      const k = kept.findIndex((f) => f.id === x.dataset.id);
      if (k >= 0) removed.push(...kept.splice(k, 1));
      drawThumbs();
    };
  }

  async function save() {
    readFields();
    const err = (msg) => { const el = document.getElementById('err'); el.textContent = msg; el.hidden = false; el.scrollIntoView({ block: 'center' }); };
    const title = d.title.trim();
    if (!title) return err('Scrivi il nome della prenotazione.');
    if (!isDate(d.startDate)) return err(`Scegli la data (${typeOf(d.type).start.toLowerCase()}).`);
    if (d.endDate && d.endDate < d.startDate) return err('La fine non può essere prima dell\'inizio.');
    let price = null;
    if (d.price.trim()) { price = parseAmount(d.price); if (!price) return err('Il prezzo non è valido: scrivi per esempio 120 oppure 89,90.'); }
    const t = typeOf(d.type);
    const rec = {
      type: d.type, title, provider: d.provider.trim(), from: d.from.trim(), to: t.to ? d.to.trim() : '',
      startDate: d.startDate, startTime: isTime(d.startTime) ? d.startTime : '',
      endDate: isDate(d.endDate) ? d.endDate : '', endTime: isDate(d.endDate) && isTime(d.endTime) ? d.endTime : '',
      code: d.code.trim(), link: d.link.trim(), price, note: d.note.trim(),
    };
    const now = new Date().toISOString();
    for (const f of added) await saveFile({ ...f, tripId: id, createdAt: now });
    for (const f of removed) await deleteFile(f.id);
    const files = [...kept.map((f) => f.id), ...added.map((f) => f.id)];
    let booking;
    let priceChanged = false;
    if (existing) {
      priceChanged = existing.price !== price;
      booking = Object.assign(existing, rec, { files });
    } else {
      booking = { id: uid(), ...rec, files, expenseId: null, createdAt: now };
      trip.bookings = [...list, booking];
    }
    // Se la spesa collegata esiste e il prezzo è cambiato, la aggiorna
    const linked = booking.expenseId ? expensesOf(trip).find((e) => e.id === booking.expenseId) : null;
    if (linked && priceChanged && price) linked.amount = price;
    await saveTrip(trip);
    toast(existing ? 'Prenotazione salvata' : 'Prenotazione aggiunta');
    goBackTo(existing ? `${base}/prenotazioni/${encodeURIComponent(booking.id)}` : `${base}/prenotazioni`);
    if (price && !linked) {
      if (await offerExpense(trip, booking)) render();
    } else if (linked && priceChanged && price) {
      toast(`Aggiornata anche la spesa: ${money(price)}`);
    }
  }
  draw();
}

// ---------- Schermata: biglietto a schermo intero ----------
let wakeLock = null;
let viewerOn = false;
function leaveViewer() {
  if (!viewerOn) return;
  viewerOn = false;
  document.body.classList.remove('viewer-mode');
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
}
async function renderViewer(id, bid, fid) {
  const trip = await getTrip(id);
  const base = `#/viaggio/${encodeURIComponent(id)}/prenotazioni/${encodeURIComponent(bid)}`;
  const b = trip && bookingsOf(trip).find((x) => x.id === bid);
  const f = b && (b.files || []).includes(fid) ? await getFile(fid) : null;
  if (!f) { location.replace(base); return; }
  viewerOn = true;
  document.body.classList.add('viewer-mode');
  const imgs = f.pages?.length ? f.pages : [f.blob];
  const isPdf = f.mime === 'application/pdf';
  $app.innerHTML = `
    <div class="viewer" id="viewer">
      <div class="viewer-bar">
        <button class="icon-btn" id="v-close" aria-label="Chiudi">✕</button>
        <span class="viewer-title">${esc(b.title)}</span>
        ${b.code ? `<button class="code-chip big" id="v-code">${esc(b.code)}</button>` : ''}
      </div>
      <div class="viewer-pages" id="v-pages">
        ${imgs.map((blob) => `<img src="${objUrl(blob)}" alt="Biglietto">`).join('')}
      </div>
      <div class="viewer-hint">Tocca per ingrandire${isPdf ? ' · <button class="linklike" id="v-pdf">Apri il PDF originale</button>' : ''}</div>
      ${isPdf && f.totalPages > imgs.length ? `<p class="viewer-hint">Mostrate le prime ${imgs.length} pagine su ${f.totalPages}.</p>` : ''}
    </div>`;
  document.getElementById('v-close').onclick = () => goBackTo(base);
  const pages = document.getElementById('v-pages');
  pages.onclick = (e) => { if (e.target.tagName === 'IMG') pages.classList.toggle('zoomed'); };
  const code = document.getElementById('v-code');
  if (code) code.onclick = () => copyText(b.code);
  const pdf = document.getElementById('v-pdf');
  if (pdf) pdf.onclick = () => window.open(objUrl(f.blob), '_blank');
  // Lo schermo resta acceso mentre si mostra il biglietto
  try { if (navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch { /* non disponibile */ }
}
document.addEventListener('visibilitychange', async () => {
  if (viewerOn && document.visibilityState === 'visible' && navigator.wakeLock && (!wakeLock || wakeLock.released)) {
    try { wakeLock = await navigator.wakeLock.request('screen'); } catch { /* niente */ }
  }
});

function budgetWarning(trip, before, after) {
  if (!trip.budget) return;
  if (before <= trip.budget && after > trip.budget) {
    infoBox('Budget superato', `Avete speso ${money(after)}, cioè ${money(after - trip.budget)} oltre il budget di ${money(trip.budget)}.`);
  } else if (before < trip.budget * 0.8 && after >= trip.budget * 0.8 && after <= trip.budget) {
    infoBox('Attenzione al budget', `Avete già usato l'${Math.round((after / trip.budget) * 100)}% del budget. Restano ${money(trip.budget - after)}.`);
  }
}

// Torna alla schermata precedente se ci siamo arrivati dall'app, altrimenti va alla pagina indicata
let navigatedInApp = false;
function goBackTo(target) {
  if (navigatedInApp) history.back();
  else location.replace(target);
}

// ---------- Schermata: modifica viaggio ----------
async function renderEdit(id) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  setHeader('Impostazioni viaggio', { back: `#/viaggio/${encodeURIComponent(id)}` });
  const people = trip.participants.map((p) => ({ ...p }));

  $app.innerHTML = `
    <form class="card form" id="edit" novalidate>
      <h2>Dati del viaggio</h2>
      <label>Nome del viaggio<input type="text" id="f-name" value="${esc(trip.name)}" maxlength="60"></label>
      <label>Destinazione<input type="text" id="f-dest" value="${esc(trip.destination)}" maxlength="80"></label>
      <label>Data di andata<input type="date" id="f-start" value="${trip.startDate}"></label>
      <label>Data di ritorno<input type="date" id="f-end" value="${trip.endDate}" min="${trip.startDate}"></label>
      <h2>Chi viaggia</h2>
      <div id="people"></div>
      <p class="error" id="err" hidden></p>
      <button class="btn" type="submit">Salva modifiche</button>
    </form>
    <section class="card">
      <h2>✨ Preferenze (questionario)</h2>
      ${X.summary(trip).length ? `<div class="pref-sum">${X.summary(trip).map(([k, v]) => `<div class="info-row"><span class="muted">${k}</span><b>${esc(v)}</b></div>`).join('')}</div>`
        : '<p class="muted">Non avete ancora risposto. Bastano 2-3 minuti e i suggerimenti di Esplora seguono i vostri gusti.</p>'}
      <a class="btn secondary block gap-top" href="#/viaggio/${encodeURIComponent(id)}/questionario/1">${X.prefsOf(trip).done ? '✏️ Modifica le risposte' : '▶️ Rispondi al questionario'}</a>
    </section>
    <a class="card nudge-card" href="#/viaggio/${encodeURIComponent(id)}/offline">
      <span class="nudge-icon">📴</span>
      <div><b>Pronto per l'offline</b><div class="muted small">${O.getInfo(id) ? 'Mappa della zona salvata ✓' : 'Salva la mappa della zona per vederla senza internet'}</div></div>
    </a>
    <section class="card">
      <h2>Backup di questo viaggio</h2>
      <p class="muted">Salva solo questo viaggio in un file.</p>
      <button class="btn secondary" id="export-one">⬇️ Esporta questo viaggio</button>
    </section>
    <section class="card">
      <h2>Zona pericolosa</h2>
      <button class="btn danger" id="delete">🗑️ Elimina viaggio</button>
    </section>`;

  participantsEditor(document.getElementById('people'), people);
  const s = document.getElementById('f-start'), en = document.getElementById('f-end');
  // Se sposti l'andata, il ritorno si sposta degli stessi giorni (la durata del viaggio resta uguale)
  let prevStart = s.value;
  s.onchange = () => {
    if (isDate(prevStart) && isDate(s.value) && isDate(en.value)) en.value = addDays(en.value, daysBetween(prevStart, s.value));
    prevStart = s.value;
    en.min = s.value;
  };

  document.getElementById('edit').onsubmit = async (e) => {
    e.preventDefault();
    const err = (msg) => { const el = document.getElementById('err'); el.textContent = msg; el.hidden = false; };
    const name = document.getElementById('f-name').value.trim();
    const clean = cleanParticipants(people);
    if (!name) return err('Scrivi un nome per il viaggio.');
    if (!s.value || !en.value) return err('Scegli la data di andata e quella di ritorno.');
    if (en.value < s.value) return err('Il ritorno non può essere prima dell\'andata.');
    if (!clean.length) return err('Serve almeno una persona con il nome.');
    const keep = new Set(clean.map((p) => p.id));
    const orphan = expensesOf(trip).filter((x) => !keep.has(x.payerId) && trip.participants.some((p) => p.id === x.payerId));
    if (orphan.length) {
      const names = [...new Set(orphan.map((x) => trip.participants.find((p) => p.id === x.payerId).name))].join(', ');
      const ok = await confirmBox(`Hai tolto ${names}, che ha pagato ${orphan.length === 1 ? '1 spesa' : `${orphan.length} spese`}. Le spese restano nel totale, ma senza nome. Continuare?`, 'Salva');
      if (!ok) return;
    }
    const newDays = daysBetween(s.value, en.value) + 1;
    const lost = stopsOf(trip).filter((x) => x.day > newDays && x.day <= tripDays(trip)).length;
    if (lost) {
      const ok = await confirmBox(`Con le nuove date il viaggio dura ${newDays} ${newDays === 1 ? 'giorno' : 'giorni'}: ${lost === 1 ? '1 tappa resta' : `${lost} tappe restano`} fuori dal viaggio. Le troverai nell'Itinerario sotto "Fuori date", da spostare in un altro giorno. Continuare?`, 'Salva');
      if (!ok) return;
    }
    const destination = document.getElementById('f-dest').value.trim();
    if (destination !== (trip.destination || '')) delete trip.geo; // la mappa ricalcola dove centrarsi
    Object.assign(trip, { name, destination, startDate: s.value, endDate: en.value, participants: clean });
    await saveTrip(trip);
    toast('Modifiche salvate');
    goBackTo(`#/viaggio/${encodeURIComponent(id)}`);
  };
  document.getElementById('export-one').onclick = () => exportOne(trip);
  document.getElementById('delete').onclick = async () => {
    const ok = await confirmBox(`Eliminare "${trip.name}"? Non si può annullare (a meno che tu non abbia un backup).`, 'Elimina', true);
    if (!ok) return;
    await deleteTrip(id);
    O.removeMap(id).catch(() => {});
    toast('Viaggio eliminato');
    location.replace('#/');
  };
}

// ---------- Questionario (tappa 7) ----------
// Una domanda per pagina; le risposte si salvano subito, così si può chiudere e riprendere quando si vuole
async function saveAnswer(id, change) {
  const fresh = await getTrip(id);
  if (!fresh) return null;
  fresh.prefs = { ...X.prefsOf(fresh) };
  change(fresh, fresh.prefs);
  fresh.prefs.updatedAt = new Date().toISOString();
  await saveTrip(fresh);
  return fresh;
}

async function renderQuiz(id, stepParam) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  const go = (s) => location.replace(`${base}/questionario/${s}`);
  setHeader('Questionario', { back: base });

  if (stepParam === 'inizio') {
    $app.innerHTML = `
      <section class="card quiz-intro">
        <div class="quiz-big">🧭</div>
        <h2>Viaggio creato! Due minuti per noi?</h2>
        <p class="muted">9 domande veloci sul vostro modo di viaggiare: bastano dei tocchi. Servono per suggerirvi i luoghi giusti nella scheda <b>Esplora</b>.</p>
        <p class="muted small">Puoi saltare qualsiasi domanda e cambiare le risposte quando vuoi da ⚙️ Impostazioni viaggio.</p>
      </section>
      <div class="bottom-actions">
        <button class="btn secondary" id="later">Più tardi</button>
        <button class="btn" id="go">Iniziamo</button>
      </div>`;
    document.getElementById('later').onclick = () => location.replace(base);
    document.getElementById('go').onclick = () => go(1);
    return;
  }

  if (stepParam === 'fine') {
    const sum = X.summary(trip);
    $app.innerHTML = `
      <section class="card quiz-intro">
        <div class="quiz-big">🎉</div>
        <h2>Fatto, grazie!</h2>
        <p class="muted">Adesso i suggerimenti di Esplora seguono le vostre risposte.</p>
        ${sum.length ? `<div class="pref-sum">${sum.map(([k, v]) => `<div class="info-row"><span class="muted">${k}</span><b>${esc(v)}</b></div>`).join('')}</div>` : ''}
      </section>
      <div class="bottom-actions">
        <button class="btn secondary" id="home">Torna al viaggio</button>
        <button class="btn" id="xp">🧭 Vai a Esplora</button>
      </div>`;
    document.getElementById('home').onclick = () => location.replace(base);
    document.getElementById('xp').onclick = () => location.replace(`${base}/esplora`);
    return;
  }

  let n = parseInt(stepParam, 10);
  if (!(n >= 1 && n <= X.TOTAL)) n = 1;
  const q = X.QUESTIONS[n - 1];
  const prefs = X.prefsOf(trip);
  const next = () => (n < X.TOTAL ? go(n + 1) : finish());
  const finish = async () => { await saveAnswer(id, (t, p) => { p.done = true; }); go('fine'); };

  // Valore attuale della risposta
  let value;
  if (q.key === 'move') value = trip.travelMode || '';
  else if (q.options) value = q.multi ? [...(prefs[q.key] || [])] : prefs[q.key] || '';
  const people = trip.participants.map((p) => ({ ...p }));

  const optHtml = (o) => {
    const on = q.multi ? value.includes(o.value) : value === o.value;
    return `<button type="button" class="q-opt ${on ? 'on' : ''}" data-v="${o.value}">
      <span class="q-icon">${o.icon}</span><span class="q-text"><b>${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span>
      ${q.multi ? `<span class="q-check">${on ? '✓' : ''}</span>` : ''}</button>`;
  };
  const answered = () => (q.key === 'people' || q.key === 'budget' ? true : q.multi ? value.length > 0 : !!value);

  $app.innerHTML = `
    <div class="steps quiz-steps">${X.QUESTIONS.map((x) => `<span class="${x.n <= n ? 'on' : ''}"></span>`).join('')}</div>
    <p class="step-label">Domanda ${n} di ${X.TOTAL}</p>
    <section class="card form quiz-card">
      <h2 class="quiz-title">${esc(q.title)}</h2>
      ${q.hint ? `<p class="muted">${esc(q.hint)}</p>` : ''}
      ${q.options ? `<div class="q-list" id="opts">${q.options.map(optHtml).join('')}</div>` : ''}
      ${q.key === 'people' ? '<div id="people"></div>' : ''}
      ${q.key === 'budget' ? `
        <label class="amount-label">Budget in euro
          <div class="amount-wrap"><input type="text" inputmode="decimal" id="q-budget" value="${amountInput(trip.budget)}" placeholder="es. 2000"><span>€</span></div>
        </label>
        <p class="muted small">Lascia vuoto se non volete un budget.</p>` : ''}
      <p class="error" id="err" hidden></p>
    </section>
    <div class="bottom-actions">
      ${n > 1 ? '<button class="btn secondary" id="prev">Indietro</button>' : ''}
      <button class="btn ${answered() ? '' : 'secondary'}" id="next">${answered() ? (n < X.TOTAL ? 'Avanti' : 'Fine') : 'Salta'}</button>
    </div>`;

  const nextBtn = document.getElementById('next');
  const refreshNext = () => {
    nextBtn.textContent = answered() ? (n < X.TOTAL ? 'Avanti' : 'Fine') : 'Salta';
    nextBtn.classList.toggle('secondary', !answered());
  };
  const err = (msg) => { const e = document.getElementById('err'); e.textContent = msg; e.hidden = false; };
  const prev = document.getElementById('prev');
  if (prev) prev.onclick = () => go(n - 1);
  if (q.key === 'people') participantsEditor(document.getElementById('people'), people);

  const saveCurrent = async () => {
    if (q.key === 'move') {
      if (value) await saveAnswer(id, (t) => { t.travelMode = value; });
    } else if (q.options) {
      await saveAnswer(id, (t, p) => { if (q.multi ? value.length : value) p[q.key] = value; else delete p[q.key]; });
    }
  };

  const opts = document.getElementById('opts');
  if (opts) opts.onclick = async (e) => {
    const b = e.target.closest('.q-opt');
    if (!b) return;
    const v = b.dataset.v;
    if (q.multi) {
      if (value.includes(v)) value = value.filter((x) => x !== v);
      else if (v === 'none') value = ['none']; // "Nessuna" toglie le altre
      else {
        value = value.filter((x) => x !== 'none');
        if (value.length >= q.multi) { toast(`Al massimo ${q.multi}: togline una per sceglierne un'altra`); return; }
        value.push(v);
      }
      opts.innerHTML = q.options.map(optHtml).join('');
      refreshNext();
      await saveCurrent();
      return;
    }
    // Una sola risposta: si salva e si passa subito alla domanda dopo
    value = v;
    opts.querySelectorAll('.q-opt').forEach((x) => x.classList.toggle('on', x === b));
    await saveCurrent();
    setTimeout(next, 180);
  };

  nextBtn.onclick = async () => {
    if (q.key === 'people') {
      const clean = cleanParticipants(people);
      if (!clean.length) return err('Serve almeno una persona con il nome.');
      const keep = new Set(clean.map((p) => p.id));
      const orphan = expensesOf(trip).filter((x) => !keep.has(x.payerId) && trip.participants.some((p) => p.id === x.payerId));
      if (orphan.length && !await confirmBox(`Hai tolto una persona che ha pagato ${orphan.length === 1 ? '1 spesa' : `${orphan.length} spese`}. Le spese restano nel totale, ma senza nome. Continuare?`, 'Continua')) return;
      await saveAnswer(id, (t) => { t.participants = clean; });
    }
    if (q.key === 'budget') {
      const txt = document.getElementById('q-budget').value.trim();
      const cents = txt ? parseAmount(txt) : null;
      if (txt && !cents) return err('Scrivi un importo, per esempio 1500, oppure lascia vuoto.');
      await saveAnswer(id, (t) => { t.budget = cents || null; });
    }
    next();
  };
}

// ---------- Scheda: Esplora (tappa 7) ----------
const XP_CAT = 'valigia.exploreCat';
const XP_VIEW = 'valigia.exploreView';
const XP_CACHE = 'valigia.explore.';
const wishOf = (trip) => (Array.isArray(trip.wishlist) ? trip.wishlist : []);
const wishKey = (p) => p.placeId || `${p.name.toLowerCase()}|${(+p.lat).toFixed(4)}|${(+p.lon).toFixed(4)}`;
const isWished = (trip, p) => wishOf(trip).some((w) => wishKey(w) === wishKey(p));
// Il giorno in cui un luogo è già nell'itinerario (stesso nome, a meno di 150 m), altrimenti 0
const plannedDay = (trip, p) => (stopsOf(trip).find((x) => x.name === p.name.slice(0, 80) && M.hasCoords(x) && M.metersBetween(x, p) < 150) || {}).day || 0;
const walkMin = (m) => Math.max(1, Math.round((m * 1.25) / 75)); // a piedi, con le curve delle strade

// Risultati ricordati per un giorno: tornare in Esplora non consuma crediti
function cacheGet(key) {
  try {
    const v = JSON.parse(localStorage.getItem(XP_CACHE + key) || 'null');
    return v && Date.now() - v.t < 86400000 ? v.list : null;
  } catch { return null; }
}
function cachePut(key, list) {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(XP_CACHE)).forEach((k) => {
      try { if (Date.now() - JSON.parse(localStorage.getItem(k)).t > 86400000) localStorage.removeItem(k); } catch { localStorage.removeItem(k); }
    });
    localStorage.setItem(XP_CACHE + key, JSON.stringify({ t: Date.now(), list }));
  } catch { /* memoria piena: pazienza */ }
}

// Posizione dell'alloggio (cercata dall'indirizzo una volta sola, come sulla mappa)
async function hotelSpot(trip, b) {
  if (M.hasCoords(b)) return b;
  const q = b.from || [b.title, trip.destination].filter(Boolean).join(', ');
  if (!q || b.geoQ === q || !M.hasKey()) return null;
  try {
    const r = await M.geocode(q, await tripCenter(trip));
    const ok = r && !(!b.from && COARSE.has(r.type));
    const fresh = await getTrip(trip.id);
    const fb = fresh && bookingsOf(fresh).find((x) => x.id === b.id);
    for (const x of [b, fb].filter(Boolean)) { x.geoQ = q; if (ok) { x.lat = r.lat; x.lon = r.lon; } }
    if (fb) await saveTrip(fresh);
    return ok ? b : null;
  } catch { return null; }
}

// Le zone in cui cercare: centro della destinazione, alloggi, tappe, dove sono adesso
function zoneKey(id) { return `valigia.exploreZone.${id}`; }
function savedZone(id) { try { return JSON.parse(localStorage.getItem(zoneKey(id)) || 'null'); } catch { return null; } }
async function resolveZone(trip, z) {
  const hotels = bookingsOf(trip).filter((b) => b.type === 'alloggio');
  const st = tripStatus(trip);
  if (z && z.kind === 'me') {
    const pos = await M.myPosition();
    return { ...pos, kind: 'me', label: 'Vicino a me', near: 'a te', day: st.kind === 'now' ? st.day : null };
  }
  if (z && z.kind === 'stop') {
    const s = stopsOf(trip).find((x) => x.id === z.id && M.hasCoords(x));
    if (s) return { lat: s.lat, lon: s.lon, kind: 'stop', id: s.id, label: `Vicino a: ${s.name}`, near: 'alla tappa', day: s.day };
  }
  if (z && z.kind === 'hotel') {
    const b = hotels.find((x) => x.id === z.id);
    const spot = b && await hotelSpot(trip, b);
    if (spot) return { lat: spot.lat, lon: spot.lon, kind: 'hotel', id: b.id, label: `Vicino all'alloggio: ${b.title}`, near: 'all\'alloggio', day: st.kind === 'now' ? st.day : null };
  }
  if (!z) {
    // Prima volta: l'alloggio di oggi (o il primo), altrimenti il centro della destinazione
    const date = st.kind === 'now' ? todayStr() : trip.startDate;
    const sorted = hotels.slice().sort((a, b) => ((a.startDate <= date && bookingEnd(a) >= date) ? -1 : 0) - ((b.startDate <= date && bookingEnd(b) >= date) ? -1 : 0));
    for (const b of sorted) {
      const spot = await hotelSpot(trip, b);
      if (spot) return { lat: spot.lat, lon: spot.lon, kind: 'hotel', id: b.id, label: `Vicino all'alloggio: ${b.title}`, near: 'all\'alloggio', day: st.kind === 'now' ? st.day : null };
    }
  }
  const c = await tripCenter(trip);
  if (!c) return null;
  return { lat: c.lat, lon: c.lon, kind: 'dest', label: trip.destination ? `Centro di ${trip.destination}` : 'Centro del viaggio', near: 'al centro', day: st.kind === 'now' ? st.day : null };
}

function zoneDialog(trip) {
  return new Promise((resolve) => {
    const hotels = bookingsOf(trip).filter((b) => b.type === 'alloggio');
    const total = tripDays(trip);
    const stops = stopsOf(trip).filter((x) => M.hasCoords(x) && x.day >= 1 && x.day <= total);
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `
      <div class="modal zone-modal" role="dialog" aria-modal="true">
        <h2>Dove cerco?</h2>
        <div class="zone-list">
          <button class="zone-item" data-k="me">📍 <b>Vicino a me</b><small>serve la posizione del telefono</small></button>
          ${hotels.map((b) => `<button class="zone-item" data-k="hotel" data-id="${esc(b.id)}">🏨 <b>${esc(b.title)}</b><small>il vostro alloggio</small></button>`).join('')}
          <button class="zone-item" data-k="dest">🗺️ <b>${trip.destination ? `Centro di ${esc(trip.destination)}` : 'Centro del viaggio'}</b><small>la destinazione</small></button>
          ${stops.length ? `<p class="muted small zone-sep">Vicino a una tappa</p>${stops.map((x) => `<button class="zone-item" data-k="stop" data-id="${esc(x.id)}">${kindOf(x.kind).icon} <b>${esc(x.name)}</b><small>giorno ${x.day}</small></button>`).join('')}` : ''}
        </div>
        <button class="btn secondary gap-top" data-a="no">Annulla</button>
      </div>`;
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('.zone-item');
      if (b) { wrap.remove(); resolve({ kind: b.dataset.k, id: b.dataset.id || '' }); return; }
      if (e.target === wrap || e.target.dataset.a === 'no') { wrap.remove(); resolve(null); }
    });
    document.body.appendChild(wrap);
  });
}

// Aggiunge un luogo a un giorno dell'itinerario (con un tocco: si sceglie solo il giorno)
async function addPlaceToDay(trip, p, kind, presetDay = null) {
  const st = tripStatus(trip);
  const n = presetDay || await pickDayDialog(trip, st.kind === 'now' ? st.day : null, `Aggiungi "${p.name.slice(0, 40)}" al giorno…`);
  if (!n) return null;
  const fresh = await getTrip(trip.id);
  if (!fresh) return null;
  const first = !stopsOfDay(fresh, n).length && X.startOf(fresh);
  const stop = {
    id: uid(), name: p.name.slice(0, 80), day: n, time: first ? first.time : '', duration: null, kind,
    address: (p.address || '').slice(0, 160), note: '', done: false, createdAt: new Date().toISOString(), lat: p.lat, lon: p.lon,
  };
  placeStop(fresh, stop);
  // Ora è nell'itinerario: lo tolgo da "Da vedere"
  fresh.wishlist = wishOf(fresh).filter((w) => wishKey(w) !== wishKey(p));
  await saveTrip(fresh);
  Object.assign(trip, { stops: fresh.stops, wishlist: fresh.wishlist });
  toast(`Aggiunto al giorno ${n}${first ? ` alle ${first.time}` : ''}`);
  return n;
}

async function toggleWish(trip, p, cat) {
  const fresh = await getTrip(trip.id);
  if (!fresh) return false;
  const list = wishOf(fresh);
  const on = list.some((w) => wishKey(w) === wishKey(p));
  fresh.wishlist = on ? list.filter((w) => wishKey(w) !== wishKey(p)) : [...list, {
    id: uid(), placeId: p.placeId || '', name: p.name.slice(0, 80), address: (p.address || '').slice(0, 160), lat: p.lat, lon: p.lon,
    kind: X.stopKind(p, cat), icon: X.placeIcon(p, cat), why: (p.reasons || [])[0] || '', addedAt: new Date().toISOString(),
  }];
  await saveTrip(fresh);
  trip.wishlist = fresh.wishlist;
  toast(on ? 'Tolto da "Da vedere"' : 'Salvato in "Da vedere" ⭐');
  return !on;
}

// Dettaglio di un luogo: indirizzo, perché ve lo suggeriamo, orari, e i pulsanti
function placeSheet(trip, p, cat, onChange) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap sheet-bottom';
  const icon = p.icon || X.placeIcon(p, cat);
  const draw = () => {
    const lines = M.hoursLines(p.hours);
    const web = safeLink(p.website);
    const tel = String(p.phone || '').split(/[;,]/)[0].trim();
    wrap.innerHTML = `
      <div class="modal place-modal" role="dialog" aria-modal="true">
        <button class="panel-close" data-a="x" aria-label="Chiudi">✕</button>
        <div class="panel-title">${icon} ${esc(p.name)}</div>
        ${p.address ? `<div class="muted small">${esc(p.address)}</div>` : ''}
        ${p.distance != null ? `<div class="muted small">a ${M.distLabel(p.distance)} · circa ${walkMin(p.distance)} min a piedi</div>` : ''}
        ${(p.reasons || []).length ? `<div class="why-list">${p.reasons.map((r) => `<span class="why">✨ ${esc(r)}</span>`).join('')}</div>` : p.why ? `<div class="why-list"><span class="why">✨ ${esc(p.why)}</span></div>` : ''}
        <div id="pinfo">
          ${lines.length ? `<div class="place-hours"><b>🕒 Orari</b>${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : ''}
          ${web ? `<div class="small gap-top">🌐 <a class="link" href="${esc(web)}" target="_blank" rel="noopener">${esc(web.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').slice(0, 40))}</a></div>` : ''}
          ${tel ? `<div class="small">📞 <a class="link" href="tel:${esc(tel.replace(/[^\d+]/g, ''))}">${esc(tel)}</a></div>` : ''}
          ${!lines.length && !web && !tel ? `<p class="muted small gap-top">${p.placeId && !p.detailsTried ? 'Cerco orari e sito…' : 'Orari e sito non conosciuti: guarda su Google Maps.'}</p>` : ''}
        </div>
        <div class="row gap-top">
          <button class="btn" data-a="add">📍 Aggiungi a un giorno</button>
          <button class="btn secondary" data-a="wish">${isWished(trip, p) ? '★ Salvato' : '☆ Da vedere'}</button>
        </div>
        <div class="row gap-top">
          <a class="btn secondary" href="${directionsLink(`${p.lat},${p.lon}`, trip)}" target="_blank" rel="noopener">${modeOf(trip).icon} Portami qui</a>
          <a class="btn secondary" href="${mapsLink([p.name, p.address].filter(Boolean).join(', '))}" target="_blank" rel="noopener">🌐 Google Maps</a>
        </div>
        <div class="powered">Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a></div>
      </div>`;
  };
  draw();
  if (!p.hours && !p.website && !p.phone && p.placeId && !p.detailsTried) {
    p.detailsTried = true;
    M.placeDetails(p.placeId).then((d) => { if (d) Object.assign(p, { hours: d.hours, website: d.website, phone: d.phone }); })
      .catch(() => {}).finally(() => { if (wrap.isConnected) draw(); });
  }
  wrap.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (e.target === wrap || a === 'x') { wrap.remove(); return; }
    if (a === 'wish') { await toggleWish(trip, p, cat); draw(); onChange && onChange(); }
    if (a === 'add') {
      wrap.remove();
      if (await addPlaceToDay(trip, p, p.kind || X.stopKind(p, cat))) onChange && onChange();
    }
  });
  document.body.appendChild(wrap);
}

async function renderExplore(id) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  tripHeader(trip);
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  const prefs = X.prefsOf(trip);
  const order = X.exploreOrder(trip);
  let catV = localStorage.getItem(XP_CAT);
  if (catV !== 'wish' && !X.exploreOf(catV)) catV = order[0].value;
  let view = localStorage.getItem(XP_VIEW) === 'map' ? 'map' : 'list';
  let diet = X.defaultDiet(trip);
  let shown = 15;
  let results = [];
  let zone = null;

  $app.innerHTML = `
    ${prefs.done ? '' : `
      <a class="card quiz-cta" href="${base}/questionario/1">
        <b>✨ Suggerimenti su misura</b>
        <span class="muted small">Rispondi a 9 domande veloci (2-3 minuti) e i luoghi qui sotto si ordinano secondo i vostri gusti.</span>
      </a>`}
    <div class="xp-cats" id="cats">
      ${order.map((c) => `<button type="button" class="xp-cat ${c.value === catV ? 'on' : ''}" data-c="${c.value}"><span>${c.icon}</span>${esc(c.label)}</button>`).join('')}
      <button type="button" class="xp-cat wish ${catV === 'wish' ? 'on' : ''}" data-c="wish"><span>⭐</span>Da vedere <i id="wish-n">${wishOf(trip).length || ''}</i></button>
    </div>
    <div id="xp-body"></div>`;
  $app.appendChild(fabMenu(id));
  $app.appendChild(tabBar(id, 'esplora'));
  const body = document.getElementById('xp-body');
  const updWishN = () => { const w = document.getElementById('wish-n'); if (w) w.textContent = wishOf(trip).length || ''; };

  document.getElementById('cats').onclick = (e) => {
    const b = e.target.closest('.xp-cat');
    if (!b || b.dataset.c === catV) return;
    catV = b.dataset.c;
    localStorage.setItem(XP_CAT, catV);
    document.querySelectorAll('.xp-cat').forEach((x) => x.classList.toggle('on', x === b));
    shown = 15;
    show();
  };

  // ⭐ Da vedere: i luoghi salvati, da mettere in un giorno quando volete
  const showWish = () => {
    const list = wishOf(trip);
    body.innerHTML = `
      <section class="card">
        <h2>⭐ Da vedere</h2>
        ${list.length ? `<p class="muted small">I luoghi che avete salvato. Toccate <b>+ Giorno</b> per metterli nell'itinerario.</p>
          <div class="xp-list">${list.map((w, i) => `
            <div class="xp-item" data-i="${i}">
              <button class="xp-main" data-a="open"><span class="xp-icon">${w.icon || '📍'}</span>
                <span class="xp-text"><b>${esc(w.name)}</b>${w.address ? `<small class="muted">${esc(w.address)}</small>` : ''}${w.why ? `<small class="why-inline">✨ ${esc(w.why)}</small>` : ''}</span></button>
              <div class="xp-actions"><button class="xp-btn" data-a="add">+ Giorno</button><button class="xp-btn ghost" data-a="del" aria-label="Togli">✕</button></div>
            </div>`).join('')}</div>`
        : '<p class="muted">Ancora niente. Quando un luogo vi incuriosisce, toccate ☆ per salvarlo qui e decidere dopo in che giorno andarci.</p>'}
      </section>`;
    body.querySelectorAll('.xp-item').forEach((row) => {
      const w = list[+row.dataset.i];
      row.onclick = async (e) => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'open') placeSheet(trip, w, null, () => { updWishN(); showWish(); });
        if (a === 'add' && await addPlaceToDay(trip, w, w.kind || 'visita')) { updWishN(); showWish(); }
        if (a === 'del') { await toggleWish(trip, w, null); updWishN(); showWish(); }
      };
    });
  };

  const itemHtml = (p, i, cat) => `
    <div class="xp-item" data-i="${i}">
      <button class="xp-main" data-a="open"><span class="xp-icon">${X.placeIcon(p, cat)}</span>
        <span class="xp-text"><b>${esc(p.name)}</b>
          <small class="muted">${M.distLabel(p.distance)} · ${walkMin(p.distance)} min a piedi${p.line2 ? ` · ${esc(p.line2.split(',')[0])}` : ''}</small>
          ${p.reasons.length ? `<small class="why-inline">✨ ${esc(p.reasons.join(' · '))}</small>` : ''}</span></button>
      <div class="xp-actions">
        ${plannedDay(trip, p) ? `<button class="xp-btn done" data-a="add" aria-label="Già nell'itinerario">✓ G${plannedDay(trip, p)}</button>` : '<button class="xp-btn" data-a="add" aria-label="Aggiungi a un giorno">+ Giorno</button>'}
        <button class="xp-btn ghost ${isWished(trip, p) ? 'on' : ''}" data-a="wish" aria-label="Da vedere">${isWished(trip, p) ? '★' : '☆'}</button>
      </div>
    </div>`;

  const drawResults = (cat) => {
    const box = document.getElementById('xp-results');
    if (!box) return;
    if (!results.length) {
      box.innerHTML = `<p class="muted">Nessun luogo trovato qui intorno${diet ? ' con questo filtro' : ''}. ${diet ? 'Prova a togliere il filtro, oppure ' : 'Prova a '}cambiare zona.</p>`;
      return;
    }
    if (view === 'map') {
      box.innerHTML = '<div class="xp-map" id="xp-map"></div><p class="muted small center">Tocca un segnaposto per i dettagli. In cima all\'elenco ci sono i più adatti a voi.</p>';
      drawMap(cat);
      return;
    }
    box.innerHTML = `
      <div class="xp-list">${results.slice(0, shown).map((p, i) => itemHtml(p, i, cat)).join('')}</div>
      ${results.length > shown ? `<button class="btn secondary block gap-top" id="more">Mostra altri ${Math.min(15, results.length - shown)}</button>` : ''}`;
    box.querySelectorAll('.xp-item').forEach((row) => {
      const p = results[+row.dataset.i];
      row.onclick = async (e) => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'open') placeSheet(trip, p, cat, () => { updWishN(); drawResults(cat); });
        if (a === 'add' && await addPlaceToDay(trip, p, X.stopKind(p, cat))) drawResults(cat);
        if (a === 'wish') { await toggleWish(trip, p, cat); updWishN(); drawResults(cat); }
      };
    });
    const more = document.getElementById('more');
    if (more) more.onclick = () => { shown += 15; drawResults(cat); };
  };

  const drawMap = async (cat) => {
    const el = document.getElementById('xp-map');
    const map = await safeMap(el, { center: zone, zoom: 14 });
    if (!map) return;
    if (zone.kind === 'me') M.addMeDot(map, zone);
    else M.addPin(map, zone, zone.kind === 'hotel' ? '🏨' : zone.kind === 'stop' ? '📍' : '⭐', { small: true, color: '#7c3aed' });
    const top = results.slice(0, 30);
    top.forEach((p, i) => M.addPin(map, p, i < 9 ? String(i + 1) : X.placeIcon(p, cat), { small: i >= 9, color: i < 9 ? '#f97316' : '#94a3b8', onClick: () => placeSheet(trip, p, cat, updWishN) }));
    M.fitTo(map, [zone, ...top.slice(0, 15)], { padding: 40, maxZoom: 16 });
  };

  const show = async () => {
    M.closeMaps();
    if (catV === 'wish') { showWish(); return; }
    const cat = X.exploreOf(catV);
    if (!M.hasKey()) {
      body.innerHTML = '<section class="card"><p>Per suggerirvi i luoghi serve la chiave gratuita di Geoapify (una volta sola).</p><a class="btn block" href="#/impostazioni">Aggiungi la chiave</a></section>';
      return;
    }
    body.innerHTML = `
      <section class="card xp-head">
        <div class="zone-row"><span class="small" id="zone-lbl">📍 Cerco la zona…</span><button class="link-more as-btn" id="zone-btn">Cambia</button></div>
        ${cat.value === 'food' ? `
          <div class="chips xp-diets" id="diets">
            <button class="chip small-chip ${diet ? '' : 'on'}" data-d="">Tutti</button>
            ${X.DIETS.map((d) => `<button class="chip small-chip ${diet === d.value ? 'on' : ''}" data-d="${d.value}">${d.label}</button>`).join('')}
          </div>
          ${diet ? '<p class="muted small">Attenzione: i dati gratuiti indicano vegetariano, vegano e senza glutine solo per una parte dei locali. Altri posti adatti potrebbero non comparire.</p>' : ''}` : ''}
        <div class="seg gap-top" id="view">
          <button class="seg-btn ${view === 'list' ? 'on' : ''}" data-v="list">☰ Lista</button>
          <button class="seg-btn ${view === 'map' ? 'on' : ''}" data-v="map">🗺️ Mappa</button>
        </div>
      </section>
      <section class="card"><div id="xp-results"><p class="muted">Cerco ${esc(cat.label.toLowerCase())}…</p></div></section>`;
    document.getElementById('zone-btn').onclick = async () => {
      const z = await zoneDialog(trip);
      if (!z) return;
      localStorage.setItem(zoneKey(id), JSON.stringify(z));
      zone = null;
      show();
    };
    document.getElementById('view').onclick = (e) => {
      const b = e.target.closest('.seg-btn');
      if (!b || b.dataset.v === view) return;
      view = b.dataset.v;
      localStorage.setItem(XP_VIEW, view);
      document.querySelectorAll('#view .seg-btn').forEach((x) => x.classList.toggle('on', x === b));
      M.closeMaps();
      drawResults(cat);
    };
    const dz = document.getElementById('diets');
    if (dz) dz.onclick = (e) => {
      const b = e.target.closest('.chip');
      if (!b || b.dataset.d === diet) return;
      diet = b.dataset.d;
      show();
    };

    const box = document.getElementById('xp-results');
    const hash = location.hash;
    try {
      if (!zone) zone = await resolveZone(trip, savedZone(id));
    } catch (e) {
      box.innerHTML = `<p class="error">${esc(e.message)}</p><p class="muted small">Tocca "Cambia" e scegli un'altra zona, per esempio l'alloggio o il centro.</p>`;
      document.getElementById('zone-lbl').textContent = '📍 Zona non trovata';
      return;
    }
    if (location.hash !== hash) return;
    if (!zone) {
      box.innerHTML = '<p class="muted">Non so dove cercare: scrivi la destinazione del viaggio in ⚙️ Impostazioni viaggio, oppure tocca "Cambia" e scegli "Vicino a me".</p>';
      document.getElementById('zone-lbl').textContent = '📍 Zona da scegliere';
      return;
    }
    document.getElementById('zone-lbl').textContent = `📍 ${zone.label}`;
    const radius = X.exploreRadius(trip);
    const dietObj = X.DIETS.find((d) => d.value === diet);
    const key = `${cat.value}|${diet}|${zone.lat.toFixed(3)},${zone.lon.toFixed(3)}|${radius}`;
    let list = cacheGet(key);
    if (!list) {
      try {
        list = await M.explore(cat.cats, cat.alt, zone, radius, cat.value === 'food' && dietObj ? dietObj.cond : '');
        cachePut(key, list);
      } catch (e) {
        if (location.hash !== hash) return;
        box.innerHTML = `<p class="error">${esc(e.message)}</p>${e.kind === 'nokey' || e.kind === 'badkey' ? '<a class="btn secondary block" href="#/impostazioni">Vai alle Impostazioni</a>' : ''}`;
        return;
      }
    }
    if (location.hash !== hash || catV !== cat.value) return;
    const nearStops = zone.day ? placedOf(stopsOfDay(trip, zone.day)) : [];
    results = X.rank(list, { trip, cat, zoneLabel: zone.near, nearStops, radius }, M.metersBetween);
    drawResults(cat);
  };
  show();
}

// Nell'Itinerario: aggiungere a questo giorno un luogo salvato in "Da vedere"
function wishPickDialog(trip, day) {
  const list = wishOf(trip);
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `
    <div class="modal zone-modal" role="dialog" aria-modal="true">
      <h2>⭐ Da vedere → giorno ${day}</h2>
      <div class="zone-list">${list.map((w, i) => `<button class="zone-item" data-i="${i}">${w.icon || '📍'} <b>${esc(w.name)}</b>${w.why ? `<small>${esc(w.why)}</small>` : ''}</button>`).join('')}</div>
      <button class="btn secondary gap-top" data-a="no">Annulla</button>
    </div>`;
  wrap.addEventListener('click', async (e) => {
    const b = e.target.closest('.zone-item');
    if (b) {
      wrap.remove();
      const w = list[+b.dataset.i];
      if (await addPlaceToDay(trip, w, w.kind || 'visita', day)) render();
      return;
    }
    if (e.target === wrap || e.target.dataset.a === 'no') wrap.remove();
  });
  document.body.appendChild(wrap);
}

// ---------- Mappe (tappa 5) ----------
// Tipi di risultato troppo generici: se cerchiamo "Pranzo, Lisbona" e Geoapify trova solo "Lisbona", non vale
const COARSE = new Set(['country', 'state', 'county', 'city', 'postcode']);
const placedOf = (list) => list.filter(M.hasCoords);
const dayColor = (n) => COLORS[(n - 1 + COLORS.length) % COLORS.length];

// Cerca la posizione di una tappa dal suo indirizzo (o dal nome + la destinazione del viaggio)
async function findStopCoords(x, trip, near) {
  const q = x.address || [x.name, trip.destination].filter(Boolean).join(', ');
  if (!q) return false;
  const r = await M.geocode(q, near);
  if (!r || (!x.address && COARSE.has(r.type))) return false;
  x.lat = r.lat; x.lon = r.lon;
  return true;
}

// Dove centrare la mappa: la destinazione del viaggio (cercata una volta sola e poi ricordata)
async function tripCenter(trip) {
  // I viaggi della prima 0.6 hanno il centro ma non il Paese: in quel caso lo cerco di nuovo
  if (M.hasCoords(trip.geo) && (trip.geo.cc || !trip.destination || !M.hasKey())) return trip.geo;
  if (trip.destination && M.hasKey()) {
    try {
      const r = await M.geocode(trip.destination);
      if (r) {
        const fresh = await getTrip(trip.id);
        const geo = { lat: r.lat, lon: r.lon, cc: r.cc, country: r.country };
        if (fresh) { fresh.geo = geo; await saveTrip(fresh); }
        trip.geo = geo;
        return trip.geo;
      }
    } catch { /* offline o senza crediti: va bene lo stesso */ }
    if (M.hasCoords(trip.geo)) return trip.geo;
  }
  const any = stopsOf(trip).find(M.hasCoords);
  return any ? { lat: any.lat, lon: any.lon } : null;
}

async function safeMap(el, opts) {
  try {
    return await M.createMap(el, opts);
  } catch (e) {
    console.error(e);
    if (el.isConnected) el.innerHTML = '<p class="map-msg">Mappa non disponibile in questo momento (sei offline?).</p>';
    return null;
  }
}

async function showMiniMap(el, x, label) {
  const map = await safeMap(el, { center: x, zoom: 15, interactive: false });
  if (map) M.addPin(map, x, label);
}

function dayMapCard(stops, base, day) {
  const placed = placedOf(stops);
  const missing = stops.length - placed.length;
  const findBtn = missing && M.hasKey() ? `<button type="button" class="btn secondary block gap-top" id="find-pos">📍 Trova sulla mappa ${missing === 1 ? 'la tappa senza posizione' : `le ${missing} tappe senza posizione`}</button>` : '';
  const keyHint = missing && !M.hasKey() ? '<p class="muted small gap-top">Per mettere le tappe sulla mappa in automatico aggiungi la chiave gratuita di Geoapify in <a class="link" href="#/impostazioni">Impostazioni</a>. Oppure apri una tappa, ✏️ e "Scegli sulla mappa".</p>' : '';
  if (placed.length) {
    return `
      <section class="card map-card">
        <div class="mini-map tall" id="day-map" role="link" aria-label="Apri la mappa grande"></div>
        <a class="btn secondary block gap-top" href="${base}/mappa/${day}">🗺️ Mappa grande e luoghi vicini</a>
        ${missing ? `<p class="muted small gap-top">${missing === 1 ? '1 tappa non ha' : `${missing} tappe non hanno`} ancora una posizione e non ${missing === 1 ? 'compare' : 'compaiono'} sulla mappa.</p>` : ''}
        ${findBtn}${keyHint}
      </section>`;
  }
  return `
    <section class="card">
      <h2>🗺️ Mappa</h2>
      ${stops.length ? '<p class="muted">Le tappe di questo giorno non hanno ancora una posizione sulla mappa.</p>' : '<p class="muted">Guarda la zona e cerca ristoranti, musei o parchi qui intorno.</p>'}
      ${findBtn}${keyHint}
      <a class="btn secondary block gap-top" href="${base}/mappa/${day}">Apri la mappa</a>
    </section>`;
}

async function setupDayMap(trip, stops, base, day) {
  const fb = document.getElementById('find-pos');
  if (fb) fb.onclick = async () => {
    fb.disabled = true;
    fb.textContent = 'Cerco…';
    const near = await tripCenter(trip);
    let found = 0, failed = 0;
    try {
      for (const x of stops.filter((s) => !M.hasCoords(s))) {
        if (await findStopCoords(x, trip, near)) found++; else failed++;
      }
    } catch (e) {
      toast(e.message);
    }
    if (found) await saveTrip(trip);
    if (failed) await infoBox(found ? `Trovate ${found} su ${found + failed}` : 'Nessuna posizione trovata',
      `${failed === 1 ? 'Una tappa' : `${failed} tappe`} non ${failed === 1 ? 'ha' : 'hanno'} un indirizzo abbastanza preciso. Apri la tappa, tocca ✏️ e scrivi l'indirizzo scegliendo un suggerimento, oppure usa "Scegli sulla mappa".`);
    else if (found) toast(found === 1 ? 'Posizione trovata' : `Trovate ${found} posizioni`);
    render();
  };
  const el = document.getElementById('day-map');
  if (!el) return;
  el.onclick = () => { location.hash = `${base}/mappa/${day}`; };
  const placed = placedOf(stops);
  const map = await safeMap(el, { center: placed[0], zoom: 14, interactive: false });
  if (!map) return;
  stops.forEach((x, i) => { if (M.hasCoords(x)) M.addPin(map, x, x.done ? '✓' : i + 1, { done: x.done, color: dayColor(day) }); });
  M.drawLines(map, [{ points: placed, color: dayColor(day) }]);
  M.fitTo(map, placed, { padding: 40 });
}

// ---------- Schermata: mappa grande con i luoghi vicini ----------
async function renderMap(id, which) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  const base = `#/viaggio/${encodeURIComponent(id)}`;
  const total = tripDays(trip);
  const st = tripStatus(trip);
  let day = which === 'tutto' ? 'tutto' : parseInt(which, 10);
  if (day !== 'tutto' && !(day >= 1 && day <= total)) day = st.kind === 'now' ? st.day : 1;
  setHeader(day === 'tutto' ? 'Mappa del viaggio' : `Mappa · giorno ${day}`, { back: `${base}/itinerario${day === 'tutto' ? '' : `/${day}`}` });
  document.body.classList.add('map-screen');

  const chips = [`<button type="button" class="day-chip ${day === 'tutto' ? 'on' : ''}" data-d="tutto"><b>Tutto</b><span>il viaggio</span></button>`];
  for (let n = 1; n <= total; n++) {
    chips.push(`<button type="button" class="day-chip ${n === day ? 'on' : ''}" data-d="${n}"><b style="color:${dayColor(n)}">G${n}</b><span>${parseDate(dayDate(trip, n)).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}</span></button>`);
  }
  $app.innerHTML = `
    <div class="map-full">
      <div class="day-strip map-chips" id="mchips">${chips.join('')}</div>
      <div class="big-map" id="big-map"></div>
      <div class="map-panel" id="panel" hidden></div>
      <div class="map-bottom" id="mbottom"><button class="btn" id="near-btn">🔎 Cerca luoghi qui intorno</button></div>
    </div>`;
  const strip = document.getElementById('mchips');
  strip.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  strip.onclick = (e) => {
    const c = e.target.closest('.day-chip');
    if (c && !c.classList.contains('on')) location.replace(`${base}/mappa/${c.dataset.d}`);
  };
  const panel = document.getElementById('panel');
  const showPanel = (html) => { panel.innerHTML = `<button class="panel-close" aria-label="Chiudi">✕</button>${html}`; panel.hidden = false; };
  panel.addEventListener('click', (e) => { if (e.target.closest('.panel-close')) panel.hidden = true; });

  const shownStops = () => (day === 'tutto' ? stopsOf(trip).filter((x) => x.day >= 1 && x.day <= total) : stopsOfDay(trip, day));
  const first = placedOf(shownStops());
  const center = first[0] || await tripCenter(trip) || M.DEFAULT_CENTER;
  const el = document.getElementById('big-map');
  if (!el) return;
  const map = await safeMap(el, { center, zoom: first.length ? 14 : 13 });
  if (!map) return;
  if (!navigator.onLine && O.cachesOk() && !O.getInfo(id)) toast('Sei offline e la mappa di questo viaggio non è salvata (⚙️ › Pronto per l\'offline)');

  let stopMarkers = [];
  const drawStops = (fit) => {
    stopMarkers.forEach((m) => m.remove());
    stopMarkers = [];
    const list = shownStops();
    const days = day === 'tutto' ? [...new Set(list.map((x) => x.day))].sort((a, b) => a - b) : [day];
    const lines = [];
    days.forEach((n) => {
      const ofDay = list.filter((x) => x.day === n);
      ofDay.forEach((x, i) => {
        if (!M.hasCoords(x)) return;
        stopMarkers.push(M.addPin(map, x, x.done ? '✓' : i + 1, {
          done: x.done, color: dayColor(n),
          onClick: () => showPanel(`
            <div class="panel-title">${kindOf(x.kind).icon} ${esc(x.name)}</div>
            <div class="muted small">Giorno ${n} · ${stopWhen(x)}</div>
            ${x.address ? `<div class="muted small">${esc(x.address)}</div>` : ''}
            <div class="row gap-top">
              <a class="btn secondary" href="${base}/tappe/${encodeURIComponent(x.id)}">Apri la tappa</a>
              <a class="btn" href="${directionsLink(navTarget(x, trip), trip)}" target="_blank" rel="noopener">${modeOf(trip).icon} Portami qui</a>
            </div>`),
        }));
      });
      lines.push({ points: placedOf(ofDay), color: dayColor(n) });
    });
    M.drawLines(map, lines);
    if (fit) M.fitTo(map, placedOf(list), { padding: 60 });
    return list;
  };
  const list = drawStops(true);
  if (!placedOf(list).length) {
    showPanel(`<p class="muted small">${list.length ? 'Le tappe di questo giorno non hanno ancora una posizione.' : 'Nessuna tappa da mostrare qui.'} Puoi cercare luoghi qui intorno e aggiungerli all'itinerario.</p>`);
  }

  // Margini quando la mappa si adatta ai punti: in alto ci sono i giorni, in basso il pulsante (e a volte il riquadro)
  const PAD = { top: 120, bottom: 90, left: 50, right: 50 };
  const PAD_PANEL = { top: 120, bottom: Math.min(320, Math.round(window.innerHeight * 0.45)), left: 50, right: 50 };

  // Il tuo alloggio (dalle Prenotazioni) come 🏨: si cerca la posizione dall'indirizzo una volta sola
  let hotelMarkers = [];
  const hotelsShown = () => {
    const date = day === 'tutto' ? null : dayDate(trip, day);
    return bookingsOf(trip).filter((b) => b.type === 'alloggio' && (!date || (b.startDate <= date && bookingEnd(b) >= date)));
  };
  const hotelCard = (b) => {
    const me = M.knownPosition();
    showPanel(`
      <div class="panel-title">🏨 ${esc(b.title)}</div>
      ${b.from ? `<div class="muted small">${esc(b.from)}</div>` : ''}
      <div class="muted small">Check-in ${bookingWhen(b)}${b.endDate ? ` · Check-out ${bookingWhen(b, 'end')}` : ''}</div>
      <div class="small gap-top" id="hotel-dist">${me ? `📏 Sei a <b>${M.distLabel(M.metersBetween(me, b))}</b> in linea d'aria` : '<button class="link-more as-btn" id="hotel-me">📏 Quanto sono lontano?</button>'}</div>
      <div class="row gap-top">
        <a class="btn secondary" href="${base}/prenotazioni/${encodeURIComponent(b.id)}">Apri la prenotazione</a>
        <a class="btn" href="${directionsLink(`${b.lat},${b.lon}`, trip)}" target="_blank" rel="noopener">${modeOf(trip).icon} Portami qui</a>
      </div>`);
    const hb = document.getElementById('hotel-me');
    if (hb) hb.onclick = async () => {
      hb.textContent = 'Cerco dove sei…';
      try {
        const pos = await M.myPosition();
        showMe(pos);
        const box = document.getElementById('hotel-dist');
        if (box) box.innerHTML = `📏 Sei a <b>${M.distLabel(M.metersBetween(pos, b))}</b> in linea d'aria`;
        M.fitTo(map, [pos, b], { padding: PAD_PANEL, maxZoom: 16 });
      } catch (e) {
        const box = document.getElementById('hotel-dist');
        if (box) box.innerHTML = `<span class="error">${esc(e.message)}</span>`;
      }
    };
  };
  const drawHotels = async () => {
    const list = hotelsShown();
    const need = list.filter((b) => {
      const q = b.from || [b.title, trip.destination].filter(Boolean).join(', ');
      return q && b.geoQ !== q;
    });
    if (need.length && M.hasKey()) {
      const near = await tripCenter(trip);
      const fresh = await getTrip(id) || trip;
      let changed = false;
      for (const b of need) {
        const q = b.from || [b.title, trip.destination].filter(Boolean).join(', ');
        try {
          const r = await M.geocode(q, near);
          const fb = bookingsOf(fresh).find((x) => x.id === b.id);
          const ok = r && !(!b.from && COARSE.has(r.type)); // senza indirizzo, "Tokyo" da solo non basta
          for (const x of [b, fb].filter(Boolean)) {
            x.geoQ = q;
            if (ok) { x.lat = r.lat; x.lon = r.lon; } else { delete x.lat; delete x.lon; }
          }
          changed = !!fb || changed;
        } catch { break; } // offline o senza crediti: ci si riprova la prossima volta
      }
      if (changed) { await saveTrip(fresh); trip.bookings = fresh.bookings; }
    }
    if (!document.body.contains(el)) return [];
    hotelMarkers.forEach((m) => m.remove());
    const placed = hotelsShown().filter(M.hasCoords);
    hotelMarkers = placed.map((b) => M.addPin(map, b, '🏨', { small: true, color: '#7c3aed', onClick: () => hotelCard(b) }));
    return placed;
  };
  drawHotels().then((placed) => {
    // margini larghi: in alto ci sono i giorni, in basso il pulsante
    if (placed.length) M.fitTo(map, [...placedOf(list), ...placed], { padding: PAD });
  }).catch((e) => console.warn('alloggio', e));

  // Pallino blu "sei qui"
  let meMarker = null;
  const showMe = (pos) => { if (meMarker) meMarker.remove(); meMarker = M.addMeDot(map, pos); };

  // Luoghi vicini e ricerca per nome (Geoapify)
  const NEAR_MODE = 'valigia.nearMode';
  let placeMarkers = [];
  let results = [];
  let current = null; // { icon, label, kind, name? } di cosa si è cercato
  let fromMe = false;
  const clearPlaces = () => { placeMarkers.forEach((m) => m.remove()); placeMarkers = []; };
  const placeInfo = (p) => {
    const lines = M.hoursLines(p.hours);
    const web = safeLink(p.website);
    const tel = String(p.phone || '').split(/[;,]/)[0].trim();
    if (!lines.length && !web && !tel) return '';
    return `
      ${lines.length ? `<div class="place-hours"><b>🕒 Orari</b>${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : ''}
      ${web ? `<div class="small gap-top">🌐 <a class="link" href="${esc(web)}" target="_blank" rel="noopener">${esc(web.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').slice(0, 40))}</a></div>` : ''}
      ${tel ? `<div class="small">📞 <a class="link" href="tel:${esc(tel.replace(/[^\d+]/g, ''))}">${esc(tel)}</a></div>` : ''}`;
  };
  const placeCard = (p, type) => {
    showPanel(`
      <div class="panel-title">${type.icon} ${esc(p.name)}</div>
      ${p.address ? `<div class="muted small">${esc(p.address)}</div>` : ''}
      ${p.distance != null ? `<div class="muted small">a ${M.distLabel(p.distance)} ${fromMe ? 'da te' : 'dal centro della mappa'}</div>` : ''}
      <div id="pinfo">${placeInfo(p) || (p.placeId ? '<p class="muted small gap-top">Cerco orari e sito…</p>' : '')}</div>
      <div class="row gap-top">
        <button class="btn" id="add-place">📍 Aggiungi all'itinerario</button>
        <a class="btn secondary" href="${mapsLink([p.name, p.address].filter(Boolean).join(', '))}" target="_blank" rel="noopener">🌐 Google Maps</a>
      </div>
      <button class="link-more as-btn" id="back-list">← Torna all'elenco</button>
      <div class="powered">Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a></div>`);
    if (!placeInfo(p) && p.placeId && !p.detailsTried) {
      p.detailsTried = true;
      M.placeDetails(p.placeId).then((d) => {
        if (d) Object.assign(p, { hours: d.hours || p.hours, website: d.website || p.website, phone: d.phone || p.phone });
        const box = document.getElementById('pinfo');
        if (box && box.closest('.map-panel') && document.getElementById('back-list')) {
          box.innerHTML = placeInfo(p) || '<p class="muted small gap-top">Orari e sito non conosciuti: guarda su Google Maps.</p>';
        }
      }).catch(() => {
        const box = document.getElementById('pinfo');
        if (box) box.innerHTML = '<p class="muted small gap-top">Orari e sito non disponibili adesso.</p>';
      });
    } else if (!placeInfo(p) && p.detailsTried) {
      document.getElementById('pinfo').innerHTML = '<p class="muted small gap-top">Orari e sito non conosciuti: guarda su Google Maps.</p>';
    }
    document.getElementById('back-list').onclick = () => showResults(type);
    document.getElementById('add-place').onclick = async () => {
      const n = await pickDayDialog(trip, day === 'tutto' ? (st.kind === 'now' ? st.day : null) : day, 'In quale giorno?');
      if (!n) return;
      const fresh = await getTrip(id) || trip;
      const stop = {
        id: uid(), name: p.name.slice(0, 80), day: n, time: '', duration: null, kind: type.kind,
        address: (p.address || '').slice(0, 160), note: '', done: false, createdAt: new Date().toISOString(), lat: p.lat, lon: p.lon,
      };
      placeStop(fresh, stop);
      await saveTrip(fresh);
      trip.stops = fresh.stops;
      toast(`Aggiunta al giorno ${n}: ${stop.name}`);
      drawStops(false);
      showResults(type);
    };
  };
  const showResults = (type) => {
    current = type;
    const what = type.name ? `"${esc(type.name)}"` : type.label;
    showPanel(`
      <div class="panel-title">${type.icon} ${what}: ${results.length ? `${results.length} ${fromMe ? 'vicino a te' : 'qui intorno'}` : 'nessun risultato'}</div>
      ${results.length ? `<div class="place-list">${results.map((p, i) => `
        <button class="place-item" data-i="${i}"><b>${esc(p.name)}</b><span class="muted small">${esc(p.line2 || p.address)}${p.distance != null ? ` · ${M.distLabel(p.distance)}` : ''}</span></button>`).join('')}</div>`
        : `<p class="muted small">${type.name ? 'Prova a scrivere il nome in un altro modo (anche in inglese), oppure ' : ''}Sposta la mappa o allontana lo zoom e riprova.</p>`}
      <div class="powered">Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a></div>`);
    panel.querySelectorAll('.place-item').forEach((b) => {
      b.onclick = () => { const p = results[+b.dataset.i]; map.easeTo({ center: [p.lon, p.lat] }); placeCard(p, type); };
    });
  };
  // Dove cercare: intorno al centro della mappa, oppure intorno a dove sei adesso
  const searchCenter = async () => {
    if (!fromMe) { const c = map.getCenter(); return { lat: c.lat, lon: c.lng }; }
    showPanel('<p class="muted">Cerco dove sei…</p>');
    const pos = await M.myPosition();
    showMe(pos);
    return pos;
  };
  const search = async (type) => {
    const z = map.getZoom();
    let c;
    try {
      c = await searchCenter();
    } catch (e) {
      showPanel(`<p class="error">${esc(e.message)}</p><p class="muted small">Intanto puoi cercare intorno al centro della mappa: tocca di nuovo "Cerca luoghi" e scegli "Centro mappa".</p>`);
      return;
    }
    const radius = type.name ? (fromMe ? 3000 : z >= 15 ? 1500 : z >= 13 ? 4000 : 10000) : (fromMe ? 1200 : z >= 15 ? 800 : z >= 13 ? 1500 : 4000);
    showPanel(`<p class="muted">Cerco ${type.name ? `"${esc(type.name)}"` : type.label.toLowerCase()}${fromMe ? ' vicino a te' : ''}…</p>`);
    try {
      results = type.name ? await M.searchByName(type.name, c, radius) : await M.nearby(type, c, radius);
    } catch (e) {
      showPanel(`<p class="error">${esc(e.message)}</p>${e.kind === 'nokey' || e.kind === 'badkey' ? '<a class="btn secondary block" href="#/impostazioni">Vai alle Impostazioni</a>' : ''}`);
      return;
    }
    if (!document.body.contains(el)) return;
    clearPlaces();
    results.forEach((p) => placeMarkers.push(M.addPin(map, p, type.icon, { small: true, color: '#f97316', onClick: () => placeCard(p, type) })));
    if (results.length) M.fitTo(map, [...results.slice(0, 15), c], { padding: PAD_PANEL, maxZoom: 16 });
    else map.easeTo({ center: [c.lon, c.lat] });
    showResults(type);
  };
  document.getElementById('near-btn').onclick = () => {
    if (!M.hasKey()) {
      showPanel('<p>Per cercare luoghi vicini serve la chiave gratuita di Geoapify (una volta sola).</p><a class="btn block" href="#/impostazioni">Aggiungi la chiave</a>');
      return;
    }
    fromMe = localStorage.getItem(NEAR_MODE) === 'me';
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrap';
    const hint = () => (fromMe ? 'Cerco intorno a dove sei adesso (serve la posizione del telefono).' : 'Cerco intorno al centro della mappa: spostala prima dove ti serve.');
    wrap.innerHTML = `
      <div class="near-sheet" role="menu">
        <div class="seg" role="radiogroup" aria-label="Dove cercare">
          <button type="button" class="seg-btn ${fromMe ? '' : 'on'}" data-mode="map">🗺️ Centro mappa</button>
          <button type="button" class="seg-btn ${fromMe ? 'on' : ''}" data-mode="me">📍 Vicino a me</button>
        </div>
        <p class="sheet-hint muted small" id="near-hint">${hint()}</p>
        <form class="name-search" id="name-form">
          <input type="search" id="name-q" placeholder="Cerca per nome, es. ramen o Starbucks" maxlength="60" enterkeyhint="search" autocomplete="off">
          <button type="submit" class="btn">🔎</button>
        </form>
        <div class="choice-grid">${M.PLACE_TYPES.map((t, i) => `<button type="button" class="choice" data-i="${i}"><span>${t.icon}</span>${t.label}</button>`).join('')}</div>
        ${current ? '<button type="button" class="btn secondary block gap-top" data-clear="1">Togli i risultati dalla mappa</button>' : ''}
      </div>`;
    wrap.querySelector('#name-form').onsubmit = (e) => {
      e.preventDefault();
      const q = wrap.querySelector('#name-q').value.trim();
      if (q.length < 2) { wrap.querySelector('#name-q').focus(); return; }
      wrap.remove();
      search({ name: q, icon: '🔎', label: q, kind: 'altro' });
    };
    wrap.onclick = (e) => {
      const m = e.target.closest('.seg-btn');
      if (m) {
        fromMe = m.dataset.mode === 'me';
        localStorage.setItem(NEAR_MODE, fromMe ? 'me' : 'map');
        wrap.querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('on', x === m));
        wrap.querySelector('#near-hint').textContent = hint();
        return;
      }
      const b = e.target.closest('.choice');
      if (b) { wrap.remove(); search(M.PLACE_TYPES[+b.dataset.i]); return; }
      if (e.target.dataset.clear) { wrap.remove(); clearPlaces(); results = []; current = null; panel.hidden = true; return; }
      if (e.target === wrap) wrap.remove();
    };
    document.body.appendChild(wrap);
  };
}

// Finestra a tutto schermo per scegliere un punto: si sposta la mappa sotto il segnaposto
function pickOnMap(start) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'picker';
    wrap.innerHTML = `
      <div class="picker-map" id="pk-map"></div>
      <div class="picker-cross" aria-hidden="true">📍</div>
      <div class="picker-bar">
        <p class="muted small">Sposta la mappa col dito finché il segnaposto è sul punto giusto.</p>
        <div class="row">
          <button type="button" class="btn secondary" data-a="no">Annulla</button>
          <button type="button" class="btn" data-a="ok">Usa questo punto</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    let map = null;
    const done = (v) => { if (map) map.remove(); wrap.remove(); window.removeEventListener('hashchange', cancel); resolve(v); };
    const cancel = () => done(null);
    window.addEventListener('hashchange', cancel);
    wrap.addEventListener('click', (e) => {
      const a = e.target.dataset.a;
      if (a === 'no') done(null);
      if (a === 'ok') { if (!map) { done(null); return; } const c = map.getCenter(); done({ lat: c.lat, lon: c.lng }); }
    });
    safeMap(wrap.querySelector('#pk-map'), { center: start, zoom: M.hasCoords(start) && start.exact ? 17 : 14 }).then((m) => { map = m; });
  });
}

// ---------- Schermata: impostazioni (chiave Geoapify) ----------
function renderSettings() {
  setHeader('Impostazioni', { back: '#/' });
  const key = M.getKey();
  $app.innerHTML = `
    <section class="card">
      <h2>🔠 Dimensione del testo</h2>
      <div class="seg" id="text-size">${TEXT_SIZES.map((t) => `<button type="button" class="seg-btn ${t.value === textSize().value ? 'on' : ''}" data-v="${t.value}" style="font-size:${t.px * 0.95}px">${t.label}</button>`).join('')}</div>
    </section>
    <section class="card form">
      <h2>🗺️ Chiave per mappe e luoghi</h2>
      <p class="muted">Serve per cercare indirizzi e luoghi vicini. È gratuita (fino a 3.000 ricerche al giorno) e resta salvata solo su questo telefono. La mappa si vede anche senza.</p>
      <label>Chiave Geoapify (API key)<input type="text" id="k" value="${esc(key)}" placeholder="Incolla qui la chiave" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
      <div class="row">
        <button type="button" class="btn secondary" id="paste">📋 Incolla</button>
        <button type="button" class="btn" id="save">Salva e prova</button>
      </div>
      <p id="msg" class="gap-top" hidden></p>
      ${key ? '<button type="button" class="btn danger block gap-top" id="remove">Togli la chiave</button>' : ''}
    </section>
    <section class="card">
      <h2>Come si ottiene la chiave</h2>
      <ol class="how-list">
        <li>Apri <a class="link" href="https://myprojects.geoapify.com" target="_blank" rel="noopener">myprojects.geoapify.com</a> e registrati: è gratis e non chiede la carta.</li>
        <li>Crea un progetto e chiamalo "Valigia".</li>
        <li>Copia la "API key" del progetto, torna qui, tocca "Incolla" e poi "Salva e prova".</li>
      </ol>
    </section>
    <section class="card">
      <h2>Crediti</h2>
      <p class="muted small">Mappe © <a class="link" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, stile <a class="link" href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>, libreria MapLibre. Ricerca luoghi Powered by <a class="link" href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a>.</p>
    </section>
    <p class="version">Versione ${APP_VERSION}</p>`;
  document.getElementById('text-size').onclick = (e) => {
    const b = e.target.closest('.seg-btn');
    if (!b) return;
    localStorage.setItem('valigia.textSize', b.dataset.v);
    applyTextSize();
    renderSettings();
  };
  const input = document.getElementById('k');
  const msg = (text, cls = '') => { const m = document.getElementById('msg'); m.textContent = text; m.className = `gap-top ${cls}`; m.hidden = false; };
  document.getElementById('paste').onclick = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t) input.value = t.trim(); else msg('Non c\'è niente da incollare: copia prima la chiave da Geoapify.');
    } catch {
      msg('Tieni premuto dentro il campo e scegli "Incolla".');
      input.focus();
    }
  };
  document.getElementById('save').onclick = async () => {
    const v = input.value.replace(/\s+/g, '');
    if (!v) { msg('Incolla prima la chiave.', 'error'); return; }
    msg('Provo la chiave…', 'muted');
    try {
      await M.testKey(v);
      M.setKey(v);
      msg('✓ La chiave funziona ed è salvata. Ora puoi cercare indirizzi e luoghi.', 'ok-msg');
    } catch (e) {
      if (e.kind === 'offline') { M.setKey(v); msg('Salvata, ma non ho potuto provarla perché sei offline.', 'muted'); return; }
      msg(e.kind === 'badkey' ? '✗ Questa chiave non funziona: controlla di averla copiata tutta, senza spazi.' : `✗ ${e.message}`, 'error');
    }
  };
  const rm = document.getElementById('remove');
  if (rm) rm.onclick = async () => {
    if (!await confirmBox('Togliere la chiave? Le posizioni già salvate restano, ma non potrai cercare nuovi indirizzi e luoghi.', 'Togli', true)) return;
    M.setKey('');
    toast('Chiave tolta');
    render();
  };
}

// ---------- Navigazione (il tasto Indietro di Android funziona) ----------
async function render() {
  const hash = location.hash || '#/';
  const parts = hash.slice(2).split('/').map(decodeURIComponent);
  leaveViewer();
  releaseUrls();
  M.closeMaps();
  document.body.classList.remove('map-screen');
  window.scrollTo(0, 0);
  try {
    if (parts[0] === 'nuovo') return renderNew();
    if (parts[0] === 'impostazioni') return renderSettings();
    if (parts[0] === 'viaggio' && parts[1]) {
      if (parts[2] === 'modifica') return await renderEdit(parts[1]);
      if (parts[2] === 'spese' && parts[3] === 'nuova') return await renderExpenseForm(parts[1]);
      if (parts[2] === 'spese' && parts[3]) return await renderExpenseForm(parts[1], parts[3]);
      if (parts[2] === 'spese') return await renderExpenses(parts[1]);
      if (parts[2] === 'itinerario') return await renderItinerary(parts[1], parts[3]);
      if (parts[2] === 'esplora') return await renderExplore(parts[1]);
      if (parts[2] === 'questionario') return await renderQuiz(parts[1], parts[3]);
      if (parts[2] === 'mappa') return await renderMap(parts[1], parts[3]);
      if (parts[2] === 'offline') return await renderOffline(parts[1]);
      if (parts[2] === 'tappe' && parts[3] === 'nuova') return await renderStopForm(parts[1], null, parts[4]);
      if (parts[2] === 'tappe' && parts[3] && parts[4] === 'modifica') return await renderStopForm(parts[1], parts[3]);
      if (parts[2] === 'tappe' && parts[3]) return await renderStop(parts[1], parts[3]);
      if (parts[2] === 'prenotazioni' && parts[3] === 'nuova') return await renderBookingForm(parts[1]);
      if (parts[2] === 'prenotazioni' && parts[3] && parts[4] === 'modifica') return await renderBookingForm(parts[1], parts[3]);
      if (parts[2] === 'prenotazioni' && parts[3] && parts[4] === 'file' && parts[5]) return await renderViewer(parts[1], parts[3], parts[5]);
      if (parts[2] === 'prenotazioni' && parts[3]) return await renderBooking(parts[1], parts[3]);
      if (parts[2] === 'prenotazioni') return await renderBookings(parts[1]);
      return await renderToday(parts[1]);
    }
    return await renderHome();
  } catch (e) {
    console.error(e);
    $app.innerHTML = `<section class="card"><h2>Qualcosa è andato storto</h2><p class="muted">${esc(e.message || e)}</p></section>`;
  }
}

// All'apertura: se c'è un viaggio in corso, si apre da solo
async function start() {
  if (!location.hash || location.hash === '#/') {
    const now = (await getAllTrips()).filter((t) => tripStatus(t).kind === 'now');
    if (now.length === 1) {
      history.replaceState(null, '', '#/');
      history.pushState(null, '', `#/viaggio/${encodeURIComponent(now[0].id)}`);
    }
  }
  window.addEventListener('hashchange', () => { navigatedInApp = true; render(); });
  updateOnlineBar();
  render();
}
start();
