// Coordinate public score requests for the homepage and detail views.
'use strict';
CineverseFeatures.scores = function createScores() {
  const Domain = window.CineverseDomain;

  const scoreService = () => window.CineversePublicScoreService;
  const publicScoreFor = movie => (scoreService() ? scoreService().read(movie) : Domain.publicScore(movie));
  const publicDisplay = movie =>
    scoreService()?.display?.(movie) || {
      text: publicScoreFor(movie) != null ? `★ ${Number(publicScoreFor(movie)).toFixed(1)}` : '暂未获取',
      title: '评分服务未就绪；上次记录值'
    };
  // Requests are deduplicated by the score service. Two views can name their callbacks
  // identically, so track each callback by identity instead of its JavaScript name.
  const pendingRenders = new WeakMap();
  const refreshPublicScore = (movie, render) => {
    const service = scoreService();
    if (!service?.shouldFetch?.(movie)) return;
    const key = service.scoreKey(movie);
    let pending = pendingRenders.get(render);
    if (!pending) {
      pending = new Set();
      pendingRenders.set(render, pending);
    }
    if (pending.has(key)) return;
    pending.add(key);
    service
      .fetch(movie)
      .then(() => {
        if (service.scoreKey(movie) === key) render();
      })
      .catch(() => {})
      .finally(() => pending.delete(key));
  };

  return Object.freeze({ publicScoreFor, publicDisplay, refreshPublicScore });
};
