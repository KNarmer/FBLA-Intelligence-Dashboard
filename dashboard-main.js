const FBLA = window.FBLADashboardData;
const state = {
  allEvents: [],
  activeYear: 'all',
  activeMonth: 'All',
  activeType: 'All',
  sortBy: 'date',
  charts: {},
  goals: readLocalGoals(),
  configGoals: {}
};

const GOALS_STORE_KEY = 'fbla-dashboard-goals-v1';

function readLocalGoals() {
  try {
    const goals = JSON.parse(localStorage.getItem('fbla-goals') || '{}');
    return goals && typeof goals === 'object' && !Array.isArray(goals) ? goals : {};
  } catch (error) {
    return {};
  }
}

// Goals saved by an officer take priority, then the targets in data-sources.json, then defaults.
function effectiveGoals() {
  return { ...FBLA.DEFAULT_CONFIG.goals, ...state.configGoals, ...state.goals };
}

function getVisibleEvents() {
  return FBLA.filterEvents(state.allEvents, {
    yearKey: state.activeYear,
    month: state.activeMonth,
    type: state.activeType
  });
}

function populateFilters(years, events) {
  const yearSelect = document.getElementById('yearSelect');
  yearSelect.innerHTML = '<option value="all">All Years</option>';
  years.forEach(year => yearSelect.insertAdjacentHTML('beforeend', `<option value="${year.yearKey}">${year.label}</option>`));
  yearSelect.value = state.activeYear;

  const monthSelect = document.getElementById('monthSelect');
  monthSelect.innerHTML = '<option value="All">All Months</option>';
  FBLA.sortFblaMonths([...new Set(events.map(event => event['Month Name']))]).forEach(month => monthSelect.insertAdjacentHTML('beforeend', `<option value="${month}">${month}</option>`));
  monthSelect.value = state.activeMonth;

  const typeRow = document.getElementById('typeButtons');
  typeRow.innerHTML = '';
  ['All', ...[...new Set(events.map(event => event['Event Type']))].sort()].forEach(type => {
    const button = document.createElement('button');
    button.className = `type-btn${type === state.activeType ? ' active' : ''}`;
    button.textContent = type;
    button.onclick = () => {
      state.activeType = type;
      populateFilters(years, events);
      renderAll();
    };
    typeRow.appendChild(button);
  });
}

function renderStatus(sources) {
  document.getElementById('dataStatus').textContent = sources.map(source => `${source.label}: ${source.eventCount} events${source.engagementPath ? ` | ${source.responseCount} responses` : ''}`).join(' | ');
}

function metricCard(label, value, meta, tone = '') {
  return `<div class="metric-card"><div class="metric-label">${label}</div><div class="metric-value ${tone}">${value}</div><div class="metric-meta">${meta}</div></div>`;
}

function renderMetrics(events) {
  const summary = FBLA.summarizeSelection(events);
  const avgConfidence = events.length ? events.reduce((sum, event) => sum + event.PredictionConfidence, 0) / events.length : 0;
  document.getElementById('metricsGrid').innerHTML = [
    metricCard('Event Quality Score', summary.avgQualityScore.toFixed(1), 'Composite event quality rating (0-100)', 'metric-positive'),
    metricCard('Engagement Index', summary.avgEngagement.toFixed(1), 'Attendance, ratings, and return-signal blend', 'metric-positive'),
    metricCard('Predicted Attendance', `${summary.avgPredictedAttendance.toFixed(0)}`, `${(avgConfidence * 100).toFixed(0)}% average forecast confidence`),
    metricCard('Retention Score', summary.avgRetentionScore.toFixed(1), 'How well events create return signals', 'metric-positive'),
    metricCard('Attendance Consistency', `${summary.attendanceConsistency.toFixed(0)}%`, `Median attendance ${summary.medianAttendance.toFixed(0)}`),
    metricCard('Growth Rate', `${(summary.growthRate * 100).toFixed(0)}%`, 'Earliest to latest event in selection', summary.growthRate >= 0 ? 'metric-positive' : 'metric-negative'),
    metricCard('First-Time Conversion', `${(summary.avgFirstTimeConversion * 100).toFixed(0)}%`, `${(summary.avgFirstTimerShare * 100).toFixed(0)}% of respondents are first-timers`)
  ].join('');
}

function renderExecutiveSummary(events) {
  document.getElementById('executiveSummary').innerHTML = FBLA.buildExecutiveSummary(events).map(item => `
    <div class="insight-card">
      <div class="section-label">${item.title}</div>
      <p>${item.detail}</p>
    </div>
  `).join('');
}

function renderAlerts(events) {
  const alerts = FBLA.buildRiskAlerts(events);
  document.getElementById('alertsGrid').innerHTML = alerts.length ? alerts.map(alert => `
    <div class="alert-card ${alert.level}">
      <div class="section-label">${alert.title}</div>
      <p>${alert.detail}</p>
    </div>
  `).join('') : '<div class="alert-card low"><div class="section-label">No immediate risk alerts</div><p>The current selection is stable based on the available data.</p></div>';
}

function renderGoals(events) {
  const targets = effectiveGoals();
  const goals = FBLA.buildGoalTracking(events, targets);
  document.getElementById('goalGrid').innerHTML = goals.map(goal => `
    <div class="goal-card">
      <div class="section-label">${goal.label}</div>
      <div class="metric-value">${goal.current.toFixed(1)}</div>
      <div class="goal-progress"><span style="width:${goal.progress}%"></span></div>
      <div class="small-note">Target ${goal.target} | Remaining ${goal.remaining.toFixed(1)}</div>
    </div>
  `).join('');

  document.getElementById('goalAttendance').value = targets.averageAttendance;
  document.getElementById('goalQuality').value = targets.averageQualityScore;
  document.getElementById('goalRetention').value = targets.averageRetentionScore;
  document.getElementById('goalEvents').value = targets.totalEvents;
}

function upsertChart(key, elementId, config) {
  if (state.charts[key]) state.charts[key].destroy();
  state.charts[key] = new Chart(document.getElementById(elementId), config);
}

function renderCharts(events) {
  const series = FBLA.buildMonthlySeries(events, state.activeYear === 'all' ? 'all' : state.activeYear);
  upsertChart('attendanceTrend', 'attendanceTrend', {
    type: state.activeYear === 'all' ? 'line' : 'bar',
    data: {
      labels: FBLA.FBLA_MONTH_ORDER,
      datasets: series.map((entry, index) => ({
        label: entry.label,
        data: entry.attendance,
        borderColor: ['#66b3ff', '#8fffe7', '#ffcf5a'][index % 3],
        backgroundColor: ['rgba(102,179,255,0.22)', 'rgba(143,255,231,0.22)', 'rgba(255,207,90,0.22)'][index % 3],
        fill: false,
        tension: 0.3
      }))
    },
    options: { responsive: true, maintainAspectRatio: false }
  });

  upsertChart('qualityTrend', 'qualityTrend', {
    type: 'line',
    data: {
      labels: FBLA.FBLA_MONTH_ORDER,
      datasets: series.map((entry, index) => ({
        label: `${entry.label} Quality`,
        data: entry.quality,
        borderColor: ['#8fffe7', '#66b3ff', '#ffcf5a'][index % 3],
        backgroundColor: ['#8fffe7', '#66b3ff', '#ffcf5a'][index % 3],
        fill: false,
        tension: 0.3
      }))
    },
    options: { responsive: true, maintainAspectRatio: false }
  });

  const typePerformance = FBLA.buildTypePerformance(events).slice(0, 6);
  upsertChart('typePerformance', 'typePerformance', {
    type: 'bar',
    data: {
      labels: typePerformance.map(entry => entry.type),
      datasets: [{
        label: 'Quality Score',
        data: typePerformance.map(entry => Number(entry.avgQualityScore.toFixed(1))),
        backgroundColor: 'rgba(102,179,255,0.55)',
        borderColor: '#66b3ff'
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
  });

  const sortedEvents = [...events].sort((a, b) => a._sortDate - b._sortDate).slice(-8);
  upsertChart('predictionVsActual', 'predictionVsActual', {
    type: 'line',
    data: {
      labels: sortedEvents.map(event => event['Event Name']),
      datasets: [
        { label: 'Actual', data: sortedEvents.map(event => event.Attendance), borderColor: '#8fffe7', backgroundColor: '#8fffe7', fill: false, tension: 0.28 },
        { label: 'Predicted', data: sortedEvents.map(event => Number(event.PredictedAttendance.toFixed(0))), borderColor: '#ffcf5a', backgroundColor: '#ffcf5a', fill: false, tension: 0.28 }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });
}

function renderRecommendations(events) {
  document.getElementById('recommendationList').innerHTML = FBLA.buildRecommendations(events).map(item => `<div class="insight-card"><div class="section-label">${item.title}</div><p>${item.detail}</p></div>`).join('');
}

function renderOfficerCommandGrid() {
  const sections = [
    {
      id: 'president-tools',
      title: 'President',
      summary: 'Lead agendas, district communication, volunteer coordination, and chapter execution from one command lane.',
      features: [
        'Executive Dashboard for chapter pulse, risk alerts, and goal tracking',
        'Executive Reports for the Local Chapter Business Report and district-ready summaries',
        'Volunteer campaign tracker for Fish Camp, Open House, and 8th Grade Parent Night',
        'Officer accountability checklist for adviser check-ins and officer follow-through',
        'Meeting agenda builder for Monday officer meetings and General Meetings',
        'Business partner pipeline for Chamber, Rotary, boosters, and parent volunteers'
      ],
      links: [
        { href: 'start.html', label: 'Open Executive Dashboard' },
        { href: 'executive-reports.html', label: 'Open Executive Reports' },
        { href: 'strategy.html', label: 'Open Strategy & Takeaways' }
      ]
    },
    {
      id: 'executive-vp-tools',
      title: 'Executive VP',
      summary: 'Run recognition, awards, committees, workshop planning, and chapter-wide special programs.',
      features: [
        'Awards pipeline for Champion Chapter, Vernon Payne, and recognition milestones',
        'Dinner and installation program planner',
        'Freshman Ambassador oversight tracker and mentoring notes',
        'FBLA Week and chapter charity planning workspace',
        'Workshop idea backlog with monthly presentation prompts',
        'Committee and speaker coordination board for general meetings'
      ],
      links: [
        { href: 'strategy.html', label: 'Open Strategy & Takeaways' },
        { href: 'executive-reports.html', label: 'Open Executive Reports' }
      ]
    },
    {
      id: 'community-service-tools',
      title: 'Community Service',
      summary: 'Organize service events, signups, reminder outreach, and impact-first partner selection.',
      features: [
        'Proximity Impact Engine for local service lead discovery',
        'Service opportunity shortlist ranked by distance, fit, and readiness',
        'Signup and attendance operations for service-day check-in',
        'Two-day reminder workflow for interested members',
        'Points verification support for community service credit',
        'Chapter Handbook project planning support'
      ],
      links: [
        { href: 'opportunities.html', label: 'Open Proximity Impact Engine' }
      ]
    },
    {
      id: 'membership-tools',
      title: 'Membership',
      summary: 'Support recruiting, sign-ins, outreach, recognition, and member feedback collection.',
      features: [
        'Feedback Form for post-event response collection',
        'Recruitment campaign tracker for Fish Camp and recruiting pushes',
        'Membership spreadsheet and contact readiness workflow',
        'Paid-event attendee list support',
        'Birthday and top-recruiter recognition planning',
        'T-shirt distribution and onboarding checklist'
      ],
      links: [
        { href: 'form.html', label: 'Open Feedback Form' },
        { href: 'start.html', label: 'Open Executive Dashboard' }
      ]
    },
    {
      id: 'socials-tools',
      title: 'Socials',
      summary: 'Plan member socials, officer socials, chapter dinners, and inter-chapter events with clearer timing data.',
      features: [
        'Social calendar tracker for Member, Christmas, Easter, and officer socials',
        'Food, drink, and door-prize planning checklist',
        'Cross-chapter event planning lane',
        'Timing insights from Intelligence Lab to choose stronger event windows',
        'Budget visibility with Treasurer-facing handoff support'
      ],
      links: [
        { href: 'charts.html', label: 'Open Intelligence Lab' },
        { href: 'finance.html', label: 'Open Finance Tracker' }
      ]
    },
    {
      id: 'historian-tools',
      title: 'Historian',
      summary: 'Keep media, scrapbook inputs, apparel tasks, and display materials organized around chapter events.',
      features: [
        'Photo capture checklist tied to every major event',
        'Scrapbook source library for state submission prep',
        'T-shirt design and vendor ordering tracker',
        'Bulletin board, FBLA table, and Rotunda display refresh queue',
        'Social content prompt list for Instagram and Facebook',
        'Shared media collection support for articles and reports'
      ],
      links: [
        { href: 'executive-reports.html', label: 'Open Executive Reports' },
        { href: 'help.html', label: 'Open Help' }
      ]
    },
    {
      id: 'treasurer-tools',
      title: 'Treasurer',
      summary: 'Track deposits, receipts, net event costs, and chapter exposure with event-level detail.',
      features: [
        'Finance Tracker for weekly counting, receipts, and deposit support',
        'Gross vs covered amount visibility for every event',
        'Cost-per-member and category breakdown analysis',
        'Financial section support for the Local Chapter Business Report',
        'School Store handoff visibility for after-school assistance'
      ],
      links: [
        { href: 'finance.html', label: 'Open Finance Tracker' },
        { href: 'executive-reports.html', label: 'Open Executive Reports' }
      ]
    },
    {
      id: 'secretary-tools',
      title: 'Secretary',
      summary: 'Protect the chapter record: points, minutes, sign-ins, agendas, and member awards.',
      features: [
        'Points tracking support and reward planning',
        'Member of the Month workflow',
        'Meeting minutes and agenda archive checklist',
        'Binder-ready sign-in sheet workflow for meetings, socials, service, and School Store',
        'Business report support through structured records'
      ],
      links: [
        { href: 'executive-reports.html', label: 'Open Executive Reports' },
        { href: 'help.html', label: 'Open Help' }
      ]
    },
    {
      id: 'public-relations-tools',
      title: 'Public Relations',
      summary: 'Coordinate visibility, flyers, reminders, thank-you correspondence, and meeting setup execution.',
      features: [
        'Flyer release cadence and approval checklist',
        'General meeting banner and room setup tracker',
        'Door-prize and correspondence planner',
        'Calling committee coordination support',
        'Visibility campaign ideas informed by event performance data'
      ],
      links: [
        { href: 'strategy.html', label: 'Open Strategy & Takeaways' },
        { href: 'help.html', label: 'Open Help' }
      ]
    },
    {
      id: 'reporter-tools',
      title: 'Reporter',
      summary: 'Turn chapter activity into newsletters, articles, and recruitment storytelling.',
      features: [
        'Twice-monthly newsletter cadence support',
        'Article sourcing checklist for Texan, Cougar News, and outside publications',
        'Publicity idea queue backed by chapter performance highlights',
        'Photo handoff coordination with Historian'
      ],
      links: [
        { href: 'executive-reports.html', label: 'Open Executive Reports' },
        { href: 'start.html', label: 'Open Executive Dashboard' }
      ]
    },
    {
      id: 'school-store-tools',
      title: 'School Store',
      summary: 'Coordinate volunteers, store coverage, and operating support with cleaner visibility.',
      features: [
        'Volunteer schedule planner for officers and Freshman Ambassadors',
        'Store shift records and after-school assistance tracking',
        'Inventory, deposits, and sales coordination handoff with Treasurer'
      ],
      links: [
        { href: 'finance.html', label: 'Open Finance Tracker' }
      ]
    },
    {
      id: 'freshman-ambassador-tools',
      title: 'Freshman Ambassadors',
      summary: 'Create a clear officer-training lane for outreach, event support, and FBLA Week execution.',
      features: [
        'Mentorship and officer-training support',
        'Contact workflow for member outreach',
        'General meeting greeter and agenda handout checklist',
        'Event support tracker for workshops, district, and state events',
        'FBLA Week planning handoff with Executive VP'
      ],
      links: [
        { href: 'strategy.html', label: 'Open Strategy & Takeaways' },
        { href: 'start.html#executive-vp-tools', label: 'Jump to Executive VP' }
      ]
    }
  ];

  const container = document.getElementById('officerCommandGrid');
  if (!container) return;

  container.innerHTML = sections.map(section => `
    <article class="officer-card" id="${section.id}">
      <div class="section-label">Officer Position</div>
      <div class="metric-value">${section.title}</div>
      <p>${section.summary}</p>
      <ul>
        ${section.features.map(feature => `<li>${feature}</li>`).join('')}
      </ul>
      <div class="officer-link-row">
        ${section.links.map(link => `<a class="officer-link" href="${link.href}">${link.label}</a>`).join('')}
      </div>
    </article>
  `).join('');
}

function renderBestWorst(events) {
  const insights = FBLA.buildEventInsights(events);
  document.getElementById('bestWorst').innerHTML = `
    <div class="event-card">
      <div class="section-label">Best Performing Event</div>
      <div class="metric-value">${insights.best ? insights.best['Event Name'] : 'N/A'}</div>
      <p>${insights.bestInsight}</p>
    </div>
    <div class="event-card">
      <div class="section-label">Needs Attention</div>
      <div class="metric-value">${insights.worst ? insights.worst['Event Name'] : 'N/A'}</div>
      <p>${insights.worstInsight}</p>
    </div>
  `;
}

function sortEvents(events) {
  const sorted = [...events];
  if (state.sortBy === 'date') return sorted.sort((a, b) => a._sortDate - b._sortDate);
  if (state.sortBy === 'engagement') return sorted.sort((a, b) => b.EngagementIndex - a.EngagementIndex);
  if (state.sortBy === 'attendance') return sorted.sort((a, b) => b.Attendance - a.Attendance);
  if (state.sortBy === 'prediction') return sorted.sort((a, b) => b.PredictedAttendance - a.PredictedAttendance);
  if (state.sortBy === 'retention') return sorted.sort((a, b) => b.RetentionScore - a.RetentionScore);
  return sorted.sort((a, b) => b.QualityScore - a.QualityScore);
}

function renderEventLibrary(events) {
  document.getElementById('eventLibrary').innerHTML = sortEvents(events).map(event => `
    <div class="event-card" data-event="${event['Event Name']}|${event.Date}|${event._sourceYearKey}" tabindex="0">
      <div class="section-label">${event._sourceLabel} | ${event.ClusterLabel}</div>
      <div class="metric-value">${event['Event Name']}</div>
      <p><b>Date:</b> ${event.Date} | <b>Day:</b> ${event._weekday}</p>
      <div class="event-badges">
        <span class="badge">${event['Event Type']}</span>
        <span class="badge">Quality ${event.QualityScore.toFixed(1)}</span>
        <span class="badge">Engagement ${event.EngagementIndex.toFixed(1)}</span>
        <span class="badge">Retention ${event.RetentionScore.toFixed(1)}</span>
      </div>
      <div>${(event.TopThemes || []).map(theme => `<span class="theme-chip">${theme}</span>`).join('')}</div>
      <p>${event.Attendance} actual attendance | predicted ${event.PredictedAttendance.toFixed(0)} (${event.PredictionConfidenceLabel})</p>
      <p><b>Engagement Index Bar:</b> ${event.EngagementIndex.toFixed(1)}</p>
      <div class="bar-track">
        <div
          class="bar-fill engagement-bar"
          role="img"
          aria-label="Engagement Index ${event.EngagementIndex.toFixed(1)} out of 100 for ${event['Event Name']}"
          data-width="${event.EngagementIndex.toFixed(1)}"
          style="width:0%"
        ></div>
      </div>
    </div>
  `).join('');

  document.querySelectorAll('#eventLibrary .event-card').forEach(card => {
    card.onclick = () => openModal(card.dataset.event);
    const bar = card.querySelector('.engagement-bar');
    const animateIn = () => { if (bar) bar.style.width = `${bar.dataset.width}%`; };
    const animateOut = () => { if (bar) bar.style.width = '0%'; };
    card.addEventListener('mouseenter', animateIn);
    card.addEventListener('mouseleave', animateOut);
    card.addEventListener('focus', animateIn);
    card.addEventListener('blur', animateOut);
    card.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openModal(card.dataset.event);
      }
    });
  });
}

function openModal(key) {
  const [name, date, year] = key.split('|');
  const event = state.allEvents.find(entry => entry['Event Name'] === name && entry.Date === date && entry._sourceYearKey === year);
  if (!event) return;
  document.getElementById('modalTitle').textContent = `${event['Event Name']} • ${event.Date} • ${event._sourceLabel}`;
  document.getElementById('modalMeta').innerHTML = `
    <div class="metric-card"><div class="metric-label">Quality Score</div><div class="metric-value">${event.QualityScore.toFixed(1)}</div></div>
    <div class="metric-card"><div class="metric-label">Engagement Index</div><div class="metric-value">${event.EngagementIndex.toFixed(1)}</div></div>
    <div class="metric-card"><div class="metric-label">Predicted Attendance</div><div class="metric-value">${event.PredictedAttendance.toFixed(0)}</div></div>
    <div class="metric-card"><div class="metric-label">Retention Score</div><div class="metric-value">${event.RetentionScore.toFixed(1)}</div></div>
    <div class="metric-card"><div class="metric-label">Cluster</div><div class="metric-value">${event.ClusterLabel}</div></div>
  `;
  document.getElementById('modalDetails').innerHTML = `
    <p><b>Date:</b> ${event.Date} | <b>Type:</b> ${event['Event Type']} | <b>Weekday:</b> ${event._weekday}</p>
    <p><b>Attendance:</b> ${event.Attendance} | <b>Confidence Range:</b> ${event.PredictionLow.toFixed(0)} - ${event.PredictionHigh.toFixed(0)}</p>
    <p><b>Engagement Index:</b> ${event.EngagementIndex.toFixed(1)} | <b>Retention Score:</b> ${event.RetentionScore.toFixed(1)} | <b>Quality Score:</b> ${event.QualityScore.toFixed(1)}</p>
    <div class="bar-track" aria-hidden="true">
      <div
        class="bar-fill modal-engagement-bar"
        role="img"
        aria-label="Engagement Index ${event.EngagementIndex.toFixed(1)} out of 100 for ${event['Event Name']}"
        data-width="${event.EngagementIndex.toFixed(1)}"
        style="width:0%"
      ></div>
    </div>
    <p><b>Why this prediction:</b> ${event.PredictionWhy.join(' ')}</p>
    <p><b>Anonymous attendee mix:</b> ${(event.FirstTimerShare * 100).toFixed(0)}% first-time, ${(event.ReturningRate * 100).toFixed(0)}% returning, ${(event.RecentParticipationRate * 100).toFixed(0)}% attended in the last 30 days.</p>
    <p><b>AI comment themes:</b> ${(event.TopThemes || []).length ? event.TopThemes.join(', ') : 'No strong comment themes detected yet.'}</p>
  `;
  document.getElementById('modalCommentsBody').innerHTML = event._responses.length ? event._responses.map(response => `<tr><td>${response.Timestamp || ''}</td><td>${response.Rating || ''}</td><td>${response.Comment || ''}</td><td>${response['Would you attend again?'] || ''}</td></tr>`).join('') : '<tr><td colspan="4">No comments available for this event.</td></tr>';
  document.getElementById('eventModal').style.display = 'block';
  const modalBar = document.querySelector('.modal-engagement-bar');
  if (modalBar) {
    requestAnimationFrame(() => {
      modalBar.style.width = `${modalBar.dataset.width}%`;
    });
  }
}

function renderAll() {
  const events = getVisibleEvents();
  renderMetrics(events);
  renderExecutiveSummary(events);
  renderAlerts(events);
  renderGoals(events);
  renderCharts(events);
  renderRecommendations(events);
  renderBestWorst(events);
  // renderOfficerCommandGrid();
  renderEventLibrary(events);
}

// Goals are shared across officers through Firestore so everyone tracks the same targets.
async function connectSharedGoals() {
  const store = window.FBLAAuth?.store;
  if (!store || !window.FBLAAuth?.ready) return;
  await window.FBLAAuth.ready();
  const localGoals = readLocalGoals();
  let shared = await store.read(GOALS_STORE_KEY, null);
  if (!shared && Object.keys(localGoals).length) {
    // First officer to open the dashboard after this update shares the goals they had saved.
    shared = await store.ensure(GOALS_STORE_KEY, localGoals);
  }
  if (shared && typeof shared === 'object') {
    state.goals = shared;
    renderGoals(getVisibleEvents());
  }
  store.subscribe([GOALS_STORE_KEY], async () => {
    const latest = await store.read(GOALS_STORE_KEY, null);
    if (latest && typeof latest === 'object') {
      state.goals = latest;
      renderGoals(getVisibleEvents());
    }
  });
}

async function initializeDashboard() {
  const data = await FBLA.loadAllData();
  state.configGoals = data.config?.goals || {};
  state.allEvents = data.events;
  populateFilters(data.years, data.events);
  renderStatus(data.sources);
  renderAll();

  document.getElementById('yearSelect').onchange = event => { state.activeYear = event.target.value; renderAll(); };
  document.getElementById('monthSelect').onchange = event => { state.activeMonth = event.target.value; renderAll(); };
  document.getElementById('sortSelect').onchange = event => { state.sortBy = event.target.value; renderEventLibrary(getVisibleEvents()); };
  document.getElementById('saveGoals').onclick = async () => {
    const fallback = { ...FBLA.DEFAULT_CONFIG.goals, ...state.configGoals };
    state.goals = {
      averageAttendance: Number(document.getElementById('goalAttendance').value) || fallback.averageAttendance,
      averageQualityScore: Number(document.getElementById('goalQuality').value) || fallback.averageQualityScore,
      averageRetentionScore: Number(document.getElementById('goalRetention').value) || fallback.averageRetentionScore,
      totalEvents: Number(document.getElementById('goalEvents').value) || fallback.totalEvents
    };
    localStorage.setItem('fbla-goals', JSON.stringify(state.goals));
    renderGoals(getVisibleEvents());
    try {
      if (window.FBLAAuth?.store) await window.FBLAAuth.store.write(GOALS_STORE_KEY, state.goals);
    } catch (error) {
      console.error('Shared goals save failed:', error);
      window.alert('Goals were saved on this device but could not be shared with other officers. Check your connection and save again.');
    }
  };

  connectSharedGoals().catch(error => console.error('Shared goals unavailable:', error));

  if (data.refreshIntervalMs > 0) {
    window.setInterval(async () => {
      try {
        const refreshed = await FBLA.loadAllData();
        state.configGoals = refreshed.config?.goals || state.configGoals;
        state.allEvents = refreshed.events;
        populateFilters(refreshed.years, refreshed.events);
        renderStatus(refreshed.sources);
        renderAll();
      } catch (error) {
        console.error('Scheduled data refresh failed; keeping the last loaded data.', error);
      }
    }, data.refreshIntervalMs);
  }
}

initializeDashboard();

document.getElementById('modalClose').onclick = () => { document.getElementById('eventModal').style.display = 'none'; };
