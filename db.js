// Archivio dei dati sul telefono (IndexedDB: una memoria del browser che funziona anche offline)
const DB_NAME = 'valigia';
const DB_VERSION = 1;
let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('trips')) db.createObjectStore('trips', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function run(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('trips', mode);
    const store = tx.objectStore('trips');
    const req = fn(store);
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const getAllTrips = () => run('readonly', (s) => s.getAll());
export const getTrip = (id) => run('readonly', (s) => s.get(id));
export const deleteTrip = (id) => run('readwrite', (s) => s.delete(id));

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
