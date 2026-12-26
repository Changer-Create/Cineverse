const fs = require('node:fs');
const path = require('node:path');
const { startSite, launchBrowser } = require('./site.cjs');

const ROOT = path.resolve(__dirname, '../..');
const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/app-state-v2.json'), 'utf8'));
let server;
let browser;
let releaseRequests;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  server = await startSite();
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Shanghai', serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.addInitScript(()=>{
    window.supabase = {createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange(){} }})};
  });
  await page.route('**/*',r=>r.request().url().startsWith(server.base + '/') ? r.continue()
    : r.fulfill({status:200,contentType:'application/json',body:'[]'}));
  let pending = 0, fail = false;
  let release;
  releaseRequests = new Promise(resolve => { release = resolve; });
  await page.route('**/functions/v1/tmdb-proxy', async route => {
    pending += 1;
    await releaseRequests;
    if (fail) return route.fulfill({ status:503, contentType:'application/json', body:'{}' });
    const results = Array.from({ length: 25 }, (_, i) => ({ id: 81000 + i, title: `异步候选 ${i + 1}`, release_date: '2026-09-10', vote_average: 8.2, vote_count: 2000, genre_ids: [] }));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results, genres: [] }) });
  });
  await page.route('**/rest/v1/global_site_config**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto(`${server.base}/index.html#radar`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(state => {
    localStorage.clear();
    localStorage.setItem('movie-collection-v2', JSON.stringify(state));
  }, fixture);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);

  if (!await page.evaluate(()=>window.MovieCloudAccount?.getContext().userId === '')) throw new Error('expected a guest account');
  await page.locator('#radarAutoUpdateBtn').click();
  for (let i = 0; i < 30 && pending === 0; i += 1) await wait(50);
  if (pending === 0) throw new Error('radar generation did not issue a pending TMDb request');

  await page.evaluate(() => {
    window.CineverseStateGateway.update(state => {
      state.settings.themePreset = 'forest';
      state.movies.push(window.CineverseState.normalizeMovie({
        id:'watched-during-radar', info:{title:'刚看过的电影',tmdbId:81000},
        personal:{status:'watched'}, watchHistory:[{date:'2026-09-10'}]
      }));
      state.home.radar.push({id:'ignored-during-radar',title:'已忽略',tmdbId:81001,ignored:true});
      state.movies.push({
        id: 'edited-during-radar', mediaType: 'movie',
        info: { title: '请求期间新增影片', originalTitle: '', year: 2026, releaseDate: '2026-09-09', firstAirDate: '', lastAirDate: '', numberOfSeasons: null, numberOfEpisodes: null, tvStatus: '', directors: [], countries: [], runtime: 100, genres: ['剧情'], posterUrl: '', overview: '', tmdbId: null, tmdbVoteAverage: null, doubanId: null },
        personal: { status: 'want', want: true, rating: null, tags: [], shortReview: '', favorite: false },
        watchHistory: [], plans: [], radar: { discovered: false, ignored: false }
      });
    }, { source: 'test', reason: 'edit-during-radar' });
  });
  release();
  const waitForIdle = () => page.waitForFunction(()=>!document.getElementById('radarAutoUpdateBtn').disabled);
  await waitForIdle();
  const result = await page.evaluate(() => JSON.parse(localStorage.getItem('movie-collection-v2')));
  if (result.settings.themePreset !== 'forest') throw new Error('theme changed during generation was overwritten');
  if (!result.movies.some(movie => movie.id === 'edited-during-radar')) throw new Error('movie added during generation was overwritten');
  if (!result.home?.radar?.some(r=>r.generated && r.tmdbId >= 81000)) throw new Error('new guest radar batch was not committed');
  if ((await page.locator('#radarPageGrid').innerText()).includes('匹配度')) throw new Error('unexpected match percentage');
  if (result.home.radar.some(r=>r.generated && [81000,81001].includes(r.tmdbId))) throw new Error('watched/ignored movies reappeared');
  await page.evaluate(()=>{
    window.CineverseStateGateway.update(state=>{
      const samples=[['old-date','往年影片','2009-11-25'],['future-date','未来影片','2099-01-02'],['no-date','尚未定档','']];
      state.home.radar.push(...samples.map(([id,title,releaseDate])=>({
        id,title,releaseDate,source:'TMDb 自动雷达',generated:true,pool:'即将上映',
        discoveredAt:window.CineverseCoreUtils.localToday()
      })));
    });
  });
  const cards=page.locator('#radarPageGrid article');
  const old=cards.filter({hasText:'往年影片'});
  if (!/上映日期未知/.test(await cards.filter({hasText:'尚未定档'}).innerText())) throw new Error('missing date presented as known');
  if (!/已上映/.test(await old.innerText()) || /近期上映|即将上映/.test(await old.innerText())) throw new Error('catalogue title labelled as a new release');
  await page.locator('[data-radar-tab=upcoming]').click();
  if (await cards.filter({hasText:'未来影片'}).count()!==1 || await cards.filter({hasText:/往年影片|尚未定档/}).count())
    throw new Error('future list must use the date');
  const previous=await page.evaluate(()=>JSON.stringify(window.CineverseStateGateway.getState().home.radar));
  fail=true;
  await page.click('#radarAutoUpdateBtn');
  await waitForIdle();
  const read = () => page.evaluate(()=>JSON.parse(localStorage.getItem('movie-collection-v2')));
  if (JSON.stringify((await read()).home.radar)!==previous) throw new Error('failed refresh cleared previous radar');
  fail=false;
  releaseRequests = new Promise(resolve => { release = resolve; });
  pending=0;
  await page.click('#radarAutoUpdateBtn');
  for (let i=0; i<30 && !pending; i++) await wait(50);
  if (!pending) throw new Error('expected second refresh');
  await page.evaluate(()=>{
    const key='movie-collection-v2', data=JSON.parse(localStorage.getItem(key));
    data.movies[0].personal.shortReview='另一标签页刚写的短评';
    localStorage.setItem(key,JSON.stringify(data));
  });
  release();
  await waitForIdle();
  const latest=await read();
  if (latest.movies[0].personal.shortReview!=='另一标签页刚写的短评' ||
      JSON.stringify(latest.home.radar)!==previous) throw new Error('radar overwrote data in another tab');
  console.log('Radar generation kept guest edits, watched/ignored movies, prior results on failure and other-tab changes.');
}

main().catch(error => { console.error(error.stack || error); process.exitCode = 1; })
  .finally(async () => { try { await browser?.close(); } catch {} await server?.close(); });
