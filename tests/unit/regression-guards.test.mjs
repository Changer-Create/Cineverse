import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const index = readFileSync('index.html', 'utf8');
const layout = readFileSync('large-screen-layout-v1.css', 'utf8');
const filters = readFileSync('library-filter-system-v1.js', 'utf8');
const cards = readFileSync('library-card-system-v1.js', 'utf8');
const appMain = readFileSync('app-main-v1.js', 'utf8');
const watched = readFileSync('features/watched.js', 'utf8');
const tmdb = readFileSync('features/tmdb.js', 'utf8');
const imports = readFileSync('features/imports.js', 'utf8');
const tmdbMatch = readFileSync('app-tmdb-match-v1.js', 'utf8');
const doubanImport = readFileSync('app-douban-import-v1.js', 'utf8');
const stateStorage = readFileSync('app-state-storage-v1.js', 'utf8');
const cloudAuth = readFileSync('cloud-auth-v5.js', 'utf8');
const radar = readFileSync('radar-20.js', 'utf8');
const detail = readFileSync('detail-page-unified-v1.js', 'utf8');

assert.match(index, /<html[^>]*class="cineverse-app"/);
assert.match(layout, /html\.cineverse-app body\s*\{/);
assert.doesNotMatch(layout, /(^|\n)\s*body\s*\{[^}]*overflow:\s*hidden/s, 'desktop scroll locking must stay scoped to the public app');
assert.match(layout, /#homeView\s*\{[^}]*overflow-y:\s*auto/s, 'home must remain scrollable when its fixed grid cannot fit');
assert.match(filters, /confirm\(`确认覆盖筛选方案/, 'saved filter schemes require overwrite confirmation');
assert.match(cards, /movie-library:state-updated/, 'library deletion must publish a local state update');
assert.match(watched, /function populateSelect\(/, 'watched filters require their select population helper');
assert.ok(index.indexOf('app-tmdb-match-v1.js') < index.indexOf('app-main-v1.js'), 'TMDb match domain must load before app-main');
assert.match(tmdb, /TmdbMatch\.matchMovie\(movie,\s*tmdbSearchByTitle\)/);
assert.doesNotMatch(appMain + tmdb, /function cleanTmdbTitle\(/, 'TMDb title rules must stay outside app-main');
assert.match(tmdbMatch, /function compactSeasonTargets\(/);
assert.ok(index.indexOf('app-douban-import-v1.js') < index.indexOf('app-main-v1.js'), 'Douban parser must load before app-main');
assert.match(imports, /parseFile:\s*parseDoubanFile/);
assert.doesNotMatch(appMain + imports, /function parseDoubanHtml\(/, 'Douban parsing rules must stay outside app-main');
assert.match(doubanImport, /function parseFile\(/);
const deleteStart = cards.indexOf('async function confirmDelete()');
const deleteEnd = cards.indexOf("document.addEventListener('click'", deleteStart);
const deleteFlow = cards.slice(deleteStart, deleteEnd);
assert.ok(deleteStart >= 0 && deleteEnd > deleteStart, 'library deletion flow must remain discoverable');
assert.doesNotMatch(deleteFlow, /reloadAfterCloudSync|location\.reload\s*\(/, 'library deletion must not reload the whole application');
assert.match(deleteFlow, /const notified = saveState\(state, 'delete'\)/, 'library deletion must notify through the gateway');

const runtime = readFileSync('content-center-runtime-v1.js','utf8');
assert.ok(index.includes('ui-theme-nature-v2.css?v=20261226-wallpaper'));
const versionedAssets = [
  [index, ['app-router-v1.js','home-plan-full-list-v1.js']],
  [runtime, ['nav-order.js','detail-page-unified-v1.js','radar-experience-v3.js','library-card-system-v2.css',
    'library-filter-system-v1.js','home-month-insight-v2.js','watch-record-edit-v1.js','watch-history-pagination-v1.js',
    'cloud-auth-v5.js','bug-feedback-v1.js','global-tmdb-search-v3.js','typography-v1.css','responsive-ui-v1.css']]
];
for (const [source,assets] of versionedAssets) {
  for (const file of assets) assert.ok(source.includes(`${file}?v=20261226-cross-device"`), `Stale asset: ${file}`);
}
assert.ok(index.indexOf('home-plan-full-list-v1.js?') < index.indexOf('app-main-v1.js?'));
assert.ok(!runtime.includes('home-plan-full-list-v1.js'));
assert.match(index, /app-library-model-v1\.js\?v=20260822-2015/);
assert.match(index, /app-state-storage-v1\.js\?v=[a-f0-9]{12}/);
assert.match(index, /app-domain-model-v1\.js\?v=20261001-association/);
assert.match(index, /app-tmdb-match-v1\.js\?v=20260822-2400/);
assert.match(index, /app-douban-import-v1\.js\?v=20260822-2500/);
assert.match(index, /data-theme-preset="forest"/);
assert.match(index, /data-theme-preset="snow"/);
assert.match(index, /data-theme-preset="ocean"/);

for (const asset of ['radar-20.js', 'rating-sync-v3.js']) {
  const version = asset === 'rating-sync-v3.js' ? '20260822-2300' : '20261001-radar-grid';
  assert.match(readFileSync('content-center-runtime-v1.js', 'utf8'), new RegExp(`${asset.replaceAll('.', '\\.') }\\?v=${version}`));
}

assert.match(readFileSync('content-center-runtime-v1.js','utf8'), /score-cache-policy-v1\.js\?v=20261001-score/);
assert.match(readFileSync('content-center-runtime-v1.js','utf8'), /public-score-service-v1\.js\?v=20261001-association/);
assert.match(readFileSync('content-center-runtime-v1.js','utf8'), /library-card-system-v1\.js\?v=20261001-scroll/);
assert.match(stateStorage, /getContextVersion:\(\) => store\.getContextVersion\(\)/);
assert.match(stateStorage, /metadata\.guard/);
assert.match(stateStorage, /setPlan\(movieId, plannedDate/);
assert.match(cloudAuth, /upsertLocal\(data,\{ silent=false,userId=currentUser\?\.id,context=null \}=\{\}\)/);
assert.match(cloudAuth, /commitSyncedState\(userId,data,now,uploadContext\)/);
assert.match(radar, /r\?\.ignored \|\| !isCurrentWeek/);
assert.match(radar, /guard:\(\) => requestId === generationRequestId/);
assert.match(detail, /renderContext\.requestSeq !== requestSeq/);

assert.ok(index.indexOf('score-cache-policy-v1.js?') < index.indexOf('app-main-v1.js?'));
assert.ok(index.indexOf('public-score-service-v1.js?') < index.indexOf('app-main-v1.js?'));
console.log('Regression guard tests passed.');
