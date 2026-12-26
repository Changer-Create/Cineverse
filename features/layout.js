// Track scrollable regions and reserve space for the mobile dock and batch toolbar.
'use strict';
CineverseFeatures.layout = function createLayout({ $, elements }) {
  const els = elements('libraryView', 'batchBar');

  // Re-evaluate when content changes or a cached view becomes visible.
  const panRegions = document.querySelectorAll('[data-pan-hint]');
  function updatePanHint(region) {
    const hint = $(region.dataset.panHint);
    const overflow = region.clientWidth > 0 && region.scrollWidth > region.clientWidth + 1;
    hint.hidden = !overflow;
    if (overflow) {
      region.tabIndex = 0;
      region.setAttribute('aria-describedby', hint.id);
    } else {
      region.removeAttribute('tabindex');
      region.removeAttribute('aria-describedby');
    }
  }
  const panObserver = new ResizeObserver(entries => entries.forEach(entry => updatePanHint(entry.target)));
  for (const region of panRegions) {
    panObserver.observe(region);
    new MutationObserver(() => updatePanHint(region)).observe(region, { childList: true, subtree: true });
    region.addEventListener('keydown', event => {
      if (event.target !== region || region.tabIndex !== 0) return;
      const step = Math.max(80, Math.round(region.clientWidth * 0.75));
      const moves = { ArrowLeft: -step, ArrowRight: step, Home: -region.scrollWidth, End: region.scrollWidth };
      if (!Object.hasOwn(moves, event.key)) return;
      event.preventDefault();
      region.scrollBy({ left: moves[event.key], behavior: 'instant' });
    });
  }
  const dock = document.querySelector('.sidebar');
  function updateDockSpace() {
    const dockHeight = matchMedia('(max-width:680px)').matches ? dock.offsetHeight : 0;
    document.documentElement.style.setProperty('--dock-height', dockHeight + 'px');
    els.libraryView.style.setProperty('--batch-height', els.batchBar.offsetHeight + 'px');
  }
  const dockObserver = new ResizeObserver(updateDockSpace);
  dockObserver.observe(dock);
  dockObserver.observe(els.batchBar);
  window.addEventListener('resize', updateDockSpace);
};
