import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

function setup() {
  const storage = new Map();
  const localStorage = {getItem:key=>storage.get(key) ?? null, setItem:(k,v)=>storage.set(k,String(v))};
  const context = vm.createContext({
    localStorage, window:{fetch:()=>{throw new Error('unexpected network call');}}, crypto:{randomUUID}, structuredClone
  });
  function load(file) {
    vm.runInContext(readFileSync(file,'utf8'),context,{filename:file});
  }
  for (const file of ['constants','core-utils','state-storage','domain-model','detail-model','plan-model',
    'library-model','douban-import','import-model','stats-model','tmdb-client','tmdb-match']) load('app-'+file+'-v1.js');
  for (const f of ['shared','queue','tmdb']) load('features/'+f+'.js');
  const w = context.window;
  return {load,w,localStorage, features:vm.runInContext('CineverseFeatures', context),
    State:w.CineverseState, Domain:w.CineverseDomain, Detail:w.CineverseDetail, Plan:w.CineversePlan,
    Import:w.CineverseImport, Library:w.CineverseLibrary, Stats:w.CineverseStats};
}
function entry(State, extra={}) {
  return State.normalizeMovie({id:'one',mediaType:'movie',info:{title:'同名电影',year:2026,tmdbId:45,
      posterUrl:'poster',directors:['原导演'],genres:['剧情'],runtime:90},
    personal:{favorite:true,status:'watched',want:true,rating:8,tags:['原标签'],shortReview:'原短评'},
    watchHistory:[{date:'2026-09-05',rating:8,note:'第一行\n下一行'}],
    plans:[{month:'2026-09',status:'planned',plannedDate:'2026-09-11'}],...extra});
}
test('preview isolates every nested object, ignores blank CSV fields and rejects ambiguous matches',()=>{
  const {State,Import} = setup();
  const original = entry(State), before = structuredClone(original);
  const csv = 'title,year,runtime,directors,posterUrl,favorite,rating,shortReview,tags\n同名电影,2026,101,,,,,,';
  const result = Import.propose([original],Import.csvRows(csv),true);
  assert.equal(result.changed.length,1);
  assert.deepEqual(result.movies[0],{...before,updatedAt:result.movies[0].updatedAt,info:{...before.info,runtime:101}});
  result.movies[0].personal.tags.push('改动');
  result.movies[0].watchHistory[0].rating=9;
  assert.deepEqual(structuredClone(original),before);
  const other = entry(State,{id:'second'});
  for (const [list,source] of [
    [[original,other],'title,year,rating\n同名电影,2026,1'],
    [[original],'title,rating\n同名电影,1'],
    [[original],'title,year,tmdbId\n同名电影,2026,46']
  ]) {
    const attempt = Import.propose(list,Import.csvRows(source),true);
    assert.equal(attempt.conflicts.length,1);
    assert.equal(attempt.changed.length,0);
  }
  for (const bad of ['title,year\n无效,a','title,year\n无效,1,2','title\n"未闭合','title,title\nA,B',
    'title,rating\n坏评分,14','title,year\n,2020']) assert.throws(()=>Import.csvRows(bad));
  const merged = Import.propose([original],[entry(State,{personal:{rating:1}}),entry(State,{id:'new',
    info:{title:'新增',year:1995}})]);
  assert.equal(merged.movies.length,2);
  assert.equal(merged.skipped.length,1);
  assert.equal(merged.movies[0].personal.rating,8);
  assert.equal(merged.movies[1].watchHistory.length,1);
});
test('backup round-trip keeps unknown notes, legacy histories, progress, and unfinished tasks',()=>{
  const {State,Import} = setup();
  const state = State.normalizeState({movies:[entry(State,{mediaType:'tv',personal:{
    status:'watching',want:true,progress:{season:2,episode:7},favorite:true,custom:'自定义值'}})],
    tmdbMatchCenter:{resumeIds:['one'],rows:[{movieId:'one',status:'pending',candidates:[{id:55,name:'候选'}]}]}});
  const round = Import.validateBackup(JSON.parse(JSON.stringify(State.backup(state))));
  assert.deepEqual(structuredClone(round),structuredClone(state));
  assert.equal(round.tmdbMatchCenter.paused,true);
  const flat = Import.validateBackup({movies:[{title:'旧数据',watched:true,watchHistory:[{date:null,note:'不详'}],plans:['2025-01']}]});
  assert.equal(flat.movies[0].watchHistory[0].note,'不详');
  assert.equal(flat.movies[0].plans[0].month,'2025-01');
  const old = State.normalizeMovie({info:{title:'旧关注'},personal:{want:false,status:'follow'}});
  assert.equal(old.personal.want,true);
  assert.equal(old.personal.status,'unwatched');
});
test('reject damaged backups and leave the prior store intact if a write fails',()=>{
  const {State,Import,localStorage} = setup();
  const m = entry(State), original = {movies:[m]};
  const store = State.createStore(original);
  State.persist(original);
  const raw = localStorage.getItem(State.keys.app);
  for (const bad of [
    {schemaVersion:3,state:original},{movies:[m,m]},{movies:[null]},
    ...[{watchHistory:[[1]]},{watchHistory:[{date:'2026-02-30'}]},{watchHistory:[{date:null,note:{}}]},
      {plans:[{month:'2026-13'}]},{plans:[{month:'2026-09',plannedDate:123}]},
      {info:{title:'影片',directors:[false]}},{personal:{tags:[{}]}},{personal:{rating:40}},
      {external:{doubanSeasons:[null]}},{personal:{progress:{season:-1}}}].map(extra=>({movies:[{...m,...extra}]})),
    {...original,home:{radar:[{title:'坏数据',genres:{}}]}},{...original,tmdbMatchCenter:{rows:[{movieId:'one',candidates:[null]}]}},
    {...original,settings:{profileName:[]}}
  ]) assert.throws(()=>Import.validateBackup(bad));
  localStorage.setItem=()=>{throw new Error('quota');};
  assert.throws(()=>store.replace({movies:[]},{contextReplace:true}),/quota/);
  assert.equal(store.getState(),original);
  assert.equal(store.getContextVersion(),0);
  assert.equal(localStorage.getItem(State.keys.app),raw);
});
test('pasted titles and Douban duplicates preserve local commentary and never invent viewing dates',()=>{
  const {State,Import}=setup(), m=entry(State);
  const paste=Import.proposeTitles([m],[{title:'同名电影'},{title:'新作品'},{title:'新作品'}],v=>v.trim());
  assert.equal(paste.added.length,1);
  assert.equal(paste.skipped.length,2);
  const row={title:m.info.title,year:2026,status:'watched',rating:10,comment:'导入短评',date:'2026-09-08',doubanId:'111'};
  const first=Import.proposeDouban([m],[row,row],true);
  assert.equal(first.movies[0].watchHistory.length,2);
  assert.equal(first.movies[0].personal.shortReview,'原短评');
  assert.equal(first.movies[0].personal.rating,8);
  assert.equal(Import.proposeDouban(first.movies,[row],true).changed.length,0);
  for (const date of ['', '2025-02-31']) {
    const added=Import.proposeDouban([],[{...row,date}],true).movies[0];
    assert.equal(added.watchHistory.length,0);
    assert.equal(added.personal.status,'watched');
  }
});
test('want, watched, favorite and month coexist and clearing watches keeps the work and other marks',()=>{
  const {State,Domain,Detail,Library,Plan}=setup();
  const m=entry(State), state={movies:[m]};
  for (const status of ['想看','看过','本月计划']) {
    assert.equal(Library.filterMovies([m],{month:'2026-09',favoriteOnly:true,status},Domain).length,1);
  }
  assert.equal(Domain.metrics(state,{year:2026,month:'2026-09'}).want,1);
  Detail.setWanted(m,false);
  assert.equal(m.personal.favorite,true);
  assert.equal(Domain.isWatched(m),true);
  Detail.clearWatches(m);
  Plan.syncCompletions(m);
  assert.equal(state.movies.length,1);
  assert.equal(m.plans.length,1);
  assert.equal(m.personal.tags[0],'原标签');
  assert.equal(m.personal.favorite,true);
  assert.equal(Domain.isWatched(m),false);
  assert.equal(Detail.stars(7.9),'★★★★☆');
  assert.equal(Detail.stars(null),'');
});
test('only dated watches complete matching plans, manual completion and duplicates stay independent',()=>{
  const {State,Plan}=setup(),m=entry(State,{watchHistory:[]}),plan=m.plans[0];
  const second={month:plan.month,plannedDate:'2026-09-15',status:'planned'};
  const manual={month:'2026-10',status:'completed'};
  m.plans.push(second,manual);
  Plan.recordWatch(m,{date:null,rating:6});
  assert.equal(plan.status,'planned');
  assert.equal(m.watchHistory[0].date,null);
  Plan.recordWatch(m,{date:'2026-09-15',rating:9});
  assert.equal(second.status,'completed');
  assert.equal(plan.status,'planned');
  m.watchHistory.pop();
  Plan.syncCompletions(m);
  assert.equal(second.status,'planned');
  assert.equal(manual.status,'completed');
  assert.equal(Plan.reschedule(m,plan,'2026-10-01'),false);
  assert.equal(Plan.reschedule(m,plan,'2026-12-21'),true);
  assert.equal(plan.month,'2026-12');
  Plan.defer(m,plan);
  Plan.defer(m,plan);
  assert.equal(m.plans.filter(p=>p.month==='2027-01').length,1);
});
test('serialization does not synchronize ratings implicitly, same-day edits target the newest session',()=>{
  const {State,Domain,Plan,load,w}=setup(),m=entry(State);
  m.personal.rating=5;
  const state=State.normalizeState({movies:[m]});
  w.CineverseStateGateway=State.createGateway(State.createStore(state));
  load('rating-sync-v3.js');
  const movie=state.movies[0];
  const copy=JSON.parse(JSON.stringify(State.backup(state)));
  assert.equal(movie.personal.rating,5);
  assert.equal(copy.state.movies[0].watchHistory[0].rating,8);
  Plan.recordWatch(movie,{date:'2026-09-05',rating:9});
  Plan.recordWatch(movie,{date:'2020-01-01',rating:4});
  assert.equal(movie.personal.rating,9);
  Domain.editRating(movie,7);
  assert.deepEqual(Array.from(movie.watchHistory,x=>x.rating),[8,7,4]);
});
test('multi-season merge preserves personal progress and separates different TMDb identities',()=>{
  const {State,features}=setup();
  const season=(i,id=null)=>entry(State,{id:'s'+i,mediaType:'tv',info:{title:'城市生活 第'+i+'季',tmdbId:id,doubanId:100+i},
    personal:i===2 ? {status:'watching',favorite:true,want:true,progress:{season:2,episode:4}} : {status:'watched'},
    plans:[],watchHistory:[{date:'2026-01-0'+i,rating:8,venue:'豆瓣导入'}]});
  const state=State.normalizeState({movies:[season(1,81),season(2),season(3,99)],home:{featured:['s2']},
    tmdbMatchCenter:{resumeIds:['s2'],rows:[{movieId:'s2'}]}});
  const input={getState:()=>state};
  const tmdb=features.tmdb(input,{queue:features.queue(input),unselect(){}});
  const {anchor,merged}=tmdb.collapseTvSeriesForMovie(state.movies[0],{mediaType:'tv',detail:{id:81,name:'城市生活',number_of_seasons:4}});
  assert.equal(merged,1);
  assert.equal(state.movies[1].info.tmdbId,99);
  assert.equal(anchor.personal.progress.episode,4);
  assert.equal(anchor.personal.want,true);
  assert.equal(anchor.personal.favorite,true);
  assert.equal(anchor.watchHistory.length,2);
  assert.equal(anchor.external.doubanSeasons.length,2);
  assert.equal(state.home.featured[0],anchor.id);
  assert.equal(state.tmdbMatchCenter.resumeIds.length,0);
});
test('TMDb details must match the requested work',async()=>{
  const {w}=setup();
  const client=w.CineverseTmdbClient.createClient({fetchImpl:async()=>({ok:true,json:async()=>({id:92})})});
  await assert.rejects(client.bundle(81,'tv'),/编号/);
  assert.equal((await client.bundle(92)).detail.id,92);
});
test('separate titles, viewing sessions, season marks, average scores, gaps and highest single ratings',()=>{
  const {State,Domain,Stats}=setup();
  const m=entry(State,{watchHistory:[{date:'2026-01-01',rating:10},{date:'2026-02-01',rating:6},
    {date:'2026-03-01',rating:9},{date:null,rating:0}]});
  const other=entry(State,{id:'second',info:{title:'另一部',genres:['剧情','动作']},
    watchHistory:[{date:'2026-01-03',rating:9}]});
  const tv=entry(State,{id:'show',mediaType:'tv',watchHistory:[{sourceSeason:2,sourceDoubanId:123,date:'2026-01-15',rating:10}]});
  const rows=Domain.watchEntries({movies:[m,other,tv]});
  const a=Stats.analyze(rows,x=>x===m?6.1:null);
  assert.equal(a.movies.length,3);
  assert.equal(a.sessions.length,5);
  assert.equal(a.ratings.length,4);
  assert.equal(a.seasonMarks,1);
  assert.equal(a.nine,2);
  assert.equal(a.ratings.filter(r=>r>=9).length,3);
  assert.equal(a.change.diff,4);
  assert.equal(a.high.score,10);
  assert.equal(a.repeat.count,4);
  assert.equal(a.rewatch,3);
  assert.equal(a.bestGenre.name,'动作');
  assert.equal(a.gap.movie.id,m.id);
  assert.equal(a.gap.score,25/3);
  assert.equal(a.compared,1);
  assert.equal(Stats.analyze(rows).gap,null);
  assert.equal(Stats.analyze([]).average,null);
});

test('radar keeps movie and TV identities separate and honors a local selection',()=>{
  const {Domain,State}=setup(), m=entry(State);
  const item={tmdbId:45,title:'同名电影',year:2026};
  assert.equal(Domain.radarMatchesMovie(item,m),true);
  assert.equal(Domain.radarMatchesMovie(item,{...m,mediaType:'tv'}),false);
  assert.equal(Domain.radarMatchesMovie({...item,tmdbId:46},m),false);
  assert.equal(Domain.radarMatchesMovie({title:m.info.title,releaseDate:'2024-01-01'},m),false);
  assert.equal(Domain.radarMatchesMovie({...item,localId:'another'},m),false);
  assert.equal(Domain.radarMatchesMovie({title:'原片名',localId:m.id},{...m,mediaType:'unknown'}),true);
});

test('a preview can check the last saved snapshot independently from in-memory normalization',()=>{
  const {State,localStorage}=setup(), state=State.normalizeState({movies:[]});
  const gateway=State.createGateway(State.createStore(state));
  gateway.replace(state);
  assert.equal(gateway.matchesStorage(),true);
  state.movies.push(entry(State));
  assert.equal(gateway.matchesStorage(),true);
  localStorage.setItem(State.keys.app,JSON.stringify({movies:[{id:'other-tab'}]}));
  assert.equal(gateway.matchesStorage(),false);
  gateway.replace(state,{persist:false});
  assert.equal(gateway.matchesStorage(),false);
});
