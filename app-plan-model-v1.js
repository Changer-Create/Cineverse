(() => {
  'use strict';
  if (window.CineversePlan) return;

  function parseMonth(month) {
    const match = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
    if (!match) return { y:0, m:0 };
    return { y:Number(match[1]), m:Number(match[2]) };
  }

  function monthLabel(month) {
    const { y, m } = parseMonth(month);
    return y && m ? `${y} 年 ${m} 月` : '';
  }

  function shiftMonth(month, delta) {
    const { y, m } = parseMonth(month);
    if (!y || !m) return '';
    const date = new Date(y, m - 1 + Number(delta || 0), 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  const statusText = status => status === 'completed' ? '已完成' : status === 'deferred' ? '已延期' : '计划中';
  const statusClass = status => status === 'completed' ? 'completed' : status === 'deferred' ? 'deferred' : 'planned';

  function normalizePlans(movies) {
    for (const movie of movies || []) movie.plans = (movie.plans || []).map(plan => {
      if (typeof plan === 'string') return { month:plan, status:'planned', plannedDate:null };
      return {
        ...plan,
        status:plan.status === 'done' ? 'completed' : plan.status === 'wait' ? 'planned' : plan.status || 'planned',
        plannedDate:plan.plannedDate || null
      };
    });
    return movies;
  }

  function summarize(entries) {
    const rows = entries || [];
    const done = rows.filter(({ plan }) => plan.status === 'completed').length;
    const deferred = rows.filter(({ plan }) => plan.status === 'deferred').length;
    const planned = rows.filter(({ plan }) => plan.status === 'planned').length;
    const total = rows.length;
    return {
      done, deferred, planned, total,
      percent:total ? Math.round(done / total * 100) : 0,
      minutes:rows.filter(({ movie }) => movie.mediaType !== 'tv').reduce((sum, { movie }) => sum + (Number(movie.info?.runtime) || 0), 0)
    };
  }

  // Only a completion linked to an actual viewing can be undone by editing its date.
  function syncCompletions(movie, newWatch, selectedPlan) {
    const isSession = watch => watch?.date && !window.CineverseDomain?.isSeasonSourceWatch(movie, watch);
    const sessions = (movie.watchHistory || []).filter(isSession);
    const plans = movie.plans || [];
    for (const plan of plans) {
      if (!plan.completedByWatch) continue;
      const linked = sessions.some(w => plan.completedWatchDate ? w.date === plan.completedWatchDate :
        w.date.slice(0,7) === plan.month);
      if (!linked) {
        if (plan.status === 'completed') plan.status = 'planned';
        delete plan.completedByWatch;
        delete plan.completedWatchDate;
      }
    }
    if (!isSession(newWatch)) return;
    const month = newWatch.date.slice(0,7);
    const candidates = plans.filter(p => p.month === month && p.status === 'planned');
    // Old backups can contain multiple screenings of the same work this month.
    const target = selectedPlan?.month === month ? selectedPlan :
      candidates.find(p=>p.plannedDate === newWatch.date) || (candidates.length === 1 ? candidates[0] : null);
    if (target && candidates.includes(target)) {
      target.status = 'completed';
      target.completedByWatch = true;
      if (plans.filter(p=>p.month===month).length > 1) target.completedWatchDate = newWatch.date;
    }
  }

  function recordWatch(movie, data, selectedPlan) {
    const watch = { ...data, date:data.date || null };
    const domain = window.CineverseDomain;
    if (domain?.personalScore) watch.rating = domain.personalScore(watch.rating);
    movie.watchHistory ||= [];
    movie.personal ||= {};
    movie.watchHistory.push(watch);
    movie.personal.status = 'watched';
    if (domain?.refreshRating) domain.refreshRating(movie);
    else if (watch.rating != null) movie.personal.rating = watch.rating;
    if (movie.mediaType === 'tv') delete movie.personal.progress;
    syncCompletions(movie, watch, selectedPlan);
    movie.updatedAt = new Date().toISOString();
    return watch;
  }

  function reschedule(movie, plan, date) {
    const month = date ? date.slice(0, 7) : plan.month;
    if (movie.plans.some(item => item !== plan && item.month === month &&
        (month !== plan.month || (date && date === item.plannedDate)))) return false;
    if (month !== plan.month || plan.status === 'deferred') {
      plan.status = 'planned';
      delete plan.completedByWatch;
      delete plan.completedWatchDate;
      delete plan.movedTo;
      delete plan.movedFrom;
    }
    plan.month = month;
    plan.plannedDate = date || null;
    return true;
  }

  function defer(movie, plan) {
    const next = shiftMonth(plan.month, 1);
    plan.status = 'deferred';
    plan.movedTo = next;
    delete plan.completedByWatch;
    delete plan.completedWatchDate;
    if (!movie.plans.some(row => row.month === next)) {
      movie.plans.push({month:next, status:'planned', plannedDate:null, movedFrom:plan.month});
    }
    return next;
  }

  window.CineversePlan = Object.freeze({
    syncCompletions, recordWatch, reschedule, defer,
    parseMonth, monthLabel, shiftMonth, statusText, statusClass, normalizePlans, summarize
  });
})();
