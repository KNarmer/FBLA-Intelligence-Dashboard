const FBLA_LAB = window.FBLADashboardData;
const labState = {
  allEvents: [],
  activeYear: 'all',
  activeMonth: 'All',
  activeType: 'All',
  charts: {}
};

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
      <p>${timing.bestWeekday ? `${timing.bestWeekday.label} is currently the best-performing day.` : 'Not enough date data yet.'}</p>
    </div>
    <div class="insight-card">
      <div class="section-label">Optimal Time</div>
      <p>${timing.hasTimeData && timing.bestTimeBucket ? `${timing.bestTimeBucket.label} is currently the strongest time bucket.` : 'No time-of-day data yet, but the engine is ready if you add it later.'}</p>
    </div>
  `;

  const typePerformance = FBLA_LAB.buildTypePerformance(events);
  document.getElementById('typePerformanceTable').innerHTML = `
    <table>
      <thead><tr><th>Type</th><th>Events</th><th>Attendance</th><th>Quality</th><th>Retention</th><th>Consistency</th></tr></thead>
      <tbody>${typePerformance.map(entry => `<tr><td>${entry.type}</td><td>${entry.count}</td><td>${entry.avgAttendance.toFixed(0)}</td><td>${entry.avgQualityScore.toFixed(1)}</td><td>${entry.avgRetentionScore.toFixed(1)}</td><td>${entry.consistency.toFixed(0)}%</td></tr>`).join('')}</tbody>
    </table>
  `;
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
    <div class="metric-card"><div class="metric-label">Predicted Attendance</div><div class="metric-value">${result.prediction.toFixed(0)}</div><div class="metric-meta">Range ${result.low.toFixed(0)} - ${result.high.toFixed(0)}</div></div>
    <div class="metric-card"><div class="metric-label">Confidence</div><div class="metric-value">${result.confidenceLabel}</div><div class="metric-meta">${(result.confidence * 100).toFixed(0)}% confidence</div></div>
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

  document.getElementById('abOutput').innerHTML = `
    <div class="insight-card"><div class="section-label">A/B Result</div><p>${result.summary}</p></div>
    <div class="table-shell">
      <table>
        <thead><tr><th>Format</th><th>Avg Attendance</th><th>Quality</th><th>Retention</th></tr></thead>
        <tbody>
          <tr><td>Format A</td><td>${result.metricsA.attendance.toFixed(0)}</td><td>${result.metricsA.quality.toFixed(1)}</td><td>${result.metricsA.retention.toFixed(1)}</td></tr>
          <tr><td>Format B</td><td>${result.metricsB.attendance.toFixed(0)}</td><td>${result.metricsB.quality.toFixed(1)}</td><td>${result.metricsB.retention.toFixed(1)}</td></tr>
        </tbody>
      </table>
    </div>
  `;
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
