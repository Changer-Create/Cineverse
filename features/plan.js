// Monthly calendar and list, schedule changes and display preference.
'use strict';
CineverseFeatures.plan = function createPlan({
  getState,
  commit,
  toastMsg,
  elements,
  CURRENT_MONTH,
  phoneLayout,
  planEntries
}) {
  const { esc, escAttr, localToday } = window.CineverseCoreUtils;
  const { getPlan } = window.CineverseDomain;
  const { parseMonth, monthLabel, shiftMonth, statusText, statusClass } = window.CineversePlan;
  const els = elements(
    'planPageMonthLabel',
    'planCalendarTitle',
    'planPageTotal',
    'planPageDone',
    'planPagePercent',
    'planPageMinutes',
    'planPageSummary',
    'planRing',
    'planRingPercent',
    'planProgressCopy',
    'planStatusBars',
    'planCalendar',
    'planUnscheduledCount',
    'planUnscheduled',
    'planPageList',
    'planCalendarWrap',
    'planSide',
    'planListPanel',
    'planCalendarBtn',
    'planListBtn',
    'planMovieSelect',
    'planMovieMonth',
    'planMovieDate',
    'planMovieModal',
    'planPrevMonth',
    'planNextMonth',
    'planToday',
    'planAddMovie',
    'planMovieModalClose',
    'planMovieCancel',
    'planMovieForm'
  );

  const planViewKey = 'cineverse:plan-view';
  let planPreference;
  try {
    planPreference = localStorage.getItem(planViewKey);
  } catch {}
  if (!['calendar', 'list'].includes(planPreference)) planPreference = null;
  const planState = {
    month: CURRENT_MONTH,
    view: planPreference || (phoneLayout.matches ? 'list' : 'calendar'),
    prefillDate: ''
  };
  function renderPlanPage() {
    const entries = planEntries(planState.month),
      { done, deferred, planned, total, percent: pct, minutes } = window.CineversePlan.summarize(entries);
    els.planPageMonthLabel.textContent = monthLabel(planState.month);
    els.planCalendarTitle.textContent = monthLabel(planState.month);
    els.planPageTotal.textContent = total;
    els.planPageDone.textContent = done;
    els.planPagePercent.textContent = pct + '%';
    els.planPageMinutes.textContent = minutes;
    els.planPageSummary.textContent = total
      ? `${monthLabel(planState.month)}共有 ${total} 部计划，已完成 ${done} 部${deferred ? `，延期 ${deferred} 部` : ''}。`
      : `${monthLabel(planState.month)}还没有观影计划。`;
    els.planRing.style.setProperty('--pct', pct + '%');
    els.planRingPercent.textContent = pct + '%';
    els.planProgressCopy.textContent = `${done} / ${total}`;
    const bar = (label, count, cls = '') =>
      `<div class="plan-status-row ${cls}"><span>${label}</span><div class="plan-status-track"><i style="width:${total ? Math.round((count / total) * 100) : 0}%"></i></div><b>${count}</b></div>`;
    els.planStatusBars.innerHTML =
      bar('计划中', planned) + bar('已完成', done, 'done') + bar('已延期', deferred, 'defer');
    renderPlanCalendar(entries);
    renderPlanUnscheduled(entries);
    renderPlanListPage(entries);
    applyPlanView();
  }
  function renderPlanCalendar(entries) {
    const { y, m } = parseMonth(planState.month),
      days = new Date(y, m, 0).getDate(),
      firstRaw = new Date(y, m - 1, 1).getDay(),
      first = firstRaw === 0 ? 6 : firstRaw - 1,
      today = localToday();
    els.planCalendar.innerHTML = '';
    for (let i = 0; i < first; i++) {
      const blank = document.createElement('div');
      blank.className = 'plan-day blank';
      els.planCalendar.appendChild(blank);
    }
    for (let d = 1; d <= days; d++) {
      const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        cell = document.createElement('div');
      cell.className = 'plan-day' + (date === today ? ' today' : '');
      cell.innerHTML = `<div class="plan-day-number">${d}</div><button class="plan-day-add" data-plan-day="${date}" title="安排影视" aria-label="为 ${date} 安排影视">＋</button><div class="plan-day-movies"></div>`;
      const list = cell.querySelector('.plan-day-movies');
      entries
        .filter(x => x.plan.plannedDate === date)
        .forEach(({ movie, plan }) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `plan-day-chip ${statusClass(plan.status)}`;
          chip.dataset.openDetail = movie.id;
          chip.title = `${movie.info.title} · ${statusText(plan.status)}`;
          const info = movie.info || {},
            directors = Array.isArray(info.directors) ? info.directors.filter(Boolean) : [],
            director = directors.length ? directors.join(' / ') : '导演未知',
            runtimeNum = Number(info.runtime),
            runtime =
              Number.isFinite(runtimeNum) && runtimeNum > 0 ? `${Math.round(runtimeNum)} 分钟` : '时长未知',
            posterUrl = String(info.posterUrl || '').trim();
          chip.classList.add('plan-rich-card');
          chip.dataset.planRichCard = '1';
          chip.innerHTML = `<span class="plan-rich-poster">${posterUrl ? `<img src="${escAttr(posterUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '✦'}</span><span class="plan-rich-copy"><span class="plan-rich-title">${esc(info.title || movie.info.title || '未命名影片')}</span><span class="plan-rich-director">${esc(director)}</span><span class="plan-rich-runtime">${esc(runtime)}</span></span>`;
          list.appendChild(chip);
        });
      els.planCalendar.appendChild(cell);
    }
    const used = first + days,
      tail = (7 - (used % 7)) % 7;
    for (let i = 0; i < tail; i++) {
      const blank = document.createElement('div');
      blank.className = 'plan-day blank';
      els.planCalendar.appendChild(blank);
    }
  }
  function renderPlanUnscheduled(entries) {
    const list = entries.filter(x => !x.plan.plannedDate && x.plan.status !== 'deferred');
    els.planUnscheduledCount.textContent = `${list.length} 部`;
    els.planUnscheduled.innerHTML = list.length
      ? list
          .map(
            ({ movie }) =>
              `<div class="unscheduled-item"><div><b>${esc(movie.info.title)}</b><span>${movie.info.runtime ? movie.info.runtime + ' 分钟' : '时长未知'} · ${movie.personal?.rating != null ? '★ ' + Number(movie.personal.rating).toFixed(1) : '未评分'}</span></div><button data-schedule-id="${escAttr(movie.id)}">安排日期</button></div>`
          )
          .join('')
      : '<div class="plan-empty" style="padding:18px 8px">这个月的计划都有日期了 ✦</div>';
  }
  function renderPlanListPage(entries) {
    const sorted = [...entries].sort(
      (a, b) =>
        String(a.plan.plannedDate || '9999').localeCompare(String(b.plan.plannedDate || '9999')) ||
        a.movie.info.title.localeCompare(b.movie.info.title, 'zh-Hans-CN')
    );
    if (!sorted.length) {
      els.planPageList.innerHTML =
        '<div class="plan-empty">这个月还没有影视作品进入轨道。<br><button data-plan-add-empty>＋ 安排第一部影视作品</button></div>';
      return;
    }
    els.planPageList.innerHTML = sorted
      .map(
        ({ movie, plan }) =>
          `<div class="plan-list-row"><div class="plan-list-movie"><div class="plan-list-poster">${movie.info.posterUrl ? `<img src="${escAttr(movie.info.posterUrl)}" alt="${escAttr(movie.info.title)} 海报" loading="lazy">` : ''}</div><div><b>${esc(movie.info.title)}</b><span>${movie.info.year || '年份未知'} · ${esc((movie.info.directors || [])[0] || '导演未知')}</span></div></div><input type="date" value="${escAttr(plan.plannedDate || '')}" data-plan-date-id="${escAttr(movie.id)}"><select data-plan-status-id="${escAttr(movie.id)}"><option value="planned" ${plan.status === 'planned' ? 'selected' : ''}>计划中</option><option value="completed" ${plan.status === 'completed' ? 'selected' : ''}>已完成</option><option value="deferred" ${plan.status === 'deferred' ? 'selected' : ''}>已延期</option></select><div class="library-count">${movie.info.runtime ? movie.info.runtime + ' 分钟' : '—'}</div><div class="plan-row-actions"><button data-open-detail="${escAttr(movie.id)}">详情</button><button data-plan-defer-id="${escAttr(movie.id)}">延期到下月</button><button class="remove" data-plan-remove-id="${escAttr(movie.id)}">移除</button></div></div>`
      )
      .join('');
  }
  function applyPlanView() {
    const cal = planState.view === 'calendar';
    els.planCalendarWrap.classList.toggle('hidden', !cal);
    els.planSide.classList.toggle('hidden', !cal);
    els.planListPanel.classList.toggle('hidden', cal);
    els.planCalendarBtn.classList.toggle('active', cal);
    els.planListBtn.classList.toggle('active', !cal);
    els.planListBtn.setAttribute('aria-pressed', String(!cal));
    els.planCalendarBtn.setAttribute('aria-pressed', String(cal));
  }
  function openPlanMovieModal(prefillDate = '', movieId = '') {
    planState.prefillDate = prefillDate || '';
    const existing = new Set(planEntries(planState.month).map(x => x.movie.id));
    let candidates = (getState().movies || []).filter(m => !existing.has(m.id) || m.id === movieId);
    if (!candidates.length) {
      toastMsg('这个月你的收藏都已经加入计划了');
      return;
    }
    els.planMovieSelect.innerHTML = candidates
      .map(
        m =>
          `<option value="${escAttr(m.id)}" ${m.id === movieId ? 'selected' : ''}>${esc(m.info.title)}${m.info.year ? ' · ' + m.info.year : ''}</option>`
      )
      .join('');
    els.planMovieMonth.value = monthLabel(planState.month);
    els.planMovieDate.min = `${planState.month}-01`;
    const { y, m } = parseMonth(planState.month);
    els.planMovieDate.max = `${planState.month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
    els.planMovieDate.value = prefillDate || '';
    els.planMovieModal.showModal();
  }
  function savePlanMovie() {
    const movie = getState().movies.find(m => m.id === els.planMovieSelect.value);
    if (!movie) return;
    movie.plans = movie.plans || [];
    let p = getPlan(movie, planState.month);
    if (!p) {
      p = { month: planState.month, status: 'planned', plannedDate: null };
      movie.plans.push(p);
    }
    p.status = p.status === 'deferred' ? 'planned' : p.status;
    p.plannedDate = els.planMovieDate.value || null;
    movie.updatedAt = new Date().toISOString();
    commit();
    els.planMovieModal.close();
    toastMsg(`《${movie.info.title}》已进入 ${monthLabel(planState.month)}`);
  }
  function deferPlan(movieId) {
    const movie = getState().movies.find(m => m.id === movieId),
      p = movie && getPlan(movie, planState.month);
    if (!movie || !p) return;
    const next = shiftMonth(planState.month, 1);
    p.status = 'deferred';
    p.movedTo = next;
    let np = getPlan(movie, next);
    if (!np) {
      np = { month: next, status: 'planned', plannedDate: null, movedFrom: planState.month };
      movie.plans.push(np);
    }
    movie.updatedAt = new Date().toISOString();
    commit();
    toastMsg(`《${movie.info.title}》已延期到 ${monthLabel(next)}`);
  }
  function removePlan(movieId) {
    const movie = getState().movies.find(m => m.id === movieId);
    if (!movie) return;
    movie.plans = (movie.plans || []).filter(p => p.month !== planState.month);
    movie.updatedAt = new Date().toISOString();
    commit();
    toastMsg('已从这个月的计划中移除');
  }
  function choosePlanView(view) {
    planState.view = planPreference = view;
    try {
      localStorage.setItem(planViewKey, view);
    } catch {}
    applyPlanView();
  }

  function bind(onClick) {
    onClick('[data-plan-day]', day => {
      openPlanMovieModal(day.dataset.planDay);
    });
    onClick('[data-schedule-id]', schedule => {
      openPlanMovieModal('', schedule.dataset.scheduleId);
    });
    onClick('[data-plan-defer-id]', defer => {
      deferPlan(defer.dataset.planDeferId);
    });
    onClick('[data-plan-remove-id]', remove => {
      if (confirm('从这个月的计划中移除这部作品？')) removePlan(remove.dataset.planRemoveId);
    });
    onClick('[data-plan-add-empty]', emptyAdd => {
      openPlanMovieModal();
    });
    document.addEventListener('change', e => {
      const d = e.target.closest('[data-plan-date-id]');
      if (d) {
        const m = getState().movies.find(x => x.id === d.dataset.planDateId),
          p = m && getPlan(m, planState.month);
        if (p) {
          p.plannedDate = d.value || null;
          m.updatedAt = new Date().toISOString();
          commit();
          toastMsg('计划日期已更新');
        }
        return;
      }
      const st = e.target.closest('[data-plan-status-id]');
      if (st) {
        const m = getState().movies.find(x => x.id === st.dataset.planStatusId),
          p = m && getPlan(m, planState.month);
        if (p) {
          p.status = st.value;
          if (st.value === 'deferred' && !p.movedTo) p.movedTo = shiftMonth(planState.month, 1);
          m.updatedAt = new Date().toISOString();
          commit();
          toastMsg('计划状态已更新');
        }
        return;
      }
    });
    els.planPrevMonth.addEventListener('click', () => {
      planState.month = shiftMonth(planState.month, -1);
      renderPlanPage();
    });
    els.planNextMonth.addEventListener('click', () => {
      planState.month = shiftMonth(planState.month, 1);
      renderPlanPage();
    });
    els.planToday.addEventListener('click', () => {
      planState.month = CURRENT_MONTH;
      renderPlanPage();
    });
    els.planCalendarBtn.addEventListener('click', () => choosePlanView('calendar'));
    els.planListBtn.addEventListener('click', () => choosePlanView('list'));
    phoneLayout.addEventListener('change', () => {
      if (planPreference) return;
      planState.view = phoneLayout.matches ? 'list' : 'calendar';
      applyPlanView();
    });
    els.planAddMovie.addEventListener('click', () => openPlanMovieModal());
    els.planMovieModalClose.addEventListener('click', () => els.planMovieModal.close());
    els.planMovieCancel.addEventListener('click', () => els.planMovieModal.close());
    els.planMovieForm.addEventListener('submit', e => {
      e.preventDefault();
      savePlanMovie();
    });
  }
  return Object.freeze({ bind, render: renderPlanPage });
};
