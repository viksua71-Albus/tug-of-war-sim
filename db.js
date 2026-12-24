/* Sogatira Sim 1v1 v1.0 — Almacenamiento persistente en IndexedDB.
   Almacenes: profiles, meta (ajustes, torneo, ELO, HOF, H2H, cinturón, medSusp, countdown, records), fights. */
(function (root) {
  'use strict';
  const NAME = 'tug-of-war-sim', VER = 1;
  let dbp = null, available = true;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      if (!root.indexedDB) { available = false; reject(new Error('IndexedDB no disponible')); return; }
      const req = root.indexedDB.open(NAME, VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('profiles')) db.createObjectStore('profiles', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('fights')) {
          const s = db.createObjectStore('fights', { keyPath: 'id' });
          s.createIndex('ts', 'ts');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { available = false; reject(req.error); };
    });
    return dbp;
  }

  function done(tx) {
    return new Promise((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error || new Error('Transacción abortada'));
    });
  }

  function getAll(store) {
    return open().then((db) => new Promise((res, rej) => {
      const r = db.transaction(store, 'readonly').objectStore(store).getAll();
      r.onsuccess = () => res(r.result || []);
      r.onerror = () => rej(r.error);
    }));
  }

  function put(store, item) {
    return open().then((db) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).put(item);
      return done(tx);
    });
  }

  function del(store, key) {
    return open().then((db) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).delete(key);
      return done(tx);
    });
  }

  function getMeta(key) {
    return open().then((db) => new Promise((res, rej) => {
      const r = db.transaction('meta', 'readonly').objectStore('meta').get(key);
      r.onsuccess = () => res(r.result ? r.result.val : undefined);
      r.onerror = () => rej(r.error);
    }));
  }

  function setMeta(key, val) {
    return put('meta', { key, val });
  }

  function clearStore(store) {
    return open().then((db) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).clear();
      return done(tx);
    });
  }

  async function exportAll() {
    const [profiles, metaRows, fights] = await Promise.all([
      getAll('profiles'), getAll('meta'), getAll('fights')
    ]);
    const meta = {};
    metaRows.forEach((m) => { meta[m.key] = m.val; });
    return { app: 'tug-of-war-sim', version: '1.0', exportedAt: new Date().toISOString(), profiles, meta, fights };
  }

  async function importAll(data) {
    if (!data || typeof data !== 'object') throw new Error('JSON no válido');
    const db = await open();
    const tx = db.transaction(['profiles', 'meta', 'fights'], 'readwrite');
    tx.objectStore('profiles').clear();
    tx.objectStore('meta').clear();
    tx.objectStore('fights').clear();
    if (Array.isArray(data.profiles)) {
      data.profiles.forEach((p) => { if (p && p.id) tx.objectStore('profiles').put(p); });
    }
    if (data.meta && typeof data.meta === 'object') {
      Object.keys(data.meta).forEach((k) => tx.objectStore('meta').put({ key: k, val: data.meta[k] }));
    }
    if (Array.isArray(data.fights)) {
      data.fights.forEach((f) => { if (f && f.id) tx.objectStore('fights').put(f); });
    }
    return done(tx);
  }

  root.TDb = {
    open, getAll, put, del, getMeta, setMeta, clearStore, exportAll, importAll,
    isAvailable: () => available
  };
})(typeof self !== 'undefined' ? self : this);
