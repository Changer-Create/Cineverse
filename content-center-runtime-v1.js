(() => {
  'use strict';
  if (window.__CINEVERSE_CONTENT_RUNTIME_V1__) return;
  window.__CINEVERSE_CONTENT_RUNTIME_V1__ = true;

  // Group tags in parser order. Some adapters depend on earlier synchronous registrations.
  const isAdminConsole = /(?:^|\/)(?:admin-console)\.html$/i.test(location.pathname);
  document.write([
    '<link rel="stylesheet" href="settings-responsive.css?v=7e0dd8ba82a7">',
    '<link rel="stylesheet" href="large-screen-layout-v1.css?v=3651ed478397">',
    '<link rel="stylesheet" href="approved-layout-v1.css?v=d72d12f95aee">',
    '<script src="global-config-sync.js?v=c09de86ee609"></script>',
    '<script src="site-brand.js?v=87c5de62e5c5"></script>',
    '<script src="nav-order.js?v=dd231d87e172"></script>'
  ].join(''));
  if (isAdminConsole) {
    document.documentElement.style.visibility = 'hidden';
    let token = '';
    try {
      token = sessionStorage.getItem('movie-collection-admin-session-v1') || '';
    } catch {}
    if (!token) {
      location.replace('admin.html');
      return;
    }
    document.write('<script src="admin-auth.js?v=b82a752899f6"></script>');
  }
  if (!window.CineverseScoreCachePolicy) document.write('<script src="score-cache-policy-v1.js?v=5b6c3b84f0eb"></script>');
  if (!window.CineversePublicScoreService) document.write('<script src="public-score-service-v1.js?v=a490f167f4e3"></script>');
  document.write([
    '<script src="content-observer-shield.js?v=69e9a0475459"></script>',
    '<script src="content-center-core.js?v=6761320255f0"></script>',
    '<script src="content-compat.js?v=ae5a2bd7397c"></script>',
    '<script src="content-schema-extra.js?v=101f7e01635e"></script>',
    '<script src="content-schema-guard.js?v=ca27e093d176"></script>',
    '<script src="sidebar-quote-layout.js?v=91c8dc75e61a"></script>',
    '<script src="quote-library-plus100.js?v=a23bdc523aa2"></script>',
    '<script src="radar-20.js?v=90d7571aff2e"></script>',
    '<script src="detail-page-unified-v1.js?v=a8117bd93d48"></script>',
    '<script src="radar-experience-v3.js?v=34a7e1fc1f56"></script>',
    '<link rel="stylesheet" href="library-card-system-v2.css?v=b41ac2fdc482">',
    '<script src="library-card-system-v1.js?v=10b68896a88e"></script>',
    '<script src="library-manual-filter-picker-v1.js?v=2176aade4325"></script>',
    '<script src="library-filter-system-v1.js?v=098acdf4dc75"></script>',
    '<script src="tmdb-alias-match.js?v=4a4500b833da"></script>',
    '<script src="rating-sync-v3.js?v=1b6da0bef0f7"></script>',
    '<script src="watch-record-edit-v1.js?v=f6bb2ad348ef"></script>',
    '<script src="watch-scene-label-direct-v1.js?v=aae33815dcb5"></script>',
    '<script src="watch-history-pagination-v1.js?v=673874450df9"></script>',
    '<script src="cloud-pending-volatile-v1.js?v=74b916ce22ec"></script>',
    '<script src="cloud-auth-v5.js?v=62ba4582658c"></script>',
    '<script src="bug-feedback-v1.js?v=9a57e0de2ced"></script>',
    '<script src="global-tmdb-search-v3.js?v=6b03c1dc8ad4"></script>',
    '<script src="library-action-bar-v1.js?v=041f81419d32"></script>'
  ].join(''));
  document.write('<link rel="stylesheet" href="typography-v1.css?v=24bbab29372c">');
  if (document.documentElement.classList.contains('cineverse-app')) {
    if (/[?&]contentEdit=1(?:&|$)/.test(location.search || '')) {
      document.write('<script data-visual-copy-editor="1" src="visual-copy-editor.js?v=3e337c067918"></script>');
    } else {
      try { sessionStorage.removeItem('movie-collection-content-visual-edit-v1'); } catch {}
    }
    document.write('<link rel="stylesheet" href="responsive-ui-v1.css?v=e9e03bb67cb0">');
    document.write('<link rel="stylesheet" href="product-ui-v1.css?v=1f5581691964">');
  }
  if (isAdminConsole) document.write([
    '<script src="admin-brand.js?v=4dfc15531167"></script>',
    '<script src="admin-nav.js?v=517de7f447c8"></script>'
  ].join(''));
})();
