import { getAllTrips, getTrip, saveTrip, saveTrips, deleteTrip } from './db.js';

const APP_VERSION = '0.2 · tappa 1';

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

async function importFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { toast('Questo file non è un backup di Valigia'); return; }
  const trips = Array.isArray(data?.trips) ? data.trips.filter(isValidTrip) : [];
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
          currency: 'EUR', participants: people, createdAt: now,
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

// ---------- Schermata: dettaglio viaggio ----------
async function renderTrip(id) {
  const trip = await getTrip(id);
  if (!trip) { location.replace('#/'); return; }
  setHeader(trip.name, {
    back: '#/',
    action: `<a class="icon-btn" href="#/viaggio/${encodeURIComponent(id)}/modifica" aria-label="Impostazioni viaggio">⚙️</a>`,
  });
  const st = tripStatus(trip);
  $app.innerHTML = `
    <section class="card">
      ${trip.destination ? `<div class="trip-dest big">📍 ${esc(trip.destination)}</div>` : ''}
      <div class="trip-meta">📅 ${formatRange(trip.startDate, trip.endDate)} · ${st.total} ${st.total === 1 ? 'giorno' : 'giorni'}</div>
      <span class="badge ${st.kind}">${st.label}</span>
    </section>
    <section class="card">
      <h2>Chi viaggia</h2>
      <ul class="people-list">
        ${trip.participants.map((p) => `
          <li><span class="dot" style="background:${p.color}"></span><b>${esc(p.name)}</b><span class="muted">${ageLabel(p.age)}</span></li>`).join('')}
      </ul>
    </section>
    <section class="card soon">
      <h2>In arrivo</h2>
      <p class="muted">Spese, prenotazioni, itinerario e mappa arriveranno nelle prossime tappe.</p>
    </section>
    <a class="btn secondary block" href="#/viaggio/${encodeURIComponent(id)}/modifica">⚙️ Modifica viaggio</a>`;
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
    Object.assign(trip, { name, destination: document.getElementById('f-dest').value.trim(), startDate: s.value, endDate: en.value, participants: clean });
    await saveTrip(trip);
    toast('Modifiche salvate');
    location.replace(`#/viaggio/${encodeURIComponent(id)}`);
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
  window.addEventListener('hashchange', render);
  render();
}
start();
