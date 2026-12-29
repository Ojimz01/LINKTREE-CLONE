const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Point to a fresh temporary database before loading the app
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'linkloom-test-'));
process.env.DB_PATH = path.join(tmpDir, 'test.db');
process.env.SESSION_SECRET = 'test-secret-not-for-production';
process.env.NODE_ENV = 'test';

const app = require('../server');
const db = require('../src/db');

let server;
let base;

// Small cookie-aware client
function client() {
  let cookie = '';
  return {
    async request(method, url, body, opts = {}) {
      const headers = { ...(opts.headers || {}) };
      if (cookie) headers.Cookie = cookie;
      if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
      const res = await fetch(base + url, {
        method,
        headers,
        body: body === undefined ? undefined : (body instanceof FormData ? body : JSON.stringify(body)),
        redirect: opts.redirect || 'manual',
      });
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      const ct = res.headers.get('content-type') || '';
      const data = ct.includes('application/json') ? await res.json() : await res.text();
      return { status: res.status, data, headers: res.headers };
    },
    getCookie() { return cookie; },
    clearCookie() { cookie = ''; }
  };
}

test.before(async () => {
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise(resolve => server.close(resolve));
  db.close();
  try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (_) {}
});

test('landing, login, register, forgot/reset pages render', async () => {
  const c = client();
  for (const p of ['/', '/login', '/register', '/forgot-password', '/reset-password?token=test']) {
    const res = await c.request('GET', p);
    assert.equal(res.status, 200, `${p} status`);
    assert.match(res.data, /Linkloom/);
  }

  const asset = await c.request('GET', '/css/base.css');
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('content-type') || '', /text\/css/);
});

test('registration, validation, duplicate constraints, session persistence', async () => {
  const c = client();
  // Bad password
  let res = await c.request('POST', '/api/auth/register', {
    email: 'bad@example.com', password: 'short', username: 'baduser', displayName: 'Bad'
  });
  assert.equal(res.status, 400);
  assert.match(res.data.error, /8 characters/);

  // Invalid username
  res = await c.request('POST', '/api/auth/register', {
    email: 'bad2@example.com', password: 'longpassword', username: 'Bad User!', displayName: 'Bad'
  });
  assert.equal(res.status, 400);

  // Good registration
  res = await c.request('POST', '/api/auth/register', {
    email: 'alice@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'alice', displayName: 'Alice Morgan'
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.user.profile.username, 'alice');
  assert.equal(res.data.user.email, 'alice@example.com');
  assert.ok(!JSON.stringify(res.data).includes('securepassword123'));

  const registrationCookie = c.getCookie();
  res = await c.request('POST', '/api/auth/login', {
    identifier: 'alice@example.com', password: 'securepassword123'
  });
  assert.equal(res.status, 200);
  assert.notEqual(c.getCookie(), registrationCookie, 'login should rotate the session identifier');

  // Session persists
  res = await c.request('GET', '/api/auth/me');
  assert.equal(res.status, 200);
  assert.equal(res.data.user.profile.username, 'alice');

  // Duplicate email
  const c2 = client();
  res = await c2.request('POST', '/api/auth/register', {
    email: 'ALICE@example.com', password: 'anotherpassword', confirmPassword: 'anotherpassword', username: 'alice2', displayName: 'Alice 2'
  });
  assert.equal(res.status, 409);

  // Duplicate username
  res = await c2.request('POST', '/api/auth/register', {
    email: 'other@example.com', password: 'anotherpassword', confirmPassword: 'anotherpassword', username: 'ALICE', displayName: 'Other'
  });
  assert.equal(res.status, 409);

  // Wrong login
  res = await c2.request('POST', '/api/auth/login', { identifier: 'alice@example.com', password: 'wrong' });
  assert.equal(res.status, 401);

  // Correct login with username
  res = await c2.request('POST', '/api/auth/login', { identifier: 'alice', password: 'securepassword123' });
  assert.equal(res.status, 200);
  assert.equal(res.data.user.profile.username, 'alice');

  // Logout
  res = await c2.request('POST', '/api/auth/logout');
  assert.equal(res.status, 200);
  res = await c2.request('GET', '/api/auth/me');
  assert.equal(res.data.user, null);
});

test('forgot/reset password flow works and invalidates old password', async () => {
  const c = client();
  let res = await c.request('POST', '/api/auth/register', {
    email: 'resetme@example.com', password: 'oldpassword123', confirmPassword: 'oldpassword123', username: 'resetme', displayName: 'Reset Me'
  });
  assert.equal(res.status, 201);

  // Request reset (unknown email should still be generic success)
  const anon = client();
  res = await anon.request('POST', '/api/auth/forgot-password', { email: 'missing@example.com' });
  assert.equal(res.status, 200);
  assert.match(res.data.message, /If an account matches/);

  res = await anon.request('POST', '/api/auth/forgot-password', { email: 'resetme@example.com' });
  assert.equal(res.status, 200);
  assert.ok(res.data.resetUrl, 'expected dev reset URL');
  const token = new URL(res.data.resetUrl).searchParams.get('token');
  assert.ok(token);

  // Invalid token rejected
  res = await anon.request('POST', '/api/auth/reset-password', { token: 'bad-token-value-that-is-long-enough', password: 'newpassword123', confirmPassword: 'newpassword123' });
  assert.equal(res.status, 400);

  // Reset with real token
  res = await anon.request('POST', '/api/auth/reset-password', { token, password: 'newpassword123', confirmPassword: 'newpassword123' });
  assert.equal(res.status, 200);

  // Old password fails, new password works
  const login = client();
  res = await login.request('POST', '/api/auth/login', { identifier: 'resetme@example.com', password: 'oldpassword123' });
  assert.equal(res.status, 401);
  res = await login.request('POST', '/api/auth/login', { identifier: 'resetme', password: 'newpassword123' });
  assert.equal(res.status, 200);
  assert.equal(res.data.user.profile.username, 'resetme');
});


test('link CRUD, validation, ordering, publish/unpublish and ownership restrictions', async () => {
  const alice = client();
  const bob = client();

  await alice.request('POST', '/api/auth/register', {
    email: 'alicia@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'alicia', displayName: 'Alice'
  });
  await bob.request('POST', '/api/auth/register', {
    email: 'bobby@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'bobby', displayName: 'Bob'
  });

  // Unauthenticated API access blocked
  const anon = client();
  let res = await anon.request('GET', '/api/profile');
  assert.equal(res.status, 401);
  res = await anon.request('POST', '/api/links', { title: 'X', url: 'https://example.com' });
  assert.equal(res.status, 401);

  // Unpublished profile not public
  res = await anon.request('GET', '/alicia');
  assert.equal(res.status, 404);
  res = await anon.request('GET', '/@alicia');
  assert.equal(res.status, 404);
  res = await anon.request('GET', '/api/public/alicia');
  assert.equal(res.status, 404);

  // Unsafe URL rejected
  res = await alice.request('POST', '/api/links', { title: 'Bad', url: 'javascript:alert(1)' });
  assert.equal(res.status, 400);
  res = await alice.request('POST', '/api/links', { title: 'Bad', url: 'file:///etc/passwd' });
  assert.equal(res.status, 400);

  // Create 3 links
  const l1 = await alice.request('POST', '/api/links', { title: 'First', url: 'https://example.com/1', icon: 'website' });
  const l2 = await alice.request('POST', '/api/links', { title: 'Second', url: 'https://example.com/2' });
  const l3 = await alice.request('POST', '/api/links', { title: 'Third', url: 'https://example.com/3' });
  assert.equal(l1.status, 201);
  assert.equal(l2.status, 201);
  assert.equal(l3.status, 201);
  const ids = [l1.data.link.id, l2.data.link.id, l3.data.link.id];

  // Edit
  res = await alice.request('PUT', `/api/links/${ids[0]}`, { title: 'First edited', enabled: false });
  assert.equal(res.status, 200);
  assert.equal(res.data.link.title, 'First edited');
  assert.equal(res.data.link.enabled, false);

  // Reorder
  res = await alice.request('PUT', '/api/links/reorder', { orderedIds: [ids[2], ids[0], ids[1]] });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.links.map(l => l.id), [ids[2], ids[0], ids[1]]);
  assert.equal(res.data.links[0].position, 0);

  // Ownership: Bob cannot edit, delete, reorder or publish Alice's resources
  let own = await bob.request('PUT', `/api/links/${ids[0]}`, { title: 'Hacked' });
  assert.equal(own.status, 404);
  own = await bob.request('DELETE', `/api/links/${ids[0]}`);
  assert.equal(own.status, 404);
  own = await bob.request('PUT', '/api/links/reorder', { orderedIds: [ids[1], ids[0], ids[2]] });
  assert.equal(own.status, 400); // Alice has 3 links, Bob has 0
  own = await bob.request('PUT', '/api/profile', {
    displayName: 'Hacked', username: 'alicia', bio: '', theme: 'sage', published: true
  });
  assert.equal(own.status, 409);

  // Bob cannot take Alice's username even with different display name
  own = await bob.request('PUT', '/api/profile', {
    displayName: 'Bob Hacker', username: 'alicia', bio: '', theme: 'sage'
  });
  assert.equal(own.status, 409);

  // Publish Alice's profile
  res = await alice.request('PUT', '/api/profile', {
    displayName: 'Alice Morgan', username: 'alicia', bio: 'Hello world', theme: 'ocean', published: true
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.profile.published, true);
  assert.equal(res.data.profile.theme, 'ocean');

  // Public profile renders (SSR + SEO + only enabled links)
  res = await anon.request('GET', '/@alicia');
  assert.equal(res.status, 200);
  assert.match(res.data, /Alice Morgan/);
  assert.match(res.data, /@alicia/);
  assert.match(res.data, /Hello world/);
  assert.match(res.data, /og:title/);
  assert.match(res.data, /data-theme="ocean"/);
  assert.match(res.data, /First edited|Second|Third/);
  // disabled link should not appear in public JSON
  const pub = await anon.request('GET', '/api/public/alicia');
  assert.equal(pub.status, 200);
  assert.equal(pub.data.links.length, 2);
  assert.ok(pub.data.links.every(l => l.title !== 'First edited'));
  assert.ok(!JSON.stringify(pub.data).includes('alice@example.com'));
  assert.ok(!JSON.stringify(pub.data).includes('password'));

  // Unpublish hides it again
  res = await alice.request('PUT', '/api/profile', {
    displayName: 'Alice Morgan', username: 'alicia', bio: 'Hello world', theme: 'ocean', published: false
  });
  assert.equal(res.status, 200);
  res = await anon.request('GET', '/@alicia');
  assert.equal(res.status, 404);

  // Delete link
  res = await alice.request('DELETE', `/api/links/${ids[1]}`);
  assert.equal(res.status, 200);
  res = await alice.request('GET', '/api/links');
  assert.equal(res.data.links.length, 2);
  assert.deepEqual(res.data.links.map(l => l.position), [0, 1]);
});

test('reserved usernames and not-found page', async () => {
  const c = client();
  let res = await c.request('GET', '/api/profile/check-username?username=admin');
  assert.equal(res.status, 200);
  assert.equal(res.data.available, false);
  assert.equal(res.data.reason, 'Reserved');

  res = await c.request('GET', '/nonexistent-user-xyz');
  assert.equal(res.status, 404);
  assert.match(res.data, /Page not found/);
});

test('theme persistence, avatar upload/removal, and security headers', async () => {
  const c = client();
  let res = await c.request('POST', '/api/auth/register', {
    email: 'theme@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'themeuser', displayName: 'Theme User'
  });
  assert.equal(res.status, 201);

  // Save theme + publish
  res = await c.request('PUT', '/api/profile', {
    displayName: 'Theme User', username: 'themeuser', bio: 'Styling', theme: 'midnight', published: true
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.profile.theme, 'midnight');

  // Refresh session and confirm persisted
  res = await c.request('GET', '/api/profile');
  assert.equal(res.data.profile.theme, 'midnight');

  // Public page reflects saved theme + metadata
  const anon = client();
  res = await anon.request('GET', '/@themeuser');
  assert.equal(res.status, 200);
  assert.match(res.data, /data-theme="midnight"/);
  assert.match(res.data, /twitter:card/);
  assert.match(res.data, /rel="canonical"/);
  assert.match(res.headers.get('content-security-policy') || '', /script-src/);

  // Avatar upload (tiny valid 1x1 PNG)
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  const fd = new FormData();
  fd.append('avatar', new Blob([png], { type: 'image/png' }), 'test.png');
  res = await c.request('POST', '/api/profile/avatar', fd);
  assert.equal(res.status, 200);
  assert.match(res.data.profile.avatarUrl, /^\/uploads\/avatars\//);
  const uploadedPath = path.join(__dirname, '..', 'public', res.data.profile.avatarUrl.replace(/^\/+/, ''));
  assert.ok(fs.existsSync(uploadedPath));

  // Spoofed MIME with non-image content is rejected by server-side content validation
  const badFd = new FormData();
  badFd.append('avatar', new Blob(['not an image'], { type: 'image/png' }), 'fake.png');
  res = await c.request('POST', '/api/profile/avatar', badFd);
  assert.equal(res.status, 400);
  assert.match(res.data.error, /not a valid/i);

  // Another authenticated user cannot change this user's avatar through the endpoint
  const bob = client();
  res = await bob.request('POST', '/api/auth/register', {
    email: 'avatarbob@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'avatarbob', displayName: 'Avatar Bob'
  });
  assert.equal(res.status, 201);
  const bobFd = new FormData();
  bobFd.append('avatar', new Blob([png], { type: 'image/png' }), 'bob.png');
  res = await bob.request('POST', '/api/profile/avatar', bobFd);
  assert.equal(res.status, 200);
  res = await c.request('GET', '/api/profile');
  assert.equal(res.data.profile.avatarUrl, `/uploads/avatars/${path.basename(uploadedPath)}`);

  // Avatar removal
  res = await c.request('DELETE', '/api/profile/avatar');
  assert.equal(res.status, 200);
  assert.equal(res.data.profile.avatarUrl, '');
  assert.ok(!fs.existsSync(uploadedPath));
});

test('API cache headers, username self-check, and HTML escaping on public pages', async () => {
  const c = client();
  let res = await c.request('POST', '/api/auth/register', {
    email: 'escape@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'escapeduser', displayName: 'Safe <b>Name</b>'
  });
  assert.equal(res.status, 201);
  assert.equal(res.headers.get('cache-control'), 'no-store');

  // Own username is available for the owner
  res = await c.request('GET', '/api/profile/check-username?username=escapeduser');
  assert.equal(res.status, 200);
  assert.equal(res.data.available, true);
  assert.equal(res.headers.get('cache-control'), 'no-store');

  // Another user sees it as taken
  const other = client();
  res = await other.request('GET', '/api/profile/check-username?username=escapeduser');
  assert.equal(res.data.available, false);

  // Save HTML-looking bio + link title and publish
  res = await c.request('PUT', '/api/profile', {
    displayName: 'Safe <b>Name</b>', username: 'escapeduser', bio: '<script>alert(1)</script>', theme: 'sage', published: true
  });
  assert.equal(res.status, 200);
  res = await c.request('POST', '/api/links', {
    title: '<img src=x onerror=alert(1)>', url: 'https://example.com', icon: 'website'
  });
  assert.equal(res.status, 201);

  const anon = client();
  res = await anon.request('GET', '/@escapeduser');
  assert.equal(res.status, 200);
  assert.ok(!res.data.includes('<script>alert(1)</script>'));
  assert.ok(!res.data.includes('<img src=x onerror=alert(1)>'));
  assert.match(res.data, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(res.data, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('dashboard routes are guarded server-side and serve the shell with no-store when authenticated', async () => {
  const anon = client();
  const routes = ['/dashboard', '/dashboard/links', '/dashboard/profile', '/dashboard/appearance', '/dashboard/settings'];
  for (const route of routes) {
    const res = await anon.request('GET', route);
    assert.equal(res.status, 302, `${route} logged out status`);
    assert.ok((res.headers.get('location') || '').startsWith('/login?next='), `${route} redirect target`);
    assert.ok(decodeURIComponent(res.headers.get('location')).includes(route));
    assert.ok(!String(res.data).includes('id="share-card"'), 'unauthenticated response must not leak dashboard shell');
  }
  for (const alias of ['/dashboard.html', '/public/dashboard.html']) {
    const res = await anon.request('GET', alias);
    assert.equal(res.status, 302, `${alias} logged out status`);
    assert.ok((res.headers.get('location') || '').startsWith('/login?next='));
  }

  const c = client();
  const reg = await c.request('POST', '/api/auth/register', {
    email: 'routes@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'routesuser', displayName: 'Routes User'
  });
  assert.equal(reg.status, 201);

  for (const route of routes) {
    const res = await c.request('GET', route);
    assert.equal(res.status, 200, `${route} authed status`);
    assert.match(res.headers.get('cache-control') || '', /no-store/);
    assert.match(res.data, /id="share-card"/);
    assert.match(res.data, /data-view="appearance"/);
    assert.match(res.data, /data-view="settings"/);
    assert.match(res.data, /id="account-menu-btn"/);
  }

  for (const alias of ['/dashboard.html', '/public/dashboard.html']) {
    const res = await c.request('GET', alias);
    assert.equal(res.status, 302, `${alias} authed status`);
    assert.equal(res.headers.get('location'), '/dashboard');
  }

  // Logged-out APIs reject cleanly
  anon.clearCookie();
  for (const ep of [
    ['POST', '/api/auth/change-password', { currentPassword: 'x', newPassword: 'y12345678', confirmNewPassword: 'y12345678' }],
    ['POST', '/api/auth/change-email', { email: 'a@b.com', password: 'x' }],
    ['POST', '/api/auth/revoke-sessions', { password: 'x' }],
    ['GET', '/api/auth/sessions', undefined],
    ['DELETE', '/api/auth/account', { password: 'x', confirmation: 'DELETE' }],
  ]) {
    const res = await anon.request(ep[0], ep[1], ep[2]);
    assert.equal(res.status, 401, `${ep[1]} should require auth`);
  }
});

test('appearance fields persist, partial profile updates never clobber them, and SSR reflects them safely', async () => {
  const c = client();
  const anon = client();
  let res = await c.request('POST', '/api/auth/register', {
    email: 'style@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'styleuser', displayName: 'Style User'
  });
  assert.equal(res.status, 201);

  res = await c.request('PUT', '/api/profile', {
    displayName: 'Style User',
    username: 'styleuser',
    bio: 'Custom style bio',
    theme: 'midnight',
    bgColor: '#102030',
    textColor: '#f8fafc',
    buttonStyle: 'outline',
    buttonShape: 'pill',
    published: true,
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.profile.bgColor, '#102030');
  assert.equal(res.data.profile.textColor, '#f8fafc');
  assert.equal(res.data.profile.buttonStyle, 'outline');
  assert.equal(res.data.profile.buttonShape, 'pill');

  // Partial updates that omit appearance fields must preserve them
  res = await c.request('PUT', '/api/profile', { published: false });
  assert.equal(res.status, 200);
  assert.equal(res.data.profile.published, false);
  assert.equal(res.data.profile.bgColor, '#102030');
  assert.equal(res.data.profile.textColor, '#f8fafc');
  assert.equal(res.data.profile.buttonStyle, 'outline');
  assert.equal(res.data.profile.buttonShape, 'pill');

  res = await c.request('PUT', '/api/profile', { theme: 'ocean' });
  assert.equal(res.status, 200);
  assert.equal(res.data.profile.theme, 'ocean');
  assert.equal(res.data.profile.bgColor, '#102030');
  assert.equal(res.data.profile.textColor, '#f8fafc');
  assert.equal(res.data.profile.buttonStyle, 'outline');
  assert.equal(res.data.profile.buttonShape, 'pill');

  // Partial profile-only update preserves theme & appearance too
  res = await c.request('PUT', '/api/profile', { bio: 'New bio only' });
  assert.equal(res.status, 200);
  assert.equal(res.data.profile.theme, 'ocean');
  assert.equal(res.data.profile.bgColor, '#102030');
  assert.equal(res.data.profile.bio, 'New bio only');

  // Invalid appearance values rejected with per-field errors and don't corrupt stored values
  for (const [bad, field] of [
    [{ bgColor: 'not-a-color' }, 'bgColor'],
    [{ textColor: '#12345' }, 'textColor'],
    [{ buttonStyle: 'neon' }, 'buttonStyle'],
    [{ buttonShape: 'circle' }, 'buttonShape'],
  ]) {
    res = await c.request('PUT', '/api/profile', bad);
    assert.equal(res.status, 400, `expected 400 for ${field}`);
    assert.ok(res.data.fields && res.data.fields[field], `expected fields.${field}`);
  }
  res = await c.request('GET', '/api/profile');
  assert.equal(res.data.profile.bgColor, '#102030');
  assert.equal(res.data.profile.buttonShape, 'pill');

  // Create one enabled and one disabled link
  const enabledLink = await c.request('POST', '/api/links', { title: 'Visible Link', url: 'https://visible.example.com/path', enabled: true });
  const hiddenLink = await c.request('POST', '/api/links', { title: 'Hidden Link', url: 'https://hidden.example.com/secret', enabled: false });
  assert.equal(enabledLink.status, 201);
  assert.equal(hiddenLink.status, 201);

  // Re-publish and verify SSR
  res = await c.request('PUT', '/api/profile', { published: true });
  assert.equal(res.status, 200);
  res = await anon.request('GET', '/@styleuser');
  assert.equal(res.status, 200);
  assert.match(res.data, /data-theme="ocean"/);
  assert.match(res.data, /data-btn-style="outline"/);
  assert.match(res.data, /data-btn-shape="pill"/);
  assert.match(res.data, /--p-bg:#102030/);
  assert.match(res.data, /--p-ink:#f8fafc/);
  assert.ok(res.data.includes('https://visible.example.com/path'));
  assert.ok(!res.data.includes('https://hidden.example.com/secret'));
  assert.ok(!res.data.includes('style@example.com'), 'public HTML must not leak email');
  assert.ok(!/password_hash|passwordHash/.test(res.data), 'public HTML must not leak password hashes');
  assert.match(res.headers.get('cache-control') || '', /no-cache/);

  const pub = await anon.request('GET', '/api/public/styleuser');
  assert.equal(pub.status, 200);
  assert.equal(pub.data.profile.bgColor, '#102030');
  assert.equal(pub.data.profile.buttonStyle, 'outline');
  assert.equal(pub.data.profile.buttonShape, 'pill');
  assert.equal(pub.data.links.length, 1);
  assert.equal(pub.data.links[0].url, 'https://visible.example.com/path');
  assert.ok(!('email' in pub.data.profile));
  assert.ok(!JSON.stringify(pub.data).includes('style@example.com'));

  // Persistence across a brand-new session/login
  const fresh = client();
  res = await fresh.request('POST', '/api/auth/login', { identifier: 'styleuser', password: 'securepassword123' });
  assert.equal(res.status, 200);
  res = await fresh.request('GET', '/api/profile');
  assert.equal(res.data.profile.bgColor, '#102030');
  assert.equal(res.data.profile.textColor, '#f8fafc');
  assert.equal(res.data.profile.buttonStyle, 'outline');
  assert.equal(res.data.profile.buttonShape, 'pill');
});

test('public 404 is a designed page for unknown, invalid, and unpublished usernames; username rename moves URL', async () => {
  const anon = client();
  for (const p of ['/@definitely-missing-999', '/@ab', '/@admin', '/@BAD%20NAME']) {
    const res = await anon.request('GET', p);
    assert.equal(res.status, 404, `${p} status`);
    assert.match(res.data, /not-found-shell/);
    assert.match(res.data, /Go to Linkloom/);
  }

  const c = client();
  await c.request('POST', '/api/auth/register', {
    email: 'rename@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'oldhandle', displayName: 'Renamer'
  });
  await c.request('PUT', '/api/profile', { published: true, bgColor: '#112233', buttonStyle: 'soft', buttonShape: 'square' });
  assert.equal((await anon.request('GET', '/@oldhandle')).status, 200);

  // Reserved / taken / bad format rejected on rename with fields.username
  let res = await c.request('PUT', '/api/profile', { username: 'settings' });
  assert.equal(res.status, 400);
  assert.ok(res.data.fields && res.data.fields.username);
  res = await c.request('PUT', '/api/profile', { username: 'alice' });
  assert.equal(res.status, 409);
  assert.ok(res.data.fields && res.data.fields.username);

  res = await c.request('PUT', '/api/profile', { username: 'NewHandle' });
  assert.equal(res.status, 200);
  assert.equal(res.data.profile.username, 'newhandle');
  assert.equal(res.data.profile.bgColor, '#112233');
  assert.equal((await anon.request('GET', '/@oldhandle')).status, 404);
  const page = await anon.request('GET', '/@newhandle');
  assert.equal(page.status, 200);
  assert.match(page.data, /data-btn-style="soft"/);
  assert.match(page.data, /data-btn-shape="square"/);
});

test('change email requires password, enforces uniqueness, and updates login identifier', async () => {
  const a = client();
  const b = client();
  await a.request('POST', '/api/auth/register', {
    email: 'emailorig@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'emailusera', displayName: 'Email A'
  });
  await b.request('POST', '/api/auth/register', {
    email: 'emailtaken@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'emailuserb', displayName: 'Email B'
  });

  let res = await a.request('POST', '/api/auth/change-email', { email: 'newaddr@example.com', password: 'wrongpassword' });
  assert.equal(res.status, 401);
  assert.ok(res.data.fields && res.data.fields.password);

  res = await a.request('POST', '/api/auth/change-email', { email: 'not-an-email', password: 'securepassword123' });
  assert.equal(res.status, 400);
  assert.ok(res.data.fields && res.data.fields.email);

  res = await a.request('POST', '/api/auth/change-email', { email: 'EMAILTAKEN@example.com', password: 'securepassword123' });
  assert.equal(res.status, 409);
  assert.ok(res.data.fields && res.data.fields.email);

  res = await a.request('POST', '/api/auth/change-email', { email: 'emailorig@example.com', password: 'securepassword123' });
  assert.equal(res.status, 400);
  assert.ok(res.data.fields && res.data.fields.email);

  res = await a.request('POST', '/api/auth/change-email', { email: 'NewAddr@example.com', password: 'securepassword123' });
  assert.equal(res.status, 200);
  assert.equal(res.data.user.email, 'newaddr@example.com');

  const login = client();
  assert.equal((await login.request('POST', '/api/auth/login', { identifier: 'emailorig@example.com', password: 'securepassword123' })).status, 401);
  const ok = await login.request('POST', '/api/auth/login', { identifier: 'newaddr@example.com', password: 'securepassword123' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.email, 'newaddr@example.com');
});

test('change password validates input, signs out other devices, rotates current session, and updates credentials', async () => {
  const a = client();
  const b = client();
  await a.request('POST', '/api/auth/register', {
    email: 'pwchange@example.com', password: 'firstpassword123', confirmPassword: 'firstpassword123', username: 'pwuser', displayName: 'PW User'
  });
  const regB = await b.request('POST', '/api/auth/login', { identifier: 'pwuser', password: 'firstpassword123' });
  assert.equal(regB.status, 200);

  let res = await a.request('GET', '/api/auth/sessions');
  assert.equal(res.status, 200);
  assert.ok(res.data.activeSessions >= 2);

  res = await a.request('POST', '/api/auth/change-password', { currentPassword: 'wrongpass', newPassword: 'secondpassword123', confirmNewPassword: 'secondpassword123' });
  assert.equal(res.status, 401);
  assert.ok(res.data.fields && res.data.fields.currentPassword);

  res = await a.request('POST', '/api/auth/change-password', { currentPassword: 'firstpassword123', newPassword: 'short', confirmNewPassword: 'short' });
  assert.equal(res.status, 400);
  assert.ok(res.data.fields && res.data.fields.newPassword);

  res = await a.request('POST', '/api/auth/change-password', { currentPassword: 'firstpassword123', newPassword: 'secondpassword123', confirmNewPassword: 'different123' });
  assert.equal(res.status, 400);
  assert.ok(res.data.fields && res.data.fields.confirmNewPassword);

  res = await a.request('POST', '/api/auth/change-password', { currentPassword: 'firstpassword123', newPassword: 'firstpassword123', confirmNewPassword: 'firstpassword123' });
  assert.equal(res.status, 400);
  assert.ok(res.data.fields && res.data.fields.newPassword);

  const cookieBefore = a.getCookie();
  res = await a.request('POST', '/api/auth/change-password', { currentPassword: 'firstpassword123', newPassword: 'secondpassword123', confirmNewPassword: 'secondpassword123' });
  assert.equal(res.status, 200);
  assert.notEqual(a.getCookie(), cookieBefore, 'password change must rotate session ID');

  // Current session still works; other session is destroyed
  assert.equal((await a.request('GET', '/api/profile')).status, 200);
  assert.equal((await a.request('GET', '/dashboard/settings')).status, 200);
  const meB = await b.request('GET', '/api/auth/me');
  assert.equal(meB.data.user, null);
  assert.equal((await b.request('GET', '/api/profile')).status, 401);

  const login = client();
  assert.equal((await login.request('POST', '/api/auth/login', { identifier: 'pwuser', password: 'firstpassword123' })).status, 401);
  assert.equal((await login.request('POST', '/api/auth/login', { identifier: 'pwuser', password: 'secondpassword123' })).status, 200);
});

test('revoke other sessions keeps current session and terminates the rest', async () => {
  const a = client();
  const b = client();
  await a.request('POST', '/api/auth/register', {
    email: 'revoke@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'revokeuser', displayName: 'Revoker'
  });
  await b.request('POST', '/api/auth/login', { identifier: 'revoke@example.com', password: 'securepassword123' });
  assert.ok((await a.request('GET', '/api/auth/sessions')).data.activeSessions >= 2);

  let res = await a.request('POST', '/api/auth/revoke-sessions', { password: 'wrongpassword' });
  assert.equal(res.status, 401);
  assert.ok(res.data.fields && res.data.fields.password);

  res = await a.request('POST', '/api/auth/revoke-sessions', { password: 'securepassword123' });
  assert.equal(res.status, 200);
  assert.ok(res.data.revoked >= 1);
  assert.equal((await a.request('GET', '/api/profile')).status, 200);
  assert.equal((await b.request('GET', '/api/profile')).status, 401);
  assert.equal((await a.request('GET', '/api/auth/sessions')).data.activeSessions, 1);
});

test('logout destroys server session and blocks protected pages and APIs afterward', async () => {
  const c = client();
  await c.request('POST', '/api/auth/register', {
    email: 'logoutuser@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'logoutuser', displayName: 'Logout User'
  });
  assert.equal((await c.request('GET', '/dashboard/links')).status, 200);
  const res = await c.request('POST', '/api/auth/logout');
  assert.equal(res.status, 200);
  assert.equal((await c.request('GET', '/api/auth/me')).data.user, null);
  assert.equal((await c.request('GET', '/api/profile')).status, 401);
  const page = await c.request('GET', '/dashboard/appearance');
  assert.equal(page.status, 302);
  assert.ok(page.headers.get('location').startsWith('/login?next='));
});

test('account deletion validates confirmation and password, removes all user data, and invalidates sessions', async () => {
  const c = client();
  const reg = await c.request('POST', '/api/auth/register', {
    email: 'deleteme@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'deletemeuser', displayName: 'Delete Me'
  });
  const userId = reg.data.user.id;
  await c.request('POST', '/api/links', { title: 'Temp', url: 'https://delete.example.com' });
  await c.request('PUT', '/api/profile', { published: true });
  const forgot = await c.request('POST', '/api/auth/forgot-password', { email: 'deleteme@example.com' });
  assert.ok(forgot.data.resetUrl);

  const profileRow = await db.prepare('SELECT id FROM profiles WHERE user_id = ?').get(userId);
  const profileId = profileRow.id;
  assert.ok(db.prepare('SELECT COUNT(*) AS n FROM links WHERE profile_id = ?').get(profileId).n >= 1);
  assert.ok(db.prepare('SELECT COUNT(*) AS n FROM password_reset_tokens WHERE user_id = ?').get(userId).n >= 1);

  let res = await c.request('DELETE', '/api/auth/account', { password: 'securepassword123', confirmation: 'delete' });
  assert.equal(res.status, 400);
  assert.ok(res.data.fields && res.data.fields.confirmation);

  res = await c.request('DELETE', '/api/auth/account', { password: 'wrongpassword', confirmation: 'DELETE' });
  assert.equal(res.status, 401);
  assert.ok(res.data.fields && res.data.fields.password);

  assert.equal((await c.request('GET', '/@deletemeuser')).status, 200);
  res = await c.request('DELETE', '/api/auth/account', { password: 'securepassword123', confirmation: 'DELETE' });
  assert.equal(res.status, 200);

  assert.equal((await c.request('GET', '/api/auth/me')).data.user, null);
  assert.equal((await c.request('GET', '/api/profile')).status, 401);
  assert.equal((await c.request('GET', '/dashboard')).status, 302);
  assert.equal((await c.request('GET', '/@deletemeuser')).status, 404);
  assert.equal((await c.request('GET', '/api/public/deletemeuser')).status, 404);

  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users WHERE id = ?').get(userId).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM profiles WHERE user_id = ?').get(userId).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM links WHERE profile_id = ?').get(profileId).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM password_reset_tokens WHERE user_id = ?').get(userId).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE sess LIKE ?').get(`%"userId":"${userId}"%`).n, 0);

  // Old password cannot log in, and username/email can be re-registered
  const anon = client();
  assert.equal((await anon.request('POST', '/api/auth/login', { identifier: 'deleteme@example.com', password: 'securepassword123' })).status, 401);
  const rereg = await anon.request('POST', '/api/auth/register', {
    email: 'deleteme@example.com', password: 'securepassword123', confirmPassword: 'securepassword123', username: 'deletemeuser', displayName: 'New Owner'
  });
  assert.equal(rereg.status, 201);
});

test('reset links: self-service for signed-in users, token rotation, and no public reset links in production', async () => {
  const owner = client();
  await owner.request('POST', '/api/auth/register', {
    email: 'selfreset@example.com', password: 'InitialPass123!', confirmPassword: 'InitialPass123!', username: 'selfresetuser', displayName: 'Self Reset'
  });

  // Unauthenticated callers cannot use the self-service endpoint
  const anon = client();
  assert.equal((await anon.request('POST', '/api/auth/reset-link', {})).status, 401);

  // Signed-in user can self-issue a reset link in any environment, and newer links invalidate older ones
  const firstSelf = await owner.request('POST', '/api/auth/reset-link', {});
  assert.equal(firstSelf.status, 200);
  assert.ok(firstSelf.data.resetUrl);
  const firstToken = new URL(firstSelf.data.resetUrl).searchParams.get('token');

  const publicDevForgot = await anon.request('POST', '/api/auth/forgot-password', { email: 'selfreset@example.com' });
  assert.equal(publicDevForgot.status, 200);
  assert.ok(publicDevForgot.data.resetUrl);
  const devToken = new URL(publicDevForgot.data.resetUrl).searchParams.get('token');
  assert.notEqual(devToken, firstToken);

  // Older token was revoked when the newer token was issued
  const staleAttempt = await anon.request('POST', '/api/auth/reset-password', { token: firstToken, password: 'ShouldNotWork123!', confirmPassword: 'ShouldNotWork123!' });
  assert.equal(staleAttempt.status, 400);

  // In production, unauthenticated forgot-password must not return reset links or revoke tokens
  const prevEnv = process.env.NODE_ENV;
  const prevAllow = process.env.ALLOW_PUBLIC_RESET_LINKS;
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_PUBLIC_RESET_LINKS;
  try {
    const prodKnown = await anon.request('POST', '/api/auth/forgot-password', { email: 'selfreset@example.com' });
    const prodUnknown = await anon.request('POST', '/api/auth/forgot-password', { email: 'nobody-here@example.com' });
    assert.equal(prodKnown.status, 200);
    assert.equal(prodUnknown.status, 200);
    assert.equal(prodKnown.data.resetUrl, null);
    assert.equal(prodUnknown.data.resetUrl, null);
    assert.deepEqual(Object.keys(prodKnown.data).sort(), Object.keys(prodUnknown.data).sort());
    assert.deepEqual(prodKnown.data, prodUnknown.data);

    // Unauthenticated request did NOT revoke the existing dev token
    const afterProdProbe = await owner.request('POST', '/api/auth/reset-link', {});
    assert.equal(afterProdProbe.status, 200);
    assert.ok(afterProdProbe.data.resetUrl);
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevAllow === undefined) delete process.env.ALLOW_PUBLIC_RESET_LINKS;
    else process.env.ALLOW_PUBLIC_RESET_LINKS = prevAllow;
  }

  // Self-issued production link still resets the password and invalidates all sessions
  const prodSelf = await (async () => {
    process.env.NODE_ENV = 'production';
    try { return await owner.request('POST', '/api/auth/reset-link', {}); }
    finally { process.env.NODE_ENV = prevEnv; }
  })();
  assert.equal(prodSelf.status, 200);
  const prodToken = new URL(prodSelf.data.resetUrl).searchParams.get('token');
  const resetRes = await anon.request('POST', '/api/auth/reset-password', { token: prodToken, password: 'FreshSelfPass456!', confirmPassword: 'FreshSelfPass456!' });
  assert.equal(resetRes.status, 200);
  assert.equal((await owner.request('GET', '/api/profile')).status, 401);
  assert.equal((await anon.request('POST', '/api/auth/login', { identifier: 'selfresetuser', password: 'InitialPass123!' })).status, 401);
  assert.equal((await anon.request('POST', '/api/auth/login', { identifier: 'selfresetuser', password: 'FreshSelfPass456!' })).status, 200);
});

test('invalid placeholder BASE_URL never crashes SSR canonical URLs or reset links (falls back safely)', async () => {
  const owner = client();
  await owner.request('POST', '/api/auth/register', {
    email: 'baseurl@example.com', password: 'BaseUrlPass123!', confirmPassword: 'BaseUrlPass123!', username: 'baseurluser', displayName: 'Base URL'
  });
  await owner.request('PUT', '/api/profile', { published: true });

  const prevBase = process.env.BASE_URL;
  const prevProdHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const prevVercelUrl = process.env.VERCEL_URL;
  process.env.BASE_URL = 'Your future Vercel URL';
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
  delete process.env.VERCEL_URL;
  try {
    // Falls back to request origin when BASE_URL is not a valid http(s) origin
    const pub = await owner.request('GET', '/@baseurluser');
    assert.equal(pub.status, 200);
    assert.ok(String(pub.data).includes(`rel="canonical" href="${base}/@baseurluser"`));

    const link = await owner.request('POST', '/api/auth/reset-link', {});
    assert.equal(link.status, 200);
    assert.ok(link.data.resetUrl.startsWith(`${base}/reset-password?token=`));

    // Falls back to VERCEL_PROJECT_PRODUCTION_URL when present (as on Vercel)
    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'ojimz-linktree.vercel.app';
    const pub2 = await owner.request('GET', '/@baseurluser');
    assert.equal(pub2.status, 200);
    assert.ok(String(pub2.data).includes('rel="canonical" href="https://ojimz-linktree.vercel.app/@baseurluser"'));
    const link2 = await owner.request('POST', '/api/auth/reset-link', {});
    assert.ok(link2.data.resetUrl.startsWith('https://ojimz-linktree.vercel.app/reset-password?token='));

    // Valid explicit BASE_URL still wins
    process.env.BASE_URL = 'https://custom.example.com/';
    const pub3 = await owner.request('GET', '/@baseurluser');
    assert.ok(String(pub3.data).includes('rel="canonical" href="https://custom.example.com/@baseurluser"'));
  } finally {
    if (prevBase === undefined) delete process.env.BASE_URL; else process.env.BASE_URL = prevBase;
    if (prevProdHost === undefined) delete process.env.VERCEL_PROJECT_PRODUCTION_URL; else process.env.VERCEL_PROJECT_PRODUCTION_URL = prevProdHost;
    if (prevVercelUrl === undefined) delete process.env.VERCEL_URL; else process.env.VERCEL_URL = prevVercelUrl;
  }
});
