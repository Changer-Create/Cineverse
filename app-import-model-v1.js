// Build a proposed library in isolation. Never touch live movies during preview.
(() => {
  'use strict';
  const { normalizeMovie, restore } = window.CineverseState;
  const { splitList, uid } = window.CineverseCoreUtils;
  const number = (raw, min, max, label, integer = true) => {
    const n = Number(raw);
    if (!Number.isFinite(n) || (integer && !Number.isSafeInteger(n)) || n < min || n > max)
      throw new Error(`${label}无效`);
    return n;
  };
  const csvRows = text => {
    const rows = window.CineverseDoubanImport.parseCsvRows(text.replace(/^\ufeff/, ''));
    const header = (rows.shift() || []).map(x => x.trim());
    if (!header.includes('title') || header.some(k=>!k) || new Set(header).size !== header.length)
      throw new Error('请使用包含 title 片名列且列名不重复的 CSV 文件');
    return rows.filter(row => row.some(cell => cell.trim())).map((row, i) => {
      if (row.length !== header.length) throw new Error(`第 ${i+2} 行列数与表头不符`);
      const supplied = Object.fromEntries(header.map((key,j)=>[key,row[j].trim()]).filter(([,v])=>v !== ''));
      const title = supplied.title;
      if (!title) throw new Error(`第 ${i+2} 行缺少片名`);
      const info = { title }, personal = {};
      for (const k of ['originalTitle','releaseDate','lastAirDate','tvStatus','posterUrl','overview','doubanId'])
        if (supplied[k]) info[k] = supplied[k];
      for (const k of ['genres','countries','directors']) if (supplied[k]) info[k] = splitList(supplied[k]);
      if (supplied.year) info.year = number(supplied.year, 1, 9999, '年份');
      for (const k of ['numberOfSeasons','numberOfEpisodes','runtime','tmdbId'])
        if (supplied[k]) info[k] = number(supplied[k], k === 'tmdbId' ? 1 : 0, Number.MAX_SAFE_INTEGER, k);
      if (supplied.tags) personal.tags = splitList(supplied.tags);
      if (supplied.shortReview) personal.shortReview = supplied.shortReview;
      if (supplied.rating) personal.rating = number(supplied.rating,0,10,'评分',false);
      if (supplied.favorite) {
        if (!/^(1|0|true|false)$/i.test(supplied.favorite)) throw new Error('星标应为 1 或 0');
        personal.favorite = /^(1|true)$/i.test(supplied.favorite);
      }
      if (supplied.want) {
        if (!/^(1|0|true|false)$/i.test(supplied.want)) throw new Error('想看应为 1 或 0');
        personal.want = /^(1|true)$/i.test(supplied.want);
      }
      if (supplied.status) {
        if (!['want','watched','watching','paused','dropped','follow','unwatched'].includes(supplied.status))
          throw new Error('无法识别观看状态');
        personal.status = supplied.status === 'follow' ? 'want' : supplied.status;
      }
      if (supplied.mediaType && !['movie','tv','unknown'].includes(supplied.mediaType)) throw new Error('无法识别影视类型');
      return { mediaType:supplied.mediaType, info, personal };
    });
  };

  // Check nested values before anything reaches live storage or a renderer.
  const object = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const string = v => typeof v === 'string';
  const optional = (v, check) => v == null || check(v);
  const textFields = (v, fields) => fields.every(k => optional(v[k], string));
  const arrayOf = (v, check) => optional(v, a => Array.isArray(a) && a.every(check));
  const list = v => string(v) || arrayOf(v, string);
  const numeric = v => typeof v === 'number' ? Number.isFinite(v) : string(v) && /^\d+(\.\d+)?$/.test(v);
  const positiveId = v => numeric(v) && Number.isSafeInteger(Number(v)) && Number(v) > 0;
  const score = v => v == null || v === '' || (numeric(v) && Number(v) <= 10 && Number(v) >= 0);
  const date = v => v == null || v === '' || (string(v) && /^\d{4}-\d{2}-\d{2}$/.test(v)
    && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v));
  const month = v => string(v) && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
  const identifiers = v => ['genres','directors','countries'].every(k => list(v[k])) &&
    [v.year, v.runtime, v.numberOfSeasons, v.numberOfEpisodes].every(n =>
      n == null || n === '' || (numeric(n) && Number.isSafeInteger(+n) && +n >= 0)) &&
    (v.tmdbId == null || v.tmdbId === '' || positiveId(v.tmdbId)) &&
    (v.doubanId == null || string(v.doubanId) || positiveId(v.doubanId));
  function validMovie(m) {
    if (!object(m) || !optional(m.id, v => string(v) && v.trim()) || !optional(m.info, object) ||
        !optional(m.personal,object) || !optional(m.external,object) || !optional(m.radar,object)) return false;
    const info = m.info || m, personal = m.personal || {};
    if (!string(info.title) || !info.title.trim() || !identifiers(info) ||
        !textFields(info,['originalTitle','releaseDate','firstAirDate','lastAirDate','tvStatus','posterUrl','overview']) ||
        !textFields(m,['createdAt','updatedAt','mediaType']) || !textFields(personal,['status','shortReview']) ||
        !score(personal.rating) || !list(personal.tags) ||
        !['favorite','want'].every(k => optional(personal[k], v => typeof v === 'boolean')) ||
        !optional(personal.progress,p => object(p) && [p.season,p.episode].every(n=>optional(n,positiveId)))) return false;
    return arrayOf(m.watchHistory,w => object(w) && score(w.rating) && date(w.date) &&
        textFields(w,['venue','note','sourceTitle'])) &&
      arrayOf(m.plans,p => month(p) || (object(p) && month(p.month) && date(p.plannedDate) && optional(p.status,string))) &&
      arrayOf(m.external?.doubanSeasons,object);
  }
  function validateBackup(raw) {
    if (raw?.schemaVersion != null && Number(raw.schemaVersion) !== 2) throw new Error('暂不支持该备份版本');
    const candidate = raw?.state ?? raw;
    if (!object(candidate) || !Array.isArray(candidate.movies)) throw new Error('缺少影视库列表');
    const invalid = candidate.movies.findIndex(m => !validMovie(m));
    if (invalid >= 0) throw new Error(`第 ${invalid+1} 部影片的资料、观看记录或计划格式不正确`);
    const home = candidate.home ?? {}, center = candidate.tmdbMatchCenter ?? {}, settings = candidate.settings ?? {};
    if (!object(home) || !arrayOf(home.featured,string) || !arrayOf(home.radar,r =>
        object(r) && string(r.title) && identifiers(r) &&
        textFields(r,['releaseDate','discoveredAt','posterUrl','source','reason','overview'])))
      throw new Error('首页或雷达记录格式不正确');
    if (!object(settings) || !textFields(settings,['profileName','profileRole','profileAvatarDataUrl','themePreset',
      'wallpaperDataUrl','tmdbLanguage','accentColor','starDensity','doubanMode'])) throw new Error('个人设置格式不正确');
    if (!object(center) || !arrayOf(center.resumeIds,string) || !arrayOf(center.rows,r => object(r) &&
        string(r.movieId) && textFields(r,['reason','status']) && arrayOf(r.candidates,c => object(c) && positiveId(c.id) &&
          textFields(c,['title','name','poster_path','original_title','original_name','release_date','first_air_date','media_type']))))
      throw new Error('待处理的资料补全任务格式不正确');
    const next = restore(candidate);
    if (new Set(next.movies.map(m=>m.id)).size !== next.movies.length) throw new Error('备份含有重复影片编号');
    window.CineversePlan.normalizePlans(next.movies);
    return next;
  }

  function compare(movies, incoming) {
    const { info, mediaType } = incoming;
    const id = incoming.id && movies.find(m=>m.id===incoming.id);
    const exact = movies.filter(m => (info.doubanId && String(m.info.doubanId) === String(info.doubanId)) ||
      (info.tmdbId && m.mediaType === mediaType && Number(m.info.tmdbId) === Number(info.tmdbId)));
    const title = movies.filter(m=>m.info.title.trim().toLowerCase()===info.title.trim().toLowerCase() &&
      (!info.year || !m.info.year || Number(info.year)===Number(m.info.year)) &&
      (!mediaType || mediaType==='unknown' || m.mediaType==='unknown' || mediaType===m.mediaType));
    const choices = exact.length ? exact : title;
    const match = id || choices[0];
    if (!match) return {};
    const conflict = choices.length > 1 || (id && (id.info.title !== info.title || (choices.length && !choices.includes(id)))) ||
      (!id && !exact.length && (!info.year || !match.info.year)) ||
      (info.doubanId && match.info.doubanId && String(info.doubanId)!==String(match.info.doubanId)) ||
      (info.tmdbId && match.info.tmdbId && Number(info.tmdbId)!==Number(match.info.tmdbId)) ||
      (mediaType && mediaType!=='unknown' && match.mediaType!=='unknown' && mediaType!==match.mediaType);
    return { match, conflict };
  }

  function propose(existing, entries, csv = false) {
    if (!entries.length) throw new Error('没有可导入的影片');
    const movies = structuredClone(existing), added = [], changed = [], skipped = [], conflicts = [];
    for (const incoming of entries) {
      const { match, conflict } = compare(movies, incoming);
      const name = incoming.info.title;
      if (conflict) { conflicts.push(name); continue; }
      if (!match) {
        const movie = csv ? normalizeMovie({ ...incoming, id:uid(), mediaType:incoming.mediaType || 'movie' }) : structuredClone(incoming);
        movies.push(movie);
        added.push(movie.id);
        continue;
      }
      if (!csv) { skipped.push(name); continue; }
      const { info } = incoming;
      const personal = { ...incoming.personal };
      const next = structuredClone(match);
      const type = incoming.mediaType && incoming.mediaType !== 'unknown' ? incoming.mediaType : next.mediaType;
      window.CineverseDomain.setTmdbAssociation(next, type, info.tmdbId ?? next.info.tmdbId);
      Object.assign(next.info, info);
      if (type === 'tv' && info.releaseDate) next.info.firstAirDate = info.releaseDate;
      if (personal.status === 'want') {
        personal.want ??= true;
        if (next.watchHistory.length || ['watching','watched'].includes(next.personal.status)) delete personal.status;
      }
      if (next.watchHistory.length && personal.status === 'unwatched') delete personal.status;
      Object.assign(next.personal, personal);
      if (JSON.stringify(next) === JSON.stringify(match)) { skipped.push(name); continue; }
      next.updatedAt = new Date().toISOString();
      Object.assign(match, next);
      changed.push(next.id);
    }
    return { movies, added, changed, skipped, conflicts };
  }

  function proposeTitles(existing, rows, cleanTitle) {
    const movies = structuredClone(existing), added = [], skipped = [], conflicts = [];
    for (const row of rows) {
      const names = [row.title, row.originalTitle].filter(Boolean).map(cleanTitle);
      const matches = movies.filter(m => [m.info.title, m.info.originalTitle].filter(Boolean)
        .some(title => names.includes(cleanTitle(title))));
      if (matches.length) {
        (matches.length > 1 ? conflicts : skipped).push(row.title);
        continue;
      }
      const m = normalizeMovie({ id:uid(), mediaType:'unknown', info:row, personal:{status:'want',want:true} });
      added.push(m.id);
      movies.push(m);
    }
    return { movies, added, changed:[], skipped, conflicts };
  }

  function proposeDouban(existing, entries, syncDates) {
    const movies = structuredClone(existing), added = [], changed = [], skipped = [], conflicts = [];
    const clean = title => window.CineverseDoubanImport.cleanTitle(title).toLowerCase();
    for (const e of entries) {
      const id = String(e.doubanId || '');
      const exact = id ? movies.filter(m => String(m.info.doubanId || '') === id ||
        (m.external?.doubanSeasons || []).some(x => String(x.id) === id)) : [];
      const byTitle = exact.length ? [] : movies.filter(m => clean(m.info.title) === clean(e.title) &&
        (!e.year || !m.info.year || Number(e.year) === Number(m.info.year)));
      let m = exact[0] || byTitle[0];
      if (exact.length > 1 || byTitle.length > 1 || (!exact.length && m && (
          (id && m.info.doubanId && id !== String(m.info.doubanId)) ||
          ((!m.info.year || !e.year) && !m.external?.douban && !m.info.doubanId)))) {
        conflicts.push(e.title);
        continue;
      }
      if (m && (m.external?.doubanSeasons || []).some(x => id && String(x.id) === id)) {
        skipped.push(e.title);
        continue;
      }
      const created = !m;
      if (!m) {
        m = normalizeMovie({id:uid(), mediaType:'unknown', info:{ title:e.title },
          personal:{status:'unwatched', want:false}, watchHistory:[], plans:[]});
        movies.push(m);
      }
      const before = JSON.stringify(m);
      if (id && !m.info.doubanId) m.info.doubanId = id;
      if (e.originalTitle && !m.info.originalTitle) m.info.originalTitle = e.originalTitle;
      if (e.year && !m.info.year) m.info.year = Number(e.year);
      if (e.tags?.length) m.personal.tags = [...new Set([...(m.personal.tags || []), ...e.tags])];
      if (e.comment && !m.personal.shortReview) m.personal.shortReview = e.comment;
      if (e.rating != null && m.personal.rating == null) m.personal.rating = Number(e.rating);
      if (e.status === 'watched') {
        if (!['watching','paused','dropped'].includes(m.personal.status)) m.personal.status = 'watched';
        const d = String(e.date || '').match(/((?:19|20)\d{2})[-\/.年](\d{1,2})[-\/.月](\d{1,2})/);
        const date = d && syncDates ? `${d[1]}-${d[2].padStart(2,'0')}-${d[3].padStart(2,'0')}` : null;
        const valid = date && !isNaN(Date.parse(date)) && new Date(date).toISOString().startsWith(date);
        if (valid && !m.watchHistory.some(w => w.date === date)) {
          const watch = { date, rating:e.rating ?? null, note:e.comment || '', venue:'豆瓣导入' };
          m.watchHistory.push(watch);
          window.CineversePlan.syncCompletions(m, watch);
        }
      } else if (e.status === 'want') {
        m.personal.want = true;
        if (m.personal.status === 'unwatched') m.personal.status = 'want';
      }
      m.external ||= {};
      m.external.douban = { ...m.external.douban, id:m.info.doubanId || null, status:e.status };
      if (!created && before === JSON.stringify(m)) { skipped.push(e.title); continue; }
      m.updatedAt = m.external.douban.lastImportedAt = new Date().toISOString();
      if (created) added.push(m.id);
      else if (!added.includes(m.id) && !changed.includes(m.id)) changed.push(m.id);
    }
    return { movies, added, changed, skipped, conflicts };
  }

  window.CineverseImport = Object.freeze({ csvRows, validateBackup, propose, proposeTitles, proposeDouban });
})();
