// Add titles in bulk, with optional automatic matching.
'use strict';
CineverseFeatures.bulk = function createBulk(
  { getState, save, commit, setView, toastMsg, elements },
  { tmdb, queue }
) {
  const { upsertMatchRow, removeMatchRow } = queue;
  const {
    tmdbCredential,
    collapseTvSeriesForMovie,
    fetchTmdbBundle,
    applyTmdbBundleToMovie,
    matchBatchTmdbMovie
  } = tmdb;
  const { uid } = window.CineverseCoreUtils;
  const { normalizeMovie } = window.CineverseState;
  const { cleanTitle: cleanTmdbTitle } = window.CineverseTmdbMatch;
  const { parseTitlePair: doubanParseTitlePair } = window.CineverseDoubanImport;
  const els = elements(
    'bulkAddTitlesText',
    'bulkAddTitlesOnly',
    'bulkAddTitlesMatch',
    'bulkAddTitlesCancel',
    'bulkAddTitlesClose',
    'bulkAddTitlesStatus',
    'bulkAddTitlesDialog',
    'bulkAddTitlesBtn'
  );

  function normalizeBulkTitleLine(line) {
    let v = String(line || '').trim();
    v = v.replace(/^\s*(?:(?:[-*•]+)|(?:\d+[.、)）])|(?:[（(]\d+[）)]))\s*/, '').trim();
    v = v.replace(/^《(.+)》$/, '$1').trim();
    return v;
  }
  function parseBulkTitles(raw) {
    const seen = new Set(),
      rows = [];
    for (const line of String(raw || '').split(/\r?\n/)) {
      const clean = normalizeBulkTitleLine(line);
      if (!clean) continue;
      const pair = doubanParseTitlePair(clean),
        title = String(pair.title || '').trim(),
        originalTitle = String(pair.originalTitle || '').trim();
      if (!title) continue;
      const key = cleanTmdbTitle(originalTitle || title);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      rows.push({ title, originalTitle });
    }
    return rows;
  }
  function bulkTitleExisting(row) {
    const t = cleanTmdbTitle(row.title),
      o = cleanTmdbTitle(row.originalTitle);
    return (
      (getState().movies || []).find(m => {
        const mt = cleanTmdbTitle(m.info?.title),
          mo = cleanTmdbTitle(m.info?.originalTitle);
        return (t && (t === mt || t === mo)) || (o && (o === mt || o === mo));
      }) || null
    );
  }
  function makeBulkTitleMovie(row) {
    return normalizeMovie({
      id: uid(),
      mediaType: 'unknown',
      info: { title: row.title, originalTitle: row.originalTitle },
      personal: { status: 'want', rating: null, tags: [], shortReview: '', favorite: false },
      watchHistory: [],
      plans: [],
      radar: { discovered: false, ignored: false }
    });
  }
  function setBulkTitleBusy(busy) {
    els.bulkAddTitlesText.disabled = busy;
    els.bulkAddTitlesOnly.disabled = busy;
    els.bulkAddTitlesMatch.disabled = busy;
    els.bulkAddTitlesCancel.disabled = busy;
    els.bulkAddTitlesClose.disabled = busy;
  }
  function openBulkAddTitles() {
    els.bulkAddTitlesText.value = '';
    els.bulkAddTitlesStatus.className = 'tmdb-status';
    els.bulkAddTitlesStatus.textContent = '粘贴片名后即可批量匹配；不会使用年份或观看日期参与自动确认。';
    setBulkTitleBusy(false);
    els.bulkAddTitlesDialog.showModal();
    setTimeout(() => els.bulkAddTitlesText.focus(), 0);
  }
  function addBulkTitles() {
    const rows = parseBulkTitles(els.bulkAddTitlesText.value);
    if (!rows.length) {
      els.bulkAddTitlesStatus.className = 'tmdb-status bad';
      els.bulkAddTitlesStatus.textContent = '没有识别到片名，请按“每行一部”粘贴片单。';
      return;
    }
    let added = 0,
      skipped = 0;
    for (const row of rows) {
      if (bulkTitleExisting(row)) {
        skipped++;
        continue;
      }
      getState().movies.push(makeBulkTitleMovie(row));
      added++;
    }
    commit();
    els.bulkAddTitlesDialog.close();
    toastMsg(`批量添加完成：新增 ${added} 部${skipped ? ` · 跳过 ${skipped} 部已存在作品` : ''}`);
  }
  async function addBulkTitlesAutoMatch() {
    const rows = parseBulkTitles(els.bulkAddTitlesText.value);
    if (!rows.length) {
      els.bulkAddTitlesStatus.className = 'tmdb-status bad';
      els.bulkAddTitlesStatus.textContent = '没有识别到片名，请按“每行一部”粘贴片单。';
      return;
    }
    try {
      tmdbCredential();
    } catch (err) {
      els.bulkAddTitlesStatus.className = 'tmdb-status bad';
      els.bulkAddTitlesStatus.textContent = '请先在“设置 → TMDb”填写并保存 API Key / Token，再使用自动匹配。';
      return;
    }
    setBulkTitleBusy(true);
    let added = 0,
      skipped = 0,
      auto = 0,
      pending = 0,
      failed = 0;
    try {
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        els.bulkAddTitlesStatus.className = 'tmdb-status';
        els.bulkAddTitlesStatus.textContent = `正在匹配 ${i + 1}/${rows.length} · 《${row.title}》`;
        if (bulkTitleExisting(row)) {
          skipped++;
          continue;
        }
        const movie = makeBulkTitleMovie(row);
        try {
          const match = await matchBatchTmdbMovie(movie);
          if (match.auto) {
            const mt = match.auto.media_type || 'movie',
              existing = (getState().movies || []).find(
                m => m.mediaType === mt && Number(m.info?.tmdbId) === Number(match.auto.id)
              );
            if (existing) {
              skipped++;
              continue;
            }
            getState().movies.push(movie);
            const bundle = await fetchTmdbBundle(match.auto.id, mt);
            applyTmdbBundleToMovie(movie, bundle);
            if (bundle.mediaType === 'tv') collapseTvSeriesForMovie(movie, bundle);
            removeMatchRow(movie.id);
            added++;
            auto++;
          } else {
            getState().movies.push(movie);
            added++;
            if ((match.candidates || []).length) {
              upsertMatchRow({
                movieId: movie.id,
                status: 'pending',
                candidates: match.candidates,
                reason: match.reason || '存在多个候选，需要确认'
              });
              pending++;
            } else {
              upsertMatchRow({
                movieId: movie.id,
                status: 'noresult',
                candidates: [],
                reason: match.reason || 'TMDb 没有返回候选'
              });
              failed++;
            }
          }
        } catch (err) {
          getState().movies.push(movie);
          added++;
          failed++;
          upsertMatchRow({
            movieId: movie.id,
            status: 'failed',
            candidates: [],
            reason: `请求失败：${err.message}`
          });
        }
        if ((i + 1) % 2 === 0) save();
        await new Promise(r => setTimeout(r, 80));
      }
      commit();
      els.bulkAddTitlesStatus.className = 'tmdb-status good';
      els.bulkAddTitlesStatus.textContent = `完成：输入 ${rows.length} · 自动关联 ${auto} · 已存在 ${skipped} · 待确认 ${pending} · 未找到/失败 ${failed}`;
      toastMsg(
        `批量导入完成：自动关联 ${auto} 部${pending || failed ? ` · ${pending + failed} 部待处理` : ''}`
      );
      if (pending || failed) {
        setTimeout(() => {
          els.bulkAddTitlesDialog.close();
          setView('match');
        }, 450);
      } else setTimeout(() => els.bulkAddTitlesDialog.close(), 450);
    } finally {
      setBulkTitleBusy(false);
    }
  }

  function bind() {
    els.bulkAddTitlesBtn.addEventListener('click', openBulkAddTitles);
    els.bulkAddTitlesClose.addEventListener('click', () => els.bulkAddTitlesDialog.close());
    els.bulkAddTitlesCancel.addEventListener('click', () => els.bulkAddTitlesDialog.close());
    els.bulkAddTitlesOnly.addEventListener('click', addBulkTitles);
    els.bulkAddTitlesMatch.addEventListener('click', addBulkTitlesAutoMatch);
  }
  return Object.freeze({ bind });
};
