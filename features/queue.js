// Keep matching rows consistent across bulk import, manual edits and season merges.
'use strict';
CineverseFeatures.queue = function createQueue({ getState }) {
  function compactTmdbCandidate(c) {
    return c
      ? {
          id: c.id,
          media_type: c.media_type || 'movie',
          title: c.title || '',
          original_title: c.original_title || '',
          release_date: c.release_date || '',
          name: c.name || '',
          original_name: c.original_name || '',
          first_air_date: c.first_air_date || '',
          poster_path: c.poster_path || '',
          overview: c.overview || ''
        }
      : null;
  }
  function matchCenterRows() {
    const state = getState();
    if (!Array.isArray(state.tmdbMatchCenter?.rows)) {
      state.tmdbMatchCenter = window.CineverseState.normalizeMatchCenter(state.tmdbMatchCenter);
    }
    return state.tmdbMatchCenter.rows;
  }
  function matchRowFor(movieId) {
    return matchCenterRows().find(r => r.movieId === movieId);
  }
  function upsertMatchRow(row) {
    const rows = matchCenterRows(),
      idx = rows.findIndex(r => r.movieId === row.movieId),
      clean = {
        ...row,
        candidates: (row.candidates || []).map(compactTmdbCandidate).filter(Boolean),
        updatedAt: new Date().toISOString()
      };
    if (idx >= 0) rows[idx] = { ...rows[idx], ...clean };
    else rows.push(clean);
    return clean;
  }
  function removeMatchRow(movieId) {
    const rows = matchCenterRows();
    getState().tmdbMatchCenter.rows = rows.filter(r => r.movieId !== movieId);
  }

  function keepSkipped() {
    const rows = matchCenterRows();
    getState().tmdbMatchCenter.rows = rows.filter(row => row.status === 'skipped');
  }

  return Object.freeze({ matchCenterRows, matchRowFor, upsertMatchRow, removeMatchRow, keepSkipped });
};
