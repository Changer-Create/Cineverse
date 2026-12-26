// Paste titles locally. All writes and matching go through the same import review.
'use strict';
CineverseFeatures.bulk = function createBulk({ elements, toastMsg }, { previewTitles }) {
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
    const rows = [];
    for (const line of String(raw || '').split(/\r?\n/)) {
      const clean = normalizeBulkTitleLine(line);
      if (!clean) continue;
      const pair = doubanParseTitlePair(clean),
        title = String(pair.title || '').trim(),
        originalTitle = String(pair.originalTitle || '').trim();
      if (!title) continue;
      const key = cleanTmdbTitle(originalTitle || title);
      if (!key) continue;
      rows.push({ title, originalTitle });
    }
    return rows;
  }
  function preview(auto) {
    const rows = parseBulkTitles(els.bulkAddTitlesText.value);
    if (!rows.length) { toastMsg('请每行填写一部影片名称'); return; }
    els.bulkAddTitlesDialog.close();
    previewTitles(rows, auto, cleanTmdbTitle);
  }
  function bind() {
    els.bulkAddTitlesBtn.addEventListener('click', () => {
      els.bulkAddTitlesDialog.showModal();
      els.bulkAddTitlesText.focus();
    });
    for (const button of [els.bulkAddTitlesClose, els.bulkAddTitlesCancel])
      button.addEventListener('click', () => els.bulkAddTitlesDialog.close());
    els.bulkAddTitlesOnly.addEventListener('click', () => preview(false));
    els.bulkAddTitlesMatch.addEventListener('click', () => preview(true));
    window.addEventListener('cineverse:account-change', () => { els.bulkAddTitlesText.value = ''; });
  }
  return Object.freeze({ bind });
};
