/**
 * Music Shelf — IndexedDB Persistence Layer
 * Stores albums, cover artwork blobs, and audio track blobs locally in the browser.
 */
(function (global) {
  'use strict';

  const DB_NAME = 'MusicShelfDB';
  const DB_VERSION = 1;
  const ALBUMS_STORE = 'albums';
  const META_STORE = 'meta';

  let dbInstance = null;
  let openPromise = null;

  function openDB() {
    if (dbInstance) return Promise.resolve(dbInstance);
    if (openPromise) return openPromise;

    openPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in global)) {
        openPromise = null;
        reject(new Error('IndexedDB não suportado neste navegador.'));
        return;
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(ALBUMS_STORE)) {
          const store = db.createObjectStore(ALBUMS_STORE, { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: 'key' });
        }
      };

      request.onblocked = () => {
        openPromise = null;
        reject(new Error('Banco de dados local bloqueado por outra aba.'));
      };

      request.onsuccess = (event) => {
        dbInstance = event.target.result;
        openPromise = null;

        dbInstance.onclose = () => {
          dbInstance = null;
        };
        dbInstance.onversionchange = () => {
          if (dbInstance) {
            dbInstance.close();
            dbInstance = null;
          }
        };

        resolve(dbInstance);
      };

      request.onerror = () => {
        openPromise = null;
        reject(request.error || new Error('Erro ao abrir IndexedDB.'));
      };
    });

    return openPromise;
  }

  async function getAllAlbums() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(ALBUMS_STORE, 'readonly');
      const store = tx.objectStore(ALBUMS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = req.result || [];
        list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
        resolve(list);
      };
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error || new Error('Leitura abortada.'));
    });
  }

  async function saveAlbum(album) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(ALBUMS_STORE, 'readwrite');
      const store = tx.objectStore(ALBUMS_STORE);
      store.put(album);
      tx.oncomplete = () => resolve(album);
      tx.onerror = () => reject(tx.error || new Error('Erro ao salvar álbum.'));
      tx.onabort = () => reject(tx.error || new Error('Gravação abortada (possível falta de espaço).'));
    });
  }

  async function deleteAlbum(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(ALBUMS_STORE, 'readwrite');
      const store = tx.objectStore(ALBUMS_STORE);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Erro ao remover álbum.'));
      tx.onabort = () => reject(tx.error || new Error('Remoção abortada.'));
    });
  }

  async function getMeta(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(META_STORE, 'readonly');
      const store = tx.objectStore(META_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : null);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error || new Error('Leitura de metadados abortada.'));
    });
  }

  async function setMeta(key, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(META_STORE, 'readwrite');
      const store = tx.objectStore(META_STORE);
      store.put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Erro ao salvar metadados.'));
      tx.onabort = () => reject(tx.error || new Error('Gravação de metadados abortada.'));
    });
  }

  global.MusicShelfDB = {
    openDB,
    getAllAlbums,
    saveAlbum,
    deleteAlbum,
    getMeta,
    setMeta
  };
})(window);
