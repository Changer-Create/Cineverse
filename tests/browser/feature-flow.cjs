// Uses the smoke fixture and network stubs. Exercises the public controls across a full state replacement.
module.exports = async function featureFlow({ page, check, fixture }) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const view = async name => {
    await page.evaluate(route => { location.hash = route; }, name);
    await page.locator('#' + name + 'View').waitFor();
  };
  const fromDisk = () => page.evaluate(() => JSON.parse(localStorage.getItem('movie-collection-v2')));
  const version = () => page.evaluate(() => window.CineverseStateGateway.getContextVersion());

  // The previous check rendered an empty in-memory view without persisting it.
  await page.reload({ waitUntil:'load' });
  await page.click('.profile');
  await page.click('#movieAccountDialog [data-view-link=settings]');
  await page.click('[data-section=data]');
  let original = await fromDisk();
  const initialVersion = await version();
  const movie = structuredClone(fixture.movies[0]);
  movie.id = 'restored-only';
  movie.info.title = '恢复的电影';
  movie.info.tmdbId = null;
  movie.info.doubanId = null;
  movie.personal = { ...movie.personal, rating: null, favorite: false, status: 'want', want: true };
  movie.watchHistory = [];
  movie.plans = [{ month: '2026-09', status: 'planned', plannedDate: '2026-09-09' }];
  const upload = page.locator('#settingsImportJson');
  const choose = () => upload.setInputFiles({
    name: 'isolated.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ state: { ...fixture, movies: [movie] } }))
  });
  await choose();
  await page.locator('#importReview').waitFor();
  check('merge is the default', await page.inputValue('#importMode') === 'merge');
  await page.click('#importCancel');
  check('cancel discards the preview without touching local data',
    JSON.stringify(await fromDisk()) === JSON.stringify(original));
  await choose();
  await page.locator('#importReview').waitFor();
  await page.evaluate(()=>{
    const state=JSON.parse(localStorage.getItem('movie-collection-v2'));
    state.movies[0].personal.shortReview='来自另一个标签页的编辑';
    localStorage.setItem('movie-collection-v2',JSON.stringify(state));
  });
  await page.click('#importAccept');
  check('a changed disk snapshot blocks stale imports',
    (await page.innerText('#importError')).includes('已更新') &&
    (await fromDisk()).movies[0].personal.shortReview === '来自另一个标签页的编辑');
  await page.click('#importCancel');
  await choose();
  await page.locator('#importReview').waitFor();
  await page.click('#importAccept');
  check('a tab stale before file selection cannot overwrite a newer library',
    (await page.innerText('#importError')).includes('已更新') &&
    (await fromDisk()).movies[0].personal.shortReview === '来自另一个标签页的编辑');
  await page.click('#importCancel');
  await page.reload({ waitUntil:'load' });
  await page.click('[data-section=data]');
  original = await fromDisk();
  await choose();
  await page.locator('#importReview').waitFor();
  check('selecting JSON only previews the change', await version() === initialVersion);
  await page.selectOption('#importMode', 'restore');
  check('restoring requires an explicit warning', await page.locator('#importAccept').isDisabled());
  check('confirmation waits for the backup download', await page.locator('#importConsent').isDisabled());
  const download = page.waitForEvent('download');
  await page.click('#importBackup');
  const backup = JSON.parse(require('node:fs').readFileSync(await (await download).path(), 'utf8'));
  check('original library was backed up', backup.state.movies.length === original.movies.length && backup.state.movies[0].id === original.movies[0].id &&
    backup.state.movies[0].personal.shortReview === original.movies[0].personal.shortReview);
  check('a download alone never replaces data', await version() === initialVersion &&
    JSON.stringify(await fromDisk()) === JSON.stringify(original) && await page.isDisabled('#importAccept'));
  await page.check('#importConsent');
  await page.click('#importAccept');
  await page.waitForFunction(() => window.CineverseStateGateway.getState().movies[0]?.id === 'restored-only');
  check('restore replaces the context exactly once', await version() === initialVersion + 1);
  await view('library');
  await page.locator('.library-filter-toggle').click();
  await page.locator('#clearLibFilters').click();
  const card = page.locator('#libraryGrid .lib-card');
  check('library sees only restored movies', await card.count() === 1 && (await card.innerText()).includes(movie.info.title));
  await card.locator('[data-favorite-id]').click();
  check('one click sets the restored favorite once', (await fromDisk()).movies[0].personal.favorite === true);
  await card.locator('.lib-poster').click();
  await page.locator('#detailView').waitFor();
  await page.locator('#detailEditBtn').click();
  await page.locator('#movieTitleInput').fill('重新命名的电影');
  await page.locator('#movieForm [type="submit"]').click();
  await page.locator('#movieModal').waitFor({ state: 'hidden' });
  check('editor and detail use the same restored ID', (await page.locator('#detailTitle').innerText()).includes('重新命名的电影'));

  await view('library');
  await card.locator('[data-lib-watch]').click();
  await page.locator('#watchDateInput').fill('2026-09-09');
  await page.locator('#watchRatingInput').fill('8.4');
  await page.locator('#watchNoteInput').fill('隔离样本\n第二行文字');
  await page.locator('#watchForm [type="submit"]').click();
  await page.locator('#watchModal').waitFor({ state: 'hidden' });
  const { movies } = await fromDisk();
  const saved = movies[0];
  check('one watch belongs to the restored movie only', movies.length === 1 && saved.id === movie.id &&
    saved.watchHistory.length === 1 && saved.watchHistory[0].note === '隔离样本\n第二行文字' && saved.personal.rating === 8.4);
  check('recording the film completes its existing monthly plan', saved.plans[0].status === 'completed');

  await page.reload({ waitUntil: 'load' });
  await view('stats');
  check('analysis counts the restored record after reload', (await page.locator('#statsFilmCount').innerText()).trim() === '1 部');
  await view('home');
  check('home receives the edit after reload', (await page.locator('#recentGrid').innerText()).includes('重新命名的电影'));
  await page.locator('#recentSeeAll').click();
  await page.locator('#watchedView').waitFor();
  check('recent history routes to the complete log', new URL(page.url()).hash === '#watched');
  check('watch note survives restore, edit and reload', (await page.locator('#watchedFeed').innerText()).includes('隔离样本'));

  await page.locator('#watchedFeed [data-open-detail]').press('Enter');
  await page.locator('#detailView').waitFor();
  await page.locator('#detailStatusBtn').click();
  const unwant = (await fromDisk()).movies[0];
  check('unwant leaves favorite, watch and schedule intact', !unwant.personal.want && unwant.personal.favorite &&
    unwant.watchHistory.length===1 && unwant.plans.length===1);
  await page.click('#detailAddWatchBtn');
  await page.click('#watchCancelBtn');
  check('canceling a rewatch does not remove the previous record', (await fromDisk()).movies[0].watchHistory.length===1);
  page.once('dialog',d=>d.accept());
  await page.locator('[data-delete-watch="0"]').click();
  const deleted = (await fromDisk()).movies[0];
  check('removing the last watch retains the movie and reopens only its linked plan',
    deleted.personal.favorite && deleted.watchHistory.length===0 && deleted.plans[0].status==='planned');
  await view('stats');
  check('empty analysis hides all empty charts and summaries',
    (await page.locator('#statsEmpty').isVisible()) && !(await page.locator('#statsView .stats-layout').isVisible()) &&
    !(await page.locator('#statsCopySummary').isVisible()));

  await view('match');
  await page.click('#openCsv');
  await page.locator('#settingsImportCsv').setInputFiles({
    name:'partial.csv', mimeType:'text/csv',
    buffer:Buffer.from(`title,year,runtime,directors,favorite\n${deleted.info.title},${deleted.info.year},125,,`)
  });
  await page.click('#importAccept');
  const partial=(await fromDisk()).movies[0];
  check('a partial CSV updates supplied columns only',partial.info.runtime===125 &&
    partial.personal.favorite && partial.plans.length===1 &&
    JSON.stringify(partial.info.directors)===JSON.stringify(deleted.info.directors));
  await page.click('#bulkAddTitlesBtn');
  await page.fill('#bulkAddTitlesText','孤岛上的电影\n第二段旅程');
  await page.click('#bulkAddTitlesMatch');
  await page.click('#importAccept');
  await page.waitForFunction(()=>window.CineverseStateGateway.getState().tmdbMatchCenter.rows.length===2);
  await page.reload({waitUntil:'load'});
  check('unresolved matching jobs survive a reload', await page.locator('#matchList [data-match-row]').count()===2);
  await view('library');
  check('library shows the same pending count', (await page.innerText('#libraryPending')).includes('2 部待处理'));
  await page.click('#addMovieBtn');
  await page.selectOption('#movieMediaTypeInput','tv');
  await page.fill('#movieTitleInput','分季进度样本');
  await page.selectOption('#movieStatusInput','watching');
  await page.fill('#movieSeason','2');
  await page.fill('#movieEpisode','7');
  await page.click('#movieForm [type=submit]');
  await page.reload({waitUntil:'load'});
  await page.click('[data-quick-status="在看"]');
  check('in-progress TV filters and episodes persist', await card.count()===1 && (await card.innerText()).includes('第 2 季 · 第 7 集'));
  await page.evaluate(()=>{
    window.CineverseStateGateway.update(s=>{
      s.movies[0].plans.push({month:'2026-09',plannedDate:'2026-09-17',status:'planned'});
    },{source:'test'});
  });
  await view('plan');
  await page.click('#planListBtn');
  const second=page.locator('.plan-list-row[data-plan-index="1"]');
  await second.locator('[data-plan-status-id]').selectOption('completed');
  const duplicate = (await fromDisk()).movies[0];
  check('legacy same-month plans can be completed separately without inventing a watch',
    duplicate.plans[0].status==='planned' && duplicate.plans[1].status==='completed' && !duplicate.watchHistory.length);
  page.once('dialog',d=>d.accept());
  await second.locator('[data-plan-remove-id]').click();
  const plans = (await fromDisk()).movies[0].plans;
  check('only the selected occurrence is removed',plans.length===1 && plans[0].plannedDate==='2026-09-09');
};
