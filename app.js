import { getAllTrips, getTrip, saveTrip, saveTrips, deleteTrip } from './db.js';

const APP_VERSION = '0.3 · tappa 2';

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
const backupData = (trips) => ({ app: 'valigia', formato: 1, esportatoIl: new Date().toISOString(), trips });
const safeName = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'viaggio';

async function exportAll() {
  const trips = await getAllTrips();
  if (!trips.length) { toast('Non ci sono viaggi da esportare'); return; }
  downloadJson(backupData(trips), `valigia-backup-${todayStr()}.json`);
  toast('Backup salvato nei Download');
}
function exportOne(trip) {
  downloadJson(backupData([trip]), `valigia-${safeName(trip.name)}-${todayStr()}.json`);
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
  return { ...t, expenses, budget };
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
  await saveTrips(trips);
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
          currency: 'EUR', participants: people, budget: null, expenses: [], createdAt: now,
        };
        await saveTrip(trip);
        toast('Viaggio creato');
        location.replace(`#/viaggio/${encodeURIComponent(trip.id)}`);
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
  { key: 'itinerario', label: 'Itinerario', icon: '🗺️', soon: 4 },
  { key: 'esplora', label: 'Esplora', icon: '🧭', soon: 7 },
  { key: 'prenotazioni', label: 'Prenotaz.', icon: '🎫', soon: 3 },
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
    if (t.soon) { toast(`${t.label === 'Prenotaz.' ? 'Prenotazioni' : t.label}: arriva in una delle prossime tappe`); return; }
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

// ---------- Scheda: Oggi (per ora il riepilogo del viaggio) ----------
async function renderTrip(id) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  tripHeader(trip);
  const st = tripStatus(trip);
  const exp = expensesOf(trip);
  const spent = totalOf(exp);
  const today = totalOf(exp.filter((e) => e.date === todayStr()));
  $app.innerHTML = `
    <section class="card">
      ${trip.destination ? `<div class="trip-dest big">📍 ${esc(trip.destination)}</div>` : ''}
      <div class="trip-meta">📅 ${formatRange(trip.startDate, trip.endDate)} · ${st.total} ${st.total === 1 ? 'giorno' : 'giorni'}</div>
      <span class="badge ${st.kind}">${st.label}</span>
    </section>
    <a class="card spend-summary" href="#/viaggio/${encodeURIComponent(id)}/spese">
      <h2>💶 Spese</h2>
      <div class="spend-row"><span>Oggi</span><b>${money(today)}</b></div>
      <div class="spend-row"><span>Totale viaggio</span><b>${money(spent)}</b></div>
      ${budgetBar(spent, trip.budget)}
    </a>
    <section class="card">
      <h2>Chi viaggia</h2>
      <ul class="people-list">
        ${trip.participants.map((p) => `
          <li><span class="dot" style="background:${p.color}"></span><b>${esc(p.name)}</b><span class="muted">${ageLabel(p.age)}</span></li>`).join('')}
      </ul>
    </section>
    <section class="card soon">
      <h2>In arrivo</h2>
      <p class="muted">Prenotazioni, itinerario e mappa arriveranno nelle prossime tappe.</p>
    </section>
    <a class="fab with-tabs" href="#/viaggio/${encodeURIComponent(id)}/spese/nuova" aria-label="Aggiungi spesa">+</a>`;
  $app.appendChild(tabBar(id, 'oggi'));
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
    <a class="fab with-tabs" href="${base}/spese/nuova" aria-label="Aggiungi spesa">+</a>`;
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
    if (trip.budget) {
      if (before <= trip.budget && after > trip.budget) {
        infoBox('Budget superato', `Avete speso ${money(after)}, cioè ${money(after - trip.budget)} oltre il budget di ${money(trip.budget)}.`);
      } else if (before < trip.budget * 0.8 && after >= trip.budget * 0.8 && after <= trip.budget) {
        infoBox('Attenzione al budget', `Avete già usato l'${Math.round((after / trip.budget) * 100)}% del budget. Restano ${money(trip.budget - after)}.`);
      }
    }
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
  s.onchange = () => { en.min = s.value; };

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
    Object.assign(trip, { name, destination: document.getElementById('f-dest').value.trim(), startDate: s.value, endDate: en.value, participants: clean });
    await saveTrip(trip);
    toast('Modifiche salvate');
    goBackTo(`#/viaggio/${encodeURIComponent(id)}`);
  };
  document.getElementById('export-one').onclick = () => exportOne(trip);
  document.getElementById('delete').onclick = async () => {
    const ok = await confirmBox(`Eliminare "${trip.name}"? Non si può annullare (a meno che tu non abbia un backup).`, 'Elimina', true);
    if (!ok) return;
    await deleteTrip(id);
    toast('Viaggio eliminato');
    location.replace('#/');
  };
}

// ---------- Navigazione (il tasto Indietro di Android funziona) ----------
async function render() {
  const hash = location.hash || '#/';
  const parts = hash.slice(2).split('/').map(decodeURIComponent);
  window.scrollTo(0, 0);
  try {
    if (parts[0] === 'nuovo') return renderNew();
    if (parts[0] === 'viaggio' && parts[1]) {
      if (parts[2] === 'modifica') return await renderEdit(parts[1]);
      if (parts[2] === 'spese' && parts[3] === 'nuova') return await renderExpenseForm(parts[1]);
      if (parts[2] === 'spese' && parts[3]) return await renderExpenseForm(parts[1], parts[3]);
      if (parts[2] === 'spese') return await renderExpenses(parts[1]);
      return await renderTrip(parts[1]);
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
  render();
}
start();
