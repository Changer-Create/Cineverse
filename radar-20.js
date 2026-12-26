(() => {
  'use strict';

  if (!window.CineverseDomain) return; // The content runtime is also loaded in the admin console.
  const STORAGE_KEY = 'movie-collection-v2';
  const TMDB_PROXY_URL = window.CineversePublicConfig?.tmdbProxyUrl || '';
  const TOTAL_TARGET = 20;
  const WANT_TARGET = 10;
  let generating = false;
  let generationRequestId = 0;
  let accountEpoch = 0;
  window.addEventListener('cineverse:account-change', () => { accountEpoch++; });
  const radarContext = () => ({ epoch:accountEpoch, account: window.MovieCloudAccount?.getContext?.() || null, stateVersion: stateGateway()?.getContextVersion?.() || 0 });
  const radarContextActive = context => {
    const api = window.MovieCloudAccount;
    const now = api?.getContext?.();
    if (context.account?.userId) {
      if (!api?.isContextActive?.(context.account)) return false;
    } else if (now?.userId || context.epoch !== accountEpoch) {
      return false;
    }
    return (stateGateway()?.getContextVersion?.() || 0) === context.stateVersion;
  };

  const pad = n => String(n).padStart(2, '0');
  const localToday = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const dateOnly = value => {
    const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  };
  const isCurrentWeek = value => {
    const d = dateOnly(value);
    if (!d) return false;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const start = new Date(now);
    const day = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - day);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return d >= start && d < end;
  };
  const safeJson = raw => {
    try { return JSON.parse(raw); } catch { return null; }
  };
  const stateGateway = () => window.CineverseStateGateway;
  const readState = () => stateGateway()?.snapshot?.() || safeJson(localStorage.getItem(STORAGE_KEY)) || null;
  const writeState = state => {
    const gateway = stateGateway();
    if (gateway?.replace) return gateway.replace(state, { source:'radar-20', reason:'radar-generate' });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return state;
  };
  const { radarTitle:normalizeText, radarMatchesMovie, isWatched } = window.CineverseDomain;
  const movieYear = movie => Number(movie?.info?.year) || Number(String(movie?.info?.releaseDate || '').slice(0, 4)) || null;
  const movieKey = movie => {
    const tmdb = Number(movie?.info?.tmdbId) || null;
    if (tmdb) return `tmdb:${tmdb}`;
    return `title:${normalizeText(movie?.info?.title)}:${movieYear(movie) || ''}`;
  };
  const radarKey = radar => {
    const tmdb = Number(radar?.tmdbId) || null;
    if (tmdb) return `tmdb:${tmdb}`;
    return `title:${normalizeText(radar?.title)}:${Number(radar?.year) || ''}`;
  };
  const alreadyWatched = (radar, movies) => movies.some(m => isWatched(m) && radarMatchesMovie(radar, m));

  function tasteProfile(movies) {
    const counts = new Map();
    for (const movie of movies) {
      const rating = Number(movie?.personal?.rating) || 0;
      const weight = (movie?.personal?.favorite ? 3 : 0) + (rating >= 9 ? 3 : rating >= 8 ? 1 : 0);
      if (!weight) continue;
      for (const genre of (movie?.info?.genres || [])) {
        if (!genre) continue;
        counts.set(genre, (counts.get(genre) || 0) + weight);
      }
    }
    return new Set([...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(x => x[0]));
  }

  function buildWantCandidates(state, prefs, ignoredKeys) {
    const movies = Array.isArray(state.movies) ? state.movies : [];
    return movies
      .filter(m => m?.mediaType !== 'tv' && window.CineverseDomain.wantsMovie(m) && m?.info?.title && !isWatched(m))
      .filter(m => !ignoredKeys.has(movieKey(m)))
      .map((m, index) => {
        const genres = Array.isArray(m?.info?.genres) ? m.info.genres.filter(Boolean) : [];
        const weight = genres.filter(g => prefs.has(g)).length + Number(Boolean(m.personal?.favorite));
        return {
          id: `want-${m.id || index}-${localToday()}`,
          title: m.info.title,
          year: movieYear(m),
          releaseDate: m.info.releaseDate || '',
          meta: [movieYear(m), m.info.runtime ? `${m.info.runtime} 分钟` : null].filter(Boolean).join(' · '),
          public: window.CineverseDomain.publicScore(m),
          overview: m.info.overview || '',
          generated:true, pool:'want', localId:m.id,
          badge:'想看片单', kind:'rec',
          poster: `p${(index % 4) + 1}`,
          posterUrl: m.info.posterUrl || '',
          category: 'week',
          reason: '',
          discoveredAt: localToday(),
          source: '想看片单',
          ignored: false,
          runtime: Number(m.info.runtime) || null,
          directors: Array.isArray(m.info.directors) ? m.info.directors : [],
          countries: Array.isArray(m.info.countries) ? m.info.countries : [],
          genres,
          tmdbId: m.info.tmdbId || null,
          _jitter: weight + Math.random(),
        };
      })
      .sort((a, b) => b._jitter - a._jitter);
  }

  async function tmdbFetch(path, params = {}) {
    if (!TMDB_PROXY_URL) throw new Error('在线影片服务尚未配置');
    const res = await fetch(TMDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, params }),
    });
    let body = null;
    try { body = await res.json(); } catch {}
    if (!res.ok) throw new Error(body?.message || body?.error || `TMDb 代理 HTTP ${res.status}`);
    return body || {};
  }

  async function optionalTmdb(path, params = {}) {
    try { return await tmdbFetch(path, params); }
    catch { return null; }
  }

  function tmdbImage(path, size = 'w500') {
    return path ? `https://image.tmdb.org/t/p/${size}${path}` : '';
  }

  function appendTmdbPool(target, seen, list, poolName, genreMap, prefs, ignoredKeys, selectedWantKeys, movies) {
    for (const x of (list || [])) {
      if (!x?.id || !(x.title || x.original_title)) continue;
      const title = x.title || x.original_title;
      const year = Number(String(x.release_date || '').slice(0, 4)) || null;
      const genres = (x.genre_ids || []).map(id => genreMap.get(id)).filter(Boolean);
      const weight = genres.filter(g=>prefs.has(g)).length;
      const radar = {
        id: `tmdb-week-${x.id}-${localToday()}`,
        title,
        year,
        releaseDate: x.release_date || '',
        meta: [year, poolName].filter(Boolean).join(' · '),
        public: Number(x.vote_average) > 0 && Number(x.vote_count) > 0 ? Number(x.vote_average) : null,
        votes:Number(x.vote_count) || 0, overview:x.overview || '', originalTitle:x.original_title || '',
        generated:true, pool:poolName, badge:poolName, kind:'focus', _weight:weight,
        poster: `p${(target.length % 4) + 1}`,
        posterUrl: tmdbImage(x.poster_path, 'w500'),
        category: 'week',
        reason:'',
        discoveredAt: localToday(),
        source: 'TMDb 自动雷达',
        ignored: false,
        runtime: null,
        directors: [],
        countries: [],
        genres,
        tmdbId: x.id,
      };
      const key = radarKey(radar);
      if (seen.has(key) || ignoredKeys.has(key) || selectedWantKeys.has(key)) continue;
      if (alreadyWatched(radar, movies)) continue;
      seen.add(key);
      target.push(radar);
    }
  }

  async function buildTmdbCandidates(state, prefs, ignoredKeys, selectedWantKeys, needed) {
    if (needed <= 0) return [];
    const language = state?.settings?.tmdbLanguage || 'zh-CN';
    const movies = Array.isArray(state.movies) ? state.movies : [];

    const [trendResult, upcomingResult, genreResult] = await Promise.allSettled([
      tmdbFetch('/trending/movie/week', { language }),
      tmdbFetch('/movie/upcoming', { language, region: 'CN', page: 1 }),
      tmdbFetch('/genre/movie/list', { language }),
    ]);

    const trend = trendResult.status === 'fulfilled' ? trendResult.value : null;
    const upcoming = upcomingResult.status === 'fulfilled' ? upcomingResult.value : null;
    const genreData = genreResult.status === 'fulfilled' ? genreResult.value : null;
    if (!trend && !upcoming) {
      const reason = trendResult.status === 'rejected' ? trendResult.reason?.message : upcomingResult.reason?.message;
      throw new Error(reason || 'TMDb 暂时无法连接');
    }

    const genreMap = new Map((genreData?.genres || []).map(g => [g.id, g.name]));
    const seen = new Set();
    const all = [];
    appendTmdbPool(all, seen, trend?.results, '本周热门', genreMap, prefs, ignoredKeys, selectedWantKeys, movies);
    appendTmdbPool(all, seen, upcoming?.results, '即将上映', genreMap, prefs, ignoredKeys, selectedWantKeys, movies);

    if (all.length < needed) {
      const upcoming2 = await optionalTmdb('/movie/upcoming', { language, region: 'CN', page: 2 });
      appendTmdbPool(all, seen, upcoming2?.results, '即将上映', genreMap, prefs, ignoredKeys, selectedWantKeys, movies);
    }
    if (all.length < needed) {
      const popular = await optionalTmdb('/movie/popular', { language, region: 'CN', page: 1 });
      appendTmdbPool(all, seen, popular?.results, '热门', genreMap, prefs, ignoredKeys, selectedWantKeys, movies);
    }
    if (all.length < needed) {
      const topRated = await optionalTmdb('/movie/top_rated', { language, region: 'CN', page: 1 });
      appendTmdbPool(all, seen, topRated?.results, '高分', genreMap, prefs, ignoredKeys, selectedWantKeys, movies);
    }

    // Reserve space for both sources. Sort inside each by real genre overlap, then TMDb votes.
    all.sort((a,b) => b._weight - a._weight || b.votes - a.votes);
    const future = all.filter(r=>r.releaseDate > localToday());
    const current = all.filter(r=>!r.releaseDate || r.releaseDate <= localToday());
    const picks = [];
    while (picks.length < needed && (future.length || current.length)) {
      if (current.length) picks.push(current.shift());
      if (future.length && picks.length < needed) picks.push(future.shift());
    }
    return picks.map(({_weight, ...r})=>r);
  }

  function showToast(message, duration = 3600) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove('show'), duration);
  }

  function setBusy(busy) {
    generating = busy;
    const button = document.getElementById('radarAutoUpdateBtn');
    if (button) {
      button.disabled = busy;
      button.textContent = busy ? '正在更新…' : '更新本周片单';
    }
  }

  function commitRadarBatch(latestState, batch, requestId) {
    if (requestId !== generationRequestId) return false;
    const latest = latestState || {};
    const currentRadar = Array.isArray(latest.home?.radar) ? latest.home.radar : [];
    const ignoredKeys = new Set(currentRadar.filter(r => r?.ignored).map(radarKey));
    const retained = currentRadar.filter(r => r?.ignored || !isCurrentWeek(r?.discoveredAt) ||
      !(r.generated || (!r.manual && ['TMDb 自动雷达','想看片单'].includes(r.source))));
    const pinned = new Set(retained.filter(r=>r.manual || isCurrentWeek(r.discoveredAt)).map(radarKey));
    const safeBatch = batch.filter(r => !ignoredKeys.has(radarKey(r)) && !pinned.has(radarKey(r)) &&
      !alreadyWatched(r, latest.movies || []) &&
      (r.pool !== 'want' || latest.movies.some(m => m.id === r.localId && window.CineverseDomain.wantsMovie(m)))
    ).slice(0, TOTAL_TARGET);
    if (!safeBatch.length) throw new Error('没有可加入的新影片，已保留原片单。');
    latest.home = { ...(latest.home || {}), radar: [...retained, ...safeBatch] };
    return latest;
  }

  async function generateRadar20() {
    if (generating) return;
    const state = readState();
    if (!state) {
      showToast('电影雷达暂时无法读取本地收藏数据');
      return;
    }
    const requestId = ++generationRequestId;
    const requestContext = radarContext();
    setBusy(true);
    showToast('正在读取本周热门和上映信息…', 10000);
    try {
      const allRadar = Array.isArray(state.home.radar) ? state.home.radar : [];
      const ignoredKeys = new Set(allRadar.filter(r => r?.ignored).map(radarKey));
      const prefs = tasteProfile(Array.isArray(state.movies) ? state.movies : []);
      const wantPool = buildWantCandidates(state, prefs, ignoredKeys);
      const wantSelected = wantPool.slice(0, WANT_TARGET).map(({ _jitter, ...r }) => r);
      const selectedWantKeys = new Set(wantSelected.map(radarKey));
      const tmdbNeeded = TOTAL_TARGET - wantSelected.length;
      const tmdbSelected = await buildTmdbCandidates(state, prefs, ignoredKeys, selectedWantKeys, tmdbNeeded);

      if (!tmdbSelected.length && !wantSelected.length) throw new Error('暂时没有可推荐的影片，请稍后重试。');
      const batch = [...wantSelected, ...tmdbSelected].slice(0, TOTAL_TARGET);
      if (requestId !== generationRequestId || !radarContextActive(requestContext)) throw new Error('电影雷达生成结果已过期，未覆盖当前状态');
      const gateway = stateGateway();
      if (gateway?.matchesStorage?.() === false) throw new Error('片库已在其他页面更新，请刷新后重试。');
      let applied = false;
      const committed = gateway?.update
        ? gateway.update(latest => {
            if (requestId !== generationRequestId || !radarContextActive(requestContext)) return latest;
            applied = true;
            return commitRadarBatch(latest, batch, requestId);
          }, { source:'radar-20', reason:'radar-generate', guard:() => requestId === generationRequestId && radarContextActive(requestContext) })
        : commitRadarBatch(readState(), batch, requestId);
      if (!committed || (gateway?.update && !applied)) throw new Error('电影雷达生成结果已过期，未覆盖当前状态');
      if (!gateway?.update) writeState(committed);

      const count = committed.home.radar.filter(r=>r.generated && !r.ignored && isCurrentWeek(r.discoveredAt)).length;
      showToast(`本周片单已更新，共 ${count} 部。`);
      setBusy(false);
      window.dispatchEvent(new Event('cineverse:radar-generated'));
    } catch (err) {
      showToast(`电影雷达生成失败：${err?.message || err}`, 6000);
      setBusy(false);
    }
  }

  function wireControls() {
    const updateButton = document.getElementById('radarAutoUpdateBtn');
    if (updateButton) updateButton.textContent = '更新本周片单';

    document.addEventListener('click', event => {
      const button = event.target.closest?.('#radarAutoUpdateBtn');
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      generateRadar20();
    }, true);
  }

  wireControls();
})();
