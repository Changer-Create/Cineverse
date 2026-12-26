// Film editor and TMDb candidate picker. The open record belongs to the dialog.
'use strict';
CineverseFeatures.editor = function createEditor(
  { getState, commit, toastMsg, elements },
  { unselect, tmdb, queue }
) {
  const { removeMatchRow } = queue;
  const { tmdbFetch, tmdbImage, movieNeedsTmdb, fetchTmdbBundle, applyTmdbBundleToMovie } = tmdb;
  const { uid, splitList, esc, escAttr, localToday } = window.CineverseCoreUtils;
  const { normalizeMovie } = window.CineverseState;
  const { mediaTypeLabel } = window.CineverseDomain;
  const { candidateTitle, candidateOriginal, candidateDate } = window.CineverseTmdbMatch;
  const Domain = window.CineverseDomain;
  const els = elements(
    'tmdbMovieSearchState',
    'tmdbMovieResults',
    'movieMediaTypeInput',
    'tmdbMovieQuery',
    'movieTitleInput',
    'settingsTmdbLanguage',
    'tmdbMovieSearchBtn',
    'movieYearInput',
    'movieOriginalTitleInput',
    'movieReleaseDateInput',
    'movieLastAirDateInput',
    'movieRuntimeInput',
    'movieSeasonsInput',
    'movieEpisodesInput',
    'movieTvStatusInput',
    'movieTmdbIdInput',
    'movieDirectorInput',
    'movieCountryInput',
    'movieGenresInput',
    'movieOverviewInput',
    'moviePosterInput',
    'movieStatusInput',
    'movieReleaseDateLabel',
    'movieRuntimeLabel',
    'movieCreatorInputLabel',
    'movieModalTitle',
    'movieRatingInput',
    'movieTagsInput',
    'movieDeleteBtn',
    'movieModal',
    'addMovieBtn',
    'quickAdd',
    'movieModalClose',
    'movieCancelBtn',
    'movieForm'
  );
  let editingId = null;
  function setTmdbSearchState(text, kind = '') {
    els.tmdbMovieSearchState.textContent = text;
    els.tmdbMovieSearchState.className = `tmdb-search-state ${kind}`.trim();
  }
  function renderTmdbCandidates(results = []) {
    els.tmdbMovieResults.innerHTML = '';
    els.tmdbMovieResults.classList.toggle('hidden', !results.length);
    for (const item of results) {
      const row = document.createElement('div');
      row.className = 'tmdb-candidate';
      const poster = item.poster_path
        ? `<div class="tmdb-thumb"><img src="${escAttr(tmdbImage(item.poster_path, 'w92'))}" alt=""></div>`
        : '<div class="tmdb-thumb">无海报</div>';
      const type = item.media_type || els.movieMediaTypeInput.value || 'movie',
        title = candidateTitle({ ...item, media_type: type }),
        original = candidateOriginal({ ...item, media_type: type }),
        year = candidateDate({ ...item, media_type: type }).slice(0, 4) || '年份未知';
      row.innerHTML = `${poster}<div><div class="tmdb-candidate-title"><span class="tmdb-kind ${escAttr(type)}">${type === 'tv' ? '剧集' : '电影'}</span>${esc(title || '未命名')}</div><div class="tmdb-candidate-meta">${esc(original && original !== title ? original + ' · ' : '')}${esc(year)} · TMDb ${esc(item.id)}</div></div><button type="button" data-tmdb-use="${escAttr(item.id)}" data-tmdb-type="${escAttr(type)}">选用</button>`;
      els.tmdbMovieResults.appendChild(row);
    }
  }
  async function searchTmdbMovie() {
    const q = (els.tmdbMovieQuery.value || els.movieTitleInput.value).trim();
    if (!q) {
      setTmdbSearchState('请输入片名。', 'bad');
      return;
    }
    getState().settings.tmdbLanguage =
      els.settingsTmdbLanguage?.value || getState().settings.tmdbLanguage || 'zh-CN';
    setTmdbSearchState('正在搜索 TMDb…');
    els.tmdbMovieSearchBtn.disabled = true;
    try {
      const type = els.movieMediaTypeInput.value === 'tv' ? 'tv' : 'movie',
        year = els.movieYearInput.value.trim(),
        params = {
          query: q,
          include_adult: false,
          language: getState().settings.tmdbLanguage || 'zh-CN',
          page: 1
        };
      if (year) params[type === 'tv' ? 'first_air_date_year' : 'primary_release_year'] = year;
      const data = await tmdbFetch(type === 'tv' ? '/search/tv' : '/search/movie', params);
      const results = (data.results || []).slice(0, 8).map(x => ({ ...x, media_type: type }));
      renderTmdbCandidates(results);
      setTmdbSearchState(
        results.length
          ? `找到 ${results.length} 个${type === 'tv' ? '剧集' : '电影'}候选，请选择正确作品。`
          : `没有找到匹配${type === 'tv' ? '剧集' : '电影'}，可以尝试原名或清空年份。`,
        results.length ? 'ok' : 'bad'
      );
    } catch (err) {
      renderTmdbCandidates([]);
      setTmdbSearchState(`搜索失败：${err.message}`, 'bad');
    } finally {
      els.tmdbMovieSearchBtn.disabled = false;
    }
  }
  async function applyTmdbMovie(tmdbId, mediaType) {
    setTmdbSearchState('正在读取作品详情与主创信息…');
    els.tmdbMovieSearchBtn.disabled = true;
    try {
      const type = mediaType === 'tv' ? 'tv' : 'movie',
        bundle = await fetchTmdbBundle(tmdbId, type),
        d = bundle.detail || {},
        tmp = normalizeMovie({ mediaType: type, info: {} });
      applyTmdbBundleToMovie(tmp, bundle, { overwrite: true });
      els.movieMediaTypeInput.value = type;
      updateMovieModalType();
      els.movieTitleInput.value = tmp.info.title || candidateTitle({ ...d, media_type: type }) || '';
      els.movieOriginalTitleInput.value = tmp.info.originalTitle || '';
      els.movieYearInput.value = tmp.info.year || '';
      els.movieReleaseDateInput.value = tmp.info.releaseDate || '';
      els.movieLastAirDateInput.value = tmp.info.lastAirDate || '';
      els.movieRuntimeInput.value = tmp.info.runtime || '';
      els.movieSeasonsInput.value = tmp.info.numberOfSeasons ?? '';
      els.movieEpisodesInput.value = tmp.info.numberOfEpisodes ?? '';
      els.movieTvStatusInput.value = tmp.info.tvStatus || '';
      els.movieTmdbIdInput.value = d.id || tmdbId;
      els.movieDirectorInput.value = (tmp.info.directors || []).join(' / ');
      els.movieCountryInput.value = (tmp.info.countries || []).join(' / ');
      els.movieGenresInput.value = (tmp.info.genres || []).join(' / ');
      els.movieOverviewInput.value = tmp.info.overview || '';
      els.moviePosterInput.value = tmp.info.posterUrl || '';
      els.tmdbMovieQuery.value = tmp.info.title || '';
      renderTmdbCandidates([]);
      setTmdbSearchState(`已关联 ${type === 'tv' ? 'TV' : 'Movie'} · TMDb #${d.id}，保存后写入影视库。`, 'ok');
    } catch (err) {
      setTmdbSearchState(`补全失败：${err.message}`, 'bad');
    } finally {
      els.tmdbMovieSearchBtn.disabled = false;
    }
  }
  function tvStatusOptions(current = 'want') {
    const opts = [
      ['want', '想看'],
      ['watching', '在看'],
      ['watched', '已看完'],
      ['paused', '暂停'],
      ['dropped', '弃剧']
    ];
    els.movieStatusInput.innerHTML = opts
      .map(([v, t]) => `<option value="${v}" ${v === current ? 'selected' : ''}>${t}</option>`)
      .join('');
  }
  function movieStatusOptions(current = 'want') {
    const opts = [
      ['follow', '关注'],
      ['want', '想看'],
      ['watched', '已看']
    ];
    els.movieStatusInput.innerHTML = opts
      .map(([v, t]) => `<option value="${v}" ${v === current ? 'selected' : ''}>${t}</option>`)
      .join('');
  }
  function updateMovieModalType(currentStatus) {
    const tv = els.movieMediaTypeInput.value === 'tv';
    document.querySelectorAll('#movieModal .tv-extra').forEach(x => x.classList.toggle('hidden', !tv));
    els.movieReleaseDateLabel.textContent = tv ? '首播日期' : '上映日期';
    els.movieRuntimeLabel.textContent = tv ? '单集时长（分钟）' : '时长（分钟）';
    els.movieCreatorInputLabel.textContent = tv ? '主创' : '导演';
    if (tv) tvStatusOptions(currentStatus || els.movieStatusInput.value);
    else movieStatusOptions(currentStatus || els.movieStatusInput.value);
  }
  function openMovieModal(id = null) {
    editingId = id;
    const m = id ? getState().movies.find(x => x.id === id) : normalizeMovie({ mediaType: 'movie' });
    els.movieModalTitle.textContent = id ? '编辑影视资料' : '添加影视';
    els.movieMediaTypeInput.value = m?.mediaType === 'tv' ? 'tv' : 'movie';
    updateMovieModalType(m?.personal.status || 'want');
    els.movieTitleInput.value = m?.info.title || '';
    els.movieOriginalTitleInput.value = m?.info.originalTitle || '';
    els.movieYearInput.value = m?.info.year || '';
    els.movieReleaseDateInput.value = m?.info.releaseDate || m?.info.firstAirDate || '';
    els.movieLastAirDateInput.value = m?.info.lastAirDate || '';
    els.movieRuntimeInput.value = m?.info.runtime || '';
    els.movieSeasonsInput.value = m?.info.numberOfSeasons ?? '';
    els.movieEpisodesInput.value = m?.info.numberOfEpisodes ?? '';
    els.movieTvStatusInput.value = m?.info.tvStatus || '';
    els.movieTmdbIdInput.value = m?.info.tmdbId || '';
    els.movieDirectorInput.value = (m?.info.directors || []).join(' / ');
    els.movieCountryInput.value = (m?.info.countries || []).join(' / ');
    els.movieGenresInput.value = (m?.info.genres || []).join(' / ');
    els.movieOverviewInput.value = m?.info.overview || '';
    els.movieRatingInput.value = m?.personal.rating ?? '';
    els.movieTagsInput.value = (m?.personal.tags || []).join(' / ');
    els.moviePosterInput.value = m?.info.posterUrl || '';
    els.tmdbMovieQuery.value = m?.info.title || '';
    renderTmdbCandidates([]);
    setTmdbSearchState(
      m?.info.tmdbId ? `已关联 ${m.mediaType === 'tv' ? 'TV' : 'Movie'} · TMDb #${m.info.tmdbId}` : ''
    );
    els.movieDeleteBtn.classList.toggle('hidden', !id);
    els.movieModal.showModal();
  }
  function saveMovieFromModal() {
    const title = els.movieTitleInput.value.trim();
    if (!title) return;
    const tmdbId = els.movieTmdbIdInput.value ? Number(els.movieTmdbIdInput.value) : null,
      type = els.movieMediaTypeInput.value === 'tv' ? 'tv' : 'movie';
    let m = editingId ? getState().movies.find(x => x.id === editingId) : null;
    if (!m && tmdbId)
      m = getState().movies.find(x => Number(x.info?.tmdbId) === tmdbId && x.mediaType === type);
    if (!m) {
      m = normalizeMovie({ id: uid(), mediaType: type });
      getState().movies.push(m);
    }
    Domain.setTmdbAssociation(m, type, tmdbId);
    m.info.title = title;
    m.info.originalTitle = els.movieOriginalTitleInput.value.trim();
    m.info.year = els.movieYearInput.value ? Number(els.movieYearInput.value) : null;
    m.info.releaseDate = els.movieReleaseDateInput.value || '';
    m.info.firstAirDate = type === 'tv' ? els.movieReleaseDateInput.value || '' : '';
    m.info.lastAirDate = type === 'tv' ? els.movieLastAirDateInput.value || '' : '';
    m.info.numberOfSeasons =
      type === 'tv' && els.movieSeasonsInput.value !== '' ? Number(els.movieSeasonsInput.value) : null;
    m.info.numberOfEpisodes =
      type === 'tv' && els.movieEpisodesInput.value !== '' ? Number(els.movieEpisodesInput.value) : null;
    m.info.tvStatus = type === 'tv' ? els.movieTvStatusInput.value.trim() : '';
    m.info.runtime = els.movieRuntimeInput.value ? Number(els.movieRuntimeInput.value) : null;
    m.info.tmdbId = tmdbId;
    m.info.directors = splitList(els.movieDirectorInput.value);
    m.info.countries = splitList(els.movieCountryInput.value);
    m.info.genres = splitList(els.movieGenresInput.value);
    m.info.overview = els.movieOverviewInput.value.trim();
    m.info.posterUrl = els.moviePosterInput.value.trim();
    m.personal.status = els.movieStatusInput.value;
    m.personal.rating = els.movieRatingInput.value !== '' ? Number(els.movieRatingInput.value) : null;
    m.personal.tags = splitList(els.movieTagsInput.value);
    if (m.personal.status === 'watched' && !m.watchHistory.length)
      m.watchHistory = [{ date: localToday(), rating: m.personal.rating, note: '', venue: '' }];
    m.updatedAt = new Date().toISOString();
    if (m.info.tmdbId && !movieNeedsTmdb(m)) removeMatchRow(m.id);
    commit();
    els.movieModal.close();
    toastMsg(`《${title}》已保存 · ${mediaTypeLabel(m)}${tmdbId ? ' · TMDb 已关联' : ''}`);
  }
  function deleteEditing() {
    if (!editingId) return;
    const m = getState().movies.find(x => x.id === editingId);
    if (!m) return;
    if (!confirm(`删除《${m.info.title}》？`)) return;
    getState().movies = getState().movies.filter(x => x.id !== m.id);
    unselect(m.id);
    commit();
    els.movieModal.close();
    toastMsg('已删除作品');
  }

  function bind() {
    els.addMovieBtn.addEventListener('click', () => openMovieModal());
    els.quickAdd.addEventListener('click', () => openMovieModal());
    els.movieModalClose.addEventListener('click', () => els.movieModal.close());
    els.movieCancelBtn.addEventListener('click', () => els.movieModal.close());
    els.movieDeleteBtn.addEventListener('click', deleteEditing);
    els.movieForm.addEventListener('submit', e => {
      e.preventDefault();
      saveMovieFromModal();
    });
    els.movieMediaTypeInput.addEventListener('change', () => {
      updateMovieModalType();
      renderTmdbCandidates([]);
      setTmdbSearchState('');
    });
    els.tmdbMovieSearchBtn.addEventListener('click', searchTmdbMovie);
    els.tmdbMovieQuery.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        searchTmdbMovie();
      }
    });
    els.tmdbMovieResults.addEventListener('click', e => {
      const btn = e.target.closest('[data-tmdb-use]');
      if (btn) applyTmdbMovie(btn.dataset.tmdbUse, btn.dataset.tmdbType);
    });
  }
  return Object.freeze({ bind, open: openMovieModal });
};
