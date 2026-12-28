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

  function bindPasswordToggle(toggleId, inputId) {
    const passToggle = document.getElementById(toggleId);
    const passInput = document.getElementById(inputId);
    if (passToggle && passInput) {
      passToggle.addEventListener('click', () => {
        const show = passInput.type === 'password';
        passInput.type = show ? 'text' : 'password';
        passToggle.setAttribute('aria-pressed', show ? 'true' : 'false');
        passToggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      });
    }
  }
  bindPasswordToggle('password-toggle', 'password');
  bindPasswordToggle('confirm-password-toggle', 'confirmPassword');

  function showAlert(msg, type) {
    const el = document.getElementById('auth-alert');
    if (!el) return;
    el.textContent = msg || '';
    el.style.display = msg ? 'block' : 'none';
    el.className = 'inline-alert ' + (type === 'success' ? 'inline-alert-success' : 'inline-alert-error');
  }
  function clearAlert() { showAlert('', 'error'); }
  function showSuccess(msg) { showAlert(msg, 'success'); }
  function showError(msg) { showAlert(msg, 'error'); }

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
    const params = new URLSearchParams(window.location.search);
    if (params.get('deleted') === '1') {
      showSuccess('Your account and public page have been permanently deleted.');
    } else if (params.get('reset') === '1') {
      showSuccess('Your password has been reset. Log in with your new password.');
    }
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      clearErrors(['identifier-error', 'password-error']);
      const identifier = document.getElementById('identifier').value.trim();
      const password = document.getElementById('password').value;
      let ok = true;
      if (!identifier) { setFieldError('identifier-error', 'Email or username is required.'); ok = false; }
      if (!password) { setFieldError('password-error', 'Password is required.'); ok = false; }
      if (!ok) return;
      const btn = document.getElementById('login-submit');
      setSubmitting(btn, true, 'Log in', 'Logging in...');
      try {
        await postJSON('/api/auth/login', { identifier, password });
        const next = new URLSearchParams(window.location.search).get('next') || '';
        const safeNext = next.startsWith('/dashboard') && !next.startsWith('//') ? next : '/dashboard';
        window.location.href = safeNext;
      } catch (err) {
        showError(err.message || 'Could not log you in. Please try again.');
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
    const confirmPassword = document.getElementById('confirmPassword');
    const preview = document.getElementById('username-preview');
    const usernameHint = document.getElementById('username-hint');

    function normalizeUsername(v) {
      return v.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '').replace(/^[-_]+|[-_]+$/g, '').slice(0, 30);
    }

    function updatePreview() {
      const v = normalizeUsername(username.value);
      const host = window.location.host;
      preview.innerHTML = 'Your link will be <strong>' + host + '/@' + (v || 'yourname') + '</strong>';
    }

    username.addEventListener('input', () => {
      updatePreview();
      usernameHint.textContent = '';
      usernameHint.className = 'input-hint';
    });
    username.addEventListener('blur', () => {
      const cleaned = username.value.toLowerCase().trim().replace(/\s+/g, '-');
      username.value = cleaned;
      updatePreview();
    });

    updatePreview();

    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      clearErrors(['displayName-error', 'username-error', 'email-error', 'password-error', 'confirmPassword-error']);

      const payload = {
        displayName: displayName.value.trim(),
        username: username.value.trim().toLowerCase(),
        email: email.value.trim(),
        password: password.value,
        confirmPassword: confirmPassword ? confirmPassword.value : '',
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
      if (!payload.confirmPassword) { setFieldError('confirmPassword-error', 'Please confirm your password.'); ok = false; }
      else if (payload.password !== payload.confirmPassword) { setFieldError('confirmPassword-error', 'Passwords do not match.'); ok = false; }
      if (!ok) return;

      const btn = document.getElementById('register-submit');
      setSubmitting(btn, true, 'Create my page', 'Creating your page...');
      try {
        await postJSON('/api/auth/register', payload);
        window.location.href = '/dashboard?welcome=1';
      } catch (err) {
        const msg = err.message || 'Could not create your account.';
        if (/email/i.test(msg)) setFieldError('email-error', msg);
        else if (/username/i.test(msg)) setFieldError('username-error', msg);
        else if (/password/i.test(msg)) setFieldError('confirmPassword-error', msg);
        else showError(msg);
        if (/email|username|password/i.test(msg) && !/password must be at least/i.test(msg)) {
          // field error already shown; keep alert quiet unless it's generic
        } else if (!/email|username/i.test(msg) && !/passwords do not match/i.test(msg.toLowerCase())) {
          showError(msg);
        }
        setSubmitting(btn, false, 'Create my page', 'Creating your page...');
      }
    });
  }

  // Forgot password
  const forgotForm = document.getElementById('forgot-form');
  if (forgotForm) {
    forgotForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      clearErrors(['email-error']);
      const email = document.getElementById('email').value.trim();
      if (!email) { setFieldError('email-error', 'Email is required.'); return; }
      const btn = document.getElementById('forgot-submit');
      setSubmitting(btn, true, 'Send reset link', 'Sending...');
      try {
        const data = await postJSON('/api/auth/forgot-password', { email });
        const result = document.getElementById('forgot-result');
        const linkWrap = document.getElementById('forgot-reset-link-wrap');
        const linkEl = document.getElementById('forgot-reset-link');
        if (result) {
          result.style.display = 'block';
          result.textContent = data.message || 'If an account matches that email address, a reset link has been created.';
        }
        if (linkWrap && linkEl) {
          if (data.resetUrl) {
            linkWrap.style.display = 'block';
            linkEl.href = data.resetUrl;
            linkEl.textContent = data.resetUrl;
          } else {
            // Never leave a previously generated link on screen when a later request has none.
            linkWrap.style.display = 'none';
            linkEl.removeAttribute('href');
            linkEl.textContent = '';
          }
        }
        showSuccess(data.resetUrl ? 'Reset link ready below.' : 'Request received.');
      } catch (err) {
        showError(err.message || 'Could not start password reset. Please try again.');
      } finally {
        setSubmitting(btn, false, 'Send reset link', 'Sending...');
      }
    });
  }

  // Reset password
  const resetForm = document.getElementById('reset-form');
  if (resetForm) {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token') || '';
    const tokenInput = document.getElementById('reset-token');
    if (tokenInput) tokenInput.value = token;
    const tokenMissing = document.getElementById('reset-token-missing');
    if (!token && tokenMissing) {
      tokenMissing.style.display = 'block';
    }

    resetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      clearErrors(['password-error', 'confirmPassword-error']);
      const password = document.getElementById('password').value;
      const confirmPassword = document.getElementById('confirmPassword').value;
      let ok = true;
      if (!token) { showError('This reset link is missing or invalid. Please request a new one.'); return; }
      if (password.length < 8) { setFieldError('password-error', 'Password must be at least 8 characters.'); ok = false; }
      if (!confirmPassword) { setFieldError('confirmPassword-error', 'Please confirm your password.'); ok = false; }
      else if (password !== confirmPassword) { setFieldError('confirmPassword-error', 'Passwords do not match.'); ok = false; }
      if (!ok) return;

      const btn = document.getElementById('reset-submit');
      setSubmitting(btn, true, 'Reset password', 'Resetting...');
      try {
        const data = await postJSON('/api/auth/reset-password', { token, password, confirmPassword });
        showSuccess(data.message || 'Your password has been reset.');
        resetForm.reset();
        const loginLink = document.getElementById('reset-login-link');
        if (loginLink) loginLink.style.display = 'inline-flex';
      } catch (err) {
        showError(err.message || 'Could not reset your password.');
      } finally {
        setSubmitting(btn, false, 'Reset password', 'Resetting...');
      }
    });
  }
})();
