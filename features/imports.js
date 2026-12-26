// Import and export full backups, CSV files and Douban history.
'use strict';
CineverseFeatures.imports = function createImports(
  { getState, save, setView, toastMsg, $, elements },
  { restoreBackup, publishImport, startMatching, matchingBusy, matchesStorage }
) {
  const { esc, localToday, csvEscape } = window.CineverseCoreUtils;
  const { backup: backupState } = window.CineverseState;
  const {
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
      'want',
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
        window.CineverseDetail.wantsMovie(m) ? '1' : '0',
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
  const { csvRows, validateBackup, propose } = window.CineverseImport;
  let preview = null;
  let generation = 0;
  const stampOf = state => JSON.stringify(state);
  const stored = () => localStorage.getItem(window.CineverseState.keys.app);
  function beginReview({title, before, merge, replacement = null, source, auto = false, settings = {}, note = ''}) {
    preview = { before, disk:stored(), stamp:stampOf(before), merge, replacement, source, auto, settings, note };
    $('importReviewTitle').textContent = title;
    $('importMode').value = 'merge';
    review();
    $('importReview').showModal();
  }
  function previewTitles(rows, auto, cleanTitle) {
    const before = getState();
    beginReview({ title:'预览片名', before, source:'titles', auto,
      merge:window.CineverseImport.proposeTitles(before.movies, rows, cleanTitle) });
  }
  const totals = movies => `${movies.length} 部影视 · ${movies.reduce((n,m) => n+m.watchHistory.length,0)} 条观看 · ${movies.reduce((n,m) => n+m.plans.length,0)} 条计划`;
  function review() {
    if (!preview) return;
    const { before, replacement, merge, source, note, auto } = preview;
    const replace = replacement && $('importMode').value === 'restore';
    $('importModeField').hidden = !replacement;
    $('importSummary').textContent = `当前片库　${totals(before.movies)}`;
    $('importChanges').textContent = replace ? `恢复后　${totals(replacement.movies)}` :
      `新增 ${merge.added.length} 部 · 更新 ${merge.changed.length} 部 · 重复 ${merge.skipped.length} 部 · 冲突 ${merge.conflicts.length} 部`;
    $('importWarning').textContent = replace
      ? '请先下载并保存当前片库。替换会覆盖观看记录、计划、雷达和设置。已登录时也会同步到账号。'
      : source === 'csv' ? '只更新有值的列，保留已有观看记录和计划。新增影片会自动补全资料。'
      : source === 'douban' ? `保留已有短评与评分，只合并新资料。${note}${auto ? '导入后自动补全资料。' : ''}`
      : source === 'titles' ? `新影片将加入想看。${auto ? '导入后自动补全资料。' : ''}`
      : '只加入新影片及其观看记录和计划，已有影片和个人设置保持不变。';
    const ids = new Set([...merge.added,...merge.changed]);
    const samples = (replace ? replacement.movies : (merge.movies || []).filter(m=>ids.has(m.id)));
    $('importSamples').textContent = samples.slice(0, 5).map(m=>`《${m.info.title}》`).join(' ') + (samples.length>5 ? ' …' : '');
    const names = [...merge.conflicts.map(name=>name+'（信息冲突）'), ...merge.skipped];
    $('importConflicts').hidden = replace || !names.length;
    $('importConflicts').querySelector('p').textContent = names.join('、');
    preview.backupRequested = false;
    $('importBackup').hidden = !replace;
    $('importBackup').textContent = '下载当前片库备份';
    $('importConsentField').hidden = !replace;
    $('importConsent').disabled = true;
    $('importConsent').checked = false;
    $('importAccept').textContent = replace ? '替换片库' : '确认合并';
    $('importAccept').disabled = replace || !(merge.added.length+merge.changed.length);
    $('importError').textContent = '';
  }
  async function openReview(file, csv) {
    const before = getState(), stamp = stampOf(before), disk = stored(), token = ++generation;
    const text = await file.text();
    const replacement = csv ? null : validateBackup(JSON.parse(text.replace(/^\ufeff/, '')));
    const entries = csv ? csvRows(text) : replacement.movies;
    if (token !== generation || disk !== stored() || before !== getState() || stamp !== stampOf(before)) throw new Error('片库发生变化，请重新选择文件');
    const merge = entries.length ? propose(before.movies, entries, csv) :
      { added:[], changed:[], conflicts:[], skipped:[] };
    beginReview({ title:csv ? '预览 CSV 片单' : '检查备份', merge, replacement, before,
      source:csv ? 'csv' : 'backup', auto:csv });
  }
  function assertCurrent() {
    const { before, disk, stamp } = preview;
    if (!matchesStorage() || disk !== stored() || before !== getState() || stamp !== stampOf(before))
      throw new Error('片库已更新，请关闭预览、刷新页面后重新选择文件');
  }
  function requestBackup() {
    if (!preview?.replacement || $('importMode').value !== 'restore') return;
    try {
      assertCurrent();
      const text = JSON.stringify(backupState(preview.before));
      downloadText(`光影宇宙_替换前备份_${localToday()}_${Date.now()}.json`, text, 'application/json');
      // A browser may still cancel the download. Wait for the user to confirm it was saved.
      preview.backupRequested = true;
      $('importBackup').textContent = '重新下载备份';
      $('importConsent').disabled = false;
      $('importConsent').checked = false;
      $('importAccept').disabled = true;
      $('importError').textContent = '';
    } catch (err) {
      $('importError').textContent = `未能备份。${err.message}`;
    }
  }
  function acceptReview(event) {
    event.preventDefault();
    if (!preview || $('importAccept').disabled) return;
    const { replacement, merge, auto, source, settings } = preview;
    try {
      assertCurrent();
      const replace = replacement && $('importMode').value === 'restore';
      if (!replace && matchingBusy()) throw new Error('请先暂停当前的资料补全任务');
      if (replace) {
        if (!preview.backupRequested || !$('importConsent').checked) return;
        restoreBackup(replacement);
      } else {
        publishImport(merge.movies, settings, auto ? merge.added : []);
        if (source === 'douban') {
          els.settingsDoubanFiles.value = '';
          renderDoubanFiles();
        }
        if (source === 'titles') $('bulkAddTitlesText').value = '';
      }
      $('importReview').close();
      const outcome = replace ? `已恢复 ${totals(replacement.movies)}` : `新增 ${merge.added.length} 部，更新 ${merge.changed.length} 部，跳过 ${merge.skipped.length + merge.conflicts.length} 部。`;
      toastMsg(outcome);
      if (!replacement) {
        $('importResult').hidden = false;
        $('importResult').textContent = outcome;
        setView('match');
        if (auto && merge.added.length) startMatching(merge.added);
      }
    } catch (err) {
      $('importError').textContent = `未能导入。${err.message}`;
    }
  }
  function renderDoubanFiles() {
    parsedDouban = null;
    ++generation;
    els.settingsDoubanImport.disabled = true;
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
  let parsedDouban = null;
  async function previewDoubanFiles() {
    const token = ++generation;
    parsedDouban = null;
    els.settingsDoubanImport.disabled = true;
    const files = [...(els.settingsDoubanFiles?.files || [])];
    if (!files.length) return;
    const mode = els.settingsDoubanMode.value || 'auto';
    const entries = [], failed = [];
    for (const file of files) {
      if (token !== generation) return;
      try {
        const rows = parseDoubanFile(file.name, await file.text(), mode);
        if (!rows.length) failed.push(file.name);
        for (const row of rows) entries.push(row);
      } catch { failed.push(file.name); }
    }
    if (token !== generation) return;
    const note = failed.length ? `有 ${failed.length} 份文件未能识别，已跳过。` : '';
    parsedDouban = {entries, mode, note};
    els.settingsDoubanImport.disabled = !entries.length;
    els.settingsDoubanStatus.className = 'douban-status ' + (entries.length ? 'ok' : 'bad');
    els.settingsDoubanStatus.textContent = entries.length
      ? `识别到 ${entries.length} 条记录。${note}${entries.slice(0,3).map(x => x.title).join('、')}`
      : '没有识别到影片。请检查文件是否为豆瓣想看或看过列表。';
  }
  function importDoubanFiles() {
    if (!parsedDouban?.entries.length) return;
    const before = getState(), { entries, mode, note } = parsedDouban;
    const auto = els.settingsDoubanAutoTmdb.classList.contains('on');
    const sync = els.settingsDoubanSyncWatchDate.classList.contains('on');
    beginReview({title:'预览豆瓣片单', before, auto, note, source:'douban',
      merge:window.CineverseImport.proposeDouban(before.movies, entries, sync),
      settings:{ doubanMode:mode, doubanAutoTmdb:auto, doubanSyncWatchDate:sync,
        doubanLastImport:new Date().toISOString(), doubanLastCount:entries.length } });
  }
  function bind() {
    renderDoubanFiles();
    for (const button of [$('openCsv'), $('openDouban')]) button.addEventListener('click', () => {
      const csv = button.id === 'openCsv';
      $('csvPanel').hidden = !csv;
      $('doubanPanel').hidden = csv;
      $('openCsv').setAttribute('aria-pressed', String(csv));
      $('openDouban').setAttribute('aria-pressed', String(!csv));
    });
    els.settingsDoubanDrop.addEventListener('keydown', e => {
      if (['Enter',' '].includes(e.key)) { e.preventDefault(); els.settingsDoubanFiles.click(); }
    });
    els.settingsExportJson.addEventListener('click', exportFullBackup);
    els.settingsExportCsv.addEventListener('click', exportMoviesCsv);
    for (const input of [els.settingsImportJson, els.settingsImportCsv]) {
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) return;
        try { await openReview(file, input === els.settingsImportCsv); }
        catch (err) { toastMsg(`无法导入。${err.message}`); }
        finally { input.value = ''; }
      });
    }
    $('importMode').addEventListener('change', review);
    $('importBackup').addEventListener('click', requestBackup);
    $('importConsent').addEventListener('change', () => {
      $('importAccept').disabled = !preview?.backupRequested || !$('importConsent').checked;
    });
    $('importReviewForm').addEventListener('submit', acceptReview);
    $('importReview').addEventListener('close', () => { if (!$('importReview').open) preview = null; });
    for (const id of ['importCancel','importCancelTop']) $(id).addEventListener('click', () => $('importReview').close());
    for (const event of ['cineverse:account-change','cineverse:backup-restored']) window.addEventListener(event, () => {
      if ($('importReview').open) $('importReview').close();
      els.settingsDoubanFiles.value = '';
      $('importResult').hidden = true;
      renderDoubanFiles();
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
  return Object.freeze({ bind, previewTitles });
};
