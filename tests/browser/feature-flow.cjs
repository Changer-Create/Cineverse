// Uses the smoke fixture and network stubs. Exercises the public controls across a full state replacement.
module.exports = async function featureFlow({ page, check, fixture }) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const view = async name => {
    await page.evaluate(route => { location.hash = route; }, name);
    await page.locator('#' + name + 'View').waitFor();
  };
  const fromDisk = () => page.evaluate(() => JSON.parse(localStorage.getItem('movie-collection-v2')));
  const version = () => page.evaluate(() => window.CineverseStateGateway.getContextVersion());

  await view('settings');
  const initialVersion = await version();
  const movie = structuredClone(fixture.movies[0]);
  movie.id = 'restored-only';
  movie.info.title = '恢复的电影';
  movie.info.tmdbId = null;
  movie.personal = { ...movie.personal, rating: null, favorite: false, status: 'want', want: true };
  movie.watchHistory = [];
  movie.plans = [{ month: '2026-09', status: 'planned', plannedDate: '2026-09-09' }];
  const upload = page.locator('#settingsImportJson');
  await upload.setInputFiles({
    name: 'isolated.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ state: { ...fixture, movies: [movie] } }))
  });
  await page.waitForFunction(() => window.CineverseStateGateway.getState().movies[0]?.id === 'restored-only');
  check('restore replaces the context exactly once', await version() === initialVersion + 1);
  await view('library');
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
  await page.locator('#watchNoteInput').fill('隔离样本');
  await page.locator('#watchForm [type="submit"]').click();
  await page.locator('#watchModal').waitFor({ state: 'hidden' });
  const { movies } = await fromDisk();
  const saved = movies[0];
  check('one watch belongs to the restored movie only', movies.length === 1 && saved.id === movie.id &&
    saved.watchHistory.length === 1 && saved.watchHistory[0].note === '隔离样本' && saved.personal.rating === 8.4);
  check('recording the film completes its existing monthly plan', saved.plans[0].status === 'completed');

  await page.reload({ waitUntil: 'load' });
  await view('stats');
  check('analysis counts the restored record after reload', (await page.locator('#statsFilmCount').innerText()).trim() === '1');
  await view('home');
  check('home receives the edit after reload', (await page.locator('#recentGrid').innerText()).includes('重新命名的电影'));
  await page.locator('#recentSeeAll').click();
  await page.locator('#statsView').waitFor();
  check('recent history still routes to analysis', new URL(page.url()).hash === '#stats');
};
