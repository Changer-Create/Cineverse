(() => {
  'use strict';
  if (window.CineverseState) return;

  const V2_KEY = 'movie-collection-v2';
  const LEGACY_KEY = 'movie-collection-state-v1';
  const { DEFAULT_SETTINGS, EMPTY_HOME } = window.CineverseAppConstants;
  const { uid, safeJSON, splitList } = window.CineverseCoreUtils;
  function normalizeMatchCenter(value) {
    // Each restore owns its arrays, including when the old backup has no matching data.
    const center = {
      lastScanAt:'', lastTotal:0, lastAuto:0, lastManual:0,
      rows:[], resumeIds:[], paused:false, ...value
    };
    center.rows = Array.isArray(center.rows) ? [...center.rows] : [];
    center.resumeIds = Array.isArray(center.resumeIds) ? [...center.resumeIds] : [];
    center.paused = center.resumeIds.length > 0;
    return center;
  }

  function normalizeSettings(value) {
    const settings = { ...DEFAULT_SETTINGS, ...(value || {}) };
    delete settings.tmdbKey;
    delete settings.brandTitle;
    delete settings.brandSubtitle;
    delete settings.brandLogoDataUrl;
    delete settings.libraryPageSize;
    return settings;
  }

  function normalizeMovie(movie = {}) {
    const normalizeType = value => ['movie', 'tv', 'unknown'].includes(String(value || '')) ? String(value) : 'movie';
    // Flat V1 exports may already contain notes and plans. Keep them when upgrading.
    if (!movie.info) {
      const { id, mediaType, personal, watchHistory, plans, external, watched, createdAt, updatedAt, radar, ...info } = movie;
      const history = Array.isArray(watchHistory) ? watchHistory : watched ? [{ date:null, rating:null, note:'', venue:'' }] : [];
      return normalizeMovie({
        id, mediaType, info, external, createdAt:createdAt || updatedAt, updatedAt, radar,
        personal: { status:history.length || watched ? 'watched' : 'want', ...personal },
        watchHistory:history, plans:(plans || []).map(plan => typeof plan === 'string' ? {month:plan,status:'planned'} : plan)
      });
    }
    return {
      ...movie,
      id:movie.id || uid(),
      mediaType:normalizeType(movie.mediaType || movie.info.mediaType),
      info:{
        ...movie.info,
        title:movie.info.title || '', originalTitle:movie.info.originalTitle || '',
        year:movie.info.year ? Number(movie.info.year) : null,
        releaseDate:movie.info.releaseDate || movie.info.firstAirDate || '',
        firstAirDate:movie.info.firstAirDate || movie.info.releaseDate || '',
        lastAirDate:movie.info.lastAirDate || '',
        numberOfSeasons:movie.info.numberOfSeasons != null ? Number(movie.info.numberOfSeasons) : null,
        numberOfEpisodes:movie.info.numberOfEpisodes != null ? Number(movie.info.numberOfEpisodes) : null,
        tvStatus:movie.info.tvStatus || '',
        directors:Array.isArray(movie.info.directors) ? movie.info.directors : splitList(movie.info.directors),
        countries:Array.isArray(movie.info.countries) ? movie.info.countries : splitList(movie.info.countries),
        runtime:movie.info.runtime ? Number(movie.info.runtime) : null,
        genres:Array.isArray(movie.info.genres) ? movie.info.genres : splitList(movie.info.genres),
        posterUrl:movie.info.posterUrl || '', overview:movie.info.overview || '',
        tmdbId:movie.info.tmdbId || movie.tmdbId || null,
        tmdbVoteAverage:movie.info.tmdbVoteAverage ?? null,
        tmdbScoreSourceKey:movie.info.tmdbScoreSourceKey ?? null,
        doubanId:movie.info.doubanId || movie.doubanId || null
      },
      personal:{
        ...movie.personal,
        status:movie.personal?.status === 'follow' ? (movie.watchHistory?.length ? 'watched' : 'unwatched') : (movie.personal?.status || 'want'),
        ...(movie.personal?.progress ? { progress:structuredClone(movie.personal.progress) } : {}),
        want:movie.personal?.status === 'follow' || (movie.personal?.want ?? ((movie.personal?.status || 'want') === 'want')),
        rating:movie.personal?.rating !== '' && movie.personal?.rating != null ? Number(movie.personal.rating) : null,
        tags:Array.isArray(movie.personal?.tags) ? movie.personal.tags : splitList(movie.personal?.tags),
        shortReview:movie.personal?.shortReview || '', favorite:Boolean(movie.personal?.favorite)
      },
      watchHistory:Array.isArray(movie.watchHistory) ? movie.watchHistory : [],
      plans:Array.isArray(movie.plans) ? movie.plans : [],
      radar:movie.radar || { discovered:false, ignored:false },
      createdAt:movie.createdAt || new Date().toISOString(),
      updatedAt:movie.updatedAt || new Date().toISOString(),
      external:movie.external || {}
    };
  }

  function normalizeState(candidate = {}) {
    // Give older radar items stable IDs once so that preview, ignore and restore select the same item.
    const home = { ...structuredClone(EMPTY_HOME), ...(candidate.home || {}) };
    if (Array.isArray(home.radar)) home.radar = home.radar.filter(Boolean).map(item =>
      ({ ...item, id:String(item.id || 'radar-'+uid()) }));
    return {
      ...candidate,
      movies:(candidate.movies || []).map(normalizeMovie),
      settings:normalizeSettings(candidate.settings),
      home,
      tmdbMatchCenter:normalizeMatchCenter(candidate.tmdbMatchCenter)
    };
  }

  function persist(state, serialized = JSON.stringify(state)) {
    localStorage.setItem(V2_KEY, serialized);
    return state;
  }

  function load() {
    const saved = safeJSON(localStorage.getItem(V2_KEY));
    if (saved) {
      const oldSettings = saved.settings || {};
      const state = normalizeState(saved);
      if (oldSettings.profileName === '锦荣' && oldSettings.profileRole === '影视收藏家' && !oldSettings.profileAvatarDataUrl) {
        state.settings.profileName = '电影爱好者';
        state.settings.profileRole = '';
        persist(state);
      }
      return state;
    }
    const legacy = safeJSON(localStorage.getItem(LEGACY_KEY));
    return persist(normalizeState({ movies:Array.isArray(legacy) ? legacy : [] }));
  }

  function restore(candidate) {
    if (!candidate || !Array.isArray(candidate.movies)) throw new Error('不是可识别的 V2 备份');
    return normalizeState(candidate);
  }

  function backup(state) {
    const clean = normalizeState(structuredClone(state));
    return { schemaVersion:2, exportedAt:new Date().toISOString(), app:'影视收藏夹 V2', state:clean };
  }

  function createStore(initialState = load()) {
    let state = initialState;
    // An open tab can already be stale when the user selects a file.
    let lastSaved = localStorage.getItem(V2_KEY);
    const listeners = new Set();
    let contextVersion = 0;
    return Object.freeze({
      getState:() => state,
      getContextVersion:() => contextVersion,
      matchesStorage:() => localStorage.getItem(V2_KEY) === lastSaved,
      replace(nextState, metadata = {}) {
        if (metadata.persist !== false) {
          const serialized = JSON.stringify(nextState);
          persist(nextState, serialized);
          lastSaved = serialized;
        }
        if (metadata.contextReplace) contextVersion += 1;
        state = nextState;
        if (!metadata.silent) listeners.forEach(listener => listener(state, metadata));
        return state;
      },
      update(updater, metadata = {}) {
        if (typeof metadata.guard === 'function' && !metadata.guard(state)) return state;
        const nextState = structuredClone(state);
        updater(nextState);
        return this.replace(nextState, metadata);
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      }
    });
  }

  function createActions(gateway) {
    if (!gateway || typeof gateway.update !== 'function') throw new TypeError('State Actions require a compatible gateway');
    const updateMovie = (movieId, mutator, reason) => {
      let changed = false;
      gateway.update(state => {
        const movie = (state.movies || []).find(item => String(item?.id) === String(movieId));
        if (!movie) return;
        if (mutator(movie, state) === false) return;
        movie.updatedAt = new Date().toISOString();
        changed = true;
      }, { source:'state-actions', reason });
      return changed;
    };
    return Object.freeze({
      setFavorite(movieId, favorite) {
        return updateMovie(movieId, movie => {
          movie.personal = movie.personal || {};
          movie.personal.favorite = Boolean(favorite);
        }, 'favorite');
      },
      setWanted(movieId, wanted) {
        return updateMovie(movieId, (movie) => {
          movie.personal = movie.personal || {};
          movie.personal.want = Boolean(wanted);
          const watched = Array.isArray(movie.watchHistory) && movie.watchHistory.length > 0;
          if (wanted && !watched && ['follow','unwatched','want'].includes(movie.personal.status)) movie.personal.status = 'want';
          if (!wanted && movie.personal.status === 'want') movie.personal.status = watched ? 'watched' : 'unwatched';
        }, 'want');
      },
      setRating(movieId, rating) {
        return updateMovie(movieId, movie => {
          movie.personal = movie.personal || {};
          const value = Number(rating);
          movie.personal.rating = Number.isFinite(value) && value > 0 ? Math.min(10, value) : null;
        }, 'rating');
      },
      appendWatchRecord(movieId, record) {
        return updateMovie(movieId, movie => {
          if (window.CineversePlan) {
            window.CineversePlan.recordWatch(movie, structuredClone(record));
            return;
          }
          movie.watchHistory = Array.isArray(movie.watchHistory) ? movie.watchHistory : [];
          movie.watchHistory.push(structuredClone(record));
          movie.personal = movie.personal || {};
          movie.personal.status = 'watched';
        }, 'watch-record');
      },
      setPlan(movieId, plannedDate, status = 'planned') {
        return updateMovie(movieId, movie => {
          const date = String(plannedDate || '');
          const month = date.slice(0, 7);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{4}-\d{2}$/.test(month)) return false;
          movie.plans = Array.isArray(movie.plans) ? movie.plans : [];
          let plan = movie.plans.find(item => item?.month === month);
          if (!plan) { plan = { month, status, plannedDate:date, movedTo:null }; movie.plans.push(plan); }
          else { plan.status = status; plan.plannedDate = date; plan.movedTo = null; }
          return true;
        }, 'plan-update');
      },
      restoreAll(candidate) {
        const next = restore(candidate);
        gateway.replace(next, { source:'state-actions', reason:'restore-all', contextReplace:true });
        return next;
      }
    });
  }

  function createGateway(store) {
    if (!store || typeof store.getState !== 'function' || typeof store.replace !== 'function') {
      throw new TypeError('State Gateway requires a compatible store');
    }

    const identity = state => state;
    return Object.freeze({
      getState:() => store.getState(),
      getContextVersion:() => store.getContextVersion(),
      matchesStorage:() => store.matchesStorage(),
      snapshot:() => structuredClone(store.getState()),
      replace(nextState, metadata = {}) {
        return store.replace(nextState, metadata);
      },
      update(updater, metadata = {}) {
        if (typeof updater !== 'function') throw new TypeError('State updater must be a function');
        return store.update(updater, metadata);
      },
      subscribe(selector, listener, options = {}) {
        const select = typeof selector === 'function' ? selector : identity;
        if (typeof listener !== 'function') throw new TypeError('State listener must be a function');
        const equals = typeof options.equals === 'function' ? options.equals : Object.is;
        let selected = select(store.getState());
        if (options.immediate) listener(selected, undefined, { reason:'subscribe' }, store.getState());
        return store.subscribe((state, metadata) => {
          const nextSelected = select(state);
          if (equals(selected, nextSelected)) return;
          const previousSelected = selected;
          selected = nextSelected;
          listener(nextSelected, previousSelected, metadata, state);
        });
      }
    });
  }

  window.CineverseState = Object.freeze({
    keys:Object.freeze({ app:V2_KEY, legacy:LEGACY_KEY }),
    normalizeSettings, normalizeMovie, normalizeMatchCenter, normalizeState, load, persist, restore, backup, createStore, createGateway, createActions
  });
})();
