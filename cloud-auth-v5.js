(() => {
  'use strict';
  if (/(?:^|\/)(?:admin|admin-console)\.html$/i.test(location.pathname)) return;

  const APP_KEY = 'movie-collection-v2';
  const OWNER_KEY = 'movie-cloud-owner-v1';
  const LAST_SYNC_KEY = 'movie-cloud-last-sync-v1';
  const DIRTY_KEY = 'movie-cloud-dirty-v1';
  const PENDING_KEY = 'movie-cloud-pending-v1';
  const BASELINE_KEY = 'movie-cloud-baseline-fingerprint-v1';
  const PUBLIC_CONFIG = window.CineversePublicConfig || {};
  const SUPABASE_URL = PUBLIC_CONFIG.supabaseUrl || '';
  const SUPABASE_PUBLISHABLE_KEY = PUBLIC_CONFIG.supabasePublishableKey || '';
  const APP_URL = PUBLIC_CONFIG.publicAppUrl || '';

  let client = null;
  let currentUser = null;
  let suppressUpload = false;
  let uploadTimer = 0;
  let syncPromise = null;
  let syncing = false;
  let lastSyncError = '';
  let pendingApply = false;
  let pendingConflict = false;
  let localRevision = 0;
  let uploadRequested = false;
  let contextVersion = 0;
  let syncPromiseContext = null;
  let uploadRequestedContextVersion = 0;

  function activeContext() { return { userId: currentUser?.id || '', contextVersion }; }
  function isContextActive(context) { return Boolean(context?.userId) && context.contextVersion === contextVersion && currentUser?.id === context.userId; }
  function beginUserContext(user) {
    const changed = currentUser?.id !== user?.id;
    contextVersion += 1; currentUser = user || null;
    if (changed) window.dispatchEvent(new Event('cineverse:account-change'));
    localRevision=0; uploadRequestedContextVersion=0; clearTimeout(uploadTimer); syncPromiseContext=null; return activeContext(); }
  const $ = id => document.getElementById(id);
  const safeParse = raw => { try { return JSON.parse(raw); } catch { return null; } };
  const escapeHtml = value => String(value ?? '').replace(/[&<>"]/g,ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[ch]);
  const localData = () => safeParse(localStorage.getItem(APP_KEY));
  const hasUsableData = data => data && typeof data === 'object' && Array.isArray(data.movies);
  const ts = value => {
    const n = Date.parse(value || '');
    return Number.isFinite(n) ? n : 0;
  };
  const stableValue = value => {
    if (Array.isArray(value)) return value.map(stableValue);
    if (value && typeof value === 'object') {
      const out = {};
      for (const key of Object.keys(value).sort()) out[key] = stableValue(value[key]);
      return out;
    }
    return value;
  };
  function fingerprint(data) {
    const text = JSON.stringify(stableValue({ data }));
    let h1 = 0xdeadbeef ^ 0x9e3779b9;
    let h2 = 0x41c6ce57 ^ 0x85ebca6b;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return `${text.length}:${(h2 >>> 0).toString(36)}:${(h1 >>> 0).toString(36)}`;
  }

  function readBaseline(userId=currentUser?.id) {
    const value = safeParse(localStorage.getItem(BASELINE_KEY));
    if (!value || !userId || value.userId !== userId || !value.fingerprint) return null;
    return value;
  }
  function writeBaseline(userId,data,updatedAt='') {
    if (!userId || !hasUsableData(data)) return;
    localStorage.setItem(BASELINE_KEY,JSON.stringify({
      userId,
      fingerprint:fingerprint(data),
      updated_at:updatedAt || localStorage.getItem(LAST_SYNC_KEY) || '',
      saved_at:new Date().toISOString()
    }));
  }
  function readPendingCloud(userId=currentUser?.id) {
    const pending = safeParse(localStorage.getItem(PENDING_KEY));
    if (!pending || !userId || pending.userId !== userId || !hasUsableData(pending.data_json)) return null;
    return pending;
  }
  function restorePendingCloud(userId=currentUser?.id) {
    const pending = readPendingCloud(userId);
    pendingApply = Boolean(pending);
    pendingConflict = Boolean(pending?.conflict);
    return pending;
  }
  function clearPendingCloud(userId=currentUser?.id,context=null) {
    const pending=safeParse(localStorage.getItem(PENDING_KEY));
    if (!pending || !userId || pending.userId===userId) localStorage.removeItem(PENDING_KEY);
    if (!context || isContextActive(context)) { pendingApply=false; pendingConflict=false; }
  }
  function commitSyncedState(userId,data,updatedAt='',context=null) {
    if (context && !isContextActive(context)) return false;
    const stamp=updatedAt || new Date().toISOString(); localStorage.setItem(OWNER_KEY,userId); localStorage.setItem(LAST_SYNC_KEY,stamp); writeBaseline(userId,data,stamp); localStorage.removeItem(DIRTY_KEY); clearPendingCloud(userId,context); lastSyncError=''; return true;
  }

  function toast(message) {
    const el = $('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove('show'), 3600);
  }
  function friendlyError(error) {
    const message = String(error?.message || error || '未知错误');
    if (/Invalid login credentials/i.test(message)) return '邮箱或密码不正确';
    if (/Email not confirmed/i.test(message)) return '请先前往邮箱完成验证';
    if (/User already registered/i.test(message)) return '这个邮箱已经注册，可以直接登录';
    if (/Password should be at least/i.test(message)) return '密码至少需要 6 位';
    if (/rate limit/i.test(message)) return '操作太频繁，请稍后再试';
    if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return '网络连接失败，请稍后重试';
    return message;
  }
  function formatTime(iso) {
    if (!iso) return '尚未同步';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '尚未同步';
    return `最近同步 ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
  }

  function loadSupabase() {
    if (window.supabase?.createClient) return Promise.resolve(window.supabase);
    return new Promise((resolve,reject) => {
      const existing = document.querySelector('script[data-movie-supabase]');
      if (existing) {
        if (window.supabase?.createClient) return resolve(window.supabase);
        existing.addEventListener('load',() => resolve(window.supabase),{ once:true });
        existing.addEventListener('error',() => reject(new Error('Supabase SDK 加载失败')),{ once:true });
        return;
      }
      const script = document.createElement('script');
      script.dataset.movieSupabase = '1';
      // Keep third-party executable code on a reviewed, immutable release rather
      // than silently accepting every future major-compatible CDN update.
      script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4';
      script.async = true;
      script.onload = () => window.supabase?.createClient ? resolve(window.supabase) : reject(new Error('Supabase SDK 未加载'));
      script.onerror = () => reject(new Error('Supabase SDK 加载失败'));
      document.head.appendChild(script);
    });
  }

  function injectStyles() {
    if ($('movieCloudAuthStyle')) return;
    const style = document.createElement('style');
    style.id = 'movieCloudAuthStyle';
    style.textContent = `
      .profile[data-cloud-account]:hover{border-color:var(--ui-action)}
      .profile[data-cloud-account] .avatar{position:relative}
      .profile[data-cloud-account] .avatar::after{content:'';position:absolute;right:-1px;bottom:1px;width:8px;height:8px;border-radius:50%;background:#7d8aa8;border:2px solid #0b1530;box-sizing:content-box}
      .profile[data-cloud-account].cloud-online .avatar::after{background:#62d2a2;box-shadow:0 0 9px rgba(98,210,162,.5)}
      .profile[data-cloud-account].cloud-syncing .avatar::after{background:#f5c66c;box-shadow:0 0 9px rgba(245,198,108,.45)}
      #movieAccountDialog{width:min(470px,calc(100vw - 28px));border:1px solid rgba(161,179,255,.22);border-radius:22px;background:var(--ui-surface);color:var(--ui-fg);padding:0;box-shadow:0 32px 90px rgba(0,0,0,.55);overflow:hidden}
      #movieAccountDialog::backdrop{background:rgba(2,6,17,.72);backdrop-filter:blur(7px)}
      .movie-account-head{padding:24px 25px 16px;border-bottom:1px solid rgba(161,179,255,.12);display:flex;align-items:flex-start;justify-content:space-between;gap:16px}
      .movie-account-kicker{font-size:var(--text-caption);color:var(--ui-note);letter-spacing:.16em}.movie-account-head h3{margin:7px 0 4px;font-size:var(--text-dialog)}.movie-account-head p{margin:0;color:var(--ui-note);font-size:var(--text-body);line-height:var(--leading-body)}
      .movie-account-close{width:34px;height:34px;border-radius:10px;border:1px solid rgba(161,179,255,.15);background:var(--ui-tint);color:var(--ui-action)}
      .movie-account-body{padding:20px 25px 25px}.movie-auth-tabs{display:grid;grid-template-columns:1fr 1fr;background:var(--ui-tint);border:1px solid rgba(161,179,255,.12);border-radius:12px;padding:3px;margin-bottom:17px}
      .movie-auth-tab{height:34px;border:0;border-radius:9px;background:var(--ui-surface);color:var(--ui-note)}.movie-auth-tab.active{background:var(--ui-primary);color:#fff;font-weight:700;box-shadow:inset 0 0 0 2px var(--ui-action)}
      .movie-auth-field{margin-top:12px}.movie-auth-field label{display:block;color:var(--ui-fg);font-size:var(--text-control);margin:0 0 6px}
      .movie-auth-input{width:100%;height:43px;border:1px solid rgba(161,179,255,.17);border-radius:12px;background:var(--ui-surface);outline:0;color:var(--ui-fg);padding:0 12px}.movie-auth-input:focus{border-color:rgba(159,124,255,.52);box-shadow:0 0 0 3px rgba(159,124,255,.08)}
      .movie-auth-submit{width:100%;height:42px;margin-top:17px;border:1px solid rgba(168,143,255,.35);border-radius:12px;background:var(--ui-primary);color:#fff;font-weight:600}.movie-auth-submit:disabled{opacity:.8;cursor:wait}
      .movie-auth-status{min-height:19px;margin-top:10px;color:var(--ui-note);font-size:var(--text-body);line-height:var(--leading-body)}.movie-auth-status.error{color:var(--ui-danger)}
      .movie-account-card{border:1px solid rgba(161,179,255,.14);border-radius:16px;background:var(--ui-tint);padding:16px}.movie-account-email{font-size:var(--text-body);color:var(--ui-fg);word-break:break-all}.movie-account-syncstate{margin-top:6px;color:var(--ui-note);font-size:var(--text-caption)}
      .movie-account-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}.movie-account-actions button{height:38px;border-radius:11px;border:1px solid rgba(161,179,255,.17);background:var(--ui-tint);color:var(--ui-action)}.movie-account-actions button.primary{border-color:rgba(159,124,255,.32);background:var(--ui-primary);color:#fff}.movie-account-actions button.danger{color:var(--ui-danger)}.movie-account-actions.has-conflict .danger{grid-column:1/-1}
      .movie-cloud-note{margin-top:13px;padding:11px 12px;border-radius:11px;background:var(--ui-tint);color:var(--ui-note);font-size:var(--text-caption);line-height:var(--leading-caption)}
      @media(max-width:560px){#movieAccountDialog{width:calc(100vw - 18px)}.movie-account-head,.movie-account-body{padding-left:18px;padding-right:18px}}
    `;
    document.head.appendChild(style);
  }

  function ensureDialog() {
    let dialog = $('movieAccountDialog');
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.id = 'movieAccountDialog';
    dialog.setAttribute('aria-labelledby','movieAccountTitle');
    dialog.innerHTML = `<div class="movie-account-head"><div><div class="movie-account-kicker">LIGHT & SHADOW ACCOUNT</div><h3 id="movieAccountTitle">光影账户</h3><p>让你的电影星图跟着账号一起走。</p></div><button class="movie-account-close" type="button" aria-label="关闭光影账户" data-account-close>✕</button></div><div class="account-links"><button type="button" data-account-close data-view-link="settings">设置与数据</button><button type="button" id="bugFeedbackBtn" data-account-close>问题反馈</button></div><div class="movie-account-body" id="movieAccountBody"></div>`;
    document.body.appendChild(dialog);
    return dialog;
  }
  function profileElements() {
    return { wrap:document.querySelector('.profile'), name:$('profileName') || document.querySelector('.profile .name'), role:$('profileRole') || document.querySelector('.profile .role') };
  }
  function renderProfile() {
    const { wrap,name,role } = profileElements();
    if (!wrap) return;
    wrap.dataset.cloudAccount = '1';
    wrap.classList.toggle('cloud-online',Boolean(currentUser) && !syncing);
    wrap.classList.toggle('cloud-syncing',Boolean(currentUser) && syncing);
    wrap.title = currentUser ? '打开光影账户' : '登录并同步光影宇宙';
    if (currentUser) {
      const stateName = localData()?.profile?.name || localData()?.settings?.profileName || '';
      if (name && !stateName) name.textContent = currentUser.email?.split('@')[0] || '我的光影宇宙';
      if (role) role.textContent = syncing ? '云端同步中…' : (lastSyncError ? '云端同步待重试' : (pendingConflict ? '云端与本机冲突' : (pendingApply ? '云端更新待应用' : '云端已同步')));
    } else if (role) role.textContent = '本机数据 · 点击登录';
  }
  function renderSignedOut(mode='login',status='',isError=false) {
    const body = $('movieAccountBody');
    if (!body) return;
    const statusText = status || (mode==='signup'?'注册后请前往邮箱完成验证。':'登录后会自动读取这个账号的云端数据。');
    body.innerHTML = `<div class="movie-auth-tabs"><button type="button" class="movie-auth-tab ${mode==='login'?'active':''}" data-auth-mode="login">登录</button><button type="button" class="movie-auth-tab ${mode==='signup'?'active':''}" data-auth-mode="signup">注册</button></div><form id="movieAuthForm" data-mode="${mode}"><div class="movie-auth-field"><label>邮箱</label><input class="movie-auth-input" id="movieAuthEmail" type="email" autocomplete="email" required placeholder="name@example.com"></div><div class="movie-auth-field"><label>密码</label><input class="movie-auth-input" id="movieAuthPassword" type="password" autocomplete="${mode==='login'?'current-password':'new-password'}" minlength="6" required placeholder="至少 6 位"></div><button class="movie-auth-submit" id="movieAuthSubmit" type="submit">${mode==='login'?'登录光影宇宙':'创建光影账户'}</button><div class="movie-auth-status ${isError?'error':''}" id="movieAuthStatus">${escapeHtml(statusText)}</div></form><div class="movie-cloud-note">云同步保存影视库、评分、观影记录、月度计划、电影雷达和个人设置。每个账号的数据彼此隔离。</div>`;
  }
  function renderSignedIn() {
    const body = $('movieAccountBody');
    if (!body || !currentUser) return;
    const pending = readPendingCloud(currentUser.id);
    pendingApply = Boolean(pending);
    pendingConflict = Boolean(pending?.conflict);
    const actions = pendingConflict
      ? '<button class="primary" type="button" data-account-apply>使用云端</button><button type="button" data-account-force-upload>保留本机</button><button class="danger" type="button" data-account-logout>退出登录</button>'
      : `${pendingApply ? '<button class="primary" type="button" data-account-apply>应用云端数据</button>' : '<button class="primary" type="button" data-account-sync>立即同步</button>'}<button class="danger" type="button" data-account-logout>退出登录</button>`;
    const stateText = pendingConflict ? '云端与本机都有更新，需要选择保留版本' : (pendingApply ? '检测到另一设备的云端更新，等待应用' : (syncing ? '正在同步…' : (lastSyncError ? `同步失败：${friendlyError(lastSyncError)}` : formatTime(localStorage.getItem(LAST_SYNC_KEY) || ''))));
    const note = pendingConflict
      ? '“使用云端”会放弃本机尚未上传的更改；“保留本机”会覆盖云端较新的版本。两种操作都会再次确认。'
      : (pendingApply ? '这里只在云端内容真的发生变化时出现。应用后会替换本机数据并刷新一次。' : '日常本地修改会自动静默同步；只有另一设备同时修改时才需要手动选择版本。');
    body.innerHTML = `<div class="movie-account-card"><div class="movie-account-email">${escapeHtml(currentUser.email)}</div><div class="movie-account-syncstate" id="movieAccountSyncState">${escapeHtml(stateText)}</div><div class="movie-account-actions ${pendingConflict?'has-conflict':''}">${actions}</div></div><div class="movie-cloud-note">${note}</div>`;
  }
  function openDialog() {
    const dialog = ensureDialog();
    const links = dialog.querySelector('.account-links');
    if (sessionStorage.getItem('movie-collection-admin-session-v1') && !links.querySelector('a')) {
      const admin = document.createElement('a');
      admin.href = 'admin-console.html';
      admin.textContent = '管理后台';
      links.appendChild(admin);
    }
    currentUser ? renderSignedIn() : renderSignedOut('login');
    if (!dialog.open) dialog.showModal();
  }

  async function fetchCloudMeta(userId) {
    const { data,error } = await client.from('user_data').select('updated_at').eq('user_id',userId).maybeSingle();
    if (error) throw error;
    return data || null;
  }
  async function fetchCloudRow(userId) {
    const { data,error } = await client.from('user_data').select('data_json,updated_at').eq('user_id',userId).maybeSingle();
    if (error) throw error;
    return data || null;
  }
  function sameCloudVersion(remoteUpdatedAt,baselineUpdatedAt) {
    const remoteTs = ts(remoteUpdatedAt);
    const baselineTs = ts(baselineUpdatedAt);
    return Boolean(remoteTs && baselineTs && remoteTs === baselineTs);
  }
  function stageCloudData(user,row,{ conflict=false,context=null }={}) {
    if (context && !isContextActive(context)) return false;
    const cloud=row?.data_json; if (!hasUsableData(cloud)) return false;
    if (hasUsableData(localData()) && fingerprint(cloud)===fingerprint(localData())) { commitSyncedState(user.id,cloud,row.updated_at||'',context); return false; }
    localStorage.setItem(PENDING_KEY,JSON.stringify({userId:user.id,data_json:cloud,updated_at:row.updated_at||new Date().toISOString(),conflict:Boolean(conflict),staged_at:new Date().toISOString()})); pendingApply=true; pendingConflict=Boolean(conflict); renderProfile(); if ($('movieAccountDialog')?.open) renderSignedIn(); return true;
  }
  function applyPendingCloud() {
    const pending = readPendingCloud();
    if (!pending) {
      clearPendingCloud();
      renderProfile();
      if ($('movieAccountDialog')?.open) renderSignedIn();
      return false;
    }
    if (pending.conflict && !confirm('云端和本机都有尚未合并的更新。使用云端将放弃本机未上传的更改，继续吗？')) return false;
    suppressUpload = true;
    try {
      const gateway = window.CineverseStateGateway;
      if (gateway?.replace) gateway.replace(pending.data_json,{ source:'cloud-auth', reason:'cloud-apply', contextReplace:true });
      else localStorage.setItem(APP_KEY,JSON.stringify(pending.data_json));
      commitSyncedState(currentUser.id,pending.data_json,pending.updated_at || new Date().toISOString());
    } finally { suppressUpload = false; }
    location.reload();
    return true;
  }

  async function upsertLocal(data,{ silent=false,userId=currentUser?.id,context=null }={}) {
    const uploadContext = context || activeContext();
    if (!isContextActive(uploadContext) || !userId || uploadContext.userId !== userId) return false;
    const now = new Date().toISOString();
    const { error } = await client.from('user_data').upsert({ user_id:userId,data_json:data,updated_at:now },{ onConflict:'user_id' });
    if (error) throw error;
    if (!isContextActive(uploadContext)) return false;
    if (!commitSyncedState(userId,data,now,uploadContext)) return false;
    if (!silent) toast('云端数据已同步');
    return true;
  }

  async function performSync({silent=false,force=false,startup=false,cloudMeta=null,context=null}={}) { if(!isContextActive(context))return false; const userId=context.userId; const local=localData(); if(!hasUsableData(local))return false; const owner=localStorage.getItem(OWNER_KEY)||''; if(!force&&owner&&owner!==userId)throw new Error('本机数据属于另一个账号，已阻止自动上传'); if(force)return upsertLocal(local,{silent,context}); const baseline=readBaseline(userId),baselineFp=baseline?.fingerprint||'',lastSync=localStorage.getItem(LAST_SYNC_KEY)||'',localFp=fingerprint(local); const meta=cloudMeta||await fetchCloudMeta(userId); if(!isContextActive(context))return false; if(!meta)return upsertLocal(local,{silent:true,context}); if(baselineFp){const stamp=baseline?.updated_at||lastSync;if(sameCloudVersion(meta.updated_at,stamp)){if(localFp===baselineFp)return commitSyncedState(userId,local,meta.updated_at||stamp||new Date().toISOString(),context);clearPendingCloud(userId,context);return upsertLocal(local,{silent:true,context});}} const row=await fetchCloudRow(userId); if(!isContextActive(context))return false; const cloud=row?.data_json;if(!hasUsableData(cloud))return upsertLocal(local,{silent:true,context});const cloudFp=fingerprint(cloud);if(localFp===cloudFp)return commitSyncedState(userId,cloud,row.updated_at||new Date().toISOString(),context);const dirty=localStorage.getItem(DIRTY_KEY)==='1';if(baselineFp){if(cloudFp===baselineFp&&localFp!==baselineFp){clearPendingCloud(userId,context);return upsertLocal(local,{silent:true,context});}if(localFp===baselineFp&&cloudFp!==baselineFp){stageCloudData(currentUser,row,{conflict:false,context});return false;}stageCloudData(currentUser,row,{conflict:true,context});return false;}if(dirty&&(!lastSync||ts(row.updated_at)<=ts(lastSync)+1500)){clearPendingCloud(userId,context);return upsertLocal(local,{silent:true,context});}if(!dirty&&lastSync&&ts(row.updated_at)>ts(lastSync)+500){stageCloudData(currentUser,row,{conflict:false,context});return false;}stageCloudData(currentUser,row,{conflict:true,context});return false; }

  function uploadCurrentData(options={}) { const context=options.context||{...activeContext(),revision:localRevision}; if(!isContextActive(context))return Promise.resolve(false); if(syncPromise&&syncPromiseContext?.contextVersion===context.contextVersion&&isContextActive(syncPromiseContext)){uploadRequestedContextVersion=context.contextVersion;return syncPromise;} uploadRequestedContextVersion=0;syncing=true;lastSyncError='';renderProfile();syncPromiseContext=context;const promise=performSync({...options,context}).catch(error=>{if(!isContextActive(context))return false;lastSyncError=error;localStorage.setItem(DIRTY_KEY,'1');if(!options.silent)toast('同步失败：'+friendlyError(error));return false;}).finally(()=>{if(syncPromiseContext?.contextVersion!==context.contextVersion||!isContextActive(context))return;const changed=localRevision!==context.revision||uploadRequestedContextVersion===context.contextVersion;if(changed)localStorage.setItem(DIRTY_KEY,'1');syncing=false;syncPromise=null;syncPromiseContext=null;restorePendingCloud(context.userId);renderProfile();if($('movieAccountDialog')?.open&&currentUser&&!$('logoutInfo'))renderSignedIn();if(changed&&!lastSyncError){clearTimeout(uploadTimer);const next={...activeContext(),revision:localRevision};uploadTimer=setTimeout(()=>uploadCurrentData({silent:true,context:next}),0);}});syncPromise=promise;return promise; }

  async function forceUploadLocal() {
    const pending = readPendingCloud();
    if (pending?.conflict && !confirm('这会用本机当前数据覆盖云端较新的版本。确认保留本机并覆盖云端吗？')) return false;
    return uploadCurrentData({ force:true,silent:false });
  }
  async function syncBeforeReload() {
    clearTimeout(uploadTimer);
    if (!currentUser) return true;
    if (readPendingCloud(currentUser.id)) return false;
    for (let attempt=0; attempt<3; attempt += 1) {
      if (localStorage.getItem(DIRTY_KEY) !== '1' && !syncPromise) return true;
      const revision = localRevision;
      const ok = await uploadCurrentData({ silent:true });
      if (!ok) return false;
      if (revision === localRevision && localStorage.getItem(DIRTY_KEY) !== '1') return true;
    }
    return false;
  }
  function queueUpload() { const context=activeContext();if(!isContextActive(context)||suppressUpload)return;localRevision+=1;localStorage.setItem(DIRTY_KEY,'1');const pending=readPendingCloud(context.userId);if(pending){pending.conflict=true;localStorage.setItem(PENDING_KEY,JSON.stringify(pending));pendingApply=true;pendingConflict=true;renderProfile();return;}if(syncPromise&&syncPromiseContext?.contextVersion===context.contextVersion){uploadRequestedContextVersion=context.contextVersion;return;}clearTimeout(uploadTimer);const scheduled={...context,revision:localRevision};uploadTimer=setTimeout(()=>{if(isContextActive(scheduled))uploadCurrentData({silent:true,context:scheduled});},500);}

  function installStorageHook() {
    if (Storage.prototype.__movieCloudAuthPatchedV5) return;
    const previousSetItem = Storage.prototype.setItem;
    Object.defineProperty(Storage.prototype,'__movieCloudAuthPatchedV5',{ value:true,configurable:true });
    Storage.prototype.setItem = function(key,value) {
      const result = previousSetItem.call(this,key,value);
      if (this === localStorage && key === APP_KEY && !suppressUpload) queueUpload();
      return result;
    };
  }

  async function reconcileUserData(user,context=activeContext()) { if(!isContextActive(context))return false; const local=localData(),owner=localStorage.getItem(OWNER_KEY)||''; const meta=await fetchCloudMeta(user.id); if(!isContextActive(context))return false; if(!meta){clearPendingCloud(user.id,context);if(hasUsableData(local)){if(owner&&owner!==user.id)throw new Error('本机数据属于另一个账号，已阻止自动上传');await upsertLocal(local,{silent:true,context});}return true;} if(!hasUsableData(local)||(owner&&owner!==user.id)){const row=await fetchCloudRow(user.id);if(!isContextActive(context))return false;if(!hasUsableData(row?.data_json)){clearPendingCloud(user.id,context);if(hasUsableData(local)){if(owner&&owner!==user.id)throw new Error('本机数据属于另一个账号，已阻止自动上传');await upsertLocal(local,{silent:true,context});}return true;}stageCloudData(user,row,{conflict:false,context});return true;} await uploadCurrentData({silent:true,startup:true,cloudMeta:meta,context});return true; }

  async function setUser(user,{reconcile=true}={}) { const context=beginUserContext(user); lastSyncError='';pendingApply=false;pendingConflict=false;if(context.userId)restorePendingCloud(context.userId);renderProfile();if(!context.userId||!reconcile)return;try{await reconcileUserData(user,context);}catch(error){if(!isContextActive(context))return;lastSyncError=error;renderProfile();toast('账号已登录，但云同步失败：'+friendlyError(error));} }

  async function handleAuthSubmit(form) {
    const mode = form.dataset.mode || 'login';
    const email = String($('movieAuthEmail')?.value || '').trim();
    const password = String($('movieAuthPassword')?.value || '');
    if (!email || password.length < 6) return;
    const button = $('movieAuthSubmit');
    const status = $('movieAuthStatus');
    if (button) button.disabled = true;
    if (status) status.textContent = mode === 'login' ? '正在登录…' : '正在创建账号…';
    try {
      if (mode === 'login') {
        const { data,error } = await client.auth.signInWithPassword({ email,password });
        if (error) throw error;
        await setUser(data.user,{ reconcile:true });
        renderSignedIn();
        toast(pendingConflict ? '已登录，云端与本机数据需要处理' : (pendingApply ? '已登录，检测到另一设备的云端更新' : '已登录光影宇宙'));
      } else {
        const { data,error } = await client.auth.signUp({ email,password,options:{ emailRedirectTo:APP_URL } });
        if (error) throw error;
        if (data.session && data.user) {
          await setUser(data.user,{ reconcile:true });
          renderSignedIn();
          toast('光影账户已创建');
        } else renderSignedOut('login','注册成功。请前往邮箱点击验证链接，完成后回来登录。');
      }
    } catch (error) {
      renderSignedOut(mode,friendlyError(error),true);
      const input = $('movieAuthEmail');
      if (input) input.value = email;
    } finally {
      if (button) button.disabled = false;
    }
  }
  function confirmLogout() {
    if (!currentUser) return;
    $('movieAccountBody').innerHTML = `<h4>退出当前账号</h4>
      <p>保留本机片库时，使用此浏览器的人仍能看到你的观影记录。共用设备建议清除本机副本。</p>
      <label class="logout-choice"><input type="checkbox" id="clearOnLogout"> 同时清除此浏览器的片库、个人设置和筛选方案</label>
      <p id="logoutInfo" role="status">只在同步完成后清除本机副本，云端记录会保留。</p>
      <div class="movie-account-actions"><button type="button" data-account-return>取消</button>
      <button type="button" class="danger" data-account-confirm-logout>确认退出</button></div>`;
  }
  async function logout(button) {
    if (!client || !currentUser || button.disabled) return;
    button.disabled = true;
    const context = { ...activeContext(), revision:localRevision };
    const clear = $('clearOnLogout')?.checked;
    const warn = message => {
      if ($('logoutInfo')) $('logoutInfo').textContent = message;
      button.disabled = false;
    };
    try {
      if (!readPendingCloud(currentUser.id) && (clear || localStorage.getItem(DIRTY_KEY) === '1')) {
        await uploadCurrentData({ silent:true, context });
      }
      if (!isContextActive(context)) return;
      const before = localStorage.getItem(APP_KEY);
      if (clear && (syncing || lastSyncError || readPendingCloud(context.userId) || pendingConflict ||
        localStorage.getItem(OWNER_KEY) !== context.userId || localStorage.getItem(DIRTY_KEY) === '1' ||
        readBaseline(context.userId)?.fingerprint !== fingerprint(localData()))) {
        return warn('本机仍有未同步的内容，请先解决同步问题，或选择保留本机数据退出。');
      }
      if (!button.isConnected || !$('movieAccountDialog')?.open) return;
      const { error } = await client.auth.signOut();
      if (error) return warn(`退出失败：${friendlyError(error)}`);
      if (currentUser && !isContextActive(context)) return;
      beginUserContext(null);
      pendingApply = false;
      pendingConflict = false;
      if (clear && before === localStorage.getItem(APP_KEY) && localStorage.getItem(OWNER_KEY) === context.userId) {
        for (const key of [APP_KEY,OWNER_KEY,LAST_SYNC_KEY,DIRTY_KEY,PENDING_KEY,BASELINE_KEY,
          'movie-collection-state-v1','movie-library-filter-schemes-v1']) localStorage.removeItem(key);
        history.replaceState(null, '', location.pathname + '#home');
        location.reload();
        return;
      }
      renderProfile();
      renderSignedOut('login',clear ? '退出期间片库有变化，已保留本机数据。' : '已退出账号。本机数据仍保留在当前浏览器。');
      toast('已退出光影账户');
    } catch (error) { warn(`退出失败：${friendlyError(error)}`); }
  }
  function bindEvents() {
    document.addEventListener('click',event => {
      const profile = event.target.closest?.('.profile[data-cloud-account]');
      if (profile) { event.preventDefault(); openDialog(); return; }
      const mode = event.target.closest?.('[data-auth-mode]');
      if (mode) { event.preventDefault(); renderSignedOut(mode.dataset.authMode === 'signup' ? 'signup':'login'); return; }
      if (event.target.closest?.('[data-account-close]')) { event.preventDefault(); $('movieAccountDialog')?.close(); return; }
      if (event.target.closest?.('[data-account-sync]')) { event.preventDefault(); uploadCurrentData({ silent:false }); return; }
      if (event.target.closest?.('[data-account-apply]')) { event.preventDefault(); applyPendingCloud(); return; }
      if (event.target.closest?.('[data-account-force-upload]')) { event.preventDefault(); forceUploadLocal(); return; }
      if (event.target.closest?.('[data-account-logout]')) { event.preventDefault(); confirmLogout(); return; }
      if (event.target.closest?.('[data-account-return]')) { renderSignedIn(); return; }
      const logoutButton = event.target.closest?.('[data-account-confirm-logout]');
      if (logoutButton) { event.preventDefault(); logout(logoutButton); }
    });
    document.addEventListener('submit',event => {
      const form = event.target.closest?.('#movieAuthForm');
      if (!form) return;
      event.preventDefault();
      handleAuthSubmit(form);
    });
    window.addEventListener('online',() => {
      if (currentUser && !readPendingCloud(currentUser.id) && localStorage.getItem(DIRTY_KEY) === '1') uploadCurrentData({ silent:true });
    });
    document.addEventListener('visibilitychange',() => {
      if (document.visibilityState === 'hidden' && currentUser && !readPendingCloud(currentUser.id) && localStorage.getItem(DIRTY_KEY) === '1') uploadCurrentData({ silent:true });
    });
  }

  async function boot() {
    injectStyles();
    ensureDialog();
    installStorageHook();
    bindEvents();
    renderProfile();
    try {
      await loadSupabase();
      client = window.supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{ auth:{ persistSession:true,autoRefreshToken:true,detectSessionInUrl:true } });
      window.MovieCloudAccount = {
        client,
        sync:(options={}) => uploadCurrentData({ silent:false,...options }),
        syncNow:(options={}) => uploadCurrentData({ silent:true,...options }),
        syncBeforeReload,
        open:openDialog,
        getState:() => ({ syncing,pendingApply,pendingConflict,dirty:localStorage.getItem(DIRTY_KEY)==='1',lastSync:localStorage.getItem(LAST_SYNC_KEY)||'',contextVersion }),
        getContext: () => activeContext(),
        isContextActive
      };
      client.auth.onAuthStateChange((event,session) => {
        if (event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') return;
        const next = session?.user || null;
        if (next?.id === currentUser?.id) { renderProfile(); return; }
        setUser(next,{ reconcile:Boolean(next) });
      });
      const { data:{ session } } = await client.auth.getSession();
      await setUser(session?.user || null,{ reconcile:true });
    } catch (error) {
      lastSyncError = error;
      const { role } = profileElements();
      if (role) role.textContent = '账号服务暂不可用';
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',boot,{ once:true });
  else boot();
})();
