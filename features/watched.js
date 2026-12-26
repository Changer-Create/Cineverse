// Legacy watch history view. The analysis adapter redirects its route to stats.
'use strict';
CineverseFeatures.watched = function createWatched(
  { getState, setView, elements, NOW_YEAR, watchEntries, sessionWatchEntries },
  { openQuickWatchPicker }
) {
  const { esc, escAttr } = window.CineverseCoreUtils;
  const { uniq, mediaTypeLabel, mediaTypeIcon, isSeasonSourceWatch } = window.CineverseDomain;
  const els = elements(
    'watchedYear',
    'watchedDirector',
    'watchedCountry',
    'watchedKeyword',
    'watchedRating',
    'watchedSort',
    'watchedYearFilms',
    'watchedYearSessions',
    'watchedSeasonMarks',
    'watchedYearMinutes',
    'watchedAvgRating',
    'watchedRewatchCount',
    'watchedMonthlyBars',
    'watchedRatingDist',
    'watchedRewatchList',
    'watchedShownText',
    'watchedPageText',
    'watchedPrev',
    'watchedNext',
    'watchedFeed',
    'watchedThisYear',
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
      if (year && !String(watch.date || '').startsWith(year)) return false;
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
          (Number(b.watch.rating) || -1) - (Number(a.watch.rating) || -1) ||
          String(b.watch.date || '').localeCompare(String(a.watch.date || ''))
        );
      if (sort === 'titleAsc') return a.movie.info.title.localeCompare(b.movie.info.title, 'zh-Hans-CN');
      return String(b.watch.date || '').localeCompare(String(a.watch.date || ''));
    });
    return rows;
  }
  function renderWatchedStats() {
    const allYear = watchEntries().filter(x => String(x.watch.date || '').startsWith(String(NOW_YEAR))),
      rows = allYear.filter(x => !isSeasonSourceWatch(x.movie, x.watch)),
      seasonMarks = allYear.filter(x => isSeasonSourceWatch(x.movie, x.watch)),
      ids = new Set(allYear.map(x => x.movie.id)),
      ratings = rows
        .map(x => x.watch.rating)
        .filter(x => x != null)
        .map(Number),
      minutes = rows
        .filter(x => x.movie.mediaType !== 'tv')
        .reduce((n, x) => n + (Number(x.movie.info.runtime) || 0), 0);
    const byMovie = {};
    rows.forEach(x => (byMovie[x.movie.id] = (byMovie[x.movie.id] || 0) + 1));
    const rewatch = Object.values(byMovie).reduce((n, c) => n + Math.max(0, c - 1), 0);
    els.watchedYearFilms.textContent = ids.size;
    els.watchedYearSessions.textContent = rows.length;
    if (els.watchedSeasonMarks) els.watchedSeasonMarks.textContent = seasonMarks.length;
    els.watchedYearMinutes.textContent =
      minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
    els.watchedAvgRating.textContent = ratings.length
      ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)
      : '—';
    els.watchedRewatchCount.textContent = rewatch;
  }
  function renderWatchedSide(rows) {
    const yearRows = sessionWatchEntries().filter(x => String(x.watch.date || '').startsWith(String(NOW_YEAR))),
      monthCounts = Array(12).fill(0);
    yearRows.forEach(x => {
      const m = Number(String(x.watch.date || '').slice(5, 7));
      if (m >= 1 && m <= 12) monthCounts[m - 1]++;
    });
    const max = Math.max(1, ...monthCounts);
    els.watchedMonthlyBars.innerHTML = monthCounts
      .map(
        (c, i) =>
          `<div class="watched-bar"><i style="height:${Math.max(4, Math.round((c / max) * 100))}%"></i><span>${i + 1}月</span></div>`
      )
      .join('');
    const ratedRows = rows.filter(x => !isSeasonSourceWatch(x.movie, x.watch)),
      bins = [
        ['9-10', x => x >= 9],
        ['8-8.9', x => x >= 8 && x < 9],
        ['7-7.9', x => x >= 7 && x < 8],
        ['<7', x => x != null && x < 7],
        ['未评', x => x == null]
      ],
      counts = bins.map(
        ([_, fn]) => ratedRows.filter(x => fn(x.watch.rating == null ? null : Number(x.watch.rating))).length
      ),
      rmax = Math.max(1, ...counts);
    els.watchedRatingDist.innerHTML = bins
      .map(
        ([label], i) =>
          `<div class="rating-row"><span>${label}</span><div class="rating-track"><i style="width:${Math.round((counts[i] / rmax) * 100)}%"></i></div><b>${counts[i]}</b></div>`
      )
      .join('');
    const countsByMovie = new Map();
    sessionWatchEntries().forEach(x => countsByMovie.set(x.movie.id, (countsByMovie.get(x.movie.id) || 0) + 1));
    const top = [...countsByMovie.entries()]
      .filter(([, c]) => c > 1)
      .map(([id, c]) => ({ movie: getState().movies.find(m => m.id === id), count: c }))
      .filter(x => x.movie)
      .sort((a, b) => b.count - a.count || (b.movie.personal?.rating || 0) - (a.movie.personal?.rating || 0))
      .slice(0, 5);
    els.watchedRewatchList.innerHTML = top.length
      ? top
          .map(
            x =>
              `<div class="rewatch-item" data-open-detail="${escAttr(x.movie.id)}"><b>${esc(x.movie.info.title)}</b><span>${x.count} 次</span></div>`
          )
          .join('')
      : '<div class="watched-empty" style="padding:20px 5px">还没有重看记录</div>';
  }
  function renderWatchedPage(resetPage = false) {
    renderWatchedFilters();
    renderWatchedStats();
    if (resetPage) watchedState.page = 1;
    const rows = filteredWatchEntries(),
      totalPages = Math.max(1, Math.ceil(rows.length / watchedState.pageSize));
    watchedState.page = Math.min(watchedState.page, totalPages);
    const start = (watchedState.page - 1) * watchedState.pageSize,
      pageRows = rows.slice(start, start + watchedState.pageSize);
    els.watchedShownText.textContent = `${rows.length} 条观看 / 标记记录`;
    els.watchedPageText.textContent = `第 ${watchedState.page} / ${totalPages} 页`;
    els.watchedPrev.disabled = watchedState.page <= 1;
    els.watchedNext.disabled = watchedState.page >= totalPages;
    els.watchedFeed.innerHTML = '';
    if (!pageRows.length) {
      els.watchedFeed.innerHTML = '<div class="watched-empty">没有符合当前筛选的观影记录。</div>';
    } else {
      const groups = new Map();
      pageRows.forEach(row => {
        const month = String(row.watch.date || '日期未知').slice(0, 7) || '日期未知';
        if (!groups.has(month)) groups.set(month, []);
        groups.get(month).push(row);
      });
      for (const [month, items] of groups) {
        const group = document.createElement('section');
        group.className = 'watch-month-group';
        const label = /^\d{4}-\d{2}$/.test(month)
          ? `${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月`
          : month;
        group.innerHTML = `<div class="watch-month-title"><b>${esc(label)}</b><span>${items.length} 条记录</span></div><div class="watch-feed-list"></div>`;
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
          const day = String(watch.date || '').slice(8, 10) || '—',
            weekday = watch.date
              ? ['日', '一', '二', '三', '四', '五', '六'][new Date(watch.date + 'T12:00:00').getDay()]
              : '—',
            posterUrl = String(movie.info.posterUrl || '');
          const meta = seasonMark
            ? `📺 剧集 · 第 ${watch.sourceSeason} 季 · 豆瓣分季标记`
            : `${mediaTypeIcon(movie)} ${mediaTypeLabel(movie)} · ${movie.info.year || '年份未知'} · ${esc((movie.info.directors || [])[0] || (movie.mediaType === 'tv' ? '主创未知' : '导演未知'))} · ${esc(watch.venue || '未记录观影场景')}`;
          const state = seasonMark
            ? `第 ${watch.sourceSeason} 季标记`
            : ordinal > 1
              ? `第 ${ordinal} 次 · 重看`
              : '初次观看';
          item.innerHTML = `<div class="watch-feed-date"><strong>${esc(day)}</strong><span>周${weekday}</span></div><div class="watch-feed-poster" role="img" aria-label="${escAttr(movie.info.title)} 海报"></div><div class="watch-feed-main"><b>${esc(movie.info.title)}</b><div class="watch-feed-meta">${meta}</div><div class="watch-feed-note">${esc(watch.note || movie.personal?.shortReview || (seasonMark ? '来自豆瓣的分季看过记录。' : '这次观看还没有留下文字。'))}</div></div><div class="watch-feed-score"><strong>${watch.rating != null ? '★ ' + Number(watch.rating).toFixed(1) : '未评分'}</strong><span class="${!seasonMark && ordinal > 1 ? 'rewatch' : ''}">${state}</span></div>`;
          const watchedPoster = item.querySelector('.watch-feed-poster');
          if (watchedPoster && posterUrl) {
            watchedPoster.style.backgroundImage = `url(${JSON.stringify(posterUrl)})`;
          }
          list.appendChild(item);
        });
        els.watchedFeed.appendChild(group);
      }
    }
    renderWatchedSide(rows);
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
    els.watchedThisYear.addEventListener('click', () => {
      els.watchedYear.value = String(NOW_YEAR);
      renderWatchedPage(true);
    });
    els.watchedRecordBtn.addEventListener('click', openQuickWatchPicker);
  }
  return Object.freeze({
    bind,
    render: renderWatchedPage,
    showRecent() {
      setView('watched');
      els.watchedSort.value = 'newest';
      renderWatchedPage(true);
    }
  });
};
