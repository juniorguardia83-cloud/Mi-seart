// Almacenamiento persistente en IndexedDB (sobrevive al cerrar la app y a las actualizaciones)
const DB = (() => {
  let db;
  const p = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const store = (n, m = 'readonly') => db.transaction(n, m).objectStore(n);

  async function open() {
    db = await new Promise((res, rej) => {
      const r = indexedDB.open('miseart', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('chars', { keyPath: 'id' });
        d.createObjectStore('msgs', { keyPath: 'id', autoIncrement: true }).createIndex('char', 'charId');
        d.createObjectStore('kv', { keyPath: 'k' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    try { await navigator.storage?.persist?.(); } catch (e) {}
  }

  const api = {
    open,
    allChars: () => p(store('chars').getAll()),
    putChar: (c) => p(store('chars', 'readwrite').put(c)),
    async delChar(id) { await p(store('chars', 'readwrite').delete(id)); await api.clearMsgs(id); },
    msgs: (charId) => p(store('msgs').index('char').getAll(charId)),
    addMsg: (m) => p(store('msgs', 'readwrite').add(m)),
    putMsg: (m) => p(store('msgs', 'readwrite').put(m)),
    delMsg: (id) => p(store('msgs', 'readwrite').delete(id)),
    async clearMsgs(charId) {
      const keys = await p(store('msgs').index('char').getAllKeys(charId));
      await new Promise((res, rej) => {
        const t = db.transaction('msgs', 'readwrite');
        keys.forEach((k) => t.objectStore('msgs').delete(k));
        t.oncomplete = res; t.onerror = () => rej(t.error);
      });
    },
    async get(k, def) { const r = await p(store('kv').get(k)); return r ? r.v : def; },
    set: (k, v) => p(store('kv', 'readwrite').put({ k, v })),

    async exportAll() {
      return {
        app: 'mi-seart', version: 1, date: new Date().toISOString(),
        chars: await api.allChars(),
        msgs: await p(store('msgs').getAll()),
        kv: await p(store('kv').getAll()),
      };
    },
    async importAll(data) {
      if (!data || data.app !== 'mi-seart') throw new Error('Archivo de respaldo no válido');
      await new Promise((res, rej) => {
        const t = db.transaction(['chars', 'msgs', 'kv'], 'readwrite');
        ['chars', 'msgs', 'kv'].forEach((n) => t.objectStore(n).clear());
        data.chars.forEach((c) => t.objectStore('chars').put(c));
        data.msgs.forEach((m) => t.objectStore('msgs').put(m));
        data.kv.forEach((x) => t.objectStore('kv').put(x));
        t.oncomplete = res; t.onerror = () => rej(t.error);
      });
    },
  };
  return api;
})();
