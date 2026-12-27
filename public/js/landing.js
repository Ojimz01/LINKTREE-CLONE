(function () {
  // Footer year
  const yearEl = document.getElementById('footer-year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  // Mobile nav
  const toggle = document.getElementById('mobile-nav-toggle');
  const nav = document.getElementById('main-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', () => {
      const open = nav.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    });
    // Close menu when a nav link is clicked
    nav.querySelectorAll('a[href^="#"]').forEach(a => {
      a.addEventListener('click', () => {
        nav.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'Open menu');
      });
    });
  }

  // Theme toggle
  const themeBtn = document.getElementById('landing-theme-toggle');
  function syncThemeBtn() {
    if (!themeBtn || !window.LinkloomTheme) return;
    const scheme = window.LinkloomTheme.getResolvedScheme();
    themeBtn.setAttribute('aria-label', scheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    themeBtn.setAttribute('title', scheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  }
  if (themeBtn && window.LinkloomTheme) {
    syncThemeBtn();
    themeBtn.addEventListener('click', () => {
      window.LinkloomTheme.toggleLightDark();
      syncThemeBtn();
    });
    window.addEventListener('linkloom:themechange', syncThemeBtn);
  }

  // Reveal on scroll
  const revealEls = Array.from(document.querySelectorAll('.reveal'));
  if ('IntersectionObserver' in window && revealEls.length) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    revealEls.forEach(el => io.observe(el));
  } else {
    revealEls.forEach(el => el.classList.add('is-visible'));
  }

  // If signed in, adapt CTAs to point to the dashboard
  fetch('/api/auth/me').then(r => r.json()).then(data => {
    if (!data.user) return;
    document.querySelectorAll('.site-header a[href="/register"], .site-header a[href="/login"], .hero a[href="/register"], .hero a[href="/login"], .section-cta a[href="/register"]').forEach(a => {
      a.setAttribute('href', '/dashboard');
      const span = a.querySelector('.btn-label') || a;
      if (a.classList.contains('btn-primary')) span.textContent = 'Go to dashboard';
      else if (a.textContent.includes('Log in')) span.textContent = 'Dashboard';
    });
  }).catch(() => {});

  // Rotating name in CTA
  const rotator = document.getElementById('cta-name-rotator');
  if (rotator) {
    const names = ['yourname', 'alex', 'studio', 'yourshop', 'janedoe'];
    let idx = 0;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    function rotate() {
      if (mq.matches) return;
      idx = (idx + 1) % names.length;
      rotator.style.opacity = '0';
      setTimeout(() => {
        rotator.textContent = names[idx];
        rotator.style.opacity = '1';
      }, 180);
    }
    rotator.style.transition = 'opacity 180ms ease';
    setInterval(rotate, 2400);
  }
})();
