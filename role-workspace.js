(function () {
  const FBLA = window.FBLADashboardData;
  const Auth = window.FBLAAuth;

  const STORAGE = {
    eventsCache: 'fbla-events-json-v1',
    tasks: 'fbla-role-tasks-v1',
    approvals: 'fbla-advisor-approvals-v1',
    advisorFinance: 'fbla-advisor-finance-v1',
    officerGoals: 'fbla-officer-goals-v1',
    agendas: 'fbla-president-agendas-v1',
    yearPlan: 'fbla-president-year-plan-v1',
    mentorship: 'fbla-fa-mentorship-v1',
    awards: 'fbla-award-progress-v1',
    historianStats: 'fbla-historian-stats-v1',
    birthdays: 'fbla-member-birthdays-v1',
    prTasks: 'fbla-pr-tasks-v1',
    articles: 'fbla-article-tracker-v1',
    minutes: 'fbla-meeting-minutes-v1',
    socialChapters: 'fbla-social-chapters-v1',
    aiRuns: 'fbla-monthly-ai-runs-v1',
    fundraising: 'fbla-fundraising-v1',
    historianRelay: 'fbla-historian-fundraising-relay-v1',
    beacons: 'fbla-fa-beacons-v1',
    availability: 'fbla-fa-availability-v1',
    scans: 'fbla-qr-scans-v1'
  };

  const ADVISOR_APPROVAL_FORM_URL = '';
  const AI_DEFAULTS = {
    endpoint: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o-mini',
    maxMonthlyRuns: 1
  };

  const SERVICE_ENGINE_PROMPT = [
    'You are helping a high school FBLA Community Service Officer plan the next month.',
    'Generate 3 service opportunities with event title, partner type, member roles, outreach pitch, supplies, timeline, risks, and measurable impact.',
    'Make the ideas realistic for a Katy/Houston-area chapter and align them with FBLA leadership, service hours, and chapter visibility.'
  ].join(' ');

  const SOCIALS_ENGINE_PROMPT = [
    'You are helping a high school FBLA Socials Officer plan the next month.',
    'Generate 3 social ideas with theme, venue style, supplies, budget guardrails, food plan, promotion plan, officer staffing, and cross-chapter collaboration angle.',
    'Keep the ideas inclusive, low-friction, and realistic for a large chapter.'
  ].join(' ');

  const ROLE_CATALOG = Auth.getRoleCatalog();
  const ROLE_LOOKUP = ROLE_CATALOG.reduce((lookup, role) => {
    lookup[role.id] = role;
    return lookup;
  }, {});
  const OFFICER_ROLES = ROLE_CATALOG.filter(role => role.id !== 'advisor');

  const state = {
    user: null,
    activeView: '',
    activeTab: '',
    data: { events: [], finance: [], sources: [], years: [] }
  };

  function roleLabel(role) {
    return ROLE_LOOKUP[role]?.label || role;
  }

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function monthKey(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  function uid(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function money(value) {
    return `$${(Number(value) || 0).toFixed(2)}`;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function readStore(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (error) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function ensureStore(key, seed) {
    const current = readStore(key, null);
    if (current !== null) return current;
    writeStore(key, seed);
    return seed;
  }

  function card(label, value, meta, tone = '') {
    return `
      <div class="metric-card">
        <div class="metric-label">${escapeHtml(label)}</div>
        <div class="metric-value ${tone}">${escapeHtml(value)}</div>
        <div class="metric-meta">${escapeHtml(meta)}</div>
      </div>
    `;
  }

  function statusPill(status) {
    const normalized = String(status || 'Open').toLowerCase().replace(/\s+/g, '-');
    return `<span class="status-pill ${normalized}">${escapeHtml(status || 'Open')}</span>`;
  }

  function sortByDate(records, field = 'date') {
    return [...records].sort((a, b) => new Date(a[field] || 0) - new Date(b[field] || 0));
  }

  function cacheDashboardData(data) {
    writeStore(STORAGE.eventsCache, {
      savedAt: new Date().toISOString(),
      roles: ROLE_CATALOG,
      events: data.events || [],
      finance: data.finance || [],
      sources: data.sources || []
    });
  }

  function seedTasks() {
    return OFFICER_ROLES.flatMap(role => ([
      {
        id: uid('task'),
        role: role.id,
        title: `${role.label} kickoff checklist`,
        goal: 'Set first monthly priorities and log progress.',
        status: 'Open',
        updatedAt: todayIso()
      }
    ]));
  }

  function seedOfficerGoals() {
    return OFFICER_ROLES.reduce((goals, role) => {
      goals[role.id] = {
        target: `${role.label} monthly execution goal`,
        owner: role.label,
        updatedAt: todayIso()
      };
      return goals;
    }, {});
  }

  function seedAwards() {
    return [
      {
        id: uid('award'),
        name: 'Vernon Payne Award',
        requirements: 'Track membership, service, participation, reports, and submission evidence.',
        deadline: '2026-12-15',
        progress: 35,
        status: 'In progress'
      },
      {
        id: uid('award'),
        name: 'Champion Chapter',
        requirements: 'Log monthly activities, member engagement, service, leadership development, and reports.',
        deadline: '2027-02-01',
        progress: 25,
        status: 'In progress'
      }
    ];
  }

  function seedSocialChapters() {
    return [
      { id: uid('chapter'), name: 'Tompkins FBLA', city: 'Katy', status: 'Not contacted', notes: 'Strong nearby collaboration lead.' },
      { id: uid('chapter'), name: 'Seven Lakes FBLA', city: 'Katy', status: 'Not contacted', notes: 'Good fit for joint socials or workshops.' },
      { id: uid('chapter'), name: 'Taylor FBLA', city: 'Katy', status: 'Not contacted', notes: 'Potential shared service-social event.' },
      { id: uid('chapter'), name: 'Katy High School FBLA', city: 'Katy', status: 'Not contacted', notes: 'Use for rotating monthly outreach.' },
      { id: uid('chapter'), name: 'Houston-area FBLA Chapter', city: 'Houston', status: 'Not contacted', notes: 'Placeholder for manual replacement.' }
    ];
  }

  function ensureInitialStores() {
    ensureStore(STORAGE.tasks, seedTasks());
    ensureStore(STORAGE.approvals, []);
    ensureStore(STORAGE.advisorFinance, []);
    ensureStore(STORAGE.officerGoals, seedOfficerGoals());
    ensureStore(STORAGE.agendas, []);
    ensureStore(STORAGE.yearPlan, []);
    ensureStore(STORAGE.mentorship, []);
    ensureStore(STORAGE.awards, seedAwards());
    ensureStore(STORAGE.historianStats, {
      membersRecruited: 0,
      competitiveParticipants: 0,
      awardsWon: 0,
      manualServiceHours: 0,
      updatedAt: todayIso()
    });
    ensureStore(STORAGE.birthdays, []);
    ensureStore(STORAGE.prTasks, []);
    ensureStore(STORAGE.articles, []);
    ensureStore(STORAGE.minutes, []);
    ensureStore(STORAGE.socialChapters, seedSocialChapters());
    ensureStore(STORAGE.aiRuns, {});
    ensureStore(STORAGE.fundraising, []);
    ensureStore(STORAGE.historianRelay, { amount: 0, relayedAt: '', source: '' });
    ensureStore(STORAGE.beacons, []);
    ensureStore(STORAGE.availability, []);
    ensureStore(STORAGE.scans, []);
  }

  function getAllFinanceRows() {
    const manualFinance = readStore('fbla-finance-manual-rows-v1', []);
    const advisorRows = readStore(STORAGE.advisorFinance, []).map(row => ({
      'Event Name': row.title || row.category || 'Advisor transaction',
      Date: row.date,
      Category: row.category,
      FundingSource: row.source,
      TotalCost: Number(row.amount) || 0,
      CoveredAmount: row.type === 'Expense' ? 0 : Number(row.amount) || 0,
      NetCost: row.type === 'Expense' ? Number(row.amount) || 0 : 0,
      MemberCount: 0,
      LinkedEventType: row.category,
      _sourceYearKey: 'manual',
      _sourceLabel: 'Manual',
      _sortDate: row.date ? new Date(row.date).getTime() : Date.now(),
      _eventKey: `advisor|||${row.id}`,
      _eventLabel: row.title || row.category || 'Advisor transaction'
    }));
    return [...(state.data.finance || []), ...manualFinance, ...advisorRows];
  }

  function buildNotificationSummary(view) {
    const approvals = readStore(STORAGE.approvals, []);
    const beacons = readStore(STORAGE.beacons, []);
    const pendingApprovals = approvals.filter(item => item.status === 'Pending').length;
    const myApprovalUpdates = approvals.filter(item => item.requesterEmail === state.user.email && item.status !== 'Pending').length;
    const activeBeacons = beacons.filter(item => item.active && !item.claimedBy).length;
    const notices = [];

    if (view === 'advisor' && pendingApprovals) notices.push(`${pendingApprovals} advisor approval request${pendingApprovals === 1 ? '' : 's'} pending`);
    if (view !== 'advisor' && myApprovalUpdates) notices.push(`${myApprovalUpdates} approval decision${myApprovalUpdates === 1 ? '' : 's'} on your requests`);
    if (view === 'freshman_ambassador' && activeBeacons) notices.push(`${activeBeacons} active F.A. beacon${activeBeacons === 1 ? '' : 's'}`);
    return notices;
  }

  function renderWorkspaceShell() {
    const activeMeta = ROLE_LOOKUP[state.activeView];
    const userRole = roleLabel(state.user.role);
    const testing = state.user.canSwitchViews && state.activeView !== state.user.role;

    document.getElementById('workspaceKicker').textContent = testing ? 'Testing Role View' : 'Role Workspace';
    document.getElementById('workspaceTitle').textContent = `${activeMeta.label} Workspace`;
    document.getElementById('workspaceSubtitle').textContent = testing
      ? `Signed in as ${state.user.name} (${userRole}) while previewing the ${activeMeta.label} screen.`
      : `Signed in as ${state.user.name}. This screen is routed from the email mapping in auth.js.`;
    document.getElementById('workspaceStatus').textContent = `${state.data.events.length} events, ${getAllFinanceRows().length} finance rows, and local JSON storage ready.`;
    document.getElementById('currentUserBox').textContent = `${state.user.email} | ${userRole}`;

    renderViewSwitcher();
    renderNotices();
    renderTabs();
  }

  function renderViewSwitcher() {
    const group = document.getElementById('viewSwitcherGroup');
    const select = document.getElementById('viewSwitcher');
    if (!state.user.canSwitchViews) {
      group.style.display = 'none';
      return;
    }

    group.style.display = 'flex';
    select.innerHTML = ROLE_CATALOG.map(role => `<option value="${role.id}">${role.label}</option>`).join('');
    select.value = state.activeView;
  }

  function renderNotices() {
    const notices = buildNotificationSummary(state.activeView);
    document.getElementById('workspaceNotices').innerHTML = notices.length
      ? notices.map(item => `<div class="notice-card">${escapeHtml(item)}</div>`).join('')
      : '<div class="notice-card muted">No urgent role notifications.</div>';
  }

  function tabDefinitions() {
    const common = [
      { id: 'executive-dashboard', label: 'Executive Dashboard', render: () => renderPortalTab('Executive Dashboard', 'start.html', 'Chapter pulse, forecasts, risk alerts, goals, and event library.') },
      { id: 'intelligence-lab', label: 'Intelligence Lab', render: () => renderPortalTab('Intelligence Lab', 'charts.html', 'Scenario testing, A/B comparisons, timing intelligence, and clusters.') },
      { id: 'strategy-takeaways', label: 'Strategy & Takeaways', render: () => renderPortalTab('Strategy & Takeaways', 'strategy.html', 'Leadership interpretation and next-step planning for officers.') },
      { id: 'executive-reports', label: 'Executive Reports', render: () => renderPortalTab('Executive Reports', 'executive-reports.html', 'Exportable executive reports and Local Chapter Business Report support.') }
    ];

    if (state.activeView === 'advisor') {
      return [
        ...common,
        { id: 'deadline-risk', label: 'Deadline Risk Center', render: renderDeadlineRiskCenter },
        { id: 'approval-center', label: 'Advisor Approval Center', render: renderAdvisorApprovalCenter },
        { id: 'financial-oversight', label: 'Financial Oversight Portal', render: renderAdvisorFinancePortal }
      ];
    }

    const sharedOfficer = [
      { id: 'advisor-request', label: 'Advisor Approval Request', render: renderAdvisorRequestTab },
      { id: 'fa-beacon', label: 'F.A. Beacon', render: renderOfficerBeaconTab },
      { id: 'task-log', label: 'My Task Log', render: renderTaskLog }
    ];

    const roleSpecific = {
      president: [
        { id: 'officer-progress', label: 'Officer Progress Tracking', render: renderPresidentProgress },
        { id: 'agenda-suggestions', label: 'Officer Meeting Agenda Suggestions', render: renderAgendaSuggestions },
        { id: 'year-plan', label: 'Upcoming Year Plan', render: renderYearPlan }
      ],
      executive_vp: [
        { id: 'fa-mentorship', label: 'F.A. Mentorship Tracking', render: renderMentorshipDashboard },
        { id: 'award-tracking', label: 'Award Completion Tracking', render: renderAwardTracking }
      ],
      community_service: [
        { id: 'service-engine', label: 'Community Service Engine', render: () => renderMonthlyAiEngine('service') }
      ],
      historian: [
        { id: 'instagram-updates', label: 'Instagram Updation', render: renderInstagramUpdates },
        { id: 'achievement-counter', label: 'Scrapbook Achievement Counter', render: renderAchievementCounter },
        { id: 'timeline-generation', label: 'Timeline Generation', render: renderTimelineGeneration }
      ],
      membership: [
        { id: 'birthday-calendar', label: 'Member Birthday Calendar', render: renderBirthdayCalendar }
      ],
      public_relations: [
        { id: 'pr-task-tracking', label: 'Task Tracking System', render: renderPublicRelationsTasks }
      ],
      reporter: [
        { id: 'article-tracking', label: 'Article Tracking System', render: renderArticleTracking }
      ],
      secretary: [
        { id: 'meeting-records', label: 'Meeting Minutes and Records', render: renderMeetingRecords }
      ],
      socials: [
        { id: 'social-planning', label: 'Social Planning Suggestions', render: () => renderMonthlyAiEngine('socials') },
        { id: 'cross-chapter', label: 'Cross Chapter Collaboration', render: renderCrossChapterCollaboration }
      ],
      treasurer: [
        { id: 'finance-dashboard', label: 'Finance Dashboard', render: renderTreasurerFinanceDashboard },
        { id: 'fundraising-report', label: 'Chapter Fundraising Report', render: renderFundraisingReport }
      ],
      freshman_ambassador: [
        { id: 'fa-responsibilities', label: 'F.A. Responsibilities', render: renderFreshmanResponsibilities },
        { id: 'fa-availability', label: 'F.A. Availability System', render: renderFreshmanAvailability },
        { id: 'fa-mentorship-checkin', label: 'Mentorship Check-In', render: renderFreshmanMentorshipCheckin }
      ]
    };

    return [...common, ...sharedOfficer, ...(roleSpecific[state.activeView] || [])];
  }

  function renderTabs() {
    const tabs = tabDefinitions();
    if (!tabs.some(tab => tab.id === state.activeTab)) {
      state.activeTab = tabs[0].id;
    }

    document.getElementById('roleTabs').innerHTML = tabs.map(tab => `
      <button class="role-tab-btn ${tab.id === state.activeTab ? 'active' : ''}" type="button" data-tab="${tab.id}">${escapeHtml(tab.label)}</button>
    `).join('');
    renderActiveTab();
  }

  function renderActiveTab() {
    const tab = tabDefinitions().find(item => item.id === state.activeTab);
    const panel = document.getElementById('workspacePanel');
    panel.innerHTML = tab ? tab.render() : '<div class="panel"><p>Tab not found.</p></div>';
  }

  function renderPortalTab(title, href, description) {
    return `
      <div class="panel">
        <div class="section-head">
          <h2>${escapeHtml(title)}</h2>
          <p>${escapeHtml(description)}</p>
        </div>
        <div class="cards-grid">
          ${card('Status', 'Ready', 'This shared dashboard tab is available to every approved advisor and officer.', 'metric-positive')}
          ${card('Storage', 'Local JSON', 'Your role data is stored in localStorage alongside this dashboard.')}
          ${card('Access', roleLabel(state.activeView), 'The current routed role controls the rest of this workspace.')}
        </div>
        <div class="officer-link-row">
          <a class="officer-link" href="${href}">Open ${escapeHtml(title)}</a>
        </div>
      </div>
    `;
  }

  function deadlineItems() {
    const now = new Date();
    const year = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() + 1;
    const raw = [
      ['Membership dues', `${year}-09-20`, 'Membership Officer', 'Member eligibility, dues, and roster confirmation.'],
      ['Area 5 award submissions', `${year}-12-10`, 'Executive VP', 'Awards evidence, forms, and officer sign-off.'],
      ['Conference registration', `${year}-01-20`, 'Treasurer', 'Registration counts, fees, and member confirmations.'],
      ['State conference deadlines', `${year}-03-01`, 'President', 'Final registration, travel, competition, and advisor approvals.'],
      ['Local Chapter Business Report draft', `${year}-02-15`, 'Reporter', 'Narrative, finance, service, membership, and media evidence.'],
      ['Scrapbook state submission package', `${year}-03-05`, 'Historian', 'Timeline, photos, achievements, and proof materials.']
    ];
    return raw.map(([title, date, owner, detail]) => {
      const days = Math.ceil((new Date(date).getTime() - now.getTime()) / 86400000);
      const level = days < 0 || days <= 14 ? 'high' : days <= 45 ? 'medium' : 'low';
      const label = days < 0 ? `${Math.abs(days)} days overdue` : `${days} days left`;
      return { title, date, owner, detail, days, level, label };
    });
  }

  function renderDeadlineRiskCenter() {
    const items = deadlineItems();
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Deadline Risk Center</h2>
          <p>Advisor-level color-coded watchlist for dues, awards, conferences, and state evidence.</p>
        </div>
        <div class="alert-grid">
          ${items.map(item => `
            <div class="alert-card ${item.level}">
              <div class="section-label">${escapeHtml(item.owner)} | ${escapeHtml(item.date)}</div>
              <h3>${escapeHtml(item.title)}</h3>
              <p>${escapeHtml(item.detail)}</p>
              ${statusPill(item.label)}
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderAdvisorApprovalCenter() {
    const approvals = readStore(STORAGE.approvals, []);
    const rows = approvals.length ? approvals.slice().reverse().map(item => `
      <tr>
        <td>${escapeHtml(item.title)}<div class="small-note">${escapeHtml(item.requesterName)} | ${escapeHtml(roleLabel(item.requesterRole))}</div></td>
        <td>${escapeHtml(item.type)}</td>
        <td>${statusPill(item.status)}</td>
        <td>${escapeHtml(item.submittedAt)}</td>
        <td>
          <input data-response-for="${item.id}" placeholder="Advisor note" value="${escapeHtml(item.advisorNote || '')}">
          <div class="officer-link-row">
            <button class="action" type="button" data-action="approval-decision" data-id="${item.id}" data-status="Approved">Approve</button>
            <button class="remove-line-btn" type="button" data-action="approval-decision" data-id="${item.id}" data-status="Denied">Deny</button>
          </div>
        </td>
      </tr>
    `).join('') : '<tr><td colspan="5">No advisor approval requests yet.</td></tr>';

    return `
      <div class="panel">
        <div class="section-head">
          <h2>Advisor Approval Center</h2>
          <p>Approve or deny officer requests stored locally. Officers see the decision when they return to their request tab.</p>
        </div>
        <div class="table-shell role-table">
          <table>
            <thead><tr><th>Request</th><th>Type</th><th>Status</th><th>Submitted</th><th>Decision</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderAdvisorFinancePortal() {
    const rows = getAllFinanceRows();
    const advisorRows = readStore(STORAGE.advisorFinance, []);
    const summary = FBLA.summarizeFinance(rows);
    const fundraiserRevenue = advisorRows.filter(row => row.category === 'Fundraiser Revenue').reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const sponsorshipIncome = advisorRows.filter(row => row.category === 'Sponsorship Income').reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const conferenceExpenses = advisorRows.filter(row => row.category === 'Conference Expense').reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const reimbursementPending = advisorRows.filter(row => row.reimbursement === 'Pending').reduce((sum, row) => sum + Number(row.amount || 0), 0);

    return `
      <div class="panel">
        <div class="section-head">
          <h2>Financial Oversight Portal</h2>
          <p>Advisor view across all transactions, fundraiser revenue, sponsorship income, conference expenses, and reimbursements.</p>
        </div>
        <div class="metrics-grid">
          ${card('All Transactions', String(rows.length), `${money(summary.totalNetCost)} net chapter exposure`)}
          ${card('Fundraiser Revenue', money(fundraiserRevenue), 'Manual advisor income rows')}
          ${card('Sponsorship Income', money(sponsorshipIncome), 'Manual sponsorship rows')}
          ${card('Conference Expenses', money(conferenceExpenses), 'Manual conference cost rows')}
          ${card('Budget Utilization', `${summary.totalGrossCost ? Math.min(100, Math.round((summary.totalNetCost / Math.max(summary.totalGrossCost, 1)) * 100)) : 0}%`, 'Net exposure as a share of gross activity')}
          ${card('Reimbursement Pending', money(reimbursementPending), 'Rows marked pending reimbursement')}
        </div>
        <form class="role-form" data-form="advisorFinance">
          <div class="feature-grid">
            <div class="filter-group"><label>Date</label><input name="date" type="date" value="${todayIso()}" required></div>
            <div class="filter-group"><label>Title</label><input name="title" placeholder="Transaction title" required></div>
            <div class="filter-group"><label>Category</label><select name="category"><option>Fundraiser Revenue</option><option>Sponsorship Income</option><option>Conference Expense</option><option>Reimbursement</option><option>General Expense</option></select></div>
            <div class="filter-group"><label>Type</label><select name="type"><option>Income</option><option>Expense</option></select></div>
            <div class="filter-group"><label>Amount</label><input name="amount" type="number" min="0" step="0.01" required></div>
            <div class="filter-group"><label>Reimbursement</label><select name="reimbursement"><option>N/A</option><option>Pending</option><option>Paid</option></select></div>
          </div>
          <div class="filter-group"><label>Notes</label><textarea name="notes" rows="3" placeholder="Manual advisor note"></textarea></div>
          <div class="officer-link-row">
            <button class="action" type="submit">Save Transaction</button>
            <button class="theme-toggle" type="button" data-action="export-advisor-finance">Export Report CSV</button>
          </div>
        </form>
      </div>
    `;
  }

  function renderAdvisorRequestTab() {
    const requests = readStore(STORAGE.approvals, []).filter(item => item.requesterEmail === state.user.email || item.requesterRole === state.activeView);
    const rows = requests.length ? requests.slice().reverse().map(item => `
      <tr>
        <td>${escapeHtml(item.title)}<div class="small-note">${escapeHtml(item.details)}</div></td>
        <td>${escapeHtml(item.type)}</td>
        <td>${statusPill(item.status)}</td>
        <td>${escapeHtml(item.advisorNote || 'No advisor note yet')}</td>
      </tr>
    `).join('') : '<tr><td colspan="4">No requests submitted from this role yet.</td></tr>';

    return `
      <div class="panel">
        <div class="section-head">
          <h2>Advisor Approval Request</h2>
          <p>Submit a local request for the advisor. A Google Form link can be pasted into ADVISOR_APPROVAL_FORM_URL in role-workspace.js later.</p>
        </div>
        <div class="officer-link-row">
          <button class="action" type="button" data-action="open-google-form">Open Advisor Google Form</button>
        </div>
        <form class="role-form" data-form="advisorRequest" id="advisorRequestForm">
          <div class="feature-grid">
            <div class="filter-group"><label>Request Title</label><input id="requestTitle" name="title" placeholder="Example: Approve service partner outreach" required></div>
            <div class="filter-group"><label>Request Type</label><select name="type"><option>Event Approval</option><option>Budget Approval</option><option>Communication Approval</option><option>Travel Approval</option><option>Other</option></select></div>
            <div class="filter-group"><label>Estimated Amount</label><input name="amount" type="number" min="0" step="0.01" placeholder="Optional"></div>
            <div class="filter-group"><label>Needed By</label><input name="neededBy" type="date"></div>
          </div>
          <div class="filter-group"><label>Details</label><textarea name="details" rows="4" placeholder="Type the request details the advisor needs to approve or deny." required></textarea></div>
          <button class="action" type="submit">Submit Advisor Request</button>
        </form>
        <div class="table-shell role-table">
          <table>
            <thead><tr><th>Request</th><th>Type</th><th>Status</th><th>Advisor Note</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderOfficerBeaconTab() {
    const beacons = readStore(STORAGE.beacons, []).filter(item => item.officerRole === state.activeView || item.officerEmail === state.user.email);
    const rows = beacons.length ? beacons.slice().reverse().map(item => `
      <tr>
        <td>${escapeHtml(item.title)}<div class="small-note">${escapeHtml(item.details)}</div></td>
        <td>${escapeHtml(item.urgency)}</td>
        <td>${item.active ? statusPill(item.claimedBy ? `Claimed by ${item.claimedBy}` : 'Active') : statusPill('Closed')}</td>
        <td><button class="remove-line-btn" type="button" data-action="beacon-close" data-id="${item.id}">Close</button></td>
      </tr>
    `).join('') : '<tr><td colspan="4">No F.A. beacons from this role yet.</td></tr>';

    return `
      <div class="panel">
        <div class="section-head">
          <h2>F.A. Beacon</h2>
          <p>Turn on a help beacon so Freshman Ambassadors see it when they log into their workspace.</p>
        </div>
        <form class="role-form" data-form="beacon">
          <div class="feature-grid">
            <div class="filter-group"><label>Need</label><input name="title" placeholder="Example: Need two F.A.s for QR check-in" required></div>
            <div class="filter-group"><label>Urgency</label><select name="urgency"><option>Today</option><option>This week</option><option>Before next event</option></select></div>
            <div class="filter-group"><label>Contact Method</label><input name="contact" placeholder="Phone, GroupMe, email, room number" required></div>
          </div>
          <div class="filter-group"><label>Details</label><textarea name="details" rows="3" placeholder="What should the F.A. do?"></textarea></div>
          <button class="action" type="submit">Turn On Beacon</button>
        </form>
        <div class="table-shell role-table">
          <table>
            <thead><tr><th>Beacon</th><th>Urgency</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderTaskLog() {
    const tasks = readStore(STORAGE.tasks, []).filter(task => task.role === state.activeView);
    const completed = tasks.filter(task => task.status === 'Complete').length;
    return `
      <div class="panel">
        <div class="section-head">
          <h2>My Task Log</h2>
          <p>Officer updates here feed the President's progress dashboard.</p>
        </div>
        <div class="metrics-grid">
          ${card('Logged Tasks', String(tasks.length), 'Role-owned task records')}
          ${card('Completed', String(completed), `${tasks.length ? Math.round((completed / tasks.length) * 100) : 0}% completion`, completed ? 'metric-positive' : '')}
        </div>
        <form class="role-form" data-form="task">
          <div class="feature-grid">
            <div class="filter-group"><label>Task</label><input name="title" placeholder="Task title" required></div>
            <div class="filter-group"><label>Goal Area</label><input name="goal" placeholder="Recruiting, service, finance, etc."></div>
            <div class="filter-group"><label>Status</label><select name="status"><option>Open</option><option>In Progress</option><option>Complete</option></select></div>
          </div>
          <button class="action" type="submit">Save Task</button>
        </form>
        <div class="cards-grid">
          ${tasks.slice().reverse().map(task => `
            <div class="insight-card">
              <div class="section-label">${escapeHtml(task.goal || roleLabel(task.role))}</div>
              <h3>${escapeHtml(task.title)}</h3>
              <p>${statusPill(task.status)} <span class="small-note">Updated ${escapeHtml(task.updatedAt)}</span></p>
              <div class="officer-link-row">
                <button class="theme-toggle" type="button" data-action="task-status" data-id="${task.id}" data-status="In Progress">In Progress</button>
                <button class="action" type="button" data-action="task-status" data-id="${task.id}" data-status="Complete">Complete</button>
              </div>
            </div>
          `).join('') || '<div class="insight-card"><div class="section-label">No tasks</div><p>Add the first task for this role.</p></div>'}
        </div>
      </div>
    `;
  }

  function renderPresidentProgress() {
    const tasks = readStore(STORAGE.tasks, []);
    const beacons = readStore(STORAGE.beacons, []);
    const goals = readStore(STORAGE.officerGoals, {});
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Officer Progress Tracking Dashboard</h2>
          <p>Pulls from each officer's task log, goals, and active F.A. support beacons.</p>
        </div>
        <div class="officer-progress-grid">
          ${OFFICER_ROLES.filter(role => role.id !== 'freshman_ambassador').map(role => {
            const roleTasks = tasks.filter(task => task.role === role.id);
            const complete = roleTasks.filter(task => task.status === 'Complete').length;
            const percent = roleTasks.length ? Math.round((complete / roleTasks.length) * 100) : 0;
            const activeBeaconCount = beacons.filter(item => item.officerRole === role.id && item.active).length;
            return `
              <div class="goal-card">
                <div class="section-label">${escapeHtml(role.label)}</div>
                <div class="metric-value">${percent}%</div>
                <div class="goal-progress"><span style="width:${percent}%"></span></div>
                <p>${escapeHtml(goals[role.id]?.target || 'No goal set yet.')}</p>
                <div class="small-note">${complete}/${roleTasks.length} tasks complete | ${activeBeaconCount} active beacon${activeBeaconCount === 1 ? '' : 's'}</div>
              </div>
            `;
          }).join('')}
        </div>
        <form class="role-form" data-form="officerGoal">
          <div class="feature-grid">
            <div class="filter-group"><label>Officer</label><select name="role">${OFFICER_ROLES.map(role => `<option value="${role.id}">${role.label}</option>`).join('')}</select></div>
            <div class="filter-group"><label>Key Goal</label><input name="target" placeholder="Set or update an officer goal" required></div>
          </div>
          <button class="action" type="submit">Update Goal</button>
        </form>
      </div>
    `;
  }

  function upcomingEvents(limit = 6) {
    const events = state.data.events || [];
    const now = Date.now();
    const future = events.filter(event => event._sortDate && event._sortDate >= now).sort((a, b) => a._sortDate - b._sortDate);
    const source = future.length ? future : [...events].sort((a, b) => b._sortDate - a._sortDate);
    return source.slice(0, limit);
  }

  function renderAgendaSuggestions() {
    const events = upcomingEvents(5);
    const agendas = readStore(STORAGE.agendas, []);
    const suggestionItems = events.map(event => `Discuss ${event['Event Name']} logistics, promotion, staffing, and success metrics.`);
    if (!suggestionItems.length) suggestionItems.push('Review monthly officer task progress and upcoming deadlines.');

    return `
      <div class="panel">
        <div class="section-head">
          <h2>Officer Meeting Agenda Creation Suggestions</h2>
          <p>Agenda prompts based on upcoming or recent event timing.</p>
        </div>
        <div class="cards-grid">
          ${suggestionItems.map(item => `<div class="insight-card"><div class="section-label">Suggested Agenda Item</div><p>${escapeHtml(item)}</p></div>`).join('')}
        </div>
        <form class="role-form" data-form="agenda">
          <div class="feature-grid">
            <div class="filter-group"><label>Meeting Date</label><input name="date" type="date" value="${todayIso()}" required></div>
            <div class="filter-group"><label>Meeting Focus</label><input name="title" placeholder="Monday officer meeting" required></div>
          </div>
          <div class="filter-group"><label>Agenda Notes</label><textarea name="notes" rows="5">${escapeHtml(suggestionItems.join('\n'))}</textarea></div>
          <button class="action" type="submit">Save Agenda</button>
        </form>
        <div class="cards-grid">
          ${agendas.slice().reverse().slice(0, 4).map(item => `<div class="insight-card"><div class="section-label">${escapeHtml(item.date)}</div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.notes)}</p></div>`).join('')}
        </div>
      </div>
    `;
  }

  function renderYearPlan() {
    const goals = readStore(STORAGE.yearPlan, []);
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Upcoming Year Plan Logging and Goals</h2>
          <p>President-owned planning log for next-year chapter direction.</p>
        </div>
        <form class="role-form" data-form="yearPlan">
          <div class="feature-grid">
            <div class="filter-group"><label>Goal Title</label><input name="title" placeholder="Example: Increase active membership by 20%" required></div>
            <div class="filter-group"><label>Target Date</label><input name="date" type="date"></div>
            <div class="filter-group"><label>Status</label><select name="status"><option>Planned</option><option>In Progress</option><option>Complete</option></select></div>
          </div>
          <div class="filter-group"><label>Plan Notes</label><textarea name="notes" rows="3"></textarea></div>
          <button class="action" type="submit">Save Year Goal</button>
        </form>
        <div class="cards-grid">
          ${goals.map(item => `<div class="goal-card"><div class="section-label">${escapeHtml(item.date || 'No date')}</div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.notes || '')}</p>${statusPill(item.status)}</div>`).join('') || '<div class="insight-card"><div class="section-label">No plan items</div><p>Add your first next-year goal.</p></div>'}
        </div>
      </div>
    `;
  }

  function renderMentorshipDashboard() {
    const assignments = readStore(STORAGE.mentorship, []);
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Freshman Ambassador Activity / Mentorship Tracking</h2>
          <p>Executive VP view of which F.A.s are being mentored by which officers each week.</p>
        </div>
        <form class="role-form" data-form="mentorship">
          <div class="feature-grid">
            <div class="filter-group"><label>Freshman Ambassador</label><input name="freshman" placeholder="Name" required></div>
            <div class="filter-group"><label>Mentoring Officer</label><select name="officer">${OFFICER_ROLES.filter(role => role.id !== 'freshman_ambassador').map(role => `<option>${role.label}</option>`).join('')}</select></div>
            <div class="filter-group"><label>Week Of</label><input name="week" type="date" value="${todayIso()}" required></div>
            <div class="filter-group"><label>Status</label><select name="status"><option>Scheduled</option><option>Met</option><option>Needs follow-up</option></select></div>
          </div>
          <div class="filter-group"><label>Notes</label><textarea name="notes" rows="3"></textarea></div>
          <button class="action" type="submit">Save Mentorship Record</button>
        </form>
        <div class="table-shell role-table">
          <table>
            <thead><tr><th>F.A.</th><th>Officer</th><th>Week</th><th>Status</th></tr></thead>
            <tbody>${assignments.length ? assignments.slice().reverse().map(item => `<tr><td>${escapeHtml(item.freshman)}</td><td>${escapeHtml(item.officer)}</td><td>${escapeHtml(item.week)}</td><td>${statusPill(item.status)}</td></tr>`).join('') : '<tr><td colspan="4">No mentorship records yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderAwardTracking() {
    const awards = readStore(STORAGE.awards, []);
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Award Completion Tracking</h2>
          <p>Track requirements, deadlines, completion percentage, and submission readiness.</p>
        </div>
        <form class="role-form" data-form="award">
          <div class="feature-grid">
            <div class="filter-group"><label>Award</label><input name="name" placeholder="Award name" required></div>
            <div class="filter-group"><label>Deadline</label><input name="deadline" type="date"></div>
            <div class="filter-group"><label>Progress</label><input name="progress" type="number" min="0" max="100" value="0"></div>
            <div class="filter-group"><label>Status</label><select name="status"><option>In progress</option><option>Ready to submit</option><option>Submitted</option></select></div>
          </div>
          <div class="filter-group"><label>Requirements</label><textarea name="requirements" rows="3"></textarea></div>
          <button class="action" type="submit">Save Award</button>
        </form>
        <div class="cards-grid">
          ${awards.map(item => `
            <div class="goal-card">
              <div class="section-label">${escapeHtml(item.deadline || 'No deadline')}</div>
              <h3>${escapeHtml(item.name)}</h3>
              <div class="goal-progress"><span style="width:${Number(item.progress) || 0}%"></span></div>
              <p>${escapeHtml(item.requirements)}</p>
              ${statusPill(item.status)}
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderMonthlyAiEngine(kind) {
    const runs = readStore(STORAGE.aiRuns, {});
    const key = `${kind}-${monthKey()}`;
    const entry = runs[key] || { count: 0, outputs: [] };
    const prompt = kind === 'service' ? SERVICE_ENGINE_PROMPT : SOCIALS_ENGINE_PROMPT;
    const title = kind === 'service' ? 'Community Service Engine' : 'Social Planning Suggestions';
    const description = kind === 'service'
      ? 'Runs the monthly service planning prompt once by default, with a hard cap of 1-3 runs per month.'
      : 'Runs the monthly socials planning prompt once by default, with a hard cap of 1-3 runs per month.';

    return `
      <div class="panel">
        <div class="section-head">
          <h2>${title}</h2>
          <p>${description}</p>
        </div>
        <div class="metrics-grid">
          ${card('This Month Runs', String(entry.count), `Cap ${AI_DEFAULTS.maxMonthlyRuns} by default`)}
          ${card('Prompt Status', 'Ready', 'Prompt is stored directly in role-workspace.js')}
        </div>
        <form class="role-form" data-form="monthlyAi" data-kind="${kind}">
          <div class="feature-grid">
            <div class="filter-group"><label>API Key</label><input name="apiKey" type="password" placeholder="Paste API key here"></div>
            <div class="filter-group"><label>Model</label><input name="model" value="${AI_DEFAULTS.model}"></div>
            <div class="filter-group"><label>Endpoint</label><input name="endpoint" value="${AI_DEFAULTS.endpoint}"></div>
            <div class="filter-group"><label>Monthly Cap</label><input name="cap" type="number" min="1" max="3" value="${AI_DEFAULTS.maxMonthlyRuns}"></div>
          </div>
          <div class="filter-group"><label>Prompt Sent to AI</label><textarea name="prompt" rows="5">${escapeHtml(prompt)}</textarea></div>
          <button class="action" type="submit">Generate Monthly Suggestions</button>
        </form>
        <div class="cards-grid">
          ${entry.outputs.slice().reverse().map(output => `<div class="insight-card"><div class="section-label">${escapeHtml(output.createdAt)}</div><p>${escapeHtml(output.text)}</p></div>`).join('') || '<div class="insight-card"><div class="section-label">No monthly output yet</div><p>Paste an API key or run the local fallback generator to create the first monthly planning output.</p></div>'}
        </div>
      </div>
    `;
  }

  function renderInstagramUpdates() {
    const events = upcomingEvents(8);
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Instagram Updation</h2>
          <p>Reminder queue before important events.</p>
        </div>
        <div class="cards-grid">
          ${(events.length ? events : [{ 'Event Name': 'General Meeting', Date: 'Next meeting', 'Event Type': 'Promotion' }]).map(event => `
            <div class="insight-card">
              <div class="section-label">${escapeHtml(event.Date || 'Upcoming')}</div>
              <h3>${escapeHtml(event['Event Name'])}</h3>
              <p>Post reminder, story countdown, officer repost, and day-before attendance push.</p>
              <span class="badge">${escapeHtml(event['Event Type'] || 'Event')}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderAchievementCounter() {
    const stats = readStore(STORAGE.historianStats, {});
    const relay = readStore(STORAGE.historianRelay, { amount: 0 });
    const serviceEvents = (state.data.events || []).filter(event => /service|volunteer|community/i.test(`${event['Event Type']} ${event['Event Name']}`));
    const serviceHours = Number(stats.manualServiceHours || 0) || serviceEvents.reduce((sum, event) => sum + (Number(event.Attendance) || 0) * 2, 0);
    const values = [
      ['Members recruited this year', stats.membersRecruited || 0],
      ['Service hours', serviceHours],
      ['Funds raised', money(relay.amount || 0)],
      ['Competitive event participants', stats.competitiveParticipants || 0],
      ['Awards won at Area 5', stats.awardsWon || 0],
      ['Volunteer projects completed', serviceEvents.length]
    ];
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Achievement Counter for State Scrapbook</h2>
          <p>Combines manual counters, event CSV service data, and Treasurer fundraising relay output.</p>
        </div>
        <div class="metrics-grid">${values.map(item => card(item[0], String(item[1]), 'Scrapbook metric')).join('')}</div>
        <form class="role-form" data-form="historianStats">
          <div class="feature-grid">
            <div class="filter-group"><label>Members Recruited</label><input name="membersRecruited" type="number" min="0" value="${Number(stats.membersRecruited || 0)}"></div>
            <div class="filter-group"><label>Manual Service Hours</label><input name="manualServiceHours" type="number" min="0" value="${Number(stats.manualServiceHours || 0)}"></div>
            <div class="filter-group"><label>Competitive Participants</label><input name="competitiveParticipants" type="number" min="0" value="${Number(stats.competitiveParticipants || 0)}"></div>
            <div class="filter-group"><label>Awards Won</label><input name="awardsWon" type="number" min="0" value="${Number(stats.awardsWon || 0)}"></div>
          </div>
          <button class="action" type="submit">Save Counters</button>
        </form>
      </div>
    `;
  }

  function renderTimelineGeneration() {
    const events = [...(state.data.events || [])].sort((a, b) => a._sortDate - b._sortDate);
    const latestYear = events[events.length - 1]?._sourceYearKey;
    const timeline = events.filter(event => event._sourceYearKey === latestYear);
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Timeline Generation</h2>
          <p>Chronological scrapbook ordering based on the most recent event year in the CSV data.</p>
        </div>
        <div class="timeline-list">
          ${timeline.map(event => `<div class="timeline-item"><div class="section-label">${escapeHtml(event.Date)} | ${escapeHtml(event['Event Type'])}</div><h3>${escapeHtml(event['Event Name'])}</h3><p>Attendance ${escapeHtml(event.Attendance)} | Quality ${Number(event.QualityScore || 0).toFixed(1)}</p></div>`).join('') || '<div class="insight-card"><p>No timeline data loaded yet.</p></div>'}
        </div>
      </div>
    `;
  }

  function renderBirthdayCalendar() {
    const birthdays = sortByDate(readStore(STORAGE.birthdays, []), 'birthday');
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Calendar System with Member Birthdays</h2>
          <p>Manual entry and simple CSV paste for names and birthdays.</p>
        </div>
        <form class="role-form" data-form="birthday">
          <div class="feature-grid">
            <div class="filter-group"><label>Member Name</label><input name="name" required></div>
            <div class="filter-group"><label>Birthday</label><input name="birthday" type="date" required></div>
          </div>
          <button class="action" type="submit">Add Birthday</button>
        </form>
        <form class="role-form" data-form="birthdayCsv">
          <div class="filter-group"><label>CSV Paste: name,birthday</label><textarea name="csv" rows="4" placeholder="Jane Doe,2026-09-04"></textarea></div>
          <button class="theme-toggle" type="submit">Import Birthdays</button>
        </form>
        <div class="cards-grid">
          ${birthdays.map(item => `<div class="insight-card"><div class="section-label">${escapeHtml(item.birthday)}</div><h3>${escapeHtml(item.name)}</h3><p>Birthday reminder stored locally.</p></div>`).join('') || '<div class="insight-card"><p>No birthdays entered yet.</p></div>'}
        </div>
      </div>
    `;
  }

  function renderPublicRelationsTasks() {
    const tasks = readStore(STORAGE.prTasks, []);
    const events = upcomingEvents(4);
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Public Relations Task Tracking System</h2>
          <p>Log PR tasks and use event timing for task suggestions.</p>
        </div>
        <div class="cards-grid">
          ${events.map(event => `<div class="insight-card"><div class="section-label">Suggested from event timing</div><p>Create reminder graphics and thank-you copy for ${escapeHtml(event['Event Name'])}.</p></div>`).join('')}
        </div>
        <form class="role-form" data-form="prTask">
          <div class="feature-grid">
            <div class="filter-group"><label>Task</label><input name="title" required></div>
            <div class="filter-group"><label>Due Date</label><input name="due" type="date"></div>
            <div class="filter-group"><label>Status</label><select name="status"><option>Open</option><option>In Progress</option><option>Complete</option></select></div>
          </div>
          <button class="action" type="submit">Save PR Task</button>
        </form>
        <div class="cards-grid">${tasks.map(item => `<div class="goal-card"><div class="section-label">${escapeHtml(item.due || 'No due date')}</div><h3>${escapeHtml(item.title)}</h3>${statusPill(item.status)}</div>`).join('') || '<div class="insight-card"><p>No PR tasks yet.</p></div>'}</div>
      </div>
    `;
  }

  function renderArticleTracking() {
    const articles = readStore(STORAGE.articles, []);
    const outletScores = { Texan: 85, 'National publication': 100, 'Cougar News': 65, 'Local paper': 75, Magazine: 70, Website: 55, Other: 40 };
    const averageImpact = articles.length ? Math.round(articles.reduce((sum, item) => sum + Number(item.impact || 0), 0) / articles.length) : 0;
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Article Tracking System</h2>
          <p>Upcoming articles, completed articles, and publication impact score.</p>
        </div>
        <div class="metrics-grid">${card('Articles', String(articles.length), 'All reporter records')}${card('Average Impact', String(averageImpact), 'Based on outlet weight')}</div>
        <form class="role-form" data-form="article">
          <div class="feature-grid">
            <div class="filter-group"><label>Article</label><input name="title" required></div>
            <div class="filter-group"><label>Outlet</label><select name="outlet">${Object.keys(outletScores).map(outlet => `<option>${outlet}</option>`).join('')}</select></div>
            <div class="filter-group"><label>Status</label><select name="status"><option>Upcoming</option><option>Drafting</option><option>Published</option></select></div>
            <div class="filter-group"><label>Due Date</label><input name="due" type="date"></div>
          </div>
          <button class="action" type="submit">Save Article</button>
        </form>
        <div class="cards-grid">${articles.map(item => `<div class="goal-card"><div class="section-label">${escapeHtml(item.outlet)} | Impact ${escapeHtml(item.impact)}</div><h3>${escapeHtml(item.title)}</h3>${statusPill(item.status)}</div>`).join('') || '<div class="insight-card"><p>No articles logged yet.</p></div>'}</div>
      </div>
    `;
  }

  function renderMeetingRecords() {
    const minutes = readStore(STORAGE.minutes, []);
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Meeting Minute and Records</h2>
          <p>Tracking interface for meeting records, attendance, notes, and links.</p>
        </div>
        <form class="role-form" data-form="minutes">
          <div class="feature-grid">
            <div class="filter-group"><label>Date</label><input name="date" type="date" value="${todayIso()}" required></div>
            <div class="filter-group"><label>Meeting Title</label><input name="title" required></div>
            <div class="filter-group"><label>Attendance Count</label><input name="attendance" type="number" min="0"></div>
            <div class="filter-group"><label>Record Link</label><input name="link" placeholder="Optional Google Doc or Drive link"></div>
          </div>
          <div class="filter-group"><label>Minutes Summary</label><textarea name="summary" rows="4"></textarea></div>
          <button class="action" type="submit">Save Minutes</button>
        </form>
        <div class="table-shell role-table">
          <table>
            <thead><tr><th>Date</th><th>Meeting</th><th>Attendance</th><th>Summary</th></tr></thead>
            <tbody>${minutes.length ? minutes.slice().reverse().map(item => `<tr><td>${escapeHtml(item.date)}</td><td>${escapeHtml(item.title)}</td><td>${escapeHtml(item.attendance || 'N/A')}</td><td>${escapeHtml(item.summary || '')}</td></tr>`).join('') : '<tr><td colspan="4">No meeting records yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderCrossChapterCollaboration() {
    const chapters = readStore(STORAGE.socialChapters, []);
    const currentIndex = Number(localStorage.getItem('fbla-social-current-chapter-index') || 0) % Math.max(chapters.length, 1);
    const featured = chapters[currentIndex];
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Cross Chapter Collaboration</h2>
          <p>Monthly nearby-chapter queue. Generate the list once, then move down it as collaborations happen.</p>
        </div>
        ${featured ? `<div class="hero-card flat-card"><div class="section-label">This Month</div><h3>${escapeHtml(featured.name)}</h3><p>${escapeHtml(featured.city)} | ${escapeHtml(featured.notes)}</p>${statusPill(featured.status)}<div class="officer-link-row"><button class="action" type="button" data-action="social-next">Move to Next Chapter</button></div></div>` : ''}
        <div class="cards-grid">${chapters.map(item => `<div class="insight-card"><div class="section-label">${escapeHtml(item.city)}</div><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.notes)}</p>${statusPill(item.status)}</div>`).join('')}</div>
      </div>
    `;
  }

  function renderTreasurerFinanceDashboard() {
    const rows = getAllFinanceRows();
    const summary = FBLA.summarizeFinance(rows);
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Finance Dashboard</h2>
          <p>Summary bridge into the full Finance Tracker with CSV imports and live manual cost entry.</p>
        </div>
        <div class="metrics-grid">
          ${card('Net Chapter Exposure', money(summary.totalNetCost), `Gross ${money(summary.totalGrossCost)}`)}
          ${card('Covered Amount', money(summary.totalCoveredAmount), `${Math.round((summary.coveredShare || 0) * 100)}% covered share`)}
          ${card('Average Cost / Member', money(summary.avgNetCostPerMember), 'Uses attendance or entered member count')}
          ${card('Finance Rows', String(rows.length), 'CSV, treasurer manual, and advisor manual rows')}
        </div>
        <div class="officer-link-row"><a class="officer-link" href="finance.html">Open Full Finance Tracker</a></div>
      </div>
    `;
  }

  function renderFundraisingReport() {
    const rows = readStore(STORAGE.fundraising, []);
    const gross = rows.reduce((sum, row) => sum + Number(row.revenue || 0), 0);
    const costs = rows.reduce((sum, row) => sum + Number(row.cost || 0), 0);
    const net = gross - costs;
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Chapter Fundraising Report</h2>
          <p>Local Chapter Business Report fundraising tracker with PDF export and Historian relay.</p>
        </div>
        <div class="metrics-grid">
          ${card('Gross Raised', money(gross), 'All fundraising revenue')}
          ${card('Costs', money(costs), 'Campaign expenses')}
          ${card('Net Raised', money(net), 'Relay this value to Historian')}
        </div>
        <form class="role-form" data-form="fundraising">
          <div class="feature-grid">
            <div class="filter-group"><label>Date</label><input name="date" type="date" value="${todayIso()}" required></div>
            <div class="filter-group"><label>Campaign</label><input name="campaign" required></div>
            <div class="filter-group"><label>Revenue</label><input name="revenue" type="number" min="0" step="0.01" required></div>
            <div class="filter-group"><label>Cost</label><input name="cost" type="number" min="0" step="0.01" value="0"></div>
            <div class="filter-group"><label>Sponsor / Source</label><input name="source"></div>
          </div>
          <div class="filter-group"><label>Insights</label><textarea name="notes" rows="3" placeholder="Add report-ready fundraising insight."></textarea></div>
          <button class="action" type="submit">Save Fundraising Entry</button>
        </form>
        <div class="officer-link-row">
          <button class="action" type="button" data-action="relay-fundraising">Relay Net Raised to Historians</button>
          <button class="theme-toggle" type="button" data-action="export-fundraising-pdf">Export Fundraising PDF</button>
        </div>
        <div class="cards-grid">${rows.map(item => `<div class="insight-card"><div class="section-label">${escapeHtml(item.date)} | ${escapeHtml(item.source || 'Chapter')}</div><h3>${escapeHtml(item.campaign)}</h3><p>Revenue ${money(item.revenue)} | Cost ${money(item.cost)} | Net ${money(Number(item.revenue) - Number(item.cost))}</p><p>${escapeHtml(item.notes || '')}</p></div>`).join('') || '<div class="insight-card"><p>No fundraising rows yet.</p></div>'}</div>
      </div>
    `;
  }

  function hardCodedPromotedEvents() {
    const now = new Date();
    const year = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() + 1;
    return [
      { name: 'FBLA Fall Kickoff', date: `${year}-09-05`, task: 'Contact members and prepare QR check-in.' },
      { name: 'Area 5 Competitive Events Prep', date: `${year}-11-10`, task: 'Remind competitors and confirm materials.' },
      { name: 'FBLA Week Promotion', date: `${year}-02-08`, task: 'Help officers promote daily activities.' },
      { name: 'State Conference Departure', date: `${year}-03-20`, task: 'Confirm member readiness and scanning flow.' }
    ];
  }

  function renderFreshmanResponsibilities() {
    const events = hardCodedPromotedEvents().map(item => {
      const days = Math.ceil((new Date(item.date).getTime() - Date.now()) / 86400000);
      return { ...item, days };
    }).sort((a, b) => a.days - b.days);
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Freshman Ambassador Responsibilities</h2>
          <p>Officer support, member contact, QR scanning, and event reminders.</p>
        </div>
        <div class="cards-grid">
          <div class="insight-card"><div class="section-label">Responsibility</div><p>Assist officers with their responsibilities.</p></div>
          <div class="insight-card"><div class="section-label">Responsibility</div><p>Contact members before promoted events.</p></div>
          <div class="insight-card"><div class="section-label">Responsibility</div><p>Scan QR codes before members leave events.</p></div>
        </div>
        <h3>Event Reminder Queue</h3>
        <div class="cards-grid">
          ${events.map(item => `<div class="alert-card ${item.days <= 3 ? 'high' : item.days <= 14 ? 'medium' : 'low'}"><div class="section-label">${escapeHtml(item.date)} | ${item.days} days</div><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.task)}</p></div>`).join('')}
        </div>
        <form class="role-form" data-form="qrScan">
          <div class="feature-grid">
            <div class="filter-group"><label>Event</label><input name="event" required></div>
            <div class="filter-group"><label>Member Name / ID</label><input name="member" required></div>
          </div>
          <button class="action" type="submit">Log QR Scan</button>
        </form>
      </div>
    `;
  }

  function renderFreshmanAvailability() {
    const beacons = readStore(STORAGE.beacons, []).filter(item => item.active);
    const availability = readStore(STORAGE.availability, []).filter(item => item.email === state.user.email).slice(-1)[0];
    return `
      <div class="panel">
        <div class="section-head">
          <h2>F.A. Availability System</h2>
          <p>Set availability and claim active officer beacons.</p>
        </div>
        <form class="role-form" data-form="availability">
          <div class="feature-grid">
            <div class="filter-group"><label>Status</label><select name="status"><option>Available</option><option>Busy</option><option>Available after school</option></select></div>
            <div class="filter-group"><label>Best Contact</label><input name="contact" value="${escapeHtml(availability?.contact || '')}" placeholder="Phone, GroupMe, email"></div>
            <div class="filter-group"><label>Available Until</label><input name="until" type="datetime-local"></div>
          </div>
          <button class="action" type="submit">Save Availability</button>
        </form>
        <div class="cards-grid">
          ${beacons.map(item => `<div class="alert-card ${item.claimedBy ? 'medium' : 'high'}"><div class="section-label">${escapeHtml(roleLabel(item.officerRole))} | ${escapeHtml(item.urgency)}</div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.details || '')}</p><p class="small-note">Contact: ${escapeHtml(item.contact)}</p>${item.claimedBy ? statusPill(`Claimed by ${item.claimedBy}`) : `<button class="action" type="button" data-action="beacon-claim" data-id="${item.id}">Claim Beacon</button>`}</div>`).join('') || '<div class="insight-card"><p>No active F.A. beacons right now.</p></div>'}
        </div>
      </div>
    `;
  }

  function renderFreshmanMentorshipCheckin() {
    const assignments = readStore(STORAGE.mentorship, []).filter(item => item.freshmanEmail === state.user.email || item.freshman === state.user.name);
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Mentorship Check-In</h2>
          <p>Freshman Ambassadors can record which officer mentored them this week.</p>
        </div>
        <form class="role-form" data-form="mentorshipCheckin">
          <div class="feature-grid">
            <div class="filter-group"><label>Your Name</label><input name="freshman" value="${escapeHtml(state.user.name)}" required></div>
            <div class="filter-group"><label>Mentoring Officer</label><select name="officer">${OFFICER_ROLES.filter(role => role.id !== 'freshman_ambassador').map(role => `<option>${role.label}</option>`).join('')}</select></div>
            <div class="filter-group"><label>Week Of</label><input name="week" type="date" value="${todayIso()}" required></div>
            <div class="filter-group"><label>Status</label><select name="status"><option>Met</option><option>Scheduled</option><option>Needs follow-up</option></select></div>
          </div>
          <div class="filter-group"><label>Notes</label><textarea name="notes" rows="3"></textarea></div>
          <button class="action" type="submit">Save Check-In</button>
        </form>
        <div class="cards-grid">${assignments.map(item => `<div class="insight-card"><div class="section-label">${escapeHtml(item.week)}</div><h3>${escapeHtml(item.officer)}</h3><p>${escapeHtml(item.notes || '')}</p>${statusPill(item.status)}</div>`).join('') || '<div class="insight-card"><p>No mentorship check-ins yet.</p></div>'}</div>
      </div>
    `;
  }

  async function runAiRequest(form, kind) {
    const data = new FormData(form);
    const apiKey = String(data.get('apiKey') || '').trim();
    const prompt = String(data.get('prompt') || '').trim();
    const endpoint = String(data.get('endpoint') || AI_DEFAULTS.endpoint).trim();
    const model = String(data.get('model') || AI_DEFAULTS.model).trim();
    const cap = Math.max(1, Math.min(3, Number(data.get('cap')) || AI_DEFAULTS.maxMonthlyRuns));
    const runs = readStore(STORAGE.aiRuns, {});
    const key = `${kind}-${monthKey()}`;
    const entry = runs[key] || { count: 0, outputs: [] };

    if (entry.count >= cap) {
      window.alert(`Monthly cap reached for ${kind}. Increase the cap in the form only if you really want up to 3 runs.`);
      return;
    }

    let text = '';
    if (apiKey) {
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: 'You are a practical FBLA officer planning assistant.' },
              { role: 'user', content: prompt }
            ],
            temperature: 0.45
          })
        });
        if (!response.ok) throw new Error(`AI request failed with ${response.status}`);
        const payload = await response.json();
        text = payload.choices?.[0]?.message?.content || 'The AI returned an empty response.';
      } catch (error) {
        text = `AI request failed, so the local fallback was saved instead. Fallback: ${localAiFallback(kind)}`;
      }
    } else {
      text = localAiFallback(kind);
    }

    entry.count += 1;
    entry.outputs.push({ createdAt: new Date().toLocaleString(), prompt, text });
    runs[key] = entry;
    writeStore(STORAGE.aiRuns, runs);
  }

  function localAiFallback(kind) {
    if (kind === 'service') {
      return 'Local fallback: run a monthly service sprint with one school-based project, one community partner project, and one low-cost awareness campaign. Assign outreach, logistics, attendance, and reflection owners before the first Friday.';
    }
    return 'Local fallback: plan one low-cost member social, one officer bonding event, and one cross-chapter invite. Confirm food, room, promotion, sign-in, and a post-event photo plan before launch.';
  }

  function downloadCsv(filename, rows) {
    const csv = rows.map(row => row.map(value => {
      const text = String(value ?? '');
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    }).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function formObject(form) {
    return Object.fromEntries(new FormData(form).entries());
  }

  async function handlePanelSubmit(event) {
    const form = event.target.closest('form[data-form]');
    if (!form) return;
    event.preventDefault();
    const type = form.dataset.form;
    const data = formObject(form);

    if (type === 'advisorRequest') {
      const requests = readStore(STORAGE.approvals, []);
      requests.push({
        id: uid('approval'),
        requesterEmail: state.user.email,
        requesterName: state.user.name,
        requesterRole: state.activeView,
        title: data.title,
        type: data.type,
        amount: data.amount,
        neededBy: data.neededBy,
        details: data.details,
        status: 'Pending',
        advisorNote: '',
        submittedAt: todayIso()
      });
      writeStore(STORAGE.approvals, requests);
    }

    if (type === 'beacon') {
      const beacons = readStore(STORAGE.beacons, []);
      beacons.push({
        id: uid('beacon'),
        officerEmail: state.user.email,
        officerName: state.user.name,
        officerRole: state.activeView,
        title: data.title,
        urgency: data.urgency,
        contact: data.contact,
        details: data.details,
        active: true,
        claimedBy: '',
        createdAt: todayIso()
      });
      writeStore(STORAGE.beacons, beacons);
    }

    if (type === 'task') {
      const tasks = readStore(STORAGE.tasks, []);
      tasks.push({ id: uid('task'), role: state.activeView, title: data.title, goal: data.goal, status: data.status, updatedAt: todayIso() });
      writeStore(STORAGE.tasks, tasks);
    }

    if (type === 'advisorFinance') {
      const rows = readStore(STORAGE.advisorFinance, []);
      rows.push({ id: uid('finance'), ...data, createdAt: todayIso() });
      writeStore(STORAGE.advisorFinance, rows);
    }

    if (type === 'officerGoal') {
      const goals = readStore(STORAGE.officerGoals, {});
      goals[data.role] = { target: data.target, owner: roleLabel(data.role), updatedAt: todayIso() };
      writeStore(STORAGE.officerGoals, goals);
    }

    if (type === 'agenda') {
      const rows = readStore(STORAGE.agendas, []);
      rows.push({ id: uid('agenda'), ...data, createdAt: todayIso() });
      writeStore(STORAGE.agendas, rows);
    }

    if (type === 'yearPlan') {
      const rows = readStore(STORAGE.yearPlan, []);
      rows.push({ id: uid('year'), ...data, createdAt: todayIso() });
      writeStore(STORAGE.yearPlan, rows);
    }

    if (type === 'mentorship' || type === 'mentorshipCheckin') {
      const rows = readStore(STORAGE.mentorship, []);
      rows.push({ id: uid('mentor'), ...data, freshmanEmail: type === 'mentorshipCheckin' ? state.user.email : '', updatedBy: state.user.email, createdAt: todayIso() });
      writeStore(STORAGE.mentorship, rows);
    }

    if (type === 'award') {
      const rows = readStore(STORAGE.awards, []);
      rows.push({ id: uid('award'), ...data, progress: Number(data.progress || 0), createdAt: todayIso() });
      writeStore(STORAGE.awards, rows);
    }

    if (type === 'monthlyAi') {
      await runAiRequest(form, form.dataset.kind);
    }

    if (type === 'historianStats') {
      writeStore(STORAGE.historianStats, { ...data, updatedAt: todayIso() });
    }

    if (type === 'birthday') {
      const rows = readStore(STORAGE.birthdays, []);
      rows.push({ id: uid('birthday'), ...data });
      writeStore(STORAGE.birthdays, rows);
    }

    if (type === 'birthdayCsv') {
      const rows = readStore(STORAGE.birthdays, []);
      String(data.csv || '').split(/\r?\n/).forEach(line => {
        const [name, birthday] = line.split(',').map(item => String(item || '').trim());
        if (name && birthday) rows.push({ id: uid('birthday'), name, birthday });
      });
      writeStore(STORAGE.birthdays, rows);
    }

    if (type === 'prTask') {
      const rows = readStore(STORAGE.prTasks, []);
      rows.push({ id: uid('pr'), ...data, createdAt: todayIso() });
      writeStore(STORAGE.prTasks, rows);
    }

    if (type === 'article') {
      const outletScores = { Texan: 85, 'National publication': 100, 'Cougar News': 65, 'Local paper': 75, Magazine: 70, Website: 55, Other: 40 };
      const rows = readStore(STORAGE.articles, []);
      rows.push({ id: uid('article'), ...data, impact: outletScores[data.outlet] || 40, createdAt: todayIso() });
      writeStore(STORAGE.articles, rows);
    }

    if (type === 'minutes') {
      const rows = readStore(STORAGE.minutes, []);
      rows.push({ id: uid('minutes'), ...data, createdAt: todayIso() });
      writeStore(STORAGE.minutes, rows);
    }

    if (type === 'fundraising') {
      const rows = readStore(STORAGE.fundraising, []);
      rows.push({ id: uid('fund'), ...data, createdAt: todayIso() });
      writeStore(STORAGE.fundraising, rows);
    }

    if (type === 'qrScan') {
      const rows = readStore(STORAGE.scans, []);
      rows.push({ id: uid('scan'), ...data, scannedBy: state.user.email, scannedAt: new Date().toISOString() });
      writeStore(STORAGE.scans, rows);
    }

    if (type === 'availability') {
      const rows = readStore(STORAGE.availability, []);
      rows.push({ id: uid('available'), email: state.user.email, name: state.user.name, ...data, updatedAt: new Date().toISOString() });
      writeStore(STORAGE.availability, rows);
    }

    form.reset();
    renderWorkspaceShell();
  }

  function handlePanelClick(event) {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;

    if (action === 'open-google-form') {
      if (ADVISOR_APPROVAL_FORM_URL) window.open(ADVISOR_APPROVAL_FORM_URL, '_blank', 'noopener,noreferrer');
      else document.getElementById('requestTitle')?.focus();
    }

    if (action === 'approval-decision') {
      const rows = readStore(STORAGE.approvals, []);
      const item = rows.find(row => row.id === target.dataset.id);
      const note = document.querySelector(`[data-response-for="${target.dataset.id}"]`)?.value || '';
      if (item) {
        item.status = target.dataset.status;
        item.advisorNote = note;
        item.decidedAt = todayIso();
        item.decidedBy = state.user.email;
        writeStore(STORAGE.approvals, rows);
      }
    }

    if (action === 'beacon-close') {
      const rows = readStore(STORAGE.beacons, []);
      const item = rows.find(row => row.id === target.dataset.id);
      if (item) item.active = false;
      writeStore(STORAGE.beacons, rows);
    }

    if (action === 'beacon-claim') {
      const rows = readStore(STORAGE.beacons, []);
      const item = rows.find(row => row.id === target.dataset.id);
      if (item) item.claimedBy = state.user.name;
      writeStore(STORAGE.beacons, rows);
    }

    if (action === 'task-status') {
      const rows = readStore(STORAGE.tasks, []);
      const item = rows.find(row => row.id === target.dataset.id);
      if (item) {
        item.status = target.dataset.status;
        item.updatedAt = todayIso();
        writeStore(STORAGE.tasks, rows);
      }
    }

    if (action === 'export-advisor-finance') {
      const rows = readStore(STORAGE.advisorFinance, []);
      downloadCsv('fbla-advisor-finance-report.csv', [['Date', 'Title', 'Category', 'Type', 'Amount', 'Reimbursement', 'Notes'], ...rows.map(row => [row.date, row.title, row.category, row.type, row.amount, row.reimbursement, row.notes])]);
    }

    if (action === 'social-next') {
      const chapters = readStore(STORAGE.socialChapters, []);
      const current = Number(localStorage.getItem('fbla-social-current-chapter-index') || 0);
      localStorage.setItem('fbla-social-current-chapter-index', String((current + 1) % Math.max(chapters.length, 1)));
    }

    if (action === 'relay-fundraising') {
      const rows = readStore(STORAGE.fundraising, []);
      const net = rows.reduce((sum, row) => sum + Number(row.revenue || 0) - Number(row.cost || 0), 0);
      writeStore(STORAGE.historianRelay, { amount: net, relayedAt: new Date().toISOString(), source: state.user.email });
      window.alert(`Relayed ${money(net)} to the Historian achievement counter.`);
    }

    if (action === 'export-fundraising-pdf') {
      exportFundraisingPdf();
    }

    renderWorkspaceShell();
  }

  function exportFundraisingPdf() {
    const rows = readStore(STORAGE.fundraising, []);
    const gross = rows.reduce((sum, row) => sum + Number(row.revenue || 0), 0);
    const costs = rows.reduce((sum, row) => sum + Number(row.cost || 0), 0);
    const net = gross - costs;

    if (window.jspdf?.jsPDF) {
      const doc = new window.jspdf.jsPDF();
      doc.setFontSize(16);
      doc.text('FBLA Chapter Fundraising Report', 14, 18);
      doc.setFontSize(11);
      doc.text(`Gross Raised: ${money(gross)}`, 14, 30);
      doc.text(`Costs: ${money(costs)}`, 14, 38);
      doc.text(`Net Raised: ${money(net)}`, 14, 46);
      let y = 60;
      rows.forEach(row => {
        doc.text(`${row.date || ''} - ${row.campaign || ''} - Net ${money(Number(row.revenue || 0) - Number(row.cost || 0))}`, 14, y);
        y += 8;
        if (y > 280) {
          doc.addPage();
          y = 18;
        }
      });
      doc.save('fbla-fundraising-report.pdf');
      return;
    }

    window.print();
  }

  async function init() {
    state.user = Auth.getCurrentUser();
    if (!state.user) return;
    state.activeView = Auth.getActiveView(state.user);
    ensureInitialStores();

    try {
      state.data = await FBLA.loadAllData();
      cacheDashboardData(state.data);
    } catch (error) {
      state.data = readStore(STORAGE.eventsCache, { events: [], finance: [], sources: [], years: [] });
    }

    renderWorkspaceShell();

    document.getElementById('viewSwitcher').onchange = event => {
      if (!Auth.setActiveView(event.target.value)) return;
      state.activeView = event.target.value;
      state.activeTab = '';
      window.history.replaceState(null, '', Auth.routeForRole(state.activeView));
      renderWorkspaceShell();
      Auth.renderAuthControls();
    };

    document.getElementById('roleTabs').onclick = event => {
      const button = event.target.closest('[data-tab]');
      if (!button) return;
      state.activeTab = button.dataset.tab;
      renderTabs();
    };

    document.getElementById('workspacePanel').addEventListener('submit', handlePanelSubmit);
    document.getElementById('workspacePanel').addEventListener('click', handlePanelClick);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
