// Composition root. Keep view state, rendering and event handlers in features/.
(() => {
  'use strict';
  const features = Object.freeze(CineverseFeatures);
  const { restore: restoreState } = window.CineverseState;
  const appStore = window.CineverseState.createStore();
  const stateGateway = window.CineverseState.createGateway(appStore);
  window.CineverseStateGateway = stateGateway;
  const stateActions = window.CineverseState.createActions(stateGateway);
  window.CineverseStateActions = stateActions;
  // Read on demand. A cloud change or backup restore can replace the entire object.
  const getState = stateGateway.getState;
  function normalizeStartup(appState) {
    // createStore already normalized settings and matching data. Only remove legacy home samples here.
    if (Array.isArray(appState.home.radar))
      appState.home.radar = appState.home.radar.filter(r => !String(r?.id || '').startsWith('radar-demo-'));
    appState.home.random = [];
    stateGateway.replace(appState, {
      persist: true,
      silent: true,
      source: 'app-main',
      reason: 'startup-normalize'
    });
    window.CineversePlan.normalizePlans(appState.movies);
  }
  normalizeStartup(getState());
  const shared = features.shared(getState);
  const { $, elements } = shared;
  const els = elements(
    'toast',
    'homeView',
    'libraryView',
    'detailView',
    'matchView',
    'radarView',
    'planView',
    'watchedView',
    'statsView',
    'settingsView'
  );
  function toastMsg(text) {
    els.toast.textContent = text;
    els.toast.classList.add('show');
    clearTimeout(els.toast._t);
    els.toast._t = setTimeout(() => els.toast.classList.remove('show'), 1800);
  }
  function setView(name, options) {
    return router.navigate(name, options);
  }
  // Background scans and preference changes can persist progress without rebuilding the views.
  function save() {
    stateGateway.replace(getState(), { persist: true, silent: true, source: 'app-main', reason: 'app-save' });
    if (!els.settingsView.classList.contains('hidden')) settings.updateStorage();
  }
  function commit() {
    save();
    renderAll();
  }
  function publishImport(movies, settings, targetIds = []) {
    const state = getState();
    const center = state.tmdbMatchCenter;
    const resumeIds = [...new Set([...center.resumeIds, ...targetIds])];
    stateGateway.replace({ ...state, movies, settings:{ ...state.settings, ...settings },
      tmdbMatchCenter:{ ...center, resumeIds, paused:resumeIds.length > 0 }
    }, { source:'library-import', reason:'merge' });
  }
  function restoreBackup(candidate) {
    stateGateway.replace(restoreState(candidate), {
      persist: true,
      silent: true,
      reason: 'backup-restore',
      contextReplace: true
    });
    window.dispatchEvent(new Event('cineverse:backup-restored'));
    settings.apply();
    renderAll();
  }
  const sharedUi = Object.freeze({ ...shared, getState, save, commit, setView, toastMsg, getContextVersion:stateGateway.getContextVersion });
  const scores = features.scores();
  const queue = features.queue({ getState });
  const library = features.library(sharedUi, {
    getContextVersion: stateGateway.getContextVersion,
    getCurrentView: () => router.getCurrent(),
    setFavorite: stateActions.setFavorite
  });
  const tmdb = features.tmdb({ getState }, { queue, unselect: library.unselect });
  const editor = features.editor(sharedUi, { tmdb, queue, unselect: library.unselect });
  const detail = features.detail(sharedUi, { stateActions, openMovieModal: editor.open, scores });
  const matching = features.matching(sharedUi, { tmdb, queue, openMovieModal: editor.open });
  const watched = features.watched(sharedUi, { openQuickWatchPicker: detail.openQuickWatchPicker });
  const radar = features.radar(sharedUi, {
    tmdb,
    openDetail: detail.open,
    prepareAction: detail.prepareAction
  });
  const home = features.home(sharedUi, {
    scores,
    weeklyRadar: radar.weekly,
    findMovieForRadar: radar.findMovieForRadar,
    openDetail: detail.open,
    showRecent: watched.showRecent
  });
  const plan = features.plan(sharedUi);
  const stats = features.stats(sharedUi, { openQuickWatchPicker: detail.openQuickWatchPicker });
  const settings = features.settings(sharedUi, { tmdb });
  const imports = features.imports(sharedUi, {
    restoreBackup, publishImport, startMatching:matching.complete, matchingBusy:matching.busy,
    matchesStorage:stateGateway.matchesStorage
  });
  const bulk = features.bulk(sharedUi, { previewTitles: imports.previewTitles });
  const quotes = features.quotes(sharedUi);
  features.layout(sharedUi);

  // Existing adapters rely on these APIs being available before content-center-runtime loads.
  window.MovieQuoteEngine = quotes.api;
  window.CineverseLibrary = window.CineverseLibrary.extend({
    collectExternalDetail: radar.collectExternalDetail
  });
  window.CineverseLibraryActions = window.CineverseLibraryActions || {};
  window.CineverseLibraryActions.openWatch = detail.openWatch;

  const pages = {
    home: { element: els.homeView },
    library: { element: els.libraryView, enter: library.render },
    detail: { element: els.detailView, enter: detail.render },
    match: { element: els.matchView, enter() { settings.syncImportSettings(); matching.render(); } },
    radar: { element: els.radarView, enter: radar.render },
    plan: { element: els.planView, enter: plan.render },
    watched: { element: els.watchedView, enter: watched.render },
    stats: { element: els.statsView, enter: stats.render },
    settings: { element: els.settingsView, enter: settings.render }
  };
  const router = window.CineverseRouter.createRouter({
    pages,
    detail: { enter: detail.enter, fallback: 'library' },
    passthrough: ['external-preview/', 'radar-preview/'],
    onNavigate({ name, previous, element }) {
      if (name !== 'library' && $('batchSelection').open) $('batchSelection').close();
      if (!previous) return;
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      const heading = element.querySelector('h2, #detailTitle');
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
    }
  });

  function renderAll() {
    home.render();
    library.render();
    matching.updateBadge();
    for (const name of ['match', 'radar', 'plan', 'watched', 'stats', 'detail', 'settings']) {
      const { element, enter } = pages[name];
      if (element.classList.contains('hidden') || (name === 'detail' && !detail.hasSelection())) continue;
      enter();
    }
  }
  stateGateway.subscribe(
    state => state,
    (_next, _previous, metadata) => {
      if (metadata?.source !== 'app-main') renderAll();
    }
  );
  document.addEventListener('movie-library:state-updated', e => {
    const next = e.detail?.state;
    if (!next || !Array.isArray(next.movies)) return;
    getState().movies = next.movies;
    if (next.tmdbMatchCenter) getState().tmdbMatchCenter = next.tmdbMatchCenter;
    renderAll();
  });

  // A single dispatcher preserves first-match semantics for nested controls.
  const clicks = [];
  const onClick = (selector, action) => clicks.push({ selector, action });
  onClick('.nav a[data-view]', (nav, e) => {
    e.preventDefault();
    setView(nav.dataset.view);
  });
  onClick('[data-view-link]', viewLink => {
    setView(viewLink.dataset.viewLink);
  });

  document.addEventListener('keydown', event => {
    if (!['Enter',' '].includes(event.key) || event.defaultPrevented || event.repeat) return;
    const link = event.target.closest?.('[role="button"][data-open-detail],[role="link"][data-open-detail],[role="button"][data-related-id]');
    if (link && event.target === link) { event.preventDefault(); link.click(); }
  });
  detail.bind(onClick);
  library.bind(onClick, editor.open);
  radar.bind(onClick);
  plan.bind(onClick);
  document.addEventListener('click', event => {
    for (const { selector, action } of clicks) {
      const target = event.target.closest(selector);
      if (target) {
        action(target, event);
        return;
      }
    }
  });
  for (const feature of [home, editor, bulk, matching, watched, stats, settings, imports, quotes])
    feature.bind();

  settings.apply();
  quotes.api.random();
  renderAll();
  router.start();
})();
