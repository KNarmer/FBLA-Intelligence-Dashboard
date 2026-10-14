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

  function injectSidebarStyles() {
      if (document.getElementById('fbla-sidebar-fixes')) return;
      const style = document.createElement('style');
      style.id = 'fbla-sidebar-fixes';
      style.textContent = `
        /* Sleek glassmorphic toggle button */
        #sidebarToggle {
          width: 40px !important;
          height: 40px !important;
          border-radius: 12px !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          padding: 0 !important;
          background: rgba(15, 23, 42, 0.45) !important;
          backdrop-filter: blur(10px) !important;
          -webkit-backdrop-filter: blur(10px) !important;
          border: 1px solid rgba(255, 255, 255, 0.22) !important;
          color: #ffffff !important;
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.22) !important;
          cursor: pointer !important;
          transition: transform 0.2s ease, background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease !important;
        }

        #sidebarToggle:hover {
          background: rgba(37, 99, 235, 0.85) !important;
          border-color: rgba(255, 255, 255, 0.45) !important;
          transform: translateY(-1px) scale(1.03) !important;
          box-shadow: 0 8px 22px rgba(37, 99, 235, 0.35) !important;
        }

        #sidebarToggle:active {
          transform: scale(0.96) !important;
        }

        #sidebarToggle svg {
          width: 18px;
          height: 18px;
          stroke: currentColor;
          stroke-width: 2.25;
          stroke-linecap: round;
          stroke-linejoin: round;
          fill: none;
          transition: transform 0.25s ease;
        }

        #sidebarToggle:hover svg {
          transform: rotate(90deg);
        }

        /* Stack all sidebar children vertically below the X button */
        #sidebar {
          display: flex !important;
          flex-direction: column !important;
          align-items: stretch !important;
          justify-content: flex-start !important;
          padding-top: 4.5rem !important;
          box-sizing: border-box !important;
        }

        /* Put brand card in normal flow so it pushes General down */
        #sidebar .sidebar-brand {
          position: relative !important;
          top: auto !important;
          left: auto !important;
          right: auto !important;
          bottom: auto !important;
          transform: none !important;
          width: 100% !important;
          margin: 0 0 1.75rem 0 !important;
          padding: 1rem 1.15rem !important;
          height: auto !important;
          min-height: unset !important;
          display: flex !important;
          flex-direction: column !important;
          gap: 0.35rem !important;
          flex-shrink: 0 !important;
          box-sizing: border-box !important;
        }

        /* Keep navigation groups in normal flow below the brand card */
        #sidebar .sidebar-group {
          position: relative !important;
          top: auto !important;
          left: auto !important;
          right: auto !important;
          width: 100% !important;
          margin: 0 0 1.5rem 0 !important;
          padding: 0 !important;
          display: flex !important;
          flex-direction: column !important;
          gap: 0.35rem !important;
          flex-shrink: 0 !important;
        }

        #sidebar .sidebar-group-title {
          position: relative !important;
          top: auto !important;
          margin: 0 0 0.5rem 0.35rem !important;
          padding: 0 !important;
          line-height: 1.2 !important;
          display: block !important;
        }
      `;
      document.head.appendChild(style);
    }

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
    const brandHtml = `
      <div class="sidebar-brand">
        <span>Officer Intelligence Suite</span>
        <span>CRHS FBLA Officer Portal</span>
      </div>
    `;

    const navHtml = NAV_GROUPS.map(group => {
      const visibleItems = group.title === 'Officer Positions'
        ? (currentUser?.canSwitchViews ? group.items : [])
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

  injectSidebarStyles();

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
  window.addEventListener('fbla-auth-ready', () => renderSidebar(sidebar));

  const closeIconSvg = `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <line x1="18" y1="6" x2="6" y2="18"></line>
      <line x1="6" y1="6" x2="18" y2="18"></line>
    </svg>
  `;

  const menuIconSvg = `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <line x1="4" y1="7" x2="20" y2="7"></line>
      <line x1="4" y1="12" x2="15" y2="12"></line>
      <line x1="4" y1="17" x2="20" y2="17"></line>
    </svg>
  `;

  if (sidebar && sidebarToggle && mainContent && !sidebarToggle.dataset.sidebarBound) {
    const syncSidebarUi = () => {
      const isDesktopCollapsed = window.innerWidth > MOBILE_BREAKPOINT && sidebar.classList.contains('collapsed');
      const isOpen = sidebarIsOpen(sidebar);
      mainContent.classList.toggle('expanded', isDesktopCollapsed);
      sidebarToggle.innerHTML = isOpen ? closeIconSvg : menuIconSvg;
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