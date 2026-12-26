(() => {
  'use strict';
  if (/(?:^|\/)(?:admin|admin-console)\.html$/i.test(location.pathname)) return;
  if (window.__CINEVERSE_LIBRARY_CARD_SYSTEM_V1__) return;
  window.__CINEVERSE_LIBRARY_CARD_SYSTEM_V1__ = true;

  const STORAGE_KEY = 'movie-collection-v2';
  const CLOUD_DIRTY_KEY = 'movie-cloud-dirty-v1';
  const grid = document.getElementById('libraryGrid');
  const libraryView = document.getElementById('libraryView');
  if (!grid || !libraryView) return;

  let deleteMovieId = '';
  let decorateFrame = 0;

  const safeParse = raw => {
    try { return JSON.parse(raw); } catch { return null; }
  };
  const esc = value => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const stateGateway = () => window.CineverseStateGateway;
  const getState = () => stateGateway()?.snapshot?.() || safeParse(localStorage.getItem(STORAGE_KEY));
  const saveState = (state, reason = 'update') => {
    const gateway = stateGateway();
    if (gateway?.replace) gateway.replace(state, { source:'library-card-system', reason });
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    localStorage.setItem(CLOUD_DIRTY_KEY, '1');
    return Boolean(gateway?.replace);
  };
  const toast = text => {
    const node = document.getElementById('toast');
    if (!node) return;
    node.textContent = text;
    node.classList.add('show');
    clearTimeout(node._libraryCardSystemTimer);
    node._libraryCardSystemTimer = setTimeout(() => node.classList.remove('show'), 1800);
  };
  function currentStateMovieMap() {
    const state = getState();
    return {
      state,
      movieMap:new Map((state?.movies || []).map(movie => [String(movie.id), movie]))
    };
  }

  function cardMovieId(card) {
    return card.querySelector('[data-select-id]')?.dataset.selectId
      || card.querySelector('[data-edit-id]')?.dataset.editId
      || card.querySelector('[data-lib-plan]')?.dataset.libPlan
      || card.querySelector('[data-open-detail]')?.dataset.openDetail
      || card.querySelector('[data-favorite-id]')?.dataset.favoriteId
      || card.querySelector('[data-library-delete]')?.dataset.libraryDelete
      || '';
  }

  function decoratePoster(card, movie) {
    const poster = card.querySelector('.lib-poster');
    if (!poster) return;
    const id = String(movie.id);
    if (poster.dataset.openDetail === id) return;
    poster.dataset.openDetail = id;
    poster.setAttribute('role', 'button');
    poster.setAttribute('tabindex', '0');
    poster.setAttribute('aria-label', `打开《${movie?.info?.title || '作品'}》详情`);
  }

  function scoreKey(movie) { return scoreService()?.scoreKey(movie) || ''; }
  function scoreDisplay(movie) {
    return scoreService()?.display(movie) || { text:'暂未获取', title:'评分服务未就绪' };
  }
  function updateScoreNodes(key) {
    if (!key) return;
    const { movieMap } = currentStateMovieMap();
    document.querySelectorAll(`[data-tmdb-score-key="${CSS.escape(key)}"]`).forEach(node => {
      const movie = movieMap.get(String(cardMovieId(node.closest('.lib-card'))));
      if (!movie || scoreKey(movie) !== key) return;
      const display = scoreDisplay(movie);
      node.textContent = display.text;
      node.title = display.title;
      node.dataset.loaded = '1';
    });
  }

  const scoreService = () => window.CineversePublicScoreService;
  async function fetchPublicScore(movie) {
    const key = scoreService()?.scoreKey?.(movie);
    if (!key) return;
    const service = scoreService();
    if (!service) return;
    if (!service.shouldFetch(movie)) {
      updateScoreNodes(key, service.read(movie));
      return;
    }
    await service.fetch(movie);
    updateScoreNodes(key);
  }

  let scoreObserver = null;
  function ensureScoreObserver() {
    if (scoreObserver || !('IntersectionObserver' in window)) return scoreObserver;
    scoreObserver = new IntersectionObserver(entries => {
      const { movieMap } = currentStateMovieMap();
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        scoreObserver.unobserve(entry.target);
        const movie = movieMap.get(String(cardMovieId(entry.target)));
        if (movie) fetchPublicScore(movie);
      }
    }, { root:null, rootMargin:'160px 0px' });
    return scoreObserver;
  }

  function decorateScore(card, movie) {
    const rating = card.querySelector('.lib-rating');
    if (!rating) return;
    const key = scoreKey(movie);
    const personalValue = movie?.personal?.rating;
    const display = scoreDisplay(movie);
    const signature = `${personalValue ?? ''}|${key}|${display.text}|${display.title}`;
    if (rating.dataset.libraryScoreSignature === signature) return;
    rating.dataset.libraryScoreSignature = signature;
    rating.classList.add('library-score-row');
    rating.innerHTML = `
      <div class="library-score-box mine">
        <span>我的评分</span>
        <b>${personalValue != null && Number.isFinite(Number(personalValue)) ? '★ ' + Number(personalValue).toFixed(1) : '—'}</b>
      </div>
      <div class="library-score-box public" title="${esc(display.title)}">
        <span>公众口碑</span>
        <b ${key ? `data-tmdb-score-key="${esc(key)}"` : ''}>${esc(display.text)}</b>
      </div>`;
    if (scoreService()?.shouldFetch(movie)) {
      const observer = ensureScoreObserver();
      if (observer) observer.observe(card);
      else fetchPublicScore(movie);
    }
  }
  function decorateLibraryCards() {
    const { movieMap } = currentStateMovieMap();
    grid.querySelectorAll(':scope > .lib-card[data-library-card="v1"]').forEach(card => {
      const movie = movieMap.get(String(cardMovieId(card)));
      if (!movie) return;
      decoratePoster(card, movie);
      decorateScore(card, movie);
    });
  }

  function scheduleDecorate() {
    if (decorateFrame) return;
    decorateFrame = requestAnimationFrame(() => {
      decorateFrame = 0;
      decorateLibraryCards();
    });
  }

  function openWatchForMovie(movieId) {
    const action = window.CineverseLibraryActions?.openWatch;
    if (typeof action === 'function') { action(movieId); return; }
    document.dispatchEvent(new CustomEvent('cineverse:open-watch', { detail:{ movieId:String(movieId) } }));
  }

  function ensureDeleteDialog() {
    let dialog = document.getElementById('libraryDeleteDialog');
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.id = 'libraryDeleteDialog';
    dialog.innerHTML = `
      <div class="library-delete-head">
        <small>REMOVE FROM LIBRARY</small>
        <h3>从影视库移除？</h3>
      </div>
      <div class="library-delete-body">
        <div class="library-delete-copy" id="libraryDeleteCopy">确认移除这部作品？</div>
        <div class="library-delete-actions">
          <button type="button" data-library-delete-cancel>取消</button>
          <button type="button" class="danger" data-library-delete-confirm>确认移除</button>
        </div>
      </div>`;
    document.body.appendChild(dialog);
    return dialog;
  }

  function openDelete(movieId) {
    const state = getState();
    const movie = state?.movies?.find(item => String(item?.id) === String(movieId));
    if (!movie) return;
    deleteMovieId = String(movieId);
    const dialog = ensureDeleteDialog();
    const copy = document.getElementById('libraryDeleteCopy');
    if (copy) copy.innerHTML = `确认将 <b>《${esc(movie?.info?.title || '未命名作品')}》</b> 从影视库移除吗？<br>将同时移除 ${movie.watchHistory?.length || 0} 条观看记录、${movie.plans?.length || 0} 条计划和个人标记。`;
    dialog.showModal();
  }

  async function confirmDelete() {
    if (!deleteMovieId) return;
    const state = getState();
    if (!state || !Array.isArray(state.movies)) return;
    const movie = state.movies.find(item => String(item?.id) === String(deleteMovieId));
    if (!movie) {
      ensureDeleteDialog().close();
      deleteMovieId = '';
      return;
    }
    const title = movie?.info?.title || '作品';
    window.CineverseDomain.removeMovie(state, movie.id);
    const notified = saveState(state, 'delete');
    ensureDeleteDialog().close();
    deleteMovieId = '';
    toast(`《${title}》已从影视库移除`);
    if (!notified) document.dispatchEvent(new CustomEvent('movie-library:state-updated', { detail:{ state, reason:'delete' } }));
  }

  document.addEventListener('click', event => {
    const addWatch = event.target.closest?.('[data-library-add-watch]');
    if (addWatch?.closest('#libraryGrid')) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      openWatchForMovie(addWatch.dataset.libraryAddWatch);
      return;
    }

    const remove = event.target.closest?.('[data-library-delete]');
    if (remove?.closest('#libraryGrid')) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      openDelete(remove.dataset.libraryDelete);
      return;
    }

    if (event.target.closest?.('[data-library-delete-cancel]')) {
      event.preventDefault();
      ensureDeleteDialog().close();
      deleteMovieId = '';
      return;
    }

    if (event.target.closest?.('[data-library-delete-confirm]')) {
      event.preventDefault();
      confirmDelete();
    }
  }, true);

  // Core renderLibrary replaces direct card children. Observe only direct childList changes;
  // decorating inside cards therefore cannot retrigger this observer and cannot self-loop.
  const gridObserver = new MutationObserver(scheduleDecorate);
  gridObserver.observe(grid, { childList:true, subtree:false });

  ensureDeleteDialog();
  scheduleDecorate();
})();
