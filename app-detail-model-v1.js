(() => {
  'use strict';
  if (window.CineverseDetail) return;

  const { wantsMovie, isWatched } = window.CineverseDomain;
  const hasWatches = movie => Boolean((movie?.watchHistory || []).length);

  function stars(value) {
    if (value == null || value === '' || !Number.isFinite(Number(value))) return '';
    const n = Math.max(0, Math.min(5, Math.round(Number(value) / 2)));
    return '★'.repeat(n) + '☆'.repeat(5 - n);
  }

  function renderScore(value, display) {
    const label = document.getElementById('detailPublicScore');
    const missing = value == null || !Number.isFinite(Number(value));
    label.textContent = missing ? '暂无公众评分' : Number(value).toFixed(1);
    label.title = display?.title || '';
    label.closest('.detail-score')?.classList.toggle('unrated', missing);
    const star = document.getElementById('detailPublicStars');
    star.textContent = stars(value);
    star.hidden = missing;
  }

  function setWanted(movie, wanted) {
    movie.personal = movie.personal || {};
    movie.personal.want = Boolean(wanted);
    if (wanted && !hasWatches(movie) && ['unwatched','follow','want'].includes(movie.personal.status)) movie.personal.status = 'want';
    if (!wanted && movie.personal.status === 'want') movie.personal.status = hasWatches(movie) ? 'watched' : 'unwatched';
    movie.updatedAt = new Date().toISOString();
    return movie;
  }

  function clearWatches(movie) {
    movie.watchHistory = [];
    if (movie.personal?.status === 'watched') movie.personal.status = wantsMovie(movie) ? 'want' : 'unwatched';
    if (movie.personal) movie.personal.rating = null;
    movie.updatedAt = new Date().toISOString();
    return movie;
  }

  window.CineverseDetail = Object.freeze({ wantsMovie, hasWatches, isWatched, stars, renderScore, setWanted, clearWatches });
})();
