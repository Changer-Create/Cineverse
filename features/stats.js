// Yearly analysis, rankings and summary export.
'use strict';
CineverseFeatures.stats = function createStats({ toastMsg, $, elements, NOW_YEAR, watchEntries }) {
  const { esc, escAttr } = window.CineverseCoreUtils;
  const { uniq, isSeasonSourceWatch } = window.CineverseDomain;
  const els = elements(
    'statsYear',
    'statsFilmCount',
    'statsMovieCount',
    'statsTvCount',
    'statsSessionCount',
    'statsSeasonMarks',
    'statsTotalHours',
    'statsTotalHoursNote',
    'statsAvgRating',
    'statsNinePlus',
    'statsRewatch',
    'statsMonthlyChart',
    'statsYearCompare',
    'statsPaceTitle',
    'statsPaceLegend',
    'statsRatingDonut',
    'statsDonutAvg',
    'statsRatedCount',
    'statsRatingLegend',
    'statsInsights',
    'statsInsightsTitle',
    'statsPreferenceNote',
    'statsTopTitle',
    'statsTopNote',
    'statsSummaryTitle',
    'statsDirectors',
    'statsCountries',
    'statsGenres',
    'statsTags',
    'statsTopFilms',
    'statsSummaryCopy',
    'statsCopySummary'
  );

  const statsState = { year: String(NOW_YEAR) };
  function statsRows(scope) {
    return scope === 'all'
      ? watchEntries()
      : watchEntries().filter(x => String(x.watch.date || '').startsWith(String(scope)));
  }
  function statsMoviesForRows(rows) {
    const map = new Map();
    rows.forEach(x => {
      if (!map.has(x.movie.id)) map.set(x.movie.id, x.movie);
    });
    return [...map.values()];
  }
  function statsYears() {
    const ys = uniq(
      watchEntries()
        .map(x => String(x.watch.date || '').slice(0, 4))
        .filter(x => /^\d{4}$/.test(x))
    )
      .map(Number)
      .sort((a, b) => b - a);
    if (!ys.includes(NOW_YEAR)) ys.unshift(NOW_YEAR);
    return ys;
  }
  function countValues(movies, getter) {
    const map = new Map();
    movies.forEach(m => {
      uniq(getter(m) || []).forEach(v => {
        if (v) map.set(v, (map.get(v) || 0) + 1);
      });
    });
    return [...map.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || String(a.name).localeCompare(String(b.name), 'zh-Hans-CN'));
  }
  function renderRankList(el, rows) {
    if (!rows.length) {
      el.innerHTML = '<div class="stats-empty">暂无数据</div>';
      return;
    }
    const max = Math.max(1, ...rows.map(x => x.count));
    el.innerHTML = rows
      .slice(0, 5)
      .map(
        x =>
          `<div class="rank-row"><span title="${escAttr(x.name)}">${esc(x.name)}</span><div class="rank-track"><i style="width:${Math.round((x.count / max) * 100)}%"></i></div><b>${x.count}</b></div>`
      )
      .join('');
  }
  function statsSummaryText(scope, rows, movies) {
    const all = scope === 'all',
      period = all ? '全部历史' : `${scope} 年`,
      sessions = rows.filter(x => !isSeasonSourceWatch(x.movie, x.watch)),
      seasonMarks = rows.filter(x => isSeasonSourceWatch(x.movie, x.watch)),
      ratings = sessions
        .map(x => x.watch.rating)
        .filter(x => x != null)
        .map(Number),
      avg = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
      movieRows = sessions.filter(x => x.movie.mediaType !== 'tv'),
      duration = movieRows.filter(x => Number(x.movie.info.runtime) > 0),
      minutes = duration.reduce((n, x) => n + Number(x.movie.info.runtime), 0),
      dirs = countValues(movies, m => m.info.directors || []),
      tags = countValues(movies, m => m.personal?.tags || []),
      nine = new Set(
        sessions.filter(x => x.watch.rating != null && Number(x.watch.rating) >= 9).map(x => x.movie.id)
      ).size,
      movieCount = movies.filter(m => m.mediaType !== 'tv').length,
      tvCount = movies.filter(m => m.mediaType === 'tv').length;
    let rhythm = '';
    if (all) {
      const byYear = new Map();
      sessions.forEach(x => {
        const y = String(x.watch.date || '').slice(0, 4);
        if (/^\d{4}$/.test(y)) byYear.set(y, (byYear.get(y) || 0) + 1);
      });
      const top = [...byYear.entries()].sort((a, b) => b[1] - a[1])[0];
      if (top) rhythm = `${top[0]} 年是历史观看记录最密集的一年，共 ${top[1]} 次。`;
    } else {
      const monthCounts = Array(12).fill(0);
      sessions.forEach(x => {
        const m = Number(String(x.watch.date || '').slice(5, 7));
        if (m >= 1 && m <= 12) monthCounts[m - 1]++;
      });
      const peak = Math.max(...monthCounts, 0),
        peakMonth = peak ? monthCounts.indexOf(peak) + 1 : null;
      if (peakMonth) rhythm = `${peakMonth} 月是这一年实际观看最密集的月份，共 ${peak} 次。`;
    }
    return `${period}，你记录了 ${movies.length} 部不同影视作品（电影 ${movieCount} 部，剧集 ${tvCount} 部），共留下 ${sessions.length} 次观看${seasonMarks.length ? `，另有 ${seasonMarks.length} 条豆瓣剧集分季标记` : ''}。电影累计时长约 ${minutes >= 60 ? (minutes / 60).toFixed(1) + ' 小时' : minutes + ' 分钟'}${duration.length < movieRows.length ? `（另有 ${movieRows.length - duration.length} 条电影观看缺少片长）` : ''}${avg != null ? `，平均评分 ${avg.toFixed(1)}` : ''}。${nine ? `其中有 ${nine} 部作品在实际观看记录中获得 9 分以上评价。` : ''}${rhythm}${dirs[0] ? `最常出现的主创/导演是 ${dirs[0].name}。` : ''}${tags[0] ? `最常出现的个人标签是「${tags[0].name}」。` : ''}`;
  }
  function renderStatsPage() {
    const years = statsYears(),
      validScopes = new Set(['all', ...years.map(String)]);
    if (!validScopes.has(String(statsState.year))) statsState.year = String(NOW_YEAR);
    els.statsYear.innerHTML =
      `<option value="all" ${statsState.year === 'all' ? 'selected' : ''}>全部</option>` +
      years
        .map(
          y =>
            `<option value="${y}" ${String(statsState.year) === String(y) ? 'selected' : ''}>${y} 年</option>`
        )
        .join('');
    const scope = String(statsState.year),
      all = scope === 'all',
      rows = statsRows(scope),
      sessions = rows.filter(x => !isSeasonSourceWatch(x.movie, x.watch)),
      seasonMarks = rows.filter(x => isSeasonSourceWatch(x.movie, x.watch)),
      movies = statsMoviesForRows(rows),
      ratings = sessions
        .map(x => x.watch.rating)
        .filter(x => x != null)
        .map(Number),
      durationRows = sessions.filter(x => x.movie.mediaType !== 'tv'),
      countedDuration = durationRows.filter(x => Number(x.movie.info.runtime) > 0),
      scopeMinutes = countedDuration.reduce((n, x) => n + Number(x.movie.info.runtime), 0),
      missingDuration = durationRows.length - countedDuration.length,
      avg = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
      nine = new Set(
        sessions.filter(x => x.watch.rating != null && Number(x.watch.rating) >= 9).map(x => x.movie.id)
      ).size;
    const byMovie = {};
    sessions.forEach(x => (byMovie[x.movie.id] = (byMovie[x.movie.id] || 0) + 1));
    const rewatch = Object.values(byMovie).reduce((n, c) => n + Math.max(0, c - 1), 0);
    els.statsFilmCount.textContent = movies.length;
    els.statsMovieCount.textContent = movies.filter(m => m.mediaType !== 'tv').length;
    els.statsTvCount.textContent = movies.filter(m => m.mediaType === 'tv').length;
    els.statsSessionCount.textContent = sessions.length;
    if (els.statsSeasonMarks) els.statsSeasonMarks.textContent = seasonMarks.length;
    els.statsTotalHours.textContent =
      scopeMinutes >= 60 ? `${Math.floor(scopeMinutes / 60)}h ${scopeMinutes % 60}m` : `${scopeMinutes}m`;
    if (els.statsTotalHoursNote)
      els.statsTotalHoursNote.textContent = `${all ? '全历史' : scope + ' 年'} · 已统计 ${countedDuration.length} 条${missingDuration ? ` · ${missingDuration} 条缺片长` : ''}`;
    els.statsAvgRating.textContent = avg != null ? avg.toFixed(1) : '—';
    els.statsNinePlus.textContent = nine;
    els.statsRewatch.textContent = rewatch;
    if (all) {
      const yCounts = new Map();
      sessions.forEach(x => {
        const y = String(x.watch.date || '').slice(0, 4);
        if (/^\d{4}$/.test(y)) yCounts.set(y, (yCounts.get(y) || 0) + 1);
      });
      const series = [...yCounts.entries()].sort((a, b) => Number(a[0]) - Number(b[0])).slice(-12),
        max = Math.max(1, ...series.map(x => x[1]));
      els.statsMonthlyChart.style.gridTemplateColumns = `repeat(${Math.max(1, series.length)},1fr)`;
      els.statsMonthlyChart.innerHTML = series.length
        ? series
            .map(
              ([y, c]) =>
                `<div class="stats-month-col"><div class="stats-month-bars"><em>${c} 次</em><i style="height:${Math.max(c ? 7 : 2, Math.round((c / max) * 100))}%"></i></div><span>${esc(y)}</span></div>`
            )
            .join('')
        : '<div class="stats-empty" style="grid-column:1/-1">暂无历史观看记录</div>';
      els.statsYearCompare.textContent = `全部历史 · ${sessions.length} 次实际观看`;
      els.statsPaceTitle.textContent = '历年观影节奏';
      els.statsPaceLegend.textContent = '最近 12 个有记录年份';
    } else {
      const curr = Array(12).fill(0);
      sessions.forEach(x => {
        const m = Number(String(x.watch.date || '').slice(5, 7));
        if (m >= 1 && m <= 12) curr[m - 1]++;
      });
      const max = Math.max(1, ...curr);
      els.statsMonthlyChart.style.gridTemplateColumns = 'repeat(12,1fr)';
      els.statsMonthlyChart.innerHTML = curr
        .map(
          (c, i) =>
            `<div class="stats-month-col"><div class="stats-month-bars"><em>${c} 次</em><i style="height:${Math.max(c ? 7 : 2, Math.round((c / max) * 100))}%"></i></div><span>${i + 1}月</span></div>`
        )
        .join('');
      els.statsYearCompare.textContent = `${scope} 年 · ${sessions.length} 次实际观看`;
      els.statsPaceTitle.textContent = '年度观影节奏';
      els.statsPaceLegend.textContent = '所选年份';
    }
    const bins = [
        { label: '9.0–10', color: '#f4c96b', fn: v => v >= 9 },
        { label: '8.0–8.9', color: '#a87cff', fn: v => v >= 8 && v < 9 },
        { label: '7.0–7.9', color: '#6587ed', fn: v => v >= 7 && v < 8 },
        { label: '7分以下', color: 'rgba(127,140,173,.55)', fn: v => v < 7 }
      ],
      counts = bins.map(b => ratings.filter(b.fn).length),
      rated = Math.max(1, ratings.length),
      p9 = (counts[0] / rated) * 100,
      p8 = (counts[1] / rated) * 100,
      p7 = (counts[2] / rated) * 100;
    els.statsRatingDonut.style.setProperty('--p9', p9);
    els.statsRatingDonut.style.setProperty('--p8', p8);
    els.statsRatingDonut.style.setProperty('--p7', p7);
    els.statsDonutAvg.textContent = avg != null ? avg.toFixed(1) : '—';
    els.statsRatedCount.textContent = `${ratings.length} 条实际观看评分`;
    els.statsRatingLegend.innerHTML = bins
      .map(
        (b, i) =>
          `<div class="donut-legend-row"><i class="donut-dot" style="background:${b.color}"></i><span>${b.label}</span><b>${counts[i]}</b></div>`
      )
      .join('');
    $('statsSummary').classList.toggle(
      'long-values',
      [...$('statsSummary').querySelectorAll('b')].some(
        b => b.textContent.length > (b.id === 'statsTotalHours' ? 9 : 5)
      )
    );
    const dirs = countValues(movies, m => m.info.directors || []),
      topRated = sessions
        .filter(x => x.watch.rating != null)
        .slice()
        .sort(
          (a, b) =>
            Number(b.watch.rating) - Number(a.watch.rating) ||
            String(b.watch.date || '').localeCompare(String(a.watch.date || ''))
        )[0];
    let peakLabel = '—',
      peakSmall = '暂无观看记录';
    if (all) {
      const byYear = new Map();
      sessions.forEach(x => {
        const y = String(x.watch.date || '').slice(0, 4);
        if (/^\d{4}$/.test(y)) byYear.set(y, (byYear.get(y) || 0) + 1);
      });
      const peak = [...byYear.entries()].sort((a, b) => b[1] - a[1])[0];
      if (peak) {
        peakLabel = peak[0] + ' 年';
        peakSmall = peak[1] + ' 次观看';
      }
    } else {
      const curr = Array(12).fill(0);
      sessions.forEach(x => {
        const m = Number(String(x.watch.date || '').slice(5, 7));
        if (m >= 1 && m <= 12) curr[m - 1]++;
      });
      const n = Math.max(...curr, 0),
        pm = n ? curr.indexOf(n) + 1 : null;
      if (pm) {
        peakLabel = pm + ' 月';
        peakSmall = n + ' 次观看';
      }
    }
    els.statsInsights.innerHTML = `<div class="stats-insight"><span>${all ? '最密集年份' : '最密集月份'}</span><b>${peakLabel}</b><small>${peakSmall}</small></div><div class="stats-insight"><span>最高评分</span><b>${topRated ? esc(topRated.movie.info.title) : '—'}</b><small>${topRated ? '★ ' + Number(topRated.watch.rating).toFixed(1) : '暂无评分'}</small></div><div class="stats-insight"><span>最常见主创</span><b>${dirs[0] ? esc(dirs[0].name) : '—'}</b><small>${dirs[0] ? dirs[0].count + ' 部作品' : '暂无数据'}</small></div>`;
    els.statsInsightsTitle.textContent = all ? '历史观看的三个坐标' : '这一年的三个坐标';
    els.statsPreferenceNote.textContent = all
      ? '按全部历史看过的不同影视作品统计'
      : '按本年度看过的不同影视作品统计';
    els.statsTopTitle.textContent = all ? '历史高分影视' : '年度高分影视';
    els.statsTopNote.textContent = all ? '按全部实际观看评分' : '按当年实际观看评分';
    els.statsSummaryTitle.textContent = all ? '历史影视摘要' : '年度影视摘要';
    renderRankList(els.statsDirectors, dirs);
    renderRankList(
      els.statsCountries,
      countValues(movies, m => m.info.countries || [])
    );
    renderRankList(
      els.statsGenres,
      countValues(movies, m => m.info.genres || [])
    );
    renderRankList(
      els.statsTags,
      countValues(movies, m => m.personal?.tags || [])
    );
    const filmScores = new Map();
    sessions.forEach(x => {
      if (x.watch.rating != null) {
        if (!filmScores.has(x.movie.id)) filmScores.set(x.movie.id, { movie: x.movie, ratings: [] });
        filmScores.get(x.movie.id).ratings.push(Number(x.watch.rating));
      }
    });
    const top = [...filmScores.values()]
      .map(x => ({ ...x, score: x.ratings.reduce((a, b) => a + b, 0) / x.ratings.length }))
      .sort((a, b) => b.score - a.score || b.ratings.length - a.ratings.length)
      .slice(0, 5);
    els.statsTopFilms.innerHTML = top.length
      ? top
          .map(
            (x, i) =>
              `<div class="stats-film-row" data-open-detail="${escAttr(x.movie.id)}"><div class="rank">${i + 1}</div><div><b>${esc(x.movie.info.title)}</b><span>${x.movie.info.year || '年份未知'} · ${esc((x.movie.info.directors || [])[0] || (x.movie.mediaType === 'tv' ? '主创未知' : '导演未知'))}${x.ratings.length > 1 ? ' · ' + x.ratings.length + '次观看' : ''}</span></div><strong>★ ${x.score.toFixed(1)}</strong></div>`
          )
          .join('')
      : `<div class="stats-empty">${all ? '历史记录中' : '这一年'}还没有实际观看评分记录</div>`;
    els.statsSummaryCopy.innerHTML = `<b>${all ? '全部历史' : scope + ' 年'} · 你的影视星图</b><br>${esc(statsSummaryText(scope, rows, movies))}`;
  }

  function bind() {
    $('statsMore').addEventListener('click', event => {
      const open = $('statsSummary').classList.toggle('expanded');
      event.currentTarget.setAttribute('aria-expanded', String(open));
      event.currentTarget.textContent = open ? '收起' : '展开其余 5 项';
    });
    els.statsYear.addEventListener('change', () => {
      statsState.year = els.statsYear.value === 'all' ? 'all' : String(Number(els.statsYear.value) || NOW_YEAR);
      renderStatsPage();
    });
    els.statsCopySummary.addEventListener('click', async () => {
      const scope = String(statsState.year),
        rows = statsRows(scope),
        text = statsSummaryText(scope, rows, statsMoviesForRows(rows));
      try {
        await navigator.clipboard.writeText(text);
        toastMsg('统计摘要已复制');
      } catch {
        toastMsg(text);
      }
    });
  }
  return Object.freeze({ bind, render: renderStatsPage });
};
