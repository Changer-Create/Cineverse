// Uses the smoke runner's isolated page, fixed clock and mock services.
module.exports = async function responsiveChecks({ page, check, fixture }) {
  page.setDefaultTimeout(6500);
  const node = selector => page.locator(selector).first();
  const click = selector => node(selector).click();
  const resize = (width,height) => page.setViewportSize({width,height});
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const navigate = async name => {
    await page.evaluate(name => { location.hash = name; }, name);
    await node('#'+name.split('/')[0]+'View').waitFor({state:'visible'});
    await settle();
  };
  const counts = () => page.evaluate(() => window.CineverseStateGateway.getState().movies.map(m =>
    [m.id,m.watchHistory.length,m.plans.length,m.personal.status]));
  const seed = structuredClone(fixture);
  seed.movies = Array.from({length:40},(_,index) => {
    const movie = structuredClone(fixture.movies[0]);
    movie.id = 'sample-'+index;
    movie.info.title = '放映室 '+String(index).padStart(2,'0');
    movie.personal = {...movie.personal,want:true,status:'want',rating:null};
    movie.watchHistory = [];
    movie.plans = index>20 ? [{month:'2026-09',plannedDate:'2026-09-12',status:'planned'}] : [];
    return movie;
  });
  const note='一段不能被截断的观影笔记。'.repeat(20);
  seed.movies[0].watchHistory=Array.from({length:18},(_,i)=>({date:`2026-08-${String(10+i)}`,rating:i%2?10:8,note}));
  await page.evaluate(data => {
    localStorage.removeItem('cineverse:plan-view');
    localStorage.setItem('movie-collection-v2',JSON.stringify(data));
  },seed);
  await page.reload({waitUntil:'load'});
  await node('#libraryGrid .lib-card').waitFor();
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const width of [320,360,390,430]){
    await resize(width,width===320?568:844);
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await settle();
    const y=(await node('.lib-card').boundingBox()).y;
    check(`${width} library first card visible`,y>0&&y<=(width===320?460:550),String(y));
    check(`${width} navigation has five named destinations`,await page.locator('.nav a[data-short][aria-label]:visible').count()===5);
    check(`${width} account reachable`,await node('.profile').isVisible());
    await click('#libraryMoreBtn');
    await click('#multiBtn');
    await click('.lib-select-target');
    await settle();
    const hit=await page.locator('#batchBar button').evaluateAll(buttons=>buttons.every(button=>{
      const r=button.getBoundingClientRect();
      return r.height>=44&&button.scrollWidth<=button.clientWidth+1&&button.scrollHeight<=button.clientHeight+1&&
        button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }));
    check(`${width} batch labels fit and centers hit`,hit);
    await click('#batchCancel');
    check(`${width} exit clears selection`,!(await node('#batchBar').isVisible())&&!await page.locator('.lib-select:checked').count());
  }
  await resize(390,844);
  await node('#addMovieBtn').focus();
  await page.keyboard.press('Tab');
  check('ordinary tab order skips selection',await page.evaluate(()=>!document.activeElement.matches('[data-select-id]')&&!document.querySelector('.lib-select:enabled')));
  await click('#libraryMoreBtn');
  await click('#multiBtn');
  const before=await counts();
  const target=before.find(([,watched,planned])=>!watched&&!planned)[0];
  const select=`[data-select-id="${target}"]`;
  check('empty selection disables writes',await node('#batchPlan').isDisabled()&&await node('[data-batch-status="watched"]').isDisabled());
  if(!await page.locator(select).count()) await click('#libNextPage');
  await node(select).check();
  const next=await node('#libNextPage').isDisabled()?'#libPrevPage':'#libNextPage';
  await click(next);
  check('off-page selection is explicit',(await node('#batchCount').innerText()).includes('1 部不在当前页'));
  await click('#batchCount');
  check('review lists the selected title',await node('#batchItems').isVisible()&&(await node('#batchItems').innerText()).includes('放映室'));
  await page.keyboard.press('Escape');
  await click(next==='#libNextPage'?'#libPrevPage':'#libNextPage');
  for(const name of ['home','detail/sample-0','stats']){
    await navigate(name);
    check(name+' has no active batch bar',!(await node('#batchBar').isVisible()));
    await page.evaluate(()=>{
      for(const selector of ['#batchSelectShown','[data-batch-status="watched"]','#batchPlan']){
        document.querySelector(selector).dispatchEvent(new MouseEvent('click',{bubbles:true}));
      }
    });
    check(name+' rejects stale batch events',JSON.stringify(await counts())===JSON.stringify(before));
  }
  await navigate('library');
  check('return keeps selection',await node(select).isChecked()&&await page.locator('.lib-select:checked').count()===1);
  await click('[data-batch-status="watched"]');
  check('batch click alone writes no invented date',JSON.stringify(await counts())===JSON.stringify(before));
  await node('#batchWatchDate').fill('2026-09-03');
  await click('#batchWatchForm [type=submit]');
  const after=await counts();
  check('only the chosen movie gained a record',after.every((row,i)=>row[0]===target?row[1]===1&&row[3]==='watched':JSON.stringify(row)===JSON.stringify(before[i])));
  await click('#batchCount');
  await click('#batchClear');
  check('clear disarms writes',await node('#batchPlan').isDisabled());
  await click('#batchCancel');
  await node('.library-filter-toggle').focus();
  await page.keyboard.press('Enter');
  check('filter toggle keeps keyboard focus',await node('.library-filter-toggle').evaluate(el=>el===document.activeElement&&el.getAttribute('aria-expanded')==='true'));
  await page.keyboard.press('Space');
  await node('#libKeyword').fill('没有这一个结果');
  await node('#libraryEmpty').waitFor();
  check('zero count matches empty filter',/^0\s*\/\s*40/.test(await node('#libResultCount').innerText()));
  await click('#libraryEmpty [data-library-action="clearLibFilters"]');
  await node('.lib-card').waitFor();
  await page.locator('.lib-poster').nth(9).evaluate(el=>el.scrollIntoView({block:'center'}));
  await settle();
  const previousY=await page.evaluate(()=>scrollY);
  await page.locator('.lib-poster').nth(9).click();
  await node('#detailView').waitFor();
  await settle();
  check('detail starts at top',await page.evaluate(()=>scrollY===0));
  await click('#detailBack');
  await node('#libraryView').waitFor();
  await page.waitForFunction(y=>Math.abs(scrollY-y)<3,previousY);
  check('detail returns to the same poster',previousY>0);
  await navigate('detail/sample-0');
  await click('.watch-note summary');
  check('expanded note retains its full text',(await node('.watch-note[open] p').textContent())===note);
  for(const [name,pane] of [['detail/sample-0','#detailTrend'],['plan','.plan-calendar-scroll'],['stats','[data-pan-hint="statsPanHint"]']]){
    await navigate(name);
    if(name==='plan'){
      check('phone starts with list',await node('#planListPanel').isVisible());
      await click('#planCalendarBtn');
      await page.reload({waitUntil:'load'});
      check('calendar choice persists',await node('#planCalendarWrap').isVisible());
    }
    if(name==='stats'){
      check('phone shows four metrics',await page.locator('.stats-summary-card:visible').count()===4);
      await click('#statsMore');
      check('all nine metrics available',await page.locator('.stats-summary-card:visible').count()===9);
    }
    await settle();
    const region=node(pane);
    check(name+' pan hint visible',await region.evaluate(el=>el.tabIndex===0&&!document.getElementById(el.dataset.panHint).hidden));
    await region.press('End');
    check(name+' final column accessible',await region.evaluate(el=>el.scrollLeft>0&&Math.abs(el.scrollWidth-el.clientWidth-el.scrollLeft)<2));
  }
  await navigate('home');
  check('home previews five plans',await page.locator('#planList .plan-row').count()===5);
  await click('#homePlanToggle');
  check('home expands all plans',await page.locator('#planList .plan-row').count()===19);
  check('decorative animations stop',await page.evaluate(()=>!document.getAnimations().some(a=>a.effect?.getTiming().iterations===Infinity)));
  await page.evaluate(()=>window.scrollTo(0,0));
  for (const [w,h,open,body,submit] of [
    [390,844,'#bugFeedbackBtn','.cv-feedback-body','#feedbackSubmit'],
    [1100,420,'.profile','.movie-account-body','.movie-auth-submit']
  ]){
    await resize(w,h);
    if (open==='#bugFeedbackBtn') await click('.profile');
    await node(open).focus();
    await page.keyboard.press('Enter');
    await node(body).waitFor();
    const bounds=await node(body).boundingBox();
    await page.mouse.move(bounds.x+5,bounds.y+40);
    await page.mouse.wheel(0,4000);
    const reached=await page.waitForFunction(selector=>{
      const el=document.querySelector(selector),r=el.getBoundingClientRect();
      return r.top>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
    },submit);
    check(submit+' reached by scrolling',await reached.jsonValue());
    await page.keyboard.press('Escape');
    check(open+' regains focus',await node(open==='#bugFeedbackBtn'?'.profile':open).evaluate(el=>el===document.activeElement));
  }
  await page.evaluate(()=>window.CineverseStateGateway.update(state=>{state.movies=[]},{source:'test',persist:false}));
  check('no unusable random choice in empty library',!(await node('#watchTonight').isVisible()));
  await navigate('library');
  check('empty library offers add and import',await page.locator('#libraryEmpty button:visible').count()===2);
  await click('#libraryEmpty [data-library-action="addMovieBtn"]');
  await node('#movieModal').waitFor();
  check('manual add opens from the empty library',await node('#movieModal').isVisible());
  await click('#movieCancelBtn');
  await node('#movieModal').waitFor({state:'hidden'});
  await click('#libraryEmpty [data-library-action="batchTmdbBtn"]');
  await node('#matchView').waitFor();
  check('empty library opens the shared import center',await node('#doubanPanel').isVisible());
};
