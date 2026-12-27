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
    if (!viewport) return;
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
      el.addEventListener('animationend', () => el.remove(), { once: true });
    }, 2800);
  }

  function debounce(fn, ms) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    });
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json().catch(() => ({})) : null;
    if (!res.ok) {
      const err = new Error((data && data.error) || 'Request failed.');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso.replace(' ', 'T') + (iso.endsWith('Z') ? '' : 'Z'));
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  }

  function getPublicBase() {
    return window.location.origin;
  }
  function getPublicUrl(username) {
    return `${getPublicBase()}/${encodeURIComponent(username || '')}`;
  }
  function getPublicPretty(username) {
    const host = window.location.host;
    return `${host}/${username || 'username'}`;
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
  // State
  // ---------------------------
  const state = {
    user: null,
    profile: null,
    savedUsername: null,
    links: [],
    activeView: 'overview',
    savingProfile: false,
    savingLink: false,
    savingOrder: false,
    draggingId: null,
  };

  const PROFILE_THEMES = [
    { id: 'sage', name: 'Sage', vars: { bg: '#f4f6f4', surface: '#ffffff', accent: '#5f7a6a', soft: '#e8eeea', line: '#d8e2dc' } },
    { id: 'slate', name: 'Slate', vars: { bg: '#f4f6f8', surface: '#ffffff', accent: '#5f6f82', soft: '#e9ecef', line: '#d8dfe6' } },
    { id: 'dusk', name: 'Dusk', vars: { bg: '#f7f5f8', surface: '#ffffff', accent: '#7a6a86', soft: '#f0eaef', line: '#e1d9e4' } },
    { id: 'sand', name: 'Sand', vars: { bg: '#f8f6f2', surface: '#ffffff', accent: '#8a7662', soft: '#f3ede7', line: '#e4ddd4' } },
    { id: 'ocean', name: 'Ocean', vars: { bg: '#f3f7f8', surface: '#ffffff', accent: '#567a86', soft: '#e7eff1', line: '#d7e3e6' } },
    { id: 'forest', name: 'Forest', vars: { bg: '#f3f7f5', surface: '#ffffff', accent: '#4f7a63', soft: '#e6efe9', line: '#d6e3da' } },
    { id: 'midnight', name: 'Midnight', vars: { bg: '#181c1f', surface: '#20262a', accent: '#8fb3a0', soft: '#28322e', line: '#333b40' } },
  ];

  // ---------------------------
  // Navigation / shell
  // ---------------------------
  function setView(view, { pushHash = true } = {}) {
    const allowed = ['overview', 'links', 'profile', 'appearance', 'settings'];
    const next = allowed.includes(view) ? view : 'overview';
    state.activeView = next;
    $$('.dash-nav-item[data-view]').forEach(btn => {
      const active = btn.dataset.view === next;
      btn.classList.toggle('is-active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    $$('.dash-view').forEach(section => {
      section.classList.toggle('is-active', section.id === `view-${next}`);
    });
    const titles = {
      overview: 'Overview',
      links: 'Links',
      profile: 'Profile',
      appearance: 'Appearance',
      settings: 'Settings',
    };
    $('#topbar-title').textContent = titles[next] || 'Dashboard';
    if (pushHash) {
      const url = new URL(window.location.href);
      url.hash = next === 'overview' ? '' : next;
      history.replaceState(null, '', url);
    }
    closeSidebar();
  }

  function initNav() {
    $$('.dash-nav-item[data-view]').forEach(btn => {
      btn.addEventListener('click', () => setView(btn.dataset.view));
    });

    const hash = (window.location.hash || '').replace('#', '').toLowerCase();
    if (hash) setView(hash, { pushHash: false });

    // Mobile sidebar
    $('#dash-menu-btn').addEventListener('click', openSidebar);
    $('#dash-sidebar-close').addEventListener('click', closeSidebar);
    $('#dash-backdrop').addEventListener('click', closeSidebar);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { closeSidebar(); closeLinkModal(); closeConfirmModal(); }
    });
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

  function syncProfileUI() {
    const p = state.profile;
    if (!p) return;

    // Sidebar user
    $('#sidebar-user-name').textContent = p.displayName || 'Your name';
    $('#sidebar-user-handle').textContent = `@${p.username}`;
    renderAvatar($('#sidebar-avatar'), p.avatarUrl, p.displayName);
    $('#nav-links-count').textContent = String(state.links.length);

    // Topbar
    $('#topbar-greeting').textContent = `Welcome back${p.displayName ? ', ' + p.displayName.split(/\s+/)[0] : ''}`;
    const publicUrl = getPublicUrl(p.username);
    const topbarView = $('#topbar-view-page');
    topbarView.href = publicUrl;

    // Overview
    $('#overview-name').textContent = p.displayName || 'Your name';
    $('#overview-handle').textContent = `@${p.username}`;
    $('#overview-bio').textContent = p.bio || 'Add a short bio to tell people what you do.';
    renderAvatar($('#overview-avatar'), p.avatarUrl, p.displayName);
    $('#overview-public-url').textContent = getPublicPretty(p.username);

    const total = state.links.length;
    const active = state.links.filter(l => l.enabled).length;
    $('#stat-total-links').textContent = String(total);
    $('#stat-total-links-meta').textContent = total === 1 ? 'Link on your page' : 'Links on your page';
    $('#stat-active-links').textContent = String(active);
    $('#stat-active-links-meta').textContent = active === 1 ? 'Shown to visitors' : 'Shown to visitors';
    $('#stat-status').textContent = p.published ? 'Published' : 'Draft';
    $('#stat-status-meta').textContent = p.published ? 'Anyone with your link can see it' : 'Only you can see it';
    $('#publish-toggle').checked = !!p.published;
    $('#publish-hint').textContent = p.published
      ? 'Your page is live. Anyone with your link can see it.'
      : 'When published, anyone with your link can see your page.';

    // Settings
    $('#settings-email').textContent = state.user?.email || '—';
    $('#settings-username').textContent = `@${p.username}`;
    $('#settings-created').textContent = formatDate(state.user?.createdAt);
    $('#settings-public-url').textContent = getPublicPretty(p.username);
    $('#settings-view-page').href = publicUrl;

    // Profile form (only if not actively typing? we keep in sync on load and on save)
    syncProfileForm();
    renderLinks();
    renderPreviews();
    syncProfileThemeUI();
  }

  function syncProfileForm() {
    const p = state.profile;
    if (!p) return;
    const nameEl = $('#profile-displayName');
    const userEl = $('#profile-username');
    const bioEl = $('#profile-bio');
    if (document.activeElement !== nameEl) nameEl.value = p.displayName || '';
    if (document.activeElement !== userEl) userEl.value = p.username || '';
    if (document.activeElement !== bioEl) bioEl.value = p.bio || '';
    renderAvatar($('#profile-avatar-preview'), p.avatarUrl, p.displayName);
    updateBioCount();
    updateProfileUrlPreview();
  }

  function updateBioCount() {
    const bio = $('#profile-bio').value || '';
    $('#bio-char-count').textContent = `${bio.length} / 160`;
  }
  function updateProfileUrlPreview() {
    const u = ($('#profile-username').value || '').trim().toLowerCase() || 'yourname';
    $('#profile-url-preview').textContent = `${window.location.host}/${u}`;
  }

  const checkUsername = debounce(async (value) => {
    const status = $('#profile-username-status');
    if (!status) return;
    const u = value.trim().toLowerCase();
    if (u === state.savedUsername) {
      status.textContent = '';
      status.className = 'username-status';
      return;
    }
    if (u.length < 3) {
      status.textContent = 'Too short';
      status.className = 'username-status unavailable';
      return;
    }
    try {
      const data = await api(`/api/profile/check-username?username=${encodeURIComponent(u)}`);
      if (($('#profile-username').value || '').trim().toLowerCase() !== u) return;
      status.textContent = data.available ? 'Available' : (data.reason || 'Taken');
      status.className = `username-status ${data.available ? 'available' : 'unavailable'}`;
    } catch (_) {
      status.textContent = '';
      status.className = 'username-status';
    }
  }, 350);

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
          <button class="link-drag-handle" type="button" aria-label="Drag to reorder" title="Drag to reorder">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 6h.01M8 12h.01M8 18h.01M16 6h.01M16 12h.01M16 18h.01"/></svg>
          </button>
          <div class="link-item-icon" aria-hidden="true">${iconSvg(link.icon)}</div>
          <div class="link-item-body">
            <div class="link-item-title-row">
              <p class="link-item-title">${escapeHtml(link.title)}</p>
              ${isDisabled ? '<span class="badge badge-gray link-item-badge">Hidden</span>' : '<span class="badge badge-green link-item-badge">Visible</span>'}
            </div>
            <span class="link-item-url" title="${escapeHtml(link.url)}">${escapeHtml(domain || link.url)}</span>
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
            <button class="btn-icon btn-icon-sm" type="button" data-action="edit" data-id="${escapeHtml(link.id)}" aria-label="Edit ${escapeHtml(link.title)}">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button class="btn-icon btn-icon-sm" type="button" data-action="delete" data-id="${escapeHtml(link.id)}" aria-label="Delete ${escapeHtml(link.title)}">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </div>`;
    }).join('');

    bindLinkListEvents();
  }

  function safeDomain(url) {
    try { const u = new URL(url); return u.hostname.replace(/^www\./, ''); } catch { return ''; }
  }

  function renderPreviews() {
    const p = state.profile;
    if (!p) return;
    const containers = [$('#overview-preview-inner'), $('#profile-preview-inner')].filter(Boolean);
    const links = state.links.filter(l => l.enabled);
    const avatar = p.avatarUrl
      ? `<div class="preview-avatar"><img src="${escapeHtml(p.avatarUrl)}" alt="${escapeHtml(p.displayName)}" /></div>`
      : `<div class="preview-avatar"><span>${escapeHtml(initials(p.displayName))}</span></div>`;

    const linksHtml = links.length
      ? `<div class="preview-links">${links.map(l => `
          <div class="preview-link">
            <span class="preview-link-icon" aria-hidden="true">${iconSvg(l.icon)}</span>
            <span class="preview-link-title">${escapeHtml(l.title)}</span>
            <span class="preview-link-arrow" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 17 17 7M7 7h10v10"/></svg></span>
          </div>`).join('')}</div>`
      : `<div class="preview-empty">Your visible links will appear here.</div>`;

    const html = `
      <div class="preview-profile" data-preview-theme="${escapeHtml(p.theme || 'sage')}">
        ${avatar}
        <p class="preview-name">${escapeHtml(p.displayName || 'Your name')}</p>
        <p class="preview-handle">@${escapeHtml(p.username || 'username')}</p>
        <p class="preview-bio">${escapeHtml(p.bio || 'A short bio will appear here.')}</p>
        ${linksHtml}
        <p class="preview-brand">linkloom</p>
      </div>`;

    containers.forEach(c => {
      c.innerHTML = html;
      // Apply profile theme variables to the phone preview container
      applyPreviewTheme(c.closest('.phone-preview'), p.theme || 'sage');
    });
  }

  function applyPreviewTheme(container, themeId) {
    if (!container) return;
    const t = PROFILE_THEMES.find(x => x.id === themeId) || PROFILE_THEMES[0];
    container.style.setProperty('--p-bg', t.vars.bg);
    container.style.setProperty('--p-surface', t.vars.surface);
    container.style.setProperty('--p-accent', t.vars.accent);
    container.style.setProperty('--p-accent-soft', t.vars.soft);
    container.style.setProperty('--p-line', t.vars.line);
    container.style.setProperty('--p-ink', t.id === 'midnight' ? '#eef2f1' : '#1f2a26');
    container.style.setProperty('--p-muted', t.id === 'midnight' ? '#a8b3b0' : '#5f6c66');
  }
  // ---------------------------
  // Data loading
  // ---------------------------
  async function load() {
    try {
      const me = await api('/api/auth/me');
      if (!me.user) {
        window.location.href = '/login';
        return;
      }
      state.user = me.user;
      const data = await api('/api/profile');
      state.profile = data.profile;
      state.savedUsername = data.profile.username;
      state.links = Array.isArray(data.links) ? data.links : [];
      syncProfileUI();
      initAppearance();
      handleWelcome();
    } catch (err) {
      console.error(err);
      if (err.status === 401) {
        window.location.href = '/login';
        return;
      }
      toast('Could not load your dashboard. Please refresh.', 'error');
    }
  }

  function handleWelcome() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('welcome') === '1') {
      $('#welcome-banner').style.display = 'flex';
      // clean URL
      params.delete('welcome');
      const url = new URL(window.location.href);
      url.search = params.toString();
      history.replaceState(null, '', url);
    }
  }

  // ---------------------------
  // Events
  // ---------------------------
  function bindEvents() {
    // Welcome dismiss
    $('#welcome-dismiss').addEventListener('click', () => {
      $('#welcome-banner').style.display = 'none';
    });

    // Logout
    $('#logout-btn').addEventListener('click', logout);
    $('#logout-btn-settings').addEventListener('click', logout);

    // Copy link buttons
    $('#copy-link-btn').addEventListener('click', () => copyPublicLink($('#copy-link-btn')));
    $('#copy-link-btn-settings').addEventListener('click', () => copyPublicLink($('#copy-link-btn-settings')));

    // Publish toggle
    $('#publish-toggle').addEventListener('change', onPublishToggle);

    // Add link
    $('#add-link-btn').addEventListener('click', () => openLinkModal());
    $('#add-link-btn-empty').addEventListener('click', () => openLinkModal());
    $('#overview-add-link-btn').addEventListener('click', () => {
      setView('links');
      openLinkModal();
    });

    // Link modal
    $('#link-modal-close').addEventListener('click', closeLinkModal);
    $('#link-modal-cancel').addEventListener('click', closeLinkModal);
    $('#link-modal').addEventListener('click', (e) => {
      if (e.target === $('#link-modal')) closeLinkModal();
    });
    $('#link-form').addEventListener('submit', onSaveLink);

    // Confirm modal
    $('#confirm-cancel').addEventListener('click', closeConfirmModal);
    $('#confirm-modal').addEventListener('click', (e) => {
      if (e.target === $('#confirm-modal')) closeConfirmModal();
    });

    // Profile form
    $('#profile-form').addEventListener('submit', onSaveProfile);
    $('#profile-displayName').addEventListener('input', () => {
      // live preview name update
      if (state.profile) {
        state.profile.displayName = $('#profile-displayName').value;
        renderPreviews();
        renderAvatar($('#profile-avatar-preview'), state.profile.avatarUrl, state.profile.displayName);
      }
    });
    $('#profile-username').addEventListener('input', (e) => {
      updateProfileUrlPreview();
      checkUsername(e.target.value);
      if (state.profile) {
        state.profile.username = ($('#profile-username').value || '').trim().toLowerCase();
        renderPreviews();
      }
    });
    $('#profile-bio').addEventListener('input', () => {
      updateBioCount();
      if (state.profile) {
        state.profile.bio = $('#profile-bio').value;
        renderPreviews();
      }
    });

    // Avatar
    $('#avatar-input').addEventListener('change', onAvatarUpload);
    $('#remove-avatar-btn').addEventListener('click', onRemoveAvatar);

    // Theme toggle (topbar)
    const themeBtn = $('#dash-theme-toggle');
    function syncThemeBtn() {
      if (!window.LinkloomTheme) return;
      const scheme = window.LinkloomTheme.getResolvedScheme();
      themeBtn.setAttribute('aria-label', scheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    }
    if (themeBtn && window.LinkloomTheme) {
      syncThemeBtn();
      themeBtn.addEventListener('click', () => { window.LinkloomTheme.toggleLightDark(); syncThemeBtn(); syncAppearanceControls(); });
      window.addEventListener('linkloom:themechange', () => { syncThemeBtn(); syncAppearanceControls(); });
    }
  }

  async function logout() {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch (_) { /* ignore */ }
    window.location.href = '/login';
  }

  async function copyPublicLink(btn) {
    const url = getPublicUrl(state.profile?.username || '');
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied to clipboard.', 'success');
      if (btn) {
        const span = btn.querySelector('span');
        const original = span ? span.textContent : null;
        if (span) span.textContent = 'Copied!';
        btn.classList.add('copied');
        setTimeout(() => { if (span && original) span.textContent = original; btn.classList.remove('copied'); }, 1600);
      }
    } catch (_) {
      // Fallback
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('Link copied to clipboard.', 'success'); }
      catch { toast('Could not copy the link.', 'error'); }
      document.body.removeChild(ta);
    }
  }

  // ---------------------------
  // Publish
  // ---------------------------
  async function onPublishToggle(e) {
    const next = e.target.checked;
    const prev = state.profile.published;
    state.profile.published = next;
    syncProfileUI();
    try {
      const data = await api('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName: state.profile.displayName,
          username: state.profile.username,
          bio: state.profile.bio || '',
          theme: state.profile.theme || 'sage',
          published: next,
        })
      });
      state.profile = data.profile;
      syncProfileUI();
      toast(next ? 'Your page is now published.' : 'Your page is now unpublished.', 'success');
    } catch (err) {
      state.profile.published = prev;
      syncProfileUI();
      toast(err.message || 'Could not update publish status.', 'error');
    }
  }
  // ---------------------------
  // Profile save
  // ---------------------------
  async function onSaveProfile(e) {
    e.preventDefault();
    if (!state.profile) return;
    clearProfileErrors();

    const displayName = $('#profile-displayName').value.trim();
    const username = $('#profile-username').value.trim().toLowerCase();
    const bio = $('#profile-bio').value.trim();
    const theme = state.profile.theme || 'sage';

    let ok = true;
    if (!displayName) { setProfileError('profile-displayName-error', 'Display name is required.'); ok = false; }
    if (username.length < 3) { setProfileError('profile-username-error', 'Username must be at least 3 characters.'); ok = false; }
    else if (!/^[a-z0-9](?:[a-z0-9_-]{1,28}[a-z0-9])$/.test(username)) {
      setProfileError('profile-username-error', 'Use lowercase letters, numbers, hyphens, or underscores (start and end with a letter or number).');
      ok = false;
    }
    if (bio.length > 160) { setProfileError('profile-bio-error', 'Bio must be 160 characters or fewer.'); ok = false; }
    if (!ok) return;

    const btn = $('#profile-save-btn');
    setButtonLoading(btn, true, 'Save changes', 'Saving...');
    setFormNote('', '');
    try {
      const data = await api('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({ displayName, username, bio, theme, published: !!state.profile.published })
      });
      state.profile = data.profile;
      state.savedUsername = data.profile.username;
      syncProfileUI();
      $('#profile-username-status').textContent = '';
      $('#profile-username-status').className = 'username-status';
      setFormNote('Changes saved.', 'success');
      toast('Profile saved.', 'success');
    } catch (err) {
      const msg = err.message || 'Could not save your profile.';
      if (/username/i.test(msg)) setProfileError('profile-username-error', msg);
      else setFormNote(msg, 'error');
      toast(msg, 'error');
    } finally {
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
  function setFormNote(msg, type) {
    const el = $('#profile-save-note');
    el.textContent = msg || '';
    el.className = 'form-actions-note' + (type ? ' ' + type : '');
  }
  // ---------------------------
  // Avatar
  // ---------------------------
  async function onAvatarUpload(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    $('#avatar-error').textContent = '';
    if (file.size > 2 * 1024 * 1024) {
      $('#avatar-error').textContent = 'Image must be 2 MB or smaller.';
      e.target.value = '';
      return;
    }
    const fd = new FormData();
    fd.append('avatar', file);
    try {
      const res = await fetch('/api/profile/avatar', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      state.profile = data.profile;
      syncProfileUI();
      toast('Profile photo updated.', 'success');
    } catch (err) {
      $('#avatar-error').textContent = err.message || 'Could not upload image.';
      toast(err.message || 'Could not upload image.', 'error');
    } finally {
      e.target.value = '';
    }
  }

  async function onRemoveAvatar() {
    if (!state.profile?.avatarUrl) return;
    try {
      const data = await api('/api/profile/avatar', { method: 'DELETE' });
      state.profile = data.profile;
      syncProfileUI();
      toast('Profile photo removed.', 'success');
    } catch (err) {
      toast(err.message || 'Could not remove photo.', 'error');
    }
  }
  // ---------------------------
  // Links CRUD
  // ---------------------------
  function openLinkModal(link = null) {
    const isEdit = !!link;
    $('#link-modal-title').textContent = isEdit ? 'Edit link' : 'Add a link';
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
    $('#link-title-error').textContent = '';
    $('#link-url-error').textContent = '';
    $('#link-title').classList.remove('has-error');
    $('#link-url').classList.remove('has-error');
  }

  async function onSaveLink(e) {
    e.preventDefault();
    clearLinkErrors();
    const id = $('#link-id').value.trim();
    const title = $('#link-title').value.trim();
    const url = $('#link-url').value.trim();
    const icon = $('#link-icon').value;
    const enabled = $('#link-enabled').checked;

    let ok = true;
    if (!title) { $('#link-title-error').textContent = 'Title is required.'; $('#link-title').classList.add('has-error'); ok = false; }
    if (!url) { $('#link-url-error').textContent = 'URL is required.'; $('#link-url').classList.add('has-error'); ok = false; }
    else {
      try {
        const u = new URL(url);
        if (!['http:', 'https:'].includes(u.protocol)) throw new Error('bad');
      } catch {
        $('#link-url-error').textContent = 'Enter a valid URL starting with https:// or http://';
        $('#link-url').classList.add('has-error');
        ok = false;
      }
    }
    if (!ok) return;

    const btn = $('#link-save-btn');
    setButtonLoading(btn, true, id ? 'Save changes' : 'Save link', 'Saving...');
    try {
      if (id) {
        const data = await api(`/api/links/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify({ title, url, icon, enabled })
        });
        const idx = state.links.findIndex(l => l.id === id);
        if (idx !== -1) state.links[idx] = data.link;
        toast('Link updated.', 'success');
      } else {
        const data = await api('/api/links', {
          method: 'POST',
          body: JSON.stringify({ title, url, icon, enabled })
        });
        state.links.push(data.link);
        toast('Link added.', 'success');
      }
      syncProfileUI();
      closeLinkModal();
    } catch (err) {
      toast(err.message || 'Could not save the link.', 'error');
    } finally {
      setButtonLoading(btn, false, id ? 'Save changes' : 'Save link', 'Saving...');
    }
  }

  function bindLinkListEvents() {
    // Edit/delete
    $$('#links-list [data-action="edit"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const link = state.links.find(l => l.id === btn.dataset.id);
        if (link) openLinkModal(link);
      });
    });
    $$('#links-list [data-action="delete"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const link = state.links.find(l => l.id === btn.dataset.id);
        if (link) confirmDeleteLink(link);
      });
    });
    // Toggle visibility
    $$('#links-list .link-toggle-input').forEach(input => {
      input.addEventListener('change', async () => {
        const link = state.links.find(l => l.id === input.dataset.id);
        if (!link) return;
        const prev = link.enabled;
        link.enabled = input.checked;
        syncProfileUI();
        try {
          const data = await api(`/api/links/${encodeURIComponent(link.id)}`, {
            method: 'PUT',
            body: JSON.stringify({ enabled: link.enabled })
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
    });

    $$('#links-list .link-move-btn').forEach(button => {
      button.addEventListener('click', () => {
        const index = state.links.findIndex(link => link.id === button.dataset.id);
        const offset = button.dataset.action === 'move-up' ? -1 : 1;
        const destination = index + offset;
        if (index < 0 || destination < 0 || destination >= state.links.length || state.savingOrder) return;
        const next = state.links.slice();
        const [moved] = next.splice(index, 1);
        next.splice(destination, 0, moved);
        persistLinkOrder(next);
      });
    });

    // Drag and drop
    initLinkDragAndDrop();
  }

  async function persistLinkOrder(next) {
    if (state.savingOrder) return;
    const previous = state.links.slice();
    state.savingOrder = true;
    state.links = next.map((link, index) => ({ ...link, position: index }));
    syncProfileUI();
    try {
      const data = await api('/api/links/reorder', {
        method: 'PUT',
        body: JSON.stringify({ orderedIds: state.links.map(link => link.id) })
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

  function confirmDeleteLink(link) {
    $('#confirm-modal-title').textContent = 'Delete this link?';
    $('#confirm-modal-message').textContent = `"${link.title}" will be removed from your page. This cannot be undone.`;
    const okBtn = $('#confirm-ok');
    okBtn.textContent = 'Delete link';
    const handler = async () => {
      okBtn.removeEventListener('click', handler);
      okBtn.disabled = true;
      try {
        await api(`/api/links/${encodeURIComponent(link.id)}`, { method: 'DELETE' });
        state.links = state.links.filter(l => l.id !== link.id).map((l, i) => ({ ...l, position: i }));
        syncProfileUI();
        toast('Link deleted.', 'success');
        closeConfirmModal();
      } catch (err) {
        toast(err.message || 'Could not delete the link.', 'error');
      } finally {
        okBtn.disabled = false;
      }
    };
    // remove any previous listeners by cloning
    const newOk = okBtn.cloneNode(true);
    okBtn.parentNode.replaceChild(newOk, okBtn);
    newOk.addEventListener('click', handler);
    openModal($('#confirm-modal'));
  }

  function closeConfirmModal() { closeModal($('#confirm-modal')); }
  // ---------------------------
  // Drag and drop reorder
  // ---------------------------
  function initLinkDragAndDrop() {
    const list = $('#links-list');
    if (!list) return;
    const items = $$('.link-item', list);

    items.forEach(item => {
      item.addEventListener('dragstart', (e) => {
        state.draggingId = item.dataset.id;
        item.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', item.dataset.id); } catch (_) {}
      });
      item.addEventListener('dragend', () => {
        item.classList.remove('dragging');
        $$('.link-item', list).forEach(i => i.classList.remove('drag-over-top', 'drag-over-bottom'));
        state.draggingId = null;
      });
      item.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (!state.draggingId || state.draggingId === item.dataset.id) return;
        const rect = item.getBoundingClientRect();
        const before = (e.clientY - rect.top) < rect.height / 2;
        item.classList.toggle('drag-over-top', before);
        item.classList.toggle('drag-over-bottom', !before);
      });
      item.addEventListener('dragleave', () => {
        item.classList.remove('drag-over-top', 'drag-over-bottom');
      });
      item.addEventListener('drop', async (e) => {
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
        // after removal, recompute index
        let insertIndex = next.findIndex(l => l.id === item.dataset.id);
        if (insertIndex === -1) insertIndex = next.length;
        if (!before) insertIndex = insertIndex + 1;
        next.splice(insertIndex, 0, moved);
        persistLinkOrder(next);
      });
    });
  }
  // ---------------------------
  // Appearance
  // ---------------------------
  function initAppearance() {
    renderProfileThemeGrid();
    syncAppearanceControls();
    bindAppearanceEvents();
  }

  function syncAppearanceControls() {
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
    syncProfileThemeUI();
  }

  function bindAppearanceEvents() {
    $$('#mode-options input[name="colorMode"]').forEach(input => {
      input.addEventListener('change', () => {
        if (input.checked && window.LinkloomTheme) {
          window.LinkloomTheme.setAppTheme(input.value);
        }
      });
    });
    $$('.accent-swatch[data-accent]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (window.LinkloomTheme) window.LinkloomTheme.setAccent(btn.dataset.accent);
        syncAppearanceControls();
      });
    });
  }

  function renderProfileThemeGrid() {
    const grid = $('#profile-theme-grid');
    if (!grid) return;
    grid.innerHTML = PROFILE_THEMES.map(t => `
      <button type="button" class="profile-theme-card" data-profile-theme="${escapeHtml(t.id)}" aria-pressed="false">
        <div class="profile-theme-preview" style="background:${t.vars.bg}; --pt-surface:${t.vars.surface}; --pt-accent:${t.vars.accent}; --pt-accent-soft:${t.vars.soft}; --pt-line:${t.vars.line};">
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
      card.addEventListener('click', () => onSelectProfileTheme(card.dataset.profileTheme));
    });
  }

  function syncProfileThemeUI() {
    const active = state.profile?.theme || 'sage';
    $$('.profile-theme-card[data-profile-theme]').forEach(card => {
      const isActive = card.dataset.profileTheme === active;
      card.classList.toggle('is-active', isActive);
      card.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  async function onSelectProfileTheme(themeId) {
    if (!state.profile || state.profile.theme === themeId) return;
    const prev = state.profile.theme;
    state.profile.theme = themeId;
    syncProfileThemeUI();
    renderPreviews();
    try {
      const data = await api('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName: state.profile.displayName,
          username: state.profile.username,
          bio: state.profile.bio || '',
          theme: themeId,
          published: !!state.profile.published,
        })
      });
      state.profile = data.profile;
      syncProfileUI();
      toast('Profile theme updated.', 'success');
    } catch (err) {
      state.profile.theme = prev;
      syncProfileUI();
      toast(err.message || 'Could not update theme.', 'error');
    }
  }
  // ---------------------------
  // Modal helpers
  // ---------------------------
  function openModal(backdrop) {
    if (!backdrop) return;
    backdrop.classList.add('is-open');
    backdrop.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }
  function closeModal(backdrop) {
    if (!backdrop) return;
    backdrop.classList.remove('is-open');
    backdrop.setAttribute('aria-hidden', 'true');
    if (!$('.modal-backdrop.is-open')) document.body.style.overflow = '';
  }

  function setButtonLoading(btn, isLoading, normalLabel, loadingLabel) {
    if (!btn) return;
    btn.disabled = isLoading;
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
    initNav();
    bindEvents();
    load();
  });

})();
