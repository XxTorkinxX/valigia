// Archivio dei dati sul telefono (IndexedDB: una memoria del browser che funziona anche offline)
const DB_NAME = 'valigia';
const DB_VERSION = 2; // 2 = tappa 3: archivio "files" per gli allegati delle prenotazioni
let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('trips')) db.createObjectStore('trips', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('files')) {
          const f = db.createObjectStore('files', { keyPath: 'id' });
          f.createIndex('tripId', 'tripId');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function run(mode, fn, storeName = 'trips') {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const getAllTrips = () => run('readonly', (s) => s.getAll());
export const getTrip = (id) => run('readonly', (s) => s.get(id));
export async function deleteTrip(id) {
  await run('readwrite', (s) => s.delete(id));
  await deleteFilesOfTrip(id);
}

// ---------- Allegati (foto e PDF dei biglietti) ----------
// Ogni record: { id, tripId, name, mime, blob, pages: [Blob jpg] (solo PDF), createdAt }
export const getFile = (id) => run('readonly', (s) => s.get(id), 'files');
export const saveFile = (file) => run('readwrite', (s) => s.put(file), 'files');
export const saveFiles = (files) => run('readwrite', (s) => { files.forEach((f) => s.put(f)); return null; }, 'files');
export const deleteFile = (id) => run('readwrite', (s) => s.delete(id), 'files');
export const getFilesOfTrip = (tripId) => run('readonly', (s) => s.index('tripId').getAll(tripId), 'files');
export async function deleteFilesOfTrip(tripId) {
  const keys = await run('readonly', (s) => s.index('tripId').getAllKeys(tripId), 'files');
  if (keys.length) await run('readwrite', (s) => { keys.forEach((k) => s.delete(k)); return null; }, 'files');
}

export async function saveTrip(trip) {
  trip.updatedAt = new Date().toISOString();
  await run('readwrite', (s) => s.put(trip));
  askPersistentStorage();
  return trip;
}

export async function saveTrips(trips) {
  await run('readwrite', (s) => { trips.forEach((t) => s.put(t)); return null; });
  askPersistentStorage();
}

// Chiede a Chrome di non cancellare mai i dati per fare spazio
let persistAsked = false;
function askPersistentStorage() {
  if (persistAsked || !navigator.storage || !navigator.storage.persist) return;
  persistAsked = true;
  navigator.storage.persist().catch(() => {});
}
