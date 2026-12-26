(() => {
  'use strict';
  const PREVIEW_COUNT = 5;
  // Keep full chronological order when expanded. Preview the next unwatched dates first.
  function visibleEntries(entries, today, expanded) {
    const date = row => row.plan.plannedDate || '9999';
    const byDate = (a,b) => date(a).localeCompare(date(b));
    const rows = [...entries].sort(byDate);
    const total = rows.length;
    if (expanded || total <= PREVIEW_COUNT) return {rows,total};
    const upcoming = rows.filter(row => row.plan.status === 'planned' && date(row) >= today && row.plan.plannedDate);
    const earlier = rows.filter(row => row.plan.status === 'planned' && date(row) < today).reverse();
    const unscheduled = rows.filter(row => row.plan.status === 'planned' && !row.plan.plannedDate);
    const completed = rows.filter(row => row.plan.status === 'completed').reverse();
    return {rows:[...upcoming,...earlier,...unscheduled,...completed,...rows.filter(row => row.plan.status === 'deferred')].slice(0,PREVIEW_COUNT),total};
  }
  window.CineverseHomePlan = Object.freeze({visibleEntries,PREVIEW_COUNT});
})();
