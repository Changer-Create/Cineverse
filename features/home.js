// Homepage feed, monthly summary and random pick.
'use strict';
CineverseFeatures.home = function createHome(
  {
    getState,
    commit,
    toastMsg,
    $,
    elements,
    CURRENT_MONTH,
    NOW_YEAR,
    planEntries,
    watchEntries
  },
  { weeklyRadar, findMovieForRadar, showRecent, openDetail, scores }
) {
  const { publicScoreFor, publicDisplay, refreshPublicScore } = scores;
  const { esc, escAttr, localToday } = window.CineverseCoreUtils;
  const { uniq, mediaTypeLabel, isSeasonSourceWatch, getPlan } = window.CineverseDomain;
  const { monthLabel } = window.CineversePlan;
  const Domain = window.CineverseDomain;
  const els = elements(
    'yearWatched',
    'wantCount',
    'planCount',
    'planDone',
    'totalCount',
    'planTopDone',
    'planTopAll',
    'planPercent',
    'planBar',
    'yearCompareNote',
    'homeHeroYear',
    'homePlanMonthLabel',
    'batchPlan',
    'radarGrid',
    'recentGrid',
    'planList',
    'watchTonight',
    'reroll',
    'randomPoster',
    'randomTitle',
    'randomMeta',
    'randomQuote',
    'recentSeeAll'
  );

  function metrics() {
    return Domain.metrics(getState(), { year: NOW_YEAR, month: CURRENT_MONTH });
  }
  function renderMetrics() {
    const m = metrics();
    els.yearWatched.textContent = m.yearWatched;
    els.wantCount.textContent = m.want;
    els.planCount.textContent = m.plans;
    els.planDone.textContent = m.done;
    els.totalCount.textContent = m.total;
    const pct = m.plans ? Math.round((m.done / m.plans) * 100) : 0;
    els.planTopDone.textContent = m.done;
    els.planTopAll.textContent = m.plans;
    els.planPercent.textContent = pct + '%';
    els.planBar.style.width = pct + '%';
    if (els.yearCompareNote) {
      const delta = m.yearWatched - m.prevYearWatched;
      els.yearCompareNote.textContent = m.prevYearWatched
        ? `较去年 ${delta >= 0 ? '+' : ''}${delta}`
        : m.yearWatched
          ? '去年暂无记录'
          : '今年还没有观看记录';
    }
    if (els.homeHeroYear) els.homeHeroYear.textContent = NOW_YEAR;
    if (els.homePlanMonthLabel) els.homePlanMonthLabel.textContent = monthLabel(CURRENT_MONTH);
    if (els.batchPlan) els.batchPlan.textContent = `加入 ${monthLabel(CURRENT_MONTH)}`;
  }
  function renderRadar() {
    els.radarGrid.innerHTML = '';
    const rows = weeklyRadar().slice(0, 4);
    rows.forEach((m, i) => {
      const el = document.createElement('article');
      el.className = 'movie-card';
      const collected = findMovieForRadar(m),
        posterUrl = m.posterUrl || collected?.info?.posterUrl || '',
        publicScore = collected ? publicScoreFor(collected) : null,
        displayScore = collected ? publicScore : m.public;
      const art = posterUrl
        ? `<img src="${escAttr(posterUrl)}" alt="${escAttr(m.title)} 海报" loading="lazy">`
        : `<div class="poster-art"><span>${esc(m.title)}</span></div>`;
      const id = escAttr(m.id);
      const link = collected ? `data-open-detail="${escAttr(collected.id)}"` : `data-radar-preview-id="${id}"`;
      const button = Domain.wantsMovie(collected) ? `<button ${link}>查看详情</button>`
        : `<button data-fav-radar="${id}">加入想看</button>`;
      el.innerHTML = `<div class="poster p${i % 4 + 1}" role="link" tabindex="0" aria-label="查看《${escAttr(m.title)}》" ${link}>${art}<span class="badge focus">${esc(m.badge)}</span></div>
        <div class="movie-body"><div class="movie-name">${esc(m.title)}</div>
        <div class="movie-meta">${esc([m.releaseDate || m.year, ...m.genres.slice(0,2)].filter(Boolean).join(' · '))}</div>
        <div class="scores"><span class="score-public" title="${escAttr(collected ? publicDisplay(collected).title : '发现时的评分')}">${collected ? '公众口碑 ' + esc(publicDisplay(collected).text) : displayScore != null ? '★ ' + Number(displayScore).toFixed(1) : '暂无公众评分'}</span></div>
        <div class="movie-actions">${button}<button data-plan-radar="${id}">${collected && Domain.editablePlan(collected, CURRENT_MONTH) ? '调整计划' : '加入计划'}</button></div></div>`;
      els.radarGrid.appendChild(el);
      if (collected) refreshPublicScore(collected, renderRadar);
    });
  }
  function renderRecent() {
    els.recentGrid.innerHTML = '';
    const rows = watchEntries()
      .sort((a, b) => String(b.watch.date || '').localeCompare(String(a.watch.date || '')) || b.index - a.index)
      .slice(0, 4);
    if (!rows.length) {
      els.recentGrid.innerHTML =
        '<div class="home-radar-empty"><div><b>还没有真实观看记录</b>记录第一次观看后，这里会显示最近的作品、日期与评分。</div></div>';
      return;
    }
    rows.forEach(({ movie, watch }) => {
      const el = document.createElement('article');
      el.className = 'recent';
      el.setAttribute('role', 'button');
      el.tabIndex = 0;
      el.dataset.openDetail = movie.id;
      el.style.cursor = 'pointer';
      const d = !watch.date ? '日期不详' : String(watch.date).startsWith(String(NOW_YEAR))
        ? String(watch.date).slice(5).replace('-', '月') + '日' : watch.date,
        season = isSeasonSourceWatch(movie, watch) ? `第 ${watch.sourceSeason} 季` : '';
      const info = movie.info || {},
        posterUrl = String(info.posterUrl || '').trim(),
        director = (info.directors || [])[0] || (movie.mediaType === 'tv' ? '主创待补全' : '导演待补全'),
        genres = (info.genres || []).slice(0, 2).join(' / ') || mediaTypeLabel(movie);
      el.innerHTML = `<div class="mini-poster${posterUrl ? ' has-image' : ''}">${posterUrl ? `<img src="${escAttr(posterUrl)}" alt="${escAttr(info.title)} 海报" loading="lazy">` : `<span>✦</span>`}</div><div class="recent-identity"><div class="t">${esc(info.title)}</div><div class="recent-creator"><span>导演 ${esc(director)}</span><span>类型 ${esc(season || genres)}</span></div></div><div class="recent-metric recent-time"><span>观看时间</span><strong>${esc(d)}</strong></div><div class="recent-metric recent-personal"><span>我的评分</span><strong>${watch.rating != null ? '★ ' + Number(watch.rating).toFixed(1) : '未评分'}</strong></div><div class="recent-metric recent-public"><span>公众口碑</span><strong title="${escAttr(publicDisplay(movie).title)}">${esc(publicDisplay(movie).text)}</strong></div>`;
      els.recentGrid.appendChild(el);
      refreshPublicScore(movie, renderRecent);
    });
  }
  function renderPlan() {
    const toggle = $('homePlanToggle');
    const expanded = toggle.getAttribute('aria-expanded') === 'true';
    const { rows, total } = window.CineverseHomePlan.visibleEntries(
      planEntries(CURRENT_MONTH),
      localToday(),
      expanded
    );
    const canExpand = total > window.CineverseHomePlan.PREVIEW_COUNT;
    toggle.classList.toggle('hidden', !canExpand);
    if (!canExpand) toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = expanded ? '收起清单' : `查看全部 ${total} 项`;
    els.planList.innerHTML = rows.length
      ? rows
          .map(({ movie, plan }) => {
            const date = plan.plannedDate ? plan.plannedDate.slice(5) : '待定';
            const done = plan.status === 'completed';
            return `<button type="button" class="plan-row" data-open-detail="${escAttr(movie.id)}"><span>${esc(movie.info.title)}</span><span class="date">${esc(date)}</span><span class="status ${done ? 'done' : 'wait'}">${window.CineversePlan.statusText(plan.status)}</span></button>`;
          })
          .join('')
      : '<div class="plan-row"><span>本月还没有观影计划</span></div>';
  }
  const homeRandomState = { movieId: null, recentIds: [] };
  function randomCandidates() {
    const all = (getState().movies || []).filter(
        m => window.CineverseDetail.wantsMovie(m) && m.info?.title
      ),
      ids = Array.isArray(getState().home?.featured) ? getState().home.featured : [],
      featured = ids.map(id => all.find(m => m.id === id)).filter(Boolean);
    return featured.length ? featured : all;
  }
  function pickRandomMovie(forceNew = false) {
    const list = randomCandidates();
    if (!list.length) {
      homeRandomState.movieId = null;
      return null;
    }
    let current = list.find(m => m.id === homeRandomState.movieId);
    if (current && !forceNew) return current;
    let pool = list.filter(m => m.id !== homeRandomState.movieId && !homeRandomState.recentIds.includes(m.id));
    if (!pool.length) pool = list.filter(m => m.id !== homeRandomState.movieId);
    if (!pool.length) pool = list;
    const next = pool[Math.floor(Math.random() * pool.length)];
    if (next) {
      if (homeRandomState.movieId)
        homeRandomState.recentIds = [homeRandomState.movieId, ...homeRandomState.recentIds].slice(0, 6);
      homeRandomState.movieId = next.id;
    }
    return next || null;
  }
  function renderRandom(forceNew = false) {
    const m = pickRandomMovie(forceNew);
    els.watchTonight.closest('.random-actions')?.classList.toggle('hidden', !m);
    els.reroll.classList.toggle('hidden', !m);
    els.watchTonight.classList.toggle('hidden', !m);
    if (!m) {
      delete els.randomPoster.dataset.openDetail;
      for (const key of ['role','tabindex','title']) els.randomPoster.removeAttribute(key);
      els.randomPoster.classList.remove('has-image','detail-poster-link');
      els.randomPoster.innerHTML = '';
      els.randomTitle.textContent = '想看片单还是空的';
      els.randomMeta.textContent = '先收藏几部想看的电影';
      els.randomQuote.textContent = '有了真实的“想看”记录后，星星会从中随机抽取一部。';
      $('randomDirector').textContent = '—';
      $('randomGenres').textContent = '—';
      $('randomPublicScore').textContent = '—';
      $('randomRuntime').textContent = '—';
      els.watchTonight.disabled = true;
      els.reroll.disabled = true;
      return;
    }
    els.watchTonight.disabled = false;
    els.reroll.disabled = randomCandidates().length < 2;
    const i = m.info || {};
    els.randomPoster.dataset.openDetail = m.id;
    els.randomPoster.setAttribute('role','link');
    els.randomPoster.tabIndex = 0;
    els.randomPoster.title = `查看《${i.title}》详情`;
    els.randomPoster.classList.add('detail-poster-link');
    els.randomPoster.classList.toggle('has-image', Boolean(i.posterUrl));
    els.randomPoster.innerHTML = i.posterUrl
      ? `<img src="${escAttr(i.posterUrl)}" alt="${escAttr(i.title)} 海报">`
      : '';
    els.randomTitle.textContent = i.title || '未命名电影';
    const meta = [];
    if (i.originalTitle && i.originalTitle !== i.title) meta.push(i.originalTitle);
    if (i.year) meta.push(i.year);
    if ((i.genres || []).length) meta.push((i.genres || []).slice(0, 2).join(' / '));
    if (i.runtime) meta.push(`${i.runtime} 分钟`);
    els.randomMeta.textContent = meta.join(' · ') || '资料待补全';
    const copy = (i.overview || '').trim();
    const tags = [...(i.genres || []), ...(m.personal?.tags || [])].filter(Boolean);
    $('randomDirector').textContent =
      (i.directors || []).slice(0, 2).join(' / ') || (m.mediaType === 'tv' ? '主创待补全' : '导演待补全');
    $('randomGenres').textContent = (i.genres || []).slice(0, 2).join(' / ') || mediaTypeLabel(m);
    $('randomPublicScore').textContent = publicDisplay(m).text;
    $('randomPublicScore').title = publicDisplay(m).title;
    $('randomRuntime').textContent = i.runtime ? `${i.runtime} 分钟` : '—';
    els.randomQuote.textContent = copy
      ? copy.length > 180
        ? copy.slice(0, 180) + '…'
        : copy
      : tags.length
        ? `关键词：${uniq(tags).slice(0, 5).join(' · ')}`
        : '来自你的真实想看片单。';
    refreshPublicScore(m, renderRandom);
  }
  function updateHomeSections(hasMonth) {
    const home = $('homeView');
    const hour = new Date().getHours();
    $('homeGreeting').textContent = hour < 6 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
    const empty = !getState().movies.length;
    $('statsRow').hidden = empty;
    $('welcomePaths').hidden = !empty;
    home.classList.toggle('welcome', empty);
    const sections = [
      ['#watched', Boolean(els.recentGrid.querySelector('.recent'))],
      ['.random-panel', Boolean(homeRandomState.movieId)],
      ['#radar', Boolean(els.radarGrid.querySelector('.movie-card'))],
      ['#plan', planEntries(CURRENT_MONTH).length > 0],
      ['.insight', hasMonth]
    ];
    for (const [selector, visible] of sections) home.querySelector(selector).hidden = !visible;
    for (const row of home.querySelectorAll('.home-top-grid,.home-triple')) {
      const visible = [...row.children].filter(n => !n.hidden).length;
      row.hidden = !visible;
      row.dataset.panels = String(visible);
    }
    home.classList.toggle('compact-home', sections.some(([,visible]) => !visible));
  }
  function bind() {
    $('firstMovie').addEventListener('click', () => {
      $('globalSearch').focus();
      $('globalSearch').scrollIntoView({block:'nearest'});
    });
    $('homePlanToggle').addEventListener('click', event => {
      const toggle = event.currentTarget;
      toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
      renderPlan();
      if (toggle.getBoundingClientRect().top < 0) $('plan').scrollIntoView({ block: 'start' });
    });
    els.reroll.addEventListener('click', () => {
      renderRandom(true);
      toastMsg('星星从你的想看片单里换了一部 ✦');
    });
    els.recentSeeAll.addEventListener('click', showRecent);
    els.watchTonight.addEventListener('click', () => {
      const m = (getState().movies || []).find(x => x.id === homeRandomState.movieId);
      if (!m) {
        toastMsg('想看片单里暂时没有可选择的电影');
        return;
      }
      m.plans = m.plans || [];
      let p = getPlan(m, CURRENT_MONTH);
      if (!p) {
        const future = m.plans.filter(row => row.month > CURRENT_MONTH && row.status === 'planned')
          .sort((a, b) => a.month.localeCompare(b.month))[0];
        if (future) window.CineversePlan.reschedule(m, future, localToday());
        else m.plans.push({ month: CURRENT_MONTH, status: 'planned', plannedDate: localToday() });
      } else {
        window.CineversePlan.reschedule(m, p, localToday());
        p.status = 'planned';
        delete p.completedByWatch;
      }
      m.updatedAt = new Date().toISOString();
      commit();
      toastMsg(`今晚就看《${m.info.title}》 ✦`);
      openDetail(m.id);
    });
  }
  return Object.freeze({
    bind,
    render() {
      renderMetrics();
      renderRadar();
      renderRecent();
      renderPlan();
      renderRandom();
      const month = watchEntries().filter(({movie,watch}) => !isSeasonSourceWatch(movie,watch) &&
        String(watch.date || '').startsWith(CURRENT_MONTH));
      window.CineverseMonthInsight.render(month);
      updateHomeSections(month.length > 0);
    }
  });
};
