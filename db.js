// Dauerhafte Speicherung im Browser (IndexedDB). Alles bleibt auf dem Gerät.
const DB_NAME = 'pear-tracker';
const DB_VERSION = 1;
let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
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
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function run(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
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
