(function () {
  const THEME_KEY = 'fbla-theme';
  const MOBILE_BREAKPOINT = 860;
  const NAV_GROUPS = [
    {
      title: 'General',
      items: [
        { href: 'start.html', label: 'Executive Dashboard', pages: ['start.html'] },
        { href: 'charts.html', label: 'Intelligence Lab', pages: ['charts.html'] },
        { href: 'strategy.html', label: 'Strategy & Takeaways', pages: ['strategy.html'] },
        { href: 'executive-reports.html', label: 'Executive Reports', pages: ['executive-reports.html'] }
      ]
    },
    {
      title: 'Officer Positions',
      items: [
        { href: 'start.html#president-tools', label: 'President', pages: ['start.html'], hash: '#president-tools' },
        { href: 'start.html#executive-vp-tools', label: 'Executive VP', pages: ['start.html'], hash: '#executive-vp-tools' },
        { href: 'finance.html', label: 'Treasurer', pages: ['finance.html'] },
        { href: 'opportunities.html', label: 'Community Service', pages: ['opportunities.html'] },
        { href: 'form.html', label: 'Membership', pages: ['form.html'] },
        { href: 'start.html#socials-tools', label: 'Socials', pages: ['start.html'], hash: '#socials-tools' },
        { href: 'start.html#historian-tools', label: 'Historian', pages: ['start.html'], hash: '#historian-tools' },
        { href: 'start.html#secretary-tools', label: 'Secretary', pages: ['start.html'], hash: '#secretary-tools' },
        { href: 'start.html#public-relations-tools', label: 'Public Relations', pages: ['start.html'], hash: '#public-relations-tools' },
        { href: 'start.html#reporter-tools', label: 'Reporter', pages: ['start.html'], hash: '#reporter-tools' },
        { href: 'start.html#school-store-tools', label: 'School Store', pages: ['start.html'], hash: '#school-store-tools' },
        { href: 'start.html#freshman-ambassador-tools', label: 'Freshman Ambassadors', pages: ['start.html'], hash: '#freshman-ambassador-tools' }
      ]
    },
    {
      title: 'Support',
      items: [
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
    const brandHtml = `
      <div class="sidebar-brand">
        <span>Officer Intelligence Suite</span>
        <span>FBLA Command Center</span>
      </div>
    `;

    const navHtml = NAV_GROUPS.map(group => `
      <div class="sidebar-group">
        <div class="sidebar-group-title">${group.title}</div>
        ${group.items.map(item => {
          const pageMatch = item.pages.includes(currentPage);
          const hashMatch = item.hash ? currentHash === item.hash : (currentHash ? item.href === `${currentPage}${currentHash}` : pageMatch);
          const isActive = pageMatch && hashMatch;
          return `<a href="${item.href}" class="${isActive ? 'active' : ''}">${item.label}</a>`;
        }).join('')}
      </div>
    `).join('');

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
