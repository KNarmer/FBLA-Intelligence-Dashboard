window.FBLADashboardData = (() => {
  const fblaMonthOrder = ['Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug'];
  const defaultConfig = {
    refreshIntervalMinutes: 5,
    sources: [
      {
        yearKey: '2025',
        label: '2024-25',
        events: ['events.csv', 'events25.csv', 'events2025.csv'],
        engagement: ['engagement.csv', 'engagement25.csv', 'engagement2025.csv']
      },
      {
        yearKey: '2026',
        label: '2025-26',
        events: ['events26.csv', 'events2026.csv'],
        engagement: ['engagement26.csv', 'engagement2026.csv', 'engagement.csv']
      }
    ]
  };

  function getFblaMonthOrder(monthName) {
    return fblaMonthOrder.indexOf(monthName);
  }

  function sortFblaMonths(months) {
    return [...months].sort((a, b) => getFblaMonthOrder(a) - getFblaMonthOrder(b));
  }

  function parseCSV(csvText) {
    const rows = [];
    let current = '';
    let row = [];
    let inQuotes = false;

    for (let i = 0; i < csvText.length; i += 1) {
      const char = csvText[i];
      const nextChar = csvText[i + 1];

      if (char === '"') {
        if (inQuotes && nextChar === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        row.push(current);
        current = '';
      } else if ((char === '\n' || char === '\r') && !inQuotes) {
        if (char === '\r' && nextChar === '\n') {
          i += 1;
        }
        row.push(current);
        if (row.some(cell => cell !== '')) {
          rows.push(row);
        }
        row = [];
        current = '';
      } else {
        current += char;
      }
    }

    if (current.length > 0 || row.length > 0) {
      row.push(current);
      if (row.some(cell => cell !== '')) {
        rows.push(row);
      }
    }

    if (!rows.length) {
      return [];
    }

    const headers = rows.shift().map(header => header.trim());
    return rows.map(values => headers.reduce((obj, header, index) => {
      obj[header] = (values[index] || '').trim();
      return obj;
    }, {}));
  }

  async function fetchText(path) {
    const response = await fetch(path, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`Failed to load ${path}: ${response.status}`);
    }
    return response.text();
  }

  async function fetchJsonIfPresent(path) {
    try {
      const response = await fetch(path, { cache: 'no-store' });
      if (!response.ok) {
        return null;
      }
      return response.json();
    } catch (error) {
      return null;
    }
  }

  async function loadFirstAvailable(paths) {
    const attempts = Array.isArray(paths) ? paths : [paths];

    for (const path of attempts) {
      if (!path) {
        continue;
      }

      try {
        const text = await fetchText(path);
        return { path, rows: parseCSV(text) };
      } catch (error) {
        // Try the next candidate path.
      }
    }

    return null;
  }

  function schoolYearLabelFromKey(yearKey) {
    const endYear = Number(yearKey);
    if (Number.isNaN(endYear)) {
      return String(yearKey);
    }
    const startYear = endYear - 1;
    return `${startYear}-${String(endYear).slice(-2)}`;
  }

  function parseMonthNumber(value) {
    const monthNumber = Number(value);
    if (!Number.isNaN(monthNumber) && monthNumber >= 1 && monthNumber <= 12) {
      return monthNumber;
    }
    return null;
  }

  function parseSchoolYearEnd(eventRow, fallbackYearKey) {
    const explicitYear = Number(
      eventRow['School Year End']
      || eventRow['Year']
      || eventRow['Year End']
      || fallbackYearKey
    );

    if (!Number.isNaN(explicitYear)) {
      return explicitYear;
    }

    const monthNumber = parseMonthNumber(eventRow.Month);
    if (monthNumber === null) {
      return Number(fallbackYearKey) || new Date().getFullYear();
    }

    const currentYear = new Date().getFullYear();
    return monthNumber >= 9 ? currentYear + 1 : currentYear;
  }

  function inferCalendarYear(monthNumber, schoolYearEnd) {
    if (!monthNumber || !schoolYearEnd) {
      return null;
    }
    return monthNumber >= 9 ? schoolYearEnd - 1 : schoolYearEnd;
  }

  function parseEventDate(eventRow, schoolYearEnd) {
    const rawDate = (eventRow.Date || '').trim();
    if (!rawDate) {
      return null;
    }

    const monthDayMatch = rawDate.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
    if (!monthDayMatch) {
      const parsed = new Date(rawDate);
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    }

    const month = Number(monthDayMatch[1]);
    const day = Number(monthDayMatch[2]);
    let year = monthDayMatch[3] ? Number(monthDayMatch[3]) : inferCalendarYear(month, schoolYearEnd);

    if (year !== null && year < 100) {
      year += 2000;
    }

    if (!year) {
      return null;
    }

    return new Date(year, month - 1, day);
  }

  function normalizeYesNo(value) {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === 'yes') return 'yes';
    if (normalized === 'no') return 'no';
    if (normalized === 'maybe') return 'maybe';
    return '';
  }

  function toNumber(value) {
    const parsed = Number(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  function normalizeEvent(eventRow, source) {
    const schoolYearEnd = parseSchoolYearEnd(eventRow, source.yearKey);
    const parsedDate = parseEventDate(eventRow, schoolYearEnd);
    const monthNumber = parseMonthNumber(eventRow.Month) || (parsedDate ? parsedDate.getMonth() + 1 : null);

    return {
      ...eventRow,
      Attendance: toNumber(eventRow.Attendance),
      Month: monthNumber,
      'Month Name': eventRow['Month Name'] || (monthNumber ? fblaMonthOrder[(monthNumber + 3) % 12] : ''),
      _sourceYearKey: source.yearKey,
      _sourceLabel: source.label,
      _sourceEventsPath: source._eventsPath,
      _sourceEngagementPath: source._engagementPath,
      _date: parsedDate,
      _sortDate: parsedDate ? parsedDate.getTime() : Number.MAX_SAFE_INTEGER
    };
  }

  function parseTimestampDate(value) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  function normalizeEngagement(row, source) {
    const parsedTimestamp = parseTimestampDate(row.Timestamp);
    return {
      ...row,
      _sourceYearKey: source.yearKey,
      _sourceLabel: source.label,
      _timestamp: parsedTimestamp
    };
  }

  function eventMatchesResponse(eventRow, responseRow) {
    const sameName = (responseRow['Event Name'] || '').trim() === (eventRow['Event Name'] || '').trim();
    if (!sameName) {
      return false;
    }

    const responseYear = String(responseRow['School Year End'] || responseRow['Year'] || responseRow._sourceYearKey || '');
    if (responseYear) {
      return responseYear === String(eventRow._sourceYearKey);
    }

    return responseRow._sourceYearKey === eventRow._sourceYearKey;
  }

  function computeMetrics(events, engagementRows) {
    const maxAttendance = Math.max(...events.map(eventRow => eventRow.Attendance), 1);
    const eventsByYear = events.reduce((acc, eventRow) => {
      if (!acc[eventRow._sourceYearKey]) {
        acc[eventRow._sourceYearKey] = [];
      }
      acc[eventRow._sourceYearKey].push(eventRow);
      return acc;
    }, {});

    Object.values(eventsByYear).forEach(yearEvents => {
      yearEvents.sort((a, b) => a._sortDate - b._sortDate);
    });

    events.forEach(eventRow => {
      const responses = engagementRows.filter(response => eventMatchesResponse(eventRow, response));
      const ratings = responses.map(response => toNumber(response.Rating)).filter(Boolean);
      const avgRating = ratings.length ? ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length : 0;

      const yesReturnIntentCount = responses.filter(response => normalizeYesNo(response['Would you attend again?']) === 'yes').length;
      const maybeReturnIntentCount = responses.filter(response => normalizeYesNo(response['Would you attend again?']) === 'maybe').length;
      const returningCount = responses.filter(response => normalizeYesNo(response['Is this your first FBLA event?']) === 'no').length;
      const firstTimers = responses.filter(response => normalizeYesNo(response['Is this your first FBLA event?']) === 'yes');
      const recentParticipants = responses.filter(response => normalizeYesNo(response['Have you attended an FBLA event in the last 30 days?']) === 'yes');

      const firstTimerYes = firstTimers.filter(response => normalizeYesNo(response['Would you attend again?']) === 'yes');
      const responseCount = responses.length;
      const firstTimerCount = firstTimers.length;
      const attendanceScore = eventRow.Attendance / maxAttendance;
      const ratingScore = avgRating / 5;
      const returnIntentRate = responseCount ? yesReturnIntentCount / responseCount : 0;

      eventRow.ResponseCount = responseCount;
      eventRow.AvgRating = avgRating;
      eventRow.WouldAttendPercent = returnIntentRate;
      eventRow.MaybeAttendPercent = responseCount ? maybeReturnIntentCount / responseCount : 0;
      eventRow.ReturningRate = responseCount ? returningCount / responseCount : 0;
      eventRow.FirstTimerShare = responseCount ? firstTimerCount / responseCount : 0;
      eventRow.FirstTimeConversion = firstTimerCount ? firstTimerYes.length / firstTimerCount : 0;
      eventRow.RecentParticipationRate = responseCount ? recentParticipants.length / responseCount : 0;
      eventRow.EngagementIndex = (attendanceScore * 0.35 + ratingScore * 0.35 + returnIntentRate * 0.2 + eventRow.FirstTimeConversion * 0.1) * 100;
      eventRow.AttendanceScore = attendanceScore;
      eventRow.RatingScore = ratingScore;
      eventRow.ReturnIntentScore = returnIntentRate;
      eventRow.MomentumRate = 0;
      eventRow.MomentumLabel = 'No next event';
      eventRow._responses = responses;
    });

    Object.values(eventsByYear).forEach(yearEvents => {
      yearEvents.forEach((eventRow, index) => {
        if (index < yearEvents.length - 1 && eventRow.Attendance > 0) {
          const nextEvent = yearEvents[index + 1];
          eventRow.MomentumRate = nextEvent.Attendance / eventRow.Attendance;
          eventRow.MomentumLabel = nextEvent['Event Name'];
        }
      });
    });

    return events;
  }

  function summarizeSelection(events) {
    if (!events.length) {
      return {
        avgAttendance: 0,
        avgRating: 0,
        avgEngagement: 0,
        avgReturningRate: 0,
        avgReturnIntent: 0,
        avgFirstTimeConversion: 0,
        avgRecentParticipation: 0,
        avgFirstTimerShare: 0,
        totalEvents: 0,
        totalResponses: 0
      };
    }

    const totals = events.reduce((acc, eventRow) => {
      acc.avgAttendance += eventRow.Attendance;
      acc.avgRating += eventRow.AvgRating;
      acc.avgEngagement += eventRow.EngagementIndex;
      acc.avgReturningRate += eventRow.ReturningRate;
      acc.avgReturnIntent += eventRow.WouldAttendPercent;
      acc.avgFirstTimeConversion += eventRow.FirstTimeConversion;
      acc.avgRecentParticipation += eventRow.RecentParticipationRate;
      acc.avgFirstTimerShare += eventRow.FirstTimerShare;
      acc.totalResponses += eventRow.ResponseCount;
      return acc;
    }, {
      avgAttendance: 0,
      avgRating: 0,
      avgEngagement: 0,
      avgReturningRate: 0,
      avgReturnIntent: 0,
      avgFirstTimeConversion: 0,
      avgRecentParticipation: 0,
      avgFirstTimerShare: 0,
      totalResponses: 0
    });

    const count = events.length;
    return {
      avgAttendance: totals.avgAttendance / count,
      avgRating: totals.avgRating / count,
      avgEngagement: totals.avgEngagement / count,
      avgReturningRate: totals.avgReturningRate / count,
      avgReturnIntent: totals.avgReturnIntent / count,
      avgFirstTimeConversion: totals.avgFirstTimeConversion / count,
      avgRecentParticipation: totals.avgRecentParticipation / count,
      avgFirstTimerShare: totals.avgFirstTimerShare / count,
      totalEvents: count,
      totalResponses: totals.totalResponses
    };
  }

  function buildMonthlySeries(events, selectedYearKey) {
    const yearKeys = selectedYearKey === 'all'
      ? [...new Set(events.map(eventRow => eventRow._sourceYearKey))]
      : [selectedYearKey];

    return yearKeys.map(yearKey => {
      const label = yearKey === 'all'
        ? 'All Years'
        : schoolYearLabelFromKey(yearKey);
      const yearEvents = events.filter(eventRow => eventRow._sourceYearKey === yearKey);
      return {
        yearKey,
        label,
        attendance: fblaMonthOrder.map(month => yearEvents
          .filter(eventRow => eventRow['Month Name'] === month)
          .reduce((sum, eventRow) => sum + eventRow.Attendance, 0)),
        engagement: fblaMonthOrder.map(month => {
          const monthEvents = yearEvents.filter(eventRow => eventRow['Month Name'] === month);
          if (!monthEvents.length) {
            return null;
          }
          return monthEvents.reduce((sum, eventRow) => sum + eventRow.EngagementIndex, 0) / monthEvents.length;
        })
      };
    });
  }

  function buildTypePerformance(events) {
    const typeMap = events.reduce((acc, eventRow) => {
      if (!acc[eventRow['Event Type']]) {
        acc[eventRow['Event Type']] = {
          type: eventRow['Event Type'],
          count: 0,
          avgAttendance: 0,
          avgEngagement: 0,
          avgReturnIntent: 0,
          avgReturningRate: 0,
          avgFirstTimeConversion: 0
        };
      }

      const entry = acc[eventRow['Event Type']];
      entry.count += 1;
      entry.avgAttendance += eventRow.Attendance;
      entry.avgEngagement += eventRow.EngagementIndex;
      entry.avgReturnIntent += eventRow.WouldAttendPercent;
      entry.avgReturningRate += eventRow.ReturningRate;
      entry.avgFirstTimeConversion += eventRow.FirstTimeConversion;
      return acc;
    }, {});

    return Object.values(typeMap).map(entry => ({
      ...entry,
      avgAttendance: entry.avgAttendance / entry.count,
      avgEngagement: entry.avgEngagement / entry.count,
      avgReturnIntent: entry.avgReturnIntent / entry.count,
      avgReturningRate: entry.avgReturningRate / entry.count,
      avgFirstTimeConversion: entry.avgFirstTimeConversion / entry.count
    })).sort((a, b) => b.avgEngagement - a.avgEngagement);
  }

  function buildMonthPerformance(events) {
    const monthMap = events.reduce((acc, eventRow) => {
      if (!acc[eventRow['Month Name']]) {
        acc[eventRow['Month Name']] = {
          month: eventRow['Month Name'],
          count: 0,
          avgAttendance: 0,
          avgEngagement: 0,
          avgReturnIntent: 0
        };
      }

      const entry = acc[eventRow['Month Name']];
      entry.count += 1;
      entry.avgAttendance += eventRow.Attendance;
      entry.avgEngagement += eventRow.EngagementIndex;
      entry.avgReturnIntent += eventRow.WouldAttendPercent;
      return acc;
    }, {});

    return sortFblaMonths(Object.keys(monthMap)).map(month => {
      const entry = monthMap[month];
      return {
        ...entry,
        avgAttendance: entry.avgAttendance / entry.count,
        avgEngagement: entry.avgEngagement / entry.count,
        avgReturnIntent: entry.avgReturnIntent / entry.count
      };
    });
  }

  function buildRecommendations(events) {
    if (!events.length) {
      return [];
    }

    const typePerformance = buildTypePerformance(events);
    const monthPerformance = buildMonthPerformance(events);
    const bestType = typePerformance[0];
    const weakestType = typePerformance[typePerformance.length - 1];
    const bestMonth = [...monthPerformance].sort((a, b) => b.avgEngagement - a.avgEngagement)[0];
    const highestConversionEvent = [...events].sort((a, b) => b.FirstTimeConversion - a.FirstTimeConversion)[0];
    const strongestReturningEvent = [...events].sort((a, b) => b.ReturningRate - a.ReturningRate)[0];

    const recommendations = [];

    if (bestType) {
      recommendations.push({
        title: `Prioritize ${bestType.type} events`,
        detail: `${bestType.type} events lead with ${bestType.avgEngagement.toFixed(1)} EI and ${(bestType.avgReturnIntent * 100).toFixed(0)}% return intent. Build your chapter calendar around this format.`
      });
    }

    if (bestMonth) {
      recommendations.push({
        title: `Lean into ${bestMonth.month}`,
        detail: `${bestMonth.month} delivers the strongest engagement trend at ${bestMonth.avgEngagement.toFixed(1)} EI. Schedule signature recruiting or showcase events there.`
      });
    }

    if (highestConversionEvent) {
      recommendations.push({
        title: `Reuse the onboarding pattern from ${highestConversionEvent['Event Name']}`,
        detail: `${(highestConversionEvent.FirstTimeConversion * 100).toFixed(0)}% of first-time attendees said they would come back. Mirror that event's promotion, structure, and follow-up for growth campaigns.`
      });
    }

    if (weakestType && weakestType.type !== bestType?.type) {
      recommendations.push({
        title: `Rework ${weakestType.type} strategy`,
        detail: `${weakestType.type} events trail at ${weakestType.avgEngagement.toFixed(1)} EI. Test shorter formats, stronger reminders, or pair them with a high-performing event type.`
      });
    }

    if (strongestReturningEvent) {
      recommendations.push({
        title: `Use ${strongestReturningEvent['Event Name']} as a retention anchor`,
        detail: `${(strongestReturningEvent.ReturningRate * 100).toFixed(0)}% of respondents were returning members, making it a strong anchor for officer outreach and repeat attendance campaigns.`
      });
    }

    return recommendations.slice(0, 4);
  }

  async function loadConfig() {
    const configured = await fetchJsonIfPresent('data-sources.json');
    if (!configured) {
      return defaultConfig;
    }

    return {
      ...defaultConfig,
      ...configured,
      sources: configured.sources && configured.sources.length ? configured.sources : defaultConfig.sources
    };
  }

  async function loadAllData() {
    const config = await loadConfig();
    const sourceResults = [];

    for (const source of config.sources) {
      const normalizedSource = {
        yearKey: String(source.yearKey || source.year || ''),
        label: source.label || schoolYearLabelFromKey(source.yearKey || source.year || ''),
        events: source.events || source.eventsUrl || [],
        engagement: source.engagement || source.engagementUrl || []
      };

      const loadedEvents = await loadFirstAvailable(normalizedSource.events);
      if (!loadedEvents || !loadedEvents.rows.length) {
        continue;
      }

      const loadedEngagement = await loadFirstAvailable(normalizedSource.engagement);
      normalizedSource._eventsPath = loadedEvents.path;
      normalizedSource._engagementPath = loadedEngagement ? loadedEngagement.path : '';

      sourceResults.push({
        source: normalizedSource,
        events: loadedEvents.rows.map(eventRow => normalizeEvent(eventRow, normalizedSource)),
        engagement: (loadedEngagement?.rows || []).map(row => normalizeEngagement(row, normalizedSource))
      });
    }

    const allEvents = sourceResults.flatMap(result => result.events);
    const allEngagement = sourceResults.flatMap(result => result.engagement);
    const computedEvents = computeMetrics(allEvents, allEngagement);

    return {
      config,
      sources: sourceResults.map(result => ({
        yearKey: result.source.yearKey,
        label: result.source.label,
        eventsPath: result.source._eventsPath,
        engagementPath: result.source._engagementPath,
        eventCount: result.events.length,
        responseCount: result.engagement.length
      })),
      events: computedEvents,
      engagement: allEngagement,
      years: sourceResults.map(result => ({
        yearKey: result.source.yearKey,
        label: result.source.label
      })),
      refreshIntervalMs: (config.refreshIntervalMinutes || defaultConfig.refreshIntervalMinutes) * 60 * 1000
    };
  }

  function filterEvents(events, filters = {}) {
    return events.filter(eventRow => {
      if (filters.yearKey && filters.yearKey !== 'all' && eventRow._sourceYearKey !== filters.yearKey) {
        return false;
      }
      if (filters.type && filters.type !== 'All' && eventRow['Event Type'] !== filters.type) {
        return false;
      }
      if (filters.month && filters.month !== 'All' && eventRow['Month Name'] !== filters.month) {
        return false;
      }
      return true;
    });
  }

  return {
    fblaMonthOrder,
    sortFblaMonths,
    schoolYearLabelFromKey,
    loadAllData,
    filterEvents,
    summarizeSelection,
    buildMonthlySeries,
    buildTypePerformance,
    buildMonthPerformance,
    buildRecommendations
  };
})();
