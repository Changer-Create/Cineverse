// Appearance, profile, local maintenance and TMDb connection checks.
'use strict';
CineverseFeatures.settings = function createSettings(
  { getState, save, commit, toastMsg, elements },
  { tmdb }
) {
  const { tmdbFetch, tmdbImage } = tmdb;
  const { normalizeSettings } = window.CineverseState;
  const { DEFAULT_SETTINGS, THEME_PRESETS, EMPTY_HOME } = window.CineverseAppConstants;
  const els = elements(
    'settingsLegacySeedStatus',
    'profileName',
    'profileRole',
    'homeGreetingName',
    'profileAvatar',
    'sidebarBrandTitle',
    'sidebarBrandSubtitle',
    'settingsProfileName',
    'settingsProfileRole',
    'settingsProfilePreviewName',
    'settingsProfilePreviewRole',
    'settingsProfileAvatarPreview',
    'imageCropStage',
    'imageCropImage',
    'imageCropZoom',
    'imageCropTitle',
    'imageCropDialog',
    'settingsTmdbLanguage',
    'settingsDoubanMode',
    'settingsDoubanAutoTmdb',
    'settingsDoubanSyncWatchDate',
    'settingsDoubanLast',
    'settingsWallpaperPreview',
    'settingsMovieCount',
    'settingsWatchCount',
    'settingsPlanCount',
    'settingsRadarCount',
    'settingsStorageCopy',
    'settingsLastUpdated',
    'settingsTmdbStatus',
    'settingsSelfTestTmdb',
    'settingsSaveProfile',
    'settingsProfileAvatarFile',
    'settingsProfileAvatarClear',
    'imageCropReset',
    'imageCropClose',
    'imageCropCancel',
    'imageCropApply',
    'settingsResetAppearance',
    'settingsWallpaperFile',
    'settingsWallpaperClear',
    'settingsTestTmdb',
    'settingsCleanupLegacySeed',
    'settingsClearData'
  );

  const { app: V2_KEY } = window.CineverseState.keys;
  function hexToRgb(hex) {
    const v = String(hex || '#9f7cff').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(v)) return { r: 159, g: 124, b: 255 };
    return { r: parseInt(v.slice(0, 2), 16), g: parseInt(v.slice(2, 4), 16), b: parseInt(v.slice(4, 6), 16) };
  }
  function shadeHex(hex, amount) {
    const { r, g, b } = hexToRgb(hex),
      cl = x => Math.max(0, Math.min(255, x));
    return (
      '#' +
      [cl(r + amount), cl(g + amount), cl(b + amount)]
        .map(x => Math.round(x).toString(16).padStart(2, '0'))
        .join('')
    );
  }
  function applyAppearance() {
    getState().settings = normalizeSettings(getState().settings);
    const st = getState().settings,
      p = THEME_PRESETS[st.themePreset] || THEME_PRESETS.nebula,
      root = document.documentElement,
      accent = st.accentColor || p.purple,
      op = Math.max(0.45, Math.min(0.94, Number(st.panelOpacity || 72) / 100));
    root.style.setProperty('--bg-0', p.bg0);
    root.style.setProperty('--bg-1', p.bg1);
    root.style.setProperty('--bg-2', p.bg2);
    root.style.setProperty('--purple', accent);
    root.style.setProperty('--purple-2', p.purple2 || shadeHex(accent, -38));
    root.style.setProperty('--blue', p.blue);
    root.style.setProperty('--cyan', p.cyan);
    root.style.setProperty('--gold', p.gold);
    root.style.setProperty('--gold-2', p.gold2 || p.gold);
    root.style.setProperty('--text', p.text || '#f7f3ff');
    root.style.setProperty('--muted', p.muted || '#aab3cf');
    root.style.setProperty('--muted-2', p.muted2 || '#7f8aaa');
    root.style.setProperty('--line', p.line || 'rgba(161,179,255,.16)');
    root.style.setProperty('--line-bright', p.lineBright || 'rgba(173,140,255,.34)');
    root.style.setProperty('--shadow', p.shadow || '0 28px 70px rgba(0,0,0,.28)');
    root.style.setProperty('--panel', `rgba(${p.panelRgb},${op})`);
    root.style.setProperty('--panel-strong', `rgba(${p.panelRgb},${Math.min(0.97, op + 0.18)})`);
    root.style.setProperty('--panel-soft', `rgba(${p.panelRgb},${Math.max(0.35, op - 0.14)})`);
    const themeId = ['forest', 'snow', 'ocean'].includes(st.themePreset) ? st.themePreset : 'star';
    document.body.dataset.uiTheme = themeId;
    root.dataset.uiTheme = themeId;
    root.style.colorScheme = themeId === 'snow' || themeId === 'ocean' ? 'light' : 'dark';
    document.body.classList.toggle('motion-off', !st.motion);
    document.body.classList.toggle('stars-low', st.starDensity === 'low');
    document.body.classList.toggle('stars-high', st.starDensity === 'high');
    const wallpaper = st.wallpaperDataUrl,
      backdrop = document.querySelector('.theme-backdrop');
    if (themeId !== 'star') {
      document.body.style.backgroundImage = 'none';
      document.body.style.backgroundAttachment = 'scroll';
      if (backdrop) {
        const tint =
          themeId === 'forest'
            ? 'linear-gradient(180deg,rgba(4,11,6,.10),rgba(4,10,6,.46))'
            : themeId === 'snow'
              ? 'linear-gradient(180deg,rgba(238,248,255,.04),rgba(222,239,250,.20))'
              : 'linear-gradient(180deg,rgba(246,253,250,.02),rgba(242,249,245,.13))';
        backdrop.style.backgroundImage = wallpaper
          ? `${tint},url(${JSON.stringify(wallpaper).slice(1, -1)})`
          : '';
        backdrop.style.backgroundSize = 'cover';
        backdrop.style.backgroundPosition = 'center';
      }
    } else {
      if (backdrop) backdrop.removeAttribute('style');
      document.body.style.backgroundImage = wallpaper
        ? `linear-gradient(145deg,rgba(4,8,23,.72),rgba(8,18,42,.78)),radial-gradient(circle at 78% 10%,rgba(130,82,255,.18),transparent 25%),url(${JSON.stringify(wallpaper).slice(1, -1)})`
        : `radial-gradient(circle at 78% 10%,rgba(130,82,255,.18),transparent 25%),radial-gradient(circle at 22% 82%,rgba(64,126,255,.13),transparent 32%),linear-gradient(145deg,var(--bg-0),var(--bg-1) 44%,var(--bg-2) 78%,var(--bg-0))`;
      document.body.style.backgroundSize = wallpaper ? 'cover,auto,cover' : 'auto';
      document.body.style.backgroundPosition = wallpaper ? 'center,center,center' : 'center';
      document.body.style.backgroundAttachment = 'fixed';
    }
  }
  const LEGACY_SEED_RATINGS = {
    1: 9.8,
    2: 9.6,
    3: 9.4,
    4: 9.3,
    5: 9.2,
    8: 9,
    9: 8.9,
    11: 8.8,
    13: 9.7,
    15: 8.6,
    16: 8.6,
    18: 8.5,
    19: 9.5,
    20: 9.3,
    21: 9.2,
    22: 9,
    23: 8.7,
    24: 8.6,
    25: 8.5
  };
  function legacySeedIndex(movie) {
    const m = String(movie?.id || '').match(/^demo-(\d+)$/);
    return m ? Number(m[1]) : null;
  }
  function legacySeedSyntheticDate(index) {
    if (!index || !(index in LEGACY_SEED_RATINGS)) return '';
    return `2026-${String(((index - 1) % 7) + 1).padStart(2, '0')}-${String((((index - 1) * 3) % 27) + 1).padStart(2, '0')}`;
  }
  function legacySeedCleanupPreview() {
    let legacyMovies = 0,
      syntheticWatches = 0,
      syntheticPlans = 0;
    for (const m of getState().movies || []) {
      const i = legacySeedIndex(m);
      if (!i) continue;
      legacyMovies++;
      const d = legacySeedSyntheticDate(i),
        r = LEGACY_SEED_RATINGS[i];
      syntheticWatches += (m.watchHistory || []).filter(
        w =>
          d &&
          String(w.date || '') === d &&
          Number(w.rating) === Number(r) &&
          !String(w.venue || '').trim() &&
          !String(w.note || '').trim() &&
          !w.sourceDoubanId
      ).length;
      const seedMonth = String(m.createdAt || '').slice(0, 7);
      if (seedMonth && ['demo-12', 'demo-19', 'demo-20', 'demo-26'].includes(m.id))
        syntheticPlans += (m.plans || []).filter(
          p =>
            p.month === seedMonth &&
            !p.plannedDate &&
            (m.id === 'demo-19' || m.id === 'demo-20' ? p.status === 'completed' : p.status === 'planned')
        ).length;
    }
    return { legacyMovies, syntheticWatches, syntheticPlans };
  }
  function updateLegacySeedStatus() {
    if (!els.settingsLegacySeedStatus) return;
    const x = legacySeedCleanupPreview();
    els.settingsLegacySeedStatus.className =
      'tmdb-status ' + (x.syntheticWatches + x.syntheticPlans ? 'bad' : 'ok');
    els.settingsLegacySeedStatus.textContent = x.legacyMovies
      ? `检测到 ${x.legacyMovies} 条旧版演示来源作品；其中可安全清理 ${x.syntheticWatches} 条虚构观看记录、${x.syntheticPlans} 条演示计划。作品本体不会删除。`
      : '没有检测到旧版演示来源记录。';
  }
  function cleanupLegacySeedArtifacts() {
    const x = legacySeedCleanupPreview();
    if (!(x.syntheticWatches + x.syntheticPlans)) {
      updateLegacySeedStatus();
      toastMsg('没有可安全清理的旧版演示痕迹');
      return;
    }
    if (
      !confirm(
        `将删除 ${x.syntheticWatches} 条可精确识别的旧演示观看记录和 ${x.syntheticPlans} 条演示计划。\n\n不会删除作品本体、豆瓣导入记录或 TMDb 资料。继续吗？`
      )
    )
      return;
    let watches = 0,
      plans = 0;
    for (const m of getState().movies || []) {
      const i = legacySeedIndex(m);
      if (!i) continue;
      const d = legacySeedSyntheticDate(i),
        r = LEGACY_SEED_RATINGS[i],
        before = (m.watchHistory || []).length;
      m.watchHistory = (m.watchHistory || []).filter(
        w =>
          !(
            d &&
            String(w.date || '') === d &&
            Number(w.rating) === Number(r) &&
            !String(w.venue || '').trim() &&
            !String(w.note || '').trim() &&
            !w.sourceDoubanId
          )
      );
      watches += before - m.watchHistory.length;
      const seedMonth = String(m.createdAt || '').slice(0, 7);
      if (seedMonth && ['demo-12', 'demo-19', 'demo-20', 'demo-26'].includes(m.id)) {
        const pb = (m.plans || []).length;
        m.plans = (m.plans || []).filter(
          p =>
            !(
              p.month === seedMonth &&
              !p.plannedDate &&
              (m.id === 'demo-19' || m.id === 'demo-20' ? p.status === 'completed' : p.status === 'planned')
            )
        );
        plans += pb - m.plans.length;
      }
      if (before !== m.watchHistory.length) m.updatedAt = new Date().toISOString();
    }
    commit();
    toastMsg(`已清理 ${watches} 条旧演示观看记录与 ${plans} 条演示计划`);
  }
  function applyProfile() {
    getState().settings = normalizeSettings(getState().settings);
    const st = getState().settings,
      name = String(st.profileName || '电影爱好者').trim() || '电影爱好者',
      role = String(st.profileRole ?? '').trim(),
      avatar = String(st.profileAvatarDataUrl || '');
    if (els.profileName) els.profileName.textContent = name;
    if (els.profileRole) {
      els.profileRole.textContent = role;
      els.profileRole.classList.toggle('hidden', !role);
    }
    if (els.homeGreetingName) els.homeGreetingName.textContent = name;
    if (els.profileAvatar) {
      els.profileAvatar.classList.toggle('has-image', Boolean(avatar));
      els.profileAvatar.style.backgroundImage = avatar ? `url(${JSON.stringify(avatar)})` : '';
    }
  }
  function applyBrand() {
    if (els.sidebarBrandTitle) els.sidebarBrandTitle.textContent = '光影宇宙';
    if (els.sidebarBrandSubtitle) {
      els.sidebarBrandSubtitle.textContent = '定制化影视收藏夹';
      els.sidebarBrandSubtitle.classList.remove('hidden');
    }
    document.title = '光影宇宙';
  }
  let profileDraft = false;
  function updateProfileSettingsUI() {
    const st = normalizeSettings(getState().settings),
      name = String(st.profileName || '电影爱好者'),
      role = String(st.profileRole ?? ''),
      avatar = String(st.profileAvatarDataUrl || '');
    if (!profileDraft && els.settingsProfileName) els.settingsProfileName.value = name;
    if (!profileDraft && els.settingsProfileRole) els.settingsProfileRole.value = role;
    if (els.settingsProfilePreviewName) els.settingsProfilePreviewName.textContent = name || '电影爱好者';
    if (els.settingsProfilePreviewRole) {
      els.settingsProfilePreviewRole.textContent = role;
      els.settingsProfilePreviewRole.classList.toggle('hidden', !role);
    }
    if (els.settingsProfileAvatarPreview) {
      els.settingsProfileAvatarPreview.classList.toggle('has-image', Boolean(avatar));
      els.settingsProfileAvatarPreview.style.backgroundImage = avatar ? `url(${JSON.stringify(avatar)})` : '';
    }
  }
  const imageCropState = {
    target: '',
    source: null,
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    stageSize: 0,
    baseScale: 1,
    outputSize: 320
  };
  function renderImageCrop() {
    const s = imageCropState;
    if (!s.source || !els.imageCropStage) return;
    const size = els.imageCropStage.getBoundingClientRect().width || 360;
    s.stageSize = size;
    const scale = s.baseScale * s.zoom,
      w = s.source.naturalWidth * scale,
      h = s.source.naturalHeight * scale,
      maxX = Math.max(0, (w - size) / 2),
      maxY = Math.max(0, (h - size) / 2);
    s.offsetX = Math.max(-maxX, Math.min(maxX, s.offsetX));
    s.offsetY = Math.max(-maxY, Math.min(maxY, s.offsetY));
    const img = els.imageCropImage;
    img.style.width = `${w}px`;
    img.style.height = `${h}px`;
    img.style.left = `${(size - w) / 2 + s.offsetX}px`;
    img.style.top = `${(size - h) / 2 + s.offsetY}px`;
  }
  function resetImageCrop() {
    const s = imageCropState;
    if (!s.source) return;
    const size = els.imageCropStage.getBoundingClientRect().width || 360;
    s.stageSize = size;
    s.zoom = 1;
    s.offsetX = 0;
    s.offsetY = 0;
    s.baseScale = Math.max(size / s.source.naturalWidth, size / s.source.naturalHeight);
    els.imageCropZoom.value = '1';
    renderImageCrop();
  }
  function openImageCropper(file, target) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('图片无法解析'));
        img.onload = () => {
          imageCropState.target = target;
          imageCropState.source = img;
          imageCropState.outputSize = 320;
          els.imageCropImage.src = reader.result;
          els.imageCropTitle.textContent = '裁切个人头像';
          els.imageCropDialog.showModal();
          requestAnimationFrame(resetImageCrop);
          resolve();
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  function applyImageCrop() {
    const s = imageCropState;
    if (!s.source) return;
    const size = s.stageSize || els.imageCropStage.getBoundingClientRect().width || 360,
      scale = s.baseScale * s.zoom,
      w = s.source.naturalWidth * scale,
      h = s.source.naturalHeight * scale,
      left = (size - w) / 2 + s.offsetX,
      top = (size - h) / 2 + s.offsetY,
      srcX = Math.max(0, -left / scale),
      srcY = Math.max(0, -top / scale),
      srcSize = Math.min(s.source.naturalWidth - srcX, s.source.naturalHeight - srcY, size / scale),
      canvas = document.createElement('canvas');
    canvas.width = canvas.height = s.outputSize;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(s.source, srcX, srcY, srcSize, srcSize, 0, 0, s.outputSize, s.outputSize);
    const data = canvas.toDataURL('image/webp', 0.9);
    getState().settings = normalizeSettings({ ...getState().settings, profileAvatarDataUrl: data });
    save();
    applyProfile();
    updateProfileSettingsUI();
    toastMsg('头像已裁切并保存 ✦');
    els.imageCropDialog.close();
  }
  function saveProfileFromControls() {
    profileDraft = false;
    getState().settings = normalizeSettings({
      ...getState().settings,
      profileName: String(els.settingsProfileName?.value || '').trim() || '电影爱好者',
      profileRole: String(els.settingsProfileRole?.value ?? '').trim()
    });
    save();
    applyProfile();
    updateProfileSettingsUI();
    toastMsg('个人资料已保存 ✦');
  }
  function syncImportSettings(st = getState().settings) {
    els.settingsDoubanMode.value = st.doubanMode || 'auto';
    els.settingsDoubanAutoTmdb.classList.toggle('on', st.doubanAutoTmdb !== false);
    els.settingsDoubanSyncWatchDate.classList.toggle('on', st.doubanSyncWatchDate !== false);
    els.settingsDoubanLast.textContent = st.doubanLastImport
      ? `上次导入 ${String(st.doubanLastImport).slice(0, 16).replace('T', ' ')} · ${st.doubanLastCount || 0} 条`
      : '尚未导入';
  }
  function renderSettings() {
    updateLegacySeedStatus();
    getState().settings = normalizeSettings(getState().settings);
    const st = getState().settings;
    updateProfileSettingsUI();
    document
      .querySelectorAll('[data-theme-preset]')
      .forEach(b => b.classList.toggle('active', b.dataset.themePreset === st.themePreset));
    els.settingsTmdbLanguage.value = st.tmdbLanguage || 'zh-CN';
    syncImportSettings(st);
    /* Wallpaper and profile settings are independent from import defaults. */
    if (st.wallpaperDataUrl) {
      els.settingsWallpaperPreview.classList.add('has-image');
      els.settingsWallpaperPreview.style.backgroundImage = `url(${JSON.stringify(st.wallpaperDataUrl).slice(1, -1)})`;
      els.settingsWallpaperPreview.querySelector('span').textContent = '正在使用自定义壁纸';
    } else {
      els.settingsWallpaperPreview.classList.remove('has-image');
      els.settingsWallpaperPreview.style.backgroundImage = '';
      els.settingsWallpaperPreview.querySelector('span').textContent = '当前使用主题背景';
    }
    updateSettingsStorage();
  }
  function updateSettingsStorage() {
    const movies = getState().movies || [],
      watch = movies.reduce((n, m) => n + (m.watchHistory || []).length, 0),
      plans = movies.reduce((n, m) => n + (m.plans || []).length, 0),
      radar = (getState().home?.radar || []).length,
      raw = localStorage.getItem(V2_KEY) || '',
      bytes = new Blob([raw]).size,
      kb = bytes / 1024;
    if (els.settingsMovieCount) els.settingsMovieCount.textContent = movies.length;
    if (els.settingsWatchCount) els.settingsWatchCount.textContent = watch;
    if (els.settingsPlanCount) els.settingsPlanCount.textContent = plans;
    if (els.settingsRadarCount) els.settingsRadarCount.textContent = radar;
    if (els.settingsStorageCopy)
      els.settingsStorageCopy.textContent = `当前本地数据约 ${kb < 1024 ? kb.toFixed(1) + ' KB' : (kb / 1024).toFixed(2) + ' MB'} · 建议定期导出完整备份。`;
    const latest = movies
      .map(m => m.updatedAt)
      .filter(Boolean)
      .sort()
      .at(-1);
    if (els.settingsLastUpdated)
      els.settingsLastUpdated.textContent = latest ? `最近更新 ${String(latest).slice(0, 10)}` : '暂无更新记录';
  }
  async function testTmdbConnection() {
    getState().settings.tmdbLanguage = els.settingsTmdbLanguage.value || 'zh-CN';
    els.settingsTmdbStatus.className = 'tmdb-status';
    els.settingsTmdbStatus.textContent = '正在连接 TMDb 资料服务…';
    try {
      await tmdbFetch('/configuration');
      els.settingsTmdbStatus.className = 'tmdb-status ok';
      els.settingsTmdbStatus.textContent = '连接成功。TMDb 资料服务已可直接用于搜索、批量补全和电影雷达。';
    } catch (err) {
      els.settingsTmdbStatus.className = 'tmdb-status bad';
      els.settingsTmdbStatus.textContent = `连接失败：${err.message || '代理服务异常'}。`;
    }
  }
  async function runTmdbSelfTest() {
    getState().settings.tmdbLanguage = els.settingsTmdbLanguage.value || 'zh-CN';
    const btn = els.settingsSelfTestTmdb;
    btn.disabled = true;
    const lines = [];
    const show = (ok = false) => {
      els.settingsTmdbStatus.className = 'tmdb-status' + (ok ? ' ok' : '');
      els.settingsTmdbStatus.textContent = lines.join('\n');
    };
    const step = msg => {
      lines.push('… ' + msg);
      show(false);
    };
    const pass = msg => {
      lines[lines.length - 1] = '✓ ' + msg;
      show(false);
    };
    const fail = (msg, err) => {
      lines[lines.length - 1] = '✕ ' + msg + '：' + (err?.message || err || '未知错误');
      els.settingsTmdbStatus.className = 'tmdb-status bad';
      els.settingsTmdbStatus.textContent = lines.join('\n');
    };
    try {
      step('1/5 凭证与 TMDb API 连通性');
      const config = await tmdbFetch('/configuration');
      if (!config?.images?.secure_base_url) throw new Error('configuration 返回异常');
      pass('1/5 API 连通，凭证有效');

      step('2/5 搜索接口（测试词：The Matrix）');
      const search = await tmdbFetch('/search/movie', {
        query: 'The Matrix',
        include_adult: false,
        language: getState().settings.tmdbLanguage || 'zh-CN'
      });
      const hit = (search?.results || []).find(x => x.id) || search?.results?.[0];
      if (!hit?.id) throw new Error('搜索未返回电影结果');
      pass(`2/5 搜索成功，命中 TMDb #${hit.id} · ${hit.title || hit.original_title || '电影'}`);

      step('3/5 电影详情接口');
      const detail = await tmdbFetch(`/movie/${hit.id}`, {
        language: getState().settings.tmdbLanguage || 'zh-CN'
      });
      if (!detail?.id || !detail?.title) throw new Error('详情字段不完整');
      pass(`3/5 详情成功 · ${detail.title}${detail.runtime ? ` · ${detail.runtime} 分钟` : ''}`);

      step('4/5 演职员接口 / 导演识别');
      const credits = await tmdbFetch(`/movie/${hit.id}/credits`, {
        language: getState().settings.tmdbLanguage || 'zh-CN'
      });
      const directors = (credits?.crew || [])
        .filter(x => x.job === 'Director')
        .map(x => x.name)
        .filter(Boolean);
      if (!directors.length) throw new Error('未识别到导演');
      pass(`4/5 演职员成功 · 导演：${directors.join(' / ')}`);

      step('5/5 海报 CDN');
      if (!detail.poster_path) throw new Error('测试电影没有 poster_path');
      const poster = tmdbImage(detail.poster_path, 'w185');
      await new Promise((resolve, reject) => {
        const img = new Image();
        const timer = setTimeout(() => reject(new Error('海报加载超时')), 8000);
        img.onload = () => {
          clearTimeout(timer);
          resolve();
        };
        img.onerror = () => {
          clearTimeout(timer);
          reject(new Error('image.tmdb.org 加载失败'));
        };
        img.src = poster;
      });
      pass('5/5 海报 CDN 加载成功');

      lines.push('✓ 完整自检通过：搜索 → 详情 → 导演 → 海报链路均可用。');
      els.settingsTmdbStatus.className = 'tmdb-status ok';
      els.settingsTmdbStatus.textContent = lines.join('\n');
      save();
      toastMsg('TMDb 完整自检通过');
    } catch (err) {
      if (lines.length && lines[lines.length - 1].startsWith('…'))
        fail(lines[lines.length - 1].replace(/^…\s*/, ''), err);
      else {
        lines.push('✕ 自检失败：' + (err?.message || err));
        els.settingsTmdbStatus.className = 'tmdb-status bad';
        els.settingsTmdbStatus.textContent = lines.join('\n');
      }
    } finally {
      btn.disabled = false;
    }
  }

  function bind() {
    for (const input of [els.settingsProfileName, els.settingsProfileRole]) {
      input?.addEventListener('input', () => { profileDraft = true; });
    }
    window.addEventListener('cineverse:account-change', () => { profileDraft = false; updateProfileSettingsUI(); });
    window.addEventListener('cineverse:backup-restored', () => { profileDraft = false; updateProfileSettingsUI(); });
    const sections = document.querySelectorAll('#settingsView [data-section]');
    for (const button of sections) button.addEventListener('click', () => {
      document.querySelector('#settingsView .settings-layout').dataset.activeSection = button.dataset.section;
      for (const peer of sections) peer.setAttribute('aria-pressed', String(peer === button));
    });
    if (els.settingsSaveProfile) els.settingsSaveProfile.addEventListener('click', saveProfileFromControls);
    if (els.settingsProfileAvatarFile)
      els.settingsProfileAvatarFile.addEventListener('change', async () => {
        const file = els.settingsProfileAvatarFile.files?.[0];
        if (!file) return;
        try {
          await openImageCropper(file, 'profile');
        } catch (err) {
          toastMsg(err.message);
        } finally {
          els.settingsProfileAvatarFile.value = '';
        }
      });
    if (els.settingsProfileAvatarClear)
      els.settingsProfileAvatarClear.addEventListener('click', () => {
        getState().settings = normalizeSettings({ ...getState().settings, profileAvatarDataUrl: '' });
        save();
        applyProfile();
        updateProfileSettingsUI();
        toastMsg('已恢复默认头像');
      });
    els.imageCropZoom.addEventListener('input', () => {
      imageCropState.zoom = Number(els.imageCropZoom.value) || 1;
      renderImageCrop();
    });
    els.imageCropReset.addEventListener('click', resetImageCrop);
    els.imageCropClose.addEventListener('click', () => els.imageCropDialog.close());
    els.imageCropCancel.addEventListener('click', () => els.imageCropDialog.close());
    els.imageCropApply.addEventListener('click', applyImageCrop);
    els.imageCropStage.addEventListener('pointerdown', e => {
      if (!imageCropState.source) return;
      imageCropState.dragging = true;
      imageCropState.lastX = e.clientX;
      imageCropState.lastY = e.clientY;
      els.imageCropStage.classList.add('dragging');
      els.imageCropStage.setPointerCapture?.(e.pointerId);
    });
    els.imageCropStage.addEventListener('pointermove', e => {
      if (!imageCropState.dragging) return;
      imageCropState.offsetX += e.clientX - imageCropState.lastX;
      imageCropState.offsetY += e.clientY - imageCropState.lastY;
      imageCropState.lastX = e.clientX;
      imageCropState.lastY = e.clientY;
      renderImageCrop();
    });
    const endCropDrag = e => {
      imageCropState.dragging = false;
      els.imageCropStage.classList.remove('dragging');
      try {
        els.imageCropStage.releasePointerCapture?.(e.pointerId);
      } catch {}
    };
    els.imageCropStage.addEventListener('pointerup', endCropDrag);
    els.imageCropStage.addEventListener('pointercancel', endCropDrag);
    document.querySelectorAll('[data-theme-preset]').forEach(b =>
      b.addEventListener('click', () => {
        getState().settings = normalizeSettings({
          ...getState().settings,
          themePreset: b.dataset.themePreset,
          accentColor: THEME_PRESETS[b.dataset.themePreset]?.purple || DEFAULT_SETTINGS.accentColor
        });
        save();
        renderSettings();
        applyAppearance();
      })
    );

    els.settingsResetAppearance.addEventListener('click', () => {
      const keep = {
        profileName: getState().settings.profileName,
        profileRole: getState().settings.profileRole,
        profileAvatarDataUrl: getState().settings.profileAvatarDataUrl,
        tmdbLanguage: getState().settings.tmdbLanguage,
        doubanMode: getState().settings.doubanMode,
        doubanAutoTmdb: getState().settings.doubanAutoTmdb,
        doubanSyncWatchDate: getState().settings.doubanSyncWatchDate,
        doubanLastImport: getState().settings.doubanLastImport,
        doubanLastCount: getState().settings.doubanLastCount
      };
      getState().settings = normalizeSettings({ ...keep });
      save();
      applyAppearance();
      renderSettings();
      toastMsg('已恢复默认星空主题');
    });
    els.settingsWallpaperFile.addEventListener('change', () => {
      const f = els.settingsWallpaperFile.files?.[0];
      if (!f) return;
      if (f.size > 1.8 * 1024 * 1024) {
        toastMsg('壁纸建议小于 1.8 MB，避免 localStorage 空间不足');
        els.settingsWallpaperFile.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        getState().settings.wallpaperDataUrl = String(reader.result || '');
        save();
        applyAppearance();
        renderSettings();
        toastMsg('壁纸已保存到本地');
      };
      reader.readAsDataURL(f);
    });
    els.settingsWallpaperClear.addEventListener('click', () => {
      getState().settings.wallpaperDataUrl = '';
      save();
      applyAppearance();
      renderSettings();
      toastMsg('已清除自定义壁纸');
    });
    els.settingsTmdbLanguage.addEventListener('change', () => {
      getState().settings.tmdbLanguage = els.settingsTmdbLanguage.value || 'zh-CN';
      save();
    });
    els.settingsTestTmdb.addEventListener('click', testTmdbConnection);
    els.settingsSelfTestTmdb.addEventListener('click', runTmdbSelfTest);
    if (els.settingsCleanupLegacySeed)
      els.settingsCleanupLegacySeed.addEventListener('click', cleanupLegacySeedArtifacts);
    if (els.settingsClearData)
      els.settingsClearData.addEventListener('click', () => {
        if (
          !confirm(
            '确定清空全部影视、观看记录、月度计划和电影雷达吗？\n\n这个操作不可撤销，建议先导出完整 JSON。'
          )
        )
          return;
        if (!confirm('再次确认：真的要清空全部影视数据？')) return;
        getState().movies = [];
        getState().home = structuredClone(EMPTY_HOME);
        getState().tmdbMatchCenter = window.CineverseState.normalizeMatchCenter();
        commit();
        toastMsg('全部影视数据已清空');
      });
  }
  return Object.freeze({
    bind,
    render: renderSettings, syncImportSettings,
    updateStorage: updateSettingsStorage,
    apply() {
      applyAppearance();
      applyProfile();
      applyBrand();
    }
  });
};
