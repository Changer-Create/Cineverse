// Enrich only newly saved items. Browsing never writes to the library.
(() => {
  'use strict';
  let accountEpoch = 0;
  window.addEventListener('cineverse:account-change', () => { accountEpoch++; });

  async function fill(movieId, tmdb) {
    const gateway = window.CineverseStateGateway;
    const movie = gateway?.getState().movies.find(m => m.id === movieId);
    const id = Number(movie?.info?.tmdbId);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    if (movie.info.overview && movie.info.directors?.length && movie.info.genres?.length &&
        movie.info.countries?.length && movie.info.runtime) return;
    const version = gateway.getContextVersion(), epoch = accountEpoch;
    const owner = () => window.MovieCloudAccount?.getContext?.().userId || '';
    const user = owner(), type = movie.mediaType;
    const target = state => state.movies.find(m => m.id === movieId && m.mediaType === type && Number(m.info.tmdbId) === id);
    try {
      const bundle = await tmdb.fetchTmdbBundle(id, type);
      if (bundle.detail?.id !== id || bundle.mediaType !== type) return;
      gateway.update(state => tmdb.applyTmdbBundleToMovie(target(state), bundle), {
        source:'radar-experience', reason:'fill-missing-metadata',
        guard:state => gateway.getContextVersion() === version && epoch === accountEpoch && user === owner() && !!target(state)
      });
    } catch {
      // The saved film is still usable. Missing fields can be retried in the import center.
    }
  }
  window.CineverseRadarMetadata = Object.freeze({ fill });
})();
