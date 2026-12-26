// Import and export full backups, CSV files and Douban history.
'use strict';
CineverseFeatures.imports = function createImports(
  { getState, save, commit, toastMsg, elements },
  { restoreBackup, showImportedLibrary, runBatchTmdbCompletion }
) {
  const { uid, splitList, esc, localToday, csvEscape } = window.CineverseCoreUtils;
  const { normalizeMovie, backup: backupState } = window.CineverseState;
  const {
    parseCsvRows: parseCsv,
    cleanTitle: doubanCleanTitle,
    parseFile: parseDoubanFile
  } = window.CineverseDoubanImport;
  const els = elements(
    'settingsDoubanFiles',
    'settingsDoubanFileList',
    'settingsDoubanStatus',
    'settingsDoubanMode',
    'settingsDoubanImport',
    'settingsDoubanAutoTmdb',
    'settingsDoubanSyncWatchDate',
    'settingsExportJson',
    'settingsExportCsv',
    'settingsImportJson',
    'settingsImportCsv',
    'settingsDoubanClear',
    'settingsDoubanDrop'
  );

  function downloadText(filename, text, type = 'text/plain;charset=utf-8') {
    const blob = new Blob([text], { type }),
      url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  }
  function exportFullBackup() {
    const payload = backupState(getState());
    downloadText(
      `影视收藏夹V2_完整备份_${localToday()}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    toastMsg('完整 JSON 备份已导出（不含 TMDb Key）');
  }
  function exportMoviesCsv() {
    const head = [
      'mediaType',
      'title',
      'originalTitle',
      'year',
      'releaseDate',
      'lastAirDate',
      'numberOfSeasons',
      'numberOfEpisodes',
      'tvStatus',
      'directors',
      'countries',
      'runtime',
      'genres',
      'posterUrl',
      'status',
      'rating',
      'tags',
      'shortReview',
      'favorite',
      'tmdbId',
      'doubanId'
    ];
    const rows = (getState().movies || []).map(m =>
      [
        m.mediaType,
        m.info.title,
        m.info.originalTitle,
        m.info.year,
        m.info.releaseDate,
        m.info.lastAirDate,
        m.info.numberOfSeasons,
        m.info.numberOfEpisodes,
        m.info.tvStatus,
        (m.info.directors || []).join(' / '),
        (m.info.countries || []).join(' / '),
        m.info.runtime,
        (m.info.genres || []).join(' / '),
        m.info.posterUrl,
        m.personal.status,
        m.personal.rating,
        (m.personal.tags || []).join(' / '),
        m.personal.shortReview,
        m.personal.favorite ? '1' : '0',
        m.info.tmdbId,
        m.info.doubanId
      ]
        .map(csvEscape)
        .join(',')
    );
    downloadText(
      `影视收藏夹V2_影视库_${localToday()}.csv`,
      '\ufeff' + [head.join(','), ...rows].join('\r\n'),
      'text/csv;charset=utf-8'
    );
    toastMsg('影视库 CSV 已导出');
  }
  function importMoviesCsvText(text) {
    const rows = parseCsv(text.replace(/^\ufeff/, ''));
    if (rows.length < 2) throw new Error('CSV 没有数据');
    const header = rows[0].map(x => x.trim()),
      idx = k => header.indexOf(k),
      get = (r, k) => (idx(k) >= 0 ? r[idx(k)] : '');
    let count = 0;
    for (const r of rows.slice(1)) {
      const title = get(r, 'title')?.trim();
      if (!title) continue;
      const year = get(r, 'year') ? Number(get(r, 'year')) : null,
        type = ['movie', 'tv', 'unknown'].includes(get(r, 'mediaType')) ? get(r, 'mediaType') : 'movie',
        existing = getState().movies.find(
          m => m.info.title === title && (!year || !m.info.year || Number(m.info.year) === year)
        ),
        data = normalizeMovie({
          id: existing?.id || uid(),
          mediaType: type,
          info: {
            title,
            originalTitle: get(r, 'originalTitle') || '',
            year,
            releaseDate: get(r, 'releaseDate') || '',
            firstAirDate: type === 'tv' ? get(r, 'releaseDate') || '' : '',
            lastAirDate: get(r, 'lastAirDate') || '',
            numberOfSeasons: get(r, 'numberOfSeasons') !== '' ? Number(get(r, 'numberOfSeasons')) : null,
            numberOfEpisodes: get(r, 'numberOfEpisodes') !== '' ? Number(get(r, 'numberOfEpisodes')) : null,
            tvStatus: get(r, 'tvStatus') || '',
            directors: splitList(get(r, 'directors')),
            countries: splitList(get(r, 'countries')),
            runtime: get(r, 'runtime') ? Number(get(r, 'runtime')) : null,
            genres: splitList(get(r, 'genres')),
            posterUrl: get(r, 'posterUrl') || '',
            overview: existing?.info?.overview || '',
            tmdbId: get(r, 'tmdbId') || existing?.info?.tmdbId || null,
            doubanId: get(r, 'doubanId') || existing?.info?.doubanId || null
          },
          personal: {
            status: get(r, 'status') || existing?.personal?.status || 'want',
            rating:
              get(r, 'rating') !== '' && get(r, 'rating') != null
                ? Number(get(r, 'rating'))
                : (existing?.personal?.rating ?? null),
            tags: splitList(get(r, 'tags')),
            shortReview: get(r, 'shortReview') || '',
            favorite: ['1', 'true', 'TRUE'].includes(get(r, 'favorite'))
          },
          watchHistory: existing?.watchHistory || [],
          plans: existing?.plans || [],
          radar: existing?.radar || { discovered: false, ignored: false }
        });
      if (existing) {
        const pos = getState().movies.indexOf(existing);
        getState().movies[pos] = data;
      } else getState().movies.push(data);
      count++;
    }
    commit();
    return count;
  }
  async function importBackupFile(file) {
    const parsed = JSON.parse(await file.text());
    restoreBackup(parsed?.state || parsed);
    toastMsg(`已完整恢复 ${getState().movies.length} 部影视作品与匹配中心状态`);
  }
  function findDoubanExisting(e) {
    if (e.doubanId) {
      const byId = getState().movies.find(
        m =>
          String(m.info?.doubanId || '') === String(e.doubanId) ||
          (m.external?.doubanSeasons || []).some(x => String(x.id || '') === String(e.doubanId))
      );
      if (byId) return byId;
    }
    const key = doubanCleanTitle(e.title).toLowerCase();
    return (
      getState().movies.find(
        m =>
          doubanCleanTitle(m.info?.title).toLowerCase() === key &&
          (!e.year || !m.info?.year || Number(m.info.year) === Number(e.year))
      ) || null
    );
  }
  function mergeDoubanEntry(e) {
    let m = findDoubanExisting(e),
      created = false;
    if (!m) {
      m = normalizeMovie({
        id: uid(),
        mediaType: 'unknown',
        info: { title: e.title, originalTitle: e.originalTitle || '', year: e.year, doubanId: e.doubanId },
        personal: {
          status: e.status === 'watched' ? 'watched' : 'want',
          rating: e.rating,
          tags: e.tags || [],
          shortReview: e.comment || '',
          favorite: false
        },
        watchHistory: [],
        plans: [],
        radar: { discovered: false, ignored: false },
        external: {}
      });
      getState().movies.push(m);
      created = true;
    } else {
      if (e.doubanId && !m.info.doubanId) m.info.doubanId = e.doubanId;
      if (!m.info.tmdbId && m.external?.douban) m.mediaType = 'unknown';
      if (e.originalTitle && !m.info.originalTitle) m.info.originalTitle = e.originalTitle;
      if (e.year && !m.info.year) m.info.year = e.year;
      if (e.tags?.length) m.personal.tags = [...new Set([...(m.personal.tags || []), ...e.tags])];
      if (e.comment && !m.personal.shortReview) m.personal.shortReview = e.comment;
      if (e.rating != null) m.personal.rating = e.rating;
      if (e.status === 'watched') m.personal.status = 'watched';
      else if (m.personal.status !== 'watched') m.personal.status = 'want';
    }
    if (getState().settings.doubanSyncWatchDate !== false && e.status === 'watched' && e.date) {
      const d = String(e.date).match(/((?:19|20)\d{2})[-\/.年](\d{1,2})[-\/.月](\d{1,2})/);
      const date = d
        ? `${d[1]}-${String(d[2]).padStart(2, '0')}-${String(d[3]).padStart(2, '0')}`
        : String(e.date).slice(0, 10);
      if (date && !m.watchHistory.some(w => w.date === date && String(w.venue || '').includes('豆瓣'))) {
        m.watchHistory.push({ date, rating: e.rating ?? null, note: e.comment || '', venue: '豆瓣导入' });
      }
    }
    m.external = m.external || {};
    m.external.douban = {
      id: e.doubanId || m.info.doubanId || null,
      lastImportedAt: new Date().toISOString(),
      status: e.status
    };
    m.updatedAt = new Date().toISOString();
    return created ? 'created' : 'updated';
  }
  function renderDoubanFiles() {
    const fs = [...(els.settingsDoubanFiles?.files || [])];
    els.settingsDoubanFileList.innerHTML = fs
      .map(
        f =>
          `<div class="douban-file"><span>${esc(f.name)}</span><em>${(f.size / 1024).toFixed(1)} KB</em></div>`
      )
      .join('');
    els.settingsDoubanStatus.className = 'douban-status';
    els.settingsDoubanStatus.textContent = fs.length
      ? `已选择 ${fs.length} 个文件，正在预览可识别条目…`
      : '请选择文件后开始导入。';
  }
  async function previewDoubanFiles() {
    const files = [...(els.settingsDoubanFiles?.files || [])];
    if (!files.length) return;
    const mode = els.settingsDoubanMode.value || 'auto';
    let total = 0,
      samples = [],
      failed = [];
    for (const f of files) {
      try {
        const text = await f.text(),
          rows = parseDoubanFile(f.name, text, mode);
        total += rows.length;
        samples.push(
          ...rows.slice(0, 3).map(x => (x.originalTitle ? `${x.title} / ${x.originalTitle}` : x.title))
        );
        if (!rows.length) failed.push(f.name);
      } catch {
        failed.push(f.name);
      }
    }
    els.settingsDoubanStatus.className = 'douban-status ' + (total ? 'ok' : 'bad');
    els.settingsDoubanStatus.textContent = total
      ? `预览成功：共识别 ${total} 条影视。${samples.length ? `\n示例：${[...new Set(samples)].slice(0, 6).join('、')}` : ''}${failed.length ? `\n另有 ${failed.length} 个文件暂未识别。` : ''}`
      : `没有识别到影视条目。请确认保存的是豆瓣“想看 / 看过”列表页；若仍失败，可以把 HTML 文件发给我针对实际结构修复。`;
  }
  async function importDoubanFiles() {
    const files = [...(els.settingsDoubanFiles?.files || [])];
    if (!files.length) {
      els.settingsDoubanStatus.className = 'douban-status bad';
      els.settingsDoubanStatus.textContent = '请先选择至少一个 HTML / CSV / JSON 文件。';
      return;
    }
    const btn = els.settingsDoubanImport;
    btn.disabled = true;
    const mode = els.settingsDoubanMode.value || 'auto';
    let parsed = 0,
      created = 0,
      updated = 0,
      watchTimesSynced = 0,
      failed = [];
    els.settingsDoubanStatus.className = 'douban-status';
    els.settingsDoubanStatus.textContent = `正在解析 ${files.length} 个文件…`;
    try {
      for (const f of files) {
        try {
          const text = await f.text(),
            rows = parseDoubanFile(f.name, text, mode);
          if (!rows.length) throw new Error('没有识别到影视条目');
          for (const e of rows) {
            const before = findDoubanExisting(e);
            const beforeCount = before?.watchHistory?.length || 0;
            const r = mergeDoubanEntry(e);
            const after = findDoubanExisting(e);
            const afterCount = after?.watchHistory?.length || 0;
            if (afterCount > beforeCount) watchTimesSynced += afterCount - beforeCount;
            parsed++;
            if (r === 'created') created++;
            else updated++;
          }
        } catch (err) {
          failed.push(`${f.name}：${err.message || '解析失败'}`);
        }
      }
      if (!parsed) {
        els.settingsDoubanStatus.className = 'douban-status bad';
        els.settingsDoubanStatus.textContent = `导入失败：没有识别到任何影视条目。${failed.length ? `\n${failed.join('\n')}` : ''}`;
        return;
      }
      getState().settings.doubanMode = mode;
      getState().settings.doubanAutoTmdb = els.settingsDoubanAutoTmdb.classList.contains('on');
      getState().settings.doubanSyncWatchDate = els.settingsDoubanSyncWatchDate.classList.contains('on');
      getState().settings.doubanLastImport = new Date().toISOString();
      getState().settings.doubanLastCount = parsed;
      commit();
      const summary = `豆瓣导入完成：识别 ${parsed} 条 · 新增 ${created} 部 · 更新 ${updated} 部 · 同步观看时间 ${watchTimesSynced} 条`;
      els.settingsDoubanStatus.className = 'douban-status ' + (failed.length ? '' : 'ok');
      els.settingsDoubanStatus.textContent =
        summary + (failed.length ? `\n失败 ${failed.length} 个文件：\n${failed.join('\n')}` : '');
      showImportedLibrary();
      toastMsg(`${summary}，已同步到影视库`);
      if (getState().settings.doubanAutoTmdb) {
        setTimeout(() => runBatchTmdbCompletion(true), 500);
      }
    } finally {
      btn.disabled = false;
    }
  }

  function bind() {
    els.settingsExportJson.addEventListener('click', exportFullBackup);
    els.settingsExportCsv.addEventListener('click', exportMoviesCsv);
    els.settingsImportJson.addEventListener('change', async () => {
      const f = els.settingsImportJson.files?.[0];
      if (!f) return;
      try {
        await importBackupFile(f);
      } catch (err) {
        toastMsg('恢复失败：' + (err.message || '文件格式异常'));
      }
      els.settingsImportJson.value = '';
    });
    els.settingsImportCsv.addEventListener('change', async () => {
      const f = els.settingsImportCsv.files?.[0];
      if (!f) return;
      try {
        const n = importMoviesCsvText(await f.text());
        toastMsg(`已导入/更新 ${n} 部影视作品`);
      } catch (err) {
        toastMsg('CSV 导入失败：' + (err.message || '格式异常'));
      }
      els.settingsImportCsv.value = '';
    });
    els.settingsDoubanFiles.addEventListener('change', async () => {
      renderDoubanFiles();
      await previewDoubanFiles();
    });
    els.settingsDoubanMode.addEventListener('change', async () => {
      getState().settings.doubanMode = els.settingsDoubanMode.value;
      save();
      await previewDoubanFiles();
    });
    els.settingsDoubanAutoTmdb.addEventListener('click', () => {
      els.settingsDoubanAutoTmdb.classList.toggle('on');
      getState().settings.doubanAutoTmdb = els.settingsDoubanAutoTmdb.classList.contains('on');
      save();
    });
    els.settingsDoubanSyncWatchDate.addEventListener('click', () => {
      els.settingsDoubanSyncWatchDate.classList.toggle('on');
      getState().settings.doubanSyncWatchDate = els.settingsDoubanSyncWatchDate.classList.contains('on');
      save();
    });
    els.settingsDoubanImport.addEventListener('click', importDoubanFiles);
    els.settingsDoubanClear.addEventListener('click', () => {
      els.settingsDoubanFiles.value = '';
      renderDoubanFiles();
    });
    ['dragenter', 'dragover'].forEach(t =>
      els.settingsDoubanDrop.addEventListener(t, e => {
        e.preventDefault();
        els.settingsDoubanDrop.classList.add('drag');
      })
    );
    ['dragleave', 'drop'].forEach(t =>
      els.settingsDoubanDrop.addEventListener(t, e => {
        e.preventDefault();
        els.settingsDoubanDrop.classList.remove('drag');
      })
    );
    els.settingsDoubanDrop.addEventListener('drop', async e => {
      try {
        const dt = new DataTransfer();
        [...(e.dataTransfer?.files || [])].forEach(f => dt.items.add(f));
        els.settingsDoubanFiles.files = dt.files;
        renderDoubanFiles();
        await previewDoubanFiles();
      } catch {
        toastMsg('当前浏览器不支持拖放赋值，请点击选择文件');
      }
    });
  }
  return Object.freeze({ bind });
};
