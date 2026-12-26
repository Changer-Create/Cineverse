// Matching center, batch scan, manual resolution and season cleanup.
'use strict';
CineverseFeatures.matching = function createMatching(
  { getState, save, commit, setView, toastMsg, $, elements, phoneLayout, getContextVersion },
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
    'batchTmdbBtn'
  );
  let taskId = 0;
  const taskContext = () => ({ id:taskId, version:getContextVersion() });
  const active = ctx => ctx.id === taskId && ctx.version === getContextVersion();
  const validMovie = (ctx,movie) => active(ctx) && getState().movies.includes(movie);
  function invalidate() {
    taskId++;
    matchCenterState.running = false;
    matchCenterState.stop = true;
    els.matchProgress.classList.add('hidden');
    els.matchKeyword.value = '';
    matchCenterState.tab = 'all';
    renderMatchCenter();
  }
  const matchCenterState = { running: false, stop: false, processed: 0, total: 0, auto: 0, tab: 'all' };
  function updateBadge() {
    const counts = matchCounts();
    const issues = counts.pending + counts.noresult + counts.failed;
    const left = getState().tmdbMatchCenter?.resumeIds?.length || 0;
    const badge = $('libraryPending');
    if (badge) {
      badge.hidden = !issues && !left;
      badge.textContent = [issues ? `${issues} 部待处理` : '', left ? `${left} 部待补全` : ''].filter(Boolean).join(' · ');
    }
    return {counts, issues, left};
  }
  function matchCounts() {
    const ids = new Set(getState().movies.map(m=>m.id));
    const rows = matchCenterRows().filter(r => ids.has(r.movieId));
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
    const center = getState().tmdbMatchCenter || {};
    const {counts,issues,left} = updateBadge();
    $('taskTitle').textContent = [issues ? `${issues} 部待处理` : '资料补全',
      counts.skipped ? `暂缓 ${counts.skipped} 部` : '', left ? `${left} 部待补全` : ''].filter(Boolean).join(' · ');
    $('matchIssues').hidden = !(issues + counts.skipped);
    els.matchPauseResume.hidden = !left && !matchCenterState.running;
    els.matchStartScan.disabled = matchCenterState.running;
    els.matchDedupSeasons.disabled = matchCenterState.running;
    els.matchRetryProblems.disabled = matchCenterState.running || !(counts.noresult + counts.failed);
    els.matchResetSkipped.disabled = matchCenterState.running || !counts.skipped;
    if (!matchCenterState.running && center.paused && left) {
      matchCenterProgress(`已保存进度，剩余 ${left} 部可以继续补全`, 100 * (1-left / Math.max(left,center.lastTotal || 0)));
    }
    if (matchCenterState.tab !== 'all' && !counts[matchCenterState.tab]) matchCenterState.tab = 'all';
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
      .forEach(b => {
        const name = b.dataset.matchTab;
        b.hidden = name !== 'all' && !counts[name];
        b.classList.toggle('active', name === matchCenterState.tab);
      });
    const q = (els.matchKeyword.value || '').trim().toLowerCase();
    let rows = matchCenterRows()
      .filter(r => ['pending', 'noresult', 'failed', 'skipped'].includes(r.status))
      .filter(r => {
        if (matchCenterState.tab === 'all' ? r.status === 'skipped' : r.status !== matchCenterState.tab) return false;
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
      els.matchList.innerHTML = `<div class="match-empty">${q ? '没有符合搜索条件的项目' : label}</div>`;
      return;
    }
    els.matchList.innerHTML = rows
      .map(row => {
        const m = getState().movies.find(x => x.id === row.movieId);
        if (!m) return '';
        const cs = (row.candidates || []).slice(0, 6);
        return `<article class="match-item" data-match-row="${escAttr(m.id)}"><div class="match-item-top"><div class="match-source"><div class="match-source-title"><b>《${esc(m.info.title)}》</b><span class="media-type-pill ${escAttr(m.mediaType)}">${mediaTypeLabel(m)}</span><span class="match-status-badge ${escAttr(row.status)}">${esc(matchStatusLabel(row.status))}</span></div><details class="match-source-info"><summary>原片信息</summary><div class="match-source-original">${m.info.originalTitle ? `外文原名：${esc(m.info.originalTitle)}` : '未导出外文原名，将以中文名匹配'}</div><div class="match-source-meta"><span>豆瓣 ID：${esc(m.info.doubanId || '—')}</span><span>看过标记 / 观看时间：${esc(matchWatchDate(m))} · 不参与 TMDb 匹配</span><span>当前 TMDb：${esc(m.info.tmdbId || '未关联')}</span></div></details><div class="match-source-reason">${esc(row.reason || '需要人工确认')}</div></div><div class="match-candidates">${cs.length ? cs.map(c => `<button type="button" class="match-candidate" data-match-use="${escAttr(m.id)}" data-tmdb-id="${escAttr(c.id)}" data-tmdb-type="${escAttr(c.media_type || 'movie')}">${c.poster_path ? `<img src="${escAttr(tmdbImage(c.poster_path, 'w92'))}" alt="">` : '<span class="ph">无海报</span>'}<span class="match-candidate-copy"><b><span class="tmdb-kind ${escAttr(c.media_type || 'movie')}">${c.media_type === 'tv' ? '剧集' : '电影'}</span>${esc(candidateTitle(c) || '未命名')}</b><span>${candidateOriginal(c) && candidateOriginal(c) !== candidateTitle(c) ? esc(candidateOriginal(c)) + '<br>' : ''}${esc(candidateDate(c).slice(0, 4) || '年份未知')} · TMDb ${esc(c.id)}</span><em>选用这个结果 →</em></span></button>`).join('') : `<div class="match-no-candidates">当前没有可选候选。<br>可以重试 TMDb，或进入手动编辑。</div>`}</div></div><div class="match-item-actions"><button class="retry" data-match-retry="${escAttr(m.id)}">重新搜索</button><button class="primary" data-match-edit="${escAttr(m.id)}">手动编辑</button><button class="muted" data-match-skip="${escAttr(m.id)}">${row.status === 'skipped' ? '恢复处理' : '以后处理'}</button></div></article>`;
      })
      .join('');
  }
  async function resolveMatchCenterCandidate(movieId, tmdbId, tmdbType) {
    const ctx = taskContext();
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
      if (!validMovie(ctx,movie) || matchRowFor(movieId) !== row) return;
      applyTmdbBundleToMovie(movie, bundle);
      const merged = bundle.mediaType === 'tv' ? collapseTvSeriesForMovie(movie, bundle).merged : 0;
      removeMatchRow(movieId);
      getState().tmdbMatchCenter.lastManual = (getState().tmdbMatchCenter.lastManual || 0) + 1;
      commit();
      toastMsg(
        `《${movie.info.title}》已关联 ${mediaTypeLabel(movie)} · TMDb #${tmdbId}${merged ? ` · 合并 ${merged} 个分季条目` : ''}`
      );
    } catch (err) {
      if (!validMovie(ctx,movie)) return;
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
    const ctx = taskContext();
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
      if (!validMovie(ctx,movie)) return;
      if (match.auto) {
        const bundle = await fetchTmdbBundle(match.auto.id, match.auto.media_type || movie.mediaType);
        if (!validMovie(ctx,movie)) return;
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
      if (!validMovie(ctx,movie)) return;
      upsertMatchRow({ movieId, status: 'failed', candidates: [], reason: `请求失败：${err.message}` });
    }
    commit();
  }
  async function runMatchCenterScan({confirmStart = true, onlyProblems = false, resume = false, movieIds} = {}) {
    if (matchCenterState.running) return;
    const skipped = new Set(matchCenterRows().filter(r => r.status === 'skipped').map(r => r.movieId));
    const scope = movieIds ? new Set(movieIds) : resume ? new Set(getState().tmdbMatchCenter.resumeIds) :
      onlyProblems ? new Set(matchCenterRows().filter(r => ['failed','noresult'].includes(r.status)).map(r => r.movieId)) : null;
    const targets = compactSeasonTargets(getState().movies.filter(m =>
      (!scope || scope.has(m.id)) && movieNeedsTmdb(m) && !skipped.has(m.id)));
    const ids = targets.map(m => m.id);
    const backlog = () => getState().tmdbMatchCenter;
    const other = scope ? backlog().resumeIds.filter(id => !scope.has(id)) : [];
    if (!ids.length) {
      backlog().resumeIds = other;
      backlog().paused = other.length > 0;
      save();
      renderMatchCenter();
      if (!movieIds) toastMsg('没有需要补全的影片');
      return;
    }
    if (confirmStart && !confirm(`扫描 ${ids.length} 部资料不完整的作品？只自动关联片名唯一精确匹配的结果。`)) return;
    taskId++;
    const ctx = taskContext();
    Object.assign(matchCenterState, {running:true, stop:false, processed:0, total:ids.length, auto:0, tab:'all'});
    Object.assign(backlog(), {
      resumeIds:[...new Set([...ids, ...other])], paused:true,
      lastTotal:resume ? Math.max(ids.length,backlog().lastTotal || 0) : ids.length,
      lastAuto:resume ? backlog().lastAuto || 0 : 0
    });
    els.matchKeyword.value = '';
    setView('match');
    matchCenterProgress(`准备补全 ${ids.length} 部作品`, 0);
    try {
      // Persist the entire remaining task before the first request. A reload is equivalent to pause.
      save();
      for (const id of ids) {
        if (!active(ctx) || matchCenterState.stop) break;
        const movie = getState().movies.find(m => m.id === id);
        if (movie) {
          matchCenterProgress(`正在补全 ${matchCenterState.processed + 1}/${ids.length} · 《${movie.info.title}》`,
            matchCenterState.processed / ids.length * 100);
          try {
            const match = movie.info.tmdbId && !seasonInfoFromMovie(movie)
              ? {auto:{id:movie.info.tmdbId, media_type:movie.mediaType}}
              : await matchBatchTmdbMovie(movie);
            if (!validMovie(ctx,movie)) break;
            if (match.auto) {
              const bundle = await fetchTmdbBundle(match.auto.id, match.auto.media_type || movie.mediaType);
              if (!validMovie(ctx,movie)) break;
              applyTmdbBundleToMovie(movie, bundle);
              if (bundle.mediaType === 'tv') collapseTvSeriesForMovie(movie, bundle);
              removeMatchRow(id);
              matchCenterState.auto++;
              backlog().lastAuto++;
            } else {
              const candidates = match.candidates || [];
              upsertMatchRow({movieId:id, status:candidates.length ? 'pending' : 'noresult',
                candidates, reason:match.reason || (candidates.length ? '请选择对应作品' : '未找到对应作品')});
            }
          } catch (err) {
            if (!validMovie(ctx,movie)) break;
            upsertMatchRow({movieId:id, status:'failed', candidates:[], reason:`请求失败：${err.message}`});
          }
        }
        matchCenterState.processed++;
        backlog().resumeIds = backlog().resumeIds.filter(key=>key !== id);
        backlog().paused = backlog().resumeIds.length > 0;
        backlog().lastScanAt = new Date().toISOString();
        save();
        updateBadge();
        if (matchCenterState.processed % 4 === 0) renderMatchCenter();
        if (matchCenterState.processed < ids.length) await new Promise(resolve=>setTimeout(resolve,80));
      }
    } catch (error) {
      if (active(ctx)) toastMsg(`未能保存匹配进度，请检查本机存储。${error.message}`);
      return;
    } finally {
      if (active(ctx)) matchCenterState.running = false;
    }
    if (!active(ctx)) return;
    const {issues,left} = updateBadge();
    backlog().paused = Boolean(left);
    matchCenterProgress(left ? `已暂停，剩余 ${left} 部可继续` :
      `补全完成，已自动关联 ${backlog().lastAuto} 部${issues ? `，还有 ${issues} 部待处理` : ''}`,
      left ? 100 * matchCenterState.processed / ids.length : 100);
    commit();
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
    taskId++;
    const ctx = taskContext();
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
        if (!validMovie(ctx,anchor)) break;
        if (match.auto && match.auto.media_type === 'tv') {
          const bundle = await fetchTmdbBundle(match.auto.id, 'tv');
          if (!validMovie(ctx,anchor)) break;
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
        if (!validMovie(ctx,anchor)) break;
        upsertMatchRow({
          movieId: anchor.id,
          status: 'failed',
          candidates: [],
          reason: `分季归并失败：${err.message}`
        });
        failed++;
      }
      done++;
      save();
      renderMatchCenter();
      await new Promise(r => setTimeout(r, 90));
    }
    if (!active(ctx)) return;
    matchCenterState.running = false;
    matchCenterProgress(
      `分季整理完成：已处理 ${done} 组 · 合并移除 ${mergedTotal} 个重复条目 · 待确认 ${pending} 组${failed ? ` · 失败 ${failed} 组` : ''}`,
      100
    );
    commit();
    toastMsg(`豆瓣分季整理完成：已合并 ${mergedTotal} 个重复条目`);
  }
  function bind() {
    for (const event of ['cineverse:account-change','cineverse:backup-restored']) window.addEventListener(event,invalidate);
    $('matchMore').addEventListener('click', event => {
      const open = els.matchView.classList.toggle('show-scan-details');
      event.currentTarget.setAttribute('aria-expanded', String(open));
      event.currentTarget.textContent = open ? '收起管理' : '任务管理';
    });
    els.batchTmdbBtn.addEventListener('click', () => {
      setView('match');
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
      if (matchCenterState.running) return toastMsg('请先暂停扫描再处理单部影片');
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
  }
  return Object.freeze({ bind, render:renderMatchCenter, updateBadge,
    busy:() => matchCenterState.running,
    complete:movieIds => runMatchCenterScan({confirmStart:false,movieIds}) });
};
