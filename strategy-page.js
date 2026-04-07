const FBLA_STRATEGY = window.FBLADashboardData;
const strategyState = {
  allEvents: [],
  activeYear: 'all',
  charts: {}
};

function strategyEvents() {
  return FBLA_STRATEGY.filterEvents(strategyState.allEvents, { yearKey: strategyState.activeYear });
}

function strategyChart(key, elementId, config) {
  if (strategyState.charts[key]) strategyState.charts[key].destroy();
  strategyState.charts[key] = new Chart(document.getElementById(elementId), config);
}

function renderStrategyPage() {
  const events = strategyEvents();
  const weeklyBrief = FBLA_STRATEGY.buildWeeklyBrief(events);
  const themes = FBLA_STRATEGY.buildCommentThemeSummary(events);
  const recommendations = FBLA_STRATEGY.buildRecommendations(events);
  const timing = FBLA_STRATEGY.buildTimingInsights(events);

  document.getElementById('briefHeadline').textContent = weeklyBrief.headline;
  document.getElementById('briefBullets').innerHTML = weeklyBrief.bullets.map(item => `<li>${item}</li>`).join('');
  document.getElementById('strategyCards').innerHTML = recommendations.map(item => `<div class="insight-card"><div class="section-label">${item.title}</div><p>${item.detail}</p></div>`).join('');
  document.getElementById('takeawaysCards').innerHTML = `
    <div class="insight-card"><div class="section-label">Best Day Signal</div><p>${timing.bestWeekday ? `${timing.bestWeekday.label} is currently your best-performing day.` : 'Not enough date data yet.'}</p></div>
    <div class="insight-card"><div class="section-label">Best Time Signal</div><p>${timing.hasTimeData && timing.bestTimeBucket ? `${timing.bestTimeBucket.label} is the strongest current time bucket.` : 'Add time fields to event CSVs to unlock this insight.'}</p></div>
    <div class="insight-card"><div class="section-label">Theme Direction</div><p>${themes.length ? `${themes[0].theme} is the strongest comment theme right now.` : 'No comment themes detected yet.'}</p></div>
  `;

  strategyChart('themeChart', 'themeChart', {
    type: 'bar',
    data: {
      labels: themes.slice(0, 6).map(item => item.theme),
      datasets: [{ label: 'Theme Mentions', data: themes.slice(0, 6).map(item => item.count), backgroundColor: 'rgba(102,179,255,0.55)', borderColor: '#66b3ff' }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
  });

  const recent = [...events].sort((a, b) => a._sortDate - b._sortDate).slice(-6);
  strategyChart('briefTrend', 'briefTrend', {
    type: 'line',
    data: {
      labels: recent.map(event => `${event['Event Name']} (${event.Date})`),
      datasets: [
        { label: 'Quality', data: recent.map(event => Number(event.QualityScore.toFixed(1))), borderColor: '#8fffe7', backgroundColor: '#8fffe7', fill: false, tension: 0.28 },
        { label: 'Retention', data: recent.map(event => Number(event.RetentionScore.toFixed(1))), borderColor: '#ffcf5a', backgroundColor: '#ffcf5a', fill: false, tension: 0.28 }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });
}

async function initializeStrategy() {
  const data = await FBLA_STRATEGY.loadAllData();
  strategyState.allEvents = data.events;
  const yearSelect = document.getElementById('strategyYear');
  yearSelect.innerHTML = '<option value="all">All Years</option>';
  data.years.forEach(year => yearSelect.insertAdjacentHTML('beforeend', `<option value="${year.yearKey}">${year.label}</option>`));
  yearSelect.value = strategyState.activeYear;
  document.getElementById('strategyStatus').textContent = data.sources.map(source => `${source.label}: ${source.eventCount} events | ${source.responseCount} responses`).join(' | ');
  renderStrategyPage();
  yearSelect.onchange = event => { strategyState.activeYear = event.target.value; renderStrategyPage(); };
}

initializeStrategy();

const strategySidebar = document.getElementById('sidebar');
const strategySidebarToggle = document.getElementById('sidebarToggle');
const strategyMainContent = document.getElementById('mainContent');
strategySidebarToggle.onclick = () => {
  strategySidebar.classList.toggle('collapsed');
  strategyMainContent.classList.toggle('expanded');
  strategySidebarToggle.textContent = strategySidebar.classList.contains('collapsed') ? '☰' : '✕';
};
