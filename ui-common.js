(function () {
  const THEME_KEY = 'fbla-theme';
  const MOBILE_BREAKPOINT = 860;

  function readStorage(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
    }
  }

  function sidebarIsOpen(sidebar) {
    if (!sidebar) return false;
    return window.innerWidth <= MOBILE_BREAKPOINT ? sidebar.classList.contains('collapsed') : !sidebar.classList.contains('collapsed');
  }

  document.body.dataset.theme = readStorage(THEME_KEY, 'light');

  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle) {
    const renderLabel = () => {
      themeToggle.textContent = document.body.dataset.theme === 'light' ? 'Dark Mode' : 'Light Mode';
    };

    renderLabel();
    themeToggle.onclick = () => {
      document.body.dataset.theme = document.body.dataset.theme === 'light' ? 'dark' : 'light';
      writeStorage(THEME_KEY, document.body.dataset.theme);
      renderLabel();
    };
  }

  const sidebar = document.getElementById('sidebar');
  const sidebarToggle = document.getElementById('sidebarToggle');
  const mainContent = document.getElementById('mainContent');

  if (sidebar && sidebarToggle && mainContent && !sidebarToggle.dataset.sidebarBound) {
    const syncSidebarUi = () => {
      const isDesktopCollapsed = window.innerWidth > MOBILE_BREAKPOINT && sidebar.classList.contains('collapsed');
      const isOpen = sidebarIsOpen(sidebar);
      mainContent.classList.toggle('expanded', isDesktopCollapsed);
      sidebarToggle.textContent = isOpen ? '✕' : '☰';
      sidebarToggle.setAttribute('aria-expanded', String(isOpen));
      sidebarToggle.setAttribute('aria-label', isOpen ? 'Close navigation menu' : 'Open navigation menu');
    };

    sidebarToggle.dataset.sidebarBound = 'true';
    sidebarToggle.onclick = () => {
      sidebar.classList.toggle('collapsed');
      syncSidebarUi();
    };

    window.addEventListener('resize', syncSidebarUi);
    syncSidebarUi();
  }
})();
