// Movie detail, watch records and per-movie plan actions.
'use strict';
CineverseFeatures.detail = function createDetail(
  { getState, commit, setView, toastMsg, $, elements, CURRENT_MONTH },
  { stateActions, openMovieModal, scores }
) {
  const { publicScoreFor, publicDisplay, refreshPublicScore } = scores;
  const { esc, escAttr, localToday } = window.CineverseCoreUtils;
  const { mediaTypeLabel, mediaTypeIcon, isSeasonSourceWatch, getPlan } = window.CineverseDomain;
  const els = elements(
    'quickWatchDialog',
    'detailTitle',
    'detailOriginal',
    'detailCreatorLabel',
    'detailDirectors',
    'detailCountries',
    'detailGenres',
    'detailRuntimeLabel',
    'detailRuntime',
    'detailReleaseLabel',
    'detailRelease',
    'detailMediaType',
    'detailSeriesFact',
    'detailSeriesMeta',
    'detailTmdb',
    'detailOverview',
    'detailPoster',
    'detailFavorite',
    'detailStatusBtn',
    'detailAddWatchBtn',
    'detailPlanBtn',
    'detailTags',
    'detailRating',
    'detailStars',
    'detailLastWatch',
    'detailPlanMeta',
    'detailRadarBadge',
    'detailRadarDate',
    'detailPublicScore',
    'detailMatchScore',
    'detailRadarReason',
    'detailWatchList',
    'detailWatchCount',
    'detailFirstWatch',
    'detailTotalMinutes',
    'detailTrend',
    'detailRelated',
    'detailPlanTitle',
    'detailPlanDate',
    'detailPlanCurrent',
    'detailPlanClear',
    'detailPlanSave',
    'detailPlanDialog',
    'quickWatchSearch',
    'quickWatchList',
    'watchDateInput',
    'watchRatingInput',
    'watchVenueInput',
    'watchNoteInput',
    'watchModal',
    'quickWatchClose',
    'quickWatchCancel',
    'detailBack',
    'detailEditBtn',
    'detailAddWatchBtn2',
    'detailPlanClose',
    'detailPlanCancel',
    'detailPlanForm',
    'watchModalClose',
    'watchCancelBtn',
    'watchForm'
  );

  const detailState = { movieId: null, detachedMovie: null, planMonth: null };
  function selectMovie(id) {
    detailState.movieId = id;
    detailState.detachedMovie = null;
  }
  function enter(id) {
    if (!getState().movies.some(movie => movie.id === id)) return false;
    selectMovie(id);
    return true;
  }
  function openWatch(movieId) {
    const id = String(movieId || '');
    if (!id) return;
    selectMovie(id);
    if (els.quickWatchDialog?.open) els.quickWatchDialog.close();
    openWatchModal();
  }

  function formatDate(v) {
    if (!v) return '—';
    const d = String(v);
    return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : d.slice(0, 10) || '—';
  }
  function currentDetailMovie() {
    return getState().movies.find(m => m.id === detailState.movieId) || detailState.detachedMovie;
  }
  function openDetail(id) {
    if (!enter(id)) return;
    setView('detail', { hash: 'detail/' + encodeURIComponent(id) });
  }
  function renderDetail() {
    const m = currentDetailMovie();
    if (!m) return;
    const info = m.info || {},
      personal = m.personal || {},
      tv = m.mediaType === 'tv',
      history = [...(m.watchHistory || [])].sort((a, b) =>
        String(b.date || '').localeCompare(String(a.date || ''))
      ),
      plans = m.plans || [],
      currentPlan = plans.find(p => p.month === CURRENT_MONTH) || plans.find(p => p.status !== 'deferred');
    els.detailTitle.textContent = info.title || (tv ? '未命名剧集' : '未命名电影');
    els.detailOriginal.textContent =
      [info.originalTitle, info.year].filter(Boolean).join(' · ') || String(info.year || '');
    els.detailCreatorLabel.textContent = tv ? '主创' : '导演';
    els.detailDirectors.textContent = (info.directors || []).join(' / ') || '未知';
    els.detailCountries.textContent = (info.countries || []).join(' / ') || '未知';
    els.detailGenres.textContent = (info.genres || []).join(' / ') || '待补全';
    els.detailRuntimeLabel.textContent = tv ? '单集时长' : '片长';
    els.detailRuntime.textContent = info.runtime ? `${info.runtime} 分钟` : '未知';
    els.detailReleaseLabel.textContent = tv ? '首播' : '上映';
    els.detailRelease.textContent =
      (tv ? info.firstAirDate || info.releaseDate : info.releaseDate) || info.year || '未知';
    els.detailMediaType.textContent = mediaTypeLabel(m);
    els.detailSeriesFact.classList.toggle('hidden', !tv);
    els.detailSeriesMeta.textContent = tv
      ? [
          info.numberOfSeasons != null ? info.numberOfSeasons + '季' : null,
          info.numberOfEpisodes != null ? info.numberOfEpisodes + '集' : null,
          info.lastAirDate ? info.lastAirDate.slice(0, 4) + ' ' + (info.tvStatus || '') : info.tvStatus
        ]
          .filter(Boolean)
          .join(' · ') || '待补全'
      : '—';
    els.detailTmdb.textContent = info.tmdbId || '未关联';
    els.detailOverview.textContent =
      info.overview || `暂无简介。可在编辑${tv ? '剧集' : '电影'}时通过 TMDb 搜索补全资料。`;
    els.detailPoster.classList.toggle('has-image', Boolean(info.posterUrl));
    els.detailPoster.innerHTML = info.posterUrl
      ? `<img src="${escAttr(info.posterUrl)}" alt="${escAttr(info.title)} 海报">`
      : `<div class="poster-title">${esc(info.title || mediaTypeLabel(m))}</div>`;
    els.detailFavorite.classList.toggle('on', Boolean(personal.favorite));
    const wants = personal.want == null ? personal.status === 'want' : Boolean(personal.want),
      watched = history.length > 0;
    els.detailStatusBtn.textContent = wants ? '已想看' : '想看';
    els.detailStatusBtn.classList.toggle('primary', wants);
    els.detailAddWatchBtn.textContent = watched ? '已看过' : '看过';
    els.detailAddWatchBtn.classList.toggle('primary', watched);
    els.detailPlanBtn.textContent = currentPlan ? '已加入计划' : '加入计划';
    els.detailTags.innerHTML = (personal.tags || []).length
      ? (personal.tags || []).map(t => `<span>${esc(t)}</span>`).join('')
      : '<span>尚未添加个人标签</span>';
    els.detailRating.textContent = personal.rating != null ? personal.rating.toFixed(1) : '—';
    els.detailStars.textContent =
      personal.rating == null
        ? '☆☆☆☆☆'
        : '★★★★★'.slice(0, Math.max(1, Math.round(personal.rating / 2))) +
          '☆☆☆☆☆'.slice(Math.max(1, Math.round(personal.rating / 2)));
    els.detailLastWatch.textContent = history[0]?.date
      ? `最近观看：${formatDate(history[0].date)}`
      : '尚未记录观看日期';
    els.detailPlanMeta.textContent = currentPlan
      ? `${currentPlan.plannedDate || currentPlan.month} · ${currentPlan.status === 'completed' ? '已完成' : currentPlan.status === 'deferred' ? '延期' : '计划中'}`
      : '未加入观影计划';
    const r = m.radar || {},
      publicScore = publicScoreFor(m);
    els.detailRadarBadge.textContent = '大众口碑';
    els.detailRadarDate.textContent = '';
    els.detailPublicScore.textContent = publicDisplay(m).text.replace(/^★ /, '');
    els.detailPublicScore.title = publicDisplay(m).title;
    els.detailMatchScore.textContent = '';
    els.detailRadarReason.textContent = '';
    const publicStars = $('detailPublicStars'),
      publicFilled = publicScore == null ? 0 : Math.max(1, Math.round(Number(publicScore) / 2));
    if (publicStars) publicStars.textContent = '★★★★★'.slice(0, publicFilled) + '☆☆☆☆☆'.slice(publicFilled);
    renderWatchHistory(m, history);
    renderRelated(m);
    refreshPublicScore(m, renderDetail);
  }
  function watchNote(note) {
    if (!note) return '';
    const characters = Array.from(String(note));
    if (characters.length <= 72) return `<p>${esc(note)}</p>`;
    return `<details class="watch-note"><summary><span>${esc(characters.slice(0, 72).join(''))}…</span><b>展开笔记</b></summary><p>${esc(note)}</p></details>`;
  }
  function renderWatchHistory(m, history) {
    els.detailWatchList.innerHTML = '';
    if (!history.length) {
      els.detailWatchList.innerHTML =
        '<div class="watch-empty">还没有观影记录。看完之后，把这一晚留在这里。</div>';
    } else
      history.forEach((w, i) => {
        const seasonMark = isSeasonSourceWatch(m, w),
          el = document.createElement('div');
        el.className = 'watch-entry';
        el.innerHTML = `<div class="watch-date">${esc(formatDate(w.date))}</div><div><div class="watch-rating">${w.rating != null ? '★ ' + Number(w.rating).toFixed(1) : '未评分'}${seasonMark ? ` · 第 ${w.sourceSeason} 季` : ''}</div><div class="watch-copy">${seasonMark ? '豆瓣分季标记' : esc(w.venue || '未记录观影场景')}${watchNote(w.note)}</div></div><button title="删除这条记录" data-delete-watch="${i}">×</button>`;
        els.detailWatchList.appendChild(el);
      });
    const sessions = history.filter(w => !isSeasonSourceWatch(m, w)),
      seasonMarks = history.filter(w => isSeasonSourceWatch(m, w));
    els.detailWatchCount.textContent =
      sessions.length + (seasonMarks.length ? ` + ${seasonMarks.length}季标记` : '');
    const asc = [...history]
      .filter(w => w.date)
      .sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')));
    els.detailFirstWatch.textContent = asc[0]?.date ? String(asc[0].date).slice(0, 10) : '—';
    els.detailTotalMinutes.textContent = m.mediaType === 'tv' ? '—' : (m.info.runtime || 0) * sessions.length;
    const ratings = sessions
      .slice()
      .reverse()
      .map(x => x.rating)
      .filter(x => x != null);
    els.detailTrend.innerHTML = ratings.length
      ? ratings
          .map(
            v =>
              `<div class="trend-bar" style="height:${Math.max(12, Number(v) * 9)}%"><span>${Number(v).toFixed(1)}</span></div>`
          )
          .join('')
      : '<div class="watch-empty" style="width:100%">暂无实际观看评分趋势</div>';
  }
  function renderRelated(m) {
    const tags = new Set(m.personal?.tags || []),
      dirs = new Set(m.info.directors || []);
    const related = (getState().movies || [])
      .filter(x => x.id !== m.id)
      .map(x => ({
        m: x,
        score:
          (x.personal?.tags || []).filter(t => tags.has(t)).length * 2 +
          (x.info.directors || []).filter(d => dirs.has(d)).length * 3
      }))
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score || (b.m.personal?.rating || 0) - (a.m.personal?.rating || 0))
      .slice(0, 4);
    els.detailRelated.innerHTML = related.length
      ? related
          .map(
            ({ m: x }) =>
              `<article class="related-card" data-related-id="${escAttr(x.id)}"><div class="related-poster">${x.info.posterUrl ? `<img src="${escAttr(x.info.posterUrl)}" alt="${escAttr(x.info.title)} 海报" loading="lazy">` : ''}</div><div class="related-body"><div class="related-title">${esc(x.info.title)}</div><div class="related-meta">${x.info.year || '年份未知'} · ${esc((x.info.directors || [])[0] || '导演未知')}</div><div class="related-score">${x.personal?.rating != null ? '★ ' + x.personal.rating.toFixed(1) : '未评分'}</div></div></article>`
          )
          .join('')
      : '<div class="watch-empty" style="grid-column:1/-1">暂无足够的关联收藏</div>';
  }
  function toggleDetailPlan() {
    const m = currentDetailMovie();
    if (!m) return;
    const plan = getPlan(m, CURRENT_MONTH) || (m.plans || []).find(p => p.status !== 'deferred');
    detailState.planMonth = plan?.month || null;
    els.detailPlanTitle.textContent = plan ? '修改观影计划' : '加入观影计划';
    els.detailPlanDate.value = plan?.plannedDate || localToday();
    els.detailPlanCurrent.classList.toggle('hidden', !plan);
    els.detailPlanCurrent.textContent = plan
      ? `当前计划时间：${plan.plannedDate || plan.month + '（未指定日期）'}`
      : '';
    els.detailPlanClear.classList.toggle('hidden', !plan);
    els.detailPlanSave.textContent = plan ? '保存新时间' : '加入计划';
    els.detailPlanDialog.showModal();
  }
  function saveDetailPlan() {
    const m = currentDetailMovie();
    if (!m) return;
    const date = els.detailPlanDate.value || localToday(),
      month = date.slice(0, 7);
    m.plans = m.plans || [];
    const current = detailState.planMonth ? m.plans.find(p => p.month === detailState.planMonth) : null;
    if (current && current.month !== month) m.plans = m.plans.filter(p => p !== current);
    let plan = m.plans.find(p => p.month === month);
    if (plan) {
      plan.status = 'planned';
      plan.plannedDate = date;
      plan.movedTo = null;
    } else m.plans.push({ month, status: 'planned', plannedDate: date, movedTo: null });
    detailState.planMonth = null;
    m.updatedAt = new Date().toISOString();
    commit();
    els.detailPlanDialog.close();
    toastMsg(`已安排在 ${date} 观看《${m.info.title}》`);
  }
  function clearDetailPlan() {
    const m = currentDetailMovie();
    if (!m) return;
    m.plans = (m.plans || []).filter(p => p.month !== detailState.planMonth);
    detailState.planMonth = null;
    m.updatedAt = new Date().toISOString();
    commit();
    els.detailPlanDialog.close();
    toastMsg(`已清除《${m.info.title}》的观影计划`);
  }
  function showLibraryWarning(m, kind) {
    const dialog = $('libraryWarningDialog'),
      title = $('libraryWarningTitle'),
      copy = $('libraryWarningCopy');
    title.textContent = kind === 'watch' ? '删除全部观看记录？' : '移除想看状态？';
    copy.innerHTML =
      kind === 'watch'
        ? `确认删除《${esc(m.info.title)}》的全部观看记录吗？<br>观看日期、文字记录与个人评分会一并移除。`
        : `确认移除《${esc(m.info.title)}》的想看状态吗？`;
    dialog.showModal();
    return new Promise(resolve => {
      const finish = value => {
        dialog.close();
        resolve(value);
      };
      $('libraryWarningCancel').onclick = () => finish(false);
      $('libraryWarningConfirm').onclick = () => finish(true);
      dialog.oncancel = e => {
        e.preventDefault();
        finish(false);
      };
    });
  }
  function removeDetailMovieIfOrphan(m) {
    if (!window.CineverseDetail.isOrphan(m)) return false;
    getState().movies = getState().movies.filter(x => x.id !== m.id);
    detailState.detachedMovie = m;
    commit();
    toastMsg(`《${m.info.title}》已移出影视库`);
    return true;
  }
  async function toggleDetailWant() {
    const m = currentDetailMovie();
    if (!m) return;
    const wants = window.CineverseDetail.wantsMovie(m);
    if (wants) {
      if (!(await showLibraryWarning(m, 'want'))) return;
      stateActions.setWanted(m.id, false);
      const next = getState().movies.find(x => x.id === m.id);
      if (next && removeDetailMovieIfOrphan(next)) return;
      toastMsg('已移除想看标记');
    } else {
      stateActions.setWanted(m.id, true);
      toastMsg('已标记为想看，并保留在影视库');
    }
  }
  async function toggleDetailWatched() {
    const m = currentDetailMovie();
    if (!m) return;
    if (!window.CineverseDetail.hasWatches(m)) {
      openWatchModal();
      return;
    }
    if (!(await showLibraryWarning(m, 'watch'))) return;
    window.CineverseDetail.clearWatches(m);
    if (removeDetailMovieIfOrphan(m)) return;
    commit();
    toastMsg('已删除全部观看记录与评分');
  }
  function renderQuickWatchPicker() {
    const q = (els.quickWatchSearch.value || '').trim().toLowerCase(),
      rows = (getState().movies || [])
        .filter(
          m =>
            !q ||
            [m.info.title, m.info.originalTitle, (m.info.directors || []).join(' ')]
              .join(' ')
              .toLowerCase()
              .includes(q)
        )
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
        .slice(0, 80);
    els.quickWatchList.innerHTML = rows.length
      ? rows
          .map(
            m =>
              `<div class="quick-watch-row" data-quick-watch-id="${escAttr(m.id)}"><div class="quick-watch-poster">${m.info.posterUrl ? `<img src="${escAttr(m.info.posterUrl)}" alt="">` : ''}</div><div class="quick-watch-copy"><b>${esc(m.info.title)}</b><span>${mediaTypeIcon(m)} ${mediaTypeLabel(m)} · ${m.info.year || '年份未知'} · ${esc((m.info.directors || [])[0] || (m.mediaType === 'tv' ? '主创未知' : '导演未知'))}</span></div><em>记录 →</em></div>`
          )
          .join('')
      : '<div class="quick-watch-empty">没有找到匹配的影视作品。</div>';
  }
  function openQuickWatchPicker() {
    if (!(getState().movies || []).length) {
      toastMsg('影视库还是空的，先添加一部作品');
      openMovieModal();
      return;
    }
    els.quickWatchSearch.value = '';
    renderQuickWatchPicker();
    els.quickWatchDialog.showModal();
  }
  function openWatchModal() {
    const m = currentDetailMovie();
    if (!m) return;
    els.watchDateInput.value = localToday();
    els.watchRatingInput.value = m.personal?.rating ?? '';
    els.watchVenueInput.value = '';
    els.watchNoteInput.value = '';
    els.watchModal.showModal();
  }
  function saveWatchRecord() {
    const m = currentDetailMovie();
    if (!m) return;
    const rating = els.watchRatingInput.value !== '' ? Number(els.watchRatingInput.value) : null;
    m.watchHistory = m.watchHistory || [];
    m.watchHistory.push({
      date: els.watchDateInput.value || localToday(),
      rating,
      note: els.watchNoteInput.value.trim(),
      venue: els.watchVenueInput.value.trim()
    });
    m.personal.status = 'watched';
    if (rating != null) m.personal.rating = rating;
    const month = (els.watchDateInput.value || '').slice(0, 7);
    const p = (m.plans || []).find(x => x.month === month);
    if (p) p.status = 'completed';
    m.updatedAt = new Date().toISOString();
    commit();
    els.watchModal.close();
    toastMsg('这一晚已经写进你的影视宇宙 ✦');
  }

  function bind(onClick) {
    onClick('[data-open-detail]', op => {
      openDetail(op.dataset.openDetail);
    });
    onClick('[data-related-id]', rel => {
      openDetail(rel.dataset.relatedId);
    });
    onClick('[data-lib-want]', libWant => {
      selectMovie(libWant.dataset.libWant);
      toggleDetailWant();
    });
    onClick('[data-lib-watched]', libWatched => {
      selectMovie(libWatched.dataset.libWatched);
      toggleDetailWatched();
    });
    onClick('[data-lib-plan]', libPlan => {
      selectMovie(libPlan.dataset.libPlan);
      toggleDetailPlan();
    });
    onClick('[data-lib-watch]', libWatch => {
      selectMovie(libWatch.dataset.libWatch);
      openWatchModal();
    });
    onClick('[data-delete-watch]', dw => {
      const m = currentDetailMovie();
      if (m && confirm('删除这条观影记录？')) {
        const hist = [...(m.watchHistory || [])].sort((a, b) =>
          String(b.date || '').localeCompare(String(a.date || ''))
        );
        const target = hist[Number(dw.dataset.deleteWatch)];
        const idx = m.watchHistory.indexOf(target);
        if (idx >= 0) m.watchHistory.splice(idx, 1);
        if (!m.watchHistory.length) {
          if (m.personal.status === 'watched') m.personal.status = m.personal.want ? 'want' : 'follow';
          m.personal.rating = null;
        }
        if (removeDetailMovieIfOrphan(m)) return;
        commit();
        toastMsg('已删除观影记录');
      }
    });
    document.addEventListener('cineverse:open-watch', event => openWatch(event.detail?.movieId));
    els.quickWatchSearch.addEventListener('input', renderQuickWatchPicker);
    els.quickWatchClose.addEventListener('click', () => els.quickWatchDialog.close());
    els.quickWatchCancel.addEventListener('click', () => els.quickWatchDialog.close());
    els.quickWatchList.addEventListener('click', e => {
      const row = e.target.closest('[data-quick-watch-id]');
      if (!row) return;
      selectMovie(row.dataset.quickWatchId);
      els.quickWatchDialog.close();
      openWatchModal();
    });
    els.detailBack.addEventListener('click', () => setView('library'));
    els.detailFavorite.addEventListener('click', () => {
      const m = currentDetailMovie();
      if (!m) return;
      const favorite = !m.personal?.favorite;
      stateActions.setFavorite(m.id, favorite);
      toastMsg(favorite ? '已点亮收藏星标' : '已取消星标');
    });
    els.detailStatusBtn.addEventListener('click', toggleDetailWant);
    els.detailPlanBtn.addEventListener('click', toggleDetailPlan);
    els.detailEditBtn.addEventListener('click', () => {
      const m = currentDetailMovie();
      if (m) openMovieModal(m.id);
    });
    els.detailAddWatchBtn.addEventListener('click', toggleDetailWatched);
    els.detailAddWatchBtn2.addEventListener('click', openWatchModal);
    els.detailPlanClose.addEventListener('click', () => els.detailPlanDialog.close());
    els.detailPlanCancel.addEventListener('click', () => els.detailPlanDialog.close());
    els.detailPlanClear.addEventListener('click', clearDetailPlan);
    els.detailPlanForm.addEventListener('submit', e => {
      e.preventDefault();
      saveDetailPlan();
    });
    els.watchModalClose.addEventListener('click', () => els.watchModal.close());
    els.watchCancelBtn.addEventListener('click', () => els.watchModal.close());
    els.watchForm.addEventListener('submit', e => {
      e.preventDefault();
      saveWatchRecord();
    });
  }
  return Object.freeze({
    bind,
    render: renderDetail,
    enter,
    hasSelection: () => Boolean(detailState.movieId),
    open: openDetail,
    openWatch,
    openWatchModal,
    openQuickWatchPicker
  });
};
