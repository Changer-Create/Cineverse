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
    editingIndex: null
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
      ? `${monthLabel(planState.month)}共有 ${total} 项计划，已完成 ${done} 项${deferred ? `，延期 ${deferred} 项` : ''}。`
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
            ({ movie, plan }) =>
              `<div class="unscheduled-item"><div><b>${esc(movie.info.title)}</b><span>${movie.info.runtime ? movie.info.runtime + ' 分钟' : '时长未知'} · ${movie.personal?.rating != null ? '★ ' + Number(movie.personal.rating).toFixed(1) : '未评分'}</span></div><button data-schedule-id="${escAttr(movie.id)}" data-plan-index="${movie.plans.indexOf(plan)}">安排日期</button></div>`
          )
          .join('')
      : entries.length ? '<div class="plan-empty">没有待安排日期的计划</div>' : '<button data-plan-add-empty>＋ 安排第一部影视作品</button>';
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
          `<div class="plan-list-row" data-plan-index="${movie.plans.indexOf(plan)}"><div class="plan-list-movie"><div class="plan-list-poster">${movie.info.posterUrl ? `<img src="${escAttr(movie.info.posterUrl)}" alt="${escAttr(movie.info.title)} 海报" loading="lazy">` : ''}</div><div><b>${esc(movie.info.title)}</b><span>${movie.info.year || '年份未知'} · ${esc((movie.info.directors || [])[0] || '导演未知')}</span></div></div><input type="date" aria-label="计划日期" value="${escAttr(plan.plannedDate || '')}" data-plan-date-id="${escAttr(movie.id)}"><select aria-label="计划状态" data-plan-status-id="${escAttr(movie.id)}"><option value="planned" ${plan.status === 'planned' ? 'selected' : ''}>计划中</option><option value="completed" ${plan.status === 'completed' ? 'selected' : ''}>仅完成计划</option><option value="deferred" ${plan.status === 'deferred' ? 'selected' : ''}>${plan.status === 'deferred' ? '已延期' : '延期到下月'}</option></select><div class="library-count">${movie.info.runtime ? movie.info.runtime + ' 分钟' : '—'}</div><div class="plan-row-actions"><button data-open-detail="${escAttr(movie.id)}">详情</button><button data-lib-watch="${escAttr(movie.id)}">记录观看</button><button class="remove" data-plan-remove-id="${escAttr(movie.id)}">移除</button></div></div>`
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
  function openPlanMovieModal(prefillDate = '', movieId = '', index = null) {
    planState.editingIndex = index;
    const existing = new Set(planEntries(planState.month).map(x => x.movie.id));
    let candidates = (getState().movies || []).filter(m => !existing.has(m.id) || m.id === movieId);
    if (!candidates.length) {
      const search = document.getElementById('globalSearch');
      if (!getState().movies.length) {
        window.dispatchEvent(new CustomEvent('cineverse:search-for-plan', { detail: { date:prefillDate || (planState.month === CURRENT_MONTH ? localToday() : planState.month + '-01') } }));
        search?.focus();
        toastMsg('搜索片名，选择影片后加入计划');
      } else toastMsg('片库中的作品本月都已安排，可以在清单中调整日期');
      return;
    }
    els.planMovieSelect.disabled = index != null;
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
    let p = planState.editingIndex == null ? getPlan(movie, planState.month) : movie.plans[planState.editingIndex];
    if (planState.editingIndex != null && p?.month !== planState.month) return toastMsg('计划已更新，请重新打开');
    if (p && !window.CineversePlan.reschedule(movie,p,els.planMovieDate.value)) return toastMsg('该日期已有计划');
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
  function planFor(movie, control) {
    const index = control?.closest('[data-plan-index]')?.dataset.planIndex;
    const plan = index == null ? getPlan(movie, planState.month) : movie.plans[index];
    return plan?.month === planState.month ? plan : null;
  }
  function deferPlan(movieId, control) {
    const movie = getState().movies.find(m => m.id === movieId),
      p = movie && planFor(movie, control);
    if (!p) return;
    const next = window.CineversePlan.defer(movie, p);
    movie.updatedAt = new Date().toISOString();
    commit();
    toastMsg(`《${movie.info.title}》已延期到 ${monthLabel(next)}`);
  }
  function removePlan(movieId, control) {
    const movie = getState().movies.find(m => m.id === movieId);
    if (!movie) return;
    const target = planFor(movie,control);
    if (!target) return;
    movie.plans.splice(movie.plans.indexOf(target),1);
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
      openPlanMovieModal('', schedule.dataset.scheduleId, Number(schedule.dataset.planIndex));
    });
    onClick('[data-plan-remove-id]', remove => {
      if (confirm('移除这条观影计划？')) removePlan(remove.dataset.planRemoveId, remove);
    });
    onClick('[data-plan-add-empty]', emptyAdd => {
      openPlanMovieModal();
    });
    document.addEventListener('change', e => {
      const d = e.target.closest('[data-plan-date-id]');
      if (d) {
        const m = getState().movies.find(x => x.id === d.dataset.planDateId),
          p = m && planFor(m,d);
        if (p) {
          if (!window.CineversePlan.reschedule(m, p, d.value)) {
            d.value = p.plannedDate || '';
            toastMsg('目标月份已有该片计划，请先调整目标月份');
            return;
          }
          planState.month = p.month;
          m.updatedAt = new Date().toISOString();
          commit();
          toastMsg('计划日期已更新');
        }
        return;
      }
      const st = e.target.closest('[data-plan-status-id]');
      if (st) {
        const m = getState().movies.find(x => x.id === st.dataset.planStatusId),
          p = m && planFor(m,st);
        if (p) {
          if (st.value === 'deferred') return deferPlan(m.id,st);
          p.status = st.value;
          delete p.completedByWatch;
          delete p.completedWatchDate;
          delete p.movedTo;
          m.updatedAt = new Date().toISOString();
          commit();
          toastMsg(p.status === 'completed' ? '已完成计划，未新增观看记录' : '计划状态已更新');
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
