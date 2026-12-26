// Full history including undated records and imported season markers.
'use strict';
CineverseFeatures.watched = function createWatched(
  { setView, elements, watchEntries },
  { openQuickWatchPicker }
) {
  const { esc, escAttr } = window.CineverseCoreUtils;
  const { uniq, mediaTypeLabel, isSeasonSourceWatch } = window.CineverseDomain;
  const els = elements(
    'watchedYear',
    'watchedDirector',
    'watchedCountry',
    'watchedKeyword',
    'watchedRating',
    'watchedSort',
    'watchedShownText',
    'watchedPageText',
    'watchedPrev',
    'watchedNext',
    'watchedFeed',
    'watchedRecordBtn'
  );

  const watchedState = { page: 1, pageSize: 12 };
  function populateSelect(select, values) {
    if (!select) return;
    const current = select.value,
      emptyLabel = select.options[0]?.textContent || '全部';
    select.innerHTML =
      `<option value="">${esc(emptyLabel)}</option>` +
      values.map(value => `<option value="${escAttr(value)}">${esc(value)}</option>`).join('');
    if (values.some(value => String(value) === current)) select.value = current;
  }
  function renderWatchedFilters() {
    const rows = watchEntries();
    const years = uniq(
      rows.map(x => String(x.watch.date || '').slice(0, 4)).filter(x => /^\d{4}$/.test(x))
    ).sort((a, b) => b - a);
    if (rows.some(x=>!x.watch.date)) years.push('日期未知');
    populateSelect(els.watchedYear, years);
    populateSelect(
      els.watchedDirector,
      uniq(rows.flatMap(x => x.movie.info.directors || [])).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
    );
    populateSelect(
      els.watchedCountry,
      uniq(rows.flatMap(x => x.movie.info.countries || [])).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
    );
  }
  function filteredWatchEntries() {
    const q = els.watchedKeyword.value.trim().toLowerCase(),
      year = els.watchedYear.value,
      rating = els.watchedRating.value,
      director = els.watchedDirector.value,
      country = els.watchedCountry.value;
    let rows = watchEntries().filter(({ movie, watch }) => {
      const hay = [
        movie.info.title,
        movie.info.originalTitle,
        (movie.info.directors || []).join(' '),
        (movie.info.countries || []).join(' '),
        (movie.personal?.tags || []).join(' '),
        watch.note,
        watch.venue
      ]
        .join(' ')
        .toLowerCase();
      if (q && !hay.includes(q)) return false;
      if (year && !String(watch.date || '日期未知').startsWith(year)) return false;
      if (director && !(movie.info.directors || []).includes(director)) return false;
      if (country && !(movie.info.countries || []).includes(country)) return false;
      if (rating === 'unrated' && watch.rating != null) return false;
      if (rating && rating !== 'unrated' && (watch.rating == null || Number(watch.rating) < Number(rating)))
        return false;
      return true;
    });
    const sort = els.watchedSort.value;
    rows.sort((a, b) => {
      if (sort === 'oldest')
        return String(a.watch.date || '9999').localeCompare(String(b.watch.date || '9999'));
      if (sort === 'ratingDesc')
        return (
          Number(b.watch.rating ?? -1) - Number(a.watch.rating ?? -1) ||
          String(b.watch.date || '').localeCompare(String(a.watch.date || ''))
        );
      if (sort === 'titleAsc') return a.movie.info.title.localeCompare(b.movie.info.title, 'zh-Hans-CN');
      return String(b.watch.date || '').localeCompare(String(a.watch.date || '')) || b.index - a.index;
    });
    return rows;
  }
  function renderWatchedPage(resetPage = false) {
    renderWatchedFilters();

    if (resetPage) watchedState.page = 1;
    const rows = filteredWatchEntries(),
      totalPages = Math.max(1, Math.ceil(rows.length / watchedState.pageSize));
    watchedState.page = Math.min(watchedState.page, totalPages);
    const start = (watchedState.page - 1) * watchedState.pageSize,
      pageRows = rows.slice(start, start + watchedState.pageSize);
    const marks = rows.filter(x=>isSeasonSourceWatch(x.movie,x.watch)).length;
    els.watchedShownText.textContent = `${rows.length - marks} 次观看${marks ? ' · ' + marks + ' 条分季标记' : ''}`;
    els.watchedKeyword.closest('.watched-toolbar').hidden = !watchEntries().length;
    els.watchedPageText.parentElement.hidden = totalPages < 2;
    els.watchedPageText.textContent = `第 ${watchedState.page} / ${totalPages} 页`;
    els.watchedPrev.disabled = watchedState.page <= 1;
    els.watchedNext.disabled = watchedState.page >= totalPages;
    els.watchedFeed.innerHTML = '';
    if (!pageRows.length) {
      els.watchedFeed.innerHTML = watchEntries().length
        ? '<div class="watched-empty">没有符合当前筛选的记录。<button type="button" id="resetHistory">清除筛选</button></div>'
        : '<div class="watched-empty">还没有观看记录。</div>';
      document.getElementById('resetHistory')?.addEventListener('click', resetFilters);
    } else {
      const groups = new Map();
      pageRows.forEach(row => {
        const month = ['titleAsc','ratingDesc'].includes(els.watchedSort.value) ? '筛选结果' : String(row.watch.date || '日期未知').slice(0, 7) || '日期未知';
        if (!groups.has(month)) groups.set(month, []);
        groups.get(month).push(row);
      });
      for (const [month, items] of groups) {
        const group = document.createElement('section');
        group.className = 'watch-month-group';
        const label = /^\d{4}-\d{2}$/.test(month)
          ? `${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月`
          : month;
        group.innerHTML = `${label === '筛选结果' ? '' : '<div class="watch-month-title"><b>' + esc(label) + '</b></div>'}<div class="watch-feed-list"></div>`;
        const list = group.querySelector('.watch-feed-list');
        items.forEach(({ movie, watch }) => {
          const seasonMark = isSeasonSourceWatch(movie, watch),
            sessions = (movie.watchHistory || [])
              .filter(w => w.date && !isSeasonSourceWatch(movie, w))
              .slice()
              .sort((a, b) => String(a.date).localeCompare(String(b.date))),
            ordinal = seasonMark ? 0 : sessions.indexOf(watch) + 1;
          const item = document.createElement('article');
          item.className = 'watch-feed-item';
          item.dataset.openDetail = movie.id;
          item.tabIndex = 0;
          item.setAttribute('role','link');
          const posterUrl = String(movie.info.posterUrl || '');
          const meta = [mediaTypeLabel(movie),movie.info.year,(movie.info.directors || [])[0],watch.venue].filter(Boolean).join(' · ');
          const state = seasonMark ? `第 ${Number(watch.sourceSeason)} 季标记`
            : !watch.date ? '观看' : ordinal > 1 ? `第 ${ordinal} 次 · 重看` : '第一次记录';
          const date = watch.date || '日期未知';
          item.innerHTML = `<time class="watch-feed-date">${esc(date)}</time>
            <div class="watch-feed-poster" aria-hidden="true"></div>
            <div class="watch-feed-main"><b>${esc(movie.info.title)}</b><div class="watch-feed-meta">${esc(meta)}</div>
              ${watch.note ? `<div class="watch-feed-note">${esc(watch.note)}</div>` : ''}</div>
            <div class="watch-feed-score"><strong>${watch.rating != null ? '★ ' + Number(watch.rating).toFixed(1) : '未评分'}</strong><span class="${!seasonMark && ordinal > 1 ? 'rewatch' : ''}">${state}</span></div>`;
          const watchedPoster = item.querySelector('.watch-feed-poster');
          if (watchedPoster && posterUrl) {
            watchedPoster.style.backgroundImage = `url(${JSON.stringify(posterUrl)})`;
          }
          list.appendChild(item);
        });
        els.watchedFeed.appendChild(group);
      }
    }

  }

  function resetFilters() {
    for (const el of [els.watchedKeyword,els.watchedYear,els.watchedDirector,els.watchedCountry,els.watchedRating]) el.value = '';
    els.watchedSort.value = 'newest';
    renderWatchedPage(true);
  }
  function bind() {
    [
      els.watchedKeyword,
      els.watchedYear,
      els.watchedRating,
      els.watchedDirector,
      els.watchedCountry,
      els.watchedSort
    ].forEach(el =>
      el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => renderWatchedPage(true))
    );
    els.watchedPrev.addEventListener('click', () => {
      if (watchedState.page > 1) {
        watchedState.page--;
        renderWatchedPage();
      }
    });
    els.watchedNext.addEventListener('click', () => {
      watchedState.page++;
      renderWatchedPage();
    });
    els.watchedRecordBtn.addEventListener('click', openQuickWatchPicker);
  }
  return Object.freeze({
    bind,
    render: renderWatchedPage,
    showRecent() {
      resetFilters();
      setView('watched');
    }
  });
};
