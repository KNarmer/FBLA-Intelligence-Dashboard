(function () {
  const THEME_KEY = 'fbla-theme';
  const MOBILE_BREAKPOINT = 860;
  const NAV_GROUPS = [
    {
      title: 'General',
      items: [
        { href: 'start.html', label: 'Executive Dashboard', pages: ['start.html'] },
        { href: 'workspace.html', label: 'Role Workspace', pages: ['workspace.html'] },
        { href: 'charts.html', label: 'Intelligence Lab', pages: ['charts.html'] },
        { href: 'strategy.html', label: 'Strategy & Takeaways', pages: ['strategy.html'] },
        { href: 'executive-reports.html', label: 'Executive Reports', pages: ['executive-reports.html'] }
      ]
    },
    {
      title: 'Officer Positions',
      items: [
        { href: 'positions/advisors/', label: 'Advisors', pages: [], role: 'advisor' },
        { href: 'positions/president/', label: 'President', pages: [], role: 'president' },
        { href: 'positions/executive-vice-president/', label: 'Executive VP', pages: [], role: 'executive_vp' },
        { href: 'positions/community-service-officer/', label: 'Community Service', pages: [], role: 'community_service' },
        { href: 'positions/historian/', label: 'Historian', pages: [], role: 'historian' },
        { href: 'positions/membership-officer/', label: 'Membership', pages: [], role: 'membership' },
        { href: 'positions/public-relations-officer/', label: 'Public Relations', pages: [], role: 'public_relations' },
        { href: 'positions/reporter/', label: 'Reporter', pages: [], role: 'reporter' },
        { href: 'positions/secretary/', label: 'Secretary', pages: [], role: 'secretary' },
        { href: 'positions/socials-officer/', label: 'Socials', pages: [], role: 'socials' },
        { href: 'positions/treasurer/', label: 'Treasurer', pages: [], role: 'treasurer' },
        { href: 'positions/freshman-ambassador/', label: 'Freshman Ambassadors', pages: [], role: 'freshman_ambassador' }
      ]
    },
    {
      title: 'Support',
      items: [
        { href: 'login.html', label: 'Login', pages: ['login.html'] },
        { href: 'help.html', label: 'Help', pages: ['help.html'] }
      ]
    }
  ];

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

  function renderSidebar(sidebar) {
    if (!sidebar) return;

    const currentPage = window.location.pathname.split('/').pop() || 'start.html';
    const currentHash = window.location.hash || '';
    const currentUser = window.FBLAAuth?.getCurrentUser?.();
    const activeRole = window.FBLAAuth?.getActiveView?.(currentUser) || currentUser?.role || '';
    const brandHtml = `
      <div class="sidebar-brand">
        <span>Officer Intelligence Suite</span>
        <span>FBLA Command Center</span>
      </div>
    `;

    const navHtml = NAV_GROUPS.map(group => {
      const visibleItems = group.title === 'Officer Positions' && currentUser && !currentUser.canSwitchViews
        ? group.items.filter(item => item.role === activeRole)
        : group.items;

      if (!visibleItems.length) return '';

      return `
      <div class="sidebar-group">
        <div class="sidebar-group-title">${group.title}</div>
        ${visibleItems.map(item => {
          const pageMatch = item.pages.includes(currentPage);
          const hashMatch = item.hash ? currentHash === item.hash : (currentHash ? item.href === `${currentPage}${currentHash}` : pageMatch);
          const isActive = pageMatch && hashMatch;
          return `<a href="${item.href}" class="${isActive ? 'active' : ''}">${item.label}</a>`;
        }).join('')}
      </div>
    `;
    }).join('');

    sidebar.innerHTML = `${brandHtml}${navHtml}`;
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

  renderSidebar(sidebar);

  if (sidebar && sidebarToggle && mainContent && !sidebarToggle.dataset.sidebarBound) {
    const syncSidebarUi = () => {
      const isDesktopCollapsed = window.innerWidth > MOBILE_BREAKPOINT && sidebar.classList.contains('collapsed');
      const isOpen = sidebarIsOpen(sidebar);
      mainContent.classList.toggle('expanded', isDesktopCollapsed);
      sidebarToggle.textContent = isOpen ? 'X' : '+';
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
