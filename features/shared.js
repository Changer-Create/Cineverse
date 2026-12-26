// Classic scripts must finish before the legacy adapters run. Only the entry point composes factories.
'use strict';
const CineverseFeatures = Object.create(null);

CineverseFeatures.shared = function createShared(getState) {
  const APP_NOW = new Date();
  const CURRENT_MONTH = `${APP_NOW.getFullYear()}-${String(APP_NOW.getMonth() + 1).padStart(2, '0')}`;
  const NOW_YEAR = APP_NOW.getFullYear();
  const $ = id => document.getElementById(id);
  const phoneLayout = matchMedia('(max-width:680px)');
  const elements = (...ids) => Object.fromEntries(ids.map(id => [id, $(id)]));
  const Domain = window.CineverseDomain;
  function planEntries(month) {
    return Domain.planEntries(getState(), month);
  }
  function watchEntries() {
    return Domain.watchEntries(getState());
  }
  function sessionWatchEntries() {
    return watchEntries().filter(x => !Domain.isSeasonSourceWatch(x.movie, x.watch));
  }
  function isCurrentWeek(v) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(String(v || ''))) return false;
    const d = new Date(String(v).slice(0, 10) + 'T12:00:00'),
      now = new Date();
    now.setHours(12, 0, 0, 0);
    const day = (now.getDay() + 6) % 7,
      start = new Date(now);
    start.setDate(now.getDate() - day);
    const end = new Date(start);
    end.setDate(start.getDate() + 7);
    return d >= start && d < end;
  }
  return Object.freeze({
    $,
    elements,
    CURRENT_MONTH,
    NOW_YEAR,
    phoneLayout,
    planEntries,
    watchEntries,
    sessionWatchEntries,
    isCurrentWeek
  });
};
