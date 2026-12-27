(function () {
  // Theme toggle
  const themeBtn = document.getElementById('auth-theme-toggle');
  function syncThemeBtn() {
    if (!themeBtn || !window.LinkloomTheme) return;
    const scheme = window.LinkloomTheme.getResolvedScheme();
    themeBtn.setAttribute('aria-label', scheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  }
  if (themeBtn && window.LinkloomTheme) {
    syncThemeBtn();
    themeBtn.addEventListener('click', () => { window.LinkloomTheme.toggleLightDark(); syncThemeBtn(); });
    window.addEventListener('linkloom:themechange', syncThemeBtn);
  }

  // Password toggle
  const passToggle = document.getElementById('password-toggle');
  const passInput = document.getElementById('password');
  if (passToggle && passInput) {
    passToggle.addEventListener('click', () => {
      const show = passInput.type === 'password';
      passInput.type = show ? 'text' : 'password';
      passToggle.setAttribute('aria-pressed', show ? 'true' : 'false');
      passToggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  }

  function showAlert(msg) {
    const el = document.getElementById('auth-alert');
    if (!el) return;
    el.textContent = msg;
    el.style.display = msg ? 'block' : 'none';
  }
  function clearAlert() { showAlert(''); }

  function setFieldError(id, msg) {
    const el = document.getElementById(id);
    if (el) el.textContent = msg || '';
    const inputId = id.replace(/-error$/, '');
    const input = document.getElementById(inputId);
    if (input) input.classList.toggle('has-error', !!msg);
  }
  function clearErrors(ids) { ids.forEach(id => setFieldError(id, '')); }

  function setSubmitting(btn, isSubmitting, label, loadingLabel) {
    if (!btn) return;
    btn.disabled = isSubmitting;
    const labelEl = btn.querySelector('.btn-label');
    if (isSubmitting) {
      btn.dataset.original = label;
      if (labelEl) labelEl.textContent = loadingLabel;
      if (!btn.querySelector('.spinner')) {
        const s = document.createElement('span');
        s.className = 'spinner';
        s.setAttribute('aria-hidden', 'true');
        btn.prepend(s);
      }
    } else {
      if (labelEl) labelEl.textContent = label;
      const s = btn.querySelector('.spinner');
      if (s) s.remove();
    }
  }

  async function postJSON(url, data) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(payload.error || 'Something went wrong.');
      err.status = res.status;
      err.payload = payload;
      throw err;
    }
    return payload;
  }

  // Login
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      clearErrors(['email-error', 'password-error']);
      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;
      let ok = true;
      if (!email) { setFieldError('email-error', 'Email is required.'); ok = false; }
      if (!password) { setFieldError('password-error', 'Password is required.'); ok = false; }
      if (!ok) return;
      const btn = document.getElementById('login-submit');
      setSubmitting(btn, true, 'Log in', 'Logging in...');
      try {
        await postJSON('/api/auth/login', { email, password });
        window.location.href = '/dashboard';
      } catch (err) {
        showAlert(err.message || 'Could not log you in. Please try again.');
        setSubmitting(btn, false, 'Log in', 'Logging in...');
      }
    });
  }

  // Register
  const registerForm = document.getElementById('register-form');
  if (registerForm) {
    const displayName = document.getElementById('displayName');
    const username = document.getElementById('username');
    const email = document.getElementById('email');
    const password = document.getElementById('password');
    const preview = document.getElementById('username-preview');
    const usernameHint = document.getElementById('username-hint');
    let usernameTimer = null;
    let lastChecked = '';
    let usernameAvailable = null;

    function normalizeUsername(v) {
      return v.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '').replace(/^[-_]+|[-_]+$/g, '').slice(0, 30);
    }

    function updatePreview() {
      const v = normalizeUsername(username.value);
      preview.innerHTML = 'Your link will be <strong>linkloom.app/' + (v || 'yourname') + '</strong>';
    }

    async function checkUsername() {
      const v = normalizeUsername(username.value);
      if (v.length < 3) { usernameHint.textContent = ''; usernameHint.className = 'input-hint'; usernameAvailable = null; return; }
      if (v === lastChecked) return;
      lastChecked = v;
      usernameHint.textContent = 'Checking...';
      usernameHint.className = 'input-hint';
      try {
        const res = await fetch('/api/profile/check-username?username=' + encodeURIComponent(v));
        // check-username requires auth in our server - handle that: fall back to no live check for unauthenticated register
        if (res.status === 401) { usernameHint.textContent = ''; usernameAvailable = null; return; }
        const data = await res.json();
        // If still same value
        if (normalizeUsername(username.value) !== v) return;
        if (data.available) {
          usernameHint.textContent = 'Available';
          usernameHint.className = 'input-hint ok';
          usernameAvailable = true;
        } else {
          usernameHint.textContent = data.reason === 'Reserved' ? 'Reserved' : (data.reason === 'Invalid format' ? 'Invalid format' : 'Taken');
          usernameHint.className = 'input-hint bad';
          usernameAvailable = false;
        }
      } catch (_) {
        usernameHint.textContent = '';
        usernameHint.className = 'input-hint';
      }
    }

    // For register page we don't have auth, so check-username endpoint will 401.
    // Instead we'll do a simple format check client-side and rely on server on submit.
    // But we exposed check-username as auth-required; let's just do client-side format validation.
    username.addEventListener('input', () => {
      // Soft-normalize visually? no, better keep what they typed but show preview normalized.
      updatePreview();
      usernameHint.textContent = '';
      usernameHint.className = 'input-hint';
    });
    username.addEventListener('blur', () => {
      // tidy up
      const cleaned = username.value.toLowerCase().trim().replace(/\s+/g, '-');
      username.value = cleaned;
      updatePreview();
    });

    updatePreview();

    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      clearErrors(['displayName-error', 'username-error', 'email-error', 'password-error']);

      const payload = {
        displayName: displayName.value.trim(),
        username: username.value.trim().toLowerCase(),
        email: email.value.trim(),
        password: password.value,
      };

      let ok = true;
      if (!payload.displayName) { setFieldError('displayName-error', 'Your name is required.'); ok = false; }
      if (payload.username.length < 3) { setFieldError('username-error', 'Username must be at least 3 characters.'); ok = false; }
      else if (!/^[a-z0-9](?:[a-z0-9_-]{1,28}[a-z0-9])$/.test(payload.username)) {
        setFieldError('username-error', 'Use lowercase letters, numbers, hyphens, or underscores (start and end with a letter or number).');
        ok = false;
      }
      if (!payload.email) { setFieldError('email-error', 'Email is required.'); ok = false; }
      if (payload.password.length < 8) { setFieldError('password-error', 'Password must be at least 8 characters.'); ok = false; }
      if (!ok) return;

      const btn = document.getElementById('register-submit');
      setSubmitting(btn, true, 'Create my page', 'Creating your page...');
      try {
        await postJSON('/api/auth/register', payload);
        window.location.href = '/dashboard?welcome=1';
      } catch (err) {
        const msg = err.message || 'Could not create your account.';
        // Map common errors to fields
        if (/email/i.test(msg)) setFieldError('email-error', msg);
        else if (/username/i.test(msg)) setFieldError('username-error', msg);
        else showAlert(msg);
        if (!/email|username/i.test(msg)) showAlert(msg);
        setSubmitting(btn, false, 'Create my page', 'Creating your page...');
      }
    });
  }
})();
