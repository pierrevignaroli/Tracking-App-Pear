// Dauerhafte Speicherung im Browser (IndexedDB). Alles bleibt auf dem Gerät.
//
// iOS-Besonderheiten, gegen die wir uns absichern:
// - Nach dem Wechsel in eine andere App (z. B. Teilen-Menü → „In Dateien sichern“)
//   kann iOS die Datenbank-Verbindung kappen („Connection to Indexed Database server lost“).
//   Dann wird automatisch neu verbunden und der Vorgang wiederholt.
// - indexedDB.open() antwortet unter iOS manchmal nicht. Dann wird nach kurzer Zeit erneut versucht.
const DB_NAME = 'pear-tracker';
const DB_VERSION = 1;
const OPEN_TIMEOUT_MS = 2500;
const OPEN_ATTEMPTS = 4;
let dbPromise = null;

function openOnce() {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; reject(new Error('IndexedDB open timeout')); } }, OPEN_TIMEOUT_MS);
    let req;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      clearTimeout(timer); reject(err); return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('entries')) {
        const s = db.createObjectStore('entries', { keyPath: 'id' });
        s.createIndex('type', 'type');
        s.createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      if (done) { db.close(); return; }
      done = true; clearTimeout(timer);
      // Verbindung verloren → beim nächsten Zugriff neu öffnen
      db.onclose = () => { dbPromise = null; };
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => { if (!done) { done = true; clearTimeout(timer); reject(req.error); } };
  });
}

async function openWithRetry() {
  let lastErr;
  for (let i = 0; i < OPEN_ATTEMPTS; i++) {
    try {
      // kleiner Trick gegen hängende Öffnungen in WebKit
      if (i > 0 && indexedDB.databases) { try { await indexedDB.databases(); } catch (e) { /* egal */ } }
      return await openOnce();
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 200 * (i + 1)));
    }
  }
  throw lastErr;
}

function open() {
  if (!dbPromise) {
    dbPromise = openWithRetry().catch((err) => { dbPromise = null; throw err; });
  }
  return dbPromise;
}

function runOnce(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(store, mode);
    } catch (err) {
      reject(err); return;
    }
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaktion abgebrochen'));
  }));
}

async function run(store, mode, fn) {
  try {
    return await runOnce(store, mode, fn);
  } catch (err) {
    // Verbindung frisch aufbauen und einmal wiederholen
    const old = dbPromise;
    dbPromise = null;
    if (old) old.then((db) => { try { db.close(); } catch (e) { /* egal */ } }).catch(() => {});
    return runOnce(store, mode, fn);
  }
}

export const DB = {
  allEntries: () => run('entries', 'readonly', (s) => s.getAll()),
  putEntry: (entry) => run('entries', 'readwrite', (s) => s.put(entry)),
  deleteEntry: (id) => run('entries', 'readwrite', (s) => s.delete(id)),
  putEntries: (entries) => run('entries', 'readwrite', (s) => { entries.forEach((e) => s.put(e)); return null; }),
  clearEntries: () => run('entries', 'readwrite', (s) => s.clear()),
  getMeta: async (key, fallback) => {
    const row = await run('meta', 'readonly', (s) => s.get(key));
    return row ? row.value : fallback;
  },
  setMeta: (key, value) => run('meta', 'readwrite', (s) => s.put({ key, value })),
};
