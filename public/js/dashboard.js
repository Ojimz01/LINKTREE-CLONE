/**
 * Linkloom Dashboard
 */
(() => {
  'use strict';

  // ---------------------------
  // Utilities
  // ---------------------------
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const escapeHtml = (str) => String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  function toast(message, type = 'info') {
    const viewport = $('#toast-viewport');
    if (!viewport || !message) return;
    const el = document.createElement('div');
    el.className = `toast toast-${type === 'error' ? 'error' : type === 'success' ? 'success' : 'info'}`;
    el.innerHTML = `
      <span class="toast-icon" aria-hidden="true">${type === 'success'
        ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>'
        : type === 'error'
        ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/></svg>'
        : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>'}</span>
      <span class="toast-msg">${escapeHtml(message)}</span>
    `;
    viewport.appendChild(el);
    setTimeout(() => {
      el.classList.add('toast-leave');
      setTimeout(() => el.remove(), 400);
    }, 3200);
  }

  async function api(url, options = {}) {
    const opts = { ...options };
    opts.headers = { ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) };
    const res = await fetch(url, { cache: 'no-store', credentials: 'same-origin', ...opts });
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json().catch(() => ({})) : null;
    if (!res.ok) {
      const err = new Error((data && data.error) || `Request failed (${res.status}).`);
      err.status = res.status;
      err.data = data || {};
      throw err;
    }
    return data;
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const str = String(iso);
    const hasZone = /Z$|[+-]\d{2}:?\d{2}$/.test(str);
    const normalized = str.includes('T') ? str : str.replace(' ', 'T');
    const d = new Date(hasZone ? normalized : normalized + 'Z');
    if (Number.isNaN(d.getTime())) return str;
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  }

  function getPublicBase() {
    return window.location.origin;
  }
  function getPublicUrl(username) {
    return `${getPublicBase()}/@${encodeURIComponent(String(username || '').trim().toLowerCase())}`;
  }

  function iconSvg(name) {
    const icons = {
      website: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18Z"/></svg>',
      instagram: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none"/></svg>',
      x: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>',
      youtube: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M23.5 6.2a3 3 0 0 0-2.11-2.13C19.55 3.57 12 3.57 12 3.57s-7.55 0-9.39.5A3 3 0 0 0 .5 6.2 31.2 31.2 0 0 0 0 12a31.2 31.2 0 0 0 .61 5.8 3 3 0 0 0 2.11 2.13c1.84.5 9.39.5 9.39.5s7.55 0 9.39-.5a3 3 0 0 0 2.11-2.13A31.2 31.2 0 0 0 24 12a31.2 31.2 0 0 0-.5-5.8ZM9.55 15.57V8.43L15.82 12l-6.27 3.57Z"/></svg>',
      github: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .5a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58v-2.03c-3.34.73-4.04-1.61-4.04-1.61-.55-1.38-1.33-1.75-1.33-1.75-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5 1 .11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.31-.54-1.54.12-3.21 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6.02 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.67.25 2.9.12 3.21.77.84 1.23 1.91 1.23 3.22 0 4.61-2.8 5.62-5.48 5.92.43.37.82 1.1.82 2.22v3.29c0 .32.21.69.83.58A12 12 0 0 0 12 .5Z"/></svg>',
      linkedin: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M20.45 20.45h-3.55v-5.57c0-1.33-.02-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05c.47-.9 1.64-1.85 3.37-1.85 3.61 0 4.27 2.37 4.27 5.45v6.29ZM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12ZM3.56 20.45h3.56V9H3.56v11.45Z"/></svg>',
      tiktok: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M19 7.5a4.5 4.5 0 0 1-2.7-2.2 4.4 4.4 0 0 1-.5-1.8h-2.8v11.2a2.5 2.5 0 1 1-2.5-2.5c.3 0 .5 0 .8.1V9.5a5.4 5.4 0 0 0-.8-.1 5.3 5.3 0 1 0 5.3 5.3V9.1a7.2 7.2 0 0 0 4.2 1.4V7.7c-.3 0-.7-.1-1-.2Z"/></svg>',
      email: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16v12H4z"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
      spotify: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm5.5 17.3a.75.75 0 0 1-1.03.25c-2.82-1.72-6.37-2.11-10.55-1.16a.75.75 0 1 1-.33-1.46c4.57-1.04 8.5-.59 11.66 1.34.35.22.47.68.25 1.03Zm1.47-3.27a.94.94 0 0 1-1.3.31c-3.23-1.98-8.15-2.56-11.97-1.4a.94.94 0 0 1-.55-1.8c4.36-1.32 9.78-.68 13.5 1.6.44.27.58.84.32 1.29Zm.13-3.4C15.23 8.33 8.84 8.12 5.1 9.25a1.13 1.13 0 1 1-.66-2.16c4.29-1.3 11.43-1.05 15.94 1.63a1.12 1.12 0 0 1-1.16 1.92Z"/></svg>',
      whatsapp: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2a9.9 9.9 0 0 0-8.5 15.03L2.3 21.7l4.78-1.22A9.9 9.9 0 1 0 12.04 2Zm0 18.1c-1.5 0-2.97-.4-4.25-1.17l-.3-.18-2.84.73.76-2.77-.2-.32a8.2 8.2 0 1 1 6.83 3.71Zm4.5-6.15c-.25-.12-1.46-.72-1.69-.8-.23-.09-.4-.13-.56.12-.17.25-.65.8-.8.97-.14.16-.29.18-.54.06-.25-.13-1.04-.38-1.98-1.22-.73-.66-1.23-1.47-1.37-1.72-.15-.25-.02-.38.1-.5.12-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.16.04-.31-.02-.43-.06-.12-.56-1.35-.77-1.85-.2-.48-.41-.41-.56-.42h-.48c-.16 0-.43.06-.66.31-.22.25-.86.84-.86 2.05s.88 2.37 1 2.53c.13.17 1.73 2.64 4.2 3.7.59.26 1.04.41 1.4.52.59.19 1.12.16 1.54.1.47-.07 1.46-.6 1.66-1.17.2-.58.2-1.07.14-1.17-.06-.1-.22-.16-.47-.28Z"/></svg>',
    };
    const generic = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
    return icons[name] || generic;
  }

  // ---------------------------
  // State & constants
  // ---------------------------
  const VIEW_PATHS = {
    overview: '/dashboard',
    links: '/dashboard/links',
    profile: '/dashboard/profile',
    appearance: '/dashboard/appearance',
    settings: '/dashboard/settings',
  };
  const VIEW_TITLES = {
    overview: 'Overview',
    links: 'Links',
    profile: 'Profile',
    appearance: 'Appearance',
    settings: 'Settings',
  };
  const USERNAME_RE = /^[a-z0-9](?:[a-z0-9_-]{1,28}[a-z0-9])$/;

  // Kept in sync with src/appearance.js and public/css/base.css public-profile theme blocks.
  const PROFILE_THEMES = [
    { id: 'sage', name: 'Sage', bg: '#f4f6f4', surface: '#ffffff', ink: '#1f2a26', muted: '#5f6c66', line: '#d8e2dc', accent: '#5f7a6a', accentSoft: '#e8eeea', accentInk: '#ffffff', heroA: '#e8eeea', heroB: '#f7f5f1' },
    { id: 'slate', name: 'Slate', bg: '#f4f6f8', surface: '#ffffff', ink: '#202832', muted: '#5e6a78', line: '#d8dfe6', accent: '#5f6f82', accentSoft: '#e9ecef', accentInk: '#ffffff', heroA: '#e8ecef', heroB: '#f6f4f2' },
    { id: 'dusk', name: 'Dusk', bg: '#f7f5f8', surface: '#ffffff', ink: '#2a2430', muted: '#6a6272', line: '#e1d9e4', accent: '#7a6a86', accentSoft: '#f0eaef', accentInk: '#ffffff', heroA: '#efe8f0', heroB: '#f8f5f4' },
    { id: 'sand', name: 'Sand', bg: '#f8f6f2', surface: '#ffffff', ink: '#2d2823', muted: '#6f675f', line: '#e4ddd4', accent: '#8a7662', accentSoft: '#f3ede7', accentInk: '#ffffff', heroA: '#f2ebe3', heroB: '#f8f7f4' },
    { id: 'ocean', name: 'Ocean', bg: '#f3f7f8', surface: '#ffffff', ink: '#1f2c30', muted: '#5c6d72', line: '#d7e3e6', accent: '#567a86', accentSoft: '#e7eff1', accentInk: '#ffffff', heroA: '#e6eff1', heroB: '#f5f7f6' },
    { id: 'forest', name: 'Forest', bg: '#f3f7f5', surface: '#ffffff', ink: '#1e2b24', muted: '#5a6b61', line: '#d6e3da', accent: '#4f7a63', accentSoft: '#e6efe9', accentInk: '#ffffff', heroA: '#e5efe8', heroB: '#f5f7f4' },
    { id: 'midnight', name: 'Midnight', bg: '#181c1f', surface: '#20262a', ink: '#eef2f1', muted: '#a8b3b0', line: '#333b40', accent: '#8fb3a0', accentSoft: '#28322e', accentInk: '#18221d', heroA: '#232a2d', heroB: '#1a1f22' },
  ];
  const BUTTON_STYLES = ['solid', 'outline', 'soft'];
  const BUTTON_SHAPES = ['rounded', 'pill', 'square'];

  const state = {
    user: null,
    profile: null,
    savedUsername: null,
    links: [],
    activeView: 'overview',
    loaded: false,
    loading: false,
    savingProfile: false,
    savingAppearance: false,
    savingLink: false,
    savingOrder: false,
    pendingAvatarFile: null,
    avatarPreviewUrl: '',
    appearanceDraft: null,
    usernameCheckSeq: 0,
    draggingId: null,
    lastModalFocus: null,
  };

  function getThemeTokens(themeId) {
    return PROFILE_THEMES.find(t => t.id === themeId) || PROFILE_THEMES[0];
  }

  function normalizeAppearanceInput(input = {}) {
    const theme = PROFILE_THEMES.some(t => t.id === input.theme) ? input.theme : 'sage';
    const bgParsed = parseHexColor(input.bgColor || '');
    const textParsed = parseHexColor(input.textColor || '');
    return {
      theme,
      bgColor: bgParsed.ok ? bgParsed.value : '',
      textColor: textParsed.ok ? textParsed.value : '',
      buttonStyle: BUTTON_STYLES.includes(input.buttonStyle) ? input.buttonStyle : 'solid',
      buttonShape: BUTTON_SHAPES.includes(input.buttonShape) ? input.buttonShape : 'rounded',
    };
  }

  function parseHexColor(raw) {
    let v = String(raw || '').trim();
    if (!v) return { ok: true, value: '' };
    if (!v.startsWith('#') && /^[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(v)) v = `#${v}`;
    if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v)) return { ok: false, value: null };
    v = v.toLowerCase();
    if (v.length === 4) v = `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
    return { ok: true, value: v };
  }

  function isLightColor(hex) {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return ((0.299 * r + 0.587 * g + 0.114 * b) / 255) > 0.6;
  }

  // ---------------------------
  // History API navigation
  // ---------------------------
  function viewFromPath(pathname) {
    const clean = String(pathname || '/dashboard').replace(/\/+$/, '') || '/dashboard';
    if (clean === '/dashboard' || clean === '/dashboard.html' || clean === '/public/dashboard' || clean === '/public/dashboard.html') return 'overview';
    if (clean.startsWith('/dashboard/')) {
      const segment = clean.slice('/dashboard/'.length).split('/')[0].toLowerCase();
      if (VIEW_PATHS[segment]) return segment;
    }
    return 'overview';
  }

  function viewFromHash(hash) {
    const key = String(hash || '').replace(/^#/, '').trim().toLowerCase();
    return VIEW_PATHS[key] ? key : null;
  }

  function canonicalizeInitialUrl() {
    const hashView = viewFromHash(window.location.hash);
    const path = window.location.pathname.replace(/\/+$/, '') || '/dashboard';
    const knownPath = Object.values(VIEW_PATHS).includes(path);
    const targetView = hashView || viewFromPath(path);
    const targetPath = VIEW_PATHS[targetView];
    if (!knownPath || hashView || window.location.pathname !== targetPath) {
      history.replaceState({ view: targetView }, '', targetPath + window.location.search);
    }
    return targetView;
  }

  function setView(view, { push = false, replace = false } = {}) {
    const next = Object.prototype.hasOwnProperty.call(VIEW_PATHS, view) ? view : 'overview';
    state.activeView = next;

    $$('.dash-nav-item[data-view]').forEach(link => {
      const active = link.dataset.view === next;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    $$('.dash-view').forEach(section => {
      section.classList.toggle('is-active', section.id === `view-${next}`);
    });
    $('#topbar-title').textContent = VIEW_TITLES[next] || 'Dashboard';
    document.title = `${VIEW_TITLES[next] || 'Dashboard'} — Linkloom`;

    const targetPath = VIEW_PATHS[next];
    if (push && (window.location.pathname !== targetPath || window.location.hash)) {
      history.pushState({ view: next }, '', targetPath);
    } else if (replace && (window.location.pathname !== targetPath || window.location.hash)) {
      history.replaceState({ view: next }, '', targetPath);
    }

    closeSidebar();
    closeAccountMenu();
    if (next === 'settings' && state.loaded) loadActiveSessions();
    renderPreviews();
    window.scrollTo(0, 0);
  }

  function initNav() {
    const initialView = canonicalizeInitialUrl();
    setView(initialView, { push: false });

    document.addEventListener('click', (e) => {
      const trigger = e.target.closest('[data-view], [data-nav-view]');
      if (!trigger) return;
      if (trigger.tagName === 'A' && (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return;
      const view = trigger.dataset.view || trigger.dataset.navView;
      if (!VIEW_PATHS[view]) return;
      e.preventDefault();
      if (view === state.activeView && window.location.pathname === VIEW_PATHS[view]) {
        closeSidebar();
        closeAccountMenu();
      } else {
        setView(view, { push: true });
      }
    });

    window.addEventListener('popstate', () => {
      setView(viewFromPath(window.location.pathname), { push: false });
    });

    $('#dash-menu-btn').addEventListener('click', openSidebar);
    $('#dash-sidebar-close').addEventListener('click', closeSidebar);
    $('#dash-backdrop').addEventListener('click', closeSidebar);
  }

  function openSidebar() {
    $('#dash-sidebar').classList.add('is-open');
    $('#dash-backdrop').classList.add('is-open');
    $('#dash-menu-btn').setAttribute('aria-expanded', 'true');
  }
  function closeSidebar() {
    $('#dash-sidebar').classList.remove('is-open');
    $('#dash-backdrop').classList.remove('is-open');
    $('#dash-menu-btn').setAttribute('aria-expanded', 'false');
  }

  // ---------------------------
  // Account menu
  // ---------------------------
  function initAccountMenu() {
    const btn = $('#account-menu-btn');
    const menu = $('#account-menu');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (menu.hidden) openAccountMenu();
      else closeAccountMenu();
    });

    menu.addEventListener('keydown', (e) => {
      const items = $$('[role="menuitem"]', menu).filter(el => !el.disabled);
      const idx = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(idx + 1) % items.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(idx - 1 + items.length) % items.length]?.focus();
      }
    });

    document.addEventListener('click', (e) => {
      if (!menu.hidden && !e.target.closest('.dash-account-wrap')) closeAccountMenu();
    });

    $('#account-menu-logout').addEventListener('click', logout);
  }

  function openAccountMenu() {
    const btn = $('#account-menu-btn');
    const menu = $('#account-menu');
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
  }
  function closeAccountMenu({ returnFocus = false } = {}) {
    const btn = $('#account-menu-btn');
    const menu = $('#account-menu');
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (returnFocus) btn.focus();
  }

  // ---------------------------
  // Rendering
  // ---------------------------
  function initials(name) {
    const n = String(name || '').trim();
    if (!n) return 'L';
    const parts = n.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function renderAvatar(container, avatarUrl, name) {
    if (!container) return;
    if (avatarUrl) {
      container.innerHTML = `<img src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(name || 'Profile photo')}" />`;
    } else {
      container.innerHTML = `<span>${escapeHtml(initials(name))}</span>`;
    }
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  function syncProfileUI() {
    const p = state.profile;
    if (!p) return;

    const publicUrl = getPublicUrl(p.username);
    const firstName = (p.displayName || '').trim().split(/\s+/)[0] || '';

    // Sidebar + account menu
    setText('sidebar-user-name', p.displayName || 'Your name');
    setText('sidebar-user-handle', `@${p.username}`);
    renderAvatar($('#sidebar-avatar'), p.avatarUrl, p.displayName);
    setText('nav-links-count', String(state.links.length));

    setText('account-menu-name', p.displayName || 'Your name');
    setText('account-menu-handle', `@${p.username}`);
    setText('account-menu-email', state.user?.email || '—');
    renderAvatar($('#account-menu-avatar'), p.avatarUrl, p.displayName);
    const menuView = $('#account-menu-view');
    if (menuView) menuView.href = publicUrl;

    // Topbar
    setText('topbar-greeting', `Welcome back${firstName ? ', ' + firstName : ''}`);
    $('#topbar-view-page').href = publicUrl;

    // Overview welcome + share card
    setText('overview-welcome-heading', `Welcome back${firstName ? ', ' + firstName : ''}`);
    setText('overview-welcome-sub', p.published
      ? `Your page @${p.username} is live and ready to share.`
      : `Your page @${p.username} is in draft — publish it whenever you're ready.`);
    setText('share-public-url', publicUrl);
    $('#share-public-url-link').href = publicUrl;
    $('#share-view-btn').href = publicUrl;
    setText('share-status-note', p.published
      ? 'Your page is live — anyone with this link can view it.'
      : 'Your page is currently unpublished. Visitors will see a 404 until you publish it.');

    // Overview summary
    setText('overview-name', p.displayName || 'Your name');
    setText('overview-handle', `@${p.username}`);
    setText('overview-bio', p.bio || 'Add a short bio to tell people what you do.');
    renderAvatar($('#overview-avatar'), p.avatarUrl, p.displayName);
    setText('overview-public-url', publicUrl);

    const total = state.links.length;
    const active = state.links.filter(l => l.enabled).length;
    setText('stat-total-links', String(total));
    setText('stat-total-links-meta', total === 1 ? 'Link on your page' : 'Links on your page');
    setText('stat-active-links', String(active));
    setText('stat-active-links-meta', active === 1 ? 'Shown to visitors' : 'Shown to visitors');
    setText('stat-status', p.published ? 'Published' : 'Draft');
    setText('stat-status-meta', p.published ? 'Anyone with your link can see it' : 'Only you can see it');
    $('#publish-toggle').checked = !!p.published;
    setText('publish-hint', p.published
      ? 'Your page is live. Anyone with your link can see it.'
      : 'When published, anyone with your link can see your page.');

    // Profile preview header link
    $('#profile-view-page').href = publicUrl;
    setText('appearance-public-handle', `@${p.username}`);

    // Settings
    setText('settings-name', p.displayName || '—');
    setText('settings-email', state.user?.email || '—');
    setText('settings-username', `@${p.username}`);
    setText('settings-created', formatDate(state.user?.createdAt));
    setText('settings-public-url', publicUrl);
    $('#settings-view-page').href = publicUrl;
    setText('security-email', state.user?.email || 'your email');

    syncProfileForm({ force: false });
    syncAppearanceForm({ force: false });
    renderLinks();
    renderPreviews();
  }

  // Profile form draft (never mutates state.profile directly)
  function getProfileFormValues() {
    return {
      displayName: $('#profile-displayName').value,
      username: ($('#profile-username').value || '').trim().toLowerCase(),
      bio: $('#profile-bio').value,
    };
  }

  function profileFieldDirty(field) {
    if (!state.profile) return false;
    const vals = getProfileFormValues();
    if (field === 'displayName') return vals.displayName.trim() !== (state.profile.displayName || '');
    if (field === 'username') return vals.username !== (state.profile.username || '');
    if (field === 'bio') return vals.bio.trim() !== (state.profile.bio || '');
    return false;
  }

  function profileFormIsDirty() {
    return profileFieldDirty('displayName') || profileFieldDirty('username') || profileFieldDirty('bio');
  }

  function syncProfileForm({ force = false } = {}) {
    const p = state.profile;
    if (!p) return;
    const nameEl = $('#profile-displayName');
    const userEl = $('#profile-username');
    const bioEl = $('#profile-bio');
    if (force || !profileFieldDirty('displayName')) nameEl.value = p.displayName || '';
    if (force || !profileFieldDirty('username')) userEl.value = p.username || '';
    if (force || !profileFieldDirty('bio')) bioEl.value = p.bio || '';
    renderAvatar($('#profile-avatar-preview'), p.avatarUrl, nameEl.value.trim() || p.displayName);
    updateBioCount();
    updateProfileUrlPreview();
  }

  function updateBioCount() {
    const len = ($('#profile-bio').value || '').length;
    $('#bio-char-count').textContent = `${len} / 160`;
  }

  function updateProfileUrlPreview() {
    const u = ($('#profile-username').value || '').trim().toLowerCase() || 'yourname';
    const link = $('#profile-url-preview');
    link.textContent = `${window.location.host}/@${u}`;
    link.href = getPublicUrl(u);
  }

  // Username availability
  function usernameReasonMessage(reason) {
    if (reason === 'Too short') return 'Username must be at least 3 characters.';
    if (reason === 'Invalid format') return 'Use lowercase letters, numbers, hyphens, or underscores (start and end with a letter or number).';
    if (reason === 'Reserved') return 'That username is reserved. Please choose another.';
    if (reason === 'Taken') return 'That username is already taken.';
    return reason || 'Username is unavailable.';
  }

  async function fetchUsernameAvailability(username) {
    const data = await api(`/api/profile/check-username?username=${encodeURIComponent(username)}`);
    return data;
  }

  async function runLiveUsernameCheck(value) {
    const status = $('#profile-username-status');
    const u = String(value || '').trim().toLowerCase();
    const seq = ++state.usernameCheckSeq;
    if (u === state.profile?.username) {
      status.textContent = '';
      status.className = 'username-status';
      return;
    }
    if (u.length < 3) {
      status.textContent = 'Too short';
      status.className = 'username-status unavailable';
      return;
    }
    if (!USERNAME_RE.test(u)) {
      status.textContent = 'Invalid format';
      status.className = 'username-status unavailable';
      return;
    }
    status.textContent = 'Checking…';
    status.className = 'username-status';
    try {
      const data = await fetchUsernameAvailability(u);
      if (seq !== state.usernameCheckSeq || ($('#profile-username').value || '').trim().toLowerCase() !== u) return;
      status.textContent = data.available ? 'Available' : usernameReasonMessage(data.reason);
      status.className = `username-status ${data.available ? 'available' : 'unavailable'}`;
    } catch (_) {
      if (seq !== state.usernameCheckSeq) return;
      status.textContent = '';
      status.className = 'username-status';
    }
  }

  function debounce(fn, ms) {
    let t;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), ms);
    };
  }
  const debouncedUsernameCheck = debounce(runLiveUsernameCheck, 350);

  // Links list (event-delegated)
  function renderLinks() {
    const list = $('#links-list');
    const empty = $('#links-empty');
    const countNote = $('#links-count-note');
    const count = state.links.length;
    countNote.textContent = `${count} ${count === 1 ? 'link' : 'links'}`;

    if (count === 0) {
      list.innerHTML = '';
      list.classList.add('is-empty');
      empty.style.display = 'block';
      return;
    }
    list.classList.remove('is-empty');
    empty.style.display = 'none';
    list.innerHTML = state.links.map((link, index) => {
      const isDisabled = !link.enabled;
      const domain = safeDomain(link.url);
      return `
        <div class="link-item ${isDisabled ? 'is-disabled' : ''}" data-id="${escapeHtml(link.id)}" data-index="${index}" draggable="true">
          <button class="link-drag-handle" type="button" aria-label="Drag to reorder ${escapeHtml(link.title)}" title="Drag to reorder">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 6h.01M8 12h.01M8 18h.01M16 6h.01M16 12h.01M16 18h.01"/></svg>
          </button>
          <div class="link-item-icon" aria-hidden="true">${iconSvg(link.icon)}</div>
          <div class="link-item-body">
            <div class="link-item-title-row">
              <p class="link-item-title">${escapeHtml(link.title)}</p>
              ${isDisabled ? '<span class="badge badge-gray link-item-badge">Hidden</span>' : '<span class="badge badge-green link-item-badge">Visible</span>'}
            </div>
            <a class="link-item-url" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" title="Open ${escapeHtml(link.url)}">${escapeHtml(domain || link.url)}</a>
          </div>
          <div class="link-item-actions">
            <div class="link-move-actions" role="group" aria-label="Reorder ${escapeHtml(link.title)}">
              <button class="btn-icon btn-icon-sm link-move-btn" type="button" data-action="move-up" data-id="${escapeHtml(link.id)}" aria-label="Move ${escapeHtml(link.title)} up" ${state.savingOrder || index === 0 ? 'disabled' : ''}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>
              </button>
              <button class="btn-icon btn-icon-sm link-move-btn" type="button" data-action="move-down" data-id="${escapeHtml(link.id)}" aria-label="Move ${escapeHtml(link.title)} down" ${state.savingOrder || index === count - 1 ? 'disabled' : ''}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
              </button>
            </div>
            <label class="toggle link-item-toggle" title="${isDisabled ? 'Show link' : 'Hide link'}">
              <input type="checkbox" class="link-toggle-input" data-id="${escapeHtml(link.id)}" ${link.enabled ? 'checked' : ''} aria-label="${link.enabled ? 'Hide' : 'Show'} ${escapeHtml(link.title)}" />
              <span class="toggle-ui"></span>
            </label>
            <a class="btn-icon btn-icon-sm link-open-btn" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${escapeHtml(link.title)} in a new tab" title="Open link in new tab">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14 21 3"/></svg>
            </a>
            <button class="btn-icon btn-icon-sm" type="button" data-action="edit" data-id="${escapeHtml(link.id)}" aria-label="Edit ${escapeHtml(link.title)}">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button class="btn-icon btn-icon-sm" type="button" data-action="delete" data-id="${escapeHtml(link.id)}" aria-label="Delete ${escapeHtml(link.title)}">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </div>`;
    }).join('');
  }

  function safeDomain(url) {
    try { const u = new URL(url); return u.hostname.replace(/^www\./, ''); } catch { return ''; }
  }

  function renderPreviews() {
    const p = state.profile;
    if (!p) return;
    const savedAppearance = normalizeAppearanceInput(p);
    const formVals = getProfileFormValues();

    const previewTargets = [
      {
        inner: $('#overview-preview-inner'),
        profile: { ...p },
        appearance: savedAppearance,
      },
      {
        inner: $('#profile-preview-inner'),
        profile: {
          ...p,
          displayName: formVals.displayName.trim(),
          username: formVals.username || p.username,
          bio: formVals.bio,
        },
        appearance: savedAppearance,
      },
      {
        inner: $('#appearance-preview-inner'),
        profile: { ...p },
        appearance: state.appearanceDraft || savedAppearance,
      },
    ].filter(t => t.inner);

    const enabledLinks = state.links.filter(l => l.enabled);
    const linksHtml = enabledLinks.length
      ? `<div class="preview-links">${enabledLinks.map(l => `
          <a class="preview-link" href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">
            <span class="preview-link-icon" aria-hidden="true">${iconSvg(l.icon)}</span>
            <span class="preview-link-title">${escapeHtml(l.title)}</span>
            <span class="preview-link-arrow" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 17 17 7M7 7h10v10"/></svg></span>
          </a>`).join('')}</div>`
      : `<div class="preview-empty">Your visible links will appear here.</div>`;

    previewTargets.forEach(({ inner, profile, appearance }) => {
      const avatar = profile.avatarUrl
        ? `<div class="preview-avatar"><img src="${escapeHtml(profile.avatarUrl)}" alt="${escapeHtml(profile.displayName || profile.username)}" /></div>`
        : `<div class="preview-avatar"><span>${escapeHtml(initials(profile.displayName || profile.username))}</span></div>`;
      inner.innerHTML = `
        <div class="preview-profile" data-preview-theme="${escapeHtml(appearance.theme)}">
          ${avatar}
          <p class="preview-name">${escapeHtml(profile.displayName || 'Your name')}</p>
          <p class="preview-handle">@${escapeHtml(profile.username || 'username')}</p>
          <p class="preview-bio">${escapeHtml((profile.bio || '').trim() || 'A short bio will appear here.')}</p>
          ${linksHtml}
          <p class="preview-brand">linkloom</p>
        </div>`;
      applyPreviewTheme(inner.closest('.phone-preview'), appearance);
    });
  }

  function applyPreviewTheme(container, appearanceInput) {
    if (!container) return;
    const a = normalizeAppearanceInput(appearanceInput || {});
    const t = getThemeTokens(a.theme);
    const vars = {
      '--p-bg': t.bg,
      '--p-surface': t.surface,
      '--p-ink': t.ink,
      '--p-muted': t.muted,
      '--p-line': t.line,
      '--p-accent': t.accent,
      '--p-accent-soft': t.accentSoft,
      '--p-accent-ink': t.accentInk,
      '--p-hero-a': t.heroA,
      '--p-hero-b': t.heroB,
    };

    if (a.bgColor) {
      const light = isLightColor(a.bgColor);
      vars['--p-bg'] = a.bgColor;
      vars['--p-surface'] = light
        ? `color-mix(in srgb, ${a.bgColor} 36%, #ffffff)`
        : `color-mix(in srgb, ${a.bgColor} 88%, #ffffff)`;
      vars['--p-line'] = light
        ? `color-mix(in srgb, ${a.bgColor} 74%, ${t.muted})`
        : `color-mix(in srgb, ${a.bgColor} 78%, #ffffff)`;
      vars['--p-hero-a'] = `color-mix(in srgb, ${t.accent} 14%, ${a.bgColor})`;
      vars['--p-hero-b'] = `color-mix(in srgb, ${t.accent} 8%, ${a.bgColor})`;
    }
    if (a.textColor) {
      vars['--p-ink'] = a.textColor;
      vars['--p-muted'] = `color-mix(in srgb, ${a.textColor} 74%, transparent)`;
    }

    Object.entries(vars).forEach(([key, val]) => container.style.setProperty(key, val));
    container.dataset.btnStyle = a.buttonStyle;
    container.dataset.btnShape = a.buttonShape;
  }

  // ---------------------------
  // Data loading
  // ---------------------------
  function redirectToLogin() {
    const next = window.location.pathname + window.location.search;
    window.location.replace(`/login?next=${encodeURIComponent(next)}`);
  }

  function setLoadingState(isLoading) {
    state.loading = isLoading;
    const el = $('#dash-loading');
    el.classList.toggle('is-hidden', !isLoading);
    el.hidden = !isLoading;
  }

  async function load() {
    if (state.loading) return;
    setLoadingState(true);
    $('#dash-error-banner').style.display = 'none';
    try {
      const me = await api('/api/auth/me');
      if (!me.user) {
        redirectToLogin();
        return;
      }
      state.user = me.user;
      const data = await api('/api/profile');
      state.profile = data.profile;
      state.savedUsername = data.profile.username;
      state.links = Array.isArray(data.links) ? data.links : [];
      state.appearanceDraft = normalizeAppearanceInput(data.profile);
      state.loaded = true;

      clearProfileErrors();
      setProfileNote('', '');
      $('#profile-username-status').textContent = '';
      $('#profile-username-status').className = 'username-status';
      setAppearanceNote('', '');
      syncAppearanceErrors('');
      syncProfileUI();
      syncProfileForm({ force: true });
      syncAppearanceForm({ force: true });
      initAppAppearanceControls();
      renderProfileThemeGrid();
      syncProfileThemeUI();
      handleWelcome();
      setLoadingState(false);
      loadActiveSessions();
    } catch (err) {
      console.error(err);
      setLoadingState(false);
      if (err.status === 401 || err.status === 403) {
        redirectToLogin();
        return;
      }
      $('#dash-error-text').textContent = err.message || 'Something went wrong. Check your connection and try again.';
      $('#dash-error-banner').style.display = 'flex';
      toast(err.message || 'Could not load your dashboard.', 'error');
    }
  }

  async function loadActiveSessions() {
    if (!state.user) return;
    try {
      const data = await api('/api/auth/sessions');
      const n = Number(data.activeSessions || 0);
      setText('security-sessions-count', n === 1 ? '1 active session (this device)' : `${n} active sessions (including this device)`);
    } catch (_) {
      setText('security-sessions-count', 'Active session count unavailable right now');
    }
  }

  function handleWelcome() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('welcome') === '1') {
      $('#welcome-banner').style.display = 'flex';
      params.delete('welcome');
      const url = new URL(window.location.href);
      url.search = params.toString();
      history.replaceState({ view: state.activeView }, '', url);
    }
  }

  // ---------------------------
  // Global events & settings forms
  // ---------------------------
  function bindEvents() {
    $('#welcome-dismiss').addEventListener('click', () => {
      $('#welcome-banner').style.display = 'none';
    });

    $('#dash-retry-btn').addEventListener('click', () => load());

    // Logout
    $('#logout-btn').addEventListener('click', logout);
    $('#logout-btn-settings').addEventListener('click', logout);

    // Copy / share
    $('#copy-link-btn').addEventListener('click', (e) => copyPublicLink(e.currentTarget));
    $('#copy-link-btn-settings').addEventListener('click', (e) => copyPublicLink(e.currentTarget));
    $('#share-copy-btn').addEventListener('click', (e) => copyPublicLink(e.currentTarget));
    $('#share-share-btn').addEventListener('click', (e) => sharePublicLink(e.currentTarget));
    $('#settings-share-btn').addEventListener('click', (e) => sharePublicLink(e.currentTarget));

    // Quick actions
    $('#quick-add-link').addEventListener('click', () => {
      setView('links', { push: true });
      openLinkModal();
    });
    $('#quick-edit-profile').addEventListener('click', () => setView('profile', { push: true }));
    $('#quick-customize').addEventListener('click', () => setView('appearance', { push: true }));
    $('#settings-edit-profile-btn').addEventListener('click', () => setView('profile', { push: true }));

    // Publish toggle
    $('#publish-toggle').addEventListener('change', onPublishToggle);

    // Add link
    $('#add-link-btn').addEventListener('click', () => openLinkModal());
    $('#add-link-btn-empty').addEventListener('click', () => openLinkModal());
    $('#overview-add-link-btn').addEventListener('click', () => {
      setView('links', { push: true });
      openLinkModal();
    });

    // Link modal
    $('#link-modal-close').addEventListener('click', closeLinkModal);
    $('#link-modal-cancel').addEventListener('click', closeLinkModal);
    $('#link-modal').addEventListener('click', (e) => {
      if (e.target === $('#link-modal')) closeLinkModal();
    });
    $('#link-form').addEventListener('submit', onSaveLink);

    // Confirm modal (single delegated confirm handler)
    $('#confirm-cancel').addEventListener('click', closeConfirmModal);
    $('#confirm-modal').addEventListener('click', (e) => {
      if (e.target === $('#confirm-modal')) closeConfirmModal();
    });
    $('#confirm-ok').addEventListener('click', async () => {
      if (typeof state.confirmAction !== 'function') { closeConfirmModal(); return; }
      const action = state.confirmAction;
      const okBtn = $('#confirm-ok');
      okBtn.disabled = true;
      try {
        await action();
      } finally {
        okBtn.disabled = false;
      }
    });

    // Profile form
    $('#profile-form').addEventListener('submit', onSaveProfile);
    $('#profile-displayName').addEventListener('input', () => {
      renderAvatar($('#profile-avatar-preview'), state.profile?.avatarUrl, $('#profile-displayName').value.trim());
      renderPreviews();
    });
    $('#profile-username').addEventListener('input', (e) => {
      setProfileError('profile-username-error', '');
      updateProfileUrlPreview();
      renderPreviews();
      debouncedUsernameCheck(e.target.value);
    });
    $('#profile-bio').addEventListener('input', () => {
      setProfileError('profile-bio-error', '');
      updateBioCount();
      renderPreviews();
    });

    // Avatar
    $('#avatar-input').addEventListener('change', onAvatarUpload);
    $('#avatar-retry-btn').addEventListener('click', onAvatarRetry);
    $('#remove-avatar-btn').addEventListener('click', onRemoveAvatar);

    // Settings forms
    bindSettingsForms();

    // Theme toggle (topbar)
    const themeBtn = $('#dash-theme-toggle');
    const syncThemeBtn = () => {
      if (!window.LinkloomTheme) return;
      const scheme = window.LinkloomTheme.getResolvedScheme();
      themeBtn.setAttribute('aria-label', scheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    };
    if (themeBtn && window.LinkloomTheme) {
      syncThemeBtn();
      themeBtn.addEventListener('click', () => { window.LinkloomTheme.toggleLightDark(); syncThemeBtn(); });
      window.addEventListener('linkloom:themechange', syncThemeBtn);
    }

    // Global keyboard handling (modals, account menu, sidebar)
    document.addEventListener('keydown', (e) => {
      const openModalEl = $('.modal-backdrop.is-open');
      if (e.key === 'Escape') {
        if (openModalEl) {
          e.preventDefault();
          if (openModalEl.id === 'link-modal') closeLinkModal();
          else closeConfirmModal();
          return;
        }
        if (!$('#account-menu').hidden) { closeAccountMenu({ returnFocus: true }); return; }
        closeSidebar();
        return;
      }
      if (e.key === 'Tab' && openModalEl) trapFocus(e, openModalEl);
    });

    // Warn before leaving the whole page with unsaved form changes
    window.addEventListener('beforeunload', (e) => {
      if (!state.loaded) return;
      if (profileFormIsDirty() || appearanceIsDirty()) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  function bindLinkListEvents() {
    const list = $('#links-list');
    if (list.dataset.bound) return;
    list.dataset.bound = '1';

    list.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const link = state.links.find(l => l.id === btn.dataset.id);
      if (!link) return;
      if (btn.dataset.action === 'edit') openLinkModal(link);
      else if (btn.dataset.action === 'delete') confirmDeleteLink(link);
      else if (btn.dataset.action === 'move-up' || btn.dataset.action === 'move-down') {
        const index = state.links.findIndex(l => l.id === link.id);
        const destination = index + (btn.dataset.action === 'move-up' ? -1 : 1);
        if (index < 0 || destination < 0 || destination >= state.links.length || state.savingOrder) return;
        const next = state.links.slice();
        const [moved] = next.splice(index, 1);
        next.splice(destination, 0, moved);
        persistLinkOrder(next);
      }
    });

    list.addEventListener('change', async (e) => {
      const input = e.target.closest('.link-toggle-input');
      if (!input) return;
      const link = state.links.find(l => l.id === input.dataset.id);
      if (!link) return;
      const prev = link.enabled;
      link.enabled = input.checked;
      renderLinks();
      renderPreviews();
      setText('stat-active-links', String(state.links.filter(l => l.enabled).length));
      try {
        const data = await api(`/api/links/${encodeURIComponent(link.id)}`, {
          method: 'PUT',
          body: JSON.stringify({ enabled: link.enabled }),
        });
        const idx = state.links.findIndex(l => l.id === link.id);
        if (idx !== -1) state.links[idx] = data.link;
        syncProfileUI();
      } catch (err) {
        link.enabled = prev;
        syncProfileUI();
        toast(err.message || 'Could not update the link.', 'error');
      }
    });

    // Drag and drop (delegated)
    list.addEventListener('dragstart', (e) => {
      const item = e.target.closest('.link-item');
      if (!item) return;
      state.draggingId = item.dataset.id;
      item.classList.add('dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', item.dataset.id); } catch (_) {}
      }
    });
    list.addEventListener('dragend', () => {
      state.draggingId = null;
      $$('.link-item', list).forEach(i => i.classList.remove('dragging', 'drag-over-top', 'drag-over-bottom'));
    });
    list.addEventListener('dragover', (e) => {
      const item = e.target.closest('.link-item');
      if (!item || !state.draggingId || state.draggingId === item.dataset.id) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      const rect = item.getBoundingClientRect();
      const before = (e.clientY - rect.top) < rect.height / 2;
      item.classList.toggle('drag-over-top', before);
      item.classList.toggle('drag-over-bottom', !before);
    });
    list.addEventListener('dragleave', (e) => {
      const item = e.target.closest('.link-item');
      if (!item) return;
      if (e.relatedTarget && item.contains(e.relatedTarget)) return;
      item.classList.remove('drag-over-top', 'drag-over-bottom');
    });
    list.addEventListener('drop', (e) => {
      const item = e.target.closest('.link-item');
      if (!item) return;
      e.preventDefault();
      const draggingId = state.draggingId;
      item.classList.remove('drag-over-top', 'drag-over-bottom');
      if (!draggingId || draggingId === item.dataset.id) return;
      const rect = item.getBoundingClientRect();
      const before = (e.clientY - rect.top) < rect.height / 2;
      const fromIndex = state.links.findIndex(l => l.id === draggingId);
      if (fromIndex === -1) return;
      const next = state.links.slice();
      const [moved] = next.splice(fromIndex, 1);
      let insertIndex = next.findIndex(l => l.id === item.dataset.id);
      if (insertIndex === -1) insertIndex = next.length;
      if (!before) insertIndex += 1;
      next.splice(insertIndex, 0, moved);
      state.draggingId = null;
      persistLinkOrder(next);
    });
  }

  function setErrorOn(errorId, inputId, msg) {
    const errEl = document.getElementById(errorId);
    if (errEl) errEl.textContent = msg || '';
    if (inputId) {
      const input = document.getElementById(inputId);
      if (input) input.classList.toggle('has-error', !!msg);
    }
  }

  function setNote(id, msg, type) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'form-actions-note' + (type ? ` ${type}` : '');
  }

  function mapServerFields(err, fieldMap) {
    const fields = (err.data && err.data.fields) || {};
    let matched = false;
    for (const [key, [inputId, errorId]] of Object.entries(fieldMap)) {
      if (fields[key]) {
        setErrorOn(errorId, inputId, fields[key]);
        matched = true;
      }
    }
    if (!matched && err.message) {
      for (const [regexKey, [inputId, errorId]] of Object.entries(fieldMap)) {
        if (regexKey === 'username' && /username/i.test(err.message)) {
          setErrorOn(errorId, inputId, err.message);
          matched = true;
          break;
        }
        if (regexKey === 'email' && /email/i.test(err.message)) {
          setErrorOn(errorId, inputId, err.message);
          matched = true;
          break;
        }
        if (regexKey === 'currentPassword' && /current password/i.test(err.message)) {
          setErrorOn(errorId, inputId, err.message);
          matched = true;
          break;
        }
        if (regexKey === 'password' && /password is incorrect/i.test(err.message)) {
          setErrorOn(errorId, inputId, err.message);
          matched = true;
          break;
        }
      }
    }
    return matched;
  }

  function bindSettingsForms() {
    $('#security-refresh-btn').addEventListener('click', loadActiveSessions);

    // Change email
    $('#email-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setErrorOn('email-new-error', 'email-new', '');
      setErrorOn('email-password-error', 'email-password', '');
      setNote('email-save-note', '', '');
      const email = $('#email-new').value.trim().toLowerCase();
      const password = $('#email-password').value;
      let ok = true;
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setErrorOn('email-new-error', 'email-new', 'Enter a valid email address.');
        ok = false;
      } else if (state.user?.email && email === state.user.email.toLowerCase()) {
        setErrorOn('email-new-error', 'email-new', 'That is already your email address.');
        ok = false;
      }
      if (!password) {
        setErrorOn('email-password-error', 'email-password', 'Enter your password to confirm.');
        ok = false;
      }
      if (!ok) return;

      const btn = $('#email-save-btn');
      setButtonLoading(btn, true, 'Update email', 'Updating...');
      try {
        const data = await api('/api/auth/change-email', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        if (data.user) state.user = data.user;
        $('#email-new').value = '';
        $('#email-password').value = '';
        syncProfileUI();
        setNote('email-save-note', data.message || 'Email address updated.', 'success');
        toast('Email address updated.', 'success');
      } catch (err) {
        if (err.status === 401 && !err.data?.fields) redirectToLogin();
        mapServerFields(err, {
          email: ['email-new', 'email-new-error'],
          password: ['email-password', 'email-password-error'],
        });
        setNote('email-save-note', err.message || 'Could not update email.', 'error');
        toast(err.message || 'Could not update email.', 'error');
      } finally {
        setButtonLoading(btn, false, 'Update email', 'Updating...');
      }
    });

    // Change password
    $('#password-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setErrorOn('password-current-error', 'password-current', '');
      setErrorOn('password-new-error', 'password-new', '');
      setErrorOn('password-confirm-error', 'password-confirm', '');
      setNote('password-save-note', '', '');
      const currentPassword = $('#password-current').value;
      const newPassword = $('#password-new').value;
      const confirmNewPassword = $('#password-confirm').value;
      let ok = true;
      if (!currentPassword) { setErrorOn('password-current-error', 'password-current', 'Current password is required.'); ok = false; }
      if (newPassword.length < 8) { setErrorOn('password-new-error', 'password-new', 'New password must be at least 8 characters.'); ok = false; }
      else if (currentPassword && newPassword === currentPassword) {
        setErrorOn('password-new-error', 'password-new', 'New password must be different from your current password.');
        ok = false;
      }
      if (!confirmNewPassword || newPassword !== confirmNewPassword) {
        setErrorOn('password-confirm-error', 'password-confirm', 'Passwords do not match.');
        ok = false;
      }
      if (!ok) return;

      const btn = $('#password-save-btn');
      setButtonLoading(btn, true, 'Change password', 'Changing...');
      try {
        const data = await api('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword, confirmNewPassword }),
        });
        $('#password-current').value = '';
        $('#password-new').value = '';
        $('#password-confirm').value = '';
        setNote('password-save-note', data.message || 'Password changed. Other devices have been signed out.', 'success');
        toast('Password updated.', 'success');
        loadActiveSessions();
      } catch (err) {
        if (err.status === 401 && !err.data?.fields) redirectToLogin();
        mapServerFields(err, {
          currentPassword: ['password-current', 'password-current-error'],
          newPassword: ['password-new', 'password-new-error'],
          confirmNewPassword: ['password-confirm', 'password-confirm-error'],
        });
        setNote('password-save-note', err.message || 'Could not change password.', 'error');
        toast(err.message || 'Could not change password.', 'error');
      } finally {
        setButtonLoading(btn, false, 'Change password', 'Changing...');
      }
    });

    // Revoke other sessions
    $('#revoke-sessions-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setErrorOn('revoke-password-error', 'revoke-password', '');
      setNote('revoke-sessions-note', '', '');
      const password = $('#revoke-password').value;
      if (!password) {
        setErrorOn('revoke-password-error', 'revoke-password', 'Enter your password to continue.');
        return;
      }
      const btn = $('#revoke-sessions-btn');
      setButtonLoading(btn, true, 'Sign out other sessions', 'Signing out...');
      try {
        const data = await api('/api/auth/revoke-sessions', {
          method: 'POST',
          body: JSON.stringify({ password }),
        });
        $('#revoke-password').value = '';
        setNote('revoke-sessions-note', data.message || 'Other sessions signed out.', 'success');
        toast(data.message || 'Other sessions signed out.', 'success');
        loadActiveSessions();
      } catch (err) {
        if (err.status === 401 && !err.data?.fields) redirectToLogin();
        mapServerFields(err, { password: ['revoke-password', 'revoke-password-error'] });
        setNote('revoke-sessions-note', err.message || 'Could not sign out other sessions.', 'error');
        toast(err.message || 'Could not sign out other sessions.', 'error');
      } finally {
        setButtonLoading(btn, false, 'Sign out other sessions', 'Signing out...');
      }
    });

    // Generate password reset link
    $('#settings-reset-link-btn').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (!state.user) return;
      btn.disabled = true;
      try {
        const data = await api('/api/auth/reset-link', {
          method: 'POST',
          body: '{}',
        });
        const box = $('#settings-reset-result');
        const link = $('#settings-reset-link');
        if (data.resetUrl) {
          link.href = data.resetUrl;
          link.textContent = data.resetUrl;
          box.style.display = 'block';
          toast('Single-use reset link generated (expires in 30 minutes).', 'success');
        } else {
          box.style.display = 'none';
          toast('A reset link could not be generated for this email.', 'error');
        }
      } catch (err) {
        toast(err.message || 'Could not generate a reset link.', 'error');
      } finally {
        btn.disabled = false;
      }
    });

    // Delete account
    $('#delete-account-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setErrorOn('delete-password-error', 'delete-password', '');
      setErrorOn('delete-confirmation-error', 'delete-confirmation', '');
      setNote('delete-account-note', '', '');
      const password = $('#delete-password').value;
      const confirmation = $('#delete-confirmation').value.trim();
      let ok = true;
      if (!password) { setErrorOn('delete-password-error', 'delete-password', 'Password is required.'); ok = false; }
      if (confirmation !== 'DELETE') { setErrorOn('delete-confirmation-error', 'delete-confirmation', 'Type DELETE exactly to confirm.'); ok = false; }
      if (!ok) return;

      openConfirmDialog({
        title: 'Permanently delete your account?',
        message: 'Your profile, public page, and all links will be deleted immediately. This cannot be undone.',
        confirmLabel: 'Delete permanently',
        onConfirm: async () => {
          const btn = $('#delete-account-btn');
          setButtonLoading(btn, true, 'Delete my account', 'Deleting...');
          try {
            await api('/api/auth/account', {
              method: 'DELETE',
              body: JSON.stringify({ password, confirmation }),
            });
            closeConfirmModal();
            state.user = null;
            state.profile = null;
            state.links = [];
            state.loaded = false;
            window.location.replace('/login?deleted=1');
          } catch (err) {
            closeConfirmModal();
            mapServerFields(err, {
              password: ['delete-password', 'delete-password-error'],
              confirmation: ['delete-confirmation', 'delete-confirmation-error'],
            });
            setNote('delete-account-note', err.message || 'Could not delete your account.', 'error');
            toast(err.message || 'Could not delete your account.', 'error');
            setButtonLoading(btn, false, 'Delete my account', 'Deleting...');
          }
        },
      });
    });
  }

  async function logout() {
    closeAccountMenu();
    // Clear client state immediately so protected UI is never shown after logout
    state.user = null;
    state.profile = null;
    state.links = [];
    state.loaded = false;
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch (_) { /* still redirect */ }
    window.location.replace('/login');
  }

  async function copyTextFallback(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function showCopiedFeedback(btn) {
    if (!btn) return;
    const labelSpan = btn.querySelector('span');
    if (!labelSpan) return;
    if (!btn.dataset.originalLabel) btn.dataset.originalLabel = labelSpan.textContent;
    clearTimeout(btn._copiedTimer);
    labelSpan.textContent = 'Copied!';
    btn.classList.add('copied');
    btn._copiedTimer = setTimeout(() => {
      labelSpan.textContent = btn.dataset.originalLabel || 'Copy link';
      btn.classList.remove('copied');
    }, 1800);
  }

  async function copyPublicLink(btn) {
    if (!state.profile) return false;
    const url = getPublicUrl(state.profile.username);
    let copied = false;
    try {
      if (!navigator.clipboard || !window.isSecureContext) throw new Error('clipboard-unavailable');
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch (_) {
      copied = await copyTextFallback(url);
    }
    if (copied) {
      showCopiedFeedback(btn);
      toast('Link copied to clipboard.', 'success');
      return true;
    }
    const urlEl = $('#share-public-url');
    if (urlEl && window.getSelection) {
      try {
        const range = document.createRange();
        range.selectNodeContents(urlEl);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      } catch (_) {}
    }
    toast(`Copy this link (selected above): ${url}`, 'info');
    return false;
  }

  async function sharePublicLink(btn) {
    if (!state.profile) return;
    const url = getPublicUrl(state.profile.username);
    const title = `${state.profile.displayName || state.profile.username} on Linkloom`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text: `Check out ${state.profile.displayName || '@' + state.profile.username}'s links`, url });
        toast('Shared successfully.', 'success');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        // Fall through to copy fallback when native share fails
      }
    }
    await copyPublicLink(btn);
  }

  // ---------------------------
  // Publish
  // ---------------------------
  function profilePayload(overrides = {}) {
    const p = state.profile || {};
    return {
      displayName: p.displayName || '',
      username: p.username || '',
      bio: p.bio || '',
      theme: p.theme || 'sage',
      bgColor: p.bgColor || '',
      textColor: p.textColor || '',
      buttonStyle: p.buttonStyle || 'solid',
      buttonShape: p.buttonShape || 'rounded',
      published: !!p.published,
      ...overrides,
    };
  }

  async function onPublishToggle(e) {
    if (!state.profile) return;
    const next = e.target.checked;
    const prev = state.profile.published;
    state.profile = { ...state.profile, published: next };
    syncProfileUI();
    try {
      const data = await api('/api/profile', {
        method: 'PUT',
        body: JSON.stringify(profilePayload({ published: next })),
      });
      state.profile = data.profile;
      syncProfileUI();
      toast(next ? 'Your page is now published.' : 'Your page is now unpublished.', 'success');
    } catch (err) {
      state.profile = { ...state.profile, published: prev };
      syncProfileUI();
      toast(err.message || 'Could not update publish status.', 'error');
    }
  }

  // ---------------------------
  // Profile save & avatar
  // ---------------------------
  async function onSaveProfile(e) {
    e.preventDefault();
    if (!state.profile || state.savingProfile) return;
    clearProfileErrors();
    setProfileNote('', '');

    const { displayName: rawName, username, bio: rawBio } = getProfileFormValues();
    const displayName = rawName.trim();
    const bio = rawBio.trim();

    let ok = true;
    if (!displayName) { setProfileError('profile-displayName-error', 'Display name is required.'); ok = false; }
    if (username.length < 3) { setProfileError('profile-username-error', 'Username must be at least 3 characters.'); ok = false; }
    else if (!USERNAME_RE.test(username)) {
      setProfileError('profile-username-error', 'Use lowercase letters, numbers, hyphens, or underscores (start and end with a letter or number).');
      ok = false;
    }
    if (bio.length > 160) { setProfileError('profile-bio-error', 'Bio must be 160 characters or fewer.'); ok = false; }
    if (!ok) return;

    const btn = $('#profile-save-btn');
    state.savingProfile = true;
    setButtonLoading(btn, true, 'Save changes', 'Saving...');
    const previousUsername = state.profile.username;
    try {
      if (username !== previousUsername) {
        const status = $('#profile-username-status');
        status.textContent = 'Checking availability…';
        status.className = 'username-status';
        let check;
        try {
          check = await fetchUsernameAvailability(username);
        } catch (checkErr) {
          status.textContent = '';
          throw new Error(checkErr.message || 'Could not verify username availability. Please try again.');
        }
        if (!check.available) {
          const msg = usernameReasonMessage(check.reason);
          status.textContent = msg;
          status.className = 'username-status unavailable';
          setProfileError('profile-username-error', msg);
          $('#profile-username').focus();
          setProfileNote('Please choose an available username before saving.', 'error');
          return;
        }
        status.textContent = 'Available';
        status.className = 'username-status available';
      }

      const data = await api('/api/profile', {
        method: 'PUT',
        body: JSON.stringify(profilePayload({ displayName, username, bio })),
      });
      state.profile = data.profile;
      state.savedUsername = data.profile.username;
      clearProfileErrors();
      syncProfileUI();
      syncProfileForm({ force: true });
      $('#profile-username-status').textContent = '';
      $('#profile-username-status').className = 'username-status';
      setProfileNote(
        username !== previousUsername
          ? `Saved. Your new public link is ${getPublicUrl(data.profile.username)}`
          : 'Changes saved.',
        'success'
      );
      toast('Profile saved.', 'success');
    } catch (err) {
      mapServerFields(err, {
        displayName: ['profile-displayName', 'profile-displayName-error'],
        username: ['profile-username', 'profile-username-error'],
        bio: ['profile-bio', 'profile-bio-error'],
      });
      const msg = err.message || 'Could not save your profile.';
      setProfileNote(msg, 'error');
      toast(msg, 'error');
    } finally {
      state.savingProfile = false;
      setButtonLoading(btn, false, 'Save changes', 'Saving...');
    }
  }

  function setProfileError(id, msg) {
    const el = document.getElementById(id);
    if (el) el.textContent = msg || '';
    const input = document.getElementById(id.replace(/-error$/, ''));
    if (input) input.classList.toggle('has-error', !!msg);
  }
  function clearProfileErrors() {
    ['profile-displayName-error', 'profile-username-error', 'profile-bio-error'].forEach(id => setProfileError(id, ''));
  }
  function setProfileNote(msg, type) {
    setNote('profile-save-note', msg, type);
  }

  function setAvatarStatus(message, type = '') {
    const status = $('#avatar-upload-status');
    status.textContent = message || '';
    status.className = `avatar-upload-status${type ? ` ${type}` : ''}`;
  }
  function setAvatarLoading(isLoading) {
    const input = $('#avatar-input');
    const label = $('#avatar-upload-label');
    input.disabled = isLoading;
    input.setAttribute('aria-busy', isLoading ? 'true' : 'false');
    label.textContent = isLoading ? 'Uploading...' : 'Upload photo';
  }
  function clearPendingAvatarPreview() {
    if (state.avatarPreviewUrl) URL.revokeObjectURL(state.avatarPreviewUrl);
    state.avatarPreviewUrl = '';
    state.pendingAvatarFile = null;
  }
  function showAvatarPreview(file) {
    if (state.avatarPreviewUrl) URL.revokeObjectURL(state.avatarPreviewUrl);
    state.avatarPreviewUrl = URL.createObjectURL(file);
    state.pendingAvatarFile = file;
    renderAvatar($('#profile-avatar-preview'), state.avatarPreviewUrl, state.profile?.displayName);
  }
  async function decodeImageFile(file) {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      return;
    }
    await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve();
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('The image could not be decoded.'));
      };
      image.src = url;
    });
  }
  async function validateAvatarFile(file) {
    if (file.size > 2 * 1024 * 1024) throw new Error('Image must be 2 MB or smaller.');
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
    if (!file.type || !allowed.includes(file.type)) throw new Error('Choose a JPG, JPEG, PNG, WEBP, or GIF image.');
    try {
      await decodeImageFile(file);
    } catch (_) {
      throw new Error('The selected file is not a valid decodable image.');
    }
  }
  async function uploadAvatarFile(file) {
    if (!file) return;
    $('#avatar-error').textContent = '';
    $('#avatar-retry-btn').hidden = true;
    setAvatarLoading(true);
    setAvatarStatus('Uploading profile photo...', 'loading');
    const fd = new FormData();
    fd.append('avatar', file);
    try {
      const res = await fetch('/api/profile/avatar', { method: 'POST', body: fd, credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      state.profile = data.profile;
      clearPendingAvatarPreview();
      syncProfileUI();
      setAvatarStatus('Profile photo uploaded.', 'success');
      toast('Profile photo updated.', 'success');
    } catch (err) {
      const message = err.message || 'Could not upload image.';
      $('#avatar-error').textContent = message;
      setAvatarStatus('Upload failed.', 'error');
      $('#avatar-retry-btn').hidden = false;
      toast(message, 'error');
    } finally {
      setAvatarLoading(false);
    }
  }
  async function onAvatarRetry() {
    await uploadAvatarFile(state.pendingAvatarFile);
  }
  async function onAvatarUpload(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    $('#avatar-error').textContent = '';
    $('#avatar-retry-btn').hidden = true;
    setAvatarStatus('', '');
    try {
      await validateAvatarFile(file);
      showAvatarPreview(file);
      await uploadAvatarFile(file);
    } catch (err) {
      $('#avatar-error').textContent = err.message || 'Could not upload image.';
      setAvatarStatus('Choose another image.', 'error');
      clearPendingAvatarPreview();
      toast(err.message || 'Could not upload image.', 'error');
    } finally {
      e.target.value = '';
    }
  }

  async function onRemoveAvatar() {
    if (!state.profile?.avatarUrl) {
      toast('There is no profile photo to remove.', 'info');
      return;
    }
    try {
      const data = await api('/api/profile/avatar', { method: 'DELETE' });
      state.profile = data.profile;
      clearPendingAvatarPreview();
      syncProfileUI();
      toast('Profile photo removed.', 'success');
    } catch (err) {
      toast(err.message || 'Could not remove photo.', 'error');
    }
  }

  // ---------------------------
  // Links CRUD & reorder
  // ---------------------------
  function openLinkModal(link = null) {
    const isEdit = !!link;
    $('#link-modal-title').textContent = isEdit ? 'Edit link' : 'Add new link';
    $('#link-modal-sub').textContent = isEdit ? 'Update this link’s details.' : 'Add something you want to share on your page.';
    $('#link-id').value = link?.id || '';
    $('#link-title').value = link?.title || '';
    $('#link-url').value = link?.url || '';
    $('#link-icon').value = link?.icon || '';
    $('#link-enabled').checked = link ? !!link.enabled : true;
    clearLinkErrors();
    $('#link-save-btn .btn-label').textContent = isEdit ? 'Save changes' : 'Save link';
    openModal($('#link-modal'));
    setTimeout(() => $('#link-title').focus(), 60);
  }

  function closeLinkModal() { closeModal($('#link-modal')); }

  function clearLinkErrors() {
    setErrorOn('link-title-error', 'link-title', '');
    setErrorOn('link-url-error', 'link-url', '');
  }

  async function onSaveLink(e) {
    e.preventDefault();
    if (state.savingLink) return;
    clearLinkErrors();
    const id = $('#link-id').value.trim();
    const title = $('#link-title').value.trim();
    const url = $('#link-url').value.trim();
    const icon = $('#link-icon').value;
    const enabled = $('#link-enabled').checked;

    let ok = true;
    if (!title) { setErrorOn('link-title-error', 'link-title', 'Title is required.'); ok = false; }
    else if (title.length > 80) { setErrorOn('link-title-error', 'link-title', 'Title must be 80 characters or fewer.'); ok = false; }
    if (!url) { setErrorOn('link-url-error', 'link-url', 'URL is required.'); ok = false; }
    else {
      try {
        const u = new URL(url);
        if (!['http:', 'https:'].includes(u.protocol)) throw new Error('bad');
      } catch {
        setErrorOn('link-url-error', 'link-url', 'Enter a valid URL starting with https:// or http://');
        ok = false;
      }
    }
    if (!ok) return;

    const btn = $('#link-save-btn');
    state.savingLink = true;
    setButtonLoading(btn, true, id ? 'Save changes' : 'Save link', 'Saving...');
    try {
      if (id) {
        const data = await api(`/api/links/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify({ title, url, icon, enabled }),
        });
        const idx = state.links.findIndex(l => l.id === id);
        if (idx !== -1) state.links[idx] = data.link;
        toast('Link updated.', 'success');
      } else {
        const data = await api('/api/links', {
          method: 'POST',
          body: JSON.stringify({ title, url, icon, enabled }),
        });
        state.links.push(data.link);
        toast('Link added.', 'success');
      }
      syncProfileUI();
      closeLinkModal();
    } catch (err) {
      const msg = err.message || 'Could not save the link.';
      if (/url/i.test(msg)) setErrorOn('link-url-error', 'link-url', msg);
      else if (/title/i.test(msg)) setErrorOn('link-title-error', 'link-title', msg);
      toast(msg, 'error');
    } finally {
      state.savingLink = false;
      setButtonLoading(btn, false, id ? 'Save changes' : 'Save link', 'Saving...');
    }
  }

  async function persistLinkOrder(next) {
    if (state.savingOrder) return;
    const previous = state.links.slice();
    state.savingOrder = true;
    state.links = next.map((link, index) => ({ ...link, position: index }));
    renderLinks();
    renderPreviews();
    try {
      const data = await api('/api/links/reorder', {
        method: 'PUT',
        body: JSON.stringify({ orderedIds: state.links.map(link => link.id) }),
      });
      state.links = data.links;
    } catch (err) {
      state.links = previous;
      toast(err.message || 'Could not reorder links.', 'error');
    } finally {
      state.savingOrder = false;
      syncProfileUI();
    }
  }

  function openConfirmDialog({ title, message, confirmLabel = 'Confirm', onConfirm }) {
    $('#confirm-modal-title').textContent = title;
    $('#confirm-modal-message').textContent = message;
    $('#confirm-ok').textContent = confirmLabel;
    $('#confirm-ok').disabled = false;
    state.confirmAction = onConfirm;
    openModal($('#confirm-modal'));
    setTimeout(() => $('#confirm-cancel').focus(), 40);
  }

  function confirmDeleteLink(link) {
    openConfirmDialog({
      title: 'Delete this link?',
      message: `"${link.title}" will be removed from your page. This cannot be undone.`,
      confirmLabel: 'Delete link',
      onConfirm: async () => {
        try {
          await api(`/api/links/${encodeURIComponent(link.id)}`, { method: 'DELETE' });
          state.links = state.links.filter(l => l.id !== link.id).map((l, i) => ({ ...l, position: i }));
          syncProfileUI();
          toast('Link deleted.', 'success');
          closeConfirmModal();
        } catch (err) {
          toast(err.message || 'Could not delete the link.', 'error');
        }
      },
    });
  }

  function closeConfirmModal() {
    state.confirmAction = null;
    closeModal($('#confirm-modal'));
  }

  // ---------------------------
  // Appearance (app theme + public profile appearance)
  // ---------------------------
  function initAppAppearanceControls() {
    syncAppAppearanceControls();
  }

  function bindAppAppearanceEvents() {
    $$('#mode-options input[name="colorMode"]').forEach(input => {
      input.addEventListener('change', () => {
        if (input.checked && window.LinkloomTheme) window.LinkloomTheme.setAppTheme(input.value);
      });
    });
    $$('.accent-swatch[data-accent]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (window.LinkloomTheme) window.LinkloomTheme.setAccent(btn.dataset.accent);
        syncAppAppearanceControls();
      });
    });
    window.addEventListener('linkloom:themechange', syncAppAppearanceControls);
  }

  function syncAppAppearanceControls() {
    if (!window.LinkloomTheme) return;
    const appTheme = window.LinkloomTheme.getAppTheme();
    $$('#mode-options input[name="colorMode"]').forEach(input => {
      input.checked = input.value === appTheme;
    });
    const accent = window.LinkloomTheme.getAccent();
    $$('.accent-swatch[data-accent]').forEach(btn => {
      const active = btn.dataset.accent === accent;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function appearanceFromInputs() {
    const bg = parseHexColor($('#bg-color-input').value);
    const text = parseHexColor($('#text-color-input').value);
    const style = $(`input[name="buttonStyle"]:checked`)?.value || 'solid';
    const shape = $(`input[name="buttonShape"]:checked`)?.value || 'rounded';
    return {
      theme: state.appearanceDraft?.theme || state.profile?.theme || 'sage',
      bgColor: bg.ok ? bg.value : '',
      textColor: text.ok ? text.value : '',
      buttonStyle: BUTTON_STYLES.includes(style) ? style : 'solid',
      buttonShape: BUTTON_SHAPES.includes(shape) ? shape : 'rounded',
    };
  }

  function appearanceIsDirty() {
    if (!state.profile || !state.appearanceDraft) return false;
    const saved = normalizeAppearanceInput(state.profile);
    const draft = appearanceFromInputs();
    return draft.theme !== saved.theme
      || draft.bgColor !== saved.bgColor
      || draft.textColor !== saved.textColor
      || draft.buttonStyle !== saved.buttonStyle
      || draft.buttonShape !== saved.buttonShape;
  }

  function syncAppearanceErrors(kind) {
    if (kind === '' || kind === 'bg') setErrorOn('bg-color-error', 'bg-color-input', '');
    if (kind === '' || kind === 'text') setErrorOn('text-color-error', 'text-color-input', '');
  }

  function updateAppearanceBadge() {
    const badge = $('#profile-theme-saved-badge');
    const dirty = appearanceIsDirty();
    badge.textContent = dirty ? 'Unsaved changes' : 'Saved';
    badge.classList.toggle('badge-green', !dirty);
    badge.classList.toggle('badge-warn', dirty);
  }

  function updateColorHints() {
    const t = getThemeTokens(state.appearanceDraft?.theme);
    setText('bg-color-hint', `Leave blank to use your theme's default background (${t.bg}).`);
    setText('text-color-hint', `Leave blank to use your theme's default text colour (${t.ink}).`);
  }

  function syncAppearanceForm({ force = false } = {}) {
    if (!state.profile) return;
    if (!state.appearanceDraft) state.appearanceDraft = normalizeAppearanceInput(state.profile);
    const draft = state.appearanceDraft;
    const t = getThemeTokens(draft.theme);

    const bgInput = $('#bg-color-input');
    const textInput = $('#text-color-input');
    if (force || document.activeElement !== bgInput) bgInput.value = draft.bgColor || '';
    if (force || document.activeElement !== textInput) textInput.value = draft.textColor || '';
    $('#bg-color-picker').value = draft.bgColor || t.bg;
    $('#text-color-picker').value = draft.textColor || t.ink;

    $$('input[name="buttonStyle"]').forEach(input => { input.checked = input.value === draft.buttonStyle; });
    $$('input[name="buttonShape"]').forEach(input => { input.checked = input.value === draft.buttonShape; });

    updateColorHints();
    syncProfileThemeUI();
    updateAppearanceBadge();
  }

  function refreshAppearancePreviewFromInputs({ validateColors = true } = {}) {
    if (validateColors) {
      const bgRaw = $('#bg-color-input').value.trim();
      const textRaw = $('#text-color-input').value.trim();
      const bg = parseHexColor(bgRaw);
      const text = parseHexColor(textRaw);
      setErrorOn('bg-color-error', 'bg-color-input', bg.ok ? '' : 'Use a hex colour like #f4f6f4 (or leave blank).');
      setErrorOn('text-color-error', 'text-color-input', text.ok ? '' : 'Use a hex colour like #1f2a26 (or leave blank).');
      if (bg.ok) $('#bg-color-picker').value = bg.value || getThemeTokens(state.appearanceDraft.theme).bg;
      if (text.ok) $('#text-color-picker').value = text.value || getThemeTokens(state.appearanceDraft.theme).ink;
    }

    state.appearanceDraft = appearanceFromInputs();
    renderPreviews();
    updateAppearanceBadge();
  }

  function bindPublicAppearanceEvents() {
    renderProfileThemeGrid();

    $('#bg-color-picker').addEventListener('input', (e) => {
      $('#bg-color-input').value = e.target.value;
      setErrorOn('bg-color-error', 'bg-color-input', '');
      refreshAppearancePreviewFromInputs();
    });
    $('#text-color-picker').addEventListener('input', (e) => {
      $('#text-color-input').value = e.target.value;
      setErrorOn('text-color-error', 'text-color-input', '');
      refreshAppearancePreviewFromInputs();
    });
    $('#bg-color-input').addEventListener('input', () => refreshAppearancePreviewFromInputs());
    $('#text-color-input').addEventListener('input', () => refreshAppearancePreviewFromInputs());
    $('#bg-color-input').addEventListener('change', (e) => {
      const parsed = parseHexColor(e.target.value);
      if (parsed.ok) {
        e.target.value = parsed.value;
        refreshAppearancePreviewFromInputs();
      }
    });
    $('#text-color-input').addEventListener('change', (e) => {
      const parsed = parseHexColor(e.target.value);
      if (parsed.ok) {
        e.target.value = parsed.value;
        refreshAppearancePreviewFromInputs();
      }
    });

    $('#bg-color-reset').addEventListener('click', () => {
      $('#bg-color-input').value = '';
      $('#bg-color-picker').value = getThemeTokens(state.appearanceDraft.theme).bg;
      setErrorOn('bg-color-error', 'bg-color-input', '');
      refreshAppearancePreviewFromInputs();
    });
    $('#text-color-reset').addEventListener('click', () => {
      $('#text-color-input').value = '';
      $('#text-color-picker').value = getThemeTokens(state.appearanceDraft.theme).ink;
      setErrorOn('text-color-error', 'text-color-input', '');
      refreshAppearancePreviewFromInputs();
    });

    $$('input[name="buttonStyle"], input[name="buttonShape"]').forEach(input => {
      input.addEventListener('change', () => refreshAppearancePreviewFromInputs());
    });

    $('#appearance-reset-btn').addEventListener('click', () => {
      const theme = state.appearanceDraft?.theme || 'sage';
      state.appearanceDraft = { theme, bgColor: '', textColor: '', buttonStyle: 'solid', buttonShape: 'rounded' };
      setErrorOn('bg-color-error', 'bg-color-input', '');
      setErrorOn('text-color-error', 'text-color-input', '');
      syncAppearanceForm({ force: true });
      renderPreviews();
      setAppearanceNote(
        appearanceIsDirty()
          ? 'Custom overrides cleared. Click "Save appearance" to apply these defaults.'
          : 'Your page already uses the default appearance settings.',
        appearanceIsDirty() ? '' : 'success'
      );
    });

    $('#appearance-form').addEventListener('submit', onSaveAppearance);
  }

  function setAppearanceNote(msg, type) {
    setNote('appearance-save-note', msg, type);
  }

  async function onSaveAppearance(e) {
    e.preventDefault();
    if (!state.profile || state.savingAppearance) return;
    setAppearanceNote('', '');

    refreshAppearancePreviewFromInputs();
    if ($('#bg-color-error').textContent || $('#text-color-error').textContent) {
      setAppearanceNote('Fix the highlighted colour values before saving.', 'error');
      return;
    }
    const draft = appearanceFromInputs();
    const btn = $('#appearance-save-btn');
    state.savingAppearance = true;
    setButtonLoading(btn, true, 'Save appearance', 'Saving...');
    try {
      const data = await api('/api/profile', {
        method: 'PUT',
        body: JSON.stringify(profilePayload(draft)),
      });
      state.profile = data.profile;
      state.appearanceDraft = normalizeAppearanceInput(data.profile);
      syncProfileUI();
      syncAppearanceForm({ force: true });
      setAppearanceNote('Appearance saved to your public page.', 'success');
      toast('Appearance saved.', 'success');
    } catch (err) {
      const fields = (err.data && err.data.fields) || {};
      if (fields.bgColor) setErrorOn('bg-color-error', 'bg-color-input', fields.bgColor);
      if (fields.textColor) setErrorOn('text-color-error', 'text-color-input', fields.textColor);
      setAppearanceNote(err.message || 'Could not save appearance.', 'error');
      toast(err.message || 'Could not save appearance.', 'error');
      updateAppearanceBadge();
    } finally {
      state.savingAppearance = false;
      setButtonLoading(btn, false, 'Save appearance', 'Saving...');
    }
  }

  function renderProfileThemeGrid() {
    const grid = $('#profile-theme-grid');
    if (!grid) return;
    grid.innerHTML = PROFILE_THEMES.map(t => `
      <button type="button" class="profile-theme-card" data-profile-theme="${escapeHtml(t.id)}" aria-pressed="false">
        <div class="profile-theme-preview" style="background:${t.bg}; --pt-surface:${t.surface}; --pt-accent:${t.accent}; --pt-accent-soft:${t.accentSoft}; --pt-line:${t.line};">
          <span class="ptp-avatar"></span>
          <span class="ptp-line"></span>
          <span class="ptp-line short"></span>
          <span class="ptp-btn"></span>
          <span class="ptp-btn accent"></span>
        </div>
        <div class="profile-theme-meta">
          <span class="profile-theme-name">${escapeHtml(t.name)}</span>
          <span class="profile-theme-check" aria-hidden="true">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m20 6-11 11-5-5"/></svg>
          </span>
        </div>
      </button>
    `).join('');

    $$('.profile-theme-card', grid).forEach(card => {
      card.addEventListener('click', () => {
        const id = card.dataset.profileTheme;
        if (!state.appearanceDraft) state.appearanceDraft = normalizeAppearanceInput(state.profile);
        state.appearanceDraft.theme = id;
        const t = getThemeTokens(id);
        if (!$('#bg-color-input').value.trim()) $('#bg-color-picker').value = t.bg;
        if (!$('#text-color-input').value.trim()) $('#text-color-picker').value = t.ink;
        setErrorOn('bg-color-error', 'bg-color-input', '');
        setErrorOn('text-color-error', 'text-color-input', '');
        updateColorHints();
        syncProfileThemeUI();
        renderPreviews();
        updateAppearanceBadge();
        setAppearanceNote('', '');
      });
    });
    syncProfileThemeUI();
  }

  function syncProfileThemeUI() {
    const active = state.appearanceDraft?.theme || state.profile?.theme || 'sage';
    $$('.profile-theme-card[data-profile-theme]').forEach(card => {
      const isActive = card.dataset.profileTheme === active;
      card.classList.toggle('is-active', isActive);
      card.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  // ---------------------------
  // Modal helpers
  // ---------------------------
  function getFocusable(container) {
    return $$('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', container)
      .filter(el => el.offsetParent !== null);
  }

  function trapFocus(e, backdrop) {
    const focusables = getFocusable(backdrop);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function openModal(backdrop) {
    if (!backdrop) return;
    if (!$('.modal-backdrop.is-open')) state.lastModalFocus = document.activeElement;
    backdrop.classList.add('is-open');
    backdrop.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }
  function closeModal(backdrop) {
    if (!backdrop) return;
    backdrop.classList.remove('is-open');
    backdrop.setAttribute('aria-hidden', 'true');
    if (!$('.modal-backdrop.is-open')) {
      document.body.style.overflow = '';
      if (state.lastModalFocus && typeof state.lastModalFocus.focus === 'function' && document.contains(state.lastModalFocus)) {
        state.lastModalFocus.focus();
      }
      state.lastModalFocus = null;
    }
  }

  function setButtonLoading(btn, isLoading, normalLabel, loadingLabel) {
    if (!btn) return;
    btn.disabled = isLoading;
    btn.setAttribute('aria-busy', isLoading ? 'true' : 'false');
    const label = btn.querySelector('.btn-label');
    if (isLoading) {
      if (label) label.textContent = loadingLabel;
      if (!btn.querySelector('.spinner')) {
        const s = document.createElement('span');
        s.className = 'spinner';
        s.setAttribute('aria-hidden', 'true');
        btn.prepend(s);
      }
    } else {
      if (label) label.textContent = normalLabel;
      const s = btn.querySelector('.spinner');
      if (s) s.remove();
    }
  }

  // ---------------------------
  // Init
  // ---------------------------
  document.addEventListener('DOMContentLoaded', () => {
    bindLinkListEvents();
    initNav();
    initAccountMenu();
    bindEvents();
    bindAppAppearanceEvents();
    bindPublicAppearanceEvents();
    load();
  });

})();
