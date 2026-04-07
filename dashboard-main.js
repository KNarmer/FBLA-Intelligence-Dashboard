const FBLA = window.FBLADashboardData;
const state = {
  allEvents: [],
  activeYear: 'all',
  activeMonth: 'All',
  activeType: 'All',
  sortBy: 'date',
  charts: {},
  goals: JSON.parse(localStorage.getItem('fbla-goals') || '{}')
};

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
  const goals = FBLA.buildGoalTracking(events, state.goals);
  document.getElementById('goalGrid').innerHTML = goals.map(goal => `
    <div class="goal-card">
      <div class="section-label">${goal.label}</div>
      <div class="metric-value">${goal.current.toFixed(1)}</div>
      <div class="goal-progress"><span style="width:${goal.progress}%"></span></div>
      <div class="small-note">Target ${goal.target} | Remaining ${goal.remaining.toFixed(1)}</div>
    </div>
  `).join('');

  document.getElementById('goalAttendance').value = state.goals.averageAttendance || FBLA.DEFAULT_CONFIG.goals.averageAttendance;
  document.getElementById('goalQuality').value = state.goals.averageQualityScore || FBLA.DEFAULT_CONFIG.goals.averageQualityScore;
  document.getElementById('goalRetention').value = state.goals.averageRetentionScore || FBLA.DEFAULT_CONFIG.goals.averageRetentionScore;
  document.getElementById('goalEvents').value = state.goals.totalEvents || FBLA.DEFAULT_CONFIG.goals.totalEvents;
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
  renderEventLibrary(events);
}

async function initializeDashboard() {
  const data = await FBLA.loadAllData();
  state.allEvents = data.events;
  populateFilters(data.years, data.events);
  renderStatus(data.sources);
  renderAll();

  document.getElementById('yearSelect').onchange = event => { state.activeYear = event.target.value; renderAll(); };
  document.getElementById('monthSelect').onchange = event => { state.activeMonth = event.target.value; renderAll(); };
  document.getElementById('sortSelect').onchange = event => { state.sortBy = event.target.value; renderEventLibrary(getVisibleEvents()); };
  document.getElementById('saveGoals').onclick = () => {
    state.goals = {
      averageAttendance: Number(document.getElementById('goalAttendance').value) || FBLA.DEFAULT_CONFIG.goals.averageAttendance,
      averageQualityScore: Number(document.getElementById('goalQuality').value) || FBLA.DEFAULT_CONFIG.goals.averageQualityScore,
      averageRetentionScore: Number(document.getElementById('goalRetention').value) || FBLA.DEFAULT_CONFIG.goals.averageRetentionScore,
      totalEvents: Number(document.getElementById('goalEvents').value) || FBLA.DEFAULT_CONFIG.goals.totalEvents
    };
    localStorage.setItem('fbla-goals', JSON.stringify(state.goals));
    renderGoals(getVisibleEvents());
  };

  if (data.refreshIntervalMs > 0) {
    window.setInterval(async () => {
      const refreshed = await FBLA.loadAllData();
      state.allEvents = refreshed.events;
      populateFilters(refreshed.years, refreshed.events);
      renderStatus(refreshed.sources);
      renderAll();
    }, data.refreshIntervalMs);
  }
}

initializeDashboard();

document.getElementById('modalClose').onclick = () => { document.getElementById('eventModal').style.display = 'none'; };
const sidebar = document.getElementById('sidebar');
const sidebarToggle = document.getElementById('sidebarToggle');
const mainContent = document.getElementById('mainContent');
sidebarToggle.onclick = () => {
  sidebar.classList.toggle('collapsed');
  mainContent.classList.toggle('expanded');
  sidebarToggle.textContent = sidebar.classList.contains('collapsed') ? '☰' : '✕';
};
