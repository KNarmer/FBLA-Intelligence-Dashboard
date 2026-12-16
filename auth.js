(function () {
  // 1. Firebase Configuration (Populated with your project details)
  const firebaseConfig = {
    apiKey: "AIzaSyCJIlzMa5TYagW2z2tjFhWlQBUdmodjPpM",
    authDomain: "fbla-crhs-officer-dashboard.firebaseapp.com",
    projectId: "fbla-crhs-officer-dashboard",
    storageBucket: "fbla-crhs-officer-dashboard.firebasestorage.app",
    messagingSenderId: "107575319048",
    appId: "1:107575319048:web:971be6c8cf0bcleeb04fbd"
  };

  // Initialize Firebase App & Services
  if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
  }
  const auth = firebase.auth();
  const db = firebase.firestore();

  const AUTH_STORAGE_KEY = 'fbla-auth-current-user-v1';
  const ACTIVE_VIEW_KEY = 'fbla-auth-active-view-v1';

  // Role Catalog & Mappings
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

  // Master Allowlist for Officers/Advisors (Fallback / Local Overrides)
  const EMAIL_ROLE_MAP = {
    'deeptanavaroy@gmail.com': {
      name: 'Deeptanava Roy',
      role: 'advisor',
      active: true,
      canSwitchViews: true
    },
    'naitik.s.patel10@gmail.com': {
      name: 'Naitik Patel',
      role: 'public_relations',
      active: true,
      canSwitchViews: false
    }
  };

  let cachedUserProfile = null;

  // Resolves once the signed-in officer's profile is known, so page scripts can wait for
  // Firestore access (security rules require a signed-in user) before reading shared data.
  let resolveReady;
  const readyPromise = new Promise(resolve => { resolveReady = resolve; });

  // --- SHARED STORE (Firestore "workspace_stores" collection) ---
  // Every officer reads and writes the same documents. Writes that change a list go through a
  // transaction so two officers saving at the same moment cannot overwrite each other's entries.
  const STORE_COLLECTION = 'workspace_stores';

  // Firestore rejects undefined values, nested arrays, and non-plain objects. Normalize first so a
  // single odd field (for example a Date or an empty optional input) never makes a save fail.
  function toStorable(value) {
    if (value === undefined) return null;
    if (value === null || typeof value !== 'object') {
      return typeof value === 'number' && !Number.isFinite(value) ? null : value;
    }
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
    if (typeof value.toDate === 'function') {
      const date = value.toDate();
      return date instanceof Date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
    }
    if (Array.isArray(value)) {
      return value.map(item => (Array.isArray(item) ? JSON.stringify(item) : toStorable(item)));
    }
    return Object.keys(value).reduce((result, key) => {
      if (value[key] !== undefined && typeof value[key] !== 'function') result[key] = toStorable(value[key]);
      return result;
    }, {});
  }

  function cloneValue(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(toStorable(value)));
  }

  function storeDoc(key) {
    return db.collection(STORE_COLLECTION).doc(key);
  }

  async function storeRead(key, fallback) {
    try {
      const snap = await storeDoc(key).get();
      if (snap.exists) {
        const value = snap.data()?.value;
        return value === undefined || value === null ? cloneValue(fallback) : value;
      }
      return cloneValue(fallback);
    } catch (error) {
      console.error(`Shared store read failed for ${key}:`, error);
      return cloneValue(fallback);
    }
  }

  function storeMeta() {
    return {
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: auth.currentUser?.email || ''
    };
  }

  async function storeWrite(key, value) {
    await storeDoc(key).set({ value: toStorable(value), ...storeMeta() });
    return value;
  }

  // Atomically read the latest value, apply `mutator`, and save. The mutator receives a fresh copy
  // of the current value and may either modify it in place or return a replacement. If another
  // officer saves in between, Firestore retries the transaction with their latest data.
  async function storeUpdate(key, fallback, mutator) {
    const ref = storeDoc(key);
    return db.runTransaction(async transaction => {
      const snap = await transaction.get(ref);
      const stored = snap.exists ? snap.data()?.value : undefined;
      const current = stored === undefined || stored === null ? cloneValue(fallback) : cloneValue(stored);
      const returned = await mutator(current);
      const next = returned === undefined ? current : returned;
      transaction.set(ref, { value: toStorable(next), ...storeMeta() });
      return next;
    });
  }

  // Add new entries to a shared list. Firestore's arrayUnion applies the append on the server, so
  // any number of officers can add entries at the same moment without conflicts or retries.
  // Every record should carry a unique id (arrayUnion skips exact duplicates).
  async function storeAppend(key, records) {
    const list = (Array.isArray(records) ? records : [records]).map(toStorable);
    if (!list.length) return list;
    const FieldValue = firebase.firestore.FieldValue;
    if (FieldValue && typeof FieldValue.arrayUnion === 'function') {
      await storeDoc(key).set({ value: FieldValue.arrayUnion(...list), ...storeMeta() }, { merge: true });
      return list;
    }
    await storeUpdate(key, [], current => {
      const items = Array.isArray(current) ? current : [];
      items.push(...list);
      return items;
    });
    return list;
  }

  // Create the document with `seed` only if nobody has created it yet.
  async function storeEnsure(key, seed) {
    const ref = storeDoc(key);
    try {
      return await db.runTransaction(async transaction => {
        const snap = await transaction.get(ref);
        if (snap.exists && snap.data()?.value !== undefined && snap.data()?.value !== null) return snap.data().value;
        transaction.set(ref, { value: toStorable(seed), ...storeMeta() });
        return cloneValue(seed);
      });
    } catch (error) {
      console.error(`Shared store setup failed for ${key}:`, error);
      return storeRead(key, seed);
    }
  }

  // Listen for changes other officers make. Calls `callback(changedKeys)` after the initial load.
  function storeSubscribe(keys, callback) {
    const watched = keys && keys.length ? new Set(keys) : null;
    let initial = true;
    try {
      return db.collection(STORE_COLLECTION).onSnapshot(snapshot => {
        if (initial) { initial = false; return; }
        if (snapshot.metadata && snapshot.metadata.hasPendingWrites) return;
        const changes = typeof snapshot.docChanges === 'function' ? snapshot.docChanges() : [];
        const changedKeys = changes.map(change => change.doc.id).filter(id => !watched || watched.has(id));
        if (changedKeys.length) callback(changedKeys);
      }, error => console.error('Shared store live updates stopped:', error));
    } catch (error) {
      console.error('Shared store live updates unavailable:', error);
      return () => {};
    }
  }

  // Utility Helpers
  function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
  }

  function roleIsKnown(role) {
    return Boolean(ROLE_LOOKUP[role]);
  }

  function routeForRole(role) {
    switch (role) {
      case 'advisor': return 'workspace.html?view=advisor';
      case 'president': return 'workspace.html?view=president';
      case 'executive_vp': return 'workspace.html?view=executive_vp';
      case 'community_service': return 'workspace.html?view=community_service';
      case 'historian': return 'workspace.html?view=historian';
      case 'membership': return 'workspace.html?view=membership';
      case 'public_relations': return 'workspace.html?view=public_relations';
      case 'reporter': return 'workspace.html?view=reporter';
      case 'secretary': return 'workspace.html?view=secretary';
      case 'socials': return 'workspace.html?view=socials';
      case 'treasurer': return 'workspace.html?view=treasurer';
      case 'freshman_ambassador': return 'workspace.html?view=freshman_ambassador';
      default: return 'workspace.html';
    }
  }

  // Asynchronous profile fetcher (looks in EMAIL_ROLE_MAP, then Firestore)
  async function getUserProfileAsync(firebaseUser) {
    if (!firebaseUser) {
      cachedUserProfile = null;
      return null;
    }
    const email = normalizeEmail(firebaseUser.email);
    
    // 1. Check local EMAIL_ROLE_MAP first
    if (EMAIL_ROLE_MAP[email]) {
      const record = EMAIL_ROLE_MAP[email];
      if (record.active === false) {
        cachedUserProfile = null;
        return null;
      }
      cachedUserProfile = {
        uid: firebaseUser.uid,
        email,
        name: record.name || firebaseUser.displayName || email,
        role: record.role,
        roleLabel: ROLE_LOOKUP[record.role]?.label || record.role,
        canSwitchViews: Boolean(record.canSwitchViews)
      };
      return cachedUserProfile;
    }

    // 2. Fetch from Firestore "users" collection (keyed by Google UID or email)
    try {
      let doc = await db.collection('users').doc(firebaseUser.uid).get();
      
      // Fallback: search by email if doc by UID is missing
      if (!doc.exists && email) {
        const querySnap = await db.collection('users').where('email', '==', email).limit(1).get();
        if (!querySnap.empty) doc = querySnap.docs[0];
      }

      if (doc.exists) {
        const data = doc.data();
        // A record with no recognized role must not fall back to the advisor role; deny it instead.
        if (data.active === false || !roleIsKnown(data.role)) {
          cachedUserProfile = null;
          return null;
        }
        cachedUserProfile = {
          uid: firebaseUser.uid,
          email,
          name: data.name || firebaseUser.displayName || email,
          role: data.role,
          roleLabel: ROLE_LOOKUP[data.role]?.label || data.role,
          canSwitchViews: Boolean(data.canSwitchViews)
        };
        return cachedUserProfile;
      }
    } catch (err) {
      console.error("Firestore user lookup failed:", err);
    }

    // Fallback if user is not in map or Firestore
    cachedUserProfile = null;
    return null;
  }

  // Synchronous getter used by UI components
  function getCurrentUser() {
    if (cachedUserProfile) return cachedUserProfile;
    
    const firebaseUser = auth.currentUser;
    if (!firebaseUser) return null;
    
    const email = normalizeEmail(firebaseUser.email);
    const record = EMAIL_ROLE_MAP[email];
    if (!record || record.active === false) return null;

    return {
      uid: firebaseUser.uid,
      email,
      name: record.name || firebaseUser.displayName || email,
      role: record.role,
      roleLabel: ROLE_LOOKUP[record.role]?.label || record.role,
      canSwitchViews: Boolean(record.canSwitchViews)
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

  function setLoginStatus(message, tone = '') {
    const node = document.getElementById('loginStatus');
    if (!node) return;
    node.textContent = message;
    node.className = `login-status ${tone}`.trim();
  }

  // UPDATED: Firebase Google OAuth Trigger with Firestore check
  function loginWithGoogle() {
    const provider = new firebase.auth.GoogleAuthProvider();
    setLoginStatus('Opening Google Sign-In...', '');
    
    auth.signInWithPopup(provider)
      .then(async (result) => {
        setLoginStatus('Checking member permissions...', '');
        const profile = await getUserProfileAsync(result.user);

        if (!profile) {
          setLoginStatus('Access denied. Your email is not registered as an officer.', 'error');
          auth.signOut();
          return;
        }

        setLoginStatus(`Signed in as ${profile.name}. Routing to dashboard...`, 'success');
        localStorage.setItem(ACTIVE_VIEW_KEY, profile.role);
        
        window.setTimeout(() => {
          window.location.href = routeForRole(profile.role);
        }, 300);
      })
      .catch((error) => {
        console.error('Login Error:', error);
        setLoginStatus('Google Sign-In was cancelled or failed.', 'error');
      });
  }

  function logout() {
    auth.signOut().then(() => {
      localStorage.removeItem(ACTIVE_VIEW_KEY);
      localStorage.removeItem(AUTH_STORAGE_KEY);
      window.location.href = 'login.html';
    });
  }

  function setupLoginPage() {
    const form = document.getElementById('loginForm');
    const googleBtn = document.getElementById('googleSignInButton');
    const continueBtn = document.getElementById('continueButton');

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        loginWithGoogle();
      });
    }

    if (googleBtn) {
      googleBtn.onclick = loginWithGoogle;
    }

    if (continueBtn) {
      continueBtn.onclick = async () => {
        const firebaseUser = auth.currentUser;
        if (!firebaseUser) {
          setLoginStatus('No active session found. Sign in with Google to continue.', 'error');
          return;
        }
        setLoginStatus('Checking member permissions...', '');
        const profile = await getUserProfileAsync(firebaseUser);
        if (!profile) {
          setLoginStatus('Access denied. Your email is not registered as an officer.', 'error');
          return;
        }
        setLoginStatus(`Signed in as ${profile.name}. Routing to dashboard...`, 'success');
        window.location.href = routeForRole(profile.role);
      };
    }

    auth.onAuthStateChanged(async (user) => {
      if (user) {
        const current = await getUserProfileAsync(user);
        if (current) {
          setLoginStatus(`Already signed in as ${current.name}.`, 'success');
        }
      }
    });
  }

  // UPDATED: Protect current page using async profile lookup
  function protectCurrentPage() {
    const body = document.body;
    if (!body || body.dataset.requireAuth !== 'true') return;

    auth.onAuthStateChanged(async (user) => {
      if (!user) {
        window.location.replace('login.html');
        return;
      }

      const profile = await getUserProfileAsync(user);

      if (!profile) {
        auth.signOut();
        window.location.replace('login.html');
        return;
      }

      const requested = requestedViewFromUrl();
      if (requested && !profile.canSwitchViews && requested !== profile.role && window.location.pathname.endsWith('workspace.html')) {
        window.location.replace(routeForRole(profile.role));
        return;
      }

      renderAuthControls();
    });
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

  // UPDATED: Main Initialization Routine
  function init() {
    if (document.body?.dataset.page === 'login') {
      setupLoginPage();
      return;
    }

    auth.onAuthStateChanged(async (user) => {
      if (!user) {
        window.location.replace('login.html');
        return;
      }

      const userProfile = await getUserProfileAsync(user);

      if (!userProfile) {
        auth.signOut();
        window.location.replace('login.html');
        return;
      }

      const requested = requestedViewFromUrl();
      if (requested && !userProfile.canSwitchViews && requested !== userProfile.role && window.location.pathname.endsWith('workspace.html')) {
        window.location.replace(routeForRole(userProfile.role));
        return;
      }

      renderAuthControls();

      const firstResolution = !readyResolved;
      readyResolved = true;
      resolveReady(userProfile);

      // Dispatch custom event so role-workspace.js receives the full profile. Firebase can call
      // this listener again (for example after a token refresh), so only announce it once.
      if (firstResolution) {
        window.dispatchEvent(new CustomEvent('fbla-auth-ready', {
          detail: userProfile
        }));
      }
    });
  }

  let readyResolved = false;

  // Export Firebase & Auth methods globally
  window.FBLAAuth = {
    db,
    auth,
    EMAIL_ROLE_MAP,
    getRoleCatalog: () => ROLE_CATALOG.map(role => ({ ...role })),
    getRoleMeta: role => ROLE_LOOKUP[role] ? { ...ROLE_LOOKUP[role] } : null,
    getUserProfileAsync,
    getCurrentUser,
    getActiveView,
    routeForRole,
    loginWithGoogle,
    logout,
    roleIsKnown,
    ready: () => readyPromise,
    store: {
      read: storeRead,
      write: storeWrite,
      update: storeUpdate,
      append: storeAppend,
      ensure: storeEnsure,
      subscribe: storeSubscribe,
      toStorable
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
