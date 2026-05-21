(function () {
  const AUTH_STORAGE_KEY = 'fbla-auth-current-user-v1';
  const USER_REGISTRY_KEY = 'fbla-auth-user-registry-v1';
  const ACTIVE_VIEW_KEY = 'fbla-auth-active-view-v1';

  // Paste a Google Identity Services client ID here when you are ready for the
  // real Google button. Until then, the page uses the same hardcoded email
  // allowlist with a Google-style email test form.
  const GOOGLE_CLIENT_ID = '';

  const ROLE_CATALOG = [
    { id: 'advisor', label: 'Advisor', folder: 'positions/advisors/' },
    { id: 'president', label: 'President', folder: 'positions/president/' },
    { id: 'executive_vp', label: 'Executive Vice President', folder: 'positions/executive-vice-president/' },
    { id: 'community_service', label: 'Community Service Officer', folder: 'positions/community-service-officer/' },
    { id: 'historian', label: 'Historian', folder: 'positions/historian/' },
    { id: 'membership', label: 'Membership Officer', folder: 'positions/membership-officer/' },
    { id: 'public_relations', label: 'Public Relations Officer', folder: 'positions/public-relations-officer/' },
    { id: 'reporter', label: 'Reporter', folder: 'positions/reporter/' },
    { id: 'secretary', label: 'Secretary', folder: 'positions/secretary/' },
    { id: 'socials', label: 'Socials Officer', folder: 'positions/socials-officer/' },
    { id: 'treasurer', label: 'Treasurer', folder: 'positions/treasurer/' },
    { id: 'freshman_ambassador', label: 'Freshman Ambassador', folder: 'positions/freshman-ambassador/' }
  ];

  const ROLE_LOOKUP = ROLE_CATALOG.reduce((lookup, role) => {
    lookup[role.id] = role;
    return lookup;
  }, {});

  // Email -> role mapping. Add real officer/advisor emails here and set
  // active:false to revoke access without deleting the record.
  const EMAIL_ROLE_MAP = {
    'deeptanavaroy@gmail.com': {
      name: 'Deeptanava Roy',
      role: 'advisor',
      active: true,
      canSwitchViews: true
    }

    

    // Examples for later:
    // 'president@example.com': { name: 'Officer Name', role: 'president', active: true },
    // 'evp@example.com': { name: 'Officer Name', role: 'executive_vp', active: true },
    // 'service@example.com': { name: 'Officer Name', role: 'community_service', active: true },
    // 'historian@example.com': { name: 'Officer Name', role: 'historian', active: true },
    // 'membership@example.com': { name: 'Officer Name', role: 'membership', active: true },
    // 'pr@example.com': { name: 'Officer Name', role: 'public_relations', active: true },
    // 'reporter@example.com': { name: 'Officer Name', role: 'reporter', active: true },
    // 'secretary@example.com': { name: 'Officer Name', role: 'secretary', active: true },
    // 'socials@example.com': { name: 'Officer Name', role: 'socials', active: true },
    // 'treasurer@example.com': { name: 'Officer Name', role: 'treasurer', active: true },
    // 'freshman@example.com': { name: 'Officer Name', role: 'freshman_ambassador', active: true }
  };

  function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
  }

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (error) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function roleIsKnown(role) {
    return Boolean(ROLE_LOOKUP[role]);
  }

  function routeForRole(role) {
    switch (role) {
      case 'advisor':
        return 'workspace.html?view=advisor';
      case 'president':
        return 'workspace.html?view=president';
      case 'executive_vp':
        return 'workspace.html?view=executive_vp';
      case 'community_service':
        return 'workspace.html?view=community_service';
      case 'historian':
        return 'workspace.html?view=historian';
      case 'membership':
        return 'workspace.html?view=membership';
      case 'public_relations':
        return 'workspace.html?view=public_relations';
      case 'reporter':
        return 'workspace.html?view=reporter';
      case 'secretary':
        return 'workspace.html?view=secretary';
      case 'socials':
        return 'workspace.html?view=socials';
      case 'treasurer':
        return 'workspace.html?view=treasurer';
      case 'freshman_ambassador':
        return 'workspace.html?view=freshman_ambassador';
      default:
        return 'workspace.html';
    }
  }

  function syncUserRegistry() {
    const registry = Object.entries(EMAIL_ROLE_MAP).map(([email, record]) => ({
      email,
      name: record.name,
      role: record.role,
      roleLabel: ROLE_LOOKUP[record.role]?.label || record.role,
      active: record.active !== false,
      canSwitchViews: Boolean(record.canSwitchViews)
    }));
    writeJson(USER_REGISTRY_KEY, registry);
  }

  function getCurrentUser() {
    const user = readJson(AUTH_STORAGE_KEY, null);
    if (!user || !roleIsKnown(user.role)) return null;
    const latestRecord = EMAIL_ROLE_MAP[normalizeEmail(user.email)];
    if (!latestRecord || latestRecord.active === false) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      return null;
    }
    return {
      ...user,
      name: latestRecord.name || user.name,
      role: latestRecord.role,
      roleLabel: ROLE_LOOKUP[latestRecord.role]?.label || latestRecord.role,
      canSwitchViews: Boolean(latestRecord.canSwitchViews)
    };
  }

  function requestedViewFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const view = params.get('view');
      return roleIsKnown(view) ? view : '';
    } catch (error) {
      return '';
    }
  }

  function getActiveView(user = getCurrentUser()) {
    if (!user) return '';
    if (!user.canSwitchViews) return user.role;
    const requested = requestedViewFromUrl();
    const stored = localStorage.getItem(ACTIVE_VIEW_KEY);
    const candidate = requested || stored || user.role;
    return roleIsKnown(candidate) ? candidate : user.role;
  }

  function setActiveView(view) {
    if (!roleIsKnown(view)) return false;
    const user = getCurrentUser();
    if (!user) return false;
    if (!user.canSwitchViews && view !== user.role) return false;
    localStorage.setItem(ACTIVE_VIEW_KEY, view);
    return true;
  }

  function buildUser(email, record, source) {
    return {
      email,
      name: record.name || email,
      role: record.role,
      roleLabel: ROLE_LOOKUP[record.role]?.label || record.role,
      active: record.active !== false,
      canSwitchViews: Boolean(record.canSwitchViews),
      source,
      loggedInAt: new Date().toISOString()
    };
  }

  function loginWithEmail(rawEmail, source = 'email') {
    const email = normalizeEmail(rawEmail);
    const record = EMAIL_ROLE_MAP[email];
    if (!record) {
      return {
        ok: false,
        message: 'That email is not in auth.js yet. Add it to EMAIL_ROLE_MAP with the correct role.'
      };
    }
    if (record.active === false) {
      return {
        ok: false,
        message: 'Access for this email is currently revoked in auth.js.'
      };
    }
    if (!roleIsKnown(record.role)) {
      return {
        ok: false,
        message: 'This email has an unknown role in auth.js. Check the role id spelling.'
      };
    }

    const user = buildUser(email, record, source);
    writeJson(AUTH_STORAGE_KEY, user);
    if (!roleIsKnown(localStorage.getItem(ACTIVE_VIEW_KEY)) || !user.canSwitchViews) {
      localStorage.setItem(ACTIVE_VIEW_KEY, user.role);
    }
    return {
      ok: true,
      user,
      route: routeForRole(getActiveView(user))
    };
  }

  function logout() {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    localStorage.removeItem(ACTIVE_VIEW_KEY);
    window.location.href = 'login.html';
  }

  function decodeGoogleCredential(credential) {
    try {
      const payload = credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(Array.from(atob(payload)).map(char => `%${(`00${char.charCodeAt(0).toString(16)}`).slice(-2)}`).join('')));
    } catch (error) {
      return null;
    }
  }

  function safeReturnRoute(defaultRoute) {
    const params = new URLSearchParams(window.location.search);
    const returnTo = params.get('returnTo');
    if (returnTo && returnTo.includes('workspace.html') && !/^https?:\/\//i.test(returnTo) && !returnTo.includes('login.html')) {
      return returnTo;
    }
    return defaultRoute || routeForRole(getActiveView());
  }

  function setLoginStatus(message, tone = '') {
    const node = document.getElementById('loginStatus');
    if (!node) return;
    node.textContent = message;
    node.className = `login-status ${tone}`.trim();
  }

  function handleLoginResult(result) {
    if (!result.ok) {
      setLoginStatus(result.message, 'error');
      return;
    }
    setLoginStatus(`Signed in as ${result.user.name}. Routing to ${ROLE_LOOKUP[getActiveView(result.user)]?.label || result.user.role}.`, 'success');
    window.setTimeout(() => {
      window.location.href = safeReturnRoute(result.route);
    }, 250);
  }

  function setupGoogleIdentity(attempt = 0) {
    const googleButton = document.getElementById('googleSignInButton');
    const googleNote = document.getElementById('googleModeNote');
    if (!googleButton) return;

    if (!GOOGLE_CLIENT_ID) {
      if (googleNote) googleNote.textContent = 'Google email test mode is active. Paste a Google client ID in auth.js later to turn on the real Google button.';
      return;
    }

    if (!window.google?.accounts?.id) {
      if (attempt < 20) window.setTimeout(() => setupGoogleIdentity(attempt + 1), 150);
      if (googleNote) googleNote.textContent = 'Loading Google sign-in...';
      return;
    }

    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: response => {
        const payload = decodeGoogleCredential(response.credential || '');
        if (!payload?.email) {
          setLoginStatus('Google did not return an email for this sign-in.', 'error');
          return;
        }
        handleLoginResult(loginWithEmail(payload.email, 'google'));
      }
    });
    window.google.accounts.id.renderButton(googleButton, {
      theme: 'outline',
      size: 'large',
      text: 'signin_with',
      width: Math.min(360, googleButton.clientWidth || 360)
    });
    if (googleNote) googleNote.textContent = 'Google sign-in is connected to the hardcoded allowlist in auth.js.';
  }

  function setupLoginPage() {
    const form = document.getElementById('loginForm');
    if (!form) return;
    const user = getCurrentUser();
    if (user) {
      setLoginStatus(`Already signed in as ${user.name}. Use Continue or switch emails below.`, 'success');
    }

    form.addEventListener('submit', event => {
      event.preventDefault();
      const email = document.getElementById('loginEmail')?.value || '';
      handleLoginResult(loginWithEmail(email));
    });

    const continueButton = document.getElementById('continueButton');
    if (continueButton) {
      continueButton.onclick = () => {
        if (!getCurrentUser()) {
          setLoginStatus('Sign in with an allowlisted email first.', 'error');
          return;
        }
        window.location.href = safeReturnRoute(routeForRole(getActiveView()));
      };
    }

    setupGoogleIdentity();
  }

  function protectCurrentPage() {
    const body = document.body;
    if (!body || body.dataset.requireAuth !== 'true') return true;
    const user = getCurrentUser();
    if (!user) {
      const current = `${window.location.pathname.split('/').pop() || 'start.html'}${window.location.search}${window.location.hash}`;
      window.location.replace(`login.html?returnTo=${encodeURIComponent(current)}`);
      return false;
    }
    const requested = requestedViewFromUrl();
    if (requested && !user.canSwitchViews && requested !== user.role && window.location.pathname.endsWith('workspace.html')) {
      window.location.replace(routeForRole(user.role));
      return false;
    }
    return true;
  }

  function renderAuthControls() {
    const user = getCurrentUser();
    const topActions = document.querySelector('.top-actions');
    if (!user || !topActions) return;

    const activeView = getActiveView(user);
    const controls = topActions.querySelector('.auth-controls') || document.createElement('div');
    controls.className = 'auth-controls';
    controls.innerHTML = `
      <span class="auth-pill">${user.name} | ${ROLE_LOOKUP[activeView]?.label || user.role}</span>
      <a class="officer-link auth-link" href="${routeForRole(activeView)}">Workspace</a>
      <button class="theme-toggle" type="button" data-auth-logout>Log out</button>
    `;
    if (!controls.parentElement) topActions.appendChild(controls);
    controls.querySelector('[data-auth-logout]').onclick = () => logout();
  }

  function init() {
    syncUserRegistry();
    if (document.body?.dataset.page === 'login') {
      setupLoginPage();
      return;
    }
    if (!protectCurrentPage()) return;
    renderAuthControls();
  }

  window.FBLAAuth = {
    EMAIL_ROLE_MAP,
    GOOGLE_CLIENT_ID,
    getRoleCatalog: () => ROLE_CATALOG.map(role => ({ ...role })),
    getRoleMeta: role => ROLE_LOOKUP[role] ? { ...ROLE_LOOKUP[role] } : null,
    getCurrentUser,
    getActiveView,
    setActiveView,
    routeForRole,
    loginWithEmail,
    logout,
    renderAuthControls,
    roleIsKnown
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
