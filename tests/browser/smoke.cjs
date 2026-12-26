const fs = require('node:fs');
const path = require('node:path');
const { startSite, launchBrowser } = require('./site.cjs');

const ROOT = path.resolve(__dirname, '../..');
const ARTIFACTS = path.join(ROOT, 'browser-artifacts');
const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/app-state-v2.json'), 'utf8'));
const report = { commit: process.env.GITHUB_SHA || '', browser: '', viewport: {}, pageErrors: [], consoleErrors: [], localHttpErrors: [], checks: [] };
let server;
let browser;

function check(name, condition, detail = '') {
  report.checks.push({ name, ok: Boolean(condition), detail });
  if (!condition) throw new Error(`${name}: ${detail}`);
}

function fixedDateInitScript() {
  return `(() => {
    const RealDate = Date;
    const fixed = RealDate.parse('2026-09-09T08:00:00+08:00');
    class FixedDate extends RealDate {
      constructor(...args) { super(...(args.length ? args : [fixed])); }
      static now() { return fixed; }
    }
    window.Date = FixedDate;
  })();`;
}

async function main() {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  const serverLog = [];
  server = await startSite(line => serverLog.push(line));
  browser = await launchBrowser();
  report.browser = browser.version();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Shanghai', serviceWorkers: 'block' });
  report.viewport = { width: 1440, height: 900 };
  await context.addInitScript({ content: fixedDateInitScript() });
  const page = await context.newPage();
  page.on('pageerror', error => report.pageErrors.push(String(error?.stack || error)));
  page.on('console', message => {
    if (['error', 'warning'].includes(message.type())) report.consoleErrors.push(message.text());
  });
  page.on('response', response => {
    try {
      const url = new URL(response.url());
      if (url.origin === server.base && response.status() >= 400 && url.pathname !== '/favicon.ico') {
        report.localHttpErrors.push(`${response.status()} ${url.pathname}`);
      }
    } catch {}
  });
  // Isolated smoke tests never need a live account, a CDN or a feedback submission.
  await page.addInitScript(() => {
    window.supabase = { createClient:() => ({
      auth:{ getSession:async()=>({data:{session:null}}), onAuthStateChange:()=>({data:{}}) }
    }) };
  });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === server.base) return route.continue();
    if (route.request().resourceType()==='image') return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="150"/>'});
    return route.fulfill({status:200,contentType:'application/json',body:'[]'});
  });
  await page.route('**/functions/v1/tmdb-proxy', route => {
    const request = route.request().postDataJSON();
    const match = request?.path?.match(/^\/(movie|tv)\/(\d+)$/);
    const movie = match && fixture.movies.find(m => m.mediaType === match[1] && Number(m.info.tmdbId) === Number(match[2]));
    const score = movie?.info?.tmdbVoteAverage;
    const body = match ? { id:Number(match[2]), vote_average:score ?? 0, vote_count:score != null ? 120 : 0 }
      : { results:[], total_results:0 };
    return route.fulfill({ status:200, contentType:'application/json', body:JSON.stringify(body) });
  });
  await page.route('**/rest/v1/global_site_config**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));

  await page.goto(`${server.base}/index.html#home`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(state => {
    localStorage.clear();
    localStorage.setItem('movie-collection-v2', JSON.stringify(state));
  }, fixture);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1400);

  check('page identity is Cineverse', (await page.title()) === '光影宇宙', await page.title());
  check('home contains meaningful app content', (await page.locator('#homeView').innerText()).includes('早上好'));
  check('no local resource failures', report.localHttpErrors.length === 0, report.localHttpErrors.join('\n'));
  check('no uncaught page errors', report.pageErrors.length === 0, report.pageErrors.join('\n'));
  check('no relevant console errors', report.consoleErrors.length === 0, report.consoleErrors.join('\n'));

  const homeRadarCount = await page.locator('#radarGrid .movie-card').count();
  check('home radar is capped at four cards', homeRadarCount === 4, `found ${homeRadarCount}`);
  const recentText = await page.locator('#recentGrid').innerText();
  check('recent view shows cached public score', recentText.includes('★ 8.6'), recentText);
  check('recent view shows a truthful missing public score state', /暂无评分|未关联 TMDb|暂未获取/.test(recentText), recentText);

  await page.goto(`${server.base}/index.html#settings`, { waitUntil: 'domcontentloaded' });
  for (const theme of ['nebula', 'forest', 'snow', 'ocean']) {
    await page.locator('[data-section="appearance"]').click();
    await page.locator(`[data-theme-preset="${theme}"]`).click();
    check(`theme ${theme} applies immediately`, await page.evaluate(value => document.body.dataset.uiTheme === (value === 'nebula' ? 'star' : value), theme));
    check(`theme ${theme} persists immediately`, await page.evaluate(value => JSON.parse(localStorage.getItem('movie-collection-v2')).settings.themePreset === value, theme));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(250);
    check(`theme ${theme} survives refresh`, await page.evaluate(value => JSON.parse(localStorage.getItem('movie-collection-v2')).settings.themePreset === value, theme));
    check(`theme ${theme} keeps controls legible over wallpaper`,await page.evaluate(theme=>{
      const style=selector=>getComputedStyle(document.querySelector(selector));
      const solid=selector=>style(selector).backgroundColor.startsWith('rgb(');
      const light=theme==='ocean'||theme==='snow';
      return solid('#detailBack')&&solid('#libraryView .library-action-strip')&&
        (!light||['.match-hero','.settings-hero'].every(selector=>style(selector).backgroundColor!=='rgba(0, 0, 0, 0)'));
    },theme));
  }

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${server.base}/index.html#plan`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);
  const calendar = page.locator('#planCalendar');
  const calendarMetrics = await calendar.evaluate(node => ({ clientHeight: node.clientHeight, scrollHeight: node.scrollHeight, rows: node.querySelectorAll('.plan-day').length }));
  check('calendar keeps seven columns and month rows', calendarMetrics.rows >= 28, JSON.stringify(calendarMetrics));
  check('calendar grows with dense date content', calendarMetrics.scrollHeight <= calendarMetrics.clientHeight + 1, JSON.stringify(calendarMetrics));
  check('calendar rows expand instead of clipping six planned movies', await page.locator('.plan-day').evaluateAll(days => days.some(day => day.clientHeight > 140)));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.move(1000, 100);
  await page.mouse.wheel(0, 500);
  await page.waitForFunction(() => document.scrollingElement.scrollTop > 0);
  check('plan scrolls through the document', await page.evaluate(() => document.scrollingElement.scrollTop > 0));
  await page.locator('#planListBtn').click();
  check('calendar/list switch shows list panel', await page.locator('#planListPanel').isVisible());
  check('calendar/list switch hides calendar panel', !(await page.locator('#planCalendarWrap').isVisible()));

  for (const viewport of [{ width: 1024, height: 768 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`${server.base}/index.html#library`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(350);
    if (viewport.width === 1024) {
      await page.locator('#favoriteFilterBtn').click();
      check('library star filter button narrows to starred items', await page.locator('#libraryGrid .lib-card').count() === 1);
      await page.locator('#favoriteFilterBtn').click();
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(`${viewport.width}px library has no horizontal overflow`, overflow <= 0, String(overflow));
    await page.screenshot({ path: path.join(ARTIFACTS, `library-${viewport.width}.png`), fullPage: false });
  }

  await require('./responsive-checks.cjs')({page,check,fixture});
  await require('./feature-flow.cjs')({page,check,fixture});
  check('no uncaught errors after navigation', report.pageErrors.length===0, report.pageErrors.join('\n'));
  check('no missing local resources after navigation', report.localHttpErrors.length===0, report.localHttpErrors.join('\n'));
  await page.setViewportSize({width:1440,height:900});
  await page.goto(`${server.base}/index.html#home`);
  await page.screenshot({ path: path.join(ARTIFACTS, 'home-1440.png'), fullPage: false });
  fs.writeFileSync(path.join(ARTIFACTS, 'server.log'), serverLog.join(''));
  fs.writeFileSync(path.join(ARTIFACTS, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main().catch(error => {
  report.fatal = String(error?.stack || error);
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  fs.writeFileSync(path.join(ARTIFACTS, 'report.json'), JSON.stringify(report, null, 2));
  console.error(report.fatal);
  process.exitCode = 1;
}).finally(async () => {
  try { await browser?.close(); } catch {}
  await server?.close();
});
