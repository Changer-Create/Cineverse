import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
function setup() {
  const c = vm.createContext({
    window: { fetch: () => { throw new Error('unexpected request'); } },
    document: { querySelectorAll: () => [] },
    structuredClone, crypto: { randomUUID: () => 'id' },
    localStorage: { getItem: () => null, setItem() {} }
  });
  for (const file of [
    'app-constants-v1.js', 'app-core-utils-v1.js', 'app-state-storage-v1.js',
    'app-domain-model-v1.js', 'score-cache-policy-v1.js', 'app-tmdb-client-v1.js',
    'app-tmdb-match-v1.js', 'features/shared.js', 'features/queue.js',
    'features/tmdb.js', 'features/editor.js'
  ]) vm.runInContext(readFileSync(file, 'utf8'), c, { filename: file });

  const features = vm.runInContext('CineverseFeatures', c);
  const getState = () => c.appState;
  const queue = features.queue({ getState });
  const tmdb = features.tmdb({ getState }, { queue, unselect() {} });
  const els = {};
  const elements = (...ids) => {
    for (const id of ids) els[id] = {
      value: '', classList: { toggle() {} }, showModal() {}, close() {},
      addEventListener(type, callback) { this[type] = callback; }
    };
    return els;
  };
  const editor = features.editor(
    { getState, elements, commit() {}, toastMsg() {} },
    { tmdb, queue, unselect() {} }
  );
  editor.bind();
  return Object.assign(c, {
    Domain: c.window.CineverseDomain, els, editor,
    applyTmdbBundleToMovie: tmdb.applyTmdbBundleToMovie
  });
}
const movie=()=>({id:'local',mediaType:'movie',info:{title:'Original',tmdbId:42,tmdbVoteAverage:9.1,tmdbScoreSourceKey:'movie:42'},
 personal:{rating:6.2,status:'watched',tags:[]},watchHistory:[{date:'2026-09-01',rating:6.2}],plans:[{month:'2026-10'}],
 radar:{publicReputation:9.1,matchScore:88}});
test('manual editor clears old ID/type score, preserves personal data and normalized equal IDs',()=>{
 for(const [type,id] of [['movie','43'],['tv','42'],['movie','']]){
  const c=setup(),m=movie();c.appState={movies:[m]};c.editor.open(m.id);
   c.els.movieMediaTypeInput.value=type;
   c.els.movieTmdbIdInput.value=id;
   c.els.movieStatusInput.value='watched';
   c.els.movieRatingInput.value='6.2';
  const history=JSON.stringify(m.watchHistory),plans=JSON.stringify(m.plans);
  c.els.movieForm.submit({ preventDefault() {} });
  assert.equal(m.info.tmdbVoteAverage,null);assert.equal(m.info.tmdbScoreSourceKey,null);assert.equal(c.Domain.publicScore(m),null);
  assert.equal(m.radar.publicReputation,null);assert.equal(m.radar.matchScore,88);
  assert.equal(m.personal.rating,6.2);assert.equal(JSON.stringify(m.watchHistory),history);assert.equal(JSON.stringify(m.plans),plans);
 }
 const c=setup(),m=movie();c.Domain.setTmdbAssociation(m,'movie','42');assert.equal(m.info.tmdbVoteAverage,9.1);
});
test('automatic bundle reassociation replaces old field only with a score from the new key',()=>{
 for(const type of ['movie','tv']){
  const c=setup(),m=movie();c.applyTmdbBundleToMovie(m,{mediaType:type,detail:{id:43},credits:{}});
  assert.equal(m.info.tmdbId,43);assert.equal(m.info.tmdbVoteAverage,null);assert.equal(c.Domain.publicScore(m),null);
  c.applyTmdbBundleToMovie(m,{mediaType:type,detail:{id:43,vote_average:7.4,vote_count:10},credits:{}});
  assert.equal(m.info.tmdbVoteAverage,7.4);assert.equal(m.info.tmdbScoreSourceKey,type+':43');assert.equal(c.Domain.publicScore(m),7.4);
  assert.equal(m.personal.rating,6.2);
 }
});
test('normalization and backup/restore preserve source key, including mismatches',()=>{
 const c=setup();
 const m=movie();m.info.tmdbId=43;
 const restored=c.window.CineverseState.restore(c.window.CineverseState.backup({movies:[m]}).state).movies[0];
 assert.equal(restored.info.tmdbScoreSourceKey,'movie:42');assert.equal(c.Domain.publicScore(restored),null);
});
