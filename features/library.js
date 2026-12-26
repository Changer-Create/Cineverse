// Library filters, paging and multi-select are private to this view.
'use strict';
CineverseFeatures.library = function createLibrary(
  { getState, commit, setView, toastMsg, $, elements, CURRENT_MONTH },
  { getContextVersion, getCurrentView, setFavorite }
) {
  const { esc, escAttr, localToday } = window.CineverseCoreUtils;
  const { uniq, mediaTypeLabel, posterHue } = window.CineverseDomain;
  const { monthLabel } = window.CineversePlan;
  const Domain = window.CineverseDomain;
  const els = elements(
    'libYearOptions',
    'libDirectorOptions',
    'libCountryOptions',
    'libTagOptions',
    'libPlanOptions',
    'libRatingOp',
    'libRatingScore',
    'libKeyword',
    'libMediaType',
    'libYear',
    'libDirector',
    'libCountry',
    'libStatus',
    'libTag',
    'libPlan',
    'libSort',
    'libTotal',
    'libWatched',
    'libWant',
    'libPlanned',
    'libraryPagination',
    'libPageText',
    'libFirstPage',
    'libPrevPage',
    'libNextPage',
    'libLastPage',
    'libPageNumbers',
    'libraryGrid',
    'libShownText',
    'libraryEmpty',
    'libraryView',
    'batchBar',
    'batchCount',
    'batchPlan',
    'batchSelectShown',
    'multiBtn',
    'batchCancel',
    'cardViewBtn',
    'listViewBtn',
    'clearLibFilters',
    'globalSearch'
  );

  const libraryState = {
    view: 'card',
    multi: false,
    selected: new Set(),
    pageIds: new Set(),
    selectionContext: null,
    page: 1,
    pageSize: 36,
    exclude: { year: false, director: false, country: false, tag: false, plan: false }
  };
  function hasPlan(m, month = CURRENT_MONTH) {
    return Domain.hasPlan(m, month);
  }
  function displayStatus(m) {
    return Domain.displayStatus(m, CURRENT_MONTH);
  }
  function populateDatalist(list, values, formatter = x => x) {
    if (!list) return;
    list.innerHTML =
      '<option value="全部"></option>' +
      values.map(v => `<option value="${escAttr(formatter(v))}"></option>`).join('');
  }
  function renderLibraryFilters() {
    const movies = getState().movies || [];
    populateDatalist(
      els.libYearOptions,
      uniq(movies.map(m => m.info.year).filter(Boolean))
        .sort((a, b) => b - a)
        .map(String)
    );
    populateDatalist(
      els.libDirectorOptions,
      uniq(movies.flatMap(m => m.info.directors || [])).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
    );
    populateDatalist(
      els.libCountryOptions,
      uniq(movies.flatMap(m => m.info.countries || [])).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
    );
    populateDatalist(
      els.libTagOptions,
      uniq(movies.flatMap(m => m.personal?.tags || [])).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
    );
    populateDatalist(
      els.libPlanOptions,
      uniq(movies.flatMap(m => (m.plans || []).map(p => p.month)))
        .sort()
        .reverse()
    );
  }
  function syncRatingFilterUI() {
    const op = els.libRatingOp.value;
    const enabled = !['all', 'unrated'].includes(op);
    els.libRatingScore.disabled = !enabled;
    if (!enabled) els.libRatingScore.value = '';
    const toggle = els.libRatingScore
      .closest('.manual-filter-input-wrap')
      ?.querySelector('.manual-filter-toggle');
    if (toggle) toggle.disabled = !enabled;
  }
  function getFilteredMovies() {
    const filterState = window.CineverseLibraryFilterState?.get?.() || {};
    const filters = {
      month: CURRENT_MONTH,
      keyword: els.libKeyword.value,
      mediaType: els.libMediaType.value,
      year: els.libYear.value,
      director: els.libDirector.value,
      country: els.libCountry.value,
      status: els.libStatus.value,
      ratingOp: els.libRatingOp.value || 'all',
      ratingTarget: els.libRatingScore.value,
      tag: els.libTag.value,
      plan: els.libPlan.value,
      planDate: filterState.planDate,
      favoriteOnly: filterState.favoriteOnly,
      sort: els.libSort.value,
      sortDirection: filterState.sortDirection,
      exclude: { ...libraryState.exclude, ...(filterState.exclude || {}) }
    };
    const active = [
      filters.keyword,
      filters.mediaType,
      filters.year,
      filters.director,
      filters.country,
      filters.status,
      filters.tag,
      filters.planDate || filters.plan
    ].filter(value => value && value.trim() && value !== '全部').length;
    libraryState.activeFilters =
      active +
      Number(Boolean(filters.favoriteOnly)) +
      Number(filters.ratingOp === 'unrated' || (filters.ratingOp !== 'all' && filters.ratingTarget !== ''));
    return window.CineverseLibrary.filterMovies(getState().movies, filters, { displayStatus, mediaTypeLabel });
  }
  function renderLibraryMetrics() {
    const ms = getState().movies || [];
    els.libTotal.textContent = ms.length;
    els.libWatched.textContent = ms.filter(Domain.isWatched).length;
    els.libWant.textContent = ms.filter(Domain.wantsMovie).length;
    els.libPlanned.textContent = ms.filter(m => hasPlan(m)).length;
    els.libraryView.classList.toggle('empty-catalog', !ms.length);
    const totals = {'全部':ms.length, '想看':els.libWant.textContent, '看过':els.libWatched.textContent,
      '在看':ms.filter(m=>m.personal?.status === 'watching').length, '本月计划':els.libPlanned.textContent};
    for (const button of els.libraryView.querySelectorAll('[data-quick-status]')) {
      const count = totals[button.dataset.quickStatus];
      button.querySelector('.quick-count').textContent = ' ' + count;
      button.setAttribute('aria-label', `${button.dataset.quickStatus} ${count} 部`);
    }
  }
  document.addEventListener('cineverse:filters-mounted', renderLibraryMetrics);
  function libraryPageData() {
    const filtered = getFilteredMovies(),
      data = window.CineverseLibrary.paginate(filtered, libraryState.page, libraryState.pageSize),
      { totalPages, start, pageMovies } = data;
    libraryState.page = data.page;
    return { filtered, totalPages, start, pageMovies };
  }
  function renderLibraryPagination(filteredCount, totalPages, start, pageCount) {
    const hasItems = filteredCount > 0;
    els.libraryPagination.classList.toggle('hidden', !hasItems);
    if (!hasItems) return;
    els.libPageText.textContent = `第 ${libraryState.page} / ${totalPages} 页 · ${start + 1}-${start + pageCount} / ${filteredCount} 部`;
    els.libFirstPage.disabled = libraryState.page <= 1;
    els.libPrevPage.disabled = libraryState.page <= 1;
    els.libNextPage.disabled = libraryState.page >= totalPages;
    els.libLastPage.disabled = libraryState.page >= totalPages;
    const current = libraryState.page,
      pages = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      let a = Math.max(2, current - 2),
        b = Math.min(totalPages - 1, current + 2);
      if (current <= 4) b = 6;
      if (current >= totalPages - 3) a = totalPages - 5;
      if (a > 2) pages.push('…');
      for (let i = a; i <= b; i++) pages.push(i);
      if (b < totalPages - 1) pages.push('…');
      pages.push(totalPages);
    }
    els.libPageNumbers.innerHTML = pages
      .map(p =>
        p === '…'
          ? '<span class="library-page-ellipsis">…</span>'
          : `<button class="${p === current ? 'active' : ''}" data-library-page="${p}" ${p === current ? 'aria-current="page"' : ''}>${p}</button>`
      )
      .join('');
  }
  function goLibraryPage(page, scroll = true) {
    const totalPages = Math.max(1, Math.ceil(getFilteredMovies().length / libraryState.pageSize));
    libraryState.page = Math.min(Math.max(1, Number(page) || 1), totalPages);
    renderLibrary();
    if (scroll)
      requestAnimationFrame(() =>
        els.libraryGrid.scrollIntoView({
          block: 'start',
          behavior:
            getState().settings.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches
              ? 'smooth'
              : 'instant'
        })
      );
  }
  function renderLibrary() {
    if (libraryState.multi && !sameLibraryContext()) resetSelection();
    renderLibraryFilters();
    renderLibraryMetrics();
    const { filtered, totalPages, start, pageMovies } = libraryPageData();
    libraryState.pageIds = new Set(pageMovies.map(movie => movie.id));
    if (libraryState.selected.size) {
      const ids = new Set(getState().movies.map(movie => movie.id));
      for (const id of libraryState.selected) if (!ids.has(id)) libraryState.selected.delete(id);
    }
    els.libShownText.textContent = filtered.length
      ? `当前页 ${start + 1}-${start + pageMovies.length} · 筛选结果 ${filtered.length} / 总库 ${getState().movies.length} 部`
      : `当前显示 0 / ${getState().movies.length} 部`;
    const compactCount = $('libResultCount');
    if (compactCount) {
      // The total is already visible on the “全部” button.
      compactCount.hidden = !libraryState.activeFilters && filtered.length === getState().movies.length;
      compactCount.textContent =
        `${filtered.length} / ${getState().movies.length} 部` +
        (libraryState.activeFilters ? ` · ${libraryState.activeFilters} 项筛选` : '');
    }
    if (!filtered.length) {
      els.libraryEmpty.innerHTML = getState().movies.length
        ? '<p>没有符合筛选条件的作品</p><button type="button" class="tool-btn" data-library-action="clearLibFilters">清除筛选</button>'
        : '<p>你的影视库还是空的</p><button type="button" class="tool-btn gold" data-library-action="addMovieBtn">添加影视</button> <button type="button" class="tool-btn" data-library-action="batchTmdbBtn">导入片单</button>';
    }
    els.libraryGrid.innerHTML = '';
    els.libraryGrid.classList.toggle('list-view', libraryState.view === 'list');
    els.libraryGrid.classList.toggle('multi-mode', libraryState.multi);
    els.libraryEmpty.classList.toggle('hidden', filtered.length > 0);
    els.libraryGrid.classList.toggle('hidden', filtered.length === 0);
    for (const m of pageMovies) {
      const [sc, st] = displayStatus(m),
        isTv = m.mediaType === 'tv';
      const el = document.createElement('article');
      el.className = 'lib-card';
      el.dataset.libraryCard = 'v1';
      const poster = m.info.posterUrl
        ? `<div class="lib-poster has-image" data-open-detail="${escAttr(m.id)}" role="button" tabindex="0" aria-label="打开《${escAttr(m.info.title)}》详情"><img src="${escAttr(m.info.posterUrl)}" alt="${escAttr(m.info.title)} 海报" loading="lazy"></div>`
        : `<div class="lib-poster" data-open-detail="${escAttr(m.id)}" role="button" tabindex="0" aria-label="打开《${escAttr(m.info.title)}》详情" style="filter:hue-rotate(${posterHue(m)}deg)"><div class="poster-title">${esc(m.info.title)}</div></div>`;
      const series = isTv
        ? [
            m.info.numberOfSeasons != null ? m.info.numberOfSeasons + '季' : null,
            m.info.numberOfEpisodes != null ? m.info.numberOfEpisodes + '集' : null
          ]
            .filter(Boolean)
            .join(' · ')
        : '';
      const creator = (m.info.directors || []).join(' / ') || (isTv ? '主创未知' : '导演未知');
      const runtime = m.info.runtime
          ? isTv
            ? '单集约 ' + m.info.runtime + ' 分钟'
            : m.info.runtime + ' 分钟'
          : isTv
            ? series || '剧集资料待补全'
            : '时长未知',
        wants = Domain.wantsMovie(m),
        watched = Domain.isWatched(m),
        planned = Domain.editablePlan(m, CURRENT_MONTH);
      el.innerHTML = `<label class="lib-select-target" ${libraryState.multi ? '' : 'hidden'}><input class="lib-select" type="checkbox" data-select-id="${escAttr(m.id)}" aria-label="选择《${escAttr(m.info.title)}》" ${libraryState.multi ? '' : 'disabled'} ${libraryState.selected.has(m.id) ? 'checked' : ''}></label>${poster}<span class="status-pill ${sc}">${st}</span><div class="lib-body"><div class="lib-title-wrap" data-open-detail="${escAttr(m.id)}"><div class="lib-title">${esc(m.info.title)}</div><div class="lib-meta lib-year">${m.info.year || '年份未知'}</div><div class="lib-meta lib-creator">${esc(creator)}</div><div class="lib-meta lib-format"><span class="media-type-pill ${escAttr(m.mediaType)}">${mediaTypeLabel(m)}</span></div><div class="lib-meta lib-runtime">${esc(runtime)}</div>${series && m.info.runtime ? '<div class="lib-meta lib-series">' + esc(series) + '</div>' : ''}</div><div class="lib-rating"><span class="score">★ ${m.personal?.rating != null ? m.personal.rating.toFixed(1) : '未评分'}</span>${m.radar?.discovered ? '<span class="radar-mark">✦ 雷达发现</span>' : ''}</div><div class="lib-tags">${(
        m.personal?.tags || []
      )
        .slice(0, 3)
        .map(t => `<span class="lib-tag">${esc(t)}</span>`)
        .join(
          ''
        )}</div></div><div class="lib-footer"><div class="lib-card-toolbar"><button type="button" class="lib-want-status ${wants ? 'active' : ''}" data-lib-want="${escAttr(m.id)}" aria-pressed="${wants}">${wants ? '✓ 已想看' : '＋ 想看'}</button><span class="lib-watched-status">${esc(isTv ? Domain.progressLabel(m) : st)}</span><div class="lib-card-tools"><button class="fav-star ${m.personal?.favorite ? 'on' : ''}" data-favorite-id="${escAttr(m.id)}" title="收藏">★</button><button type="button" class="library-delete-btn" data-library-delete="${escAttr(m.id)}" aria-label="从影视库移除《${escAttr(m.info.title)}》" title="从影视库移除">×</button></div></div><div class="lib-actions"><button class="lib-watch-primary" data-lib-watch="${escAttr(m.id)}">${watched ? '再记一次' : '记录观看'}</button><button class="${planned ? 'active' : ''}" data-lib-plan="${escAttr(m.id)}">${planned ? '调整计划' : '加入计划'}</button></div></div>`;
      els.libraryGrid.appendChild(el);
    }
    renderLibraryPagination(filtered.length, totalPages, start, pageMovies.length);
    updateBatchBar();
  }
  function libraryContext() {
    return { version: getContextVersion(), user: window.MovieCloudAccount?.getContext?.().userId || '' };
  }
  function sameLibraryContext() {
    const previous = libraryState.selectionContext,
      current = libraryContext();
    return previous?.version === current.version && previous.user === current.user;
  }
  function resetSelection() {
    libraryState.multi = false;
    libraryState.selectionContext = null;
    libraryState.selected.clear();
    if ($('batchWatchDialog').open) $('batchWatchDialog').close();
    if ($('batchSelection').open) $('batchSelection').close();
    $('batchItems').replaceChildren();
  }
  function onLibraryPage() {
    return (
      getCurrentView() === 'library' &&
      location.hash === '#library' &&
      !els.libraryView.classList.contains('hidden')
    );
  }
  function canSelect() {
    return onLibraryPage() && libraryState.multi && sameLibraryContext();
  }
  function updateBatchBar() {
    const { multi, selected, pageIds } = libraryState;
    const outside = [...selected].filter(id => !pageIds.has(id)).length;
    els.batchBar.classList.toggle('hidden', !multi);
    els.batchCount.textContent = `已选 ${selected.size} 部` + (outside ? `，其中 ${outside} 部不在当前页` : '');
    els.batchCount.disabled = els.batchPlan.disabled = !selected.size;
    els.batchSelectShown.disabled = !pageIds.size;
    els.batchBar.querySelectorAll('[data-batch-status]').forEach(button => (button.disabled = !selected.size));
    els.multiBtn.classList.toggle('active', multi);
    els.multiBtn.setAttribute('aria-pressed', String(multi));
    if ($('batchWatchDialog').open) $('batchWatchDialog').close();
    if ($('batchSelection').open) renderSelection();
  }
  function renderSelection() {
    const dialog = $('batchSelection');
    if (!libraryState.selected.size) {
      dialog.close();
      $('batchItems').replaceChildren();
      return;
    }
    $('batchSelectionTitle').textContent = `已选 ${libraryState.selected.size} 部`;
    $('batchItems').innerHTML = getState()
      .movies.filter(m => libraryState.selected.has(m.id))
      .map(
        m =>
          `<li><span>${esc(m.info.title)}${libraryState.pageIds.has(m.id) ? '' : '（不在当前页）'}</span><button type="button" data-unselect="${escAttr(m.id)}" aria-label="取消选择《${escAttr(m.info.title)}》">移除</button></li>`
      )
      .join('');
  }
  function applyBatch(action, watchDate) {
    if (!canSelect() || !libraryState.selected.size || !['want', 'watched', 'plan'].includes(action)) return;
    const movies = getState().movies.filter(movie => libraryState.selected.has(movie.id));
    if (movies.length !== libraryState.selected.size) {
      renderLibrary();
      return;
    }
    const outside = movies.filter(movie => !libraryState.pageIds.has(movie.id)).length;
    if (
      watchDate === undefined && outside &&
      !confirm(
        `已选 ${movies.length} 部，其中 ${outside} 部不在当前页。对全部已选影片执行“${action === 'plan' ? els.batchPlan.textContent : action === 'want' ? '标记想看' : '标记已看'}”？`
      )
    )
      return;
    if (action === 'watched' && watchDate === undefined) {
      const count = movies.filter(m => !Domain.isWatched(m)).length;
      if (!count) return toastMsg('所选影片已经看过，重看请单独记录');
      $('batchWatchCount').textContent = `将标记 ${count} 部作品为看过，已看过的作品会跳过。`;
      $('batchWatchDate').value = '';
      $('batchWatchDialog').showModal();
      return;
    }
    let changed = 0;
    for (const movie of movies) {
      if (action === 'plan') {
        if (hasPlan(movie)) continue;
        movie.plans.push({ month: CURRENT_MONTH, status: 'planned' });
      } else {
        if (action === 'want') {
          window.CineverseDetail.setWanted(movie, true);
        } else {
          if (Domain.isWatched(movie)) continue;
          window.CineversePlan.recordWatch(movie, { date:watchDate, rating:movie.personal.rating, note:'', venue:'' });
        }
        movie.updatedAt = new Date().toISOString();
      }
      changed++;
    }
    if (!changed) {
      toastMsg('所选影片已在计划中');
      return;
    }
    commit();
    toastMsg(
      action === 'plan' ? `已将 ${changed} 部加入 ${monthLabel(CURRENT_MONTH)} 月度计划` : '批量状态已更新'
    );
  }
  function toggleExclude(key, btn) {
    libraryState.exclude[key] = !libraryState.exclude[key];
    btn.classList.toggle('active', libraryState.exclude[key]);
    btn.textContent = libraryState.exclude[key] ? '排除' : '包含';
    libraryState.page = 1;
    renderLibrary();
  }
  function clearFilters() {
    els.libKeyword.value = '';
    [
      els.libMediaType,
      els.libYear,
      els.libDirector,
      els.libCountry,
      els.libStatus,
      els.libTag,
      els.libPlan
    ].forEach(x => (x.value = ''));
    els.libRatingOp.value = 'all';
    els.libRatingScore.value = '';
    syncRatingFilterUI();
    els.libSort.value = '最近更新';
    libraryState.exclude = { year: false, director: false, country: false, tag: false, plan: false };
    document.querySelectorAll('.exclude-toggle').forEach(b => {
      b.classList.remove('active');
      b.textContent = '包含';
    });
    libraryState.page = 1;
    renderLibrary();
  }
  function bind(onClick, openMovieModal) {
    onClick('.exclude-toggle', ex => {
      toggleExclude(ex.dataset.exclude, ex);
    });
    onClick('[data-favorite-id]', fav => {
      const m = getState().movies.find(x => x.id === fav.dataset.favoriteId);
      if (m) {
        const favorite = !m.personal?.favorite;
        setFavorite(m.id, favorite);
        toastMsg(favorite ? '已点亮收藏星标' : '已取消星标');
      }
    });
    onClick('[data-edit-id]', ed => {
      openMovieModal(ed.dataset.editId);
    });
    onClick('[data-select-id]', sel => {
      if (
        !canSelect() ||
        sel.disabled ||
        !els.libraryGrid.contains(sel) ||
        !libraryState.pageIds.has(sel.dataset.selectId)
      )
        return;
      if (sel.checked) libraryState.selected.add(sel.dataset.selectId);
      else libraryState.selected.delete(sel.dataset.selectId);
      updateBatchBar();
    });
    [
      els.libKeyword,
      els.libMediaType,
      els.libYear,
      els.libDirector,
      els.libCountry,
      els.libStatus,
      els.libTag,
      els.libPlan,
      els.libSort
    ].forEach(el =>
      el.addEventListener('input', () => {
        libraryState.page = 1;
        renderLibrary();
      })
    );
    els.libRatingOp.addEventListener('change', () => {
      syncRatingFilterUI();
      libraryState.page = 1;
      renderLibrary();
    });
    els.libRatingScore.addEventListener('input', () => {
      libraryState.page = 1;
      renderLibrary();
    });
    syncRatingFilterUI();
    els.libFirstPage.addEventListener('click', () => goLibraryPage(1));
    els.libPrevPage.addEventListener('click', () => goLibraryPage(libraryState.page - 1));
    els.libNextPage.addEventListener('click', () => goLibraryPage(libraryState.page + 1));
    els.libLastPage.addEventListener('click', () =>
      goLibraryPage(Math.ceil(getFilteredMovies().length / libraryState.pageSize))
    );
    els.libPageNumbers.addEventListener('click', e => {
      const b = e.target.closest('[data-library-page]');
      if (b) goLibraryPage(Number(b.dataset.libraryPage));
    });
    window.addEventListener('cineverse:account-change', () => {
      if (libraryState.multi) {
        resetSelection();
        renderLibrary();
      }
    });
    els.libraryEmpty.addEventListener('click', event => {
      const action = event.target.closest('[data-library-action]')?.dataset.libraryAction;
      if (action && onLibraryPage()) $(action)?.click();
    });
    els.multiBtn.addEventListener('click', () => {
      if (!onLibraryPage()) return;
      if (libraryState.multi) resetSelection();
      else {
        libraryState.multi = true;
        libraryState.selectionContext = libraryContext();
      }
      renderLibrary();
    });
    els.batchCancel.addEventListener('click', () => {
      if (!onLibraryPage()) return;
      resetSelection();
      renderLibrary();
      (els.multiBtn.getClientRects().length ? els.multiBtn : $('libraryMoreBtn'))?.focus({
        preventScroll: true
      });
    });
    els.batchSelectShown.addEventListener('click', () => {
      if (!canSelect()) return;
      libraryState.pageIds.forEach(id => libraryState.selected.add(id));
      renderLibrary();
    });
    els.batchBar.querySelectorAll('[data-batch-status]').forEach(button => {
      button.addEventListener('click', () => applyBatch(button.dataset.batchStatus));
    });
    $('batchWatchCancel').addEventListener('click', () => $('batchWatchDialog').close());
    $('batchWatchForm').addEventListener('submit', e => {
      e.preventDefault();
      $('batchWatchDialog').close();
      applyBatch('watched', $('batchWatchDate').value);
    });
    els.batchPlan.addEventListener('click', () => applyBatch('plan'));
    els.batchCount.addEventListener('click', () => {
      if (!canSelect() || !libraryState.selected.size) return;
      renderSelection();
      $('batchSelection').showModal();
    });
    $('batchClose').addEventListener('click', () => $('batchSelection').close());
    $('batchClear').addEventListener('click', () => {
      if (!canSelect()) return;
      libraryState.selected.clear();
      renderLibrary();
    });
    $('batchItems').addEventListener('click', event => {
      const button = event.target.closest('[data-unselect]');
      if (!canSelect() || !button) return;
      const index = [...$('batchItems').querySelectorAll('button')].indexOf(button);
      libraryState.selected.delete(button.dataset.unselect);
      renderLibrary();
      const buttons = $('batchItems').querySelectorAll('button');
      (buttons[index] || buttons[buttons.length - 1])?.focus();
    });
    els.cardViewBtn.addEventListener('click', () => {
      libraryState.view = 'card';
      els.cardViewBtn.classList.add('active');
      els.listViewBtn.classList.remove('active');
      renderLibrary();
    });
    els.listViewBtn.addEventListener('click', () => {
      libraryState.view = 'list';
      els.listViewBtn.classList.add('active');
      els.cardViewBtn.classList.remove('active');
      renderLibrary();
    });
    els.clearLibFilters.addEventListener('click', clearFilters);
    els.globalSearch.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const q = e.target.value.trim();
        setView('library');
        els.libKeyword.value = q;
        libraryState.page = 1;
        renderLibrary();
        toastMsg(q ? `正在影视库搜索：${q}` : '已打开全部影视');
      }
    });
  }
  return Object.freeze({
    bind,
    render: renderLibrary,
    unselect: id => libraryState.selected.delete(id),
    clearFilters
  });
};
