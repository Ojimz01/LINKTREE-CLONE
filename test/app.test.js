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
    getCookie() { return cookie; }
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

test('landing, login, register pages render', async () => {
  const c = client();
  for (const p of ['/', '/login', '/register']) {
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
    email: 'alice@example.com', password: 'securepassword123', username: 'alice', displayName: 'Alice Morgan'
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.user.profile.username, 'alice');
  assert.equal(res.data.user.email, 'alice@example.com');
  assert.ok(!JSON.stringify(res.data).includes('securepassword123'));

  const registrationCookie = c.getCookie();
  res = await c.request('POST', '/api/auth/login', {
    email: 'alice@example.com', password: 'securepassword123'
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
    email: 'ALICE@example.com', password: 'anotherpassword', username: 'alice2', displayName: 'Alice 2'
  });
  assert.equal(res.status, 409);

  // Duplicate username
  res = await c2.request('POST', '/api/auth/register', {
    email: 'other@example.com', password: 'anotherpassword', username: 'ALICE', displayName: 'Other'
  });
  assert.equal(res.status, 409);

  // Wrong login
  res = await c2.request('POST', '/api/auth/login', { email: 'alice@example.com', password: 'wrong' });
  assert.equal(res.status, 401);

  // Correct login
  res = await c2.request('POST', '/api/auth/login', { email: 'alice@example.com', password: 'securepassword123' });
  assert.equal(res.status, 200);
  assert.equal(res.data.user.profile.username, 'alice');

  // Logout
  res = await c2.request('POST', '/api/auth/logout');
  assert.equal(res.status, 200);
  res = await c2.request('GET', '/api/auth/me');
  assert.equal(res.data.user, null);
});

test('link CRUD, validation, ordering, publish/unpublish and ownership restrictions', async () => {
  const alice = client();
  const bob = client();

  await alice.request('POST', '/api/auth/register', {
    email: 'alicia@example.com', password: 'securepassword123', username: 'alicia', displayName: 'Alice'
  });
  await bob.request('POST', '/api/auth/register', {
    email: 'bobby@example.com', password: 'securepassword123', username: 'bobby', displayName: 'Bob'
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
  res = await anon.request('GET', '/alicia');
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
  res = await anon.request('GET', '/alicia');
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
    email: 'theme@example.com', password: 'securepassword123', username: 'themeuser', displayName: 'Theme User'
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
  res = await anon.request('GET', '/themeuser');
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

  // Avatar removal
  res = await c.request('DELETE', '/api/profile/avatar');
  assert.equal(res.status, 200);
  assert.equal(res.data.profile.avatarUrl, '');
  assert.ok(!fs.existsSync(uploadedPath));
});

test('API cache headers, username self-check, and HTML escaping on public pages', async () => {
  const c = client();
  let res = await c.request('POST', '/api/auth/register', {
    email: 'escape@example.com', password: 'securepassword123', username: 'escapeduser', displayName: 'Safe <b>Name</b>'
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
  res = await anon.request('GET', '/escapeduser');
  assert.equal(res.status, 200);
  assert.ok(!res.data.includes('<script>alert(1)</script>'));
  assert.ok(!res.data.includes('<img src=x onerror=alert(1)>'));
  assert.match(res.data, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(res.data, /&lt;img src=x onerror=alert\(1\)&gt;/);
});
