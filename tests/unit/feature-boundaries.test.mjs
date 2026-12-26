import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const read = file => readFileSync(file, 'utf8');
const index = read('index.html');
const scripts = [...index.matchAll(/<script src="([^"?]+)(?:\?[^"]+)?"><\/script>/g)].map(m => m[1]);
const styles = [...index.matchAll(/<link rel="stylesheet" href="([^"?]+)(?:\?[^"]+)?">/g)].map(m => m[1]);
const files = (dir, ext) => readdirSync(dir).filter(f => f.endsWith(ext)).map(f => dir + '/' + f).sort();

function load(...names) {
  const ctx = vm.createContext({ window: {}, structuredClone });
  for (const file of names) vm.runInContext(read(file), ctx, { filename: file });
  return { ctx, factories: vm.runInContext('CineverseFeatures', ctx) };
}

test('the public entry loads each module and stylesheet once, in the right layer', () => {
  const start = scripts.indexOf('features/shared.js');
  const end = scripts.indexOf('app-main-v1.js');
  for (const file of ['app-state-storage-v1.js', 'app-domain-model-v1.js', 'public-score-service-v1.js']) {
    assert.ok(scripts.indexOf(file) >= 0 && scripts.indexOf(file) < start, file);
  }
  assert.ok(styles.includes('app-shell-v1.css') && styles.includes('ui-theme-nature-v2.css'));
  assert.match(index, /app-shell-v1\.css\?v=[a-f0-9]{12}/);
  assert.match(index, /app-main-v1\.js\?v=[a-f0-9]{12}/);
  assert.match(index, /content-center-runtime-v1\.js\?v=[a-f0-9]{12}/);
  assert.match(read('admin-console.html'), /content-center-runtime-v1\.js\?v=[a-f0-9]{12}/);
  assert.ok(end > start && end < scripts.indexOf('content-center-runtime-v1.js'));
  assert.deepEqual(scripts.slice(start, end).sort(), files('features', '.js'));
  assert.deepEqual(scripts.filter(s => s.startsWith('features/')).sort(), files('features', '.js'));
  assert.deepEqual(styles.slice(styles.indexOf('app-shell-v1.css') + 1, styles.indexOf('ui-theme-nature-v2.css')).sort(),
    files('styles', '.css'));
  assert.deepEqual(styles.filter(s => s.startsWith('styles/')).sort(), files('styles', '.css'));
  assert.equal(new Set(scripts).size, scripts.length);
  assert.equal(new Set(styles).size, styles.length);
  execFileSync(process.execPath, ['scripts/sync-assets.mjs']);
});

test('factories load without the DOM, a live account, or any sibling feature', () => {
  const main = read('app-main-v1.js');
  for (const file of files('features', '.js')) {
    const name = file.slice('features/'.length, -3);
    const source = read(file);
    const inputs = new Set(['features/shared.js', file]);
    const {ctx, factories} = load(...inputs);
    assert.equal(typeof factories[name], 'function', file);
    assert.deepEqual(Object.keys(factories).sort(), [...new Set(['shared', name])].sort());
    assert.deepEqual(Object.keys(ctx.window), [], file);
    assert.ok(main.includes(`features.${name}(`), `Unused factory: ${name}`);
    assert.equal((source.match(/\bCineverseFeatures\b/g) || []).length, name === 'shared' ? 2 : 1,
      `${name} must receive sibling dependencies through the entry point`);
    assert.doesNotMatch(source, /CineverseStateGateway|CineverseState\.(?:persist|createStore|createGateway|load)\b|\brenderAll\s*\(/, file);
    assert.doesNotMatch(source, /localStorage\.setItem\(\s*(?:V2_KEY|['"]movie-collection-v2['"])/, file);
  }
});

test('the matching queue follows restores, with fresh defaults and isolated rows', () => {
  const {ctx, factories} = load('app-constants-v1.js', 'app-core-utils-v1.js', 'app-state-storage-v1.js',
    'features/shared.js', 'features/queue.js');
  const state = ctx.window.CineverseState;
  const first = state.restore({ movies: [] });
  let current = first;
  const queue = factories.queue({ getState: () => current });
  queue.upsertMatchRow({ movieId: 'old', status: 'pending', candidates: [{ id: 4, extra: 'discard' }] });
  first.tmdbMatchCenter.resumeIds.push('old');
  assert.equal(queue.matchRowFor('old').candidates[0].extra, undefined);
  current = state.restore({ movies: [] });
  assert.equal(queue.matchCenterRows().length, 0);
  assert.equal(current.tmdbMatchCenter.resumeIds.length, 0);
  queue.upsertMatchRow({ movieId: 'new', status: 'pending' });
  queue.upsertMatchRow({ movieId: 'new', status: 'skipped' });
  queue.upsertMatchRow({ movieId: 'other', status: 'pending' });
  queue.keepSkipped();
  assert.equal(queue.matchCenterRows().length, 1);
  assert.equal(queue.matchRowFor('new').status, 'skipped');
  assert.equal(first.tmdbMatchCenter.rows[0].movieId, 'old');
  current = { movies: [] };
  queue.removeMatchRow('old');
  assert.equal(current.tmdbMatchCenter.rows.length, 0);
});

test('two views with identically named callbacks receive their score once each', async () => {
  const { ctx, factories } = load('features/shared.js', 'features/scores.js');
  const scores = factories.scores();
  let resolve;
  const response = new Promise(done => { resolve = done; });
  const calls = [];
  ctx.window.CineversePublicScoreService = {
    shouldFetch: () => true, scoreKey: movie => movie.key, fetch: () => response
  };
  const first = function render() { calls.push('one'); };
  const second = function render() { calls.push('two'); };
  const movie = { key: 'movie:10' };
  scores.refreshPublicScore(movie, first);
  scores.refreshPublicScore(movie, first);
  scores.refreshPublicScore(movie, second);
  const changed = { key: 'movie:15' };
  scores.refreshPublicScore(changed, second);
  changed.key = 'tv:15';
  resolve();
  await new Promise(done => setImmediate(done));
  assert.deepEqual(calls, ['one', 'two']);
});

test('legacy entry keeps the public and admin routing gates and loads adapters once', () => {
  const runtime = read('content-center-runtime-v1.js');
  function loadRuntime(admin, token, search = '') {
    const writes = [];
    let redirect;
    const ctx = vm.createContext({
      window: admin ? {} : { CineverseScoreCachePolicy: {}, CineversePublicScoreService: {} },
      location: { search, pathname: admin ? '/Cineverse/admin-console.html' : '/Cineverse/index.html',
        replace: path => { redirect = path; } },
      sessionStorage: { getItem: () => token },
      document: {
        documentElement: { style: {}, classList: { contains: name => !admin && name === 'cineverse-app' } },
        write: html => writes.push(html)
      }
    });
    vm.runInContext(runtime, ctx);
    const once = writes.join('');
    vm.runInContext(runtime, ctx);
    assert.equal(writes.join(''), once);
    return { tags: once, redirect };
  }
  const site = loadRuntime(false);
  assert.equal(site.redirect, undefined);
  assert.doesNotMatch(site.tags,/visual-copy-editor/);
  assert.match(loadRuntime(false, '', '?x=1&contentEdit=1').tags,/visual-copy-editor\.js\?v=/);
  assert.doesNotMatch(loadRuntime(false, '', '?contentEdit=10').tags,/visual-copy-editor/);
  assert.match(site.tags, /responsive-ui-v1\.css/);
  assert.doesNotMatch(site.tags, /admin-auth|admin-nav|public-score-service|score-cache-policy/);
  const guest = loadRuntime(true, '');
  assert.equal(guest.redirect, 'admin.html');
  assert.doesNotMatch(guest.tags, /admin-auth|admin-nav|content-center-core/);
  const admin = loadRuntime(true, 'fixture');
  assert.equal(admin.redirect, undefined);
  assert.match(admin.tags, /admin-auth.*score-cache-policy.*public-score-service.*content-center-core.*admin-brand.*admin-nav/);
  assert.doesNotMatch(admin.tags, /responsive-ui-v1\.css/);
});

test('site copy changes apply once, reset to the real default and leave dynamic controls alone', () => {
  const events = new Map();
  const storage = new Map();
  const window = {
    addEventListener:(name, fn) => events.set(name, fn),
    dispatchEvent:event => events.get(event.type)?.(event)
  };
  let text = '查看计划 ›', writes = 0;
  const target = {
    dataset:{},
    get textContent() { return text; },
    set textContent(value) { writes++; text = value; }
  };
  const ctx = vm.createContext({
    window,
    location:{pathname:'/Cineverse/index.html'},
    document:{
      readyState:'loading', addEventListener(){},
      querySelector:selector => selector.includes('#homeView #plan ') ? target : null
    },
    localStorage:{getItem:key=>storage.get(key), setItem:(key,value)=>storage.set(key,value)},
    CustomEvent:class { constructor(type) { this.type = type; } }
  });
  for(const file of ['content-center-core.js','content-schema-extra.js','content-schema-guard.js']){
    vm.runInContext(read(file),ctx,{filename:file});
  }
  const cc = window.MovieCollectionContentCenter;
  const keys = cc.schema.map(item=>item.key);
  assert.equal(new Set(keys).size,keys.length);
  for (const key of ['detail.watch.minutesLabel','settings.footer','detail.back']) assert.ok(!keys.includes(key));
  assert.ok(keys.includes('match.tab.skipped'));
  assert.ok(index.includes('>'+text+'</button>'));
  cc.save({values:{'home.plan.open':'查看本月安排'}});
  assert.equal(text,'查看本月安排');
  cc.apply();
  window.MovieCollectionExtraCopySchema.apply();
  assert.equal(writes,1);
  cc.save({values:{}});
  cc.apply();
  assert.equal(text,'查看计划 ›');
  assert.equal(writes,2);
});
