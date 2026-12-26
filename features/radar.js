// Radar catalog, recommendations and external detail collection.
'use strict';
CineverseFeatures.radar = function createRadar(
  { getState, commit, setView, toastMsg, elements, CURRENT_MONTH, isCurrentWeek },
  { openDetail, prepareAction, tmdb }
) {
  const { uid, splitList, esc, escAttr, localToday } = window.CineverseCoreUtils;
  const { normalizeMovie } = window.CineverseState;
  const { isWatched, radarMatchesMovie:radarMatchesLibraryMovie } = window.CineverseDomain;
  const els = elements(
    'radarKeyword',
    'radarSort', 'radarCounts', 'radarPageGrid', 'radarEmpty',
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
    const day = String(r?.releaseDate || '').trim();
    const releaseDate = /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) &&
      new Date(day).toISOString().startsWith(day) ? day : '';
    // The regional upcoming feed can include re-releases with an old original date.
    const pool = ['即将上映','近期上映','已上映','上映信息','上映日期未知'].includes(r?.pool)
      ? (!releaseDate ? '上映日期未知' : releaseDate > localToday() ? '即将上映' : '已上映')
      : String(r?.pool || '');
    return {
      ...r,
      id: String(r?.id || 'radar-' + uid()),
      title,
      year: r?.year ? Number(r.year) : null,
      releaseDate,
      meta: r?.meta || [r?.year, r?.runtime ? `${r.runtime} 分钟` : null].filter(Boolean).join(' · '),
      public: Number(r?.public ?? r?.publicReputation) > 0 && Number(r?.public ?? r?.publicReputation) <= 10
        ? Number(r.public ?? r.publicReputation) : null,
      localId:r?.localId, votes:Number(r?.votes) || null,
      originalTitle:String(r?.originalTitle || ''), overview:String(r?.overview || '').trim(),
      pool, generated:Boolean(r?.generated), manual:Boolean(r?.manual),
      badge: r?.manual ? r.source : pool === 'want' ? '想看片单' : pool || r?.source || '电影雷达',
      kind:'focus',
      poster: /^p[1-9]$/.test(r?.poster) ? r.poster : 'p' + ((index % 4) + 1),
      posterUrl: String(r?.posterUrl || ''),
      category: r?.category || 'week',
      reason: !r?.manual && /^(TMDb 自动雷达|这部电影值得继续观察|来自你的想看片单)/.test(r?.reason || '') ? '' : String(r?.reason || '').trim(),
      discoveredAt: String(r?.discoveredAt || localToday()),
      source: r?.source || '电影雷达',
      ignored: Boolean(r?.ignored),
      runtime: r?.runtime ? Number(r.runtime) : null,
      directors: Array.isArray(r?.directors) ? r.directors.filter(x=>typeof x === 'string') : splitList(r?.directors),
      countries: Array.isArray(r?.countries) ? r.countries.filter(x=>typeof x === 'string') : splitList(r?.countries),
      genres: Array.isArray(r?.genres) ? r.genres.filter(x=>typeof x === 'string') : splitList(r?.genres),
      tmdbId: Number.isSafeInteger(Number(r?.tmdbId)) && r.tmdbId > 0 ? Number(r.tmdbId) : null
    };
  }
  function radarItems() {
    return (getState().home?.radar || [])
      .filter(r => !String(r?.id || '').startsWith('radar-demo-'))
      .map(normalizeRadarItem);
  }
  function findMovieForRadar(r) {
    const movies = getState().movies;
    if (!r.localId && r.tmdbId) {
      const match = movies.find(m => m.mediaType === 'movie' && Number(m.info.tmdbId) === Number(r.tmdbId));
      if (match) return match;
    }
    const matches = movies.filter(m => radarMatchesLibraryMovie(r,m));
    return matches.length === 1 ? matches[0] : null;
  }
  function radarAlreadyWatched(r) {
    return getState().movies.some(m => isWatched(m) && radarMatchesLibraryMovie(r,m));
  }
  function collectRadarItem(r, { plan = false } = {}) {
    const m = findMovieForRadar(r);
    return collectExternalDetail({
      localId:m?.id, type:'movie', title:r.title, originalTitle:r.originalTitle, year:r.year,
      releaseDate:r.releaseDate, creators:r.directors, countries:r.countries, runtime:r.runtime,
      genres:r.genres, posterUrl:r.posterUrl, overview:r.overview, tmdbId:r.tmdbId, source:'radar',
      sourceName:r.source, discoveredAt:r.discoveredAt, publicScore:r.public, reason:r.reason
    }, plan ? 'plan' : 'want', {stay:true});
  }
  function collectExternalDetail(model, action = 'want', options = {}) {
    const existing = (getState().movies || []).find(
      m => model.localId ? m.id === model.localId : Number(model.tmdbId) && Number(m.info?.tmdbId) === Number(model.tmdbId) && m.mediaType === model.type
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
          numberOfSeasons:model.numberOfSeasons, numberOfEpisodes:model.numberOfEpisodes,
          lastAirDate:model.lastAirDate, tvStatus:model.tvStatus,
          directors: model.creators,
          countries: model.countries,
          runtime: model.runtime,
          genres: model.genres,
          posterUrl: model.posterUrl,
          overview: model.overview,
          tmdbId: model.tmdbId
        },
        personal: {
          status: 'unwatched', want:false,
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
                reason: model.reason,
                source: model.sourceName || '电影雷达',
                ignored: false
              }
            : { discovered: false, ignored: false },
        createdAt: now,
        updatedAt: now
      });
    if (model.localId && !existing) return;
    if (['watch','plan'].includes(action)) {
      prepareAction(m, action, { ...options, afterCommit:() => {
        if (!existing && m.info.tmdbId) window.CineverseRadarMetadata?.fill(m.id, tmdb);
      }});
      return;
    }
    if (!existing) getState().movies.push(m);
    window.CineverseDetail.setWanted(m, options.wanted !== false);
    options.onCommit?.();
    commit();
    if (!options.stay) openDetail(m.id);
    if (!existing && m.info.tmdbId) window.CineverseRadarMetadata?.fill(m.id, tmdb);
    toastMsg(`《${m.info.title}》${options.wanted === false ? '已取消想看' : '已加入想看'}`);
    return m;
  }
  function affinity(item, favorites) {
    if (!item.genres.length) return '';
    for (const movie of favorites) {
      if (radarMatchesLibraryMovie(item, movie)) continue;
      const common = item.genres.filter(x => movie.info.genres.includes(x));
      if (common.length) return `与${movie.personal.favorite ? '你星标的' : '你评过高分的'}《${movie.info.title}》同属${common.join('、')}。`;
    }
    return '';
  }
  function wantedItems(all) {
    return getState().movies.filter(m => m.mediaType !== 'tv' && window.CineverseDomain.wantsMovie(m))
      .map(m => {
        const record = all.find(r=>r.localId===m.id) || all.find(r=>radarMatchesLibraryMovie(r,m));
        if (record) return { ...record, localId:m.id, ignored:record.ignored || m.radar?.ignored };
        return normalizeRadarItem({
          ...m.info, id:'local-'+m.id, localId:m.id, source:'想看片单', pool:'want',
          discoveredAt:String(m.createdAt || m.updatedAt || '').slice(0,10),
          public:window.CineverseDomain.publicScore(m), ignored:m.radar?.ignored
        });
      }).filter(r=>!r.ignored);
  }
  function available(r) {
    return !r.ignored && !radarAlreadyWatched(r) &&
      (r.pool !== 'want' || window.CineverseDomain.wantsMovie(findMovieForRadar(r)));
  }
  function weekly() {
    return radarItems().filter(r => isCurrentWeek(r.discoveredAt) && available(r));
  }
  function renderRadarPage() {
    const all = radarItems(), today = localToday(), yearAgo = new Date(today);
    yearAgo.setUTCDate(yearAgo.getUTCDate() - 365);
    const cutoff = yearAgo.toISOString().slice(0,10);
    const favorites = getState().movies.filter(m=>m.mediaType === 'movie' && (m.personal.favorite || m.personal.rating >= 8))
      .sort((a,b)=>Number(b.personal.rating)-Number(a.personal.rating));
    const active = all.filter(available);
    const week = active.filter(r=>isCurrentWeek(r.discoveredAt));
    const current = new Map();
    for (const r of [...active].sort((a,b)=>String(b.discoveredAt).localeCompare(String(a.discoveredAt)))) {
      const key = r.tmdbId ? 'tmdb:'+r.tmdbId : r.title+'-'+r.year;
      if (!current.has(key)) current.set(key, r);
    }
    const unique = [...current.values()];
    const reasons = new Map(unique.map(r=>[r.id,affinity(r,favorites)]));
    const tabs = {
      week, popular:week.filter(r=>['本周热门','热门'].includes(r.pool) || /本周趋势|热门/.test(r.meta)),
      upcoming:unique.filter(r=>r.releaseDate > today),
      high:unique.filter(r=>r.public >= 8 && r.releaseDate >= cutoff && r.releaseDate <= today),
      want:wantedItems(all), similar:unique.filter(r=>reasons.get(r.id)), history:all
    };
    const tab = radarState.tab;
    const q = els.radarKeyword.value.trim().toLowerCase(), sort = els.radarSort.value;
    const rows = tabs[tab].filter(r=>!q || [r.title,r.originalTitle,r.source,r.reason,...r.genres].join(' ').toLowerCase().includes(q));
    rows.sort((a,b)=>sort === 'publicDesc' ? (b.public || 0) - (a.public || 0) :
      sort === 'releaseAsc' ? String(a.releaseDate || '9999').localeCompare(String(b.releaseDate || '9999')) :
      String(b.discoveredAt).localeCompare(String(a.discoveredAt)));
    radarState.rows = rows;
    document.querySelectorAll('[data-radar-tab]').forEach(button=>{
      const selected = button.dataset.radarTab === tab;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed',String(selected));
    });
    const explanation = { high:'近 365 天上映，评分达到 8.0', similar:'与星标或个人评分达到 8 分的电影有相同类型',
      history:'保留已忽略、已看过的影片和往期记录', want:'来自影视库中标记为想看的电影' };
    const counts = explanation[tab] ? [explanation[tab], `共 ${rows.length} 部`] :
      q ? [`找到 ${rows.length} 部`] : [`本周发现 ${week.length} 部`, `即将上映 ${tabs.upcoming.length} 部`, `想看 ${tabs.want.length} 部`];
    els.radarCounts.replaceChildren(...counts.map(text => {
      const part = document.createElement('span');
      part.textContent = text;
      return part;
    }));
    els.radarPageGrid.replaceChildren();
    const empties = { week:'点击“更新本周片单”，查看热门与即将上映的电影。', popular:'暂时没有本周热门影片。',
      upcoming:'当前片单没有尚未上映的电影。', high:'暂无近一年上映、评分达到 8.0 的电影。',
      want:'把感兴趣的电影加入想看，就能在这里找到它们。', similar:'给喜欢的电影打 8 分以上或点亮星标，类型相同的影片会出现在这里。',
      history:'还没有雷达记录。' };
    els.radarEmpty.textContent = q ? '没有符合搜索条件的影片。' : empties[tab];
    els.radarEmpty.classList.toggle('hidden', Boolean(rows.length));
    els.radarPageGrid.hidden = !rows.length;
    for (const r of rows) {
      const m = findMovieForRadar(r), planned = m && window.CineverseDomain.editablePlan(m, CURRENT_MONTH), id = escAttr(r.id);
      const card = document.createElement('article');
      card.className = 'radar-result-card' + (r.ignored ? ' ignored' : '');
      const art = r.posterUrl ? `<img src="${escAttr(r.posterUrl)}" alt="${escAttr(r.title)} 海报" loading="lazy">`
        : `<div class="poster-name">${esc(r.title)}</div>`;
      const source = r.manual ? r.source : r.pool === 'want' ? '想看片单' :
        r.generated ? `TMDb · ${r.pool}` : r.source;
      const reason = (tab === 'similar' && reasons.get(r.id)) || r.reason || reasons.get(r.id) || '';
      const overview = r.overview || m?.info?.overview || '';
      const wanted = window.CineverseDomain.wantsMovie(m);
      const score = r.public != null ? `<span class="radar-rating">★ ${r.public.toFixed(1)}${r.votes ? ` · ${r.votes} 票` : ''}</span>` : '';
      const action = wanted ? `<button data-open-detail="${escAttr(m.id)}">查看详情</button>` : `<button data-radar-collect="${id}">加入想看</button>`;
      card.innerHTML = `<div class="radar-result-poster" role="link" tabindex="0" aria-label="查看《${escAttr(r.title)}》" ${m ? `data-open-detail="${escAttr(m.id)}"` : `data-radar-preview-id="${id}"`}>${art}</div>
        <div class="radar-result-body">
          <div class="radar-result-title">${esc(r.title)}</div>
          <div class="radar-result-meta">${esc([r.ignored && '已忽略', source].filter(Boolean).join(' · '))}${r.releaseDate || r.year ? ` <span>${esc(r.releaseDate || r.year)}</span>` : ''}</div>
          <div class="radar-result-meta">${esc(r.genres.slice(0,3).join(' / '))} ${score}</div>
          ${reason ? `<p class="discovery-reason">${esc(reason)}</p>` : ''}
          ${overview && overview !== reason ? `<details class="radar-more"><summary>剧情简介</summary><p class="radar-overview">${esc(overview)}</p></details>` : ''}
          <div class="radar-card-actions">${action}<button data-radar-plan="${id}">${planned?'调整计划':'加入计划'}</button>
          <button class="wide muted" data-radar-ignore="${id}">${r.ignored ? '恢复显示' : '忽略'}</button></div>
        </div>`;
      els.radarPageGrid.appendChild(card);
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
    const parsedIncoming = arr.filter(r => typeof r?.title === 'string').map((r,i)=>normalizeRadarItem({
      ...r, id:uid(), generated:false, manual:true, pool:'', localId:null, source:String(r.source || '手动导入')
    }, i)).filter(r => r.title),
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
        x => x.tmdbId && r.tmdbId ? Number(x.tmdbId) === Number(r.tmdbId) : x.title === r.title && (!r.year || !x.year || Number(x.year) === Number(r.year))
      );
      if (idx >= 0) list[idx] = { ...list[idx], ...r, id: list[idx].id };
      else list.push(r);
    }
    getState().home.radar = list;
    radarState.tab = 'history';
    els.radarKeyword.value = '';
    els.radarImportDialog.close();
    els.radarImportText.value = '';
    commit();
    toastMsg(
      `已导入 ${incoming.length} 条电影雷达${skippedWatched ? ` · 已排除 ${skippedWatched} 部看过电影` : ''}`
    );
  }

  function bind(onClick) {
    onClick('[data-fav-radar]', button => {
      const item = radarItems().find(r=>r.id === button.dataset.favRadar);
      if (item) collectRadarItem(item);
    });
    onClick('[data-plan-radar]', button => {
      const item = radarItems().find(r=>r.id === button.dataset.planRadar);
      if (item) collectRadarItem(item, {plan:true});
    });
    onClick('[data-radar-tab]', radarTab => {
      radarState.tab = radarTab.dataset.radarTab;
      renderRadarPage();
    });
    const displayed = id => radarState.rows?.find(r=>String(r.id)===id);
    onClick('[data-radar-collect]', btn => {
      const item = displayed(btn.dataset.radarCollect);
      if (item) collectRadarItem(item);
    });
    onClick('[data-radar-plan]', btn => {
      const item = displayed(btn.dataset.radarPlan);
      if (item) collectRadarItem(item, {plan:true});
    });
    onClick('[data-radar-ignore]', btn => {
      const item = displayed(btn.dataset.radarIgnore);
      if (!item) return;
      const list = radarItems();
      let row = list.find(r=>r.id === item.id);
      if (!row) { row = {...item}; list.push(row); }
      row.ignored = !row.ignored;
      getState().home.radar = list;
      const m = findMovieForRadar(row);
      if (m?.radar) m.radar.ignored = row.ignored;
      commit();
      toastMsg(row.ignored ? '已忽略，可在全部记录中恢复' : '已恢复显示');
    });
    [els.radarKeyword, els.radarSort].forEach(el =>
      el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', renderRadarPage)
    );
    window.addEventListener('cineverse:radar-generated', () => {
      radarState.tab = 'week';
      els.radarKeyword.value = '';
      renderRadarPage();
    });
    els.radarImportBtn.addEventListener('click', () => els.radarImportDialog.showModal());
    els.radarGoLibrary.addEventListener('click', () => setView('library'));
    els.radarImportClose.addEventListener('click', () => els.radarImportDialog.close());
    els.radarImportCancel.addEventListener('click', () => els.radarImportDialog.close());
    els.radarImportForm.addEventListener('submit', e => {
      e.preventDefault();
      importRadarJSON();
    });
  }
  return Object.freeze({ bind, render: renderRadarPage, weekly, radarItems, findMovieForRadar, collectExternalDetail });
};
