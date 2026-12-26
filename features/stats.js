// Yearly analysis, rankings and summary export.
'use strict';
CineverseFeatures.stats = function createStats({ toastMsg, $, elements, NOW_YEAR, watchEntries }, { openQuickWatchPicker }) {
  const { esc, escAttr } = window.CineverseCoreUtils;
  const { uniq } = window.CineverseDomain;
  const { analyze, dated } = window.CineverseStats;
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
  function renderRankList(el, rows) {
    el.parentElement.hidden = !rows.length;
    if (!rows.length) { el.replaceChildren(); return; }
    const max = Math.max(1, ...rows.map(x => x.count));
    el.innerHTML = rows
      .slice(0, 5)
      .map(
        x =>
          `<div class="rank-row"><span title="${escAttr(x.name)}">${esc(x.name)}</span><div class="rank-track"><i style="width:${Math.round((x.count / max) * 100)}%"></i></div><b>${x.count} 部</b></div>`
      )
      .join('');
  }
  function statsSummaryText(scope, a) {
    const movieCount = a.movies.filter(m=>m.mediaType === 'movie').length;
    const tvCount = a.movies.filter(m=>m.mediaType === 'tv').length;
    const unknown = a.movies.length-movieCount-tvCount;
    const period = scope === 'all' ? '全部记录中' : `${scope} 年`;
    const lines = [
      `${period}，你记录了 ${a.movies.length} 部作品（电影 ${movieCount} 部，剧集 ${tvCount} 部${unknown ? `，待识别 ${unknown} 部` : ''}）。`,
      a.sessions.length && `共观看 ${a.sessions.length} 次${a.rewatch ? `，其中 ${a.rewatch} 次是本时段内的重看` : ''}。`,
      a.seasonMarks && `另有 ${a.seasonMarks} 条分季标记，不计入观看次数和评分。`,
      a.counted && `有片长的电影累计观看 ${a.minutes >= 60 ? (a.minutes/60).toFixed(1)+' 小时' : a.minutes+' 分钟'}。`,
      a.ratings.length && `${a.ratings.length} 次评分的平均分为 ${a.average.toFixed(1)} 分。`,
      a.nine && `其中 ${a.nine} 部作品至少一次获得 9 分及以上。`,
      a.directors.length && `你看过 ${a.directors[0].name} 的 ${a.directors[0].count} 部作品。`,
      a.repeat && `《${a.repeat.movie.info.title}》共看了 ${a.repeat.count} 次。`
    ];
    return lines.filter(Boolean).join('');
  }
  function renderInsights(a) {
    const { high, repeat, change, gap, genres, bestGenre } = a;
    const cards = [];
    const add = (title, value, note, movie) => {
      const link = movie ? ` role="link" tabindex="0" data-open-detail="${escAttr(movie.id)}"` : '';
      cards.push(`<div class="stats-insight"${link}><span>${esc(title)}</span><b>${esc(value)}</b><small>${esc(note)}</small></div>`);
    };
    if (genres[0]) add('看得最多的类型',genres[0].name,`${genres[0].count} 部不同作品`);
    if (bestGenre) add('平均分最高的类型', bestGenre.name, `${bestGenre.count} 部有评分作品 · 平均 ${bestGenre.score.toFixed(1)} 分`);
    if (high) add('单次最高分',high.movie.info.title,`${high.score.toFixed(1)} 分${high.date ? ' · '+high.date : ''}`,high.movie);
    if (repeat) add('重看最多',repeat.movie.info.title,`共看 ${repeat.count} 次 · 重看 ${repeat.count-1} 次`,repeat.movie);
    if (change) add('重看评分变化最大',change.movie.info.title,
      `${change.first.score.toFixed(1)} → ${change.last.score.toFixed(1)} 分 · ${change.first.date} 至 ${change.last.date}`,change.movie);
    if (gap) add('评分分歧最大',gap.movie.info.title,
      `个人平均 ${gap.score.toFixed(1)} · TMDb ${gap.publicValue.toFixed(1)}（已取得评分 ${a.compared} 部）`,gap.movie);
    els.statsInsights.innerHTML = cards.join('');
    $('statsHighlights').hidden = !cards.length;
  }
  function cachedScore(movie) {
    const current = window.CineversePublicScoreService?.state(movie);
    return current?.kind === 'success' ? current.score : null;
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
    const scope = String(statsState.year), all = scope === 'all', rows = statsRows(scope);
    const empty = !rows.length, hasAny = !!watchEntries().length;
    $('statsEmpty').hidden = !empty;
    $('statsEmptyTitle').textContent = hasAny ? `${scope} 年没有记录` : '记下第一次观看，就能回顾你的观影经历。';
    $('statsShowAll').hidden = !hasAny;
    els.statsYear.hidden = !hasAny;
    $('statsSummary').hidden = $('statsMore').hidden = els.statsCopySummary.hidden = empty;
    const layout = document.querySelector('#statsView .stats-layout');
    layout.hidden = empty;
    if (empty) {
      els.statsSummaryCopy.replaceChildren();
      els.statsMonthlyChart.replaceChildren();
      els.statsTopFilms.replaceChildren();
      return;
    }
    const a = analyze(rows, cachedScore);
    const { movies, sessions, ratings, average:avg } = a;
    const hasDates = sessions.some(x=>dated(x.watch.date));
    els.statsMonthlyChart.closest('.stats-card').hidden = !hasDates;
    els.statsRatingDonut.closest('.stats-side').hidden = !ratings.length;
    layout.classList.toggle('single-chart', !hasDates || !ratings.length);
    els.statsFilmCount.textContent = `${movies.length} 部`;
    els.statsMovieCount.textContent = `${movies.filter(m => m.mediaType === 'movie').length} 部`;
    els.statsTvCount.textContent = `${movies.filter(m => m.mediaType === 'tv').length} 部`;
    els.statsSessionCount.textContent = `${sessions.length} 次`;
    els.statsSeasonMarks.textContent = `${a.seasonMarks} 条`;
    els.statsTotalHours.textContent = a.counted ? [a.minutes >= 60 && Math.floor(a.minutes/60)+' 小时', a.minutes%60 && a.minutes%60+' 分钟'].filter(Boolean).join(' ') : '—';
    els.statsTotalHoursNote.textContent = a.counted || a.missing
      ? `已统计 ${a.counted} 次${a.missing ? ` · ${a.missing} 次缺片长` : ''}` : '';
    els.statsAvgRating.textContent = avg != null ? `${avg.toFixed(1)} 分` : '—';
    els.statsNinePlus.textContent = `${a.nine} 部`;
    els.statsRewatch.textContent = `${a.rewatch} 次`;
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
    els.statsRatedCount.textContent = `${ratings.length} 次评分`;
    els.statsRatingLegend.innerHTML = bins
      .map(
        (b, i) =>
          `<div class="donut-legend-row"><i class="donut-dot" style="background:${b.color}"></i><span>${b.label}</span><b>${counts[i]} 次</b></div>`
      )
      .join('');
    $('statsSummary').classList.toggle(
      'long-values',
      [...$('statsSummary').querySelectorAll('b')].some(
        b => b.textContent.length > (b.id === 'statsTotalHours' ? 9 : 5)
      )
    );
    renderInsights(a);
    els.statsPreferenceNote.textContent = '按不同作品计数，含分季标记';
    els.statsTopTitle.textContent = all ? '历史高分影视' : '年度高分影视';
    els.statsTopNote.textContent = '同一作品按所选时段的平均分排名';
    els.statsSummaryTitle.textContent = all ? '历史影视摘要' : '年度影视摘要';
    renderRankList(els.statsDirectors, a.directors);
    renderRankList(els.statsCountries, a.countries);
    renderRankList(els.statsGenres, a.genres);
    renderRankList(els.statsTags, a.tags);
    $('statsRanks').hidden = ![a.directors,a.countries,a.genres,a.tags].some(rows=>rows.length);
    const top = a.top.slice(0, 5);
    els.statsTopFilms.closest('.stats-card').hidden = !top.length;
    els.statsSummaryCopy.closest('.stats-card').classList.toggle('full', !top.length);
    els.statsTopFilms.innerHTML = top.length
      ? top
          .map(
            (x, i) =>
              `<div class="stats-film-row" role="link" tabindex="0" data-open-detail="${escAttr(x.movie.id)}"><div class="rank">${i + 1}</div><div><b>${esc(x.movie.info.title)}</b><span>${x.movie.info.year || '年份未知'} · ${esc((x.movie.info.directors || [])[0] || (x.movie.mediaType === 'tv' ? '主创未知' : '导演未知'))}${x.ratings.length > 1 ? ' · ' + x.ratings.length + ' 次评分' : ''}</span></div><strong>平均 ${x.score.toFixed(1)} 分</strong></div>`
          )
          .join('')
      : `<div class="stats-empty">${all ? '历史记录中' : '这一年'}还没有实际观看评分记录</div>`;
    els.statsSummaryCopy.innerHTML = `<b>${all ? '全部历史' : scope + ' 年'} · 你的影视星图</b><br>${esc(statsSummaryText(scope, a))}`;
  }

  function bind() {
    // Only refresh this comparison for a visible report. Never fetch a whole library here.
    let scoreTimer;
    window.addEventListener('cineverse:score-updated', () => {
      if ($('statsView').classList.contains('hidden')) return;
      clearTimeout(scoreTimer);
      scoreTimer = setTimeout(() => {
        if ($('statsView').classList.contains('hidden')) return;
        const rows = statsRows(String(statsState.year));
        if (rows.length) renderInsights(analyze(rows, cachedScore));
      },180);
    });
    $('statsRecord').addEventListener('click', openQuickWatchPicker);
    $('statsShowAll').addEventListener('click', () => {
      statsState.year = 'all';
      renderStatsPage();
    });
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
        text = statsSummaryText(scope, analyze(rows));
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
