// Matching center, batch scan, manual resolution and season cleanup.
'use strict';
CineverseFeatures.matching = function createMatching(
  { getState, save, commit, setView, toastMsg, $, elements, phoneLayout },
  { openMovieModal, tmdb, queue }
) {
  const { matchCenterRows, matchRowFor, upsertMatchRow, removeMatchRow } = queue;
  const {
    tmdbImage,
    tmdbCredential,
    movieNeedsTmdb,
    collapseTvSeriesForMovie,
    fetchTmdbBundle,
    applyTmdbBundleToMovie,
    matchBatchTmdbMovie
  } = tmdb;
  const { esc, escAttr } = window.CineverseCoreUtils;
  const { mediaTypeLabel } = window.CineverseDomain;
  const {
    cleanTitle: cleanTmdbTitle,
    seasonInfoFromMovie,
    seasonGroupKey,
    compactSeasonTargets,
    candidateTitle,
    candidateOriginal,
    candidateDate
  } = window.CineverseTmdbMatch;
  const els = elements(
    'matchProgress',
    'matchProgressText',
    'matchProgressPct',
    'matchProgressBar',
    'matchStartScan',
    'matchRetryProblems',
    'matchResetSkipped',
    'matchDedupSeasons',
    'matchPauseResume',
    'matchView',
    'matchStatTotal',
    'matchStatAuto',
    'matchStatPending',
    'matchStatNoResult',
    'matchStatFailed',
    'matchLastScan',
    'matchTabs',
    'matchKeyword',
    'matchList',
    'batchTmdbInline',
    'batchTmdbInlineText',
    'batchTmdbInlineBar',
    'batchTmdbProgressText',
    'batchTmdbProgressPct',
    'batchTmdbProgressBar',
    'batchTmdbBtn',
    'batchTmdbStop',
    'batchTmdbSummary',
    'batchTmdbPending',
    'batchTmdbDialog',
    'batchTmdbClose',
    'batchTmdbDone'
  );

  const batchTmdbState = {
    running: false,
    stop: false,
    pending: [],
    total: 0,
    processed: 0,
    completed: 0,
    skipped: 0,
    failed: 0
  };
  const matchCenterState = { running: false, stop: false, processed: 0, total: 0, auto: 0, tab: 'pending' };
  function matchCounts() {
    const rows = matchCenterRows().filter(r => getState().movies.some(m => m.id === r.movieId));
    return {
      pending: rows.filter(r => r.status === 'pending').length,
      noresult: rows.filter(r => r.status === 'noresult').length,
      failed: rows.filter(r => r.status === 'failed').length,
      skipped: rows.filter(r => r.status === 'skipped').length
    };
  }
  function matchStatusLabel(s) {
    return s === 'pending'
      ? '待确认'
      : s === 'noresult'
        ? '无结果'
        : s === 'failed'
          ? '请求失败'
          : s === 'skipped'
            ? '暂缓'
            : '待处理';
  }
  function matchWatchDate(movie) {
    const ds = (movie.watchHistory || [])
      .map(w => w.date)
      .filter(Boolean)
      .sort();
    return ds.length ? ds[ds.length - 1] : '—';
  }
  function matchCenterProgress(text, pct) {
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    els.matchProgress.classList.remove('hidden');
    els.matchProgressText.textContent = text || '准备扫描…';
    els.matchProgressPct.textContent = p + '%';
    els.matchProgressBar.style.width = p + '%';
    els.matchStartScan.disabled = matchCenterState.running;
    els.matchRetryProblems.disabled = matchCenterState.running;
    els.matchResetSkipped.disabled = matchCenterState.running;
    if (els.matchDedupSeasons) els.matchDedupSeasons.disabled = matchCenterState.running;
    if (els.matchPauseResume) {
      const paused = Boolean(
        getState().tmdbMatchCenter?.paused && (getState().tmdbMatchCenter?.resumeIds || []).length
      );
      els.matchPauseResume.disabled = !matchCenterState.running && !paused;
      els.matchPauseResume.textContent = matchCenterState.running
        ? '暂停扫描'
        : paused
          ? '继续扫描'
          : '暂停扫描';
    }
  }
  function renderMatchCenter() {
    if (els.matchPauseResume) {
      const paused = Boolean(
        getState().tmdbMatchCenter?.paused && (getState().tmdbMatchCenter?.resumeIds || []).length
      );
      els.matchPauseResume.disabled = !matchCenterState.running && !paused;
      els.matchPauseResume.textContent = matchCenterState.running
        ? '暂停扫描'
        : paused
          ? '继续扫描'
          : '暂停扫描';
    }
    if (!els.matchView) return;
    const center = getState().tmdbMatchCenter || {},
      counts = matchCounts();
    els.matchStatTotal.textContent = center.lastTotal || 0;
    els.matchStatAuto.textContent = center.lastAuto || 0;
    els.matchStatPending.textContent = counts.pending;
    els.matchStatNoResult.textContent = counts.noresult;
    els.matchStatFailed.textContent = counts.failed;
    els.matchLastScan.textContent = center.lastScanAt
      ? `最近扫描：${new Date(center.lastScanAt).toLocaleString('zh-CN', { hour12: false })} · 人工确认 ${center.lastManual || 0} 部${counts.skipped ? ` · 暂缓 ${counts.skipped} 部` : ''}`
      : '尚未运行集中扫描';
    els.matchTabs
      .querySelectorAll('[data-match-tab]')
      .forEach(b => b.classList.toggle('active', b.dataset.matchTab === matchCenterState.tab));
    const q = (els.matchKeyword.value || '').trim().toLowerCase();
    let rows = matchCenterRows()
      .filter(r => ['pending', 'noresult', 'failed', 'skipped'].includes(r.status))
      .filter(r => {
        if (matchCenterState.tab !== 'all' && r.status !== matchCenterState.tab) return false;
        const m = getState().movies.find(x => x.id === r.movieId);
        if (!m) return false;
        return (
          !q ||
          [m.info.title, m.info.originalTitle, m.info.doubanId, r.reason].some(v =>
            String(v || '')
              .toLowerCase()
              .includes(q)
          )
        );
      });
    rows.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    if (!rows.length) {
      const label =
        matchCenterState.tab === 'pending'
          ? '没有待确认电影 ✦'
          : matchCenterState.tab === 'all'
            ? '目前没有未处理的匹配项目 ✦'
            : `没有“${matchStatusLabel(matchCenterState.tab)}”项目`;
      els.matchList.innerHTML = `<div class="match-empty">${label}<br>${center.lastScanAt ? '可以继续导入豆瓣片单，或重新扫描资料不完整的影视作品。' : '点击右上角“扫描未匹配影视”开始。'}</div>`;
      return;
    }
    els.matchList.innerHTML = rows
      .map(row => {
        const m = getState().movies.find(x => x.id === row.movieId);
        if (!m) return '';
        const cs = (row.candidates || []).slice(0, 6);
        return `<article class="match-item" data-match-row="${escAttr(m.id)}"><div class="match-item-top"><div class="match-source"><div class="match-source-title"><b>《${esc(m.info.title)}》</b><span class="media-type-pill ${escAttr(m.mediaType)}">${mediaTypeLabel(m)}</span><span class="match-status-badge ${escAttr(row.status)}">${esc(matchStatusLabel(row.status))}</span></div><details class="match-source-info" ${phoneLayout.matches ? '' : 'open'}><summary>原片信息</summary><div class="match-source-original">${m.info.originalTitle ? `外文原名：${esc(m.info.originalTitle)}` : '未导出外文原名，将以中文名匹配'}</div><div class="match-source-meta"><span>豆瓣 ID：${esc(m.info.doubanId || '—')}</span><span>看过标记 / 观看时间：${esc(matchWatchDate(m))} · 不参与 TMDb 匹配</span><span>当前 TMDb：${esc(m.info.tmdbId || '未关联')}</span></div></details><div class="match-source-reason">${esc(row.reason || '需要人工确认')}</div></div><div class="match-candidates">${cs.length ? cs.map(c => `<button type="button" class="match-candidate" data-match-use="${escAttr(m.id)}" data-tmdb-id="${escAttr(c.id)}" data-tmdb-type="${escAttr(c.media_type || 'movie')}">${c.poster_path ? `<img src="${escAttr(tmdbImage(c.poster_path, 'w92'))}" alt="">` : '<span class="ph">无海报</span>'}<span class="match-candidate-copy"><b><span class="tmdb-kind ${escAttr(c.media_type || 'movie')}">${c.media_type === 'tv' ? '剧集' : '电影'}</span>${esc(candidateTitle(c) || '未命名')}</b><span>${candidateOriginal(c) && candidateOriginal(c) !== candidateTitle(c) ? esc(candidateOriginal(c)) + '<br>' : ''}${esc(candidateDate(c).slice(0, 4) || '年份未知')} · TMDb ${esc(c.id)}</span><em>选用这个结果 →</em></span></button>`).join('') : `<div class="match-no-candidates">当前没有可选候选。<br>可以重试 TMDb，或进入手动编辑。</div>`}</div></div><div class="match-item-actions"><button class="retry" data-match-retry="${escAttr(m.id)}">重新搜索</button><button class="primary" data-match-edit="${escAttr(m.id)}">手动编辑</button><button class="muted" data-match-skip="${escAttr(m.id)}">${row.status === 'skipped' ? '恢复处理' : '以后处理'}</button></div></article>`;
      })
      .join('');
  }
  async function resolveMatchCenterCandidate(movieId, tmdbId, tmdbType) {
    const movie = getState().movies.find(m => m.id === movieId);
    if (!movie) return;
    const row = matchRowFor(movieId),
      candidate = (row?.candidates || []).find(
        c => String(c.id) === String(tmdbId) && (!tmdbType || (c.media_type || 'movie') === tmdbType)
      );
    const el = els.matchList.querySelector(
      `[data-match-use="${CSS.escape(movieId)}"][data-tmdb-id="${CSS.escape(String(tmdbId))}"]`
    );
    if (el) el.style.opacity = '.55';
    try {
      const bundle = await fetchTmdbBundle(tmdbId, candidate?.media_type || movie.mediaType);
      applyTmdbBundleToMovie(movie, bundle);
      const merged = bundle.mediaType === 'tv' ? collapseTvSeriesForMovie(movie, bundle).merged : 0;
      removeMatchRow(movieId);
      getState().tmdbMatchCenter.lastManual = (getState().tmdbMatchCenter.lastManual || 0) + 1;
      commit();
      toastMsg(
        `《${movie.info.title}》已关联 ${mediaTypeLabel(movie)} · TMDb #${tmdbId}${merged ? ` · 合并 ${merged} 个分季条目` : ''}`
      );
    } catch (err) {
      upsertMatchRow({
        movieId,
        status: 'failed',
        candidates: row?.candidates || [],
        reason: `写入失败：${err.message}`
      });
      save();
      renderMatchCenter();
      toastMsg(`关联失败：${err.message}`);
    } finally {
      if (el) el.style.opacity = '';
    }
  }
  async function retryMatchCenterMovie(movieId) {
    const movie = getState().movies.find(m => m.id === movieId);
    if (!movie) return;
    try {
      tmdbCredential();
    } catch (err) {
      toastMsg(err.message);
      setView('settings');
      return;
    }
    upsertMatchRow({ movieId, status: 'pending', candidates: [], reason: '正在重新搜索…' });
    renderMatchCenter();
    try {
      const match = await matchBatchTmdbMovie(movie);
      if (match.auto) {
        const bundle = await fetchTmdbBundle(match.auto.id, match.auto.media_type || movie.mediaType);
        applyTmdbBundleToMovie(movie, bundle);
        if (bundle.mediaType === 'tv') collapseTvSeriesForMovie(movie, bundle);
        removeMatchRow(movieId);
        getState().tmdbMatchCenter.lastAuto = (getState().tmdbMatchCenter.lastAuto || 0) + 1;
        toastMsg(`《${movie.info.title}》已自动匹配`);
      } else if ((match.candidates || []).length) {
        upsertMatchRow({
          movieId,
          status: 'pending',
          candidates: match.candidates,
          reason: match.reason || '需要手动确认'
        });
      } else {
        upsertMatchRow({
          movieId,
          status: 'noresult',
          candidates: [],
          reason: match.reason || 'TMDb 没有返回候选'
        });
      }
    } catch (err) {
      upsertMatchRow({ movieId, status: 'failed', candidates: [], reason: `请求失败：${err.message}` });
    }
    commit();
  }
  async function runMatchCenterScan({ confirmStart = true, onlyProblems = false, resume = false } = {}) {
    if (matchCenterState.running) return;
    try {
      tmdbCredential();
    } catch (err) {
      toastMsg(err.message);
      setView('settings');
      return;
    }
    const skippedIds = new Set(
      matchCenterRows()
        .filter(r => r.status === 'skipped')
        .map(r => r.movieId)
    );
    let targets;
    if (resume) {
      const ids = getState().tmdbMatchCenter.resumeIds || [];
      targets = ids
        .map(id => getState().movies.find(m => m.id === id))
        .filter(Boolean)
        .filter(movieNeedsTmdb)
        .filter(m => !skippedIds.has(m.id));
      if (!targets.length) {
        getState().tmdbMatchCenter.resumeIds = [];
        getState().tmdbMatchCenter.paused = false;
        save();
        matchCenterState.running = false;
        renderMatchCenter();
        toastMsg('没有可继续的匹配任务');
        return;
      }
    } else {
      targets = compactSeasonTargets(
        (getState().movies || []).filter(movieNeedsTmdb).filter(m => !skippedIds.has(m.id))
      );
      if (onlyProblems) {
        const ids = new Set(
          matchCenterRows()
            .filter(r => r.status === 'noresult' || r.status === 'failed')
            .map(r => r.movieId)
        );
        targets = targets.filter(m => ids.has(m.id));
      }
      if (!targets.length) {
        toastMsg(onlyProblems ? '没有需要重试的项目' : '没有需要扫描的未匹配影视 ✦');
        renderMatchCenter();
        return;
      }
      if (
        confirmStart &&
        !confirm(
          `将扫描 ${targets.length} 部影视作品。自动确认仅使用：外文原名唯一精确匹配 → 中文名唯一精确匹配。豆瓣标记时间和影片年份都不会参与自动确认。开始吗？`
        )
      )
        return;
      if (!onlyProblems) {
        getState().tmdbMatchCenter.lastTotal = targets.length;
        getState().tmdbMatchCenter.lastAuto = 0;
        getState().tmdbMatchCenter.lastManual = 0;
        queue.keepSkipped();
      } else {
        for (const m of targets) removeMatchRow(m.id);
      }
      getState().tmdbMatchCenter.resumeIds = targets.map(m => m.id);
    }
    matchCenterState.running = true;
    matchCenterState.stop = false;
    matchCenterState.processed = 0;
    matchCenterState.total = targets.length;
    matchCenterState.auto = 0;
    getState().tmdbMatchCenter.paused = false;
    setView('match');
    matchCenterProgress(`${resume ? '继续' : '准备'}扫描 ${targets.length} 部影视作品…`, 0);
    renderMatchCenter();
    for (const movie of targets) {
      if (matchCenterState.stop) break;
      const i = matchCenterState.processed + 1;
      matchCenterProgress(
        `正在匹配 ${i}/${targets.length} · 《${movie.info.title}》`,
        (matchCenterState.processed / targets.length) * 100
      );
      try {
        if (movie.info.tmdbId && !seasonInfoFromMovie(movie)) {
          const bundle = await fetchTmdbBundle(movie.info.tmdbId, movie.mediaType);
          applyTmdbBundleToMovie(movie, bundle);
          if (bundle.mediaType === 'tv') collapseTvSeriesForMovie(movie, bundle);
          matchCenterState.auto++;
        } else {
          const match = await matchBatchTmdbMovie(movie);
          if (match.auto) {
            const bundle = await fetchTmdbBundle(match.auto.id, match.auto.media_type || movie.mediaType);
            applyTmdbBundleToMovie(movie, bundle);
            if (bundle.mediaType === 'tv') collapseTvSeriesForMovie(movie, bundle);
            matchCenterState.auto++;
          } else if ((match.candidates || []).length) {
            upsertMatchRow({
              movieId: movie.id,
              status: 'pending',
              candidates: match.candidates,
              reason: match.reason || '需要手动确认'
            });
          } else {
            upsertMatchRow({
              movieId: movie.id,
              status: 'noresult',
              candidates: [],
              reason: match.reason || 'TMDb 没有返回候选'
            });
          }
        }
      } catch (err) {
        upsertMatchRow({
          movieId: movie.id,
          status: 'failed',
          candidates: [],
          reason: `请求失败：${err.message}`
        });
      }
      matchCenterState.processed++;
      getState().tmdbMatchCenter.resumeIds = (getState().tmdbMatchCenter.resumeIds || []).filter(
        id => id !== movie.id
      );
      if (matchCenterState.processed % 2 === 0) save();
      renderMatchCenter();
      await new Promise(r => setTimeout(r, 80));
    }
    const paused = matchCenterState.stop && (getState().tmdbMatchCenter.resumeIds || []).length > 0;
    getState().tmdbMatchCenter.paused = paused;
    getState().tmdbMatchCenter.lastScanAt = new Date().toISOString();
    getState().tmdbMatchCenter.lastAuto =
      resume || onlyProblems
        ? (getState().tmdbMatchCenter.lastAuto || 0) + matchCenterState.auto
        : matchCenterState.auto;
    if (!paused) getState().tmdbMatchCenter.resumeIds = [];
    matchCenterState.running = false;
    const remain = (getState().tmdbMatchCenter.resumeIds || []).length;
    matchCenterProgress(
      paused
        ? `已暂停：本轮完成 ${matchCenterState.processed} 部 · 还有 ${remain} 部可继续`
        : `扫描完成：本轮自动匹配 ${matchCenterState.auto} 部 · 剩余待处理 ${matchCounts().pending + matchCounts().noresult + matchCounts().failed} 部`,
      paused ? Math.round((matchCenterState.processed / Math.max(1, targets.length)) * 100) : 100
    );
    commit();
    toastMsg(paused ? 'TMDb 扫描已暂停，可随时继续' : 'TMDb 匹配中心扫描完成');
  }
  function batchTmdbUpdateUi(text = '', pct = 0) {
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    els.batchTmdbInline.classList.toggle('hidden', !batchTmdbState.running);
    els.batchTmdbInlineText.textContent = text || '正在处理…';
    els.batchTmdbInlineBar.style.width = p + '%';
    els.batchTmdbProgressText.textContent = text || '准备开始';
    els.batchTmdbProgressPct.textContent = p + '%';
    els.batchTmdbProgressBar.style.width = p + '%';
    els.batchTmdbBtn.disabled = batchTmdbState.running;
    els.batchTmdbStop.disabled = !batchTmdbState.running;
  }
  function renderBatchTmdbSummary() {
    const s = batchTmdbState;
    els.batchTmdbSummary.innerHTML = `<div class="batch-tmdb-stat"><b>${s.total}</b><span>需要补全</span></div><div class="batch-tmdb-stat"><b>${s.completed}</b><span>自动完成</span></div><div class="batch-tmdb-stat"><b>${s.pending.length}</b><span>待你确认</span></div><div class="batch-tmdb-stat"><b>${s.failed}</b><span>未找到 / 失败</span></div>`;
  }
  function renderBatchTmdbPending() {
    renderBatchTmdbSummary();
    const rows = batchTmdbState.pending;
    if (!rows.length) {
      els.batchTmdbPending.innerHTML = `<div class="batch-tmdb-empty">${batchTmdbState.running ? '正在扫描影视库…' : '没有需要你确认的项目 ✦'}</div>`;
      return;
    }
    els.batchTmdbPending.innerHTML = rows
      .map(row => {
        const movie = getState().movies.find(m => m.id === row.movieId);
        if (!movie) return '';
        const candidates = (row.candidates || []).slice(0, 4);
        return `<div class="batch-tmdb-item" data-batch-row="${escAttr(row.movieId)}"><div class="batch-tmdb-item-head"><div><b>《${esc(movie.info.title)}》</b><span>${movie.info.originalTitle ? esc(movie.info.originalTitle) + ' · ' : ''}${row.reason ? esc(row.reason) : '需要确认'}</span></div><button class="batch-tmdb-manual" data-batch-edit="${escAttr(movie.id)}">手动编辑</button></div><div class="batch-tmdb-candidates">${candidates.length ? candidates.map(c => `<div class="batch-tmdb-candidate">${c.poster_path ? `<img src="${escAttr(tmdbImage(c.poster_path, 'w92'))}" alt="">` : '<span class="ph">无海报</span>'}<div class="batch-tmdb-candidate-copy"><b><span class="tmdb-kind ${escAttr(c.media_type || 'movie')}">${c.media_type === 'tv' ? '剧集' : '电影'}</span>${esc(candidateTitle(c) || '未命名')}</b><span>${esc(candidateOriginal(c) && candidateOriginal(c) !== candidateTitle(c) ? candidateOriginal(c) + ' · ' : '')}${esc(candidateDate(c).slice(0, 4) || '年份未知')} · TMDb ${esc(c.id)}</span></div><button data-batch-tmdb-candidate="${escAttr(row.movieId)}" data-tmdb-id="${escAttr(c.id)}" data-tmdb-type="${escAttr(c.media_type || 'movie')}">选用</button></div>`).join('') : '<div class="batch-tmdb-empty">没有搜索到候选结果，请手动编辑或稍后重试。</div>'}</div></div>`;
      })
      .join('');
  }
  async function resolveBatchTmdbCandidate(movieId, tmdbId, tmdbType) {
    const movie = getState().movies.find(m => m.id === movieId);
    if (!movie) return;
    const btn = els.batchTmdbPending.querySelector(
      `[data-batch-tmdb-candidate="${CSS.escape(movieId)}"][data-tmdb-id="${CSS.escape(String(tmdbId))}"]`
    );
    if (btn) btn.disabled = true;
    try {
      const row = batchTmdbState.pending.find(x => x.movieId === movieId),
        candidate = (row?.candidates || []).find(
          c => String(c.id) === String(tmdbId) && (!tmdbType || (c.media_type || 'movie') === tmdbType)
        ),
        bundle = await fetchTmdbBundle(tmdbId, candidate?.media_type || tmdbType || movie.mediaType);
      applyTmdbBundleToMovie(movie, bundle);
      if (bundle.mediaType === 'tv') collapseTvSeriesForMovie(movie, bundle);
      batchTmdbState.pending = batchTmdbState.pending.filter(x => x.movieId !== movieId);
      batchTmdbState.completed++;
      commit();
      renderBatchTmdbPending();
      toastMsg(`《${movie.info.title}》已完成 TMDb 补全`);
    } catch (err) {
      toastMsg(`补全失败：${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }
  async function runSeasonDedupe() {
    if (matchCenterState.running) return;
    try {
      tmdbCredential();
    } catch (err) {
      toastMsg(err.message);
      setView('settings');
      return;
    }
    const seasonal = (getState().movies || []).filter(m => seasonInfoFromMovie(m));
    if (!seasonal.length) {
      toastMsg('没有发现豆瓣分季条目 ✦');
      return;
    }
    const byKey = new Map();
    for (const m of seasonal) {
      const k = seasonGroupKey(m) || cleanTmdbTitle(seasonInfoFromMovie(m)?.titleBase || m.info.title);
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push(m);
    }
    if (
      !confirm(
        `发现 ${seasonal.length} 个分季条目，归属于 ${byKey.size} 个剧集名称。将按“去掉季号后的剧名 → TMDb TV”匹配；确认一次后同系列所有季会合并为一个剧集主体。继续吗？`
      )
    )
      return;
    matchCenterState.running = true;
    matchCenterState.stop = false;
    setView('match');
    let done = 0,
      mergedTotal = 0,
      pending = 0,
      failed = 0;
    matchCenterProgress(`准备整理 ${byKey.size} 组豆瓣分季…`, 0);
    for (const group of byKey.values()) {
      if (matchCenterState.stop) break;
      const anchor = group[0];
      matchCenterProgress(
        `正在整理 ${done + 1}/${byKey.size} · 《${seasonInfoFromMovie(anchor)?.titleBase || anchor.info.title}》`,
        (done / byKey.size) * 100
      );
      try {
        const match = await matchBatchTmdbMovie(anchor);
        if (match.auto && match.auto.media_type === 'tv') {
          const bundle = await fetchTmdbBundle(match.auto.id, 'tv');
          applyTmdbBundleToMovie(anchor, bundle);
          mergedTotal += collapseTvSeriesForMovie(anchor, bundle).merged;
        } else if ((match.candidates || []).length) {
          upsertMatchRow({
            movieId: anchor.id,
            status: 'pending',
            candidates: (match.candidates || []).filter(c => c.media_type === 'tv'),
            reason: `分季归并：${match.reason || '请选择正确剧集'}；确认后会自动合并同系列所有季。`
          });
          pending++;
        } else {
          upsertMatchRow({
            movieId: anchor.id,
            status: 'noresult',
            candidates: [],
            reason: '分季归并：TMDb 没有找到可唯一确认的剧集主体'
          });
          pending++;
        }
      } catch (err) {
        upsertMatchRow({
          movieId: anchor.id,
          status: 'failed',
          candidates: [],
          reason: `分季归并失败：${err.message}`
        });
        failed++;
      }
      done++;
      if (done % 3 === 0) save();
      renderMatchCenter();
      await new Promise(r => setTimeout(r, 90));
    }
    matchCenterState.running = false;
    matchCenterProgress(
      `分季整理完成：已处理 ${done} 组 · 合并移除 ${mergedTotal} 个重复条目 · 待确认 ${pending} 组${failed ? ` · 失败 ${failed} 组` : ''}`,
      100
    );
    commit();
    toastMsg(`豆瓣分季整理完成：已合并 ${mergedTotal} 个重复条目`);
  }
  async function runBatchTmdbCompletion(autoStart = false) {
    if (batchTmdbState.running) return;
    try {
      tmdbCredential();
    } catch (err) {
      toastMsg(err.message);
      setView('settings');
      return;
    }
    const targets = compactSeasonTargets((getState().movies || []).filter(movieNeedsTmdb));
    if (!targets.length) {
      toastMsg('影视库中的 TMDb 基础资料已经完整 ✦');
      return;
    }
    if (
      !autoStart &&
      !confirm(
        `将扫描 ${targets.length} 部资料不完整的影视作品。匹配顺序：外文原名唯一精确匹配 → 中文名唯一精确匹配 → 仍不唯一才手动确认。标记时间与年份不参与自动确认。开始吗？`
      )
    )
      return;
    Object.assign(batchTmdbState, {
      running: true,
      stop: false,
      pending: [],
      total: targets.length,
      processed: 0,
      completed: 0,
      skipped: 0,
      failed: 0
    });
    els.batchTmdbDialog.showModal();
    renderBatchTmdbPending();
    batchTmdbUpdateUi(`准备扫描 ${targets.length} 部影视作品…`, 0);
    for (const movie of targets) {
      if (batchTmdbState.stop) break;
      const idx = batchTmdbState.processed + 1;
      batchTmdbUpdateUi(
        `正在匹配 ${idx}/${targets.length} · 《${movie.info.title}》`,
        (batchTmdbState.processed / targets.length) * 100
      );
      try {
        if (movie.info.tmdbId && !seasonInfoFromMovie(movie)) {
          const bundle = await fetchTmdbBundle(movie.info.tmdbId, movie.mediaType);
          applyTmdbBundleToMovie(movie, bundle);
          if (bundle.mediaType === 'tv') collapseTvSeriesForMovie(movie, bundle);
          batchTmdbState.completed++;
        } else {
          const match = await matchBatchTmdbMovie(movie);
          if (match.auto) {
            const bundle = await fetchTmdbBundle(match.auto.id, match.auto.media_type || movie.mediaType);
            applyTmdbBundleToMovie(movie, bundle);
            if (bundle.mediaType === 'tv') collapseTvSeriesForMovie(movie, bundle);
            batchTmdbState.completed++;
          } else {
            if (!(match.candidates || []).length) batchTmdbState.failed++;
            batchTmdbState.pending.push({
              movieId: movie.id,
              candidates: (match.candidates || []).slice(0, 6),
              reason: match.reason || '需要手动确认'
            });
          }
        }
      } catch (err) {
        batchTmdbState.failed++;
        batchTmdbState.pending.push({ movieId: movie.id, candidates: [], reason: `请求失败：${err.message}` });
      }
      batchTmdbState.processed++;
      if (batchTmdbState.processed % 4 === 0) save();
      renderBatchTmdbPending();
      await new Promise(r => setTimeout(r, 80));
    }
    batchTmdbState.running = false;
    batchTmdbUpdateUi(
      batchTmdbState.stop
        ? `已停止：完成 ${batchTmdbState.completed} 部，待确认 ${batchTmdbState.pending.length} 部`
        : `扫描完成：自动补全 ${batchTmdbState.completed} 部，待确认 ${batchTmdbState.pending.length} 部`,
      targets.length ? (batchTmdbState.processed / targets.length) * 100 : 100
    );
    els.batchTmdbInline.classList.add('hidden');
    commit();
    renderBatchTmdbPending();
    toastMsg(batchTmdbState.stop ? '批量补全已停止' : 'TMDb 批量扫描完成');
  }

  function bind() {
    $('matchMore').addEventListener('click', event => {
      const open = els.matchView.classList.toggle('show-scan-details');
      event.currentTarget.setAttribute('aria-expanded', String(open));
      event.currentTarget.textContent = open ? '收起详情' : '扫描详情';
    });
    els.batchTmdbBtn.addEventListener('click', () => {
      setView('match');
      setTimeout(() => runMatchCenterScan(), 0);
    });
    els.matchStartScan.addEventListener('click', () => runMatchCenterScan());
    els.matchPauseResume.addEventListener('click', () => {
      if (matchCenterState.running) {
        matchCenterState.stop = true;
        els.matchPauseResume.disabled = true;
        els.matchPauseResume.textContent = '正在暂停…';
      } else if (getState().tmdbMatchCenter?.paused && (getState().tmdbMatchCenter?.resumeIds || []).length) {
        runMatchCenterScan({ confirmStart: false, resume: true });
      }
    });
    els.matchDedupSeasons.addEventListener('click', runSeasonDedupe);
    els.matchRetryProblems.addEventListener('click', () =>
      runMatchCenterScan({ confirmStart: false, onlyProblems: true })
    );
    els.matchResetSkipped.addEventListener('click', () => {
      const rows = matchCenterRows();
      const n = rows.filter(r => r.status === 'skipped').length;
      if (!n) {
        toastMsg('没有暂缓项目');
        return;
      }
      rows.forEach(r => {
        if (r.status === 'skipped') r.status = (r.candidates || []).length ? 'pending' : 'noresult';
      });
      save();
      renderMatchCenter();
      toastMsg(`已恢复 ${n} 个暂缓项目`);
    });
    els.matchKeyword.addEventListener('input', renderMatchCenter);
    els.matchTabs.addEventListener('click', e => {
      const b = e.target.closest('[data-match-tab]');
      if (!b) return;
      matchCenterState.tab = b.dataset.matchTab;
      renderMatchCenter();
    });
    els.matchList.addEventListener('click', e => {
      const use = e.target.closest('[data-match-use]');
      if (use) {
        resolveMatchCenterCandidate(use.dataset.matchUse, use.dataset.tmdbId, use.dataset.tmdbType);
        return;
      }
      const retry = e.target.closest('[data-match-retry]');
      if (retry) {
        retryMatchCenterMovie(retry.dataset.matchRetry);
        return;
      }
      const edit = e.target.closest('[data-match-edit]');
      if (edit) {
        openMovieModal(edit.dataset.matchEdit);
        return;
      }
      const skip = e.target.closest('[data-match-skip]');
      if (skip) {
        const row = matchRowFor(skip.dataset.matchSkip);
        if (!row) return;
        row.status =
          row.status === 'skipped' ? ((row.candidates || []).length ? 'pending' : 'noresult') : 'skipped';
        row.updatedAt = new Date().toISOString();
        save();
        renderMatchCenter();
        return;
      }
    });
    els.batchTmdbDialog.addEventListener('cancel', e => {
      if (batchTmdbState.running) {
        e.preventDefault();
        toastMsg('批量补全正在运行，可点击“停止”后关闭');
      }
    });
    els.batchTmdbClose.addEventListener('click', () => {
      if (!batchTmdbState.running) els.batchTmdbDialog.close();
    });
    els.batchTmdbDone.addEventListener('click', () => {
      if (!batchTmdbState.running) els.batchTmdbDialog.close();
    });
    els.batchTmdbStop.addEventListener('click', () => {
      batchTmdbState.stop = true;
      els.batchTmdbStop.disabled = true;
      els.batchTmdbProgressText.textContent = '正在停止，将在当前电影处理完成后结束…';
    });
    els.batchTmdbPending.addEventListener('click', e => {
      const choose = e.target.closest('[data-batch-tmdb-candidate]');
      if (choose) {
        resolveBatchTmdbCandidate(
          choose.dataset.batchTmdbCandidate,
          choose.dataset.tmdbId,
          choose.dataset.tmdbType
        );
        return;
      }
      const edit = e.target.closest('[data-batch-edit]');
      if (edit) {
        if (batchTmdbState.running) return;
        els.batchTmdbDialog.close();
        openMovieModal(edit.dataset.batchEdit);
      }
    });
  }
  return Object.freeze({ bind, render: renderMatchCenter, complete: runBatchTmdbCompletion });
};
