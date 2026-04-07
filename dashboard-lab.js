const FBLA_LAB = window.FBLADashboardData;
const labState = {
  allEvents: [],
  activeYear: 'all',
  activeMonth: 'All',
  activeType: 'All',
  charts: {}
};

function formatNumber(value) {
  return Number.isFinite(value) ? value.toFixed(0) : '0';
}

function formatDecimal(value) {
  return Number.isFinite(value) ? value.toFixed(1) : '0.0';
}

function formatPercent(value) {
  return Number.isFinite(value) ? `${value.toFixed(0)}%` : '0%';
}

function labEvents() {
  return FBLA_LAB.filterEvents(labState.allEvents, { yearKey: labState.activeYear, month: labState.activeMonth, type: labState.activeType });
}

function fillLabFilters(years, events) {
  const yearSelect = document.getElementById('labYear');
  yearSelect.innerHTML = '<option value="all">All Years</option>';
  years.forEach(year => yearSelect.insertAdjacentHTML('beforeend', `<option value="${year.yearKey}">${year.label}</option>`));
  yearSelect.value = labState.activeYear;

  const monthSelect = document.getElementById('labMonth');
  monthSelect.innerHTML = '<option value="All">All Months</option>';
  FBLA_LAB.sortFblaMonths([...new Set(events.map(event => event['Month Name']))]).forEach(month => monthSelect.insertAdjacentHTML('beforeend', `<option value="${month}">${month}</option>`));
  monthSelect.value = labState.activeMonth;

  const typeSelect = document.getElementById('labType');
  typeSelect.innerHTML = '<option value="All">All Types</option>';
  [...new Set(events.map(event => event['Event Type']))].sort().forEach(type => typeSelect.insertAdjacentHTML('beforeend', `<option value="${type}">${type}</option>`));
  typeSelect.value = labState.activeType;

  ['groupAType', 'groupBType', 'simType'].forEach(id => {
    const select = document.getElementById(id);
    select.innerHTML = '<option value="All">All Types</option>';
    [...new Set(events.map(event => event['Event Type']))].sort().forEach(type => select.insertAdjacentHTML('beforeend', `<option value="${type}">${type}</option>`));
  });

  ['groupAMonth', 'groupBMonth', 'simMonth'].forEach(id => {
    const select = document.getElementById(id);
    select.innerHTML = '<option value="All">All Months</option>';
    FBLA_LAB.sortFblaMonths([...new Set(events.map(event => event['Month Name']))]).forEach(month => select.insertAdjacentHTML('beforeend', `<option value="${month}">${month}</option>`));
  });
}

function setLabStatus(sources) {
  document.getElementById('labStatus').textContent = sources.map(source => `${source.label}: ${source.eventCount} events`).join(' | ');
}

function chart(key, elementId, config) {
  if (labState.charts[key]) labState.charts[key].destroy();
  labState.charts[key] = new Chart(document.getElementById(elementId), config);
}

function renderLabCharts(events) {
  const retentionSeries = FBLA_LAB.buildMonthlySeries(events, labState.activeYear === 'all' ? 'all' : labState.activeYear);
  chart('retentionMonthly', 'retentionMonthly', {
    type: 'line',
    data: {
      labels: FBLA_LAB.FBLA_MONTH_ORDER,
      datasets: retentionSeries.map((entry, index) => ({ label: entry.label, data: entry.retention, borderColor: ['#8fffe7', '#66b3ff', '#ffcf5a'][index % 3], fill: false, tension: 0.3 }))
    },
    options: { responsive: true, maintainAspectRatio: false }
  });

  const clustered = [...events].sort((a, b) => b.QualityScore - a.QualityScore).slice(0, 10);
  chart('clusterChart', 'clusterChart', {
    type: 'scatter',
    data: {
      datasets: ['Flagship Growth Events', 'Retention Builders', 'At-Risk / Experimental Events', 'General Performance Cluster'].map((clusterLabel, index) => ({
        label: clusterLabel,
        data: clustered.filter(event => event.ClusterLabel === clusterLabel).map(event => ({ x: Number(event.RetentionScore.toFixed(1)), y: Number(event.QualityScore.toFixed(1)) })),
        backgroundColor: ['#66b3ff', '#8fffe7', '#ff6f7d', '#ffcf5a'][index % 4]
      }))
    },
    options: { responsive: true, maintainAspectRatio: false }
  });

  const monthPerformance = FBLA_LAB.buildMonthPerformance(events);
  chart('seasonalityChart', 'seasonalityChart', {
    type: 'bar',
    data: {
      labels: monthPerformance.map(entry => entry.month),
      datasets: [{ label: 'Average Attendance', data: monthPerformance.map(entry => Number(entry.avgAttendance.toFixed(0))), backgroundColor: 'rgba(102,179,255,0.5)' }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
  });

  const typePerformance = FBLA_LAB.buildTypePerformance(events);
  chart('typeCompare', 'typeCompare', {
    type: 'radar',
    data: {
      labels: typePerformance.slice(0, 5).map(entry => entry.type),
      datasets: [
        { label: 'Quality', data: typePerformance.slice(0, 5).map(entry => Number(entry.avgQualityScore.toFixed(1))), borderColor: '#66b3ff', backgroundColor: 'rgba(102,179,255,0.18)' },
        { label: 'Retention', data: typePerformance.slice(0, 5).map(entry => Number(entry.avgRetentionScore.toFixed(1))), borderColor: '#8fffe7', backgroundColor: 'rgba(143,255,231,0.16)' }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });
}

function renderInsights(events) {
  const timing = FBLA_LAB.buildTimingInsights(events);
  document.getElementById('timingDetector').innerHTML = `
    <div class="insight-card">
      <div class="section-label">Optimal Day</div>
      <p>${timing.bestWeekday ? `${timing.bestWeekday.label} is currently the best-performing day with ${formatDecimal(timing.bestWeekday.avgQualityScore)} average quality.` : 'Not enough date data yet.'}</p>
    </div>
    <div class="insight-card">
      <div class="section-label">Optimal Time</div>
      <p>${timing.hasTimeData && timing.bestTimeBucket ? `${timing.bestTimeBucket.label} is currently the strongest time bucket with ${formatNumber(timing.bestTimeBucket.avgAttendance)} average attendance.` : 'No time-of-day data yet, but the engine is ready if you add it later.'}</p>
    </div>
    <div class="insight-card">
      <div class="section-label">Timing Readiness</div>
      <p>${timing.hasTimeData ? 'Time data is present, so the detector is using both weekday and time-bucket signals.' : 'The detector is currently relying on weekday/date patterns only because event time data is still limited.'}</p>
    </div>
  `;

  const typePerformance = FBLA_LAB.buildTypePerformance(events);
  const topTypes = typePerformance.slice(0, 6);
  const bestQuality = [...typePerformance].sort((a, b) => b.avgQualityScore - a.avgQualityScore)[0];
  const bestRetention = [...typePerformance].sort((a, b) => b.avgRetentionScore - a.avgRetentionScore)[0];
  const mostStable = [...typePerformance].sort((a, b) => b.consistency - a.consistency)[0];

  chart('typePerformanceDeepDive', 'typePerformanceDeepDive', {
    type: 'bar',
    data: {
      labels: topTypes.map(entry => entry.type),
      datasets: [
        { label: 'Quality', data: topTypes.map(entry => Number(entry.avgQualityScore.toFixed(1))), backgroundColor: 'rgba(0, 61, 165, 0.72)', borderColor: '#003da5' },
        { label: 'Retention', data: topTypes.map(entry => Number(entry.avgRetentionScore.toFixed(1))), backgroundColor: 'rgba(255, 184, 28, 0.72)', borderColor: '#ffb81c' },
        { label: 'Consistency', data: topTypes.map(entry => Number(entry.consistency.toFixed(1))), backgroundColor: 'rgba(10, 135, 84, 0.62)', borderColor: '#0a8754' }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { y: { beginAtZero: true, max: 100 } }
    }
  });

  document.getElementById('typePerformanceHighlights').innerHTML = typePerformance.length ? `
    <div class="insight-card">
      <div class="section-label">Best Overall Format</div>
      <p>${bestQuality.type} leads on quality at ${formatDecimal(bestQuality.avgQualityScore)} with ${formatNumber(bestQuality.avgAttendance)} average attendance across ${bestQuality.count} event${bestQuality.count === 1 ? '' : 's'}.</p>
    </div>
    <div class="insight-card">
      <div class="section-label">Best Retention Builder</div>
      <p>${bestRetention.type} leads on retention at ${formatDecimal(bestRetention.avgRetentionScore)} and averages ${formatPercent(bestRetention.avgReturnIntent * 100)} return intent.</p>
    </div>
    <div class="insight-card">
      <div class="section-label">Most Stable Format</div>
      <p>${mostStable.type} is the most consistent at ${formatPercent(mostStable.consistency)} attendance stability, which makes it a strong planning anchor.</p>
    </div>
  ` : '<div class="insight-card"><div class="section-label">No type comparison yet</div><p>Add more event data to unlock event-type performance analysis.</p></div>';
}

function renderScenario() {
  const result = FBLA_LAB.buildScenarioPrediction(labEvents(), {
    eventType: document.getElementById('simType').value,
    monthName: document.getElementById('simMonth').value === 'All' ? FBLA_LAB.FBLA_MONTH_ORDER[0] : document.getElementById('simMonth').value,
    weekday: document.getElementById('simWeekday').value,
    timeBucket: document.getElementById('simTime').value,
    promotionStrength: document.getElementById('simPromo').value,
    yearKey: labState.activeYear
  });

  document.getElementById('scenarioOutput').innerHTML = `
    <div class="metric-card"><div class="metric-label">Predicted Attendance</div><div class="metric-value">${formatNumber(result.prediction)}</div><div class="metric-meta">Range ${formatNumber(result.low)} - ${formatNumber(result.high)}</div></div>
    <div class="metric-card"><div class="metric-label">Confidence</div><div class="metric-value">${result.confidenceLabel}</div><div class="metric-meta">${formatPercent(result.confidence * 100)} confidence</div></div>
    <div class="metric-card"><div class="metric-label">Strongest Driver</div><div class="metric-value">${result.strongestDriver}</div><div class="metric-meta">Top historical signal behind this forecast</div></div>
    <div class="insight-card"><div class="section-label">Why this prediction</div><p>${result.explanation.join(' ')}</p></div>
  `;
}

function renderABTest() {
  const result = FBLA_LAB.buildABTest(labEvents(), {
    groupAType: document.getElementById('groupAType').value,
    groupAMonth: document.getElementById('groupAMonth').value,
    groupBType: document.getElementById('groupBType').value,
    groupBMonth: document.getElementById('groupBMonth').value
  });

  const groupALabel = `${document.getElementById('groupAType').value} / ${document.getElementById('groupAMonth').value}`;
  const groupBLabel = `${document.getElementById('groupBType').value} / ${document.getElementById('groupBMonth').value}`;
  const qualityGap = result.metricsA.quality - result.metricsB.quality;
  const attendanceGap = result.metricsA.attendance - result.metricsB.attendance;
  const retentionGap = result.metricsA.retention - result.metricsB.retention;

  document.getElementById('abOutput').innerHTML = result.groupA.length && result.groupB.length ? `
    <div class="cards-grid">
      <div class="metric-card"><div class="metric-label">Current Winner</div><div class="metric-value">Format ${result.winner}</div><div class="metric-meta">${result.summary}</div></div>
      <div class="metric-card"><div class="metric-label">Sample Sizes</div><div class="metric-value">${result.groupA.length} vs ${result.groupB.length}</div><div class="metric-meta">Format A events vs Format B events</div></div>
      <div class="metric-card"><div class="metric-label">Quality Gap</div><div class="metric-value ${qualityGap >= 0 ? 'metric-positive' : 'metric-negative'}">${qualityGap >= 0 ? '+' : ''}${formatDecimal(qualityGap)}</div><div class="metric-meta">Format A minus Format B</div></div>
      <div class="metric-card"><div class="metric-label">Attendance Gap</div><div class="metric-value ${attendanceGap >= 0 ? 'metric-positive' : 'metric-negative'}">${attendanceGap >= 0 ? '+' : ''}${formatNumber(attendanceGap)}</div><div class="metric-meta">Average attendance difference</div></div>
    </div>
    <div class="split-grid" style="margin-top:18px;">
      <div class="insight-card">
        <div class="section-label">Format A Scope</div>
        <p>${groupALabel}</p>
        <div class="stat-list">
          <div class="stat-row"><span>Attendance</span><strong>${formatNumber(result.metricsA.attendance)}</strong></div>
          <div class="stat-row"><span>Quality</span><strong>${formatDecimal(result.metricsA.quality)}</strong></div>
          <div class="stat-row"><span>Retention</span><strong>${formatDecimal(result.metricsA.retention)}</strong></div>
        </div>
      </div>
      <div class="insight-card">
        <div class="section-label">Format B Scope</div>
        <p>${groupBLabel}</p>
        <div class="stat-list">
          <div class="stat-row"><span>Attendance</span><strong>${formatNumber(result.metricsB.attendance)}</strong></div>
          <div class="stat-row"><span>Quality</span><strong>${formatDecimal(result.metricsB.quality)}</strong></div>
          <div class="stat-row"><span>Retention</span><strong>${formatDecimal(result.metricsB.retention)}</strong></div>
        </div>
      </div>
    </div>
    <div class="insight-card" style="margin-top:18px;">
      <div class="section-label">Decision Readout</div>
      <p>${result.summary} The retention gap is ${retentionGap >= 0 ? '+' : ''}${formatDecimal(retentionGap)} points and the attendance gap is ${attendanceGap >= 0 ? '+' : ''}${formatNumber(attendanceGap)} attendees.</p>
    </div>
  ` : '<div class="insight-card"><div class="section-label">A/B comparison unavailable</div><p>Select two event segments that both have data so the comparison engine can produce a clean result.</p></div>';

  chart('abComparisonChart', 'abComparisonChart', {
    type: 'bar',
    data: {
      labels: ['Attendance', 'Quality', 'Retention'],
      datasets: [
        { label: 'Format A', data: [Number(result.metricsA.attendance.toFixed(1)), Number(result.metricsA.quality.toFixed(1)), Number(result.metricsA.retention.toFixed(1))], backgroundColor: 'rgba(0, 61, 165, 0.72)', borderColor: '#003da5' },
        { label: 'Format B', data: [Number(result.metricsB.attendance.toFixed(1)), Number(result.metricsB.quality.toFixed(1)), Number(result.metricsB.retention.toFixed(1))], backgroundColor: 'rgba(255, 184, 28, 0.72)', borderColor: '#ffb81c' }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false
    }
  });
}

function renderLab() {
  const events = labEvents();
  renderLabCharts(events);
  renderInsights(events);
  renderScenario();
  renderABTest();
}

async function initializeLab() {
  const data = await FBLA_LAB.loadAllData();
  labState.allEvents = data.events;
  fillLabFilters(data.years, data.events);
  setLabStatus(data.sources);
  renderLab();

  document.getElementById('labYear').onchange = event => { labState.activeYear = event.target.value; renderLab(); };
  document.getElementById('labMonth').onchange = event => { labState.activeMonth = event.target.value; renderLab(); };
  document.getElementById('labType').onchange = event => { labState.activeType = event.target.value; renderLab(); };
  ['simType', 'simMonth', 'simWeekday', 'simTime', 'simPromo', 'groupAType', 'groupAMonth', 'groupBType', 'groupBMonth'].forEach(id => {
    document.getElementById(id).onchange = () => renderLab();
  });
}

initializeLab();

const labSidebar = document.getElementById('sidebar');
const labSidebarToggle = document.getElementById('sidebarToggle');
const labMainContent = document.getElementById('mainContent');
labSidebarToggle.onclick = () => {
  labSidebar.classList.toggle('collapsed');
  labMainContent.classList.toggle('expanded');
  labSidebarToggle.textContent = labSidebar.classList.contains('collapsed') ? '☰' : '✕';
};
