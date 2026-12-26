const { startSite, launchBrowser } = require('./site.cjs');

let server;
let browser;

async function openScenario() {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    timezoneId: 'Asia/Shanghai',
    serviceWorkers: 'block'
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const A = { id: 'user-a', email: 'a@example.com' };
    const requests = { meta: {}, row: {} };
    const uploads = [];
    let authListener;
    const pending = new Map();
    const keyFor = (kind, userId) => `${kind}:${userId}`;
    const hold = (kind, userId) => new Promise(resolve => {
      pending.set(keyFor(kind, userId), resolve);
      requests[kind][userId] = (requests[kind][userId] || 0) + 1;
    });
    const release = (kind, userId, value) => {
      const resolve = pending.get(keyFor(kind, userId));
      if (!resolve) throw new Error(`no pending ${kind} request for ${userId}`);
      pending.delete(keyFor(kind, userId));
      resolve({ data: value, error: null });
    };
    window.__cloudIsolation = {
      requests,
      uploads,
      releaseMeta(userId, value) { release('meta', userId, value); },
      releaseRow(userId, value) { release('row', userId, value); },
      switchUser(userId) {
        if (!authListener) return setTimeout(() => window.__cloudIsolation.switchUser(userId), 0);
        authListener('SIGNED_IN', { user: { id: userId, email: `${userId}@example.com` } });
      },
      snapshot() {
        return {
          owner: localStorage.getItem('movie-cloud-owner-v1'),
          baseline: localStorage.getItem('movie-cloud-baseline-fingerprint-v1'),
          dirty: localStorage.getItem('movie-cloud-dirty-v1'),
          pending: localStorage.getItem('movie-cloud-pending-v1')
        };
      }
    };
    window.supabase = {
      createClient() {
        return {
          from() {
            let columns = '';
            let userId = '';
            return {
              select(value) { columns = value; return this; },
              eq(_key, value) { userId = value; return this; },
              maybeSingle: () => hold(columns === 'updated_at' ? 'meta' : 'row', userId),
              upsert(payload) {
                uploads.push(payload);
                return Promise.resolve({ error: null });
              }
            };
          },
          auth: {
            getSession: async () => ({ data: { session: { user: A } } }),
            onAuthStateChange(callback) {
              authListener = callback;
              return { data: { subscription: { unsubscribe() {} } } };
            },
            signOut: async () => ({ error: null })
          }
        };
      }
    };
    localStorage.setItem('movie-collection-v2', JSON.stringify({
      movies: [{ id: 'movie-a', info: { title: 'A 的本地影片' } }]
    }));
  });
  await page.goto(`${server.base}/index.html#home`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__cloudIsolation.requests.meta['user-a'] === 1);
  return { page, context };
}

async function metadataSwitchScenario() {
  const { page, context } = await openScenario();
  try {
    await page.locator('.nav a[data-view="library"]').click();
    await page.locator('#multiBtn').click();
    await page.locator('[data-select-id="movie-a"]').check();
    if (await page.locator('#batchPlan').isDisabled()) throw new Error('A could not select a movie');
    await page.evaluate(() => window.__cloudIsolation.switchUser('user-b'));
    if (await page.locator('#batchBar').isVisible() || await page.locator('.lib-select:checked').count()) {
      throw new Error('A selection survived account switch');
    }
    await page.waitForFunction(() => window.__cloudIsolation.requests.meta['user-b'] === 1);
    await page.evaluate(() => window.__cloudIsolation.releaseMeta('user-a', null));
    await page.waitForTimeout(120);
    const uploads = await page.evaluate(() => window.__cloudIsolation.uploads.slice());
    if (uploads.some(payload => payload.user_id === 'user-b' && payload.data_json?.movies?.[0]?.id === 'movie-a')) {
      throw new Error('stale A metadata response uploaded A data with B user_id');
    }
  } finally {
    await context.close();
  }
}

async function fullRowSwitchScenario() {
  const { page, context } = await openScenario();
  try {
    await page.evaluate(() => window.__cloudIsolation.releaseMeta('user-a', { updated_at: '2026-09-10T00:00:00.000Z' }));
    await page.waitForFunction(() => window.__cloudIsolation.requests.row['user-a'] === 1);
    await page.evaluate(() => window.__cloudIsolation.switchUser('user-b'));
    await page.waitForFunction(() => window.__cloudIsolation.requests.meta['user-b'] === 1);
    await page.evaluate(() => window.__cloudIsolation.releaseMeta('user-b', { updated_at: '2026-09-10T00:01:00.000Z' }));
    await page.waitForFunction(() => window.__cloudIsolation.requests.row['user-b'] === 1);
    await page.evaluate(() => window.__cloudIsolation.releaseRow('user-b', {
      data_json: { movies: [{ id: 'movie-b', info: { title: 'B 的云端影片' } }] },
      updated_at: '2026-09-10T00:01:00.000Z'
    }));
    await page.waitForFunction(() => {
      const pending = JSON.parse(window.__cloudIsolation.snapshot().pending || '{}');
      return pending.userId === 'user-b' && pending.data_json?.movies?.[0]?.id === 'movie-b';
    });
    const before = await page.evaluate(() => window.__cloudIsolation.snapshot());
    await page.evaluate(() => window.__cloudIsolation.releaseRow('user-a', {
      data_json: { movies: [{ id: 'movie-a-cloud', info: { title: 'A 的云端影片' } }] },
      updated_at: '2026-09-10T00:02:00.000Z'
    }));
    await page.waitForTimeout(120);
    const after = await page.evaluate(() => window.__cloudIsolation.snapshot());
    const pending = JSON.parse(after.pending || '{}');
    if (pending.userId !== 'user-b' || pending.data_json?.movies?.[0]?.id !== 'movie-b') {
      throw new Error(`stale A row polluted B pending state: before=${JSON.stringify(before)} after=${JSON.stringify(after)}`);
    }
    if (after.owner !== before.owner || after.baseline !== before.baseline || after.dirty !== before.dirty) {
      throw new Error(`stale A row changed B persistence markers: before=${JSON.stringify(before)} after=${JSON.stringify(after)}`);
    }
  } finally {
    await context.close();
  }
}

async function logoutScenario(mode) {
  const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    await page.route('**/*',r => r.request().url().startsWith(server.base + '/') ? r.continue()
      : r.fulfill({ status:200, contentType:'application/json', body:'[]' }));
    await page.addInitScript(mode => {
      const user = {id:'isolated-user',email:'sample@example.test'};
      const signed = !sessionStorage.getItem('didLogout');
      if (signed) {
        localStorage.setItem('movie-collection-v2', JSON.stringify({
          movies:[{id:'keep-me',info:{title:'测试用片库'},personal:{favorite:true}}],settings:{profileName:'样本用户'}
        }));
        localStorage.setItem('movie-library-filter-schemes-v1','[{}]');
      }
      let listener;
      window.supabase = {createClient:()=>({
        auth:{
          getSession:async()=>({data:{session:signed ? {user} : null}}),
          onAuthStateChange:fn=>{ listener=fn; },
          signOut:async()=>{
            if (mode === 'changed') {
              const state = JSON.parse(localStorage.getItem('movie-collection-v2'));
              state.movies[0].info.title = '刚刚编辑';
              localStorage.setItem('movie-collection-v2',JSON.stringify(state));
            }
            sessionStorage.setItem('didLogout','1');
            listener('SIGNED_OUT',null);
            return {error:null};
          }
        },
        from:()=>({
          select(){return this;},eq(){return this;},maybeSingle:async()=>({data:null,error:null}),
          upsert:async(payload)=>{
            if (window.failSync) return {error:new Error('offline')};
            sessionStorage.setItem('uploaded',JSON.stringify(payload.data_json));
            return {error:null};
          }
        })
      })};
    },mode);
    await page.goto(server.base+'/index.html#home');
    await page.waitForFunction(()=>localStorage.getItem('movie-cloud-owner-v1') === 'isolated-user');
    await page.locator('.profile').click();
    await page.locator('[data-account-logout]').click();
    if (await page.locator('#clearOnLogout').isChecked()) throw new Error('clearing local data cannot be the default');
    await page.locator('[data-account-return]').click();
    await page.locator('[data-account-logout]').click();
    if (mode !== 'keep') await page.locator('#clearOnLogout').check();
    if (mode === 'offline') await page.evaluate(()=>{ window.failSync=true; });
    await page.locator('[data-account-confirm-logout]').click();
    if (mode === 'clear') {
      await page.waitForFunction(()=>sessionStorage.didLogout && !localStorage.getItem('movie-cloud-owner-v1')
        && document.getElementById('welcomePaths')?.checkVisibility());
    } else if (mode === 'offline') {
      await page.waitForFunction(()=>document.getElementById('logoutInfo')?.textContent.includes('未同步'));
    } else await page.locator('#movieAuthStatus').waitFor();
    const result = await page.evaluate(()=>({
      movies:JSON.parse(localStorage.getItem('movie-collection-v2')).movies,
      schemes:localStorage.getItem('movie-library-filter-schemes-v1'),
      uploaded:JSON.parse(sessionStorage.getItem('uploaded')),
      signedOut:!!sessionStorage.didLogout
    }));
    if (result.uploaded.movies[0]?.id !== 'keep-me') throw new Error('logout must not upload an empty library');
    if (result.signedOut !== (mode !== 'offline')) throw new Error('unexpected signout: '+mode);
    if (mode === 'clear' ? result.movies.length || result.schemes : !result.movies[0]?.personal?.favorite || !result.schemes)
      throw new Error('wrong local data after logout: '+mode);
    if (mode === 'changed' && result.movies[0].info.title !== '刚刚编辑') throw new Error('late edit was lost');
  } finally { await context.close(); }
}

async function main() {
  server = await startSite();
  browser = await launchBrowser();
  await metadataSwitchScenario();
  await fullRowSwitchScenario();
  for (const mode of ['keep','clear','offline','changed']) await logoutScenario(mode);
  console.log('Account context isolation regression passed.');
}

main().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
}).finally(async () => {
  try { await browser?.close(); } catch {}
  await server?.close();
});
