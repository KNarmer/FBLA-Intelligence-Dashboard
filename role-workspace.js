(function () {
  const FBLA = window.FBLADashboardData || {};
  const Auth = window.FBLAAuth || {};
  const db = firebase.firestore();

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
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    model: 'openai/gpt-oss-120b',
    maxMonthlyRuns: 1,
    maxCompletionTokens: 3000
  };

  const SERVICE_ENGINE_PROMPT = [
    'You are the monthly web research engine for the Cinco Ranch High School FBLA Community Service Officer in Katy/Houston, TX.',
    'Use current public web research when browser search is available. Generate exactly 3 realistic community service, career, or leadership partner opportunities for the next month.',
    'Return ONLY valid JSON. No markdown, no code fences, no commentary before or after the JSON.',
    'The JSON must use this shape: {"title":"","month":"","summary":"","opportunities":[{"name":"","organizationType":"","address":"","city":"","state":"TX","suggestedEventType":"","description":"","potentialPlan":"","contactName":"","contactRole":"","contactPhone":"","contactEmail":"","sourceUrl":"","scores":{"youthFriendly":1,"groupFriendly":1,"lowCost":1,"readiness":1,"communityImpact":1,"careerExposure":1,"leadershipPotential":1},"nextSteps":["","",""],"contactCompleteness":""}],"officerMoves":["","",""],"researchNotes":""}.',
    'For every opportunity, contactName and contactPhone are required. Use a named public contact when available. If only an organization/main office contact is public, put "Main Office" or the public department name in contactName and the public phone number in contactPhone.',
    'Do not leave contactName or contactPhone empty unless it is absolutely unavailable after best effort. If unavailable, use "Not publicly listed" and explain that in contactCompleteness.',
    'Use sourceUrl for the page that supports the organization/contact. Keep plans specific, school-appropriate, low-cost, and doable by high school officers.'
  ].join(' ');

  const SOCIALS_ENGINE_PROMPT = [
    'You are the monthly web research engine for the Cinco Ranch High School FBLA Socials Officer in Katy/Houston, TX.',
    'Use current public web research when browser search is available. Generate exactly 3 social or cross-chapter collaboration opportunities for the next month.',
    'Return ONLY valid JSON. No markdown, no code fences, no commentary before or after the JSON.',
    'The JSON must use this shape: {"title":"","month":"","summary":"","opportunities":[{"name":"","organizationType":"","address":"","city":"","state":"TX","suggestedEventType":"","description":"","potentialPlan":"","contactName":"","contactRole":"","contactPhone":"","contactEmail":"","sourceUrl":"","scores":{"memberAppeal":1,"lowCost":1,"readiness":1,"collaborationPotential":1,"promotionValue":1},"nextSteps":["","",""],"contactCompleteness":""}],"officerMoves":["","",""],"researchNotes":""}.',
    'For every opportunity, contactName and contactPhone are required. Use a named public contact when available. If only an organization/main office contact is public, put "Main Office" or the public department name in contactName and the public phone number in contactPhone.',
    'Do not leave contactName or contactPhone empty unless it is absolutely unavailable after best effort. If unavailable, use "Not publicly listed" and explain that in contactCompleteness.',
    'Prefer nearby schools, chapter collaboration leads, low-cost venues, libraries, civic groups, or community spaces. Keep every idea inclusive, realistic, and easy for officers to execute.'
  ].join(' ');

  const ROLE_CATALOG = typeof Auth.getRoleCatalog === 'function' ? Auth.getRoleCatalog() : [];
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

  // --- UTILITY FUNCTIONS ---
  function roleLabel(role) { return ROLE_LOOKUP[role]?.label || role; }
  function todayIso() { return new Date().toISOString().slice(0, 10); }
  function monthKey(date = new Date()) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; }
  function uid(prefix) { return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`; }
  function money(value) { return `$${(Number(value) || 0).toFixed(2)}`; }
  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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

  function safeExternalUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    try {
      const url = new URL(raw);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch (error) {
      return '';
    }
  }

  function humanizeKey(key) {
    return String(key || '')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, letter => letter.toUpperCase());
  }

  function asArray(value) {
    if (Array.isArray(value)) return value.filter(Boolean);
    if (!value) return [];
    return String(value)
      .split(/\n|\|/)
      .map(item => item.trim())
      .filter(Boolean);
  }

  function firstPresent(...values) {
    const found = values.find(value => String(value || '').trim());
    return String(found || '').trim();
  }

  function parseAiPayload(text) {
    const raw = String(text || '').trim();
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (error) {
      const firstBrace = raw.indexOf('{');
      const lastBrace = raw.lastIndexOf('}');
      if (firstBrace === -1 || lastBrace <= firstBrace) return null;
      try {
        return JSON.parse(raw.slice(firstBrace, lastBrace + 1));
      } catch (nestedError) {
        return null;
      }
    }
  }

  function renderAiOutput(output) {
    const payload = parseAiPayload(output.text);
    if (!payload) {
      return `
        <div class="insight-card" style="margin-top: 1.5rem;">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 0.75rem;">
            <div>
              <div class="section-label">${escapeHtml(output.createdAt)}</div>
              <h3 style="margin: 0.25rem 0 0;">Monthly AI Output</h3>
            </div>
            ${statusPill('Saved Fallback')}
          </div>
          <p style="line-height: 1.6;">${escapeHtml(output.text).replace(/\n/g, '<br>')}</p>
        </div>
      `;
    }

    const opportunities = Array.isArray(payload.opportunities)
      ? payload.opportunities
      : Array.isArray(payload.ideas)
        ? payload.ideas
        : [];
    const officerMoves = asArray(payload.officerMoves);
    const summary = firstPresent(payload.summary, payload.researchNotes, 'Monthly research saved.');

    return `
      <div style="display: flex; flex-direction: column; gap: 1.5rem; margin-top: 1.5rem;">
        
        <!-- Brief Header Card -->
        <div class="insight-card" style="border-left: 4px solid #2563eb;">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap;">
            <div>
              <div class="section-label">${escapeHtml(output.createdAt)} ${payload.month ? `• ${escapeHtml(payload.month)}` : ''}</div>
              <h3 style="margin: 0.25rem 0 0.5rem; font-size: 1.25rem;">${escapeHtml(firstPresent(payload.title, 'Monthly Research Brief'))}</h3>
              <p style="margin: 0; opacity: 0.85; line-height: 1.5;">${escapeHtml(summary)}</p>
            </div>
            ${statusPill('Web Research')}
          </div>

          ${officerMoves.length ? `
            <div style="margin-top: 1.25rem; padding-top: 1rem; border-top: 1px solid rgba(148, 163, 184, 0.25);">
              <div class="section-label" style="margin-bottom: 0.75rem;">Immediate Officer Action Steps</div>
              <div class="cards-grid">
                ${officerMoves.slice(0, 4).map((move, i) => `
                  <div class="goal-card" style="padding: 0.85rem 1rem;">
                    <div class="section-label">Step ${i + 1}</div>
                    <p style="margin: 0.35rem 0 0; font-weight: 500; line-height: 1.4;">${escapeHtml(move)}</p>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </div>

        <!-- 3 Opportunity Cards Grid -->
        <div class="cards-grid" style="align-items: stretch;">
          ${opportunities.map((opportunity, index) => {
            const sourceUrl = safeExternalUrl(firstPresent(opportunity.sourceUrl, opportunity.SourceUrl));
            const contactName = firstPresent(opportunity.contactName, opportunity.primaryContactName, opportunity.PrimaryContactName, 'Not publicly listed');
            const contactRole = firstPresent(opportunity.contactRole, opportunity.primaryContactRole, opportunity.PrimaryContactRole, 'Public contact');
            const contactPhone = firstPresent(opportunity.contactPhone, opportunity.primaryContactPhone, opportunity.PrimaryContactPhone, 'Not publicly listed');
            const contactEmail = firstPresent(opportunity.contactEmail, opportunity.primaryContactEmail, opportunity.PrimaryContactEmail, 'Not publicly listed');
            const scores = opportunity.scores && typeof opportunity.scores === 'object' ? Object.entries(opportunity.scores) : [];
            const nextSteps = asArray(opportunity.nextSteps);
            const locationLabel = firstPresent(opportunity.city, opportunity.address, 'Katy/Houston');

            return `
              <div class="goal-card" style="display: flex; flex-direction: column; justify-content: space-between; gap: 1rem;">
                <div style="display: flex; flex-direction: column; gap: 0.85rem;">
                  
                  <!-- Top Kicker & Badge -->
                  <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                    <span class="section-label">Option ${index + 1} •${escapeHtml(locationLabel)}</span>
                    <span class="badge">${escapeHtml(firstPresent(opportunity.suggestedEventType, opportunity.eventType, 'Planning Lead'))}</span>
                  </div>

                  <!-- Title & Description -->
                  <div>
                    <h3 style="margin: 0 0 0.4rem; font-size: 1.1rem;">${escapeHtml(firstPresent(opportunity.name, opportunity.title, 'Untitled Opportunity'))}</h3>
                    <p style="margin: 0; line-height: 1.5; opacity: 0.9;">${escapeHtml(firstPresent(opportunity.description, opportunity.summary, 'No description provided.'))}</p>
                  </div>

                  <!-- Contact Box -->
                  <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 0.75rem; padding: 0.85rem; border-radius: 10px; background: rgba(148, 163, 184, 0.1); border: 1px solid rgba(148, 163, 184, 0.2);">
                    <div>
                      <div class="section-label" style="font-size: 0.7rem;">Contact</div>
                      <div style="font-weight: 600; margin-top: 0.15rem;">${escapeHtml(contactName)}</div>
                      <div class="small-note">${escapeHtml(contactRole)}</div>
                    </div>
                    <div>
                      <div class="section-label" style="font-size: 0.7rem;">Direct Info</div>
                      <div style="font-weight: 600; margin-top: 0.15rem;">${escapeHtml(contactPhone)}</div>
                      <div class="small-note" style="word-break: break-all;">${escapeHtml(contactEmail)}</div>
                    </div>
                  </div>

                  <!-- Execution Plan Box -->
                  <div style="padding: 0.85rem; border-radius: 10px; background: rgba(37, 99, 235, 0.06); border: 1px solid rgba(37, 99, 235, 0.18);">
                    <div class="section-label" style="color: #2563eb;">Execution Plan</div>
                    <p style="margin: 0.35rem 0 0; line-height: 1.45;">${escapeHtml(firstPresent(opportunity.potentialPlan, opportunity.plan, 'Add a manual plan before outreach.'))}</p>
                  </div>

                  <!-- Score Pills -->
                  ${scores.length ? `
                    <div>
                      <div class="section-label" style="margin-bottom: 0.45rem;">Opportunity Scores</div>
                      <div style="display: flex; flex-wrap: wrap; gap: 0.4rem;">
                        ${scores.slice(0, 7).map(([key, value]) => `
                          <span class="status-pill" style="font-size: 0.75rem;">
                            ${escapeHtml(humanizeKey(key))}: <strong>${escapeHtml(value)}/5</strong>
                          </span>
                        `).join('')}
                      </div>
                    </div>
                  ` : ''}

                  <!-- Next Steps -->
                  ${nextSteps.length ? `
                    <div>
                      <div class="section-label" style="margin-bottom: 0.4rem;">Next Steps</div>
                      <ol style="margin: 0; padding-left: 1.25rem; display: flex; flex-direction: column; gap: 0.35rem; line-height: 1.4;">
                        ${nextSteps.slice(0, 4).map(step => `<li>${escapeHtml(step)}</li>`).join('')}
                      </ol>
                    </div>
                  ` : ''}
                </div>

                <!-- Card Footer -->
                <div style="padding-top: 0.85rem; border-top: 1px solid rgba(148, 163, 184, 0.2); display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
                  <span class="small-note">${escapeHtml(opportunity.contactCompleteness || 'Verified public listing')}</span>
                  ${sourceUrl ? `<a class="officer-link" href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener" style="padding: 0.4rem 0.85rem; font-size: 0.85rem;">View Source ↗</a>` : `<span class="small-note">No source link</span>`}
                </div>
              </div>
            `;
          }).join('') || '<div class="insight-card"><p>No structured opportunities were returned.</p></div>'}
        </div>

      </div>
    `;
  }

  function sortByDate(records, field = 'date') {
    return [...records].sort((a, b) => new Date(a[field] || 0) - new Date(b[field] || 0));
  }

  // --- FIREBASE ASYNC STORES ---
  // Shared helpers live in auth.js (FBLAAuth.store). The fallbacks below only run if auth.js
  // failed to provide them, so the workspace still behaves as before in that case.
  const SharedStore = Auth.store || null;
  const SOCIAL_INDEX_KEY = 'fbla-social-current-chapter-index-v1';

  function reportSaveFailure(key, error) {
    console.error(`Firebase save error for ${key}:`, error);
    const denied = error && (error.code === 'permission-denied' || /permission/i.test(String(error.message || '')));
    window.alert(denied
      ? 'This change was not saved: your account does not have permission to write shared workspace data. Ask the advisor to check the Firestore rules.'
      : 'This change was not saved because the shared database could not be reached. Check your connection and try again.');
  }

  async function readStore(key, fallback) {
    if (SharedStore) return SharedStore.read(key, fallback);
    try {
      const docSnap = await db.collection('workspace_stores').doc(key).get();
      if (docSnap.exists) {
        const value = docSnap.data().value;
        return value === undefined || value === null ? fallback : value;
      }
      return fallback;
    } catch (error) {
      console.error(`Firebase fetch error for ${key}:`, error);
      return fallback;
    }
  }

  async function writeStore(key, value) {
    try {
      if (SharedStore) return await SharedStore.write(key, value);
      await db.collection('workspace_stores').doc(key).set({
        value: value,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      return value;
    } catch (error) {
      reportSaveFailure(key, error);
      return null;
    }
  }

  // Read-modify-write in one transaction so simultaneous saves from different officers are all kept.
  async function updateStore(key, fallback, mutator) {
    try {
      if (SharedStore) return await SharedStore.update(key, fallback, mutator);
      const current = await readStore(key, fallback);
      const returned = await mutator(current);
      const next = returned === undefined ? current : returned;
      await db.collection('workspace_stores').doc(key).set({ value: next, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
      return next;
    } catch (error) {
      reportSaveFailure(key, error);
      return null;
    }
  }

  // Add new entries to a shared list without conflicts, even when officers save at the same moment.
  async function appendStore(key, records) {
    try {
      if (SharedStore && typeof SharedStore.append === 'function') return await SharedStore.append(key, records);
    } catch (error) {
      reportSaveFailure(key, error);
      return null;
    }
    const list = Array.isArray(records) ? records : [records];
    return updateStore(key, [], rows => {
      const items = Array.isArray(rows) ? rows : [];
      items.push(...list);
      return items;
    });
  }

  async function ensureStore(key, seed) {
    if (SharedStore) return SharedStore.ensure(key, seed);
    const current = await readStore(key, null);
    if (current !== null) return current;
    await writeStore(key, seed);
    return seed;
  }

  // --- SEED DATA GENERATORS ---
  function seedTasks() {
    return OFFICER_ROLES.flatMap(role => ([{
      id: uid('task'), role: role.id, title: `${role.label} kickoff checklist`, goal: 'Set first monthly priorities and log progress.', status: 'Open', updatedAt: todayIso()
    }]));
  }

  function seedOfficerGoals() {
    return OFFICER_ROLES.reduce((goals, role) => {
      goals[role.id] = { target: `${role.label} monthly execution goal`, owner: role.label, updatedAt: todayIso() };
      return goals;
    }, {});
  }

  function seedAwards() {
    return [
      { id: uid('award'), name: 'Vernon Payne Award', requirements: 'Track membership, service, participation, reports, and submission evidence.', deadline: '2026-12-15', progress: 35, status: 'In progress' },
      { id: uid('award'), name: 'Champion Chapter', requirements: 'Log monthly activities, member engagement, service, leadership development, and reports.', deadline: '2027-02-01', progress: 25, status: 'In progress' }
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

  async function ensureInitialStores() {
    // Run in parallel: each one is independent, and doing them one after another made every
    // workspace load wait for 20 sequential round trips to Firestore.
    await Promise.all([
      ensureStore(STORAGE.tasks, seedTasks()),
      ensureStore(STORAGE.approvals, []),
      ensureStore(STORAGE.advisorFinance, []),
      ensureStore(STORAGE.officerGoals, seedOfficerGoals()),
      ensureStore(STORAGE.agendas, []),
      ensureStore(STORAGE.yearPlan, []),
      ensureStore(STORAGE.mentorship, []),
      ensureStore(STORAGE.awards, seedAwards()),
      ensureStore(STORAGE.historianStats, { membersRecruited: 0, competitiveParticipants: 0, awardsWon: 0, manualServiceHours: 0, updatedAt: todayIso() }),
      ensureStore(STORAGE.birthdays, []),
      ensureStore(STORAGE.prTasks, []),
      ensureStore(STORAGE.articles, []),
      ensureStore(STORAGE.minutes, []),
      ensureStore(STORAGE.socialChapters, seedSocialChapters()),
      ensureStore(STORAGE.aiRuns, {}),
      ensureStore(STORAGE.fundraising, []),
      ensureStore(STORAGE.historianRelay, { amount: 0, relayedAt: '', source: '' }),
      ensureStore(STORAGE.beacons, []),
      ensureStore(STORAGE.availability, []),
      ensureStore(STORAGE.scans, [])
    ]);
  }

  async function getAllFinanceRows() {
    // Treasurer line items saved on the Finance Tracker page live in this same shared document.
    const [storedManual, storedAdvisor] = await Promise.all([
      readStore('fbla-finance-manual-rows-v1', []),
      readStore(STORAGE.advisorFinance, [])
    ]);
    const manualFinance = Array.isArray(storedManual) ? storedManual : [];
    const rawAdvisorRows = Array.isArray(storedAdvisor) ? storedAdvisor : [];
    const advisorRows = rawAdvisorRows.map(row => ({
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

  async function buildNotificationSummary(view) {
    const approvals = await readStore(STORAGE.approvals, []);
    const beacons = await readStore(STORAGE.beacons, []);
    
    const pendingApprovals = approvals.filter(item => item.status === 'Pending').length;
    const myApprovalUpdates = approvals.filter(item => item.requesterEmail === state.user.email && item.status !== 'Pending').length;
    const activeBeacons = beacons.filter(item => item.active && !item.claimedBy).length;
    
    const notices = [];
    if (view === 'advisor' && pendingApprovals) notices.push(`${pendingApprovals} advisor approval request${pendingApprovals === 1 ? '' : 's'} pending`);
    if (view !== 'advisor' && myApprovalUpdates) notices.push(`${myApprovalUpdates} approval decision${myApprovalUpdates === 1 ? '' : 's'} on your requests`);
    if (view === 'freshman_ambassador' && activeBeacons) notices.push(`${activeBeacons} active F.A. beacon${activeBeacons === 1 ? '' : 's'}`);
    return notices;
  }

  // --- CORE UI RENDERING ---
  async function renderWorkspaceShell() {
    const activeMeta = ROLE_LOOKUP[state.activeView] || { label: state.activeView };
    const userRole = roleLabel(state.user.role);
    const testing = state.user.canSwitchViews && state.activeView !== state.user.role;

    const kickerEl = document.getElementById('workspaceKicker');
    const titleEl = document.getElementById('workspaceTitle');
    const subEl = document.getElementById('workspaceSubtitle');
    const statusEl = document.getElementById('workspaceStatus');
    const userBoxEl = document.getElementById('currentUserBox');

    if (kickerEl) kickerEl.textContent = testing ? 'Testing Role View' : 'Role Workspace';
    if (titleEl) titleEl.textContent = `${activeMeta.label} Workspace`;
    if (subEl) subEl.textContent = testing
      ? `Signed in as ${state.user.name} (${userRole}) while previewing the ${activeMeta.label} screen.`
      : `Signed in as ${state.user.name}. This screen is routed from the email mapping in auth.js.`;
    
    const financeRows = await getAllFinanceRows();
    if (statusEl) statusEl.textContent = `${state.data.events.length} events, ${financeRows.length} finance rows, and remote Firestore ready.`;
    if (userBoxEl) {
      userBoxEl.innerHTML = `
        <div style="font-weight: 600;">${escapeHtml(state.user.email)}</div>
        <div class="small-note" style="margin-top: 0.2rem;">${escapeHtml(userRole)}</div>
      `;
    }

    renderViewSwitcher();
    await renderNotices();
    await renderTabs();
  }

  function renderViewSwitcher() {
    const group = document.getElementById('viewSwitcherGroup');
    const select = document.getElementById('viewSwitcher');
    if (!group || !select) return;

    if (!state.user.canSwitchViews) {
      group.style.display = 'none';
      return;
    }

    group.style.display = 'flex';
    select.innerHTML = ROLE_CATALOG.map(role => `<option value="${role.id}">${role.label}</option>`).join('');
    select.value = state.activeView;

    select.onchange = (e) => {
      state.activeView = e.target.value;
      localStorage.setItem('fbla-auth-active-view-v1', state.activeView);
      renderWorkspaceShell();
    };
  }

  async function renderNotices() {
    const noticesEl = document.getElementById('workspaceNotices');
    if (!noticesEl) return;
    const notices = await buildNotificationSummary(state.activeView);
    noticesEl.innerHTML = notices.length
      ? notices.map(item => `<div class="notice-card">${escapeHtml(item)}</div>`).join('')
      : '<div class="notice-card muted">No urgent role notifications.</div>';
  }

  function tabDefinitions() {
    const common = [
      { id: 'executive-dashboard', label: 'Executive Dashboard', render: async () => renderPortalTab('Executive Dashboard', 'start.html', 'Chapter pulse, forecasts, risk alerts, goals, and event library.') },
      { id: 'intelligence-lab', label: 'Intelligence Lab', render: async () => renderPortalTab('Intelligence Lab', 'charts.html', 'Scenario testing, A/B comparisons, timing intelligence, and clusters.') },
      { id: 'strategy-takeaways', label: 'Strategy & Takeaways', render: async () => renderPortalTab('Strategy & Takeaways', 'strategy.html', 'Leadership interpretation and next-step planning for officers.') },
      { id: 'executive-reports', label: 'Executive Reports', render: async () => renderPortalTab('Executive Reports', 'executive-reports.html', 'Exportable executive reports and Local Chapter Business Report support.') }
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
        { id: 'service-engine', label: 'Community Service Engine', render: async () => renderMonthlyAiEngine('service') }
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
        { id: 'social-planning', label: 'Social Planning Suggestions', render: async () => renderMonthlyAiEngine('socials') },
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

  async function renderTabs() {
    const tabs = tabDefinitions();
    if (!tabs.some(tab => tab.id === state.activeTab)) {
      state.activeTab = tabs[0].id;
    }

    const tabsEl = document.getElementById('roleTabs');
    if (!tabsEl) return;

    tabsEl.innerHTML = tabs.map(tab => `
      <button class="role-tab-btn ${tab.id === state.activeTab ? 'active' : ''}" type="button" data-tab="${tab.id}">${escapeHtml(tab.label)}</button>
    `).join('');

    tabsEl.querySelectorAll('[data-tab]').forEach(btn => {
      btn.onclick = async () => {
        state.activeTab = btn.getAttribute('data-tab');
        await renderTabs();
      };
    });

    await renderActiveTab();
  }

  let renderSequence = 0;

  async function renderActiveTab(options = {}) {
    const tab = tabDefinitions().find(item => item.id === state.activeTab);
    const panel = document.getElementById('workspacePanel');
    if (!panel) return;

    // Tab renders are async; if the officer clicks another tab (or a live update arrives) before
    // this one finishes, only the newest render is allowed to paint the panel.
    const sequence = ++renderSequence;
    if (!options.quiet) panel.innerHTML = '<div class="panel"><p>Loading data from Firestore...</p></div>';

    try {
      const html = tab ? await tab.render() : '<div class="panel"><p>Tab not found.</p></div>';
      if (sequence === renderSequence) panel.innerHTML = html;
    } catch (err) {
      console.error("Error rendering tab:", err);
      if (sequence === renderSequence) panel.innerHTML = '<div class="panel"><p>Error loading tab data.</p></div>';
    }
  }

  // --- LIVE UPDATES FROM OTHER OFFICERS ---
  // When another officer saves shared data, refresh the open tab, but never while this officer is
  // in the middle of typing into a form on it (that would wipe what they typed).
  let pendingLiveRefresh = false;
  let liveRefreshTimer = null;

  function panelHasUnsavedInput(panel) {
    if (!panel) return false;
    if (panel.contains(document.activeElement) && document.activeElement.matches('input, textarea, select')) return true;
    return [...panel.querySelectorAll('form[data-form] input, form[data-form] textarea, form[data-form] select, [data-response-for]')].some(field => {
      if (field.type === 'hidden' || field.type === 'submit' || field.type === 'button') return false;
      if (field.tagName === 'SELECT') {
        const options = [...field.options];
        const defaultIndex = Math.max(options.findIndex(option => option.defaultSelected), 0);
        return options.length > 0 && field.selectedIndex !== defaultIndex;
      }
      if (field.type === 'checkbox' || field.type === 'radio') return field.checked !== field.defaultChecked;
      return field.value !== field.defaultValue;
    });
  }

  function scheduleLiveRefresh() {
    clearTimeout(liveRefreshTimer);
    liveRefreshTimer = setTimeout(async () => {
      const panel = document.getElementById('workspacePanel');
      if (panelHasUnsavedInput(panel)) {
        pendingLiveRefresh = true;
        return;
      }
      pendingLiveRefresh = false;
      await renderActiveTab({ quiet: true });
      await renderNotices();
    }, 250);
  }

  function startLiveUpdates() {
    if (!SharedStore || typeof SharedStore.subscribe !== 'function') return;
    SharedStore.subscribe(null, () => scheduleLiveRefresh());
    const panel = document.getElementById('workspacePanel');
    if (panel) {
      panel.addEventListener('focusout', () => {
        if (pendingLiveRefresh) setTimeout(scheduleLiveRefresh, 50);
      });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && pendingLiveRefresh) scheduleLiveRefresh();
    });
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
          ${card('Storage', 'Remote Firestore', 'Your role data is synced securely in the cloud.')}
          ${card('Access', roleLabel(state.activeView), 'The current routed role controls the rest of this workspace.')}
        </div>
        <div class="officer-link-row">
          <a class="officer-link" href="${href}">Open ${escapeHtml(title)}</a>
        </div>
      </div>
    `;
  }

  // --- TAB RENDERERS (ALL ASYNC) ---
  
  async function renderDeadlineRiskCenter() {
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
    
    const items = raw.map(([title, date, owner, detail]) => {
      const days = Math.ceil((new Date(date).getTime() - now.getTime()) / 86400000);
      const level = days < 0 || days <= 14 ? 'high' : days <= 45 ? 'medium' : 'low';
      const label = days < 0 ? `${Math.abs(days)} days overdue` : `${days} days left`;
      return { title, date, owner, detail, days, level, label };
    });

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

  async function renderAdvisorApprovalCenter() {
    const approvals = await readStore(STORAGE.approvals, []);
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
          <p>Approve or deny officer requests stored remotely. Officers see the decision when they return to their request tab.</p>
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

  async function renderAdvisorFinancePortal() {
    const rows = await getAllFinanceRows();
    const advisorRows = await readStore(STORAGE.advisorFinance, []);
    const summary = typeof FBLA.summarizeFinance === 'function' ? FBLA.summarizeFinance(rows) : { totalNetCost: 0, totalGrossCost: 0 };
    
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

  async function renderAdvisorRequestTab() {
    const allRequests = await readStore(STORAGE.approvals, []);
    const requests = allRequests.filter(item => item.requesterEmail === state.user.email || item.requesterRole === state.activeView);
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
          <p>Submit a remote request for the advisor.</p>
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

  async function renderOfficerBeaconTab() {
    const allBeacons = await readStore(STORAGE.beacons, []);
    const beacons = allBeacons.filter(item => item.officerRole === state.activeView || item.officerEmail === state.user.email);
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

  async function renderTaskLog() {
    const allTasks = await readStore(STORAGE.tasks, []);
    const tasks = allTasks.filter(task => task.role === state.activeView);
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
                <button class="theme-toggle" type="button" data-action="task-edit" data-id="${task.id}">Edit</button>
                <button class="theme-toggle" type="button" data-action="task-status" data-id="${task.id}" data-status="In Progress">In Progress</button>
                <button class="action" type="button" data-action="task-status" data-id="${task.id}" data-status="Complete">Complete</button>
                <button class="remove-line-btn" type="button" data-action="task-delete" data-id="${task.id}">Delete Task</button>
              </div>
            </div>
          `).join('') || '<div class="insight-card"><div class="section-label">No tasks</div><p>Add the first task for this role.</p></div>'}
        </div>
      </div>
    `;
  }

  async function renderPresidentProgress() {
    const tasks = await readStore(STORAGE.tasks, []);
    const beacons = await readStore(STORAGE.beacons, []);
    const goals = await readStore(STORAGE.officerGoals, {});
    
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
            <div class="filter-group"><label>Key Goal</label><input name="target" placeholder="Set or update an officer target" required></div>
          </div>
          <button class="action" type="submit">Update Role Goal</button>
        </form>
      </div>
    `;
  }

  async function renderAgendaSuggestions() {
    const events = (state.data.events || []).slice(-5); // Simulating upcomingEvents(5)
    const agendas = await readStore(STORAGE.agendas, []);
    const suggestionItems = events.map(event => `Discuss ${event['Event Name']} logistics, promotion, staffing, and success metrics.`);
    if (!suggestionItems.length) suggestionItems.push('Review monthly officer task progress and upcoming deadlines.');
    
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Officer Meeting Agenda Suggestions</h2>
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
          ${agendas.slice().reverse().slice(0, 4).map(item => `<div class="insight-card"><div class="section-label">${escapeHtml(item.date)}</div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.notes)}</p></div>`).join('') || '<div class="insight-card"><p>No saved agendas.</p></div>'}
        </div>
      </div>
    `;
  }

  async function renderYearPlan() {
    const goals = await readStore(STORAGE.yearPlan, []);
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Upcoming Year Plan</h2>
          <p>Track major chapter-wide targets like fundraising milestones, competitive placements, or membership goals.</p>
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
          ${goals.map(item => `<div class="goal-card"><div class="section-label">${escapeHtml(item.date || 'No date')}</div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.notes || '')}</p>${statusPill(item.status)}</div>`).join('') || '<div class="insight-card"><div class="section-label">No plan items</div><p>Add the first major goal for the year.</p></div>'}
        </div>
      </div>
    `;
  }

  async function renderMentorshipDashboard() {
    const assignments = await readStore(STORAGE.mentorship, []);
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Freshman Ambassador Mentorship Tracking</h2>
          <p>Executive VP view of which F.A.s are being mentored by which officers each week.</p>
        </div>
        <form class="role-form" data-form="mentorship">
          <div class="feature-grid">
            <div class="filter-group"><label>Freshman Ambassador</label><input name="freshman" placeholder="Name" required></div>
            <div class="filter-group"><label>Mentoring Officer</label><select name="officer">${OFFICER_ROLES.filter(role => role.id !== 'freshman_ambassador').map(role => `<option>${role.label}</option>`).join('')}</select></div>
            <div class="filter-group"><label>Week Of</label><input name="week" type="date" value="${todayIso()}" required></div>
            <div class="filter-group"><label>Status</label><select name="status"><option>Assigned</option><option>Met</option><option>Needs follow-up</option></select></div>
          </div>
          <button class="action" type="submit">Save Mentorship Record</button>
        </form>
        <div class="table-shell role-table">
          <table>
            <thead><tr><th>Ambassador</th><th>Officer</th><th>Week</th><th>Status</th></tr></thead>
            <tbody>${assignments.length ? assignments.slice().reverse().map(item => `<tr><td>${escapeHtml(item.freshman)}</td><td>${escapeHtml(item.officer)}</td><td>${escapeHtml(item.week)}</td><td>${statusPill(item.status)}</td></tr>`).join('') : '<tr><td colspan="4">No mentorship records yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  async function renderAwardTracking() {
    const awards = await readStore(STORAGE.awards, []);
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
              <div class="section-label">${escapeHtml(item.deadline)}</div>
              <h3>${escapeHtml(item.name)}</h3>
              <div class="metric-value">${item.progress}%</div>
              <div class="goal-progress"><span style="width:${item.progress}%"></span></div>
              <p>${escapeHtml(item.requirements)}</p>
              ${statusPill(item.status)}
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  async function renderMonthlyAiEngine(kind) {
    const runs = await readStore(STORAGE.aiRuns, {});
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
          ${card('Prompt Status', 'Ready', 'Prompt is stored securely.')}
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
        <div>
          ${entry.outputs.slice().reverse().map(output => renderAiOutput(output)).join('') || '<div class="insight-card"><p>No AI suggestions generated this month.</p></div>'}
        </div>
      </div>
    `;
  }

  async function renderInstagramUpdates() {
    const events = (state.data.events || []).slice(-4);
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Instagram Updation Queue</h2>
          <p>Upcoming events that need social media promotion or day-of stories.</p>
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

  async function renderAchievementCounter() {
    const stats = await readStore(STORAGE.historianStats, {});
    const relay = await readStore(STORAGE.historianRelay, { amount: 0 });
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
          <p>Combines manual counters, event CSV service data, and Treasurer fundraising relay.</p>
        </div>
        <div class="metrics-grid">
          ${values.map(([label, val]) => card(label, String(val), 'Scrapbook metric')).join('')}
        </div>
        <form class="role-form" data-form="historianStats">
          <div class="feature-grid">
            <div class="filter-group"><label>Members Recruited</label><input name="membersRecruited" type="number" min="0" value="${stats.membersRecruited || 0}"></div>
            <div class="filter-group"><label>Competitive Participants</label><input name="competitiveParticipants" type="number" min="0" value="${stats.competitiveParticipants || 0}"></div>
            <div class="filter-group"><label>Awards Won</label><input name="awardsWon" type="number" min="0" value="${stats.awardsWon || 0}"></div>
            <div class="filter-group"><label>Manual Service Hours</label><input name="manualServiceHours" type="number" min="0" value="${stats.manualServiceHours || 0}"></div>
          </div>
          <button class="action" type="submit">Save Counters</button>
        </form>
      </div>
    `;
  }

  async function renderTimelineGeneration() {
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

  async function renderBirthdayCalendar() {
    const birthdays = sortByDate(await readStore(STORAGE.birthdays, []), 'birthday');
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Calendar System with Member Birthdays</h2>
          <p>Manual entry and simple CSV paste for names and birthdays.</p>
        </div>
        <form class="role-form" data-form="birthday">
          <div class="feature-grid">
            <div class="filter-group"><label>Member Name</label><input name="name" required></div>
            <div class="filter-group"><label>Birthday (YYYY-MM-DD or MM-DD)</label><input name="birthday" required></div>
          </div>
          <button class="action" type="submit">Add Birthday</button>
        </form>
        <form class="role-form" data-form="birthdayCsv">
          <div class="filter-group"><label>Paste CSV (Name, Birthday)</label><textarea name="csv" rows="3" placeholder="John Doe, 05-12\nJane Smith, 11-24"></textarea></div>
          <button class="action" type="submit">Import CSV</button>
        </form>
        <div class="cards-grid">
          ${birthdays.map(item => `<div class="insight-card"><div class="section-label">${escapeHtml(item.birthday)}</div><h3>${escapeHtml(item.name)}</h3><p>Birthday reminder stored remotely.</p></div>`).join('') || '<div class="insight-card"><p>No birthdays entered yet.</p></div>'}
        </div>
      </div>
    `;
  }

  async function renderPublicRelationsTasks() {
    const tasks = await readStore(STORAGE.prTasks, []);
    const events = (state.data.events || []).slice(-4);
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
        <div class="cards-grid">
          ${tasks.slice().reverse().map(item => `<div class="goal-card"><div class="section-label">${escapeHtml(item.due || 'No date')}</div><h3>${escapeHtml(item.title)}</h3>${statusPill(item.status)}</div>`).join('') || '<div class="insight-card"><p>No PR tasks logged yet.</p></div>'}
        </div>
      </div>
    `;
  }

  async function renderArticleTracking() {
    const articles = await readStore(STORAGE.articles, []);
    const outletScores = { Texan: 85, 'National publication': 100, 'Cougar News': 65, 'Local paper': 75, Magazine: 70, Website: 55, Other: 40 };
    const averageImpact = articles.length ? Math.round(articles.reduce((sum, item) => sum + (item.impact || 40), 0) / articles.length) : 0;
    
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Article Tracking System</h2>
          <p>Upcoming articles, completed articles, and publication impact score.</p>
        </div>
        <div class="metrics-grid">
          ${card('Articles', String(articles.length), 'All reporter records')}
          ${card('Average Impact', String(averageImpact), 'Based on outlet weight')}
        </div>
        <form class="role-form" data-form="article">
          <div class="feature-grid">
            <div class="filter-group"><label>Article Title</label><input name="title" required></div>
            <div class="filter-group"><label>Outlet</label><select name="outlet">${Object.keys(outletScores).map(outlet => `<option>${outlet}</option>`).join('')}</select></div>
            <div class="filter-group"><label>Status</label><select name="status"><option>Upcoming</option><option>Drafting</option><option>Published</option></select></div>
            <div class="filter-group"><label>Due Date</label><input name="due" type="date"></div>
          </div>
          <button class="action" type="submit">Save Article</button>
        </form>
        <div class="cards-grid">
          ${articles.slice().reverse().map(item => `<div class="goal-card"><div class="section-label">${escapeHtml(item.outlet)} | Impact ${escapeHtml(item.impact)}</div><h3>${escapeHtml(item.title)}</h3>${statusPill(item.status)}</div>`).join('') || '<div class="insight-card"><p>No articles logged yet.</p></div>'}
        </div>
      </div>
    `;
  }

  async function renderMeetingRecords() {
    const minutes = await readStore(STORAGE.minutes, []);
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Meeting Minutes and Records</h2>
          <p>Tracking interface for meeting records, attendance, notes, and links.</p>
        </div>
        <form class="role-form" data-form="minutes">
          <div class="feature-grid">
            <div class="filter-group"><label>Date</label><input name="date" type="date" value="${todayIso()}" required></div>
            <div class="filter-group"><label>Meeting Title</label><input name="title" placeholder="General Member Meeting" required></div>
            <div class="filter-group"><label>Attendance</label><input name="attendance" type="number" min="0" placeholder="Optional"></div>
          </div>
          <div class="filter-group"><label>Summary / Notes Link</label><textarea name="summary" rows="3"></textarea></div>
          <button class="action" type="submit">Save Minutes Record</button>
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

  async function renderCrossChapterCollaboration() {
    const chapters = await readStore(STORAGE.socialChapters, []);
    // The queue position is shared so every officer sees the same "This Month" chapter.
    const legacyIndex = Number(localStorage.getItem('fbla-social-current-chapter-index') || 0);
    const sharedIndex = Number(await readStore(SOCIAL_INDEX_KEY, legacyIndex)) || 0;
    const currentIndex = sharedIndex % Math.max(chapters.length, 1);
    const featured = chapters[currentIndex];
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Cross Chapter Collaboration</h2>
          <p>Monthly nearby-chapter queue. Generate the list once, then move down it as collaborations happen.</p>
        </div>
        ${featured ? `<div class="hero-card flat-card"><div class="section-label">This Month</div><h3>${escapeHtml(featured.name)}</h3><p>${escapeHtml(featured.city)} | ${escapeHtml(featured.notes)}</p>${statusPill(featured.status)}<div class="officer-link-row"><button class="action" type="button" data-action="social-next">Move to Next Chapter</button></div></div>` : ''}
        <div class="cards-grid">
          ${chapters.map(item => `<div class="insight-card"><div class="section-label">${escapeHtml(item.city)}</div><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.notes)}</p>${statusPill(item.status)}</div>`).join('')}
        </div>
      </div>
    `;
  }

  async function renderTreasurerFinanceDashboard() {
    const rows = await getAllFinanceRows();
    const summary = typeof FBLA.summarizeFinance === 'function' ? FBLA.summarizeFinance(rows) : { totalGrossCost: 0, totalNetCost: 0, avgNetCostPerMember: 0 };
    return `
      <div class="panel">
        <div class="section-head">
          <h2>Treasurer Finance Dashboard</h2>
          <p>Chapter-wide ledger snapshot. Ensure transactions are approved before logging.</p>
        </div>
        <div class="metrics-grid">
          ${card('Gross Spend', money(summary.totalGrossCost), 'Total outgoing activity')}
          ${card('Net Chapter Exposure', money(summary.totalNetCost), 'Amount not covered by members')}
          ${card('Average Cost / Member', money(summary.avgNetCostPerMember), 'Uses attendance or entered member count')}
          ${card('Finance Rows', String(rows.length), 'CSV, treasurer manual, and advisor manual rows')}
        </div>
        <div class="officer-link-row"><a class="officer-link" href="finance.html">Open Full Finance Tracker</a></div>
      </div>
    `;
  }

  async function renderFundraisingReport() {
    const rows = await readStore(STORAGE.fundraising, []);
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
            <div class="filter-group"><label>Cost</label><input name="cost" type="number" min="0" step="0.01" required></div>
          </div>
          <div class="filter-group"><label>Notes</label><textarea name="notes" rows="3"></textarea></div>
          <div class="officer-link-row">
            <button class="action" type="submit">Log Campaign Data</button>
            <button class="theme-toggle" type="button" data-action="relay-fundraising">Relay Net to Historian</button>
            <button class="theme-toggle" type="button" data-action="export-fundraising">Export PDF</button>
          </div>
        </form>
        <div class="cards-grid">
          ${rows.slice().reverse().map(item => `<div class="insight-card"><div class="section-label">${escapeHtml(item.date)} | ${escapeHtml('Chapter')}</div><h3>${escapeHtml(item.campaign)}</h3><p>Revenue ${money(item.revenue)} | Cost ${money(item.cost)} | Net ${money(Number(item.revenue) - Number(item.cost))}</p><p>${escapeHtml(item.notes || '')}</p></div>`).join('') || '<div class="insight-card"><p>No fundraising rows yet.</p></div>'}
        </div>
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

  async function renderFreshmanResponsibilities() {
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
          <div class="insight-card"><div class="section-label">Responsibility</div><p>Support QR scanning during sign-ins.</p></div>
        </div>
        <form class="role-form" data-form="qrScan">
          <div class="feature-grid">
            <div class="filter-group"><label>Event ID / Name</label><input name="event" required></div>
            <div class="filter-group"><label>Member Name / ID</label><input name="member" required></div>
          </div>
          <button class="action" type="submit">Log QR Scan</button>
        </form>
      </div>
    `;
  }

  async function renderFreshmanAvailability() {
    const beacons = (await readStore(STORAGE.beacons, [])).filter(item => item.active);
    const availabilityStore = await readStore(STORAGE.availability, []);
    const availability = availabilityStore.filter(item => item.email === state.user.email).slice(-1)[0];
    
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
          ${beacons.map(item => `<div class="alert-card ${item.claimedBy ? 'medium' : 'high'}"><div class="section-label">${escapeHtml(roleLabel(item.officerRole))} | ${escapeHtml(item.urgency)}</div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.details)}</p>${statusPill(item.claimedBy ? `Claimed by ${item.claimedBy}` : 'Active Beacon')}${!item.claimedBy ? `<div class="officer-link-row"><button class="action" type="button" data-action="claim-beacon" data-id="${item.id}">Claim Beacon</button></div>` : ''}</div>`).join('') || '<div class="insight-card"><p>No active officer beacons right now.</p></div>'}
        </div>
      </div>
    `;
  }

  async function renderFreshmanMentorshipCheckin() {
    const allAssignments = await readStore(STORAGE.mentorship, []);
    const assignments = allAssignments.filter(item => item.freshmanEmail === state.user.email);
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
        <div class="cards-grid">
          ${assignments.map(item => `<div class="insight-card"><div class="section-label">${escapeHtml(item.week)}</div><h3>${escapeHtml(item.officer)}</h3><p>${escapeHtml(item.notes || '')}</p>${statusPill(item.status)}</div>`).join('') || '<div class="insight-card"><p>No mentorship check-ins yet.</p></div>'}
        </div>
      </div>
    `;
  }

  // --- AI ENGINE / HELPERS ---
  async function runAiRequest(form, kind) {
    const data = new FormData(form);
    const apiKey = String(data.get('apiKey') || '').trim();
    const prompt = String(data.get('prompt') || '').trim();
    const endpoint = String(data.get('endpoint') || AI_DEFAULTS.endpoint).trim();
    const model = String(data.get('model') || AI_DEFAULTS.model).trim();
    const cap = Math.max(1, Math.min(3, Number(data.get('cap')) || AI_DEFAULTS.maxMonthlyRuns));
    const runs = await readStore(STORAGE.aiRuns, {});
    const key = `${kind}-${monthKey()}`;
    const entry = runs[key] || { count: 0, outputs: [] };

    if (entry.count >= cap) {
      alert(`Monthly limit of ${cap} runs reached for ${key}.`);
      return;
    }

    let text = '';
    let countedRun = false;
    let capReached = false;

    if (apiKey) {
      try {
        const isGptOss = model.includes('gpt-oss');
        const isCompound = model.includes('compound');

        const requestBody = {
          model,
          messages: [
            {
              role: 'system',
              content: 'You are a practical FBLA officer planning assistant. Limit web browsing to at most 1-2 quick searches to conserve tokens. Return ONLY valid JSON.'
            },
            { role: 'user', content: prompt }
          ],
          temperature: 0.45,
          max_completion_tokens: isCompound ? 2500 : Math.max(AI_DEFAULTS.maxCompletionTokens || 3000, 4096),
          ...(isGptOss ? {
            reasoning_effort: 'low',
            tools: [{ type: 'browser_search' }]
          } : {})
        };

        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify(requestBody)
        });

        if (!response.ok) throw new Error(`AI request failed with ${response.status}`);
        const payload = await response.json();
        const content = payload.choices?.[0]?.message?.content?.trim();

        if (!content) {
          throw new Error(`Empty content returned (finish_reason: ${payload.choices?.[0]?.finish_reason || 'unknown'})`);
        }

        text = content;
        countedRun = true;
      } catch (error) {
        console.error('AI Request Error:', error);
        text = `AI request failed, so the local fallback was saved instead. Fallback: ${localAiFallback(kind)}`;
      }
    } else {
      text = localAiFallback(kind);
      countedRun = true;
    }

    // Save against the latest shared value (another officer may have run the other engine while
    // this request was in flight) and re-check the monthly cap at save time.
    await updateStore(STORAGE.aiRuns, {}, latestRuns => {
      const runsByKey = latestRuns && typeof latestRuns === 'object' && !Array.isArray(latestRuns) ? latestRuns : {};
      const latestEntry = runsByKey[key] || { count: 0, outputs: [] };
      if (!Array.isArray(latestEntry.outputs)) latestEntry.outputs = [];
      if (countedRun && latestEntry.count >= cap) {
        capReached = true;
        return runsByKey;
      }
      if (countedRun) latestEntry.count = (Number(latestEntry.count) || 0) + 1;
      latestEntry.outputs.push({ createdAt: new Date().toLocaleString(), prompt, text });
      runsByKey[key] = latestEntry;
      return runsByKey;
    });
    if (capReached) alert(`Monthly limit of ${cap} runs reached for ${key}.`);
  }

  function localAiFallback(kind) {
    if (kind === 'service') {
      return 'Local fallback: run a monthly service sprint with one school-based project, one community partner project, and one low-cost awareness campaign. Assign outreach, logistics, attendance, and reflection owners before the first Friday.';
    }
    return 'Local fallback: plan one low-cost member social, one officer bonding event, and one cross-chapter invite. Confirm food, room, promotion, sign-in, and a post-event photo plan before launch.';
  }

  function downloadCsv(filename, rows) {
    const csv = rows.map(row => row.map(value => {
      const stringified = String(value || '');
      return `"${stringified.replace(/"/g, '""')}"`;
    }).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function formObject(form) {
    return Object.fromEntries(new FormData(form).entries());
  }

  // --- EVENT DELEGATION (ATTACH TO PANEL) ---
  const panel = document.getElementById('workspacePanel');
  if (panel) {
    panel.addEventListener('submit', async (event) => {
      const form = event.target.closest('form[data-form]');
      if (!form) return;
      event.preventDefault();
      
      const type = form.dataset.form;
      const data = formObject(form);
      
      // Each save appends to (or edits) the latest shared copy inside a transaction, so entries
      // made by other officers at the same time are never dropped.
      const appendTo = (key, records) => appendStore(key, records);
      let saved = true;

      if (type === 'advisorRequest') {
        saved = await appendTo(STORAGE.approvals, { id: uid('approval'), requesterEmail: state.user.email, requesterName: state.user.name, requesterRole: state.activeView, title: data.title, type: data.type, amount: data.amount, neededBy: data.neededBy, details: data.details, status: 'Pending', advisorNote: '', submittedAt: todayIso() });
      }
      if (type === 'beacon') {
        saved = await appendTo(STORAGE.beacons, { id: uid('beacon'), officerEmail: state.user.email, officerName: state.user.name, officerRole: state.activeView, title: data.title, urgency: data.urgency, contact: data.contact, details: data.details, active: true, claimedBy: '', createdAt: todayIso() });
      }
      if (type === 'task') {
        saved = await appendTo(STORAGE.tasks, { id: uid('task'), role: state.activeView, title: data.title, goal: data.goal, status: data.status, updatedAt: todayIso() });
      }
      if (type === 'advisorFinance') {
        saved = await appendTo(STORAGE.advisorFinance, { id: uid('finance'), ...data, createdAt: todayIso() });
      }
      if (type === 'officerGoal') {
        saved = await updateStore(STORAGE.officerGoals, {}, goals => {
          const map = goals && typeof goals === 'object' && !Array.isArray(goals) ? goals : {};
          map[data.role] = { target: data.target, owner: roleLabel(data.role), updatedAt: todayIso() };
          return map;
        });
      }
      if (type === 'agenda') {
        saved = await appendTo(STORAGE.agendas, { id: uid('agenda'), ...data, createdAt: todayIso() });
      }
      if (type === 'yearPlan') {
        saved = await appendTo(STORAGE.yearPlan, { id: uid('year'), ...data, createdAt: todayIso() });
      }
      if (type === 'mentorship' || type === 'mentorshipCheckin') {
        saved = await appendTo(STORAGE.mentorship, { id: uid('mentor'), ...data, freshmanEmail: type === 'mentorshipCheckin' ? state.user.email : '', updatedBy: state.user.email, createdAt: todayIso() });
      }
      if (type === 'award') {
        saved = await appendTo(STORAGE.awards, { id: uid('award'), ...data, createdAt: todayIso() });
      }
      if (type === 'fundraising') {
        saved = await appendTo(STORAGE.fundraising, { id: uid('fund'), ...data, createdAt: todayIso() });
      }
      if (type === 'monthlyAi') {
        await runAiRequest(form, form.dataset.kind);
      }
      if (type === 'historianStats') {
        saved = await writeStore(STORAGE.historianStats, { ...data, updatedAt: todayIso() });
      }
      if (type === 'birthday') {
        saved = await appendTo(STORAGE.birthdays, { id: uid('birthday'), ...data });
      }
      if (type === 'birthdayCsv') {
        const imported = [];
        String(data.csv || '').split(/\r?\n/).forEach(line => {
          const [name, birthday] = line.split(',').map(item => String(item || '').trim());
          if (name && birthday) imported.push({ id: uid('birthday'), name, birthday });
        });
        if (imported.length) {
          saved = await appendTo(STORAGE.birthdays, imported);
        }
      }
      if (type === 'prTask') {
        saved = await appendTo(STORAGE.prTasks, { id: uid('pr'), ...data, createdAt: todayIso() });
      }
      if (type === 'article') {
        const outletScores = { Texan: 85, 'National publication': 100, 'Cougar News': 65, 'Local paper': 75, Magazine: 70, Website: 55, Other: 40 };
        saved = await appendTo(STORAGE.articles, { id: uid('article'), ...data, impact: outletScores[data.outlet] || 40, createdAt: todayIso() });
      }
      if (type === 'minutes') {
        saved = await appendTo(STORAGE.minutes, { id: uid('minutes'), ...data, createdAt: todayIso() });
      }
      if (type === 'qrScan') {
        saved = await appendTo(STORAGE.scans, { id: uid('scan'), ...data, scannedBy: state.user.email, scannedAt: new Date().toISOString() });
      }
      if (type === 'availability') {
        saved = await appendTo(STORAGE.availability, { id: uid('available'), email: state.user.email, name: state.user.name, ...data, updatedAt: new Date().toISOString() });
      }

      // Keep what the officer typed if the save failed, so nothing has to be re-entered.
      if (saved === null) return;
      form.reset();
      await renderActiveTab();
      await renderNotices();
    });

    panel.addEventListener('click', async (event) => {
      const target = event.target.closest('[data-action]');
      if (!target) return;
      
      const action = target.dataset.action;
      
      if (action === 'open-google-form') {
        if (ADVISOR_APPROVAL_FORM_URL) window.open(ADVISOR_APPROVAL_FORM_URL, '_blank', 'noopener,noreferrer');
        else document.getElementById('requestTitle')?.focus();
      }
      if (action === 'approval-decision') {
        const note = document.querySelector(`[data-response-for="${target.dataset.id}"]`)?.value || '';
        await updateStore(STORAGE.approvals, [], rows => {
          const list = Array.isArray(rows) ? rows : [];
          const item = list.find(row => row.id === target.dataset.id);
          if (item) {
            item.status = target.dataset.status;
            item.advisorNote = note;
            item.decidedAt = todayIso();
            item.decidedBy = state.user.email;
          }
          return list;
        });
        await renderActiveTab();
        await renderNotices();
      }
      if (action === 'beacon-close') {
        await updateStore(STORAGE.beacons, [], rows => {
          const list = Array.isArray(rows) ? rows : [];
          const item = list.find(row => row.id === target.dataset.id);
          if (item) item.active = false;
          return list;
        });
        await renderActiveTab();
        await renderNotices();
      }
      if (action === 'claim-beacon') {
        // Only the first Freshman Ambassador to claim a beacon gets it, even if two click at once.
        let alreadyClaimedBy = '';
        await updateStore(STORAGE.beacons, [], rows => {
          const list = Array.isArray(rows) ? rows : [];
          const item = list.find(row => row.id === target.dataset.id);
          if (item && item.claimedBy && item.claimedBy !== state.user.name) alreadyClaimedBy = item.claimedBy;
          else if (item) item.claimedBy = state.user.name;
          return list;
        });
        if (alreadyClaimedBy) alert(`This beacon was already claimed by ${alreadyClaimedBy}.`);
        await renderActiveTab();
      }
      if (action === 'task-status') {
        await updateStore(STORAGE.tasks, [], rows => {
          const list = Array.isArray(rows) ? rows : [];
          const item = list.find(row => row.id === target.dataset.id && row.role === state.activeView);
          if (item) {
            item.status = target.dataset.status;
            item.updatedAt = todayIso();
          }
          return list;
        });
        await renderActiveTab();
      }
      if (action === 'task-edit') {
        const rows = await readStore(STORAGE.tasks, []);
        const item = (Array.isArray(rows) ? rows : []).find(row => row.id === target.dataset.id && row.role === state.activeView);
        if (item) {
          const title = window.prompt('Edit task title:', item.title || '');
          if (title === null) return;
          const goal = window.prompt('Edit goal area:', item.goal || '');
          if (goal === null) return;
          const status = window.prompt('Edit status (Open, In Progress, Complete):', item.status || 'Open');
          if (status === null) return;
          // Apply the edit to the latest shared copy so other officers' task changes are kept.
          await updateStore(STORAGE.tasks, [], latest => {
            const list = Array.isArray(latest) ? latest : [];
            const current = list.find(row => row.id === target.dataset.id && row.role === state.activeView);
            if (current) {
              current.title = title.trim() || current.title;
              current.goal = goal.trim();
              current.status = ['Open', 'In Progress', 'Complete'].includes(status.trim()) ? status.trim() : current.status;
              current.updatedAt = todayIso();
            }
            return list;
          });
        }
        await renderActiveTab();
      }
      if (action === 'task-delete') {
        const rows = await readStore(STORAGE.tasks, []);
        const item = (Array.isArray(rows) ? rows : []).find(row => row.id === target.dataset.id && row.role === state.activeView);
        if (item && window.confirm(`Delete task "${item.title}"?`)) {
          await updateStore(STORAGE.tasks, [], latest => (Array.isArray(latest) ? latest : []).filter(row => row.id !== target.dataset.id));
        }
        await renderActiveTab();
      }
      if (action === 'export-advisor-finance') {
        const rows = await readStore(STORAGE.advisorFinance, []);
        downloadCsv('fbla-advisor-finance-report.csv', [['Date', 'Title', 'Category', 'Type', 'Amount', 'Reimbursement', 'Notes'], ...rows.map(row => [row.date, row.title, row.category, row.type, row.amount, row.reimbursement, row.notes])]);
      }
      if (action === 'social-next') {
        const chapters = await readStore(STORAGE.socialChapters, []);
        const legacyIndex = Number(localStorage.getItem('fbla-social-current-chapter-index') || 0);
        const next = await updateStore(SOCIAL_INDEX_KEY, legacyIndex, current => ((Number(current) || 0) + 1) % Math.max(chapters.length, 1));
        if (next !== null) localStorage.setItem('fbla-social-current-chapter-index', String(next));
        await renderActiveTab();
      }
      if (action === 'relay-fundraising') {
        const rows = await readStore(STORAGE.fundraising, []);
        const net = rows.reduce((sum, row) => sum + Number(row.revenue || 0) - Number(row.cost || 0), 0);
        const relayed = await writeStore(STORAGE.historianRelay, { amount: net, relayedAt: new Date().toISOString(), source: state.user.email });
        if (relayed !== null) alert('Net fundraising amount relayed to Historian successfully.');
      }
      if (action === 'export-fundraising') {
        const rows = await readStore(STORAGE.fundraising, []);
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
    });
  }

  // --- INITIALIZATION ---
  let workspaceStarted = false;

  async function startWorkspace(currentUser) {
    if (workspaceStarted || !currentUser) return;
    workspaceStarted = true;
    state.user = currentUser;

    state.activeView = typeof Auth.getActiveView === 'function' ? Auth.getActiveView(state.user) : state.user.role;

    await ensureInitialStores();

    try {
      if (typeof FBLA !== 'undefined' && typeof FBLA.loadAllData === 'function') {
        state.data = await FBLA.loadAllData();
      }
    } catch (error) {
      console.warn('Failed to load shared dataset:', error);
      state.data = { events: [], finance: [], sources: [], years: [] };
    }

    await renderWorkspaceShell();
    startLiveUpdates();
  }

  function init() {
    const current = typeof Auth.getCurrentUser === 'function' ? Auth.getCurrentUser() : null;
    if (current) {
      startWorkspace(current);
      return;
    }

    window.addEventListener('fbla-auth-ready', (event) => {
      if (event.detail) {
        startWorkspace(event.detail);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
