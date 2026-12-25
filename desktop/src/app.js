/**
 * Music Shelf — Main Application Controller
 * Handles shelf rendering, filters, turntable playback, tracklist interaction,
 * and album upload / editing with IndexedDB persistence.
 */
(function () {
  'use strict';

  /* ========================================================================
     State
     ======================================================================== */
  const state = {
    albums: [],
    coverUrlMap: new Map(), // albumId -> objectURL
    currentAudioUrl: null,
    filters: {
      search: '',
      artist: '',
      year: '',
      genre: ''
    },
    shelfCols: 5,
    // Playback & view state
    viewingAlbumId: null,
    playingAlbumId: null,
    playingTrackIndex: -1,
    selectedTrackIndex: -1,
    playbackRequestId: 0,
    isPlaying: false,
    isTurntableOpen: false,
    isScrubbing: false,
    scrubTargetTime: null,
    lastVolume: 0.85,
    lastFocusedBeforeTurntable: null,
    lastFocusedBeforeModal: null,
    lastFocusedBeforeSettings: null,
    activeSettingsTab: 'playback',
    // Upload/edit draft state
    editingAlbumId: null,
    draftHasCustomCover: false,
    draftCoverBlob: null,
    draftCoverPreviewUrl: null,
    draftTracks: [], // { id, title, duration, blob }
    draftSessionId: 0,
    pendingAudioProbes: 0,
    // VFD Frequency Visualizer state
    isVisualizerOpen: false,
    vfdMode: 'bars', // 'bars' | 'peaks' | 'mirror'
    audioCtx: null,
    audioSourceNode: null,
    analyserNode: null,
    freqData: null,
    vfdRafId: null,
    vfdLastFrameTime: 0,
    vfdCtx: null,
    vfdBgCanvas: null,
    vfdGeom: null,
    vfdBinTable: null,
    vfdLevels: new Float32Array(32),
    vfdPeaks: new Float32Array(32),
    vfdPeakHoldMs: new Float32Array(32),
    // Playback settings: Output Device & 6-Band Equalizer
    outputDeviceId: '',
    outputDevices: [],
    eqFilters: [],
    eq: {
      enabled: false,
      activePreset: 'flat',
      gains: [0, 0, 0, 0, 0, 0],
      customPresets: [] // { id, name, gains: [6] }
    },
    eqDragBand: -1
  };

  /* ========================================================================
     DOM References
     ======================================================================== */
  const dom = {
    albumCount: document.getElementById('albumCount'),
    albumCountLabel: document.getElementById('albumCountLabel'),
    openSettingsBtn: document.getElementById('openSettingsBtn'),
    openUploadBtn: document.getElementById('openUploadBtn'),
    emptyAddBtn: document.getElementById('emptyAddBtn'),
    emptyResetFiltersBtn: document.getElementById('emptyResetFiltersBtn'),

    searchInput: document.getElementById('searchInput'),
    filterArtist: document.getElementById('filterArtist'),
    filterYear: document.getElementById('filterYear'),
    filterGenre: document.getElementById('filterGenre'),
    clearFiltersBtn: document.getElementById('clearFiltersBtn'),

    shelfWall: document.getElementById('shelfWall'),
    emptyState: document.getElementById('emptyState'),
    emptyStateTitle: document.getElementById('emptyStateTitle'),
    emptyStateDesc: document.getElementById('emptyStateDesc'),

    // Mini-player
    miniPlayer: document.getElementById('miniPlayer'),
    miniPlayerOpenBtn: document.getElementById('miniPlayerOpenBtn'),
    miniDisc: document.getElementById('miniDisc'),
    miniCover: document.getElementById('miniCover'),
    miniTrackTitle: document.getElementById('miniTrackTitle'),
    miniAlbumArtist: document.getElementById('miniAlbumArtist'),
    miniPrevBtn: document.getElementById('miniPrevBtn'),
    miniPlayPauseBtn: document.getElementById('miniPlayPauseBtn'),
    miniNextBtn: document.getElementById('miniNextBtn'),
    miniProgressFill: document.getElementById('miniProgressFill'),

    // Turntable Overlay
    turntableOverlay: document.getElementById('turntableOverlay'),
    turntableBackdrop: document.getElementById('turntableBackdrop'),
    closeTurntableBtn: document.getElementById('closeTurntableBtn'),
    turntableSettingsBtn: document.getElementById('turntableSettingsBtn'),
    editAlbumBtn: document.getElementById('editAlbumBtn'),
    deleteAlbumBtn: document.getElementById('deleteAlbumBtn'),

    playerAlbumCover: document.getElementById('playerAlbumCover'),
    playerAlbumGenre: document.getElementById('playerAlbumGenre'),
    playerAlbumTitle: document.getElementById('playerAlbumTitle'),
    playerAlbumArtist: document.getElementById('playerAlbumArtist'),
    playerAlbumYear: document.getElementById('playerAlbumYear'),
    playerTrackCount: document.getElementById('playerTrackCount'),
    tracklist: document.getElementById('tracklist'),

    turntableStage: document.querySelector('.turntable-stage'),
    turntableUnit: document.getElementById('turntableUnit'),
    vinylRecord: document.getElementById('vinylRecord'),
    vinylLabelCover: document.getElementById('vinylLabelCover'),
    tonearmAssembly: document.getElementById('tonearmAssembly'),
    playbackStatusText: document.getElementById('playbackStatusText'),
    stageTrackTitle: document.getElementById('stageTrackTitle'),

    // VFD Visualizer
    visualizerToggleBtn: document.getElementById('visualizerToggleBtn'),
    vfdVisualizerWrap: document.getElementById('vfdVisualizerWrap'),
    vfdCanvas: document.getElementById('vfdCanvas'),
    vfdModeButtons: document.querySelectorAll('[data-vfd-mode]'),

    // Bottom player bar
    barTrackTitle: document.getElementById('barTrackTitle'),
    barAlbumArtist: document.getElementById('barAlbumArtist'),
    prevTrackBtn: document.getElementById('prevTrackBtn'),
    playPauseBtn: document.getElementById('playPauseBtn'),
    nextTrackBtn: document.getElementById('nextTrackBtn'),
    currentTimeLabel: document.getElementById('currentTimeLabel'),
    totalTimeLabel: document.getElementById('totalTimeLabel'),
    progressBarWrap: document.getElementById('progressBarWrap'),
    progressFill: document.getElementById('progressFill'),
    progressThumb: document.getElementById('progressThumb'),
    volumeWrap: document.querySelector('.player-bar-volume'),
    muteBtn: document.getElementById('muteBtn'),
    volumeSlider: document.getElementById('volumeSlider'),

    // Upload / Edit Modal
    uploadModal: document.getElementById('uploadModal'),
    uploadModalBackdrop: document.getElementById('uploadModalBackdrop'),
    uploadModalTitle: document.getElementById('uploadModalTitle'),
    closeUploadModalBtn: document.getElementById('closeUploadModalBtn'),
    cancelUploadBtn: document.getElementById('cancelUploadBtn'),
    albumForm: document.getElementById('albumForm'),
    editAlbumId: document.getElementById('editAlbumId'),
    coverDropzone: document.getElementById('coverDropzone'),
    coverInput: document.getElementById('coverInput'),
    coverPreviewImg: document.getElementById('coverPreviewImg'),
    coverPlaceholder: document.getElementById('coverPlaceholder'),
    albumTitleInput: document.getElementById('albumTitleInput'),
    albumArtistInput: document.getElementById('albumArtistInput'),
    artistSuggestions: document.getElementById('artistSuggestions'),
    albumYearInput: document.getElementById('albumYearInput'),
    albumGenreInput: document.getElementById('albumGenreInput'),
    tracksDropzone: document.getElementById('tracksDropzone'),
    tracksInput: document.getElementById('tracksInput'),
    draftTrackCount: document.getElementById('draftTrackCount'),
    draftTracklist: document.getElementById('draftTracklist'),
    saveAlbumBtn: document.getElementById('saveAlbumBtn'),

    // Settings Modal
    settingsModal: document.getElementById('settingsModal'),
    settingsModalBackdrop: document.getElementById('settingsModalBackdrop'),
    closeSettingsModalBtn: document.getElementById('closeSettingsModalBtn'),
    settingsTabs: document.querySelectorAll('[data-settings-tab]'),
    settingsPanelPlayback: document.getElementById('settingsPanelPlayback'),
    settingsPanelStorage: document.getElementById('settingsPanelStorage'),
    storageTotalUsed: document.getElementById('storageTotalUsed'),
    storageQuotaLabel: document.getElementById('storageQuotaLabel'),
    storageBarFill: document.getElementById('storageBarFill'),
    storageAudioSize: document.getElementById('storageAudioSize'),
    storageCoverSize: document.getElementById('storageCoverSize'),
    storageItemCounts: document.getElementById('storageItemCounts'),
    storageAlbumsSection: document.getElementById('storageAlbumsSection'),
    storageAlbumList: document.getElementById('storageAlbumList'),
    storagePanelTitle: document.getElementById('storagePanelTitle'),
    storagePanelDesc: document.getElementById('storagePanelDesc'),
    desktopFolderCard: document.getElementById('desktopFolderCard'),
    desktopFolderBadge: document.getElementById('desktopFolderBadge'),
    desktopLibraryPath: document.getElementById('desktopLibraryPath'),
    chooseLibraryFolderBtn: document.getElementById('chooseLibraryFolderBtn'),
    openLibraryFolderBtn: document.getElementById('openLibraryFolderBtn'),
    resetLibraryFolderBtn: document.getElementById('resetLibraryFolderBtn'),

    // Playback Settings: Output Device & Equalizer
    outputDeviceSelect: document.getElementById('outputDeviceSelect'),
    outputDeviceHint: document.getElementById('outputDeviceHint'),
    chooseOutputDeviceBtn: document.getElementById('chooseOutputDeviceBtn'),
    autoplayAlbumToggle: document.getElementById('autoplayAlbumToggle'),
    eqEnabledToggle: document.getElementById('eqEnabledToggle'),
    eqStatusPill: document.getElementById('eqStatusPill'),
    eqCard: document.getElementById('eqCard'),
    eqPresetSelect: document.getElementById('eqPresetSelect'),
    eqDeletePresetBtn: document.getElementById('eqDeletePresetBtn'),
    eqSavePresetBtn: document.getElementById('eqSavePresetBtn'),
    eqSaveBar: document.getElementById('eqSaveBar'),
    eqPresetNameInput: document.getElementById('eqPresetNameInput'),
    eqConfirmSaveBtn: document.getElementById('eqConfirmSaveBtn'),
    eqCancelSaveBtn: document.getElementById('eqCancelSaveBtn'),
    eqGraphStage: document.getElementById('eqGraphStage'),
    eqGridLines: document.getElementById('eqGridLines'),
    eqCurveFill: document.getElementById('eqCurveFill'),
    eqCurveStroke: document.getElementById('eqCurveStroke'),
    eqHandlesLayer: document.getElementById('eqHandlesLayer'),
    eqDragTooltip: document.getElementById('eqDragTooltip'),
    eqResetBtn: document.getElementById('eqResetBtn'),

    coverLightboxModal: document.getElementById('coverLightboxModal'),
    coverLightboxBackdrop: document.getElementById('coverLightboxBackdrop'),
    closeCoverLightboxBtn: document.getElementById('closeCoverLightboxBtn'),
    coverLightboxImg: document.getElementById('coverLightboxImg'),
    coverLightboxTitle: document.getElementById('coverLightboxTitle'),
    coverLightboxArtist: document.getElementById('coverLightboxArtist'),

    trackPropertiesModal: document.getElementById('trackPropertiesModal'),
    trackPropsBackdrop: document.getElementById('trackPropsBackdrop'),
    closeTrackPropsBtn: document.getElementById('closeTrackPropsBtn'),
    trackPropsTitle: document.getElementById('trackPropsTitle'),
    trackPropsSubtitle: document.getElementById('trackPropsSubtitle'),
    trackPropFileType: document.getElementById('trackPropFileType'),
    trackPropFileSize: document.getElementById('trackPropFileSize'),
    trackPropAddedDate: document.getElementById('trackPropAddedDate'),
    trackPropBitrate: document.getElementById('trackPropBitrate'),
    trackPropSampleRate: document.getElementById('trackPropSampleRate'),
    trackPropChannels: document.getElementById('trackPropChannels'),
    trackPropFilePath: document.getElementById('trackPropFilePath'),
    revealTrackFileBtn: document.getElementById('revealTrackFileBtn'),

    albumContextMenu: document.getElementById('albumContextMenu'),
    ctxMenuTitle: document.getElementById('ctxMenuTitle'),
    ctxMenuArtist: document.getElementById('ctxMenuArtist'),
    ctxOpenAlbumBtn: document.getElementById('ctxOpenAlbumBtn'),
    ctxEditAlbumBtn: document.getElementById('ctxEditAlbumBtn'),
    ctxDeleteAlbumBtn: document.getElementById('ctxDeleteAlbumBtn'),

    toastContainer: document.getElementById('toastContainer'),
    audio: document.getElementById('audioEngine'),
    audioStandby: document.getElementById('audioEngineNext')
  };

  // Dual-Deck Gapless Playback state & helpers
  let gaplessTimer = null;
  let preloadedKey = null;
  let preloadedObjectUrl = null;

  function clearGaplessHandoff() {
    if (gaplessTimer) {
      clearTimeout(gaplessTimer);
      gaplessTimer = null;
    }
  }

  function preloadNextTrack() {
    if (!dom.audioStandby) return;
    const album = getAlbumById(state.playingAlbumId);
    const nextIdx = state.playingTrackIndex + 1;
    if (!album || !album.tracks || nextIdx >= album.tracks.length) {
      preloadedKey = null;
      if (preloadedObjectUrl) {
        URL.revokeObjectURL(preloadedObjectUrl);
        preloadedObjectUrl = null;
      }
      dom.audioStandby.removeAttribute('src');
      return;
    }

    const key = `${album.id}:${nextIdx}`;
    if (preloadedKey === key) return;

    if (preloadedObjectUrl) {
      URL.revokeObjectURL(preloadedObjectUrl);
      preloadedObjectUrl = null;
    }

    const nextTrack = album.tracks[nextIdx];
    dom.audioStandby.pause();
    if (nextTrack.blob) {
      preloadedObjectUrl = URL.createObjectURL(nextTrack.blob);
      dom.audioStandby.src = preloadedObjectUrl;
    } else if (nextTrack.url) {
      dom.audioStandby.src = nextTrack.url;
    } else {
      preloadedKey = null;
      return;
    }
    dom.audioStandby.currentTime = 0;
    dom.audioStandby.volume = dom.audio.volume;
    dom.audioStandby.muted = dom.audio.muted;
    dom.audioStandby.load();
    preloadedKey = key;
  }

  function triggerGaplessSwap() {
    clearGaplessHandoff();
    const album = getAlbumById(state.playingAlbumId);
    const nextIdx = state.playingTrackIndex + 1;
    if (!album || !album.tracks || nextIdx >= album.tracks.length) return false;
    const expectedKey = `${album.id}:${nextIdx}`;
    if (!dom.audioStandby || preloadedKey !== expectedKey || dom.audioStandby.readyState < 2) {
      return false;
    }

    const oldDeck = dom.audio;
    const newDeck = dom.audioStandby;

    // Start the preloaded next track immediately (zero gap)
    newDeck.currentTime = 0;
    newDeck.volume = oldDeck.volume;
    newDeck.muted = oldDeck.muted;
    const playPromise = newDeck.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {});
    }

    // Swap active and standby decks
    dom.audio = newDeck;
    dom.audioStandby = oldDeck;

    if (state.currentAudioUrl) {
      URL.revokeObjectURL(state.currentAudioUrl);
    }
    state.currentAudioUrl = preloadedObjectUrl;
    preloadedObjectUrl = null;
    preloadedKey = null;

    // Let the old deck finish its last ~35ms naturally, then stop cleanly
    setTimeout(() => {
      if (oldDeck !== dom.audio) {
        oldDeck.pause();
        oldDeck.currentTime = 0;
      }
    }, 60);

    state.playingTrackIndex = nextIdx;
    state.selectedTrackIndex = nextIdx;
    state.isPlaying = true;
    updateProgressUI(0, album.tracks[nextIdx].duration || newDeck.duration || 0);
    syncPlaybackUI();
    if (state.isTurntableOpen && state.activeAlbumId === album.id) {
      renderTracklist(album);
    }

    // Preload the track after next
    setTimeout(() => preloadNextTrack(), 120);
    return true;
  }

  function scheduleGaplessIfNearEnd() {
    if (!state.isPlaying || !dom.audioStandby || !preloadedKey) return;
    const dur = dom.audio.duration;
    const cur = dom.audio.currentTime;
    if (!Number.isFinite(dur) || dur <= 0) return;
    const remaining = dur - cur;
    // 40ms lead time absorbs WebView2 play() startup latency for true gapless handoff
    if (remaining <= 0.045) {
      triggerGaplessSwap();
    } else if (remaining <= 1.2 && !gaplessTimer) {
      const delayMs = Math.max(0, Math.round((remaining - 0.04) * 1000));
      gaplessTimer = setTimeout(() => {
        gaplessTimer = null;
        if (state.isPlaying) {
          triggerGaplessSwap();
        }
      }, delayMs);
    }
  }

  /* ========================================================================
     Utilities
     ======================================================================== */
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeText(str) {
    return String(str == null ? '' : str).trim().toLowerCase();
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  function cleanTrackFilename(filename) {
    const withoutExt = filename.replace(/\.[^/.]+$/, '');
    const cleaned = withoutExt
      .replace(/^\s*\d{1,3}\s*[-._)]\s*/, '')
      .replace(/_/g, ' ')
      .trim();
    return cleaned || withoutExt || 'Faixa sem título';
  }

  function generateId(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function getAlbumCoverUrl(album) {
    if (!album) return '';
    if (album.coverUrl) {
      return album.coverUrl;
    }
    if (state.coverUrlMap.has(album.id)) {
      return state.coverUrlMap.get(album.id);
    }
    const blob =
      album.coverBlob ||
      window.MusicShelfDemo.generateDefaultCoverBlob(album.title, album.artist, album.year);
    const url = URL.createObjectURL(blob);
    state.coverUrlMap.set(album.id, url);
    return url;
  }

  function revokeAlbumCoverUrl(albumId) {
    if (state.coverUrlMap.has(albumId)) {
      URL.revokeObjectURL(state.coverUrlMap.get(albumId));
      state.coverUrlMap.delete(albumId);
    }
  }

  function getAlbumById(id) {
    return state.albums.find((a) => a.id === id) || null;
  }

  function showToast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    dom.toastContainer.appendChild(el);

    setTimeout(() => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 260);
    }, 3100);
  }

  function probeAudioDuration(fileOrBlob) {
    return new Promise((resolve) => {
      const tempAudio = document.createElement('audio');
      const url = URL.createObjectURL(fileOrBlob);
      let settled = false;

      const finish = (dur) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        tempAudio.onloadedmetadata = null;
        tempAudio.onerror = null;
        tempAudio.removeAttribute('src');
        URL.revokeObjectURL(url);
        resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
      };

      const timer = setTimeout(() => finish(0), 4000);
      tempAudio.preload = 'metadata';
      tempAudio.onloadedmetadata = () => finish(tempAudio.duration);
      tempAudio.onerror = () => finish(0);
      tempAudio.src = url;
    });
  }

  /* ========================================================================
     Persistence & Bootstrap
     ======================================================================== */
  async function loadLibrary() {
    await loadPlaybackSettings();
    try {
      const storedAlbums = await window.MusicShelfDB.getAllAlbums();
      const userAlbums = [];

      // Remove any previously seeded demo albums from IndexedDB
      for (const album of storedAlbums) {
        if (album.isDemo || String(album.id || '').startsWith('demo-')) {
          try {
            await window.MusicShelfDB.deleteAlbum(album.id);
          } catch (_) {
            // ignore cleanup errors
          }
        } else {
          userAlbums.push(album);
        }
      }

      let savedOrder = null;
      try {
        savedOrder = await window.MusicShelfDB.getMeta('albumOrder');
      } catch (_) {
        savedOrder = null;
      }

      if (Array.isArray(savedOrder) && savedOrder.length > 0) {
        const orderIndex = new Map();
        savedOrder.forEach((id, idx) => orderIndex.set(id, idx));
        userAlbums.sort((a, b) => {
          const ia = orderIndex.has(a.id) ? orderIndex.get(a.id) : Number.MAX_SAFE_INTEGER;
          const ib = orderIndex.has(b.id) ? orderIndex.get(b.id) : Number.MAX_SAFE_INTEGER;
          if (ia !== ib) return ia - ib;
          return (a.createdAt || 0) - (b.createdAt || 0);
        });
      }

      state.albums = userAlbums;
    } catch (err) {
      console.warn('Fallback para armazenamento em memória:', err);
      state.albums = [];
    }

    populateFilterOptions();
    updateShelfColumns();
    renderShelf();
  }

  /* ========================================================================
     Filters (Case-insensitive, orphan-safe)
     ======================================================================== */
  function populateFilterOptions() {
    const artistMap = new Map(); // normalized -> display label
    const yearSet = new Set();
    const genreMap = new Map(); // normalized -> display label

    state.albums.forEach((album) => {
      const aNorm = normalizeText(album.artist);
      if (aNorm && !artistMap.has(aNorm)) artistMap.set(aNorm, album.artist.trim());

      if (album.year) yearSet.add(String(album.year));

      const gNorm = normalizeText(album.genre);
      if (gNorm && !genreMap.has(gNorm)) genreMap.set(gNorm, album.genre.trim());
    });

    const sortedArtists = Array.from(artistMap.entries()).sort((a, b) =>
      a[1].localeCompare(b[1], 'pt-BR')
    );
    const sortedYears = Array.from(yearSet)
      .sort((a, b) => Number(b) - Number(a))
      .map((y) => [y, y]);
    const sortedGenres = Array.from(genreMap.entries()).sort((a, b) =>
      a[1].localeCompare(b[1], 'pt-BR')
    );

    state.filters.artist = fillSelect(
      dom.filterArtist,
      'Todos os artistas',
      sortedArtists,
      state.filters.artist
    );
    state.filters.year = fillSelect(
      dom.filterYear,
      'Todos os anos',
      sortedYears,
      state.filters.year
    );
    state.filters.genre = fillSelect(
      dom.filterGenre,
      'Todos os estilos',
      sortedGenres,
      state.filters.genre
    );

    // Update artist datalist suggestions in upload modal
    dom.artistSuggestions.innerHTML = '';
    sortedArtists.forEach(([, label]) => {
      const opt = document.createElement('option');
      opt.value = label;
      dom.artistSuggestions.appendChild(opt);
    });
  }

  function fillSelect(selectEl, defaultLabel, entries, currentValue) {
    selectEl.innerHTML = '';
    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = defaultLabel;
    selectEl.appendChild(defaultOpt);

    const validValues = new Set();
    entries.forEach(([value, label]) => {
      validValues.add(value);
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = label;
      selectEl.appendChild(opt);
    });

    if (currentValue && validValues.has(currentValue)) {
      selectEl.value = currentValue;
      return currentValue;
    }

    selectEl.value = '';
    return '';
  }

  function hasActiveFilters() {
    return Boolean(
      state.filters.search.trim() ||
        state.filters.artist ||
        state.filters.year ||
        state.filters.genre
    );
  }

  function getFilteredAlbums() {
    const q = normalizeText(state.filters.search);
    return state.albums.filter((album) => {
      if (state.filters.artist && normalizeText(album.artist) !== state.filters.artist) return false;
      if (state.filters.year && String(album.year) !== state.filters.year) return false;
      if (state.filters.genre && normalizeText(album.genre) !== state.filters.genre) return false;

      if (q) {
        const matchMeta =
          normalizeText(album.title).includes(q) ||
          normalizeText(album.artist).includes(q) ||
          normalizeText(album.genre).includes(q) ||
          String(album.year || '').includes(q);
        const matchTrack = (album.tracks || []).some((t) => normalizeText(t.title).includes(q));
        if (!matchMeta && !matchTrack) return false;
      }

      return true;
    });
  }

  function clearFilters() {
    state.filters = { search: '', artist: '', year: '', genre: '' };
    dom.searchInput.value = '';
    dom.filterArtist.value = '';
    dom.filterYear.value = '';
    dom.filterGenre.value = '';
    renderShelf();
  }

  /* ========================================================================
     Wooden Vinyl Shelf Rendering
     ======================================================================== */
  function computeShelfCols() {
    const w = window.innerWidth;
    if (w >= 1180) return 5;
    if (w >= 920) return 4;
    if (w >= 640) return 3;
    return 2;
  }

  function updateShelfColumns() {
    const nextCols = computeShelfCols();
    if (nextCols !== state.shelfCols) {
      state.shelfCols = nextCols;
      renderShelf();
    }
  }

  function renderShelf() {
    const filtered = getFilteredAlbums();
    const filtering = hasActiveFilters();

    dom.clearFiltersBtn.hidden = !filtering;
    dom.albumCount.textContent = String(filtered.length);
    if (dom.albumCountLabel) {
      dom.albumCountLabel.textContent = filtered.length === 1 ? 'disco' : 'discos';
    }

    dom.shelfWall.innerHTML = '';

    if (filtered.length === 0) {
      dom.emptyState.hidden = false;
      if (filtering && state.albums.length > 0) {
        dom.emptyStateTitle.textContent = 'Nenhum vinil encontrado';
        dom.emptyStateDesc.textContent =
          'Não há discos correspondentes aos filtros selecionados. Tente outro artista, ano ou estilo.';
        dom.emptyResetFiltersBtn.hidden = false;
      } else {
        dom.emptyStateTitle.textContent = 'Sua prateleira está vazia';
        dom.emptyStateDesc.textContent =
          'Faça o upload das suas músicas e capas para montar sua coleção de discos de vinil.';
        dom.emptyResetFiltersBtn.hidden = true;
      }
      return;
    }

    dom.emptyState.hidden = true;

    const cols = state.shelfCols;
    for (let i = 0; i < filtered.length; i += cols) {
      const slice = filtered.slice(i, i + cols);
      const rowEl = document.createElement('div');
      rowEl.className = 'shelf-row';

      const recordsGrid = document.createElement('div');
      recordsGrid.className = 'shelf-records';
      recordsGrid.style.setProperty('--shelf-cols', String(cols));

      slice.forEach((album) => {
        recordsGrid.appendChild(createVinylCard(album));
      });

      const plankEl = document.createElement('div');
      plankEl.className = 'shelf-plank';
      plankEl.setAttribute('aria-hidden', 'true');

      rowEl.appendChild(recordsGrid);
      rowEl.appendChild(plankEl);
      dom.shelfWall.appendChild(rowEl);
    }
  }

  function createPlayingBadgeHtml(isPlaying) {
    return `<span class="vinyl-playing-badge">
      <span class="eq-bars" aria-hidden="true"><span></span><span></span><span></span></span>
      ${isPlaying ? 'Tocando' : 'Pausado'}
    </span>`;
  }

  function createVinylCard(album) {
    const coverUrl = getAlbumCoverUrl(album);
    const isPlayingAlbum = state.playingAlbumId === album.id;

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'vinyl-card';
    if (isPlayingAlbum) {
      card.classList.add('is-playing-album');
      if (!state.isPlaying) card.classList.add('is-paused');
    }
    card.dataset.albumId = album.id;
    card.setAttribute(
      'aria-label',
      `Abrir e tocar ${album.title} de ${album.artist} (${album.year})`
    );

    card.innerHTML = `
      <div class="vinyl-sleeve-wrap">
        <div class="vinyl-disc-peek" aria-hidden="true">
          <div class="vinyl-disc-peek-label">
            <img src="${coverUrl}" alt="" loading="lazy" />
          </div>
        </div>
        <div class="vinyl-sleeve">
          <img src="${coverUrl}" alt="Capa do álbum ${escapeHtml(album.title)}" loading="lazy" />
          ${isPlayingAlbum ? createPlayingBadgeHtml(state.isPlaying) : ''}
          <div class="vinyl-hold-bar" aria-hidden="true"><div class="vinyl-hold-bar-fill"></div></div>
          <div class="vinyl-hover-caption">
            <span class="vinyl-caption-title">${escapeHtml(album.title)}</span>
            <span class="vinyl-caption-artist">${escapeHtml(album.artist)}</span>
            <div class="vinyl-caption-tags">
              <span>${escapeHtml(album.genre)}</span>
              <span>${escapeHtml(String(album.year))}</span>
            </div>
          </div>
        </div>
      </div>
      <div class="vinyl-shelf-shadow" aria-hidden="true"></div>
    `;

    card.addEventListener('click', (e) => {
      if (dragReorder.suppressClick) {
        e.preventDefault();
        dragReorder.suppressClick = false;
        return;
      }
      closeAlbumContextMenu();
      openTurntableForAlbum(album.id);
    });

    card.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cancelPendingHold();
      openAlbumContextMenu(album, e.clientX, e.clientY);
    });

    card.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (state.albums.length < 2) return;
      closeAlbumContextMenu();
      startHoldToReorder(album, card, e);
    });

    return card;
  }

  /**
   * Lightweight in-place update of playing/paused state on the shelf
   * so play/pause never destroys DOM nodes or breaks hover state.
   */
  function updateShelfPlayingState() {
    const cards = dom.shelfWall.querySelectorAll('.vinyl-card');
    cards.forEach((card) => {
      const isPlayingAlbum = card.dataset.albumId === state.playingAlbumId;
      card.classList.toggle('is-playing-album', isPlayingAlbum);
      card.classList.toggle('is-paused', isPlayingAlbum && !state.isPlaying);

      const sleeve = card.querySelector('.vinyl-sleeve');
      if (!sleeve) return;

      const existingBadge = sleeve.querySelector('.vinyl-playing-badge');
      if (isPlayingAlbum) {
        if (existingBadge) {
          existingBadge.outerHTML = createPlayingBadgeHtml(state.isPlaying);
        } else {
          sleeve.insertAdjacentHTML('beforeend', createPlayingBadgeHtml(state.isPlaying));
        }
      } else if (existingBadge) {
        existingBadge.remove();
      }
    });
  }

  /* ========================================================================
     Turntable Stage & Audio Playback Engine
     ======================================================================== */
  function openTurntableForAlbum(albumId) {
    const album = getAlbumById(albumId);
    if (!album) return;

    state.lastFocusedBeforeTurntable = document.activeElement;
    const isSameAlbum = state.playingAlbumId === album.id;
    state.viewingAlbumId = album.id;
    state.isTurntableOpen = true;
    dom.turntableOverlay.hidden = false;
    document.body.classList.add('modal-open');
    dom.miniPlayer.hidden = true;

    if (!isSameAlbum) {
      state.playingAlbumId = album.id;
      state.playingTrackIndex = -1;
      state.selectedTrackIndex = 0;
      populateTurntableView(album);

      if (album.tracks && album.tracks.length > 0) {
        loadAndPlayTrack(0, state.autoplayOnAlbumClick !== false);
      } else {
        stopPlayback(false);
        showToast('Este álbum ainda não possui faixas.');
      }
    } else {
      populateTurntableView(album);
      if (!state.isPlaying && state.autoplayOnAlbumClick !== false && album.tracks && album.tracks.length > 0) {
        if (state.playingTrackIndex < 0) {
          loadAndPlayTrack(0, true);
        } else {
          togglePlayPause(true);
        }
      } else {
        syncPlaybackUI();
      }
    }

    if (state.isVisualizerOpen) {
      ensureAudioAnalyser();
      startVisualizerLoop();
    }

    setTimeout(() => dom.closeTurntableBtn.focus(), 60);
  }

  function closeTurntable() {
    state.isTurntableOpen = false;
    state.viewingAlbumId = null;
    stopVisualizerLoop();
    dom.turntableOverlay.hidden = true;
    document.body.classList.remove('modal-open');
    updateMiniPlayer();
    updateShelfPlayingState();

    if (
      state.lastFocusedBeforeTurntable &&
      typeof state.lastFocusedBeforeTurntable.focus === 'function' &&
      document.contains(state.lastFocusedBeforeTurntable)
    ) {
      state.lastFocusedBeforeTurntable.focus();
    }
    state.lastFocusedBeforeTurntable = null;
  }

  function formatAlbumDuration(totalSeconds) {
    if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '';
    const rounded = Math.round(totalSeconds);
    const hours = Math.floor(rounded / 3600);
    const mins = Math.floor((rounded % 3600) / 60);
    const secs = rounded % 60;
    const pad = (n) => String(n).padStart(2, '0');
    if (hours > 0) {
      return `${hours}:${pad(mins)}:${pad(secs)}`;
    }
    return `${mins}:${pad(secs)}`;
  }

  function updateAlbumTrackCountAndDuration(album) {
    const tracks = (album && album.tracks) || [];
    const count = tracks.length;
    const totalSecs = tracks.reduce((sum, t) => sum + (Number.isFinite(t.duration) && t.duration > 0 ? t.duration : 0), 0);
    const durLabel = formatAlbumDuration(totalSecs);
    dom.playerTrackCount.textContent = durLabel
      ? `${count} ${count === 1 ? 'faixa' : 'faixas'} • ${durLabel}`
      : `${count} ${count === 1 ? 'faixa' : 'faixas'}`;
  }

  function populateTurntableView(album) {
    const coverUrl = getAlbumCoverUrl(album);
    dom.playerAlbumCover.src = coverUrl;
    dom.playerAlbumCover.alt = `Capa de ${album.title}`;
    dom.vinylLabelCover.src = coverUrl;
    dom.playerAlbumGenre.textContent = album.genre || 'Vinil';
    dom.playerAlbumTitle.textContent = album.title;
    dom.playerAlbumArtist.textContent = album.artist;
    dom.playerAlbumYear.textContent = String(album.year || '');
    updateAlbumTrackCountAndDuration(album);

    renderTracklist(album);
  }

  function renderTracklist(album) {
    dom.tracklist.innerHTML = '';

    (album.tracks || []).forEach((track, index) => {
      const li = document.createElement('li');
      li.className = 'track-item';
      li.setAttribute('role', 'option');
      li.dataset.trackIndex = String(index);
      li.tabIndex = 0;

      const isActive = state.playingAlbumId === album.id && state.playingTrackIndex === index;
      const isSelected = state.selectedTrackIndex === index;

      li.setAttribute('aria-selected', isActive ? 'true' : 'false');
      if (isActive) {
        li.classList.add('is-active');
        if (!state.isPlaying) li.classList.add('is-paused');
      } else if (isSelected) {
        li.classList.add('is-selected');
      }

      const numHtml = isActive
        ? `<span class="eq-bars" aria-hidden="true"><span></span><span></span><span></span></span>`
        : String(index + 1).padStart(2, '0');

      li.innerHTML = `
        <span class="track-num">${numHtml}</span>
        <span class="track-name">${escapeHtml(track.title)}</span>
        <span class="track-duration">${track.duration ? formatTime(track.duration) : '--:--'}</span>
      `;

      dom.tracklist.appendChild(li);
    });
  }

  /**
   * Updates tracklist classes & active indicator in-place (never destroys DOM nodes,
   * preserving native double-click, keyboard focus, and scroll position).
   */
  function updateTracklistHighlights() {
    const items = dom.tracklist.querySelectorAll('.track-item');
    items.forEach((li) => {
      const index = Number(li.dataset.trackIndex);
      const isActive =
        state.viewingAlbumId === state.playingAlbumId && state.playingTrackIndex === index;
      const isSelected = state.selectedTrackIndex === index;

      li.classList.toggle('is-active', isActive);
      li.classList.toggle('is-paused', isActive && !state.isPlaying);
      li.classList.toggle('is-selected', !isActive && isSelected);
      li.setAttribute('aria-selected', isActive ? 'true' : 'false');

      const numEl = li.querySelector('.track-num');
      if (numEl) {
        if (isActive) {
          if (!numEl.querySelector('.eq-bars')) {
            numEl.innerHTML =
              '<span class="eq-bars" aria-hidden="true"><span></span><span></span><span></span></span>';
          }
        } else {
          numEl.textContent = String(index + 1).padStart(2, '0');
        }
      }
    });
  }

  function loadAndPlayTrack(trackIndex, autoplay) {
    const album = getAlbumById(state.playingAlbumId);
    if (!album || !album.tracks || album.tracks.length === 0) return;

    const reqId = ++state.playbackRequestId;
    const clampedIdx = Math.max(0, Math.min(trackIndex, album.tracks.length - 1));
    const track = album.tracks[clampedIdx];
    state.playingTrackIndex = clampedIdx;
    state.selectedTrackIndex = clampedIdx;

    if (state.currentAudioUrl) {
      URL.revokeObjectURL(state.currentAudioUrl);
      state.currentAudioUrl = null;
    }

    if (track.blob) {
      state.currentAudioUrl = URL.createObjectURL(track.blob);
      dom.audio.src = state.currentAudioUrl;
    } else if (track.url) {
      dom.audio.src = track.url;
    } else {
      dom.audio.pause();
      dom.audio.removeAttribute('src');
      state.isPlaying = false;
      syncPlaybackUI();
      showToast('Arquivo de áudio indisponível para esta faixa.');
      return;
    }

    dom.audio.currentTime = 0;
    updateProgressUI(0, track.duration || 0);
    clearGaplessHandoff();
    preloadNextTrack();

    if (autoplay) {
      if (state.isVisualizerOpen || state.eq.enabled) {
        ensureAudioAnalyser();
      } else if (state.audioCtx && state.audioCtx.state === 'suspended') {
        state.audioCtx.resume().catch(() => {});
      }
      const playPromise = dom.audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (reqId !== state.playbackRequestId) return;
            state.isPlaying = !dom.audio.paused;
            syncPlaybackUI();
          })
          .catch((err) => {
            if (reqId !== state.playbackRequestId) return;
            if (err && err.name === 'AbortError') return;
            state.isPlaying = false;
            syncPlaybackUI();
          });
      } else {
        state.isPlaying = !dom.audio.paused;
        syncPlaybackUI();
      }
    } else {
      dom.audio.pause();
      state.isPlaying = false;
      syncPlaybackUI();
    }
  }

  function togglePlayPause(forcePlay) {
    const album = getAlbumById(state.playingAlbumId);
    if (!album || !album.tracks || album.tracks.length === 0) return;

    if (state.playingTrackIndex < 0) {
      loadAndPlayTrack(0, true);
      return;
    }

    const shouldPlay = typeof forcePlay === 'boolean' ? forcePlay : dom.audio.paused;

    if (shouldPlay) {
      if (state.isVisualizerOpen || state.eq.enabled) {
        ensureAudioAnalyser();
      } else if (state.audioCtx && state.audioCtx.state === 'suspended') {
        state.audioCtx.resume().catch(() => {});
      }
      const reqId = ++state.playbackRequestId;
      const p = dom.audio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (reqId !== state.playbackRequestId) return;
          state.isPlaying = !dom.audio.paused;
          syncPlaybackUI();
        }).catch((err) => {
          if (reqId !== state.playbackRequestId) return;
          if (err && err.name === 'AbortError') return;
          state.isPlaying = false;
          syncPlaybackUI();
        });
      }
    } else {
      dom.audio.pause();
      state.isPlaying = false;
      syncPlaybackUI();
    }
  }

  function playPreviousTrack() {
    const album = getAlbumById(state.playingAlbumId);
    if (!album || !album.tracks || album.tracks.length === 0) return;

    if (state.playingTrackIndex > 0) {
      loadAndPlayTrack(state.playingTrackIndex - 1, true);
    } else {
      dom.audio.currentTime = 0;
      togglePlayPause(true);
    }
  }

  function playNextTrack(fromAutoEnd) {
    const album = getAlbumById(state.playingAlbumId);
    if (!album || !album.tracks || album.tracks.length === 0) return;

    const nextIdx = state.playingTrackIndex + 1;
    if (nextIdx < album.tracks.length) {
      loadAndPlayTrack(nextIdx, true);
    } else if (fromAutoEnd) {
      state.isPlaying = false;
      dom.audio.pause();
      syncPlaybackUI();
    } else {
      loadAndPlayTrack(0, true);
    }
  }

  function stopPlayback(clearAlbumId = true) {
    state.playbackRequestId++;
    dom.audio.pause();
    dom.audio.removeAttribute('src');
    dom.audio.load();
    if (state.currentAudioUrl) {
      URL.revokeObjectURL(state.currentAudioUrl);
      state.currentAudioUrl = null;
    }
    state.isPlaying = false;
    if (clearAlbumId) {
      state.playingAlbumId = null;
    }
    state.playingTrackIndex = -1;
    state.selectedTrackIndex = -1;
    updateProgressUI(0, 0);
    syncPlaybackUI();
  }

  let lastPreventSleepState = null;
  function syncDesktopSleepPrevention(shouldPrevent) {
    const next = Boolean(shouldPrevent);
    if (next === lastPreventSleepState) return;
    lastPreventSleepState = next;
    if (window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function') {
      window.__TAURI__.core.invoke('set_prevent_sleep', { prevent: next }).catch(() => {});
      window.__TAURI__.core.invoke('set_taskbar_playing', { playing: next }).catch(() => {});
    }
  }
  window.addEventListener('beforeunload', () => syncDesktopSleepPrevention(false));

  if (window.__TAURI__ && window.__TAURI__.event && typeof window.__TAURI__.event.listen === 'function') {
    window.__TAURI__.event.listen('media-control', (event) => {
      const action = event && event.payload;
      if (action === 'prev') {
        if (state.playingAlbumId) playPreviousTrack();
      } else if (action === 'playpause') {
        if (state.playingAlbumId) togglePlayPause();
      } else if (action === 'next') {
        if (state.playingAlbumId) playNextTrack(false);
      }
    }).catch(() => {});
  }

  let lastMediaSessionKey = '';
  let mediaSessionHandlersBound = false;

  function bindMediaSessionHandlers() {
    if (mediaSessionHandlersBound || !('mediaSession' in navigator)) return;
    mediaSessionHandlersBound = true;
    const ms = navigator.mediaSession;
    const safeSet = (action, handler) => {
      try {
        ms.setActionHandler(action, handler);
      } catch (_) {}
    };
    safeSet('play', () => {
      if (!state.isPlaying && state.playingAlbumId) togglePlayPause(true);
    });
    safeSet('pause', () => {
      if (state.isPlaying) togglePlayPause(false);
    });
    safeSet('previoustrack', () => {
      if (state.playingAlbumId) playPreviousTrack();
    });
    safeSet('nexttrack', () => {
      if (state.playingAlbumId) playNextTrack(false);
    });
    safeSet('seekto', (details) => {
      if (details && Number.isFinite(details.seekTime) && dom.audio) {
        dom.audio.currentTime = Math.max(0, details.seekTime);
        updateProgressUI(dom.audio.currentTime, dom.audio.duration);
      }
    });
  }

  function syncMediaSession(album, track) {
    if (!('mediaSession' in navigator)) return;
    bindMediaSessionHandlers();
    const ms = navigator.mediaSession;

    if (!album || !track) {
      ms.playbackState = 'none';
      if (lastMediaSessionKey !== '') {
        lastMediaSessionKey = '';
        try {
          ms.metadata = null;
        } catch (_) {}
      }
      return;
    }

    ms.playbackState = state.isPlaying ? 'playing' : 'paused';

    const coverUrl = getAlbumCoverUrl(album);
    const metaKey = `${album.id}|${track.id || state.playingTrackIndex}|${track.title}|${album.artist}|${coverUrl}`;
    if (metaKey !== lastMediaSessionKey && typeof MediaMetadata === 'function') {
      lastMediaSessionKey = metaKey;
      try {
        ms.metadata = new MediaMetadata({
          title: track.title || 'Faixa',
          artist: album.artist || 'Music Shelf',
          album: album.title || '',
          artwork: coverUrl
            ? [{ src: coverUrl, sizes: '512x512' }]
            : []
        });
      } catch (_) {}
    }

    if (typeof ms.setPositionState === 'function') {
      const dur = Number.isFinite(dom.audio.duration) && dom.audio.duration > 0
        ? dom.audio.duration
        : (track.duration || 0);
      if (dur > 0) {
        try {
          ms.setPositionState({
            duration: dur,
            playbackRate: dom.audio.playbackRate || 1,
            position: Math.min(dur, Math.max(0, dom.audio.currentTime || 0))
          });
        } catch (_) {}
      }
    }
  }

  function syncPlaybackUI() {
    syncDesktopSleepPrevention(state.isPlaying);
    const album = getAlbumById(state.playingAlbumId);
    const track = album && album.tracks ? album.tracks[state.playingTrackIndex] : null;
    syncMediaSession(album, track);

    // Turntable spinning & tonearm angle
    dom.turntableUnit.classList.toggle('is-spinning', state.isPlaying);
    dom.playbackStatusText.textContent = state.isPlaying ? 'REPRODUZINDO' : 'PAUSADO';
    updateTonearmAngle();

    // Play/Pause button states & dynamic accessible labels
    const toggleLabel = state.isPlaying ? 'Pausar música' : 'Reproduzir música';
    dom.playPauseBtn.classList.toggle('is-playing', state.isPlaying);
    dom.playPauseBtn.setAttribute('aria-label', toggleLabel);
    dom.playPauseBtn.title = `${toggleLabel} (Espaço)`;

    dom.miniPlayPauseBtn.classList.toggle('is-playing', state.isPlaying);
    dom.miniPlayPauseBtn.setAttribute('aria-label', toggleLabel);
    dom.miniPlayPauseBtn.title = toggleLabel;

    // Track titles
    const trackTitle = track ? track.title : '—';
    const albumArtist = album ? `${album.title} • ${album.artist}` : '—';
    dom.stageTrackTitle.textContent = trackTitle;
    dom.barTrackTitle.textContent = trackTitle;
    dom.barAlbumArtist.textContent = albumArtist;

    // In-place tracklist highlight (preserves dblclick & focus)
    if (state.isTurntableOpen) {
      updateTracklistHighlights();
    }

    updateMiniPlayer();
    updateShelfPlayingState();
  }

  function updateTonearmAngle() {
    if (!state.isPlaying) {
      dom.tonearmAssembly.style.setProperty('--arm-angle', '-5deg');
      return;
    }
    const duration = dom.audio.duration || 1;
    const ratio = Math.max(0, Math.min(1, (dom.audio.currentTime || 0) / duration));
    // Smoothly sweeps from outer vinyl groove (20deg) to inner groove (36deg)
    const angle = 20 + ratio * 16;
    dom.tonearmAssembly.style.setProperty('--arm-angle', `${angle.toFixed(2)}deg`);
  }

  function updateProgressUI(currentTime, duration) {
    const safeDur = Number.isFinite(duration) && duration > 0 ? duration : 0;
    const safeCur = Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0;
    const pct = safeDur > 0 ? Math.min(100, Math.max(0, (safeCur / safeDur) * 100)) : 0;

    dom.currentTimeLabel.textContent = formatTime(safeCur);
    dom.totalTimeLabel.textContent = formatTime(safeDur);
    dom.progressFill.style.width = `${pct}%`;
    dom.progressThumb.style.left = `${pct}%`;
    dom.progressBarWrap.setAttribute('aria-valuenow', String(Math.round(pct)));
    dom.miniProgressFill.style.width = `${pct}%`;

    if (state.isPlaying && !state.isScrubbing) {
      updateTonearmAngle();
    }
  }

  function updateMiniPlayer() {
    const album = getAlbumById(state.playingAlbumId);
    const track = album && album.tracks ? album.tracks[state.playingTrackIndex] : null;

    if (!album || !track || state.isTurntableOpen) {
      dom.miniPlayer.hidden = true;
      return;
    }

    dom.miniPlayer.hidden = false;
    dom.miniCover.src = getAlbumCoverUrl(album);
    dom.miniTrackTitle.textContent = track.title;
    dom.miniAlbumArtist.textContent = `${album.title} — ${album.artist}`;
    dom.miniDisc.classList.toggle('is-spinning', state.isPlaying);
    dom.miniPlayPauseBtn.classList.toggle('is-playing', state.isPlaying);
  }

  /* ========================================================================
     Audio Output Device & 6-Band Equalizer (Web Audio API)
     ======================================================================== */
  const EQ_BANDS = [
    { freq: 60, label: '60Hz', type: 'lowshelf' },
    { freq: 150, label: '150Hz', type: 'peaking', q: 1.1 },
    { freq: 400, label: '400Hz', type: 'peaking', q: 1.1 },
    { freq: 1000, label: '1KHz', type: 'peaking', q: 1.1 },
    { freq: 2400, label: '2.4KHz', type: 'peaking', q: 1.1 },
    { freq: 15000, label: '15KHz', type: 'highshelf' }
  ];

  const EQ_BUILTIN_PRESETS = [
    { id: 'flat', name: 'Flat (Padrão)', gains: [0, 0, 0, 0, 0, 0] },
    { id: 'warm-vinyl', name: 'Vinil Quente', gains: [3.5, 2.5, 1.0, 0.0, -1.0, -2.0] },
    { id: 'bass-boost', name: 'Grave Reforçado', gains: [6.0, 4.5, 1.5, 0.0, 0.5, 1.0] },
    { id: 'acoustic', name: 'Acústico', gains: [2.5, 1.5, 0.5, 2.0, 3.0, 2.0] },
    { id: 'rock', name: 'Rock', gains: [4.5, 2.5, -1.0, 1.5, 3.5, 4.0] },
    { id: 'jazz', name: 'Jazz', gains: [2.0, 1.0, 2.5, 1.5, -0.5, 1.5] },
    { id: 'electronic', name: 'Eletrônica', gains: [5.5, 3.0, -1.5, 0.5, 3.0, 4.5] },
    { id: 'vocal', name: 'Vocal', gains: [-2.0, -1.0, 2.5, 4.5, 3.0, 0.5] }
  ];

  const EQ_SVG_W = 600;
  const EQ_SVG_H = 190;
  const EQ_PAD_Y = 12;
  const EQ_CENTER_Y = EQ_SVG_H / 2; // 95
  const EQ_HALF_SPAN = EQ_CENTER_Y - EQ_PAD_Y; // 83

  const PLAYBACK_STORAGE_KEY = 'musicShelf_playbackSettings_v1';

  function clampDb(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.max(-12, Math.min(12, Math.round(n * 2) / 2)); // 0.5 dB precision
  }

  function sanitizeGains(arr) {
    if (!Array.isArray(arr) || arr.length !== EQ_BANDS.length) return [0, 0, 0, 0, 0, 0];
    return arr.map((v) => clampDb(v));
  }

  async function loadPlaybackSettings() {
    let saved = null;
    try {
      const dbMeta = await window.MusicShelfDB.getMeta('playbackSettings');
      if (dbMeta && typeof dbMeta === 'object') saved = dbMeta;
    } catch (_) {
      // ignore
    }

    if (!saved) {
      try {
        const raw = window.localStorage.getItem(PLAYBACK_STORAGE_KEY);
        if (raw) saved = JSON.parse(raw);
      } catch (_) {
        // ignore
      }
    }

    if (saved) {
      if (typeof saved.outputDeviceId === 'string') {
        state.outputDeviceId = saved.outputDeviceId;
      }
      if (saved.eq && typeof saved.eq === 'object') {
        state.eq.enabled = Boolean(saved.eq.enabled);
        state.eq.gains = sanitizeGains(saved.eq.gains);
        state.eq.customPresets = Array.isArray(saved.eq.customPresets)
          ? saved.eq.customPresets
              .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
              .map((p) => ({
                id: p.id,
                name: p.name.trim().slice(0, 36) || 'Predefinição',
                gains: sanitizeGains(p.gains)
              }))
          : [];
        state.eq.activePreset = typeof saved.eq.activePreset === 'string' ? saved.eq.activePreset : 'manual';
      }
    }

    initEqGraphDOM();
    syncEqUI();

    if (state.outputDeviceId) {
      applyOutputDevice(state.outputDeviceId, true);
    }
  }

  function persistPlaybackSettings() {
    const payload = {
      outputDeviceId: state.outputDeviceId,
      eq: {
        enabled: state.eq.enabled,
        activePreset: state.eq.activePreset,
        gains: state.eq.gains.slice(),
        customPresets: state.eq.customPresets.map((p) => ({
          id: p.id,
          name: p.name,
          gains: p.gains.slice()
        }))
      }
    };

    try {
      window.localStorage.setItem(PLAYBACK_STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {
      // ignore storage restrictions
    }

    window.MusicShelfDB.setMeta('playbackSettings', payload).catch(() => {});
  }

  function applyEqFilterGains() {
    if (!state.eqFilters.length || !state.audioCtx) return;
    const now = state.audioCtx.currentTime;
    state.eqFilters.forEach((filter, idx) => {
      const targetGain = state.eq.enabled ? state.eq.gains[idx] : 0;
      filter.gain.setTargetAtTime(targetGain, now, 0.015);
    });
  }

  function getEqBandX(idx) {
    return ((idx + 0.5) / EQ_BANDS.length) * EQ_SVG_W;
  }

  function getEqGainY(db) {
    return EQ_CENTER_Y - (db / 12) * EQ_HALF_SPAN;
  }

  function initEqGraphDOM() {
    if (!dom.eqGridLines || !dom.eqHandlesLayer) return;

    dom.eqGridLines.innerHTML = '';
    dom.eqHandlesLayer.innerHTML = '';

    EQ_BANDS.forEach((band, idx) => {
      const x = getEqBandX(idx);

      // Vertical SVG guide line
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', String(x));
      line.setAttribute('y1', String(EQ_PAD_Y));
      line.setAttribute('x2', String(x));
      line.setAttribute('y2', String(EQ_SVG_H - EQ_PAD_Y));
      dom.eqGridLines.appendChild(line);

      // Draggable handle button
      const handle = document.createElement('button');
      handle.type = 'button';
      handle.className = 'eq-handle';
      handle.dataset.bandIndex = String(idx);
      handle.setAttribute('role', 'slider');
      handle.setAttribute('aria-label', `Frequência ${band.label}`);
      handle.setAttribute('aria-valuemin', '-12');
      handle.setAttribute('aria-valuemax', '12');
      handle.setAttribute('aria-valuenow', '0');
      handle.style.left = `${(x / EQ_SVG_W) * 100}%`;
      handle.style.top = '50%';
      dom.eqHandlesLayer.appendChild(handle);
    });
  }

  function buildCatmullRomPath(points) {
    if (points.length < 2) return '';
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;

    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[Math.max(0, i - 1)];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[Math.min(points.length - 1, i + 2)];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = Math.max(EQ_PAD_Y - 2, Math.min(EQ_SVG_H - EQ_PAD_Y + 2, p1.y + (p2.y - p0.y) / 6));
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = Math.max(EQ_PAD_Y - 2, Math.min(EQ_SVG_H - EQ_PAD_Y + 2, p2.y - (p3.y - p1.y) / 6));

      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  }

  function renderEqCurve() {
    if (!dom.eqCurveStroke || !dom.eqCurveFill) return;

    const points = state.eq.gains.map((db, idx) => ({
      x: getEqBandX(idx),
      y: getEqGainY(db)
    }));

    const strokePath = buildCatmullRomPath(points);
    const bottomY = EQ_SVG_H - EQ_PAD_Y + 4;
    const fillPath = `${strokePath} L ${points[points.length - 1].x.toFixed(1)} ${bottomY} L ${points[0].x.toFixed(1)} ${bottomY} Z`;

    dom.eqCurveStroke.setAttribute('d', strokePath);
    dom.eqCurveFill.setAttribute('d', fillPath);

    const handles = dom.eqHandlesLayer.querySelectorAll('.eq-handle');
    handles.forEach((handle, idx) => {
      const db = state.eq.gains[idx];
      const y = points[idx].y;
      handle.style.top = `${(y / EQ_SVG_H) * 100}%`;
      handle.setAttribute('aria-valuenow', String(db));
      handle.setAttribute('aria-valuetext', `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`);
      handle.classList.toggle('is-dragging', state.eqDragBand === idx);
    });
  }

  function renderEqPresetSelect() {
    if (!dom.eqPresetSelect) return;
    dom.eqPresetSelect.innerHTML = '';

    const manualOpt = document.createElement('option');
    manualOpt.value = 'manual';
    manualOpt.textContent = 'Manual';
    dom.eqPresetSelect.appendChild(manualOpt);

    const builtinGroup = document.createElement('optgroup');
    builtinGroup.label = 'Padrão';
    EQ_BUILTIN_PRESETS.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      builtinGroup.appendChild(opt);
    });
    dom.eqPresetSelect.appendChild(builtinGroup);

    if (state.eq.customPresets.length > 0) {
      const customGroup = document.createElement('optgroup');
      customGroup.label = 'Minhas predefinições';
      state.eq.customPresets.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        customGroup.appendChild(opt);
      });
      dom.eqPresetSelect.appendChild(customGroup);
    }

    const exists =
      state.eq.activePreset === 'manual' ||
      EQ_BUILTIN_PRESETS.some((p) => p.id === state.eq.activePreset) ||
      state.eq.customPresets.some((p) => p.id === state.eq.activePreset);
    dom.eqPresetSelect.value = exists ? state.eq.activePreset : 'manual';

    const isCustomSelected = state.eq.customPresets.some((p) => p.id === dom.eqPresetSelect.value);
    if (dom.eqDeletePresetBtn) {
      dom.eqDeletePresetBtn.hidden = !isCustomSelected;
    }
  }

  function syncEqUI() {
    if (dom.eqEnabledToggle) dom.eqEnabledToggle.checked = state.eq.enabled;
    if (dom.eqStatusPill) {
      dom.eqStatusPill.textContent = state.eq.enabled ? 'Ativo' : 'Desativado';
      dom.eqStatusPill.classList.toggle('is-on', state.eq.enabled);
    }
    if (dom.eqCard) {
      dom.eqCard.classList.toggle('is-disabled', !state.eq.enabled);
      if (!state.eq.enabled && dom.eqSaveBar) {
        dom.eqSaveBar.hidden = true;
      }
    }
    renderEqPresetSelect();
    renderEqCurve();
    applyEqFilterGains();
  }

  function setEqEnabled(enabled) {
    state.eq.enabled = Boolean(enabled);
    if (state.eq.enabled && (state.isPlaying || state.playingAlbumId)) {
      ensureAudioAnalyser();
    }
    syncEqUI();
    persistPlaybackSettings();
  }

  function selectEqPreset(presetId) {
    if (presetId === 'manual') {
      state.eq.activePreset = 'manual';
      syncEqUI();
      persistPlaybackSettings();
      return;
    }

    const preset =
      EQ_BUILTIN_PRESETS.find((p) => p.id === presetId) ||
      state.eq.customPresets.find((p) => p.id === presetId);
    if (!preset) return;

    state.eq.activePreset = preset.id;
    state.eq.gains = preset.gains.slice();
    syncEqUI();
    persistPlaybackSettings();
  }

  function setEqBandGain(bandIndex, db, showTooltip) {
    if (bandIndex < 0 || bandIndex >= EQ_BANDS.length) return;
    const clamped = clampDb(db);
    state.eq.gains[bandIndex] = clamped;
    state.eq.activePreset = 'manual';
    renderEqPresetSelect();
    renderEqCurve();
    applyEqFilterGains();

    if (showTooltip && dom.eqDragTooltip) {
      const xPct = (getEqBandX(bandIndex) / EQ_SVG_W) * 100;
      const yPct = (getEqGainY(clamped) / EQ_SVG_H) * 100;
      dom.eqDragTooltip.hidden = false;
      dom.eqDragTooltip.style.left = `${xPct}%`;
      dom.eqDragTooltip.style.top = `${Math.max(14, yPct)}%`;
      dom.eqDragTooltip.textContent = `${clamped > 0 ? '+' : ''}${clamped.toFixed(1)} dB`;
    }
  }

  function updateEqFromPointer(e, bandIndex) {
    const rect = dom.eqGraphStage.getBoundingClientRect();
    if (!rect.height || rect.height <= 0) return;
    const relY = e.clientY - rect.top;
    const svgY = (relY / rect.height) * EQ_SVG_H;
    const rawDb = ((EQ_CENTER_Y - svgY) / EQ_HALF_SPAN) * 12;
    setEqBandGain(bandIndex, rawDb, true);
  }

  function openEqSaveBar() {
    if (!dom.eqSaveBar || !dom.eqPresetNameInput) return;
    dom.eqSaveBar.hidden = false;
    dom.eqPresetNameInput.value = '';
    dom.eqPresetNameInput.focus();
  }

  function closeEqSaveBar() {
    if (!dom.eqSaveBar) return;
    dom.eqSaveBar.hidden = true;
    if (dom.eqPresetNameInput) dom.eqPresetNameInput.value = '';
  }

  function confirmSaveEqPreset() {
    const name = (dom.eqPresetNameInput.value || '').trim();
    if (!name) {
      showToast('Digite um nome para a predefinição.');
      dom.eqPresetNameInput.focus();
      return;
    }

    const existing = state.eq.customPresets.find(
      (p) => p.name.toLowerCase() === name.toLowerCase()
    );
    if (existing) {
      existing.gains = state.eq.gains.slice();
      state.eq.activePreset = existing.id;
      showToast(`Predefinição "${existing.name}" atualizada!`);
    } else {
      const created = {
        id: generateId('eq'),
        name,
        gains: state.eq.gains.slice()
      };
      state.eq.customPresets.push(created);
      state.eq.activePreset = created.id;
      showToast(`Predefinição "${name}" salva!`);
    }

    closeEqSaveBar();
    syncEqUI();
    persistPlaybackSettings();
  }

  function deleteSelectedCustomPreset() {
    const id = state.eq.activePreset;
    const target = state.eq.customPresets.find((p) => p.id === id);
    if (!target) return;

    state.eq.customPresets = state.eq.customPresets.filter((p) => p.id !== id);
    state.eq.activePreset = 'manual';
    syncEqUI();
    persistPlaybackSettings();
    showToast(`Predefinição "${target.name}" excluída.`);
  }

  function resetEq() {
    state.eq.gains = [0, 0, 0, 0, 0, 0];
    state.eq.activePreset = 'flat';
    syncEqUI();
    persistPlaybackSettings();
  }

  /* ---- Audio Output Device Selection (Chromium + Firefox/Zen support) ---- */
  function canSelectSink() {
    return (
      typeof dom.audio.setSinkId === 'function' ||
      (typeof AudioContext !== 'undefined' && typeof AudioContext.prototype.setSinkId === 'function')
    );
  }

  function renderOutputDeviceSelect() {
    if (!dom.outputDeviceSelect) return;
    dom.outputDeviceSelect.innerHTML = '';

    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = 'Padrão do sistema';
    dom.outputDeviceSelect.appendChild(defaultOpt);

    state.outputDevices.forEach((dev, idx) => {
      if (!dev.deviceId || dev.deviceId === 'default') return;
      const opt = document.createElement('option');
      opt.value = dev.deviceId;
      opt.textContent = dev.label || `Saída de áudio ${idx + 1}`;
      dom.outputDeviceSelect.appendChild(opt);
    });

    const hasSaved = state.outputDevices.some((d) => d.deviceId === state.outputDeviceId);
    dom.outputDeviceSelect.value = hasSaved ? state.outputDeviceId : '';
  }

  async function refreshOutputDevices() {
    const hasMediaDevices = Boolean(navigator.mediaDevices);
    const hasSelectAudioOutput =
      hasMediaDevices && typeof navigator.mediaDevices.selectAudioOutput === 'function';
    const hasEnumerate =
      hasMediaDevices && typeof navigator.mediaDevices.enumerateDevices === 'function';
    const sinkSupported = canSelectSink();

    if (!sinkSupported || (!hasEnumerate && !hasSelectAudioOutput)) {
      state.outputDevices = [];
      renderOutputDeviceSelect();
      if (dom.outputDeviceSelect) dom.outputDeviceSelect.disabled = true;
      if (dom.chooseOutputDeviceBtn) dom.chooseOutputDeviceBtn.hidden = true;
      if (dom.outputDeviceHint) {
        dom.outputDeviceHint.textContent =
          window.location.protocol === 'file:'
            ? 'Usando o padrão do sistema (a troca de saída pelo navegador exige abrir via servidor local/HTTPS).'
            : 'Este navegador utiliza automaticamente a saída de áudio padrão do sistema.';
      }
      return;
    }

    if (dom.outputDeviceSelect) dom.outputDeviceSelect.disabled = false;
    if (dom.chooseOutputDeviceBtn) {
      dom.chooseOutputDeviceBtn.hidden = false;
      dom.chooseOutputDeviceBtn.textContent = hasSelectAudioOutput ? 'Selecionar' : 'Atualizar';
    }

    if (hasEnumerate) {
      try {
        const all = await navigator.mediaDevices.enumerateDevices();
        const outputs = all.filter((d) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default');
        // Keep any device previously picked via selectAudioOutput if not already listed
        const knownIds = new Set(outputs.map((d) => d.deviceId));
        state.outputDevices.forEach((prev) => {
          if (prev.deviceId && !knownIds.has(prev.deviceId)) {
            outputs.push(prev);
          }
        });
        state.outputDevices = outputs;
      } catch (_) {
        // Keep existing list
      }
    }

    renderOutputDeviceSelect();

    if (dom.outputDeviceHint) {
      if (state.outputDevices.length === 0 && hasSelectAudioOutput) {
        dom.outputDeviceHint.textContent =
          'Clique em "Selecionar" para escolher um fone ou caixa de som disponível no sistema.';
      } else {
        dom.outputDeviceHint.textContent =
          'Selecione em qual fone ou caixa de som o Music Shelf deve tocar.';
      }
    }
  }

  async function applyOutputDevice(deviceId, silent) {
    const targetId = deviceId || '';
    let applied = false;
    let lastError = null;

    if (typeof dom.audio.setSinkId === 'function') {
      try {
        await dom.audio.setSinkId(targetId);
        if (dom.audioStandby && typeof dom.audioStandby.setSinkId === 'function') {
          await dom.audioStandby.setSinkId(targetId);
        }
        applied = true;
      } catch (err) {
        lastError = err;
      }
    }

    if (state.audioCtx && typeof state.audioCtx.setSinkId === 'function') {
      try {
        await state.audioCtx.setSinkId(targetId);
        applied = true;
      } catch (err) {
        lastError = err;
      }
    }

    if (applied || !targetId) {
      state.outputDeviceId = targetId;
      persistPlaybackSettings();
      if (!silent) {
        const chosen = state.outputDevices.find((d) => d.deviceId === targetId);
        showToast(
          targetId
            ? `Saída alterada para "${chosen ? chosen.label : 'dispositivo selecionado'}".`
            : 'Saída restaurada para o padrão do sistema.'
        );
      }
    } else if (!silent && lastError) {
      console.warn('Erro ao definir saída de áudio:', lastError);
      showToast('Não foi possível alterar o dispositivo de saída.');
      renderOutputDeviceSelect();
    }
  }

  async function handleChooseOutputDeviceClick() {
    if (navigator.mediaDevices && typeof navigator.mediaDevices.selectAudioOutput === 'function') {
      try {
        const device = await navigator.mediaDevices.selectAudioOutput();
        if (device && device.deviceId) {
          const exists = state.outputDevices.some((d) => d.deviceId === device.deviceId);
          if (!exists) {
            state.outputDevices.push({
              deviceId: device.deviceId,
              label: device.label || 'Dispositivo selecionado'
            });
          }
          await applyOutputDevice(device.deviceId, false);
          renderOutputDeviceSelect();
        }
      } catch (err) {
        if (err && err.name === 'NotAllowedError') return; // User cancelled picker
        showToast('Não foi possível listar os dispositivos de saída.');
      }
    } else {
      await refreshOutputDevices();
      if (state.outputDevices.length > 0) {
        showToast('Lista de dispositivos atualizada.');
      } else {
        showToast('Nenhuma saída adicional detectada pelo navegador.');
      }
    }
  }

  /* ========================================================================
     VFD Audio Frequency Spectrum Analyzer (Zero-Alloc, High-FPS Canvas)
     ======================================================================== */
  const VFD_COLS = 32;
  const VFD_ROWS = 16;
  const VFD_COLOR_LOW = '#8dff72';
  const VFD_COLOR_MID = '#f2d252';
  const VFD_COLOR_HIGH = '#ff9636';
  const VFD_PEAK_HALO = 'rgba(255, 168, 68, 0.32)';

  function buildVfdBinTable() {
    if (!state.analyserNode) return;
    const binCount = state.analyserNode.frequencyBinCount;
    const sampleRate = state.audioCtx ? state.audioCtx.sampleRate : 44100;
    const nyquist = sampleRate / 2;
    const minFreq = 45;
    const maxFreq = Math.min(15500, nyquist * 0.92);

    const table = new Array(VFD_COLS);
    for (let col = 0; col < VFD_COLS; col++) {
      const f0 = minFreq * Math.pow(maxFreq / minFreq, col / VFD_COLS);
      const f1 = minFreq * Math.pow(maxFreq / minFreq, (col + 1) / VFD_COLS);
      const idx0 = Math.max(1, Math.floor((f0 / nyquist) * binCount));
      const idx1 = Math.max(idx0, Math.min(binCount - 1, Math.ceil((f1 / nyquist) * binCount)));
      const trebleLift = 1 + (col / VFD_COLS) * 0.34;
      table[col] = { idx0, idx1, trebleLift };
    }
    state.vfdBinTable = table;
  }

  function ensureAudioAnalyser() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;

      if (!state.audioCtx) {
        state.audioCtx = new AudioCtx();
      }

      if (!state.audioSourceNode) {
        state.audioSourceNode = state.audioCtx.createMediaElementSource(dom.audio);
        if (dom.audioStandby && !state.audioStandbySourceNode) {
          state.audioStandbySourceNode = state.audioCtx.createMediaElementSource(dom.audioStandby);
        }

        // Build 6-band BiquadFilterNode Equalizer chain
        state.eqFilters = EQ_BANDS.map((band) => {
          const filter = state.audioCtx.createBiquadFilter();
          filter.type = band.type;
          filter.frequency.value = band.freq;
          if (band.q) filter.Q.value = band.q;
          filter.gain.value = 0;
          return filter;
        });

        state.analyserNode = state.audioCtx.createAnalyser();
        state.analyserNode.fftSize = 1024;
        state.analyserNode.smoothingTimeConstant = 0.55;
        state.analyserNode.minDecibels = -85;
        state.analyserNode.maxDecibels = -18;

        // Route: both decks -> EQ filters -> analyser -> destination
        state.audioSourceNode.connect(state.eqFilters[0]);
        if (state.audioStandbySourceNode) {
          state.audioStandbySourceNode.connect(state.eqFilters[0]);
        }
        let node = state.eqFilters[0];
        for (let i = 1; i < state.eqFilters.length; i++) {
          node.connect(state.eqFilters[i]);
          node = state.eqFilters[i];
        }
        node.connect(state.analyserNode);
        state.analyserNode.connect(state.audioCtx.destination);

        state.freqData = new Uint8Array(state.analyserNode.frequencyBinCount);
        buildVfdBinTable();
        applyEqFilterGains();

        if (state.outputDeviceId && typeof state.audioCtx.setSinkId === 'function') {
          state.audioCtx.setSinkId(state.outputDeviceId).catch(() => {});
        }
      }

      if (state.audioCtx.state === 'suspended') {
        state.audioCtx.resume().catch(() => {});
      }
      return true;
    } catch (err) {
      console.warn('Não foi possível inicializar o analisador de áudio:', err);
      return false;
    }
  }

  function toggleVisualizer(forceState) {
    const nextOpen = typeof forceState === 'boolean' ? forceState : !state.isVisualizerOpen;
    state.isVisualizerOpen = nextOpen;

    dom.vfdVisualizerWrap.hidden = !nextOpen;
    if (dom.turntableStage) {
      dom.turntableStage.classList.toggle('has-visualizer', nextOpen);
    }

    dom.visualizerToggleBtn.classList.toggle('is-active', nextOpen);
    dom.visualizerToggleBtn.setAttribute('aria-pressed', nextOpen ? 'true' : 'false');
    dom.visualizerToggleBtn.setAttribute(
      'aria-label',
      nextOpen ? 'Ocultar visualizador de frequências' : 'Ativar visualizador de frequências'
    );
    dom.visualizerToggleBtn.title = nextOpen
      ? 'Ocultar visualizador de frequências'
      : 'Ativar visualizador de frequências';

    if (nextOpen) {
      ensureAudioAnalyser();
      resizeVfdCanvas();
      startVisualizerLoop();
    } else {
      stopVisualizerLoop();
    }
  }

  function setVfdMode(mode) {
    if (!mode) return;
    state.vfdMode = mode;
    dom.vfdModeButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.vfdMode === mode);
    });
  }

  function resizeVfdCanvas() {
    if (!dom.vfdCanvas || dom.vfdVisualizerWrap.hidden) return;
    const rect = dom.vfdCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);

    if (dom.vfdCanvas.width !== w || dom.vfdCanvas.height !== h || !state.vfdBgCanvas) {
      dom.vfdCanvas.width = w;
      dom.vfdCanvas.height = h;
      state.vfdCtx = dom.vfdCanvas.getContext('2d', { alpha: false });

      const padX = 10 * dpr;
      const padTop = 9 * dpr;
      const padBottom = 9 * dpr;
      const innerW = Math.max(10, w - padX * 2);
      const innerH = Math.max(10, h - padTop - padBottom);
      const colStep = innerW / VFD_COLS;
      const segW = Math.max(2 * dpr, colStep - 3 * dpr);
      const rowStep = innerH / VFD_ROWS;
      const segH = Math.max(1.5 * dpr, rowStep - 1.8 * dpr);

      // Pre-compute exact pixel coordinates for all 32 columns and 16 rows
      const colX = new Float32Array(VFD_COLS);
      for (let col = 0; col < VFD_COLS; col++) {
        colX[col] = Math.round(padX + col * colStep + (colStep - segW) * 0.5);
      }
      const rowY = new Float32Array(VFD_ROWS);
      for (let row = 0; row < VFD_ROWS; row++) {
        rowY[row] = Math.round(padTop + (VFD_ROWS - 1 - row) * rowStep + (rowStep - segH) * 0.5);
      }

      state.vfdGeom = { w, h, dpr, segW: Math.round(segW), segH: Math.round(segH), colX, rowY };

      // Pre-render static VFD glass background, calibration ticks, and unlit matrix once
      const bg = document.createElement('canvas');
      bg.width = w;
      bg.height = h;
      const bctx = bg.getContext('2d', { alpha: false });
      if (bctx) {
        const grad = bctx.createRadialGradient(w * 0.5, h * 0.6, h * 0.05, w * 0.5, h * 0.5, w * 0.65);
        grad.addColorStop(0, '#121911');
        grad.addColorStop(1, '#080b08');
        bctx.fillStyle = grad;
        bctx.fillRect(0, 0, w, h);

        // Top & bottom VFD calibration ruler ticks
        bctx.fillStyle = 'rgba(170, 224, 140, 0.32)';
        const tickTop = Math.round(3 * dpr);
        const tickBot = Math.round(h - 4.5 * dpr);
        const tickH = Math.max(1, Math.round(1.5 * dpr));
        for (let col = 0; col < VFD_COLS; col++) {
          bctx.fillRect(colX[col], tickTop, state.vfdGeom.segW, tickH);
          bctx.fillRect(colX[col], tickBot, state.vfdGeom.segW, tickH);
        }

        // Unlit VFD matrix segments
        bctx.fillStyle = 'rgba(130, 182, 112, 0.085)';
        for (let col = 0; col < VFD_COLS; col++) {
          const x = colX[col];
          for (let row = 0; row < VFD_ROWS; row++) {
            bctx.fillRect(x, rowY[row], state.vfdGeom.segW, state.vfdGeom.segH);
          }
        }
      }
      state.vfdBgCanvas = bg;
    }
  }

  function getVfdRowColor(rowIndex) {
    if (rowIndex < 5) return VFD_COLOR_LOW;
    if (rowIndex < 11) return VFD_COLOR_MID;
    return VFD_COLOR_HIGH;
  }

  function sampleLogFrequencyBands(dtMs) {
    const hasLiveAudio =
      state.isPlaying &&
      state.analyserNode &&
      state.freqData &&
      state.vfdBinTable &&
      !dom.audio.paused;

    // Normalize physics to 60fps (16.67ms) so 60Hz, 120Hz and 144Hz feel identical
    const frameScale = Math.max(0.25, Math.min(2.5, dtMs / 16.667));
    const attackFactor = 1 - Math.pow(1 - 0.85, frameScale);
    const decayFactor = Math.pow(0.76, frameScale);
    const pauseDecayFactor = Math.pow(0.78, frameScale);
    const peakFallStep = 0.032 * frameScale;

    if (hasLiveAudio) {
      state.analyserNode.getByteFrequencyData(state.freqData);
      const data = state.freqData;
      const table = state.vfdBinTable;

      for (let col = 0; col < VFD_COLS; col++) {
        const band = table[col];
        let maxVal = 0;
        let sumVal = 0;
        const count = band.idx1 - band.idx0 + 1;
        for (let i = band.idx0; i <= band.idx1; i++) {
          const v = data[i];
          if (v > maxVal) maxVal = v;
          sumVal += v;
        }

        const normMax = maxVal / 255;
        const normAvg = sumVal / (count * 255);
        const target = Math.min(1, (normMax * 0.68 + normAvg * 0.32) * band.trebleLift);

        const prev = state.vfdLevels[col];
        state.vfdLevels[col] =
          target > prev ? prev + (target - prev) * attackFactor : prev * decayFactor;

        if (state.vfdLevels[col] >= state.vfdPeaks[col]) {
          state.vfdPeaks[col] = state.vfdLevels[col];
          state.vfdPeakHoldMs[col] = 180;
        } else if (state.vfdPeakHoldMs[col] > 0) {
          state.vfdPeakHoldMs[col] = Math.max(0, state.vfdPeakHoldMs[col] - dtMs);
        } else {
          state.vfdPeaks[col] = Math.max(0, state.vfdPeaks[col] - peakFallStep);
        }
      }
    } else {
      for (let col = 0; col < VFD_COLS; col++) {
        state.vfdLevels[col] *= pauseDecayFactor;
        if (state.vfdLevels[col] < 0.005) state.vfdLevels[col] = 0;
        if (state.vfdPeakHoldMs[col] > 0) {
          state.vfdPeakHoldMs[col] = Math.max(0, state.vfdPeakHoldMs[col] - dtMs);
        } else {
          state.vfdPeaks[col] = Math.max(0, state.vfdPeaks[col] - peakFallStep * 1.15);
        }
      }
    }
  }

  function drawVfdFrame(timestamp) {
    if (!state.isVisualizerOpen || !state.isTurntableOpen) {
      state.vfdRafId = null;
      state.vfdLastFrameTime = 0;
      return;
    }

    if (!state.vfdGeom || !state.vfdBgCanvas || !state.vfdCtx) {
      resizeVfdCanvas();
      if (!state.vfdGeom || !state.vfdBgCanvas || !state.vfdCtx) {
        state.vfdRafId = requestAnimationFrame(drawVfdFrame);
        return;
      }
    }

    const now = typeof timestamp === 'number' ? timestamp : performance.now();
    const dtMs = state.vfdLastFrameTime ? Math.min(60, Math.max(4, now - state.vfdLastFrameTime)) : 16.667;
    state.vfdLastFrameTime = now;

    sampleLogFrequencyBands(dtMs);

    const ctx = state.vfdCtx;
    const { segW, segH, colX, rowY, dpr } = state.vfdGeom;

    // 1. Single fast blit of pre-rendered VFD glass + ticks + unlit matrix
    ctx.drawImage(state.vfdBgCanvas, 0, 0);

    // 2. Draw active phosphor segments (zero allocations, zero shadowBlur)
    const mode = state.vfdMode;
    const levels = state.vfdLevels;
    const peaks = state.vfdPeaks;

    if (mode === 'bars') {
      // Batch by color band to minimize fillStyle state changes
      ctx.fillStyle = VFD_COLOR_LOW;
      for (let col = 0; col < VFD_COLS; col++) {
        const lit = Math.min(5, Math.round(levels[col] * VFD_ROWS));
        const x = colX[col];
        for (let row = 0; row < lit; row++) ctx.fillRect(x, rowY[row], segW, segH);
      }

      ctx.fillStyle = VFD_COLOR_MID;
      for (let col = 0; col < VFD_COLS; col++) {
        const total = Math.round(levels[col] * VFD_ROWS);
        if (total <= 5) continue;
        const lit = Math.min(11, total);
        const x = colX[col];
        for (let row = 5; row < lit; row++) ctx.fillRect(x, rowY[row], segW, segH);
      }

      ctx.fillStyle = VFD_COLOR_HIGH;
      for (let col = 0; col < VFD_COLS; col++) {
        const total = Math.round(levels[col] * VFD_ROWS);
        if (total <= 11) continue;
        const lit = Math.min(VFD_ROWS, total);
        const x = colX[col];
        for (let row = 11; row < lit; row++) ctx.fillRect(x, rowY[row], segW, segH);
      }
    } else if (mode === 'peaks') {
      for (let col = 0; col < VFD_COLS; col++) {
        const lit = Math.round(levels[col] * VFD_ROWS);
        if (lit <= 0) continue;
        const x = colX[col];
        const startRow = Math.max(0, lit - 2);
        for (let row = startRow; row < lit; row++) {
          ctx.fillStyle = getVfdRowColor(row);
          ctx.fillRect(x, rowY[row], segW, segH);
        }
      }
    } else if (mode === 'mirror') {
      const mid = VFD_ROWS / 2;
      for (let col = 0; col < VFD_COLS; col++) {
        const halfRows = Math.round(levels[col] * mid);
        if (halfRows <= 0) continue;
        const x = colX[col];
        for (let offset = 0; offset < halfRows; offset++) {
          ctx.fillStyle = offset < 3 ? VFD_COLOR_LOW : offset < 6 ? VFD_COLOR_MID : VFD_COLOR_HIGH;
          ctx.fillRect(x, rowY[mid + offset], segW, segH);
          ctx.fillRect(x, rowY[mid - 1 - offset], segW, segH);
        }
      }
    }

    // 3. Draw floating Peak-Hold caps with a fast 1px halo rect (no Gaussian blur)
    if (mode !== 'mirror') {
      const haloPad = Math.max(1, Math.round(dpr));
      for (let col = 0; col < VFD_COLS; col++) {
        const peak = peaks[col];
        if (peak <= 0.03) continue;
        const peakRow = Math.min(VFD_ROWS - 1, Math.floor(peak * VFD_ROWS));
        const x = colX[col];
        const y = rowY[peakRow];
        ctx.fillStyle = VFD_PEAK_HALO;
        ctx.fillRect(x - haloPad, y - haloPad, segW + haloPad * 2, segH + haloPad * 2);
        ctx.fillStyle = peakRow < 11 ? VFD_COLOR_MID : VFD_COLOR_HIGH;
        ctx.fillRect(x, y, segW, segH);
      }
    }

    state.vfdRafId = requestAnimationFrame(drawVfdFrame);
  }

  function startVisualizerLoop() {
    if (state.vfdRafId != null) return;
    state.vfdLastFrameTime = 0;
    state.vfdRafId = requestAnimationFrame(drawVfdFrame);
  }

  function stopVisualizerLoop() {
    if (state.vfdRafId != null) {
      cancelAnimationFrame(state.vfdRafId);
      state.vfdRafId = null;
    }
    state.vfdLastFrameTime = 0;
  }

  /* ========================================================================
     Progress Bar Scrubbing
     ======================================================================== */
  function getScrubTimeFromEvent(e) {
    const rect = dom.progressBarWrap.getBoundingClientRect();
    if (!rect.width || rect.width <= 0) return null;
    const duration = dom.audio.duration;
    if (!Number.isFinite(duration) || duration <= 0) return null;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    return ratio * duration;
  }

  /* ========================================================================
     Settings Modal (Reprodução & Armazenamento)
     ======================================================================== */
  function openSettingsModal() {
    state.lastFocusedBeforeSettings = document.activeElement;
    setSettingsTab('playback');
    dom.settingsModal.hidden = false;
    document.body.classList.add('modal-open');
    setTimeout(() => {
      const firstTab = document.getElementById('tabBtnPlayback');
      if (firstTab) firstTab.focus();
    }, 50);
  }

  function closeSettingsModal() {
    dom.settingsModal.hidden = true;
    if (!state.isTurntableOpen && dom.uploadModal.hidden) {
      document.body.classList.remove('modal-open');
    }
    if (
      state.lastFocusedBeforeSettings &&
      typeof state.lastFocusedBeforeSettings.focus === 'function' &&
      document.contains(state.lastFocusedBeforeSettings)
    ) {
      state.lastFocusedBeforeSettings.focus();
    }
    state.lastFocusedBeforeSettings = null;
  }

  function setSettingsTab(tabName) {
    state.activeSettingsTab = tabName;
    dom.settingsTabs.forEach((btn) => {
      const active = btn.dataset.settingsTab === tabName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    dom.settingsPanelPlayback.hidden = tabName !== 'playback';
    dom.settingsPanelStorage.hidden = tabName !== 'storage';

    if (tabName === 'playback') {
      refreshOutputDevices();
      syncEqUI();
    } else if (tabName === 'storage') {
      updateStorageUsageView();
    }
  }

  async function updateStorageUsageView() {
    // 1. Exact collection breakdown from stored Blobs
    let totalAudioBytes = 0;
    let totalCoverBytes = 0;
    let totalTracks = 0;

    const perAlbum = state.albums.map((album) => {
      const coverBytes =
        album.coverBlob && Number.isFinite(album.coverBlob.size)
          ? album.coverBlob.size
          : Number(album.coverSize || 0);
      let audioBytes = 0;
      const trackCount = (album.tracks || []).length;
      totalTracks += trackCount;

      (album.tracks || []).forEach((t) => {
        if (t.blob && Number.isFinite(t.blob.size)) {
          audioBytes += t.blob.size;
        } else if (Number.isFinite(t.audioSize)) {
          audioBytes += t.audioSize;
        }
      });

      totalCoverBytes += coverBytes;
      totalAudioBytes += audioBytes;

      return {
        album,
        trackCount,
        totalBytes: coverBytes + audioBytes
      };
    });

    const collectionBytes = totalAudioBytes + totalCoverBytes;

    // Desktop (Tauri) library folder card
    if (window.MusicShelfDB && window.MusicShelfDB.isDesktop && dom.desktopFolderCard) {
      dom.desktopFolderCard.hidden = false;
      if (dom.storagePanelTitle) dom.storagePanelTitle.textContent = 'Armazenamento no Windows';
      if (dom.storagePanelDesc) {
        dom.storagePanelDesc.textContent =
          'Escolha em qual disco ou pasta do Windows seus discos, capas e arquivos de áudio são salvos.';
      }
      try {
        const cfg = await window.MusicShelfDB.getLibraryConfig();
        if (cfg) {
          dom.desktopLibraryPath.textContent = cfg.libraryDir;
          dom.desktopLibraryPath.title = cfg.libraryDir;
          dom.desktopFolderBadge.textContent = cfg.isCustom ? 'Pasta personalizada' : 'Pasta padrão';
          dom.resetLibraryFolderBtn.hidden = !cfg.isCustom;
        }
      } catch (err) {
        console.warn('Erro ao ler configuração da pasta da biblioteca:', err);
      }

      dom.storageTotalUsed.textContent = formatBytes(collectionBytes);
      dom.storageAudioSize.textContent = formatBytes(totalAudioBytes);
      dom.storageCoverSize.textContent = formatBytes(totalCoverBytes);
      dom.storageItemCounts.textContent = `${state.albums.length} ${state.albums.length === 1 ? 'disco' : 'discos'} • ${totalTracks} ${totalTracks === 1 ? 'faixa' : 'faixas'}`;
      dom.storageQuotaLabel.textContent = 'Salvo direto na pasta do Windows';
      dom.storageBarFill.style.width = collectionBytes > 0 ? '100%' : '0%';
    } else {
      // 2. Query browser internal storage estimate (IndexedDB + origin storage)
      let estimatedUsage = null;
      let estimatedQuota = null;
      if (navigator.storage && typeof navigator.storage.estimate === 'function') {
        try {
          const est = await navigator.storage.estimate();
          if (est && Number.isFinite(est.usage)) estimatedUsage = est.usage;
          if (est && Number.isFinite(est.quota) && est.quota > 0) estimatedQuota = est.quota;
        } catch (_) {
          // Fallback silently to collection blob calculation
        }
      }

      const displayUsage =
        estimatedUsage != null && estimatedUsage >= collectionBytes ? estimatedUsage : collectionBytes;

      dom.storageTotalUsed.textContent = formatBytes(displayUsage);
      dom.storageAudioSize.textContent = formatBytes(totalAudioBytes);
      dom.storageCoverSize.textContent = formatBytes(totalCoverBytes);
      dom.storageItemCounts.textContent = `${state.albums.length} ${state.albums.length === 1 ? 'disco' : 'discos'} • ${totalTracks} ${totalTracks === 1 ? 'faixa' : 'faixas'}`;

      if (estimatedQuota && estimatedQuota > 0) {
        const pct = Math.min(100, (displayUsage / estimatedQuota) * 100);
        const pctLabel = pct > 0 && pct < 0.01 ? '< 0,01%' : `${pct.toFixed(pct < 1 ? 2 : 1)}%`;
        dom.storageQuotaLabel.textContent = `${pctLabel} de ${formatBytes(estimatedQuota)}`;
        dom.storageBarFill.style.width = `${displayUsage > 0 ? Math.max(2, pct) : 0}%`;
      } else {
        dom.storageQuotaLabel.textContent = 'Armazenamento local (IndexedDB)';
        dom.storageBarFill.style.width = displayUsage > 0 ? '12%' : '0%';
      }
    }

    // 3. Per-album usage list sorted by largest first
    perAlbum.sort((a, b) => b.totalBytes - a.totalBytes);
    dom.storageAlbumList.innerHTML = '';

    if (perAlbum.length === 0) {
      dom.storageAlbumsSection.hidden = true;
      return;
    }

    dom.storageAlbumsSection.hidden = false;
    perAlbum.forEach(({ album, trackCount, totalBytes }) => {
      const li = document.createElement('li');
      li.className = 'storage-album-row';
      const coverUrl = getAlbumCoverUrl(album);
      li.innerHTML = `
        <img class="storage-album-thumb" src="${coverUrl}" alt="" loading="lazy" />
        <div class="storage-album-info">
          <strong>${escapeHtml(album.title)}</strong>
          <span>${escapeHtml(album.artist)} • ${trackCount} ${trackCount === 1 ? 'faixa' : 'faixas'}</span>
        </div>
        <span class="storage-album-size">${formatBytes(totalBytes)}</span>
      `;
      dom.storageAlbumList.appendChild(li);
    });
  }

  /* ========================================================================
     Upload & Edit Album Modal
     ======================================================================== */
  function updateSaveButtonState() {
    if (state.pendingAudioProbes > 0) {
      dom.saveAlbumBtn.disabled = true;
      dom.saveAlbumBtn.textContent = 'Analisando faixas...';
    } else {
      dom.saveAlbumBtn.disabled = false;
      dom.saveAlbumBtn.textContent = state.editingAlbumId
        ? 'Salvar Alterações'
        : 'Colocar na Prateleira';
    }
  }

  function openUploadModal(albumToEdit) {
    state.lastFocusedBeforeModal = document.activeElement;
    resetDraftState();

    if (albumToEdit) {
      state.editingAlbumId = albumToEdit.id;
      dom.editAlbumId.value = albumToEdit.id;
      dom.uploadModalTitle.textContent = 'Editar Disco';

      dom.albumTitleInput.value = albumToEdit.title || '';
      dom.albumArtistInput.value = albumToEdit.artist || '';
      dom.albumYearInput.value = albumToEdit.year || '';
      dom.albumGenreInput.value = albumToEdit.genre || '';

      state.draftHasCustomCover = Boolean(albumToEdit.hasCustomCover);
      state.draftCoverBlob = albumToEdit.hasCustomCover ? albumToEdit.coverBlob : null;
      const previewUrl = getAlbumCoverUrl(albumToEdit);
      dom.coverPreviewImg.src = previewUrl;
      dom.coverPreviewImg.hidden = false;
      dom.coverPlaceholder.hidden = true;

      state.draftTracks = (albumToEdit.tracks || []).map((t) => ({
        id: t.id || generateId('trk'),
        title: t.title,
        duration: t.duration || 0,
        blob: t.blob,
        url: t.url,
        audioFile: t.audioFile,
        audioPath: t.audioPath,
        audioSize: t.audioSize
      }));
      renderDraftTracklist();
    } else {
      dom.uploadModalTitle.textContent = 'Adicionar Novo Disco';
      dom.albumYearInput.value = String(new Date().getFullYear());
    }

    updateSaveButtonState();
    dom.uploadModal.hidden = false;
    document.body.classList.add('modal-open');
    setTimeout(() => dom.albumTitleInput.focus(), 60);
  }

  function closeUploadModal() {
    dom.uploadModal.hidden = true;
    if (!state.isTurntableOpen) {
      document.body.classList.remove('modal-open');
    }
    resetDraftState();

    if (
      state.lastFocusedBeforeModal &&
      typeof state.lastFocusedBeforeModal.focus === 'function' &&
      document.contains(state.lastFocusedBeforeModal)
    ) {
      state.lastFocusedBeforeModal.focus();
    }
    state.lastFocusedBeforeModal = null;
  }

  function resetDraftState() {
    state.draftSessionId++;
    state.pendingAudioProbes = 0;
    state.editingAlbumId = null;
    state.draftHasCustomCover = false;
    state.draftCoverBlob = null;
    if (state.draftCoverPreviewUrl) {
      URL.revokeObjectURL(state.draftCoverPreviewUrl);
      state.draftCoverPreviewUrl = null;
    }
    state.draftTracks = [];

    dom.albumForm.reset();
    dom.editAlbumId.value = '';
    dom.coverPreviewImg.hidden = true;
    dom.coverPreviewImg.removeAttribute('src');
    dom.coverPlaceholder.hidden = false;
    dom.coverInput.value = '';
    dom.tracksInput.value = '';
    renderDraftTracklist();
    updateSaveButtonState();
  }

  function handleCoverFile(file) {
    const isImage =
      file &&
      (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(file.name));
    if (!isImage) {
      showToast('Por favor, selecione uma imagem válida para a capa.');
      return;
    }
    state.draftCoverBlob = file;
    state.draftHasCustomCover = true;
    if (state.draftCoverPreviewUrl) {
      URL.revokeObjectURL(state.draftCoverPreviewUrl);
    }
    state.draftCoverPreviewUrl = URL.createObjectURL(file);
    dom.coverPreviewImg.src = state.draftCoverPreviewUrl;
    dom.coverPreviewImg.hidden = false;
    dom.coverPlaceholder.hidden = true;
  }

  async function handleAudioFiles(fileList) {
    const files = Array.from(fileList || [])
      .filter((f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a|aac|opus)$/i.test(f.name))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' }));

    if (files.length === 0) {
      showToast('Nenhum arquivo de áudio válido foi selecionado.');
      return;
    }

    const sessionId = state.draftSessionId;
    state.pendingAudioProbes += files.length;
    updateSaveButtonState();

    try {
      for (const file of files) {
        const duration = await probeAudioDuration(file);
        if (sessionId !== state.draftSessionId) return;
        state.draftTracks.push({
          id: generateId('trk'),
          title: cleanTrackFilename(file.name),
          duration,
          blob: file
        });
        state.pendingAudioProbes = Math.max(0, state.pendingAudioProbes - 1);
        renderDraftTracklist();
        updateSaveButtonState();
      }
    } finally {
      if (sessionId === state.draftSessionId) {
        state.pendingAudioProbes = 0;
        updateSaveButtonState();
      }
    }
  }

  function renderDraftTracklist() {
    const count = state.draftTracks.length;
    dom.draftTrackCount.textContent = `${count} ${count === 1 ? 'faixa selecionada' : 'faixas selecionadas'}`;
    dom.draftTracklist.innerHTML = '';

    state.draftTracks.forEach((track, idx) => {
      const li = document.createElement('li');
      li.className = 'draft-track-row';

      li.innerHTML = `
        <span class="draft-track-idx">${String(idx + 1).padStart(2, '0')}</span>
        <input type="text" class="draft-track-input" aria-label="Nome da faixa ${idx + 1}" />
        <span class="draft-track-dur">${track.duration ? formatTime(track.duration) : '--:--'}</span>
        <div class="draft-track-actions">
          <button type="button" class="draft-mini-btn move-up" title="Mover para cima" ${idx === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="draft-mini-btn move-down" title="Mover para baixo" ${idx === count - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="draft-mini-btn remove" title="Remover faixa">✕</button>
        </div>
      `;

      const titleInput = li.querySelector('.draft-track-input');
      titleInput.value = track.title;
      titleInput.addEventListener('input', (e) => {
        state.draftTracks[idx].title = e.target.value;
      });

      li.querySelector('.move-up').addEventListener('click', () => {
        if (idx === 0) return;
        const tmp = state.draftTracks[idx - 1];
        state.draftTracks[idx - 1] = state.draftTracks[idx];
        state.draftTracks[idx] = tmp;
        renderDraftTracklist();
      });

      li.querySelector('.move-down').addEventListener('click', () => {
        if (idx >= state.draftTracks.length - 1) return;
        const tmp = state.draftTracks[idx + 1];
        state.draftTracks[idx + 1] = state.draftTracks[idx];
        state.draftTracks[idx] = tmp;
        renderDraftTracklist();
      });

      li.querySelector('.remove').addEventListener('click', () => {
        state.draftTracks.splice(idx, 1);
        renderDraftTracklist();
      });

      dom.draftTracklist.appendChild(li);
    });
  }

  async function handleFormSubmit(e) {
    e.preventDefault();

    if (state.pendingAudioProbes > 0) {
      showToast('Aguarde o carregamento das faixas terminar.');
      return;
    }

    const title = dom.albumTitleInput.value.trim();
    const artist = dom.albumArtistInput.value.trim();
    const year = Number(dom.albumYearInput.value);
    const genre = dom.albumGenreInput.value.trim();

    if (!title || !artist || !year || !genre) {
      showToast('Preencha álbum, artista, ano e estilo.');
      return;
    }

    if (state.draftTracks.length === 0) {
      showToast('Adicione pelo menos uma música ao disco.');
      return;
    }

    const sanitizedTracks = state.draftTracks.map((t, i) => ({
      id: t.id,
      title: (t.title || '').trim() || `Faixa ${i + 1}`,
      duration: t.duration || 0,
      blob: t.blob,
      url: t.url,
      audioFile: t.audioFile,
      audioPath: t.audioPath,
      audioSize: t.audioSize
    }));

    const isEditing = Boolean(state.editingAlbumId);
    const existing = isEditing ? getAlbumById(state.editingAlbumId) : null;
    const albumId = isEditing ? existing.id : generateId('alb');

    // Capture currently playing track ID before mutating the album
    const wasPlayingThisAlbum = isEditing && state.playingAlbumId === albumId;
    const playingTrackId =
      wasPlayingThisAlbum && existing && existing.tracks && state.playingTrackIndex >= 0
        ? existing.tracks[state.playingTrackIndex]?.id
        : null;

    const hasCustomCover = Boolean(state.draftHasCustomCover && (state.draftCoverBlob || (existing && existing.coverFile)));
    const coverBlob = state.draftCoverBlob
      ? state.draftCoverBlob
      : hasCustomCover
        ? null
        : window.MusicShelfDemo.generateDefaultCoverBlob(title, artist, year);

    const albumRecord = {
      id: albumId,
      title,
      artist,
      year,
      genre,
      coverBlob,
      coverFile: !coverBlob && existing ? existing.coverFile : undefined,
      coverPath: !coverBlob && existing ? existing.coverPath : undefined,
      coverUrl: !coverBlob && existing ? existing.coverUrl : undefined,
      coverSize: !coverBlob && existing ? existing.coverSize : undefined,
      hasCustomCover,
      tracks: sanitizedTracks,
      isDemo: false,
      createdAt: existing ? existing.createdAt : Date.now()
    };

    let persisted = true;
    const originalSaveLabel = dom.saveAlbumBtn.textContent;
    dom.saveAlbumBtn.disabled = true;
    dom.saveAlbumBtn.textContent = 'Salvando...';
    try {
      await window.MusicShelfDB.saveAlbum(albumRecord, (statusText) => {
        dom.saveAlbumBtn.textContent = statusText;
      });
    } catch (err) {
      persisted = false;
      console.warn('Falha ao salvar álbum, mantendo em memória:', err);
    } finally {
      dom.saveAlbumBtn.textContent = originalSaveLabel;
      dom.saveAlbumBtn.disabled = false;
    }

    revokeAlbumCoverUrl(albumId);

    if (isEditing) {
      const idx = state.albums.findIndex((a) => a.id === albumId);
      if (idx >= 0) state.albums[idx] = albumRecord;

      if (wasPlayingThisAlbum) {
        const newIdx = playingTrackId
          ? albumRecord.tracks.findIndex((t) => t.id === playingTrackId)
          : -1;

        if (newIdx >= 0) {
          state.playingTrackIndex = newIdx;
          state.selectedTrackIndex = newIdx;
          if (state.isTurntableOpen && state.viewingAlbumId === albumId) {
            populateTurntableView(albumRecord);
          }
          syncPlaybackUI();
        } else if (albumRecord.tracks.length > 0) {
          const fallbackIdx = Math.min(
            Math.max(0, state.playingTrackIndex),
            albumRecord.tracks.length - 1
          );
          if (state.isTurntableOpen && state.viewingAlbumId === albumId) {
            populateTurntableView(albumRecord);
          }
          loadAndPlayTrack(fallbackIdx, state.isPlaying);
        } else {
          if (state.isTurntableOpen && state.viewingAlbumId === albumId) {
            populateTurntableView(albumRecord);
          }
          stopPlayback(false);
        }
      } else if (state.isTurntableOpen && state.viewingAlbumId === albumId) {
        populateTurntableView(albumRecord);
      }

      showToast(
        persisted
          ? `"${title}" atualizado!`
          : `"${title}" atualizado apenas nesta sessão (armazenamento local indisponível).`
      );
    } else {
      state.albums.push(albumRecord);
      showToast(
        persisted
          ? `"${title}" adicionado à prateleira!`
          : `"${title}" adicionado apenas nesta sessão (armazenamento local cheio ou restrito).`
      );
    }

    populateFilterOptions();
    renderShelf();
    closeUploadModal();
  }

  async function persistAlbumOrder() {
    try {
      const orderIds = state.albums.map((a) => a.id);
      await window.MusicShelfDB.setMeta('albumOrder', orderIds);
    } catch (err) {
      console.warn('Não foi possível salvar a ordem dos discos:', err);
    }
  }

  async function deleteAlbumById(albumId) {
    const album = getAlbumById(albumId);
    if (!album) return;

    const confirmed = window.confirm(
      `Deseja remover o disco "${album.title}" (${album.artist}) da sua prateleira?`
    );
    if (!confirmed) return;

    try {
      await window.MusicShelfDB.deleteAlbum(album.id);
    } catch (err) {
      console.warn('Erro ao remover álbum:', err);
    }

    revokeAlbumCoverUrl(album.id);
    state.albums = state.albums.filter((a) => a.id !== album.id);
    await persistAlbumOrder();
    if (state.playingAlbumId === album.id) {
      stopPlayback(true);
    }
    if (state.isTurntableOpen && state.viewingAlbumId === album.id) {
      closeTurntable();
    }
    populateFilterOptions();
    renderShelf();
    showToast(`"${album.title}" removido da prateleira.`);
  }

  async function handleDeleteCurrentAlbum() {
    const targetId = state.viewingAlbumId || state.playingAlbumId;
    await deleteAlbumById(targetId);
  }

  /* ========================================================================
     Event Wiring
     ======================================================================== */
  function bindEvents() {
    // Filters
    dom.searchInput.addEventListener('input', (e) => {
      state.filters.search = e.target.value;
      renderShelf();
    });

    dom.filterArtist.addEventListener('change', (e) => {
      state.filters.artist = e.target.value;
      renderShelf();
    });

    dom.filterYear.addEventListener('change', (e) => {
      state.filters.year = e.target.value;
      renderShelf();
    });

    dom.filterGenre.addEventListener('change', (e) => {
      state.filters.genre = e.target.value;
      renderShelf();
    });

    dom.clearFiltersBtn.addEventListener('click', clearFilters);
    dom.emptyResetFiltersBtn.addEventListener('click', clearFilters);

    // Responsive shelf rows & VFD canvas
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        updateShelfColumns();
        resizeVfdCanvas();
      }, 100);
    });

    // VFD Frequency Visualizer toggle & hardware mode buttons
    if (dom.visualizerToggleBtn) {
      dom.visualizerToggleBtn.addEventListener('click', () => toggleVisualizer());
    }
    dom.vfdModeButtons.forEach((btn) => {
      btn.addEventListener('click', () => setVfdMode(btn.dataset.vfdMode));
    });

    // Settings Modal
    if (dom.openSettingsBtn) {
      dom.openSettingsBtn.addEventListener('click', openSettingsModal);
    }
    if (dom.turntableSettingsBtn) {
      dom.turntableSettingsBtn.addEventListener('click', openSettingsModal);
    }
    if (dom.closeSettingsModalBtn) {
      dom.closeSettingsModalBtn.addEventListener('click', closeSettingsModal);
    }
    if (dom.settingsModalBackdrop) {
      dom.settingsModalBackdrop.addEventListener('click', closeSettingsModal);
    }
    dom.settingsTabs.forEach((btn) => {
      btn.addEventListener('click', () => setSettingsTab(btn.dataset.settingsTab));
    });

    // Audio Output Device Controls
    if (dom.outputDeviceSelect) {
      dom.outputDeviceSelect.addEventListener('change', (e) => {
        applyOutputDevice(e.target.value, false);
      });
    }
    if (dom.chooseOutputDeviceBtn) {
      dom.chooseOutputDeviceBtn.addEventListener('click', handleChooseOutputDeviceClick);
    }
    if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function') {
      navigator.mediaDevices.addEventListener('devicechange', () => {
        if (!dom.settingsModal.hidden && state.activeSettingsTab === 'playback') {
          refreshOutputDevices();
        }
      });
    }

    // 6-Band Equalizer Controls
    if (dom.eqEnabledToggle) {
      dom.eqEnabledToggle.addEventListener('change', (e) => {
        setEqEnabled(e.target.checked);
      });
    }
    if (dom.eqPresetSelect) {
      dom.eqPresetSelect.addEventListener('change', (e) => {
        selectEqPreset(e.target.value);
      });
    }
    if (dom.eqDeletePresetBtn) {
      dom.eqDeletePresetBtn.addEventListener('click', deleteSelectedCustomPreset);
    }
    if (dom.eqSavePresetBtn) {
      dom.eqSavePresetBtn.addEventListener('click', openEqSaveBar);
    }
    if (dom.eqConfirmSaveBtn) {
      dom.eqConfirmSaveBtn.addEventListener('click', confirmSaveEqPreset);
    }
    if (dom.eqCancelSaveBtn) {
      dom.eqCancelSaveBtn.addEventListener('click', closeEqSaveBar);
    }
    if (dom.eqPresetNameInput) {
      dom.eqPresetNameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          confirmSaveEqPreset();
        } else if (e.key === 'Escape') {
          e.stopPropagation();
          closeEqSaveBar();
        }
      });
    }
    if (dom.eqResetBtn) {
      dom.eqResetBtn.addEventListener('click', resetEq);
    }

    // Interactive EQ Graph Pointer & Keyboard Events
    if (dom.eqGraphStage) {
      dom.eqGraphStage.addEventListener('pointerdown', (e) => {
        if (!state.eq.enabled) return;
        const rect = dom.eqGraphStage.getBoundingClientRect();
        if (!rect.width || !rect.height) return;

        const handleEl = e.target.closest('.eq-handle');
        let bandIdx;
        if (handleEl) {
          bandIdx = Number(handleEl.dataset.bandIndex);
        } else {
          // Clicking anywhere on the graph grabs the closest frequency band column
          const ratioX = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / rect.width));
          bandIdx = Math.floor(ratioX * EQ_BANDS.length);
        }

        state.eqDragBand = bandIdx;
        dom.eqGraphStage.setPointerCapture(e.pointerId);
        updateEqFromPointer(e, bandIdx);
      });

      dom.eqGraphStage.addEventListener('pointermove', (e) => {
        if (state.eqDragBand < 0) return;
        updateEqFromPointer(e, state.eqDragBand);
      });

      const endEqDrag = (e) => {
        if (state.eqDragBand < 0) return;
        state.eqDragBand = -1;
        if (e.pointerId != null && dom.eqGraphStage.hasPointerCapture(e.pointerId)) {
          dom.eqGraphStage.releasePointerCapture(e.pointerId);
        }
        if (dom.eqDragTooltip) dom.eqDragTooltip.hidden = true;
        renderEqCurve();
        persistPlaybackSettings();
      };
      dom.eqGraphStage.addEventListener('pointerup', endEqDrag);
      dom.eqGraphStage.addEventListener('pointercancel', endEqDrag);

      // Double-click any handle to reset that band to 0 dB
      dom.eqGraphStage.addEventListener('dblclick', (e) => {
        if (!state.eq.enabled) return;
        const handleEl = e.target.closest('.eq-handle');
        if (!handleEl) return;
        const bandIdx = Number(handleEl.dataset.bandIndex);
        setEqBandGain(bandIdx, 0, false);
        persistPlaybackSettings();
      });

      // Keyboard ArrowUp / ArrowDown / Home / End on focused band handles
      dom.eqGraphStage.addEventListener('keydown', (e) => {
        if (!state.eq.enabled) return;
        const handleEl = e.target.closest('.eq-handle');
        if (!handleEl) return;
        const bandIdx = Number(handleEl.dataset.bandIndex);
        const cur = state.eq.gains[bandIdx];

        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
          e.preventDefault();
          setEqBandGain(bandIdx, cur + 1, false);
          persistPlaybackSettings();
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
          e.preventDefault();
          setEqBandGain(bandIdx, cur - 1, false);
          persistPlaybackSettings();
        } else if (e.key === 'Home') {
          e.preventDefault();
          setEqBandGain(bandIdx, 0, false);
          persistPlaybackSettings();
        }
      });
    }

    // Open Upload Modal
    dom.openUploadBtn.addEventListener('click', () => openUploadModal(null));
    dom.emptyAddBtn.addEventListener('click', () => openUploadModal(null));
    dom.closeUploadModalBtn.addEventListener('click', closeUploadModal);
    dom.cancelUploadBtn.addEventListener('click', closeUploadModal);
    dom.uploadModalBackdrop.addEventListener('click', closeUploadModal);
    dom.albumForm.addEventListener('submit', handleFormSubmit);

    // Cover drag & drop + input
    dom.coverInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        handleCoverFile(e.target.files[0]);
      }
      dom.coverInput.value = '';
    });
    setupDropzone(dom.coverDropzone, (files) => {
      if (files && files[0]) handleCoverFile(files[0]);
    });

    // Tracks drag & drop + input
    dom.tracksInput.addEventListener('change', (e) => {
      handleAudioFiles(e.target.files);
      dom.tracksInput.value = '';
    });
    setupDropzone(dom.tracksDropzone, (files) => {
      handleAudioFiles(files);
    });

    // Tracklist Event Delegation (preserves native dblclick & keyboard nav)
    dom.tracklist.addEventListener('click', (e) => {
      const li = e.target.closest('.track-item');
      if (!li) return;
      state.selectedTrackIndex = Number(li.dataset.trackIndex);
      updateTracklistHighlights();
    });

    dom.tracklist.addEventListener('dblclick', (e) => {
      const li = e.target.closest('.track-item');
      if (!li) return;
      const index = Number(li.dataset.trackIndex);
      if (state.viewingAlbumId) {
        state.playingAlbumId = state.viewingAlbumId;
      }
      state.selectedTrackIndex = index;
      loadAndPlayTrack(index, true);
    });

    dom.tracklist.addEventListener('keydown', (e) => {
      const li = e.target.closest('.track-item');
      if (!li) return;
      const index = Number(li.dataset.trackIndex);
      const items = dom.tracklist.querySelectorAll('.track-item');

      if (e.key === 'Enter') {
        e.preventDefault();
        if (state.viewingAlbumId) state.playingAlbumId = state.viewingAlbumId;
        state.selectedTrackIndex = index;
        loadAndPlayTrack(index, true);
      } else if (e.key === 'ArrowDown' && index + 1 < items.length) {
        e.preventDefault();
        state.selectedTrackIndex = index + 1;
        updateTracklistHighlights();
        items[index + 1].focus();
      } else if (e.key === 'ArrowUp' && index - 1 >= 0) {
        e.preventDefault();
        state.selectedTrackIndex = index - 1;
        updateTracklistHighlights();
        items[index - 1].focus();
      }
    });

    // Turntable Overlay controls
    dom.closeTurntableBtn.addEventListener('click', closeTurntable);
    dom.turntableBackdrop.addEventListener('click', closeTurntable);
    dom.editAlbumBtn.addEventListener('click', () => {
      const album = getAlbumById(state.viewingAlbumId || state.playingAlbumId);
      if (album) openUploadModal(album);
    });
    dom.deleteAlbumBtn.addEventListener('click', handleDeleteCurrentAlbum);

    // Mini-player controls
    dom.miniPlayerOpenBtn.addEventListener('click', () => {
      if (state.playingAlbumId) openTurntableForAlbum(state.playingAlbumId);
    });
    dom.miniPrevBtn.addEventListener('click', playPreviousTrack);
    dom.miniPlayPauseBtn.addEventListener('click', () => togglePlayPause());
    dom.miniNextBtn.addEventListener('click', () => playNextTrack(false));

    // Bottom Player Transport Controls
    dom.prevTrackBtn.addEventListener('click', playPreviousTrack);
    dom.playPauseBtn.addEventListener('click', () => togglePlayPause());
    dom.nextTrackBtn.addEventListener('click', () => playNextTrack(false));

    // Progress Bar Scrubbing (mouse + touch via Pointer Events)
    dom.progressBarWrap.addEventListener('pointerdown', (e) => {
      const targetTime = getScrubTimeFromEvent(e);
      if (targetTime == null) return;
      state.isScrubbing = true;
      state.scrubTargetTime = targetTime;
      dom.progressBarWrap.classList.add('is-dragging');
      dom.progressBarWrap.setPointerCapture(e.pointerId);
      updateProgressUI(targetTime, dom.audio.duration);
    });

    dom.progressBarWrap.addEventListener('pointermove', (e) => {
      if (!state.isScrubbing) return;
      const targetTime = getScrubTimeFromEvent(e);
      if (targetTime == null) return;
      state.scrubTargetTime = targetTime;
      updateProgressUI(targetTime, dom.audio.duration);
    });

    const endScrub = (e) => {
      if (!state.isScrubbing) return;
      state.isScrubbing = false;
      dom.progressBarWrap.classList.remove('is-dragging');
      if (e.pointerId != null && dom.progressBarWrap.hasPointerCapture(e.pointerId)) {
        dom.progressBarWrap.releasePointerCapture(e.pointerId);
      }
      if (
        state.scrubTargetTime != null &&
        Number.isFinite(dom.audio.duration) &&
        dom.audio.duration > 0
      ) {
        dom.audio.currentTime = state.scrubTargetTime;
        updateProgressUI(state.scrubTargetTime, dom.audio.duration);
      }
      state.scrubTargetTime = null;
    };
    dom.progressBarWrap.addEventListener('pointerup', endScrub);
    dom.progressBarWrap.addEventListener('pointercancel', endScrub);

    dom.progressBarWrap.addEventListener('keydown', (e) => {
      const dur = dom.audio.duration;
      if (!Number.isFinite(dur) || dur <= 0) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        dom.audio.currentTime = Math.min(dur, dom.audio.currentTime + 5);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        dom.audio.currentTime = Math.max(0, dom.audio.currentTime - 5);
      } else if (e.key === 'Home') {
        e.preventDefault();
        dom.audio.currentTime = 0;
      } else if (e.key === 'End') {
        e.preventDefault();
        dom.audio.currentTime = dur;
      }
    });

    // Volume
    const syncMuteUI = () => {
      const muted = dom.audio.muted || dom.audio.volume === 0;
      dom.volumeWrap.classList.toggle('is-muted', muted);
      dom.muteBtn.setAttribute('aria-label', muted ? 'Ativar som' : 'Silenciar');
      dom.muteBtn.title = muted ? 'Ativar som' : 'Silenciar';
    };

    function syncAudioVolumeAndMute(vol, muted) {
      dom.audio.volume = vol;
      dom.audio.muted = muted;
      if (dom.audioStandby) {
        dom.audioStandby.volume = vol;
        dom.audioStandby.muted = muted;
      }
    }

    syncAudioVolumeAndMute(Number(dom.volumeSlider.value), false);
    syncMuteUI();

    dom.volumeSlider.addEventListener('input', (e) => {
      const val = Number(e.target.value);
      syncAudioVolumeAndMute(val, val === 0);
      if (val > 0) state.lastVolume = val;
      syncMuteUI();
    });

    dom.muteBtn.addEventListener('click', () => {
      if (dom.audio.muted || dom.audio.volume === 0) {
        const vol = state.lastVolume || 0.8;
        syncAudioVolumeAndMute(vol, false);
        dom.volumeSlider.value = String(vol);
      } else {
        state.lastVolume = dom.audio.volume;
        syncAudioVolumeAndMute(dom.audio.volume, true);
        dom.volumeSlider.value = '0';
      }
      syncMuteUI();
    });

    // Audio Engine Events (attached to both decks; only active deck updates UI)
    [dom.audio, dom.audioStandby].filter(Boolean).forEach((el) => {
      el.addEventListener('timeupdate', () => {
        if (el !== dom.audio) return;
        if (!state.isScrubbing) {
          updateProgressUI(el.currentTime, el.duration);
        }
        scheduleGaplessIfNearEnd();
      });

      el.addEventListener('loadedmetadata', () => {
        if (el !== dom.audio) return;
        const dur = el.duration;
        updateProgressUI(el.currentTime, dur);
        const album = getAlbumById(state.playingAlbumId);
        const track = album && album.tracks ? album.tracks[state.playingTrackIndex] : null;
        if (track && (!track.duration || track.duration === 0) && Number.isFinite(dur) && dur > 0) {
          track.duration = dur;
          const row = dom.tracklist.querySelector(
            `.track-item[data-track-index="${state.playingTrackIndex}"] .track-duration`
          );
          if (row) row.textContent = formatTime(dur);
        }
      });

      el.addEventListener('play', () => {
        if (el !== dom.audio) return;
        if (!state.isPlaying) {
          state.isPlaying = true;
          syncPlaybackUI();
        }
      });

      el.addEventListener('pause', () => {
        if (el !== dom.audio) return;
        clearGaplessHandoff();
        if (state.isPlaying) {
          state.isPlaying = false;
          syncPlaybackUI();
        }
      });

      el.addEventListener('ended', () => {
        if (el !== dom.audio) return;
        if (!triggerGaplessSwap()) {
          playNextTrack(true);
        }
      });

      el.addEventListener('error', () => {
        if (el !== dom.audio) return;
        if (!el.getAttribute('src')) return;
        state.isPlaying = false;
        syncPlaybackUI();
        showToast('Não foi possível reproduzir esta faixa de áudio.');
      });
    });

    // Global Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (dragReorder.active) {
          cancelActiveDrag();
          return;
        }
        if (dom.coverLightboxModal && !dom.coverLightboxModal.hidden) {
          closeCoverLightbox();
          return;
        }
        if (dom.trackPropertiesModal && !dom.trackPropertiesModal.hidden) {
          closeTrackPropertiesModal();
          return;
        }
        if (dom.albumContextMenu && !dom.albumContextMenu.hidden) {
          closeAlbumContextMenu();
          return;
        }
        if (!dom.settingsModal.hidden) {
          closeSettingsModal();
        } else if (!dom.uploadModal.hidden) {
          closeUploadModal();
        } else if (state.isTurntableOpen) {
          closeTurntable();
        }
        return;
      }

      if (e.code === 'Space' && state.playingAlbumId && dom.uploadModal.hidden && dom.settingsModal.hidden) {
        const active = document.activeElement;
        const tag = active ? active.tagName : '';
        const role = active ? active.getAttribute('role') : '';
        const isInteractive =
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          tag === 'BUTTON' ||
          tag === 'A' ||
          role === 'option' ||
          role === 'slider' ||
          (active && active.isContentEditable);

        if (!isInteractive) {
          e.preventDefault();
          togglePlayPause();
        }
      }
    });
  }

  function setupDropzone(el, onFiles) {
    ['dragenter', 'dragover'].forEach((evt) => {
      el.addEventListener(evt, (e) => {
        e.preventDefault();
        el.classList.add('is-dragover');
      });
    });

    el.addEventListener('dragleave', (e) => {
      e.preventDefault();
      if (!el.contains(e.relatedTarget)) {
        el.classList.remove('is-dragover');
      }
    });

    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('is-dragover');
      if (e.dataTransfer && e.dataTransfer.files) {
        onFiles(e.dataTransfer.files);
      }
    });
  }

  /* ========================================================================
     Desktop Library Folder Actions (Tauri)
     ======================================================================== */
  if (window.MusicShelfDB && window.MusicShelfDB.isDesktop) {
    if (dom.chooseLibraryFolderBtn) {
      dom.chooseLibraryFolderBtn.addEventListener('click', async () => {
        try {
          const picked = await window.MusicShelfDB.pickLibraryFolder();
          if (!picked) return;
          await window.MusicShelfDB.setLibraryDir(picked);
          showToast('Pasta da biblioteca atualizada!');
          await loadLibrary();
          await updateStorageUsageView();
        } catch (err) {
          showToast('Erro ao alterar pasta: ' + (err && err.message ? err.message : err));
        }
      });
    }

    if (dom.openLibraryFolderBtn) {
      dom.openLibraryFolderBtn.addEventListener('click', async () => {
        try {
          await window.MusicShelfDB.openLibraryFolder();
        } catch (err) {
          showToast('Não foi possível abrir a pasta no Explorer.');
        }
      });
    }

    if (dom.resetLibraryFolderBtn) {
      dom.resetLibraryFolderBtn.addEventListener('click', async () => {
        try {
          await window.MusicShelfDB.setLibraryDir('');
          showToast('Pasta padrão restaurada.');
          await loadLibrary();
          await updateStorageUsageView();
        } catch (err) {
          showToast('Erro ao restaurar pasta padrão.');
        }
      });
    }
  }

  /* ========================================================================
     Autoplay on Album Click Preference
     ======================================================================== */
  const AUTOPLAY_STORAGE_KEY = 'musicShelf.autoplayOnAlbumClick';
  try {
    const savedAutoplay = localStorage.getItem(AUTOPLAY_STORAGE_KEY);
    state.autoplayOnAlbumClick = savedAutoplay === null ? true : savedAutoplay === 'true';
  } catch (_) {
    state.autoplayOnAlbumClick = true;
  }
  if (dom.autoplayAlbumToggle) {
    dom.autoplayAlbumToggle.checked = state.autoplayOnAlbumClick;
    dom.autoplayAlbumToggle.addEventListener('change', () => {
      state.autoplayOnAlbumClick = Boolean(dom.autoplayAlbumToggle.checked);
      try {
        localStorage.setItem(AUTOPLAY_STORAGE_KEY, String(state.autoplayOnAlbumClick));
      } catch (_) {}
      showToast(
        state.autoplayOnAlbumClick
          ? 'Reprodução automática ativada.'
          : 'Reprodução automática desativada.'
      );
    });
  }

  /* ========================================================================
     Custom Right-Click Context Menu (Albums) & Global Context Menu Control
     ======================================================================== */
  let contextMenuAlbumId = null;

  function openAlbumContextMenu(album, clientX, clientY) {
    if (!dom.albumContextMenu || !album) return;
    contextMenuAlbumId = album.id;
    dom.ctxMenuTitle.textContent = album.title || 'Disco sem título';
    dom.ctxMenuArtist.textContent = album.artist || 'Artista desconhecido';

    dom.albumContextMenu.hidden = false;
    const menuRect = dom.albumContextMenu.getBoundingClientRect();
    const pad = 10;
    const left = Math.min(clientX, window.innerWidth - menuRect.width - pad);
    const top = Math.min(clientY, window.innerHeight - menuRect.height - pad);
    dom.albumContextMenu.style.left = `${Math.max(pad, left)}px`;
    dom.albumContextMenu.style.top = `${Math.max(pad, top)}px`;
  }

  function closeAlbumContextMenu() {
    if (!dom.albumContextMenu || dom.albumContextMenu.hidden) return;
    dom.albumContextMenu.hidden = true;
    contextMenuAlbumId = null;
  }

  if (dom.ctxOpenAlbumBtn) {
    dom.ctxOpenAlbumBtn.addEventListener('click', () => {
      const id = contextMenuAlbumId;
      closeAlbumContextMenu();
      if (id) openTurntableForAlbum(id);
    });
  }

  if (dom.ctxEditAlbumBtn) {
    dom.ctxEditAlbumBtn.addEventListener('click', () => {
      const album = getAlbumById(contextMenuAlbumId);
      closeAlbumContextMenu();
      if (album) openUploadModal(album);
    });
  }

  if (dom.ctxDeleteAlbumBtn) {
    dom.ctxDeleteAlbumBtn.addEventListener('click', () => {
      const id = contextMenuAlbumId;
      closeAlbumContextMenu();
      if (id) deleteAlbumById(id);
    });
  }

  // Disable browser default right-click menu outside text inputs
  document.addEventListener('contextmenu', (e) => {
    const tag = e.target && e.target.tagName ? e.target.tagName : '';
    const isTextField =
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      (e.target && e.target.isContentEditable);
    if (isTextField) return;
    e.preventDefault();
    if (!e.target.closest || !e.target.closest('.vinyl-card')) {
      closeAlbumContextMenu();
    }
  });

  document.addEventListener('pointerdown', (e) => {
    if (
      dom.albumContextMenu &&
      !dom.albumContextMenu.hidden &&
      !dom.albumContextMenu.contains(e.target)
    ) {
      closeAlbumContextMenu();
    }
  });

  window.addEventListener('scroll', closeAlbumContextMenu, true);
  window.addEventListener('resize', closeAlbumContextMenu);

  /* ========================================================================
     3-Second Long-Press Drag-and-Drop Shelf Reordering
     ======================================================================== */
  const HOLD_TO_REORDER_MS = 1500;
  const HOLD_CHARGE_DELAY_MS = 200;
  const HOLD_MOVE_CANCEL_PX = 10;

  const dragReorder = {
    chargeTimer: null,
    holdTimer: null,
    pendingCard: null,
    pendingAlbum: null,
    startX: 0,
    startY: 0,
    currentX: 0,
    currentY: 0,
    active: false,
    suppressClick: false,
    albumId: null,
    originCard: null,
    ghostEl: null,
    ghostWidth: 160,
    ghostHeight: 160,
    targetAlbumId: null,
    targetPosition: null, // 'before' | 'after'
    targetCardEl: null,
    autoScrollRaf: null
  };

  function cancelPendingHold() {
    if (dragReorder.chargeTimer) {
      clearTimeout(dragReorder.chargeTimer);
      dragReorder.chargeTimer = null;
    }
    if (dragReorder.holdTimer) {
      clearTimeout(dragReorder.holdTimer);
      dragReorder.holdTimer = null;
    }
    if (dragReorder.pendingCard) {
      dragReorder.pendingCard.classList.remove('is-hold-charging');
      dragReorder.pendingCard = null;
    }
    dragReorder.pendingAlbum = null;
  }

  function startHoldToReorder(album, card, e) {
    cancelPendingHold();
    dragReorder.pendingAlbum = album;
    dragReorder.pendingCard = card;
    dragReorder.startX = e.clientX;
    dragReorder.startY = e.clientY;
    dragReorder.currentX = e.clientX;
    dragReorder.currentY = e.clientY;

    dragReorder.chargeTimer = setTimeout(() => {
      if (dragReorder.pendingCard === card && !dragReorder.active) {
        card.classList.add('is-hold-charging');
      }
    }, HOLD_CHARGE_DELAY_MS);

    dragReorder.holdTimer = setTimeout(() => {
      if (dragReorder.pendingCard === card && dragReorder.pendingAlbum === album) {
        activateAlbumDrag(album, card);
      }
    }, HOLD_TO_REORDER_MS);
  }

  function activateAlbumDrag(album, card) {
    cancelPendingHold();
    const rect = card.getBoundingClientRect();
    const sleeveRect = card.querySelector('.vinyl-sleeve')
      ? card.querySelector('.vinyl-sleeve').getBoundingClientRect()
      : rect;

    dragReorder.active = true;
    dragReorder.suppressClick = true;
    dragReorder.albumId = album.id;
    dragReorder.originCard = card;
    dragReorder.ghostWidth = sleeveRect.width;
    dragReorder.ghostHeight = sleeveRect.height;

    card.classList.add('is-drag-origin');
    document.body.classList.add('is-reordering-shelf');

    const ghost = document.createElement('div');
    ghost.className = 'vinyl-drag-ghost';
    ghost.style.width = `${sleeveRect.width}px`;
    ghost.innerHTML = `
      <div class="vinyl-drag-ghost-inner">
        <img src="${getAlbumCoverUrl(album)}" alt="" draggable="false" />
        <span class="vinyl-drag-ghost-badge">Movendo disco</span>
      </div>
    `;
    document.body.appendChild(ghost);
    dragReorder.ghostEl = ghost;

    updateGhostPosition(dragReorder.currentX, dragReorder.currentY);
    updateDropTarget(dragReorder.currentX, dragReorder.currentY);
    startDragAutoScroll();
  }

  function updateGhostPosition(x, y) {
    if (!dragReorder.ghostEl) return;
    const gx = x - dragReorder.ghostWidth / 2;
    const gy = y - dragReorder.ghostHeight / 2;
    dragReorder.ghostEl.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;
  }

  function clearDropIndicator() {
    if (dragReorder.targetCardEl) {
      dragReorder.targetCardEl.classList.remove('drop-before', 'drop-after');
      dragReorder.targetCardEl = null;
    }
    dragReorder.targetAlbumId = null;
    dragReorder.targetPosition = null;
  }

  function updateDropTarget(clientX, clientY) {
    const cards = Array.from(dom.shelfWall.querySelectorAll('.vinyl-card'));
    let bestCard = null;
    let bestDist = Infinity;

    for (const c of cards) {
      if (c.dataset.albumId === dragReorder.albumId) continue;
      const r = c.getBoundingClientRect();
      // Compute distance from pointer to card rectangle (preferring same shelf row)
      const dx = clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0;
      const dy = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
      const dist = dx + dy * 2.5;
      if (dist < bestDist) {
        bestDist = dist;
        bestCard = c;
      }
    }

    // Only highlight if reasonably close to a shelf card
    if (!bestCard || bestDist > 260) {
      clearDropIndicator();
      return;
    }

    const r = bestCard.getBoundingClientRect();
    const midX = r.left + r.width / 2;
    const pos = clientX < midX ? 'before' : 'after';

    if (dragReorder.targetCardEl !== bestCard || dragReorder.targetPosition !== pos) {
      clearDropIndicator();
      dragReorder.targetCardEl = bestCard;
      dragReorder.targetAlbumId = bestCard.dataset.albumId;
      dragReorder.targetPosition = pos;
      bestCard.classList.add(pos === 'before' ? 'drop-before' : 'drop-after');
    }
  }

  function startDragAutoScroll() {
    function step() {
      if (!dragReorder.active) {
        dragReorder.autoScrollRaf = null;
        return;
      }
      const edge = 70;
      if (dragReorder.currentY < edge) {
        window.scrollBy(0, -10);
      } else if (dragReorder.currentY > window.innerHeight - edge) {
        window.scrollBy(0, 10);
      }
      dragReorder.autoScrollRaf = requestAnimationFrame(step);
    }
    dragReorder.autoScrollRaf = requestAnimationFrame(step);
  }

  function cleanupDragVisuals() {
    clearDropIndicator();
    if (dragReorder.autoScrollRaf) {
      cancelAnimationFrame(dragReorder.autoScrollRaf);
      dragReorder.autoScrollRaf = null;
    }
    if (dragReorder.ghostEl) {
      dragReorder.ghostEl.remove();
      dragReorder.ghostEl = null;
    }
    if (dragReorder.originCard) {
      dragReorder.originCard.classList.remove('is-drag-origin');
      dragReorder.originCard = null;
    }
    document.body.classList.remove('is-reordering-shelf');
    dragReorder.active = false;
    dragReorder.albumId = null;
  }

  function cancelActiveDrag() {
    if (!dragReorder.active) return;
    cleanupDragVisuals();
    setTimeout(() => {
      dragReorder.suppressClick = false;
    }, 60);
  }

  async function finishActiveDrag() {
    const movedId = dragReorder.albumId;
    const targetId = dragReorder.targetAlbumId;
    const targetPos = dragReorder.targetPosition;
    cleanupDragVisuals();

    setTimeout(() => {
      dragReorder.suppressClick = false;
    }, 80);

    if (!movedId || !targetId || !targetPos || movedId === targetId) return;

    const fromIdx = state.albums.findIndex((a) => a.id === movedId);
    if (fromIdx < 0) return;

    const [movedAlbum] = state.albums.splice(fromIdx, 1);
    const targetIdx = state.albums.findIndex((a) => a.id === targetId);
    if (targetIdx < 0) {
      state.albums.splice(fromIdx, 0, movedAlbum);
      return;
    }

    const insertIdx = targetPos === 'before' ? targetIdx : targetIdx + 1;
    state.albums.splice(insertIdx, 0, movedAlbum);

    renderShelf();
    await persistAlbumOrder();
    showToast(`Posição de "${movedAlbum.title}" atualizada.`);
  }

  window.addEventListener('pointermove', (e) => {
    dragReorder.currentX = e.clientX;
    dragReorder.currentY = e.clientY;

    if (dragReorder.pendingCard && !dragReorder.active) {
      const dist = Math.hypot(e.clientX - dragReorder.startX, e.clientY - dragReorder.startY);
      if (dist > HOLD_MOVE_CANCEL_PX) {
        cancelPendingHold();
      }
      return;
    }

    if (dragReorder.active) {
      e.preventDefault();
      updateGhostPosition(e.clientX, e.clientY);
      updateDropTarget(e.clientX, e.clientY);
    }
  });

  window.addEventListener('pointerup', () => {
    if (dragReorder.active) {
      finishActiveDrag();
    } else {
      cancelPendingHold();
    }
  });

  window.addEventListener('pointercancel', () => {
    if (dragReorder.active) {
      cancelActiveDrag();
    } else {
      cancelPendingHold();
    }
  });

  window.addEventListener('blur', () => {
    if (dragReorder.active) {
      cancelActiveDrag();
    } else {
      cancelPendingHold();
    }
  });

  /* ========================================================================
     Expanded Album Cover Lightbox
     ======================================================================== */
  function openCoverLightbox() {
    if (!dom.coverLightboxModal) return;
    const album = getAlbumById(state.viewingAlbumId || state.playingAlbumId);
    if (!album) return;
    dom.coverLightboxImg.src = getAlbumCoverUrl(album);
    dom.coverLightboxImg.alt = `Capa ampliada de ${album.title}`;
    dom.coverLightboxTitle.textContent = album.title || '';
    dom.coverLightboxArtist.textContent = [album.artist, album.year].filter(Boolean).join(' • ');
    dom.coverLightboxModal.hidden = false;
  }

  function closeCoverLightbox() {
    if (!dom.coverLightboxModal) return;
    dom.coverLightboxModal.hidden = true;
  }

  if (dom.playerAlbumCover) {
    dom.playerAlbumCover.title = 'Clique para ampliar a capa';
    dom.playerAlbumCover.addEventListener('click', openCoverLightbox);
  }
  if (dom.coverLightboxBackdrop) {
    dom.coverLightboxBackdrop.addEventListener('click', closeCoverLightbox);
  }
  if (dom.coverLightboxImg) {
    dom.coverLightboxImg.addEventListener('click', closeCoverLightbox);
  }
  if (dom.closeCoverLightboxBtn) {
    dom.closeCoverLightboxBtn.addEventListener('click', closeCoverLightbox);
  }

  /* ========================================================================
     Track Properties Modal (Right-click on a track inside an album)
     ======================================================================== */
  let currentTrackPropPath = '';

  function formatAddedDatePtBr(timestampMs) {
    if (!Number.isFinite(timestampMs) || timestampMs <= 0) return 'Não disponível';
    try {
      const d = new Date(timestampMs);
      return d.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (_) {
      return 'Não disponível';
    }
  }

  function formatChannelsLabel(ch) {
    if (!Number.isFinite(ch) || ch <= 0) return 'Não disponível';
    if (ch === 1) return 'Mono (1 canal)';
    if (ch === 2) return 'Estéreo (2 canais)';
    return `${ch} canais`;
  }

  function formatSampleRateLabel(hz) {
    if (!Number.isFinite(hz) || hz <= 0) return 'Não disponível';
    const khz = hz / 1000;
    const formatted = Number.isInteger(khz) ? String(khz) : khz.toFixed(1).replace('.', ',');
    return `${formatted} kHz (${hz.toLocaleString('pt-BR')} Hz)`;
  }

  function closeTrackPropertiesModal() {
    if (!dom.trackPropertiesModal) return;
    dom.trackPropertiesModal.hidden = true;
    currentTrackPropPath = '';
  }

  async function openTrackPropertiesModal(album, track, trackIndex) {
    if (!dom.trackPropertiesModal || !album || !track) return;

    dom.trackPropsTitle.textContent = track.title || `Faixa ${trackIndex + 1}`;
    dom.trackPropsSubtitle.textContent = `${album.title} • ${album.artist} • Faixa ${trackIndex + 1}`;

    dom.trackPropFileType.textContent = 'Carregando...';
    dom.trackPropFileSize.textContent = 'Carregando...';
    dom.trackPropAddedDate.textContent = formatAddedDatePtBr(album.createdAt);
    dom.trackPropBitrate.textContent = 'Carregando...';
    dom.trackPropSampleRate.textContent = 'Carregando...';
    dom.trackPropChannels.textContent = 'Carregando...';
    dom.trackPropFilePath.textContent = track.audioPath || 'Armazenado no navegador (IndexedDB)';
    currentTrackPropPath = track.audioPath || '';
    if (dom.revealTrackFileBtn) {
      dom.revealTrackFileBtn.hidden = !currentTrackPropPath;
    }

    dom.trackPropertiesModal.hidden = false;

    const isTauri = Boolean(
      window.__TAURI__ &&
      window.__TAURI__.core &&
      typeof window.__TAURI__.core.invoke === 'function'
    );

    if (isTauri && track.audioPath) {
      try {
        const props = await window.__TAURI__.core.invoke('get_track_properties', {
          path: track.audioPath
        });
        dom.trackPropFileType.textContent = props.fileType || 'Arquivo de Áudio';
        dom.trackPropFileSize.textContent = formatBytes(props.fileSize || 0);
        dom.trackPropAddedDate.textContent = formatAddedDatePtBr(
          props.addedTimestampMs || album.createdAt
        );
        dom.trackPropFilePath.textContent = props.filePath || track.audioPath;

        let bitrate = props.bitrateKbps;
        const dur = props.durationSecs || track.duration || 0;
        if ((!bitrate || bitrate <= 0) && props.fileSize > 0 && dur > 0) {
          bitrate = Math.round((props.fileSize * 8) / dur / 1000);
        }
        dom.trackPropBitrate.textContent =
          bitrate && bitrate > 0 ? `${bitrate.toLocaleString('pt-BR')} kbps` : 'Não disponível';
        dom.trackPropSampleRate.textContent = formatSampleRateLabel(props.sampleRateHz);
        dom.trackPropChannels.textContent = formatChannelsLabel(props.channels);
        return;
      } catch (err) {
        console.warn('Erro ao ler propriedades da faixa:', err);
      }
    }

    // Fallback when running outside Tauri or without local file path
    const size = (track.blob && track.blob.size) || track.audioSize || 0;
    const dur = track.duration || 0;
    const approxBitrate = size > 0 && dur > 0 ? Math.round((size * 8) / dur / 1000) : 0;
    dom.trackPropFileType.textContent =
      (track.blob && track.blob.type) || (track.audioFile ? track.audioFile.split('.').pop().toUpperCase() : 'Áudio');
    dom.trackPropFileSize.textContent = size > 0 ? formatBytes(size) : 'Não disponível';
    dom.trackPropBitrate.textContent =
      approxBitrate > 0 ? `~${approxBitrate.toLocaleString('pt-BR')} kbps` : 'Não disponível';
    dom.trackPropSampleRate.textContent = 'Não disponível';
    dom.trackPropChannels.textContent = 'Não disponível';
  }

  if (dom.tracklist) {
    dom.tracklist.addEventListener('contextmenu', (e) => {
      const row = e.target.closest('.track-item');
      if (!row) return;
      e.preventDefault();
      e.stopPropagation();
      const idx = Number(row.dataset.trackIndex);
      const album = getAlbumById(state.viewingAlbumId || state.playingAlbumId);
      if (!album || !album.tracks || !Number.isInteger(idx) || !album.tracks[idx]) return;
      openTrackPropertiesModal(album, album.tracks[idx], idx);
    });
  }

  if (dom.closeTrackPropsBtn) {
    dom.closeTrackPropsBtn.addEventListener('click', closeTrackPropertiesModal);
  }
  if (dom.trackPropsBackdrop) {
    dom.trackPropsBackdrop.addEventListener('click', closeTrackPropertiesModal);
  }
  if (dom.revealTrackFileBtn) {
    dom.revealTrackFileBtn.addEventListener('click', () => {
      if (!currentTrackPropPath) return;
      if (window.__TAURI__ && window.__TAURI__.core) {
        window.__TAURI__.core
          .invoke('reveal_file_in_explorer', { path: currentTrackPropPath })
          .catch(() => showToast('Não foi possível abrir o arquivo no Explorer.'));
      }
    });
  }

  /* ========================================================================
     Start App
     ======================================================================== */
  bindEvents();
  loadLibrary();
})();
