(function () {
  // Small enhancement: reveal links gracefully when JS is on (they already animate via CSS).
  // Also handle reduced-motion preference by ensuring no scroll-jank.
  const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) {
    document.documentElement.classList.add('reduced-motion');
  }
})();
