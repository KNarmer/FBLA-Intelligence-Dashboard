(function () {
  const THEME_KEY = 'fbla-theme';
  const ZEN_KEY = 'fbla-zen-mode';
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
        <span>CRHS FBLA Officer Portal</span>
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
  document.body.dataset.zen = readStorage(ZEN_KEY, 'false');

  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle) {
    themeToggle.classList.add('chrome-btn');
    const renderLabel = () => {
      themeToggle.textContent = document.body.dataset.theme === 'light' ? 'Dark' : 'Light';
      themeToggle.setAttribute('aria-label', document.body.dataset.theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode');
    };

    renderLabel();
    themeToggle.onclick = () => {
      document.body.dataset.theme = document.body.dataset.theme === 'light' ? 'dark' : 'light';
      writeStorage(THEME_KEY, document.body.dataset.theme);
      renderLabel();
    };
  }

  const topActions = document.querySelector('.main-content > .top-actions');
  if (topActions && !topActions.dataset.chromeEnhanced) {
    topActions.dataset.chromeEnhanced = 'true';

    const chromeLabel = document.createElement('div');
    chromeLabel.className = 'chrome-label';
    chromeLabel.innerHTML = '<span>Cinco Ranch FBLA</span><strong>Officer Portal</strong>';
    topActions.prepend(chromeLabel);

    const zenToggle = document.createElement('button');
    zenToggle.className = 'theme-toggle chrome-btn zen-toggle';
    zenToggle.type = 'button';

    const renderZenLabel = () => {
      const enabled = document.body.dataset.zen === 'true';
      zenToggle.textContent = enabled ? 'Exit Zen' : 'Zen';
      zenToggle.classList.toggle('active', enabled);
      zenToggle.setAttribute('aria-pressed', String(enabled));
      zenToggle.setAttribute('aria-label', enabled ? 'Exit Zen Mode' : 'Enter Zen Mode');
    };

    renderZenLabel();
    zenToggle.onclick = () => {
      document.body.dataset.zen = document.body.dataset.zen === 'true' ? 'false' : 'true';
      writeStorage(ZEN_KEY, document.body.dataset.zen);
      renderZenLabel();
      window.dispatchEvent(new Event('resize'));
    };
    topActions.appendChild(zenToggle);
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
