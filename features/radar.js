// Radar catalog, recommendations and external detail collection.
'use strict';
CineverseFeatures.radar = function createRadar(
  { getState, commit, setView, toastMsg, elements, CURRENT_MONTH, isCurrentWeek },
  { openDetail, openWatchModal, tmdb }
) {
  const { tmdbFetch, tmdbImage, tmdbCredential } = tmdb;
  const { uid, splitList, esc, escAttr, localToday } = window.CineverseCoreUtils;
  const { normalizeMovie } = window.CineverseState;
  const { isSeasonSourceWatch, getPlan } = window.CineverseDomain;
  const els = elements(
    'radarKeyword',
    'radarMatch',
    'radarSort',
    'radarTotal',
    'radarStrong',
    'radarHigh',
    'radarCollected',
    'radarPageGrid',
    'radarEmpty',
    'radarTasteTags',
    'radarPulseBar',
    'radarPulseCopy',
    'radarSignalList',
    'radarAutoUpdateBtn',
    'radarImportText',
    'radarImportDialog',
    'radarImportBtn',
    'radarGoLibrary',
    'radarImportClose',
    'radarImportCancel',
    'radarImportForm'
  );

  const radarState = { tab: 'week' };
  function normalizeRadarItem(r, index = 0) {
    const title = String(r?.title || '').trim();
    return {
      id: r?.id || 'radar-' + uid(),
      title,
      year: r?.year ? Number(r.year) : null,
      releaseDate: r?.releaseDate || '',
      meta: r?.meta || [r?.year, r?.runtime ? `${r.runtime} 分钟` : null].filter(Boolean).join(' · '),
      public: r?.public !== '' && r?.public != null ? Number(r.public) : null,
      match: r?.match !== '' && r?.match != null ? Number(r.match) : null,
      badge: r?.badge || '值得关注',
      kind:
        r?.kind || ((Number(r?.match) || 0) >= 93 ? 'hot' : (Number(r?.public) || 0) >= 9 ? 'good' : 'focus'),
      poster: r?.poster || 'p' + ((index % 4) + 1),
      posterUrl: r?.posterUrl || '',
      category: r?.category || 'week',
      reason: r?.reason || '这部电影值得继续观察，等待更多口碑与个人观看判断。',
      discoveredAt: r?.discoveredAt || localToday(),
      source: r?.source || '电影雷达',
      ignored: Boolean(r?.ignored),
      runtime: r?.runtime ? Number(r.runtime) : null,
      directors: Array.isArray(r?.directors) ? r.directors : splitList(r?.directors),
      countries: Array.isArray(r?.countries) ? r.countries : splitList(r?.countries),
      genres: Array.isArray(r?.genres) ? r.genres : splitList(r?.genres),
      tmdbId: r?.tmdbId || null
    };
  }
  function radarItems() {
    getState().home = getState().home || {};
    getState().home.radar = (getState().home.radar || [])
      .filter(r => !String(r?.id || '').startsWith('radar-demo-'))
      .map(normalizeRadarItem);
    return getState().home.radar;
  }
  function findMovieForRadar(r) {
    return (
      getState().movies.find(
        m => m.info.title === r.title && (!r.year || !m.info.year || Number(m.info.year) === Number(r.year))
      ) || null
    );
  }
  function radarMovieWasWatched(m) {
    return Boolean(
      m &&
        m.mediaType !== 'tv' &&
        (m.personal?.status === 'watched' || (m.watchHistory || []).some(w => !isSeasonSourceWatch(m, w)))
    );
  }
  function radarMatchesLibraryMovie(r, m) {
    if (!m || m.mediaType === 'tv') return false;
    if (r.tmdbId && m.info?.tmdbId && Number(r.tmdbId) === Number(m.info.tmdbId)) return true;
    const norm = v =>
      String(v || '')
        .toLowerCase()
        .normalize('NFKC')
        .replace(/[\s·・:：,，.。!！?？'"“”‘’()（）\[\]【】_-]+/g, '');
    const rt = norm(r.title),
      mt = norm(m.info?.title),
      mo = norm(m.info?.originalTitle);
    if (!rt || !(rt === mt || rt === mo)) return false;
    return !r.year || !m.info?.year || Number(r.year) === Number(m.info.year);
  }
  function radarAlreadyWatched(r) {
    return (getState().movies || []).some(m => radarMovieWasWatched(m) && radarMatchesLibraryMovie(r, m));
  }
  function collectRadarItem(r, { plan = false } = {}) {
    let m = findMovieForRadar(r);
    if (!m) {
      m = normalizeMovie({
        id: uid(),
        info: {
          title: r.title,
          originalTitle: '',
          year: r.year,
          releaseDate: r.releaseDate,
          directors: r.directors,
          countries: r.countries,
          runtime: r.runtime,
          genres: r.genres,
          posterUrl: r.posterUrl,
          overview: '',
          tmdbId: r.tmdbId
        },
        personal: { status: 'want', rating: null, tags: [], shortReview: '', favorite: false },
        watchHistory: [],
        plans: [],
        radar: {
          discovered: true,
          discoveredAt: r.discoveredAt,
          publicReputation: r.public,
          matchScore: r.match,
          reason: r.reason,
          source: r.source,
          ignored: false
        }
      });
      getState().movies.push(m);
    } else {
      m.radar = {
        ...(m.radar || {}),
        discovered: true,
        discoveredAt: r.discoveredAt || m.radar?.discoveredAt || localToday(),
        publicReputation: r.public,
        matchScore: r.match,
        reason: r.reason,
        source: r.source,
        ignored: false
      };
      if (m.personal.status === 'follow') m.personal.status = 'want';
    }
    if (plan && !getPlan(m, CURRENT_MONTH))
      m.plans.push({ month: CURRENT_MONTH, status: 'planned', plannedDate: null, movedTo: null });
    m.updatedAt = new Date().toISOString();
    commit();
    return m;
  }
  function collectExternalDetail(model, action = 'want') {
    const existing = (getState().movies || []).find(
      m => Number(model.tmdbId) && Number(m.info?.tmdbId) === Number(model.tmdbId) && m.mediaType === model.type
    );
    const now = new Date().toISOString();
    const m =
      existing ||
      normalizeMovie({
        id: uid(),
        mediaType: model.type,
        info: {
          title: model.title,
          originalTitle: model.originalTitle,
          year: model.year,
          releaseDate: model.releaseDate,
          firstAirDate: model.releaseDate,
          directors: model.creators,
          countries: model.countries,
          runtime: model.runtime,
          genres: model.genres,
          posterUrl: model.posterUrl,
          overview: model.overview,
          tmdbId: model.tmdbId
        },
        personal: {
          status: action === 'watch' ? 'watched' : 'want',
          rating: null,
          tags: [],
          shortReview: '',
          favorite: false
        },
        watchHistory: [],
        plans: [],
        radar:
          model.source === 'radar'
            ? {
                discovered: true,
                discoveredAt: model.discoveredAt,
                publicReputation: model.publicScore,
                matchScore: model.matchScore,
                reason: model.reason,
                source: '电影雷达',
                ignored: false
              }
            : { discovered: false, ignored: false },
        createdAt: now,
        updatedAt: now
      });
    if (!existing) getState().movies.push(m);
    m.personal = m.personal || {};
    m.personal.status = action === 'watch' ? 'watched' : 'want';
    m.plans = m.plans || [];
    if (action === 'plan' && !getPlan(m, CURRENT_MONTH))
      m.plans.push({ month: CURRENT_MONTH, status: 'planned', plannedDate: null, movedTo: null });
    m.updatedAt = now;
    commit();
    openDetail(m.id);
    if (action === 'watch') openWatchModal();
    else
      toastMsg(
        action === 'plan'
          ? `《${m.info.title}》已加入影视库和本月计划`
          : `《${m.info.title}》已加入影视库，状态为想看`
      );
    return m;
  }
  function radarFiltered() {
    const q = (els.radarKeyword?.value || '').trim().toLowerCase(),
      min = Number(els.radarMatch?.value || 0),
      sort = els.radarSort?.value || 'matchDesc';
    let rows = radarItems().filter(r => {
      if (radarState.tab === 'week' && (r.category !== 'week' || r.ignored || !isCurrentWeek(r.discoveredAt)))
        return false;
      if (radarState.tab === 'upcoming' && (r.category !== 'upcoming' || r.ignored)) return false;
      if (radarState.tab === 'high' && ((r.public || 0) < 9 || r.ignored)) return false;
      if (radarState.tab !== 'history' && r.ignored) return false;
      if (q && ![r.title, r.reason, r.source, r.badge, r.meta].join(' ').toLowerCase().includes(q))
        return false;
      if (min && (r.match || 0) < min) return false;
      return true;
    });
    rows.sort((a, b) =>
      sort === 'publicDesc'
        ? (b.public || 0) - (a.public || 0)
        : sort === 'releaseAsc'
          ? String(a.releaseDate || '9999').localeCompare(String(b.releaseDate || '9999'))
          : sort === 'newest'
            ? String(b.discoveredAt || '').localeCompare(String(a.discoveredAt || ''))
            : (b.match || 0) - (a.match || 0)
    );
    return rows;
  }
  function radarTasteTags() {
    const counts = new Map();
    getState()
      .movies.filter(m => (m.personal?.rating || 0) >= 8.5 || m.personal?.favorite)
      .forEach(m => (m.personal?.tags || []).forEach(t => counts.set(t, (counts.get(t) || 0) + 1)));
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(x => x[0]);
  }
  function renderRadarPage() {
    const all = radarItems(),
      rows = radarFiltered();
    els.radarTotal.textContent = all.length;
    els.radarStrong.textContent = all.filter(
      r => !r.ignored && ((r.match || 0) >= 93 || r.badge === '强烈推荐')
    ).length;
    els.radarHigh.textContent = all.filter(r => !r.ignored && (r.public || 0) >= 9).length;
    els.radarCollected.textContent = all.filter(r => findMovieForRadar(r)).length;
    document
      .querySelectorAll('[data-radar-tab]')
      .forEach(b => b.classList.toggle('active', b.dataset.radarTab === radarState.tab));
    els.radarPageGrid.innerHTML = '';
    els.radarEmpty.classList.toggle('hidden', rows.length > 0);
    rows.forEach((r, i) => {
      const m = findMovieForRadar(r),
        planned = m && getPlan(m, CURRENT_MONTH),
        card = document.createElement('article');
      card.className = 'radar-result-card' + (r.ignored ? ' ignored' : '');
      const art = r.posterUrl
        ? `<img src="${escAttr(r.posterUrl)}" alt="${escAttr(r.title)} 海报" loading="lazy">`
        : `<div class="poster-name">${esc(r.title)}</div>`;
      card.innerHTML = `<div class="radar-result-poster ${escAttr(r.poster || 'p' + ((i % 4) + 1))}">${art}</div><div class="radar-result-body"><div class="radar-result-title">${esc(r.title)}</div><div class="radar-result-meta"><span class="radar-result-badge ${escAttr(r.kind || 'focus')}">${esc(r.ignored ? '已忽略' : r.badge)}</span> ${esc(r.releaseDate ? `${r.releaseDate} · ${r.source}` : r.meta || r.source || '电影雷达')}</div><div class="radar-score-row"><div class="radar-score-box public" title="推荐生成时的评分快照"><span>推荐快照</span><b>${r.public != null ? '★ ' + Number(r.public).toFixed(1) : '—'}</b></div><div class="radar-score-box match"><span>与你匹配</span><b>${r.match != null ? `${Math.round(r.match)}%` : '—'}</b></div></div><div class="radar-card-actions">${m ? `<button class="success" data-radar-detail="${escAttr(r.id)}">已收藏 · 查看详情</button>` : `<button data-radar-collect="${escAttr(r.id)}">＋ 收藏</button>`}<button ${planned ? 'class="success"' : ''} data-radar-plan="${escAttr(r.id)}">${planned ? '✓ 已在本月计划' : '＋ 加入计划'}</button><button class="wide ${r.ignored ? 'success' : 'muted'}" data-radar-ignore="${escAttr(r.id)}">${r.ignored ? '恢复关注' : '忽略这次推荐'}</button></div><div class="radar-summary"><div class="radar-reason">${esc(r.reason || '')}</div><details class="radar-more"><summary>展开推荐理由与简介</summary><p class="radar-why">${esc(r.reason || '')}</p><p class="radar-overview"></p></details></div></div>`;
      els.radarPageGrid.appendChild(card);
    });
    const tags = radarTasteTags();
    els.radarTasteTags.innerHTML = tags.length
      ? tags.map(t => `<span>${esc(t)}</span>`).join('')
      : '<span>暂无足够个人标签</span>';
    const active = all.filter(r => !r.ignored && isCurrentWeek(r.discoveredAt)),
      pulse = Math.min(100, Math.round((active.length / 12) * 100));
    els.radarPulseBar.style.width = pulse + '%';
    els.radarPulseCopy.textContent = active.length
      ? `本周捕捉到 ${active.length} 部真实雷达信号，其中 ${active.filter(r => (r.match || 0) >= 90).length} 部与你高度匹配。`
      : '本周还没有雷达信号。';
    const signals = [
      ['90%+ 高匹配', active.filter(r => (r.match || 0) >= 90).length],
      ['9.0+ 高口碑', active.filter(r => (r.public || 0) >= 9).length],
      ['即将上映', active.filter(r => r.category === 'upcoming').length]
    ];
    els.radarSignalList.innerHTML = signals
      .map(([k, v]) => `<div class="radar-side-item"><span>${esc(k)}</span><b>${v}</b></div>`)
      .join('');
  }
  function radarPreferenceGenreNames() {
    const counts = new Map();
    for (const m of getState().movies || []) {
      const weight =
        (m.personal?.favorite ? 3 : 0) +
        (Number(m.personal?.rating) >= 9 ? 3 : Number(m.personal?.rating) >= 8 ? 1 : 0);
      if (!weight) continue;
      for (const g of m.info?.genres || []) counts.set(g, (counts.get(g) || 0) + weight);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(x => x[0]);
  }
  async function updateRadarFromTmdb() {
    if (els.radarAutoUpdateBtn.disabled) return;
    try {
      tmdbCredential();
    } catch (err) {
      toastMsg(err.message);
      setView('settings');
      return;
    }
    els.radarAutoUpdateBtn.disabled = true;
    els.radarAutoUpdateBtn.textContent = '正在读取 TMDb…';
    try {
      const language = getState().settings.tmdbLanguage || 'zh-CN';
      const [trend, upcoming, genres] = await Promise.all([
        tmdbFetch('/trending/movie/week', { language }),
        tmdbFetch('/movie/upcoming', { language, region: 'CN', page: 1 }),
        tmdbFetch('/genre/movie/list', { language })
      ]);
      const genreMap = new Map((genres.genres || []).map(g => [g.id, g.name])),
        prefs = new Set(radarPreferenceGenreNames()),
        existing = radarItems(),
        today = localToday();
      const scoreMatch = x => {
        const names = (x.genre_ids || []).map(id => genreMap.get(id)).filter(Boolean),
          overlap = names.filter(g => prefs.has(g)).length;
        return Math.max(
          55,
          Math.min(
            98,
            60 +
              overlap * 10 +
              (Number(x.vote_average) || 0) * 2 +
              ((Number(x.vote_count) || 0) >= 1000 ? 3 : 0)
          )
        );
      };
      const make = (x, category) =>
        normalizeRadarItem({
          id: `tmdb-${category}-${x.id}-${today}`,
          title: x.title || x.original_title || '',
          year: Number(String(x.release_date || '').slice(0, 4)) || null,
          releaseDate: x.release_date || '',
          public: x.vote_average != null ? Number(x.vote_average) : null,
          match: scoreMatch(x),
          badge: scoreMatch(x) >= 90 ? '强烈推荐' : Number(x.vote_average) >= 8.5 ? '高口碑' : '值得关注',
          category,
          reason: `TMDb 自动雷达：${prefs.size ? '与你高评分/收藏作品的类型偏好进行匹配；' : ''}本周热度与公开评分共同排序。`,
          discoveredAt: today,
          source: 'TMDb 自动雷达',
          posterUrl: tmdbImage(x.poster_path, 'w500'),
          genres: (x.genre_ids || []).map(id => genreMap.get(id)).filter(Boolean),
          tmdbId: x.id
        });
      const rawCandidates = [];
      for (const x of (trend.results || []).filter(x => x.id && x.title).slice(0, 20))
        rawCandidates.push(make(x, 'week'));
      for (const x of (upcoming.results || []).filter(x => x.id && x.title).slice(0, 20))
        rawCandidates.push(make(x, 'upcoming'));
      const skippedWatched = rawCandidates.filter(r => radarAlreadyWatched(r)).length,
        candidates = rawCandidates.filter(r => !radarAlreadyWatched(r));
      const byKey = new Map(
        existing.map(r => [
          `${r.source === 'TMDb 自动雷达' ? 'auto' : 'other'}|${r.tmdbId || r.title}|${r.category}`,
          r
        ])
      );
      for (const r of candidates) {
        const key = `auto|${r.tmdbId || r.title}|${r.category}`;
        const old = byKey.get(key);
        if (old) {
          Object.assign(old, { ...r, id: old.id, ignored: old.ignored });
        } else existing.push(r);
      }
      getState().home.radar = existing;
      commit();
      toastMsg(
        `已从 TMDb 更新雷达：本周 ${candidates.filter(x => x.category === 'week').length} 部 · 即将上映 ${candidates.filter(x => x.category === 'upcoming').length} 部${skippedWatched ? ` · 已排除 ${skippedWatched} 部看过电影` : ''}`
      );
    } catch (err) {
      toastMsg(`雷达更新失败：${err.message}`);
    } finally {
      els.radarAutoUpdateBtn.disabled = false;
      els.radarAutoUpdateBtn.textContent = '✦ 从 TMDb 更新';
    }
  }
  function importRadarJSON() {
    const raw = els.radarImportText.value.trim();
    if (!raw) {
      toastMsg('请先粘贴雷达 JSON');
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      toastMsg('JSON 格式无法解析');
      return;
    }
    const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.radar) ? parsed.radar : null;
    if (!arr) {
      toastMsg('需要 JSON 数组，或包含 radar 数组的对象');
      return;
    }
    const parsedIncoming = arr.map(normalizeRadarItem).filter(r => r.title),
      skippedWatched = parsedIncoming.filter(r => radarAlreadyWatched(r)).length,
      incoming = parsedIncoming.filter(r => !radarAlreadyWatched(r));
    if (!parsedIncoming.length) {
      toastMsg('没有识别到有效电影');
      return;
    }
    if (!incoming.length) {
      toastMsg(`没有可导入的新电影：${skippedWatched} 部都已经看过`);
      return;
    }
    const list = radarItems();
    for (const r of incoming) {
      const idx = list.findIndex(
        x => x.title === r.title && (!r.year || !x.year || Number(x.year) === Number(r.year))
      );
      if (idx >= 0) list[idx] = { ...list[idx], ...r, id: list[idx].id };
      else list.push(r);
    }
    getState().home.radar = list;
    els.radarImportDialog.close();
    els.radarImportText.value = '';
    commit();
    toastMsg(
      `已导入 ${incoming.length} 条电影雷达${skippedWatched ? ` · 已排除 ${skippedWatched} 部看过电影` : ''}`
    );
  }

  function bind(onClick) {
    onClick('[data-fav-radar]', favRadar => {
      const r = radarItems().find(x => x.title === favRadar.dataset.favRadar);
      if (r) {
        collectRadarItem(r);
        toastMsg(`已将《${r.title}》加入收藏`);
      }
    });
    onClick('[data-plan-radar]', planRadar => {
      const r = radarItems().find(x => x.title === planRadar.dataset.planRadar);
      if (r) {
        collectRadarItem(r, { plan: true });
        toastMsg(`已将《${r.title}》加入本月计划`);
      }
    });
    onClick('[data-radar-tab]', radarTab => {
      radarState.tab = radarTab.dataset.radarTab;
      renderRadarPage();
    });
    onClick('[data-radar-collect]', radarCollect => {
      const r = radarItems().find(x => x.id === radarCollect.dataset.radarCollect);
      if (r) {
        collectRadarItem(r);
        toastMsg(`《${r.title}》已进入影视库`);
      }
    });
    onClick('[data-radar-plan]', radarPlan => {
      const r = radarItems().find(x => x.id === radarPlan.dataset.radarPlan);
      if (r) {
        const m = collectRadarItem(r, { plan: true });
        toastMsg(`《${m.info.title}》已进入本月计划`);
      }
    });
    onClick('[data-radar-detail]', radarDetail => {
      const r = radarItems().find(x => x.id === radarDetail.dataset.radarDetail),
        m = r && findMovieForRadar(r);
      if (m) openDetail(m.id);
    });
    onClick('[data-radar-ignore]', radarIgnore => {
      const r = radarItems().find(x => x.id === radarIgnore.dataset.radarIgnore);
      if (r) {
        r.ignored = !r.ignored;
        const m = findMovieForRadar(r);
        if (m && m.radar) m.radar.ignored = r.ignored;
        commit();
        toastMsg(r.ignored ? '已忽略这次推荐' : '已恢复关注');
      }
    });
    els.radarPageGrid.addEventListener(
      'toggle',
      event => {
        if (event.target.matches('details.radar-more')) {
          event.target.querySelector('summary').textContent = event.target.open ? '收起' : '展开推荐理由与简介';
        }
      },
      true
    );
    [els.radarKeyword, els.radarMatch, els.radarSort].forEach(el =>
      el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', renderRadarPage)
    );
    els.radarAutoUpdateBtn.addEventListener('click', updateRadarFromTmdb);
    els.radarImportBtn.addEventListener('click', () => els.radarImportDialog.showModal());
    els.radarGoLibrary.addEventListener('click', () => setView('library'));
    els.radarImportClose.addEventListener('click', () => els.radarImportDialog.close());
    els.radarImportCancel.addEventListener('click', () => els.radarImportDialog.close());
    els.radarImportForm.addEventListener('submit', e => {
      e.preventDefault();
      importRadarJSON();
    });
  }
  return Object.freeze({ bind, render: renderRadarPage, radarItems, findMovieForRadar, collectExternalDetail });
};
