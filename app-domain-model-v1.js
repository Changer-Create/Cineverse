(() => {
  'use strict';

  const moviesOf = state => Array.isArray(state?.movies) ? state.movies : [];
  const uniq = values => [...new Set((values || []).filter(Boolean))];
  const uniqBy = (values, keyOf) => {
    const seen = new Set();
    return (values || []).filter(value => {
      const key = keyOf(value);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  const tmdbSourceKey = movie => {
    const raw = movie?.info?.tmdbId;
    const id = typeof raw === 'number' || (typeof raw === 'string' && /^\d+$/.test(raw)) ? Number(raw) : NaN;
    return Number.isSafeInteger(id) && id > 0 && ['movie','tv'].includes(movie?.mediaType) ? `${movie.mediaType}:${id}` : '';
  };
  function setTmdbAssociation(movie, mediaType, tmdbId) {
    const previous = tmdbSourceKey(movie);
    movie.info ||= {};
    movie.mediaType = mediaType;
    movie.info.tmdbId = tmdbId;
    if (previous !== tmdbSourceKey(movie)) {
      movie.info.tmdbVoteAverage = null;
      movie.info.tmdbScoreSourceKey = null;
      if (movie.radar) movie.radar.publicReputation = null;
    }
    return movie;
  }

  // Unkeyed legacy fields remain in backups, but cannot prove their association.
  const publicScore = (movie, cache = {}, now = Date.now()) => {
    const valid = value => {
      return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10 ? value : null;
    };
    const key = tmdbSourceKey(movie);
    if (!key) return null;
    const row = cache[key];
    if (row?.status === 'empty') return null;
    if (row && Number(row.expiresAt) > now && valid(row.score) != null) return valid(row.score);
    // Imported TMDb fields have no verified freshness; UI labels them as prior values.
    if (movie?.info?.tmdbScoreSourceKey !== key) return null;
    const legacy = valid(movie?.info?.tmdbVoteAverage);
    return legacy != null && legacy > 0 ? legacy : null;
  };

  // Movie and TV identifiers belong to separate namespaces. Never use a title to override a known ID.
  const radarTitle = value => String(value || '').toLowerCase().normalize('NFKC')
    .replace(/[\s·・:：,，.。!！?？'"“”‘’()（）\[\]【】_-]+/g, '');
  function radarMatchesMovie(item, movie) {
    if (!item || !movie || movie.mediaType === 'tv') return false;
    if (item.localId) return movie.id === item.localId;
    const info = movie.info || {};
    if (item.tmdbId && info.tmdbId) return Number(item.tmdbId) === Number(info.tmdbId);
    const title = radarTitle(item.title);
    if (!title || (title !== radarTitle(info.title) && title !== radarTitle(info.originalTitle))) return false;
    const year = Number(item.year) || Number(String(item.releaseDate || '').slice(0,4));
    const localYear = Number(info.year) || Number(String(info.releaseDate || '').slice(0,4));
    return !year || !localYear || year === localYear;
  }
  const hasPlan = (movie, month) => (movie?.plans || []).some(plan => !month || plan.month === month);
  const getPlan = (movie, month) => (movie?.plans || []).find(plan => plan.month === month);
  const editablePlan = (movie, month) => {
    const plans = movie?.plans || [];
    const planned = plans.filter(p=>p.status === 'planned').sort((a,b)=>a.month.localeCompare(b.month));
    return planned.find(p=>p.month === month) || planned.find(p=>p.month > month) ||
      getPlan(movie, month) || planned.at(-1);
  };
  const planEntries = (state, month) => moviesOf(state).flatMap(movie =>
    (movie.plans || []).filter(plan => plan.month === month).map(plan => ({ movie, plan }))
  );
  const watchEntries = state => moviesOf(state).flatMap(movie => {
    const history = movie.watchHistory || [];
    return history.map((watch, index) => ({ movie, watch, index, totalForMovie: history.length }));
  });

  const mediaTypeLabel = movie => movie?.mediaType === 'tv' ? '剧集' : movie?.mediaType === 'unknown' ? '待识别' : '电影';
  const mediaTypeIcon = movie => movie?.mediaType === 'tv' ? '📺' : movie?.mediaType === 'unknown' ? '◌' : '🎬';
  const wantsMovie = movie => movie?.personal?.want ?? ['want','follow'].includes(movie?.personal?.status);
  const isWatched = movie => movie?.personal?.status === 'watched' ||
    (Boolean(movie?.watchHistory?.length) && !['watching','paused','dropped'].includes(movie?.personal?.status));
  const displayStatus = movie => {
    const status = movie?.personal?.status;
    if (status === 'watching') return ['watching', '在看'];
    if (status === 'paused') return ['paused', '暂停'];
    if (status === 'dropped') return ['dropped', '弃剧'];
    if (isWatched(movie)) return ['watched', movie?.mediaType === 'tv' ? '已看完' : '看过'];
    return ['unwatched', '未看'];
  };
  const progressLabel = movie => {
    const {season, episode} = movie.personal?.progress || {};
    return [displayStatus(movie)[1], Number(season) > 0 && `第 ${Number(season)} 季`,
      Number(episode) > 0 && `第 ${Number(episode)} 集`].filter(Boolean).join(' · ');
  };

  const isSeasonSourceWatch = (movie, watch) => movie?.mediaType === 'tv'
    && Number(watch?.sourceSeason) > 0
    && Boolean(watch?.sourceDoubanId || String(watch?.venue || '').includes('豆瓣'));
  // Old libraries used 0 as the unscored value. Only explicit actions change ratings.
  const personalScore = value => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 && n <= 10 ? n : null;
  };
  const newestWatches = movie => [...(movie?.watchHistory || [])].reverse().sort((a,b) =>
    String(b.date || '').localeCompare(String(a.date || '')));
  const latestSession = movie => newestWatches(movie).find(w => !isSeasonSourceWatch(movie,w));
  function refreshRating(movie) {
    movie.personal.rating = personalScore(latestSession(movie)?.rating);
  }
  function editRating(movie, value) {
    const rating = personalScore(value);
    if (movie.personal.rating === rating) return;
    const latest = latestSession(movie);
    if (latest) latest.rating = rating;
    movie.personal.rating = rating;
  }
  function removeMovie(state, id) {
    state.movies = state.movies.filter(m => m.id !== id);
    if (Array.isArray(state.home?.featured)) state.home.featured = state.home.featured.filter(key => key !== id);
    const center = state.tmdbMatchCenter;
    if (center) {
      center.rows = (center.rows || []).filter(row => row.movieId !== id);
      center.resumeIds = (center.resumeIds || []).filter(key => key !== id);
      center.paused = center.resumeIds.length > 0;
    }
  }
  const posterHue = movie => [...String(movie?.info?.title || '')]
    .reduce((hue, character) => (hue + character.charCodeAt(0) * 7) % 360, 0);
  const metrics = (state, { year, month }) => {
    const movies = moviesOf(state);
    const current = new Set();
    const previous = new Set();
    for (const movie of movies) for (const watch of movie.watchHistory || []) {
      const date = String(watch.date || '');
      if (date.startsWith(String(year))) current.add(movie.id);
      if (date.startsWith(String(year - 1))) previous.add(movie.id);
    }
    const plans = movies.flatMap(movie => (movie.plans || []).filter(plan => plan.month === month));
    return {
      yearWatched: current.size,
      prevYearWatched: previous.size,
      want: movies.filter(wantsMovie).length,
      plans: plans.length,
      done: plans.filter(plan => plan.status === 'completed').length,
      total: movies.length
    };
  };

  window.CineverseDomain = Object.freeze({
    personalScore, newestWatches, latestSession, refreshRating, editRating, removeMovie,
    radarTitle, radarMatchesMovie, publicScore, tmdbSourceKey, setTmdbAssociation, moviesOf, uniq, uniqBy, hasPlan, getPlan, editablePlan, planEntries, watchEntries,
    mediaTypeLabel, mediaTypeIcon, displayStatus, wantsMovie, isWatched, progressLabel, isSeasonSourceWatch, posterHue, metrics
  });
})();
