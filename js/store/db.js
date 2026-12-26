// Saving on the device, in IndexedDB. A trip and the copy of its earlier version are written together or not at all.

const KEEP = 20; // earlier versions per trip

const done = req => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

function open(name) {
  const req = indexedDB.open(name, 1);
  req.onupgradeneeded = () => {
    const db = req.result;
    db.createObjectStore('trips', { keyPath: 'id' });
    db.createObjectStore('versions', { keyPath: 'n', autoIncrement: true }).createIndex('tripId', 'tripId');
    db.createObjectStore('settings');
    db.createObjectStore('cache');
  };
  return done(req);
}

export async function openStore(name = 'friendly-planner') {
  let db = null;

  async function connect() {
    if (db) return db;
    db = await open(name);
    db.onclose = () => { db = null; };
    db.onversionchange = () => { db.close(); db = null; };
    return db;
  }

  /** Runs work in one transaction. iOS sometimes closes the database in the background, so a closed one is opened again. */
  async function use(tables, mode, work) {
    for (let attempt = 1; ; attempt++) {
      let tx;
      try { tx = (await connect()).transaction(tables, mode); } catch (e) {
        db = null;
        if (attempt > 1) throw e;
        continue;
      }
      const finished = new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error ?? new Error('Not saved'));
        tx.onerror = () => {};
      });
      try {
        const result = await work(...tables.map(t => tx.objectStore(t)));
        await finished;
        return result;
      } catch (e) {
        try { tx.abort(); } catch { /* already ended */ }
        finished.catch(() => {});
        throw e;
      }
    }
  }

  const newestFirst = (a, b) => a.at === b.at ? b.n - a.n : a.at < b.at ? 1 : -1;

  async function addVersion(versions, { trip, why, at }) {
    await done(versions.add({ tripId: trip.id, at, why, trip }));
    const all = (await done(versions.index('tripId').getAll(trip.id))).sort(newestFirst);
    for (const old of all.slice(KEEP)) versions.delete(old.n);
  }

  await connect();

  return {
    trips: () => use(['trips'], 'readonly', async t => (await done(t.getAll())).sort((a, b) => a.changed < b.changed ? 1 : -1)),
    trip: id => use(['trips'], 'readonly', async t => await done(t.get(id)) ?? null),

    /** @param {{trip, why, at}} [version] the trip as it was before this change */
    save: (trip, version) => use(['trips', 'versions'], 'readwrite', async (trips, versions) => {
      trips.put(trip);
      if (version) await addVersion(versions, version);
    }),

    remove: (trip, at) => use(['trips', 'versions'], 'readwrite', async (trips, versions) => {
      trips.delete(trip.id);
      await addVersion(versions, { trip, why: 'Before deleting', at });
    }),

    versions: tripId => use(['versions'], 'readonly', async v => (await done(tripId ? v.index('tripId').getAll(tripId) : v.getAll())).sort(newestFirst)),

    setting: key => use(['settings'], 'readonly', s => done(s.get(key))),
    setSetting: (key, value) => use(['settings'], 'readwrite', s => done(s.put(value, key))),

    cacheGet: key => use(['cache'], 'readonly', c => done(c.get(key))),
    cacheSet: (key, value) => use(['cache'], 'readwrite', c => done(c.put(value, key))),
    cacheAll: keys => use(['cache'], 'readonly', c => Promise.all(keys.map(k => done(c.get(k))))),
    /** @param {[string, object][]} list */
    cacheSetAll: list => use(['cache'], 'readwrite', c => { for (const [key, value] of list) c.put(value, key); }),
    /** Forgets saved answers from before a moment. */
    cacheTrim: before => use(['cache'], 'readwrite', async c => {
      // one at a time: together they can be large
      const all = c.openCursor();
      await new Promise((resolve, reject) => { all.onerror = () => reject(all.error); all.onsuccess = () => { const at = all.result; if (!at) { resolve(); return; } if (at.value.at < before) at.delete(); at.continue(); }; });
    }),

    /** About how many characters each kind of thing takes. */
    sizes: () => use(['trips', 'versions', 'cache'], 'readonly', async (...tables) => {
      const [trips, versions, answers] = (await Promise.all(tables.map(t => done(t.getAll())))).map(x => JSON.stringify(x).length);
      return { trips, versions, answers };
    }),

    /** Room used on this device: { used, quota }, or null when the browser does not say. */
    async usage() {
      try { const { usage, quota } = await navigator.storage.estimate(); return quota ? { used: usage, quota } : null; } catch { return null; }
    }
  };
}
