const FBLA_REPORTS = window.FBLADashboardData;

const reportState = {
  data: null,
  report: null,
  chart: null
};

function safeNumber(value, digits = 0) {
  return Number.isFinite(value) ? value.toFixed(digits) : (0).toFixed(digits);
}

function wholeNumber(value) {
  return safeNumber(value, 0);
}

function oneDecimal(value) {
  return safeNumber(value, 1);
}

function percentFromRatio(value) {
  return `${wholeNumber((Number(value) || 0) * 100)}%`;
}

function formatPercentDelta(value) {
  const numeric = Number(value) || 0;
  return `${numeric >= 0 ? '+' : ''}${wholeNumber(numeric * 100)}%`;
}

function formatCurrency(value) {
  return `$${safeNumber(Number(value) || 0, 2)}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function setReportStatus(message) {
  const node = document.getElementById('reportStatus');
  if (node) node.textContent = message;
}

function renderLoading(message) {
  document.getElementById('reportsContainer').innerHTML = `
    <div class="loading">
      <div class="spinner"></div>
      <span>${escapeHtml(message)}</span>
    </div>
  `;
}

function renderEmptyState(message) {
  document.getElementById('reportsContainer').innerHTML = `
    <div class="report-section">
      <div class="insight-item">
        <div class="insight-title">No report data in this range</div>
        <div class="insight-description">${escapeHtml(message)}</div>
      </div>
    </div>
  `;
}

function sortByDate(records) {
  return [...records].sort((a, b) => (a._sortDate || 0) - (b._sortDate || 0));
}

function startOfDay(date) {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return value;
}

function endOfDay(date) {
  const value = new Date(date);
  value.setHours(23, 59, 59, 999);
  return value;
}

function dateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function semesterRange(referenceDate) {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  if (month >= 8) {
    return {
      start: startOfDay(new Date(year, 8, 1)),
      end: endOfDay(new Date(year, 11, 31)),
      label: 'Fall Semester'
    };
  }

  return {
    start: startOfDay(new Date(year, 0, 1)),
    end: endOfDay(new Date(year, 5, 30)),
    label: 'Spring Semester'
  };
}

function schoolYearRange(referenceDate) {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const startYear = month >= 8 ? year : year - 1;
  return {
    start: startOfDay(new Date(startYear, 8, 1)),
    end: endOfDay(new Date(startYear + 1, 7, 31)),
    label: `${startYear}-${String(startYear + 1).slice(-2)}`
  };
}

function quarterRange(referenceDate) {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const quarterIndex = Math.floor(month / 3);
  const startMonth = quarterIndex * 3;
  return {
    start: startOfDay(new Date(year, startMonth, 1)),
    end: endOfDay(new Date(year, startMonth + 3, 0)),
    label: `Q${quarterIndex + 1} ${year}`
  };
}

function currentMonthRange(referenceDate) {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  return {
    start: startOfDay(new Date(year, month, 1)),
    end: endOfDay(new Date(year, month + 1, 0)),
    label: referenceDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  };
}

function parseLocalDateInput(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(value);
}

function customRange() {
  const startInput = document.getElementById('customStartDate').value;
  const endInput = document.getElementById('customEndDate').value;
  if (!startInput || !endInput) {
    throw new Error('Select both custom dates before generating a custom report.');
  }

  // Date inputs give "YYYY-MM-DD". new Date() reads that as UTC midnight, which is the previous
  // evening in Texas, so the report window started and ended one day early. Read it as a local date.
  const start = startOfDay(parseLocalDateInput(startInput));
  const end = endOfDay(parseLocalDateInput(endInput));
  if (start > end) {
    throw new Error('The custom start date must be on or before the end date.');
  }

  return {
    start,
    end,
    label: `${start.toLocaleDateString()} - ${end.toLocaleDateString()}`
  };
}

function resolveRange(period) {
  const now = new Date();
  if (period === 'current') return currentMonthRange(now);
  if (period === 'quarter') return quarterRange(now);
  if (period === 'semester') return semesterRange(now);
  if (period === 'year') return schoolYearRange(now);
  return customRange();
}

function previousRange(currentRange) {
  const span = currentRange.end.getTime() - currentRange.start.getTime();
  const end = endOfDay(new Date(currentRange.start.getTime() - 1));
  const start = startOfDay(new Date(end.getTime() - span));
  return { start, end };
}

function filterRecordsByRange(records, range) {
  return sortByDate(records.filter(record => record._date && record._date >= range.start && record._date <= range.end));
}

function comparisonChange(currentValue, previousValue, options = {}) {
  const neutralText = options.neutralText || 'Flat vs previous window';
  if (!previousValue) {
    return { text: 'No prior comparison window', tone: 'positive' };
  }

  const delta = (currentValue - previousValue) / Math.abs(previousValue);
  if (Math.abs(delta) < 0.005) {
    return { text: neutralText, tone: 'positive' };
  }

  const improved = options.invert ? delta < 0 : delta > 0;
  return {
    text: `${formatPercentDelta(delta)} vs previous window`,
    tone: improved ? 'positive' : 'negative'
  };
}

function reportTypeLabel(type) {
  return {
    comprehensive: 'Comprehensive Overview',
    performance: 'Performance Analysis',
    financial: 'Financial Summary',
    engagement: 'Member Engagement'
  }[type] || 'Executive Report';
}

function buildKpis(type, events, finance, previousEvents, previousFinance) {
  const summary = FBLA_REPORTS.summarizeSelection(events);
  const financeSummary = FBLA_REPORTS.summarizeFinance(finance);
  const previousSummary = FBLA_REPORTS.summarizeSelection(previousEvents);
  const previousFinanceSummary = FBLA_REPORTS.summarizeFinance(previousFinance);

  if (type === 'financial') {
    return [
      {
        value: formatCurrency(financeSummary.totalNetCost),
        label: 'Net Chapter Cost',
        change: comparisonChange(financeSummary.totalNetCost, previousFinanceSummary.totalNetCost, { invert: true, neutralText: 'Comparable to previous window' })
      },
      {
        value: `${wholeNumber(financeSummary.coveredShare * 100)}%`,
        label: 'Covered Share',
        change: comparisonChange(financeSummary.coveredShare, previousFinanceSummary.coveredShare)
      },
      {
        value: formatCurrency(financeSummary.avgNetCostPerMember),
        label: 'Average Cost / Member',
        change: comparisonChange(financeSummary.avgNetCostPerMember, previousFinanceSummary.avgNetCostPerMember, { invert: true, neutralText: 'Stable cost per member' })
      },
      {
        value: formatCurrency(financeSummary.avgNetCostPerEvent),
        label: 'Average Cost / Event',
        change: comparisonChange(financeSummary.avgNetCostPerEvent, previousFinanceSummary.avgNetCostPerEvent, { invert: true, neutralText: 'Stable event spend' })
      }
    ];
  }

  if (type === 'engagement') {
    return [
      {
        value: String(summary.totalResponses),
        label: 'Response Volume',
        change: comparisonChange(summary.totalResponses, previousSummary.totalResponses)
      },
      {
        value: percentFromRatio(summary.avgReturnIntent),
        label: 'Average Return Intent',
        change: comparisonChange(summary.avgReturnIntent, previousSummary.avgReturnIntent)
      },
      {
        value: percentFromRatio(summary.avgFirstTimeConversion),
        label: 'First-Time Conversion',
        change: comparisonChange(summary.avgFirstTimeConversion, previousSummary.avgFirstTimeConversion)
      },
      {
        value: `${wholeNumber(summary.avgEngagement)} pts`,
        label: 'Engagement Index',
        change: comparisonChange(summary.avgEngagement, previousSummary.avgEngagement)
      }
    ];
  }

  if (type === 'performance') {
    return [
      {
        value: `${oneDecimal(summary.avgQualityScore)}`,
        label: 'Average Quality Score',
        change: comparisonChange(summary.avgQualityScore, previousSummary.avgQualityScore)
      },
      {
        value: `${wholeNumber(summary.avgAttendance)}`,
        label: 'Average Attendance',
        change: comparisonChange(summary.avgAttendance, previousSummary.avgAttendance)
      },
      {
        value: `${wholeNumber(summary.attendanceConsistency)}%`,
        label: 'Attendance Consistency',
        change: comparisonChange(summary.attendanceConsistency, previousSummary.attendanceConsistency)
      },
      {
        value: `${wholeNumber(summary.growthRate * 100)}%`,
        label: 'Growth Rate',
        change: comparisonChange(summary.growthRate, previousSummary.growthRate)
      }
    ];
  }

  return [
    {
      value: String(summary.totalEvents),
      label: 'Events Included',
      change: comparisonChange(summary.totalEvents, previousSummary.totalEvents)
    },
    {
      value: `${wholeNumber(summary.avgAttendance)}`,
      label: 'Average Attendance',
      change: comparisonChange(summary.avgAttendance, previousSummary.avgAttendance)
    },
    {
      value: `${oneDecimal(summary.avgQualityScore)}`,
      label: 'Average Quality Score',
      change: comparisonChange(summary.avgQualityScore, previousSummary.avgQualityScore)
    },
    {
      value: percentFromRatio(summary.avgReturnIntent),
      label: 'Average Return Intent',
      change: comparisonChange(summary.avgReturnIntent, previousSummary.avgReturnIntent)
    }
  ];
}

function buildInsightItems(type, events, finance) {
  const summary = FBLA_REPORTS.summarizeSelection(events);
  const typePerformance = FBLA_REPORTS.buildTypePerformance(events);
  const monthPerformance = FBLA_REPORTS.buildMonthPerformance(events).sort((a, b) => b.avgQualityScore - a.avgQualityScore);
  const timing = FBLA_REPORTS.buildTimingInsights(events);
  const themeSummary = FBLA_REPORTS.buildCommentThemeSummary(events);
  const financeSummary = FBLA_REPORTS.summarizeFinance(finance);
  const financeEvents = FBLA_REPORTS.buildFinanceEventSummary(finance);
  const topFinanceEvent = [...financeEvents].sort((a, b) => b.netCost - a.netCost)[0];

  if (type === 'financial') {
    return [
      {
        title: 'Budget exposure',
        description: `Net chapter spend in this window is ${formatCurrency(financeSummary.totalNetCost)} with ${wholeNumber(financeSummary.coveredShare * 100)}% of gross costs offset by covered amounts.`
      },
      {
        title: 'Highest-cost event',
        description: topFinanceEvent ? `${topFinanceEvent.label} is currently the largest finance commitment at ${formatCurrency(topFinanceEvent.netCost)} net.` : 'No finance entries were found in this period.'
      },
      {
        title: 'Member cost pressure',
        description: `Average net cost per member is ${formatCurrency(financeSummary.avgNetCostPerMember)} across ${financeEvents.length} tracked event${financeEvents.length === 1 ? '' : 's'}.`
      }
    ];
  }

  if (type === 'engagement') {
    return [
      {
        title: 'Engagement climate',
        description: `Members are averaging ${wholeNumber(summary.avgEngagement)} engagement points with ${percentFromRatio(summary.avgReturnIntent)} return intent and ${percentFromRatio(summary.avgFirstTimeConversion)} first-time conversion.`
      },
      {
        title: 'Belonging signals',
        description: themeSummary.length ? `Top comment themes in this range are ${themeSummary.slice(0, 3).map(item => `${item.theme} (${item.count})`).join(', ')}.` : 'Comment themes are limited in this range, so member voice insights are still light.'
      },
      {
        title: 'Best engagement format',
        description: typePerformance[0] ? `${typePerformance[0].type} is the strongest engagement format right now with ${oneDecimal(typePerformance[0].avgRetentionScore)} retention and ${percentFromRatio(typePerformance[0].avgReturnIntent)} return intent.` : 'Add more event history to identify the strongest engagement format.'
      }
    ];
  }

  if (type === 'performance') {
    return [
      {
        title: 'Top-performing format',
        description: typePerformance[0] ? `${typePerformance[0].type} leads at ${oneDecimal(typePerformance[0].avgQualityScore)} quality with ${wholeNumber(typePerformance[0].avgAttendance)} average attendance.` : 'No format leader is available yet.'
      },
      {
        title: 'Best timing signal',
        description: timing.bestWeekday ? `${timing.bestWeekday.label} is the strongest day signal${timing.hasTimeData && timing.bestTimeBucket ? `, and ${timing.bestTimeBucket.label.toLowerCase()} is the strongest time bucket` : ''}.` : 'Timing signals will appear once dated events are available.'
      },
      {
        title: 'Strongest month',
        description: monthPerformance[0] ? `${monthPerformance[0].month} is producing the strongest average quality signal at ${oneDecimal(monthPerformance[0].avgQualityScore)}.` : 'No month pattern is available in this range.'
      }
    ];
  }

  return [
    ...FBLA_REPORTS.buildExecutiveSummary(events).map(item => ({ title: item.title, description: item.detail })),
    ...FBLA_REPORTS.buildRiskAlerts(events).slice(0, 2).map(item => ({ title: item.title, description: item.detail }))
  ].slice(0, 5);
}

function buildRecommendationItems(type, events, finance) {
  if (type === 'financial') {
    return FBLA_REPORTS.buildFinanceRecommendations(finance).map(item => ({
      priority: 'medium',
      title: item.title,
      description: item.detail
    }));
  }

  return FBLA_REPORTS.buildRecommendations(events).map((item, index) => ({
    priority: index === 0 ? 'high' : index === 1 ? 'medium' : 'low',
    title: item.title,
    description: item.detail
  }));
}

function buildSnapshotCards(events, finance) {
  const typePerformance = FBLA_REPORTS.buildTypePerformance(events);
  const timing = FBLA_REPORTS.buildTimingInsights(events);
  const financeSummary = FBLA_REPORTS.summarizeFinance(finance);
  return [
    {
      title: 'Best Format',
      description: typePerformance[0] ? `${typePerformance[0].type} | ${oneDecimal(typePerformance[0].avgQualityScore)} quality | ${wholeNumber(typePerformance[0].avgAttendance)} attendance` : 'No format signal yet.'
    },
    {
      title: 'Best Timing',
      description: timing.bestWeekday ? `${timing.bestWeekday.label}${timing.hasTimeData && timing.bestTimeBucket ? ` | ${timing.bestTimeBucket.label}` : ''}` : 'No timing signal yet.'
    },
    {
      title: 'Financial Context',
      description: finance.length ? `${formatCurrency(financeSummary.totalNetCost)} net | ${wholeNumber(financeSummary.coveredShare * 100)}% covered` : 'No finance rows in this window.'
    }
  ];
}

function buildChartConfig(type, events, finance, range) {
  if (type === 'financial' && finance.length) {
    const financeEvents = FBLA_REPORTS.buildFinanceEventSummary(finance).slice(-6);
    return {
      config: {
        type: 'bar',
        data: {
          labels: financeEvents.map(item => item.label),
          datasets: [{
            label: 'Net Cost',
            data: financeEvents.map(item => Number(item.netCost.toFixed(2))),
            backgroundColor: 'rgba(0, 61, 165, 0.72)',
            borderColor: '#003da5'
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } }
        }
      }
    };
  }

  if (type === 'engagement') {
    const typePerformance = FBLA_REPORTS.buildTypePerformance(events).slice(0, 6);
    return {
      config: {
        type: 'bar',
        data: {
          labels: typePerformance.map(item => item.type),
          datasets: [
            {
              label: 'Return Intent %',
              data: typePerformance.map(item => Number((item.avgReturnIntent * 100).toFixed(0))),
              backgroundColor: 'rgba(10, 135, 84, 0.68)',
              borderColor: '#0a8754'
            },
            {
              label: 'First-Time Conversion %',
              data: typePerformance.map(item => Number((item.avgFirstTimeConversion * 100).toFixed(0))),
              backgroundColor: 'rgba(255, 184, 28, 0.72)',
              borderColor: '#ffb81c'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false
        }
      }
    };
  }

  if (type === 'performance') {
    const typePerformance = FBLA_REPORTS.buildTypePerformance(events).slice(0, 6);
    return {
      config: {
        type: 'bar',
        data: {
          labels: typePerformance.map(item => item.type),
          datasets: [
            {
              label: 'Quality Score',
              data: typePerformance.map(item => Number(item.avgQualityScore.toFixed(1))),
              backgroundColor: 'rgba(0, 61, 165, 0.72)',
              borderColor: '#003da5'
            },
            {
              label: 'Retention Score',
              data: typePerformance.map(item => Number(item.avgRetentionScore.toFixed(1))),
              backgroundColor: 'rgba(10, 135, 84, 0.62)',
              borderColor: '#0a8754'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false
        }
      }
    };
  }

  const labels = FBLA_REPORTS.FBLA_MONTH_ORDER.filter(monthName => events.some(event => event['Month Name'] === monthName));
  const attendance = labels.map(monthName => events.filter(event => event['Month Name'] === monthName).reduce((sum, event) => sum + event.Attendance, 0));
  const quality = labels.map(monthName => {
    const monthEvents = events.filter(event => event['Month Name'] === monthName);
    return monthEvents.length ? Number((monthEvents.reduce((sum, event) => sum + event.QualityScore, 0) / monthEvents.length).toFixed(1)) : 0;
  });

  return {
    config: {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Attendance',
            data: attendance,
            borderColor: '#003da5',
            backgroundColor: 'rgba(0, 61, 165, 0.12)',
            tension: 0.35,
            yAxisID: 'y'
          },
          {
            label: 'Quality Score',
            data: quality,
            borderColor: '#0a8754',
            backgroundColor: 'rgba(10, 135, 84, 0.14)',
            tension: 0.35,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          title: {
            display: true,
            text: `Performance Trends for ${range.label}`
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            position: 'left'
          },
          y1: {
            beginAtZero: true,
            position: 'right',
            grid: { drawOnChartArea: false }
          }
        }
      }
    }
  };
}

function buildOfficerBrief(events) {
  const weeklyBrief = FBLA_REPORTS.buildWeeklyBrief(events);
  return {
    headline: weeklyBrief.headline,
    bullets: weeklyBrief.bullets
  };
}

function buildReport(type, period) {
  const range = resolveRange(period);
  const prior = previousRange(range);
  const events = filterRecordsByRange(reportState.data.events, range);
  const finance = filterRecordsByRange(reportState.data.finance, range);
  const previousEvents = filterRecordsByRange(reportState.data.events, prior);
  const previousFinance = filterRecordsByRange(reportState.data.finance, prior);

  if (!events.length && !finance.length) {
    return { range, events, finance };
  }

  return {
    type,
    period,
    range,
    generatedAt: new Date(),
    events,
    finance,
    previousEvents,
    previousFinance,
    kpis: buildKpis(type, events, finance, previousEvents, previousFinance),
    insights: buildInsightItems(type, events, finance),
    recommendations: buildRecommendationItems(type, events, finance),
    brief: buildOfficerBrief(events),
    snapshot: buildSnapshotCards(events, finance),
    chart: buildChartConfig(type, events, finance, range)
  };
}

function renderReport(report) {
  if (!report.events.length && !report.finance.length) {
    renderEmptyState('Try a broader date range or switch to another report focus. The dashboard data loaded correctly, but this exact window does not contain dated event or finance records.');
    return;
  }

  const sourcesText = reportState.data.sources.map(source => `${source.label}: ${source.eventCount} events${source.financeCount ? ` | ${source.financeCount} finance rows` : ''}`).join(' | ');
  document.getElementById('reportsContainer').innerHTML = `
    <div class="report-section" id="reportContent">
      <div class="report-header">
        <div>
          <div class="report-title">FBLA Chapter Executive Report</div>
          <div class="report-period">${escapeHtml(report.range.label)} | ${escapeHtml(reportTypeLabel(report.type))} | Generated ${escapeHtml(report.generatedAt.toLocaleString())}</div>
          <div class="report-period">${escapeHtml(String(report.events.length))} events | ${escapeHtml(String(report.finance.length))} finance rows | ${escapeHtml(sourcesText)}</div>
        </div>
        <div class="export-buttons">
          <button class="btn-export pdf" id="exportPdfButton">Export PDF</button>
          <button class="btn-export" id="exportExcelButton">Export Excel</button>
          <button class="btn-export" id="emailReportButton">Email Report</button>
          <button class="btn-export" id="printReportButton">Print</button>
        </div>
      </div>

      <div class="kpi-grid">
        ${report.kpis.map(item => `
          <div class="kpi-card">
            <div class="kpi-value">${escapeHtml(item.value)}</div>
            <div class="kpi-label">${escapeHtml(item.label)}</div>
            <div class="kpi-change ${escapeHtml(item.change.tone)}">${escapeHtml(item.change.text)}</div>
          </div>
        `).join('')}
      </div>

      <div class="chart-container">
        <canvas id="performanceChart"></canvas>
      </div>

      <h3 style="margin-bottom: 16px;">Key Insights</h3>
      <ul class="insights-list">
        ${report.insights.map(item => `
          <li class="insight-item">
            <div class="insight-title">${escapeHtml(item.title)}</div>
            <div class="insight-description">${escapeHtml(item.description)}</div>
          </li>
        `).join('')}
      </ul>

      <h3 style="margin: 32px 0 16px 0;">Strategic Recommendations</h3>
      <div class="recommendations-grid">
        ${report.recommendations.map(item => `
          <div class="recommendation-card">
            <div class="recommendation-priority priority-${escapeHtml(item.priority)}">${escapeHtml(item.priority.toUpperCase())} PRIORITY</div>
            <div class="insight-title">${escapeHtml(item.title)}</div>
            <div class="insight-description">${escapeHtml(item.description)}</div>
          </div>
        `).join('')}
      </div>

      <h3 style="margin: 32px 0 16px 0;">Officer Brief</h3>
      <ul class="insights-list">
        ${report.brief.bullets.map(item => `
          <li class="insight-item">
            <div class="insight-title">${escapeHtml(report.brief.headline)}</div>
            <div class="insight-description">${escapeHtml(item)}</div>
          </li>
        `).join('')}
      </ul>

      <h3 style="margin: 32px 0 16px 0;">Portfolio Snapshot</h3>
      <div class="recommendations-grid">
        ${report.snapshot.map(item => `
          <div class="recommendation-card">
            <div class="insight-title">${escapeHtml(item.title)}</div>
            <div class="insight-description">${escapeHtml(item.description)}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  const chartCanvas = document.getElementById('performanceChart');
  if (reportState.chart) reportState.chart.destroy();
  reportState.chart = new Chart(chartCanvas, report.chart.config);

  document.getElementById('exportPdfButton').onclick = () => exportToPdf();
  document.getElementById('exportExcelButton').onclick = () => exportToCsv();
  document.getElementById('emailReportButton').onclick = () => emailReport();
  document.getElementById('printReportButton').onclick = () => window.print();
}

function csvEscape(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function buildCsv(report) {
  const summaryRows = [
    ['Report Title', 'FBLA Chapter Executive Report'],
    ['Report Focus', reportTypeLabel(report.type)],
    ['Report Period', report.range.label],
    ['Generated At', report.generatedAt.toLocaleString()],
    []
  ];

  const kpiRows = [
    ['KPI', 'Value', 'Comparison'],
    ...report.kpis.map(item => [item.label, item.value, item.change.text]),
    []
  ];

  const eventRows = [
    ['Event Name', 'Date', 'Type', 'Attendance', 'Quality Score', 'Retention Score', 'Engagement Index', 'Return Intent', 'Prediction Confidence'],
    ...report.events.map(event => [
      event['Event Name'],
      event.Date,
      event['Event Type'],
      event.Attendance,
      oneDecimal(event.QualityScore),
      oneDecimal(event.RetentionScore),
      oneDecimal(event.EngagementIndex),
      percentFromRatio(event.WouldAttendPercent),
      event.PredictionConfidenceLabel
    ]),
    []
  ];

  const financeRows = [
    ['Finance Event', 'Date', 'Category', 'Net Cost', 'Covered Amount', 'Funding Source'],
    ...report.finance.map(row => [
      row['Event Name'],
      row.Date,
      row.Category,
      formatCurrency(row.NetCost),
      formatCurrency(row.CoveredAmount),
      row.FundingSource
    ])
  ];

  return [...summaryRows, ...kpiRows, ...eventRows, ...financeRows]
    .map(row => row.map(csvEscape).join(','))
    .join('\n');
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function buildFileSlug(report) {
  return `fbla-executive-report-${report.type}-${report.generatedAt.toISOString().slice(0, 10)}`;
}

async function exportToPdf() {
  if (!reportState.report) return;
  try {
    setReportStatus('Preparing PDF export...');
    const reportNode = document.getElementById('reportContent');
    const canvas = await html2canvas(reportNode, { scale: 2, backgroundColor: '#ffffff' });
    const imageData = canvas.toDataURL('image/png');
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imageWidth = pageWidth - 20;
    const imageHeight = (canvas.height * imageWidth) / canvas.width;

    let heightLeft = imageHeight;
    let position = 10;
    pdf.addImage(imageData, 'PNG', 10, position, imageWidth, imageHeight);
    heightLeft -= pageHeight - 20;

    while (heightLeft > 0) {
      position = heightLeft - imageHeight + 10;
      pdf.addPage();
      pdf.addImage(imageData, 'PNG', 10, position, imageWidth, imageHeight);
      heightLeft -= pageHeight - 20;
    }

    pdf.save(`${buildFileSlug(reportState.report)}.pdf`);
    setReportStatus('PDF export complete.');
  } catch (error) {
    setReportStatus('PDF export failed. Try using Print as a fallback.');
  }
}

function exportToCsv() {
  if (!reportState.report) return;
  downloadFile(`${buildFileSlug(reportState.report)}.csv`, buildCsv(reportState.report), 'text/csv;charset=utf-8');
  setReportStatus('Excel-friendly CSV export complete.');
}

function emailReport() {
  if (!reportState.report) return;
  const topInsights = reportState.report.insights.slice(0, 3).map(item => `- ${item.title}: ${item.description}`).join('\n');
  const subject = encodeURIComponent(`FBLA Executive Report - ${reportState.report.range.label}`);
  const body = encodeURIComponent(
    `FBLA Executive Report\n` +
    `Focus: ${reportTypeLabel(reportState.report.type)}\n` +
    `Period: ${reportState.report.range.label}\n\n` +
    `Top insights:\n${topInsights}\n\n` +
    `Generated from the FBLA Intelligence Dashboard on ${reportState.report.generatedAt.toLocaleString()}.`
  );
  window.location.href = `mailto:?subject=${subject}&body=${body}`;
  setReportStatus('Opened your default email client with a prefilled executive summary.');
}

function syncCustomDateVisibility() {
  const visible = document.getElementById('reportPeriod').value === 'custom';
  document.getElementById('customDateGroup').style.display = visible ? 'flex' : 'none';
  document.getElementById('customDateEndGroup').style.display = visible ? 'flex' : 'none';
}

function generateReport() {
  try {
    renderLoading('Generating executive report...');
    const period = document.getElementById('reportPeriod').value;
    const type = document.getElementById('reportType').value;
    const report = buildReport(type, period);
    reportState.report = report;
    renderReport(report);
    setReportStatus(`Report ready for ${report.range.label}.`);
  } catch (error) {
    renderEmptyState(error.message || 'The report could not be generated.');
    setReportStatus(error.message || 'Report generation failed.');
  }
}

async function loadSharedFinanceRows() {
  const auth = window.FBLAAuth;
  if (!auth?.store || !auth.ready) return [];
  try {
    await auth.ready();
    const rows = await auth.store.read('fbla-finance-manual-rows-v1', []);
    return (Array.isArray(rows) ? rows : []).map(row => {
      const date = FBLA_REPORTS.parseRecordDate ? FBLA_REPORTS.parseRecordDate(row.Date, row._sourceYearKey) : null;
      const validDate = date && !Number.isNaN(date.getTime()) ? date : null;
      return { ...row, _date: validDate, _sortDate: validDate ? validDate.getTime() : Number.MAX_SAFE_INTEGER };
    });
  } catch (error) {
    console.error('Shared finance rows could not be loaded for the report:', error);
    return [];
  }
}

async function initializeExecutiveReports() {
  try {
    renderLoading('Loading chapter data...');
    setReportStatus('Loading chapter data sources...');

    const data = await FBLA_REPORTS.loadAllData();
    reportState.data = data;
    // Include the Treasurer's shared manual line items (Finance Tracker) alongside CSV finance rows.
    reportState.data.finance = [...(data.finance || []), ...(await loadSharedFinanceRows())];

    const schoolYear = schoolYearRange(new Date());
    document.getElementById('customStartDate').value = dateInputValue(schoolYear.start);
    document.getElementById('customEndDate').value = dateInputValue(schoolYear.end);

    document.getElementById('reportPeriod').onchange = () => syncCustomDateVisibility();
    document.getElementById('generateReport').onclick = () => generateReport();

    syncCustomDateVisibility();
    generateReport();
  } catch (error) {
    renderEmptyState('The dashboard could not load the underlying chapter data. Check that the local CSV files are available and reopen the page.');
    setReportStatus('Report data failed to load.');
  }
}

initializeExecutiveReports();
