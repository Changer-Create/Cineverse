// Legacy rating repair only. Never intercept serialization or update unrelated histories.
(() => {
  'use strict';
  const gateway = window.CineverseStateGateway;
  const domain = window.CineverseDomain;
  if (!gateway || !domain) return;
  const state = gateway.snapshot();
  let repaired = false;
  for (const movie of state.movies) {
    for (const target of [movie.personal, ...movie.watchHistory]) {
      if (target?.rating == null) continue;
      const rating = domain.personalScore(target.rating);
      if (rating !== target.rating) { target.rating = rating; repaired = true; }
    }
  }
  if (repaired) {
    gateway.replace(state, { source:'rating-sync', reason:'rating-migration' });
    localStorage.setItem('movie-cloud-dirty-v1', '1');
  }
})();
