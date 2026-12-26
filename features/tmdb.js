// Fetch, attach and merge movie or series data. Selection and pending rows stay with their owners.
'use strict';
CineverseFeatures.tmdb = function createTmdb({ getState }, { unselect, queue }) {
  const { removeMatchRow } = queue;
  const { uniq, uniqBy } = window.CineverseDomain;
  const { cleanTitle: cleanTmdbTitle, seasonInfoFromMovie } = window.CineverseTmdbMatch;
  const Domain = window.CineverseDomain;

  const tmdbClient = window.CineverseTmdbClient.createClient({
    getLanguage: () => getState().settings.tmdbLanguage || 'zh-CN'
  });
  const TmdbMatch = window.CineverseTmdbMatch;
  function tmdbCredential() {
    return 'proxy';
  }
  const tmdbFetch = (path, params = {}) => tmdbClient.request(path, params);
  const tmdbImage = window.CineverseTmdbClient.image;
  function movieNeedsTmdb(m) {
    const i = m?.info || {},
      tv = m?.mediaType === 'tv',
      unknown = m?.mediaType === 'unknown',
      seasonal = Boolean(seasonInfoFromMovie(m));
    return (
      (seasonal && m.mediaType !== 'tv') ||
      unknown ||
      !i.tmdbId ||
      !i.originalTitle ||
      !(tv ? i.firstAirDate || i.releaseDate : i.releaseDate) ||
      !(i.directors || []).length ||
      !(i.countries || []).length ||
      !(i.genres || []).length ||
      !i.posterUrl ||
      !i.overview
    );
  }
  function seasonSourceRecord(movie) {
    const x = seasonInfoFromMovie(movie),
      hist = (movie.watchHistory || [])
        .filter(w => String(w.venue || '').includes('豆瓣'))
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))),
      latest = hist[0] || null;
    return {
      id: String(movie.info?.doubanId || movie.external?.douban?.id || ''),
      title: x?.sourceTitle || movie.info?.title || '',
      originalTitle: x?.sourceOriginal || movie.info?.originalTitle || '',
      season: x?.season ?? null,
      status: movie.personal?.status || '',
      rating: movie.personal?.rating ?? latest?.rating ?? null,
      date: latest?.date || '',
      comment: movie.personal?.shortReview || '',
      lastImportedAt: movie.external?.douban?.lastImportedAt || movie.updatedAt || ''
    };
  }
  function annotateSeasonHistory(movie, sourceSeason) {
    for (const w of movie.watchHistory || []) {
      if (String(w.venue || '').includes('豆瓣')) {
        if (sourceSeason != null && w.sourceSeason == null) w.sourceSeason = sourceSeason;
        if (movie.info?.doubanId && !w.sourceDoubanId) w.sourceDoubanId = String(movie.info.doubanId);
        if (!w.sourceTitle) w.sourceTitle = movie.info?.title || '';
      }
    }
  }
  function mergeUniqueHistories(target, source, sourceSeason) {
    target.watchHistory = target.watchHistory || [];
    annotateSeasonHistory(source, sourceSeason);
    for (const w of source.watchHistory || []) {
      const item = { ...w };
      const key = x =>
        [x.date || '', x.rating ?? '', x.sourceDoubanId || '', x.sourceSeason ?? '', x.note || ''].join('|');
      if (!target.watchHistory.some(x => key(x) === key(item))) target.watchHistory.push(item);
    }
  }
  function collapseTvSeriesForMovie(anchor, bundle) {
    if (!anchor || bundle?.mediaType !== 'tv') return { anchor, merged: 0 };
    const d = bundle.detail || {},
      hint = seasonInfoFromMovie(anchor),
      baseKey = cleanTmdbTitle(
        d.original_name ||
          hint?.originalBase ||
          hint?.titleBase ||
          anchor.info.originalTitle ||
          anchor.info.title
      );
    const candidates = (getState().movies || [])
      .filter(m => m.id !== anchor.id)
      .filter(m => {
        if (m.info?.tmdbId) return m.mediaType === 'tv' && Number(m.info.tmdbId) === Number(d.id);
        const sx = seasonInfoFromMovie(m);
        if (!sx) return false;
        const k1 = cleanTmdbTitle(sx.originalBase || sx.titleBase),
          k2 = cleanTmdbTitle(sx.titleBase || sx.originalBase);
        return (
          !!baseKey &&
          (k1 === baseKey ||
            k2 === baseKey ||
            cleanTmdbTitle(d.name || '') === k1 ||
            cleanTmdbTitle(d.name || '') === k2)
        );
      });
    const group = [anchor, ...candidates];
    anchor.external = anchor.external || {};
    anchor.external.doubanSeasons = Array.isArray(anchor.external.doubanSeasons)
      ? anchor.external.doubanSeasons
      : [];
    // Keep progress even when the search starts on another season.
    const inProgress = group.find(m => m.personal?.progress && ['watching','paused','dropped'].includes(m.personal.status));
    const progressStatus = inProgress?.personal.status;
    const srcRecords = [];
    for (const m of group) {
      const sx = seasonInfoFromMovie(m);
      if (sx) annotateSeasonHistory(m, sx.season);
      const rec = sx ? seasonSourceRecord(m) : null;
      if (rec && rec.id && !srcRecords.some(x => x.id === rec.id)) srcRecords.push(rec);
      for (const r of m.external?.doubanSeasons || [])
        if (r?.id && !srcRecords.some(x => String(x.id) === String(r.id))) srcRecords.push(r);
      if (m.id !== anchor.id) mergeUniqueHistories(anchor, m, sx?.season);
      anchor.personal.tags = uniq([...(anchor.personal.tags || []), ...(m.personal?.tags || [])]);
      anchor.personal.favorite = Boolean(anchor.personal.favorite || m.personal?.favorite);
      anchor.personal.want = Domain.wantsMovie(anchor) || Domain.wantsMovie(m);
      anchor.plans = uniqBy([...(anchor.plans || []), ...(m.plans || [])], x =>
        [x.month, x.status, x.plannedDate || ''].join('|')
      );
      anchor.radar = {
        ...(anchor.radar || {}),
        ...(m.radar?.discovered ? m.radar : {}),
        discovered: Boolean(anchor.radar?.discovered || m.radar?.discovered)
      };
      if (!anchor.personal.shortReview && m.personal?.shortReview)
        anchor.personal.shortReview = m.personal.shortReview;
    }
    anchor.external.doubanSeasons = uniqBy([...(anchor.external.doubanSeasons || []), ...srcRecords], x =>
      String(x.id || '')
    ).filter(x => x.id);
    const importedRatings = anchor.external.doubanSeasons
        .map(x => Number(x.rating))
        .filter(x => Number.isFinite(x) && x > 0),
      distinct = [...new Set(importedRatings)];
    const latest = Domain.latestSession({...anchor,mediaType:'tv'});
    if (latest) anchor.personal.rating = Domain.personalScore(latest.rating);
    else if (distinct.length === 1) anchor.personal.rating = distinct[0];
    else if (distinct.length > 1) anchor.personal.rating = null;
    const watchedSeasons = anchor.external.doubanSeasons
      .filter(x => x.status === 'watched' && Number(x.season) > 0)
      .map(x => Number(x.season));
    if (watchedSeasons.length) {
      const total = Number(d.number_of_seasons) || null,
        max = Math.max(...watchedSeasons),
        uniqueCount = new Set(watchedSeasons).size;
      anchor.personal.status = total && max >= total && uniqueCount >= total ? 'watched' : 'watching';
    } else if (anchor.external.doubanSeasons.some(x => x.status === 'want')) anchor.personal.status = 'want';
    if (inProgress) {
      anchor.personal.progress = structuredClone(inProgress.personal.progress);
      anchor.personal.status = progressStatus;
    }
    anchor.mediaType = 'tv';
    anchor.info.title = d.name || hint?.titleBase || anchor.info.title;
    anchor.info.originalTitle = d.original_name || hint?.originalBase || anchor.info.originalTitle;
    anchor.info.tmdbId = d.id || anchor.info.tmdbId;
    anchor.updatedAt = new Date().toISOString();
    const removeIds = new Set(candidates.map(x => x.id));
    const state = getState();
    if (Array.isArray(state.home?.featured)) state.home.featured = uniq(state.home.featured.map(id=>removeIds.has(id) ? anchor.id : id));
    for (const row of state.home?.radar || []) if (removeIds.has(row.localId)) row.localId = anchor.id;
    if (state.tmdbMatchCenter?.resumeIds) {
      state.tmdbMatchCenter.resumeIds = state.tmdbMatchCenter.resumeIds.filter(id=>!removeIds.has(id));
      state.tmdbMatchCenter.paused = state.tmdbMatchCenter.resumeIds.length > 0;
    }
    state.movies = state.movies.filter(m => !removeIds.has(m.id));
    for (const id of removeIds) {
      unselect(id);
      removeMatchRow(id);
    }
    removeMatchRow(anchor.id);
    return { anchor, merged: removeIds.size };
  }
  const fetchTmdbBundle = (tmdbId, mediaType = 'movie') => tmdbClient.bundle(tmdbId, mediaType);
  function applyTmdbBundleToMovie(movie, bundle, { overwrite = false } = {}) {
    const d = bundle.detail || {},
      c = bundle.credits || {},
      type = bundle.mediaType === 'tv' ? 'tv' : 'movie',
      i = movie.info || (movie.info = {});
    Domain.setTmdbAssociation(movie, type, d.id || i.tmdbId);
    const tv = type === 'tv';
    const creatorNames = tv
      ? uniq(
          [
            ...(d.created_by || []).map(x => x.name),
            ...(c.crew || [])
              .filter(x =>
                (x.jobs || []).some(j => ['Series Director', 'Director', 'Executive Producer'].includes(j.job))
              )
              .slice(0, 6)
              .map(x => x.name)
          ].filter(Boolean)
        )
      : uniq(
          (c.crew || [])
            .filter(x => x.job === 'Director')
            .map(x => x.name)
            .filter(Boolean)
        );
    const countries = (d.production_countries || []).map(x => zhCountry(x.iso_3166_1, x.name)).filter(Boolean);
    if (tv && !countries.length)
      (d.origin_country || []).forEach(code => countries.push(zhCountry(code, code)));
    const genres = (d.genres || []).map(x => x.name).filter(Boolean);
    const put = (key, value, valid = v => v !== '' && v != null) => {
      if (valid(value) && (overwrite || !i[key] || (Array.isArray(i[key]) && !i[key].length))) i[key] = value;
    };
    if (
      d.id === Number(i.tmdbId) &&
      window.CineverseScoreCachePolicy.validScore(d.vote_average) != null &&
      Number.isSafeInteger(d.vote_count) &&
      d.vote_count > 0
    ) {
      i.tmdbVoteAverage = d.vote_average;
      i.tmdbScoreSourceKey = Domain.tmdbSourceKey(movie);
    }
    put('originalTitle', tv ? d.original_name || '' : d.original_title || '');
    const date = tv ? d.first_air_date || '' : d.release_date || '';
    put('releaseDate', date);
    if (tv) put('firstAirDate', d.first_air_date || '');
    put('year', date.slice(0, 4) ? Number(date.slice(0, 4)) : null);
    put('runtime', tv ? (d.episode_run_time || [])[0] || null : d.runtime || null);
    put('directors', creatorNames, v => Array.isArray(v) && v.length);
    put('countries', countries, v => Array.isArray(v) && v.length);
    put('genres', genres, v => Array.isArray(v) && v.length);
    put('overview', d.overview || '');
    put('posterUrl', tmdbImage(d.poster_path, 'w500'));
    if (tv) {
      put('lastAirDate', d.last_air_date || '');
      put('numberOfSeasons', d.number_of_seasons ?? null);
      put('numberOfEpisodes', d.number_of_episodes ?? null);
      put('tvStatus', d.status || '');
    }
    if (!i.title) i.title = tv ? d.name || d.original_name || '' : d.title || d.original_title || '';
    movie.updatedAt = new Date().toISOString();
    return movie;
  }
  const tmdbSearchByTitle = (query, tvOnly = false) => tmdbClient.search(query, { tvOnly });
  const matchBatchTmdbMovie = movie => TmdbMatch.matchMovie(movie, tmdbSearchByTitle);
  function zhCountry(code, fallback = '') {
    try {
      return new Intl.DisplayNames(['zh-CN'], { type: 'region' }).of(code) || fallback;
    } catch {
      return fallback || code;
    }
  }

  return Object.freeze({
    tmdbFetch,
    tmdbImage,
    tmdbCredential,
    movieNeedsTmdb,
    collapseTvSeriesForMovie,
    fetchTmdbBundle,
    applyTmdbBundleToMovie,
    matchBatchTmdbMovie
  });
};
