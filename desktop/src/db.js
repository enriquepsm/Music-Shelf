/**
 * Music Shelf — Persistence Layer (Tauri Desktop Folder + IndexedDB fallback)
 */
(function (global) {
  'use strict';

  const isTauri = Boolean(
    global.__TAURI__ &&
    global.__TAURI__.core &&
    typeof global.__TAURI__.core.invoke === 'function'
  );

  function tauriInvoke(cmd, args, options) {
    return global.__TAURI__.core.invoke(cmd, args, options);
  }

  function tauriConvertFileSrc(path) {
    if (!path) return '';
    return global.__TAURI__.core.convertFileSrc(path);
  }

  function guessImageExt(blob) {
    const type = (blob && blob.type) || '';
    if (type.includes('png')) return 'png';
    if (type.includes('webp')) return 'webp';
    if (type.includes('gif')) return 'gif';
    if (type.includes('svg')) return 'svg';
    return 'jpg';
  }

  function guessAudioExt(blob) {
    if (blob && typeof blob.name === 'string') {
      const m = blob.name.match(/\.([a-zA-Z0-9]{2,5})$/);
      if (m) return m[1].toLowerCase();
    }
    const type = (blob && blob.type) || '';
    if (type.includes('flac')) return 'flac';
    if (type.includes('wav')) return 'wav';
    if (type.includes('ogg')) return 'ogg';
    if (type.includes('mp4') || type.includes('m4a') || type.includes('aac')) return 'm4a';
    if (type.includes('webm')) return 'webm';
    return 'mp3';
  }

  // ==================== TAURI DESKTOP STORAGE ====================
  async function desktopGetAllAlbums() {
    const rawAlbums = await tauriInvoke('list_albums');
    return (rawAlbums || []).map((album) => {
      const mapped = {
        ...album,
        coverUrl: album.coverPath ? tauriConvertFileSrc(album.coverPath) : '',
        coverSize: Number(album.coverSize || 0),
        tracks: (album.tracks || []).map((t) => ({
          ...t,
          url: t.audioPath ? tauriConvertFileSrc(t.audioPath) : '',
          audioSize: Number(t.audioSize || 0)
        }))
      };
      return mapped;
    });
  }

  async function desktopSaveAlbum(album, onProgress) {
    let coverFile = album.coverFile || null;
    let coverPath = album.coverPath || '';
    let coverSize = Number(album.coverSize || 0);
    const totalTracks = (album.tracks || []).length;

    if (album.coverBlob instanceof Blob) {
      if (typeof onProgress === 'function') onProgress('Salvando capa...');
      const ext = guessImageExt(album.coverBlob);
      coverFile = `cover.${ext}`;
      const buf = await album.coverBlob.arrayBuffer();
      const info = await tauriInvoke('write_album_file', new Uint8Array(buf), {
        headers: {
          'x-album-id': album.id,
          'x-file-name': coverFile
        }
      });
      coverPath = info.path;
      coverSize = Number(info.size || buf.byteLength);
    }

    const cleanTracks = [];
    for (let i = 0; i < totalTracks; i++) {
      const t = album.tracks[i];
      let audioFile = t.audioFile || null;
      let audioPath = t.audioPath || '';
      let audioSize = Number(t.audioSize || 0);

      if (t.blob instanceof Blob) {
        if (typeof onProgress === 'function') {
          onProgress(`Salvando faixa ${i + 1}/${totalTracks}...`);
        }
        const ext = guessAudioExt(t.blob);
        audioFile = `${t.id}.${ext}`;
        const buf = await t.blob.arrayBuffer();
        const info = await tauriInvoke('write_album_file', new Uint8Array(buf), {
          headers: {
            'x-album-id': album.id,
            'x-file-name': audioFile
          }
        });
        audioPath = info.path;
        audioSize = Number(info.size || buf.byteLength);
      }

      cleanTracks.push({
        id: t.id,
        title: t.title,
        duration: t.duration || 0,
        audioFile,
        audioSize
      });

      // Hydrate runtime object so UI can play immediately without reloading
      t.audioFile = audioFile;
      t.audioPath = audioPath;
      t.audioSize = audioSize;
      t.url = audioPath ? tauriConvertFileSrc(audioPath) : t.url || '';
      delete t.blob;
    }

    const metaToSave = {
      id: album.id,
      title: album.title,
      artist: album.artist,
      year: album.year,
      genre: album.genre,
      hasCustomCover: Boolean(album.hasCustomCover),
      coverFile,
      coverSize,
      isDemo: false,
      createdAt: album.createdAt || Date.now(),
      tracks: cleanTracks
    };

    await tauriInvoke('save_album_meta', { album: metaToSave });

    album.coverFile = coverFile;
    album.coverPath = coverPath;
    album.coverSize = coverSize;
    album.coverUrl = coverPath ? `${tauriConvertFileSrc(coverPath)}?v=${Date.now()}` : album.coverUrl || '';
    delete album.coverBlob;

    return album;
  }

  async function desktopDeleteAlbum(id) {
    await tauriInvoke('delete_album_folder', { albumId: id });
  }

  async function desktopGetMeta(key) {
    return tauriInvoke('get_meta_value', { key });
  }

  async function desktopSetMeta(key, value) {
    return tauriInvoke('set_meta_value', { key, value });
  }

  // ==================== INDEXEDDB FALLBACK ====================
  const DB_NAME = 'MusicShelfDB';
  const DB_VERSION = 1;
  const ALBUMS_STORE = 'albums';
  const META_STORE = 'meta';

  let dbInstance = null;
  let openPromise = null;

  function openDB() {
    if (isTauri) return Promise.resolve(null);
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
        dbInstance.onclose = () => { dbInstance = null; };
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

  async function idbGetAllAlbums() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(ALBUMS_STORE, 'readonly');
      const req = tx.objectStore(ALBUMS_STORE).getAll();
      req.onsuccess = () => {
        const list = req.result || [];
        list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
        resolve(list);
      };
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error || new Error('Leitura abortada.'));
    });
  }

  async function idbSaveAlbum(album) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(ALBUMS_STORE, 'readwrite');
      tx.objectStore(ALBUMS_STORE).put(album);
      tx.oncomplete = () => resolve(album);
      tx.onerror = () => reject(tx.error || new Error('Erro ao salvar álbum.'));
      tx.onabort = () => reject(tx.error || new Error('Gravação abortada (possível falta de espaço).'));
    });
  }

  async function idbDeleteAlbum(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(ALBUMS_STORE, 'readwrite');
      tx.objectStore(ALBUMS_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Erro ao remover álbum.'));
      tx.onabort = () => reject(tx.error || new Error('Remoção abortada.'));
    });
  }

  async function idbGetMeta(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : null);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error || new Error('Leitura de metadados abortada.'));
    });
  }

  async function idbSetMeta(key, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(META_STORE, 'readwrite');
      tx.objectStore(META_STORE).put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Erro ao salvar metadados.'));
      tx.onabort = () => reject(tx.error || new Error('Gravação de metadados abortada.'));
    });
  }

  global.MusicShelfDB = {
    isDesktop: isTauri,
    openDB,
    getAllAlbums: isTauri ? desktopGetAllAlbums : idbGetAllAlbums,
    saveAlbum: isTauri ? desktopSaveAlbum : idbSaveAlbum,
    deleteAlbum: isTauri ? desktopDeleteAlbum : idbDeleteAlbum,
    getMeta: isTauri ? desktopGetMeta : idbGetMeta,
    setMeta: isTauri ? desktopSetMeta : idbSetMeta,
    getLibraryConfig: isTauri ? () => tauriInvoke('get_library_config') : async () => null,
    pickLibraryFolder: isTauri ? () => tauriInvoke('pick_library_folder') : async () => null,
    setLibraryDir: isTauri ? (path) => tauriInvoke('set_library_dir', { path }) : async () => null,
    openLibraryFolder: isTauri ? () => tauriInvoke('open_library_folder') : async () => null
  };
})(window);
