/**
 * Theme management (shared)
 * - Supports app theme (light/dark/system) for dashboard + auth + landing
 * - Supports accent color theme
 * - Supports public profile themes via data-theme on <html data-page="public-profile">
 */
(function () {
  const STORAGE_KEY = 'linkloom_app_theme'; // 'system' | 'light' | 'dark'
  const ACCENT_KEY = 'linkloom_accent'; // 'sage' etc
  const VALID_ACCENTS = ['sage', 'slate', 'dusk', 'sand', 'ocean', 'forest', 'rose', 'terracotta'];

  function getSystemScheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function getStoredAppTheme() {
    const v = localStorage.getItem(STORAGE_KEY);
    return (v === 'light' || v === 'dark' || v === 'system') ? v : 'system';
  }

  function getStoredAccent() {
    const v = localStorage.getItem(ACCENT_KEY);
    return VALID_ACCENTS.includes(v) ? v : 'sage';
  }

  function resolveScheme(appTheme) {
    if (appTheme === 'light' || appTheme === 'dark') return appTheme;
    return getSystemScheme();
  }

  function applyAppTheme(appTheme, accent) {
    const root = document.documentElement;
    // Don't override public profile page theme attribute
    if (root.dataset.page === 'public-profile') return;
    const resolved = resolveScheme(appTheme);
    root.dataset.colorScheme = resolved;
    root.dataset.appTheme = appTheme;
    root.dataset.accent = accent || getStoredAccent();
    // Update meta theme-color for nicer browser UI
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#161a19' : '#5f7a6a');
  }

  function setAppTheme(appTheme) {
    localStorage.setItem(STORAGE_KEY, appTheme);
    applyAppTheme(appTheme, getStoredAccent());
    window.dispatchEvent(new CustomEvent('linkloom:themechange', { detail: { appTheme, scheme: resolveScheme(appTheme), accent: getStoredAccent() } }));
  }

  function setAccent(accent) {
    if (!VALID_ACCENTS.includes(accent)) return;
    localStorage.setItem(ACCENT_KEY, accent);
    applyAppTheme(getStoredAppTheme(), accent);
    window.dispatchEvent(new CustomEvent('linkloom:themechange', { detail: { appTheme: getStoredAppTheme(), scheme: resolveScheme(getStoredAppTheme()), accent } }));
  }

  function toggleLightDark() {
    const current = resolveScheme(getStoredAppTheme());
    setAppTheme(current === 'dark' ? 'light' : 'dark');
  }

  // Initial apply (skip public profile pages)
  const root = document.documentElement;
  if (root.dataset.page !== 'public-profile') {
    // Apply as early as possible
    applyAppTheme(getStoredAppTheme(), getStoredAccent());
    // React to system changes when in "system" mode
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = () => {
        if (getStoredAppTheme() === 'system') applyAppTheme('system', getStoredAccent());
      };
      if (mq.addEventListener) mq.addEventListener('change', handler);
      else if (mq.addListener) mq.addListener(handler);
    }
  }

  window.LinkloomTheme = {
    getAppTheme: getStoredAppTheme,
    getAccent: getStoredAccent,
    getResolvedScheme: () => resolveScheme(getStoredAppTheme()),
    setAppTheme,
    setAccent,
    toggleLightDark,
    VALID_ACCENTS,
  };
})();
