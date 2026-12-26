// Sidebar quote selection and the read-only API used by the quote adapters.
'use strict';
CineverseFeatures.quotes = function createQuotes({ elements }) {
  const els = elements('sidebarQuoteText', 'sidebarQuoteCredit', 'quoteNextBtn');

  const VERIFIED_QUOTE_LIBRARY = window.CineverseVerifiedQuotes || [];
  const QUOTE_LAST_KEY = 'movie-collection-v2-last-quote';
  const quoteState = { current: null };
  function quoteCredit(q) {
    if (!q) return '— 光影格言库';
    if (q.type === 'movie_line')
      return `— 《${q.film || '未知影片'}》${q.character ? ` · ${q.character}` : ''}`;
    return `— ${q.author || '未知影人'}`;
  }
  function chooseVerifiedQuote({ avoidCurrent = true } = {}) {
    const lastId = localStorage.getItem(QUOTE_LAST_KEY) || '';
    const currentId = avoidCurrent ? quoteState.current?.id || '' : '';
    let pool = VERIFIED_QUOTE_LIBRARY.filter(q => q.id !== lastId && q.id !== currentId);
    if (!pool.length) pool = VERIFIED_QUOTE_LIBRARY.filter(q => q.id !== currentId);
    if (!pool.length) pool = VERIFIED_QUOTE_LIBRARY;
    const q = pool[Math.floor(Math.random() * pool.length)] || null;
    if (q) {
      quoteState.current = q;
      localStorage.setItem(QUOTE_LAST_KEY, q.id);
      renderSidebarQuote(q);
    }
    return q;
  }
  function renderSidebarQuote(q) {
    if (!q) return;
    if (els.sidebarQuoteText) els.sidebarQuoteText.textContent = `“${q.textZh}”`;
    if (els.sidebarQuoteCredit) els.sidebarQuoteCredit.textContent = quoteCredit(q);
  }
  const MovieQuoteEngine = {
    getAll: () => VERIFIED_QUOTE_LIBRARY.map(q => ({ ...q })),
    getCurrent: () => (quoteState.current ? { ...quoteState.current } : null),
    random: () => chooseVerifiedQuote({ avoidCurrent: true }),
    count: () => VERIFIED_QUOTE_LIBRARY.length
  };

  function bind() {
    if (els.quoteNextBtn)
      els.quoteNextBtn.addEventListener('click', e => {
        e.stopPropagation();
        chooseVerifiedQuote({ avoidCurrent: true });
      });
  }
  return Object.freeze({ bind, api: MovieQuoteEngine });
};
