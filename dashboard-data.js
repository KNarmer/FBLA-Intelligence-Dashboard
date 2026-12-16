window.FBLADashboardData = (() => {
  const FBLA_MONTH_ORDER = ['Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug'];
  const CALENDAR_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const TIME_BUCKETS = ['Morning', 'Lunch', 'Afternoon', 'Evening', 'Unknown'];

  const DEFAULT_CONFIG = {
    refreshIntervalMinutes: 5,
    opportunitiesSources: ['opportunities.csv'],
    goals: {
      averageAttendance: 120,
      averageQualityScore: 78,
      averageRetentionScore: 72,
      totalEvents: 18
    },
    sources: [
      {
        yearKey: '2025',
        label: '2024-25',
        events: ['events.csv', 'events25.csv', 'events2025.csv'],
        engagement: ['engagement.csv', 'engagement25.csv', 'engagement2025.csv'],
        finance: ['finance.csv', 'finance25.csv', 'budget25.csv', 'costs25.csv']
      },
      {
        yearKey: '2026',
        label: '2025-26',
        events: ['events26.csv', 'events2026.csv'],
        engagement: ['engagement26.csv', 'engagement2026.csv'],
        finance: ['finance26.csv', 'budget26.csv', 'costs26.csv']
      }
    ]
  };

  function sortFblaMonths(months) {
    return [...months].sort((a, b) => FBLA_MONTH_ORDER.indexOf(a) - FBLA_MONTH_ORDER.indexOf(b));
  }

  function schoolYearLabelFromKey(yearKey) {
    const endYear = Number(yearKey);
    if (Number.isNaN(endYear)) return String(yearKey);
    return `${endYear - 1}-${String(endYear).slice(-2)}`;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function average(values) {
    if (!values.length) return 0;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }

  function median(values) {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const midpoint = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[midpoint - 1] + sorted[midpoint]) / 2 : sorted[midpoint];
  }

  function standardDeviation(values) {
    if (values.length < 2) return 0;
    const mean = average(values);
    const variance = average(values.map(value => (value - mean) ** 2));
    return Math.sqrt(variance);
  }

  function growthRate(current, previous) {
    if (!previous) return 0;
    return (current - previous) / previous;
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
        if (char === '\r' && nextChar === '\n') i += 1;
        row.push(current);
        if (row.some(cell => cell !== '')) rows.push(row);
        row = [];
        current = '';
      } else {
        current += char;
      }
    }

    if (current.length || row.length) {
      row.push(current);
      if (row.some(cell => cell !== '')) rows.push(row);
    }

    if (!rows.length) return [];
    const headers = rows.shift().map(header => header.trim());
    return rows.map(values => headers.reduce((record, header, index) => {
      record[header] = (values[index] || '').trim();
      return record;
    }, {}));
  }

  async function fetchText(path) {
    const response = await fetch(path, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Failed to load ${path}: ${response.status}`);
    const text = await response.text();
    // Some hosts answer a missing file with their HTML page and a 200 status. Treat that as missing
    // instead of parsing the page as CSV rows.
    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html') || /^\s*<(!doctype|html)/i.test(text)) {
      throw new Error(`Expected CSV at ${path} but received an HTML page`);
    }
    return text;
  }

  async function fetchJsonIfPresent(path) {
    try {
      const response = await fetch(path, { cache: 'no-store' });
      if (!response.ok) return null;
      return response.json();
    } catch (error) {
      return null;
    }
  }

  async function loadFirstAvailable(paths) {
    const candidates = Array.isArray(paths) ? paths : [paths];
    for (const path of candidates) {
      if (!path) continue;
      try {
        const text = await fetchText(path);
        return { path, rows: parseCSV(text) };
      } catch (error) {
      }
    }
    return null;
  }

  function parseMonthNumber(value) {
    const numeric = Number(value);
    return Number.isNaN(numeric) || numeric < 1 || numeric > 12 ? null : numeric;
  }

  function parseSchoolYearEnd(record, fallbackYearKey) {
    const explicit = Number(record['School Year End'] || record['Year End'] || record.Year || fallbackYearKey);
    if (!Number.isNaN(explicit)) return explicit;
    const monthNumber = parseMonthNumber(record.Month);
    if (monthNumber === null) return Number(fallbackYearKey) || new Date().getFullYear();
    return monthNumber >= 9 ? new Date().getFullYear() + 1 : new Date().getFullYear();
  }

  function inferCalendarYear(monthNumber, schoolYearEnd) {
    if (!monthNumber || !schoolYearEnd) return null;
    return monthNumber >= 9 ? schoolYearEnd - 1 : schoolYearEnd;
  }

  function parseEventDate(record, schoolYearEnd) {
    const raw = String(record.Date || '').trim();
    if (!raw) return null;
    const mmddMatch = raw.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
    if (mmddMatch) {
      const month = Number(mmddMatch[1]);
      const day = Number(mmddMatch[2]);
      let year = mmddMatch[3] ? Number(mmddMatch[3]) : inferCalendarYear(month, schoolYearEnd);
      if (year && year < 100) year += 2000;
      if (!year) return null;
      return new Date(year, month - 1, day);
    }
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  function normalizeYesNo(value) {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === 'yes') return 'yes';
    if (normalized === 'no') return 'no';
    if (normalized === 'maybe') return 'maybe';
    return '';
  }

  function toNumber(value) {
    const numeric = Number(value);
    return Number.isNaN(numeric) ? 0 : numeric;
  }

  function toCurrencyNumber(value) {
    const numeric = Number(String(value || '').replace(/[$,]/g, '').trim());
    return Number.isNaN(numeric) ? 0 : numeric;
  }

  function deriveTimeBucket(rawTime) {
    const value = String(rawTime || '').trim();
    if (!value) return 'Unknown';
    const lower = value.toLowerCase();
    if (lower.includes('am')) return 'Morning';
    if (lower.includes('pm')) {
      const hourMatch = lower.match(/(\d{1,2})/);
      if (!hourMatch) return 'Afternoon';
      const hour = Number(hourMatch[1]);
      if (hour <= 11) return 'Morning';
      if (hour <= 2) return 'Lunch';
      if (hour <= 5) return 'Afternoon';
      return 'Evening';
    }
    const numericMatch = lower.match(/(\d{1,2})(?::(\d{2}))?/);
    if (!numericMatch) return 'Unknown';
    const hour = Number(numericMatch[1]);
    if (hour < 11) return 'Morning';
    if (hour < 14) return 'Lunch';
    if (hour < 18) return 'Afternoon';
    return 'Evening';
  }

  function seasonFromMonth(monthName) {
    if (['Sep', 'Oct', 'Nov'].includes(monthName)) return 'Fall';
    if (['Dec', 'Jan', 'Feb'].includes(monthName)) return 'Winter';
    if (['Mar', 'Apr', 'May'].includes(monthName)) return 'Spring';
    return 'Summer';
  }

  function normalizeEvent(record, source) {
    const schoolYearEnd = parseSchoolYearEnd(record, source.yearKey);
    const date = parseEventDate(record, schoolYearEnd);
    const monthNumber = parseMonthNumber(record.Month) || (date ? date.getMonth() + 1 : null);
    const monthName = record['Month Name'] || (monthNumber ? CALENDAR_MONTH_NAMES[monthNumber - 1] : '');
    const weekday = date ? WEEKDAY_NAMES[date.getDay()] : 'Unknown';
    const rawTime = record['Start Time'] || record.Time || record['Event Time'] || '';

    return {
      ...record,
      Attendance: toNumber(record.Attendance),
      Month: monthNumber,
      'Month Name': monthName,
      SchoolYearEnd: schoolYearEnd,
      _sourceYearKey: String(source.yearKey),
      _sourceLabel: source.label,
      _date: date,
      _sortDate: date ? date.getTime() : Number.MAX_SAFE_INTEGER,
      _weekday: weekday,
      _timeBucket: deriveTimeBucket(rawTime),
      _season: seasonFromMonth(monthName),
      _sourceEventsPath: source._eventsPath,
      _sourceEngagementPath: source._engagementPath
    };
  }

  function normalizeEngagement(record, source) {
    const timestamp = new Date(record.Timestamp || '');
    return {
      ...record,
      _timestamp: Number.isNaN(timestamp.getTime()) ? null : timestamp,
      _timestampMs: Number.isNaN(timestamp.getTime()) ? null : timestamp.getTime(),
      _sourceYearKey: String(source.yearKey),
      _sourceLabel: source.label
    };
  }

  function normalizeFinance(record, source) {
    const schoolYearEnd = parseSchoolYearEnd(record, source.yearKey);
    const date = parseEventDate(record, schoolYearEnd);
    const quantity = toNumber(record.Quantity || record.Units || record['Item Count']);
    const unitCost = toCurrencyNumber(record['Unit Cost'] || record['Cost Per Unit'] || record['Per Member Cost']);
    const totalCost = toCurrencyNumber(record['Total Cost'] || record.Amount || record.Cost) || (quantity * unitCost);
    const coveredAmount = toCurrencyNumber(record['Covered Amount'] || record.Revenue || record.Sponsorship || record.Offset);
    const memberCount = toNumber(record['Member Count'] || record.Attendance || record['Attendee Count']);

    return {
      ...record,
      Category: record.Category || record['Cost Category'] || record['Expense Type'] || 'General',
      FundingSource: record['Funding Source'] || record['Paid By'] || '',
      Quantity: quantity,
      UnitCost: unitCost,
      TotalCost: totalCost,
      CoveredAmount: coveredAmount,
      NetCost: Math.max(totalCost - coveredAmount, 0),
      MemberCount: memberCount,
      SchoolYearEnd: schoolYearEnd,
      _sourceYearKey: String(source.yearKey),
      _sourceLabel: source.label,
      _date: date,
      _sortDate: date ? date.getTime() : Number.MAX_SAFE_INTEGER
    };
  }

  function normalizeOpportunity(record) {
    return {
      ...record,
      Latitude: Number(record.Latitude || record.Lat || 0) || 0,
      Longitude: Number(record.Longitude || record.Lng || 0) || 0,
      Readiness: toNumber(record.Readiness || 0),
      Reach: toNumber(record.Reach || 0),
      CommunityImpact: toNumber(record.CommunityImpact || 0),
      CareerExposure: toNumber(record.CareerExposure || 0),
      LeadershipPotential: toNumber(record.LeadershipPotential || 0),
      YouthFriendly: toNumber(record.YouthFriendly || 0),
      GroupFriendly: toNumber(record.GroupFriendly || 0),
      PublicEvents: toNumber(record.PublicEvents || 0),
      LowCost: toNumber(record.LowCost || 0),
      FocusTags: String(record.OpportunityFocus || '').split('|').map(item => item.trim()).filter(Boolean),
      BestForTags: String(record['Best For'] || '').split('|').map(item => item.trim()).filter(Boolean)
    };
  }

  function buildEventLookup(events) {
    const lookup = new Map();
    events.forEach(eventRecord => {
      const name = String(eventRecord['Event Name'] || '').trim();
      const date = String(eventRecord.Date || '').trim();
      lookup.set(`${eventRecord._sourceYearKey}|||${name}|||${date}`, eventRecord);
      if (!lookup.has(`${eventRecord._sourceYearKey}|||${name}`)) {
        lookup.set(`${eventRecord._sourceYearKey}|||${name}`, eventRecord);
      }
    });
    return lookup;
  }

  function computeFinanceMetrics(financeRows, events) {
    const eventLookup = buildEventLookup(events);
    return financeRows.map(row => {
      const eventName = String(row['Event Name'] || '').trim();
      const eventDate = String(row.Date || '').trim();
      const matchedEvent = eventLookup.get(`${row._sourceYearKey}|||${eventName}|||${eventDate}`) || eventLookup.get(`${row._sourceYearKey}|||${eventName}`) || null;
      const effectiveMembers = row.MemberCount || matchedEvent?.Attendance || 0;

      return {
        ...row,
        LinkedEventType: matchedEvent?.['Event Type'] || row['Event Type'] || row.LinkedEventType || 'Unassigned',
        LinkedAttendance: matchedEvent?.Attendance || row.LinkedAttendance || 0,
        EffectiveMemberCount: effectiveMembers,
        CostPerMember: effectiveMembers ? row.NetCost / effectiveMembers : 0,
        GrossCostPerMember: effectiveMembers ? row.TotalCost / effectiveMembers : 0,
        _eventKey: `${row._sourceYearKey}|||${eventName}|||${eventDate}`,
        _eventLabel: eventName ? `${eventName}${eventDate ? ` (${eventDate})` : ''}` : 'Unassigned Cost Entry'
      };
    }).sort((a, b) => a._sortDate - b._sortDate);
  }

  function eventMatchesResponse(eventRecord, responseRecord) {
    const sameName = String(responseRecord['Event Name'] || '').trim() === String(eventRecord['Event Name'] || '').trim();
    if (!sameName) return false;
    const responseYear = String(responseRecord['School Year End'] || responseRecord.Year || responseRecord._sourceYearKey || '');
    return responseYear ? responseYear === String(eventRecord._sourceYearKey) : responseRecord._sourceYearKey === eventRecord._sourceYearKey;
  }

  function buildResponseMap(events, engagementRows) {
    const responseMap = new Map(events.map(eventRecord => [eventRecord, []]));
    const groupedEvents = events.reduce((collection, eventRecord) => {
      const key = `${eventRecord._sourceYearKey}|||${String(eventRecord['Event Name'] || '').trim()}`;
      if (!collection[key]) collection[key] = [];
      collection[key].push(eventRecord);
      return collection;
    }, {});

    Object.values(groupedEvents).forEach(group => group.sort((a, b) => a._sortDate - b._sortDate));

    engagementRows.forEach(responseRecord => {
      const key = `${responseRecord._sourceYearKey}|||${String(responseRecord['Event Name'] || '').trim()}`;
      const candidates = groupedEvents[key] || [];
      if (!candidates.length) return;

      let selected = candidates[0];
      if (candidates.length > 1 && responseRecord._timestampMs) {
        selected = [...candidates].sort((a, b) => {
          const distanceA = Math.abs((a._sortDate || responseRecord._timestampMs) - responseRecord._timestampMs);
          const distanceB = Math.abs((b._sortDate || responseRecord._timestampMs) - responseRecord._timestampMs);
          return distanceA - distanceB;
        })[0];
      }

      if (responseMap.has(selected)) {
        responseMap.get(selected).push(responseRecord);
      }
    });

    return responseMap;
  }

  function classifyCommentThemes(comment) {
    const text = String(comment || '').toLowerCase();
    if (!text.trim()) return [];

    const themeRules = [
      { theme: 'Belonging', keywords: ['friend', 'friends', 'social', 'people', 'community', 'together', 'welcome'] },
      { theme: 'Energy', keywords: ['fun', 'exciting', 'enjoy', 'awesome', 'great', 'loved', 'amazing'] },
      { theme: 'Timing', keywords: ['early', 'late', 'time', 'timing', 'schedule', 'long', 'short'] },
      { theme: 'Logistics', keywords: ['hot', 'cold', 'line', 'location', 'room', 'parking', 'crowded', 'organized'] },
      { theme: 'Communication', keywords: ['announcement', 'remind', 'told', 'hear about', 'communication', 'message', 'email'] },
      { theme: 'Leadership', keywords: ['leader', 'officer', 'organized', 'helpful', 'supportive'] },
      { theme: 'Competition', keywords: ['competition', 'competitive', 'state', 'area', 'leadership conference'] },
      { theme: 'Service', keywords: ['volunteer', 'service', 'helping', 'community', 'charity'] }
    ];

    return themeRules.filter(rule => rule.keywords.some(keyword => text.includes(keyword))).map(rule => rule.theme);
  }

  function summarizeThemeCounts(themeCounts) {
    return Object.entries(themeCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([theme, count]) => `${theme} (${count})`);
  }

  function confidenceLabel(level) {
    if (level >= 0.72) return 'High';
    if (level >= 0.46) return 'Medium';
    return 'Low';
  }

  function buildPredictionContext(allEvents, targetEvent, options = {}) {
    const comparisonPool = allEvents.filter(eventRecord => {
      if (options.excludeEvent && eventRecord === options.excludeEvent) return false;
      if (targetEvent && options.onlyHistorical && targetEvent._date && eventRecord._date && eventRecord._date >= targetEvent._date) return false;
      return true;
    });

    const overallAverage = average(comparisonPool.map(eventRecord => eventRecord.Attendance)) || targetEvent?.Attendance || 0;
    const components = [];

    function addComponent(label, eventsSubset, baseWeight) {
      if (!eventsSubset.length) return;
      const value = average(eventsSubset.map(eventRecord => eventRecord.Attendance));
      const stability = 1 - clamp(standardDeviation(eventsSubset.map(eventRecord => eventRecord.Attendance)) / Math.max(value, 1), 0, 1);
      const weight = baseWeight * clamp(eventsSubset.length / 4, 0.35, 1) * (0.6 + stability * 0.4);
      components.push({ label, weight, value, sampleSize: eventsSubset.length });
    }

    addComponent('Similar event type', comparisonPool.filter(eventRecord => eventRecord['Event Type'] === targetEvent['Event Type']), 0.42);
    addComponent('Same FBLA month', comparisonPool.filter(eventRecord => eventRecord['Month Name'] === targetEvent['Month Name']), 0.24);
    addComponent('Same season', comparisonPool.filter(eventRecord => eventRecord._season === targetEvent._season), 0.14);
    addComponent('Same weekday', comparisonPool.filter(eventRecord => eventRecord._weekday === targetEvent._weekday), 0.12);
    addComponent('Same time bucket', comparisonPool.filter(eventRecord => eventRecord._timeBucket === targetEvent._timeBucket && eventRecord._timeBucket !== 'Unknown'), 0.08);

    const sameYear = comparisonPool.filter(eventRecord => eventRecord._sourceYearKey === targetEvent._sourceYearKey).sort((a, b) => a._sortDate - b._sortDate);
    addComponent('Recent chapter momentum', sameYear.slice(-3), 0.22);

    const totalWeight = components.reduce((sum, component) => sum + component.weight, 0) || 1;
    const weightedPrediction = components.reduce((sum, component) => sum + (component.value * component.weight), 0) / totalWeight;
    const prediction = components.length ? weightedPrediction : overallAverage;
    const spread = standardDeviation(components.map(component => component.value)) || prediction * 0.18;
    const uncertainty = Math.max(spread, prediction * (components.length < 2 ? 0.22 : 0.12));
    const confidence = clamp((totalWeight / 1.1) * (1 - clamp(spread / Math.max(prediction, 1), 0, 0.75)), 0.18, 0.94);
    const sortedComponents = [...components].sort((a, b) => b.weight - a.weight);

    return {
      prediction,
      low: Math.max(0, prediction - uncertainty),
      high: prediction + uncertainty,
      confidence,
      confidenceLabel: confidenceLabel(confidence),
      explanation: sortedComponents.slice(0, 3).map(component => `${component.label} is averaging ${component.value.toFixed(0)} attendees (${component.sampleSize} comparable events).`),
      strongestDriver: sortedComponents[0]?.label || 'Overall chapter average'
    };
  }

  function buildScenarioPrediction(allEvents, scenario) {
    const pseudoEvent = {
      'Event Type': scenario.eventType,
      'Month Name': scenario.monthName,
      _season: seasonFromMonth(scenario.monthName),
      _weekday: scenario.weekday,
      _timeBucket: scenario.timeBucket || 'Unknown',
      _sourceYearKey: scenario.yearKey || 'all'
    };

    const context = buildPredictionContext(allEvents, pseudoEvent, { onlyHistorical: false });
    const promotionBias = scenario.promotionStrength === 'Strong' ? 1.08 : scenario.promotionStrength === 'Light' ? 0.93 : 1;

    return {
      ...context,
      prediction: context.prediction * promotionBias,
      low: context.low * promotionBias,
      high: context.high * promotionBias,
      explanation: [
        ...context.explanation,
        scenario.promotionStrength === 'Strong'
          ? 'Strong promotion gives the forecast a modest lift.'
          : scenario.promotionStrength === 'Light'
            ? 'Light promotion slightly lowers the forecast.'
            : 'Standard promotion keeps the base forecast unchanged.'
      ]
    };
  }

  function normalizeFeatureValues(events, picker) {
    const values = events.map(picker);
    const min = Math.min(...values, 0);
    const max = Math.max(...values, 1);
    return events.map(eventRecord => max === min ? 0.5 : (picker(eventRecord) - min) / (max - min));
  }

  function clusterLabel(centroid) {
    if (centroid.attendance >= 0.7 && centroid.engagement >= 0.65) return 'Flagship Growth Events';
    if (centroid.retention >= 0.62 && centroid.conversion >= 0.5) return 'Retention Builders';
    return 'At-Risk / Experimental Events';
  }

  function buildEventClusters(events) {
    if (events.length < 3) {
      return events.map(eventRecord => ({ ...eventRecord, ClusterLabel: 'General Performance Cluster' }));
    }

    const attendanceNorm = normalizeFeatureValues(events, eventRecord => eventRecord.Attendance);
    const qualityNorm = normalizeFeatureValues(events, eventRecord => eventRecord.QualityScore);
    const retentionNorm = normalizeFeatureValues(events, eventRecord => eventRecord.RetentionScore);
    const conversionNorm = normalizeFeatureValues(events, eventRecord => eventRecord.FirstTimeConversion);

    const vectors = events.map((eventRecord, index) => ({
      eventRecord,
      values: [attendanceNorm[index], qualityNorm[index], retentionNorm[index], conversionNorm[index]]
    }));

    let centroids = [vectors[0].values, vectors[Math.floor(vectors.length / 2)].values, vectors[vectors.length - 1].values];

    for (let iteration = 0; iteration < 8; iteration += 1) {
      const groups = centroids.map(() => []);
      vectors.forEach(vector => {
        let bestIndex = 0;
        let bestDistance = Number.MAX_SAFE_INTEGER;
        centroids.forEach((centroid, index) => {
          const distance = Math.sqrt(centroid.reduce((sum, value, centroidIndex) => sum + ((value - vector.values[centroidIndex]) ** 2), 0));
          if (distance < bestDistance) {
            bestDistance = distance;
            bestIndex = index;
          }
        });
        groups[bestIndex].push(vector);
      });

      centroids = groups.map((group, index) => {
        if (!group.length) return centroids[index];
        return [0, 1, 2, 3].map(featureIndex => average(group.map(vector => vector.values[featureIndex])));
      });
    }

    return vectors.map(vector => {
      let clusterIndex = 0;
      let bestDistance = Number.MAX_SAFE_INTEGER;
      centroids.forEach((centroid, index) => {
        const distance = Math.sqrt(centroid.reduce((sum, value, centroidIndex) => sum + ((value - vector.values[centroidIndex]) ** 2), 0));
        if (distance < bestDistance) {
          bestDistance = distance;
          clusterIndex = index;
        }
      });

      const centroid = {
        attendance: centroids[clusterIndex][0],
        engagement: centroids[clusterIndex][1],
        retention: centroids[clusterIndex][2],
        conversion: centroids[clusterIndex][3]
      };

      return { ...vector.eventRecord, ClusterIndex: clusterIndex, ClusterLabel: clusterLabel(centroid) };
    });
  }

  // Weighted average over the components that have data. With every component present this is
  // exactly the original weighted sum (the weights add up to 1). Missing survey signals are left out
  // instead of being counted as 0%, which used to drag every event without survey responses to the
  // bottom of the rankings.
  function weightedScore(components) {
    const usable = components.filter(component => component.available);
    const totalWeight = usable.reduce((sum, component) => sum + component.weight, 0);
    if (!totalWeight) return 0;
    return usable.reduce((sum, component) => sum + (component.value * component.weight), 0) / totalWeight;
  }

  // Averages for survey-based metrics use only the events that have survey data for that metric.
  function feedbackAverage(events, picker, hasData = eventRecord => eventRecord.HasFeedback) {
    return average(events.filter(hasData).map(picker));
  }

  function computeMetrics(events, engagementRows) {
    const maxAttendance = Math.max(...events.map(eventRecord => eventRecord.Attendance), 1);
    const responseMap = buildResponseMap(events, engagementRows);
    const eventsByYear = events.reduce((collection, eventRecord) => {
      if (!collection[eventRecord._sourceYearKey]) collection[eventRecord._sourceYearKey] = [];
      collection[eventRecord._sourceYearKey].push(eventRecord);
      return collection;
    }, {});

    Object.values(eventsByYear).forEach(yearEvents => yearEvents.sort((a, b) => a._sortDate - b._sortDate));

    events.forEach(eventRecord => {
      const responses = responseMap.get(eventRecord) || [];
      const ratings = responses.map(responseRecord => toNumber(responseRecord.Rating)).filter(Boolean);
      const avgRating = average(ratings);
      const returnIntent = responses.filter(responseRecord => normalizeYesNo(responseRecord['Would you attend again?']) === 'yes').length / Math.max(responses.length, 1);
      const maybeRate = responses.filter(responseRecord => normalizeYesNo(responseRecord['Would you attend again?']) === 'maybe').length / Math.max(responses.length, 1);
      const returningRate = responses.filter(responseRecord => normalizeYesNo(responseRecord['Is this your first FBLA event?']) === 'no').length / Math.max(responses.length, 1);
      const firstTimers = responses.filter(responseRecord => normalizeYesNo(responseRecord['Is this your first FBLA event?']) === 'yes');
      const firstTimeConversion = firstTimers.filter(responseRecord => normalizeYesNo(responseRecord['Would you attend again?']) === 'yes').length / Math.max(firstTimers.length, 1);
      const recentParticipationRate = responses.filter(responseRecord => normalizeYesNo(responseRecord['Have you attended an FBLA event in the last 30 days?']) === 'yes').length / Math.max(responses.length, 1);
      const firstTimerShare = firstTimers.length / Math.max(responses.length, 1);
      const attendanceScore = eventRecord.Attendance / maxAttendance;
      const ratingScore = avgRating / 5;
      const hasFeedback = responses.length > 0;
      const hasRatings = ratings.length > 0;
      const hasFirstTimers = firstTimers.length > 0;

      eventRecord.ResponseCount = responses.length;
      eventRecord.AvgRating = avgRating;
      eventRecord.WouldAttendPercent = responses.length ? returnIntent : 0;
      eventRecord.MaybeAttendPercent = responses.length ? maybeRate : 0;
      eventRecord.ReturningRate = responses.length ? returningRate : 0;
      eventRecord.FirstTimerShare = responses.length ? firstTimerShare : 0;
      eventRecord.FirstTimeConversion = firstTimers.length ? firstTimeConversion : 0;
      eventRecord.RecentParticipationRate = responses.length ? recentParticipationRate : 0;
      eventRecord.HasFeedback = hasFeedback;
      eventRecord.HasRatings = hasRatings;
      eventRecord.HasFirstTimers = hasFirstTimers;
      eventRecord.EngagementIndex = weightedScore([
        { value: attendanceScore, weight: 0.32, available: true },
        { value: ratingScore, weight: 0.28, available: hasRatings },
        { value: returnIntent, weight: 0.2, available: hasFeedback },
        { value: firstTimeConversion, weight: 0.1, available: hasFirstTimers },
        { value: recentParticipationRate, weight: 0.1, available: hasFeedback }
      ]) * 100;
      eventRecord.RetentionScore = weightedScore([
        { value: returnIntent, weight: 0.42, available: hasFeedback },
        { value: returningRate, weight: 0.23, available: hasFeedback },
        { value: firstTimeConversion, weight: 0.2, available: hasFirstTimers },
        { value: recentParticipationRate, weight: 0.15, available: hasFeedback }
      ]) * 100;
      eventRecord.QualityScore = weightedScore([
        { value: attendanceScore, weight: 0.22, available: true },
        { value: ratingScore, weight: 0.24, available: hasRatings },
        { value: eventRecord.EngagementIndex / 100, weight: 0.22, available: true },
        { value: eventRecord.RetentionScore / 100, weight: 0.18, available: hasFeedback },
        { value: firstTimeConversion, weight: 0.14, available: hasFirstTimers }
      ]) * 100;
      const themeCounts = {};
      responses.forEach(responseRecord => {
        classifyCommentThemes(responseRecord.Comment).forEach(theme => {
          themeCounts[theme] = (themeCounts[theme] || 0) + 1;
        });
      });
      eventRecord.CommentThemeCounts = themeCounts;
      eventRecord.TopThemes = summarizeThemeCounts(themeCounts);
      eventRecord._responses = responses;
    });

    Object.values(eventsByYear).forEach(yearEvents => {
      yearEvents.forEach((eventRecord, index) => {
        const previous = index > 0 ? yearEvents[index - 1] : null;
        const next = index < yearEvents.length - 1 ? yearEvents[index + 1] : null;
        eventRecord.PreviousAttendance = previous ? previous.Attendance : 0;
        eventRecord.NextAttendance = next ? next.Attendance : 0;
        eventRecord.MomentumRate = previous ? growthRate(eventRecord.Attendance, previous.Attendance) : 0;
        eventRecord.NextMomentumRate = next ? growthRate(next.Attendance, eventRecord.Attendance) : 0;
        eventRecord.MomentumLabel = next ? next['Event Name'] : 'No next event';
      });
    });

    const clustered = buildEventClusters(events);
    clustered.forEach((clusteredEvent, index) => {
      events[index].ClusterIndex = clusteredEvent.ClusterIndex;
      events[index].ClusterLabel = clusteredEvent.ClusterLabel;
    });

    events.forEach(eventRecord => {
      const prediction = buildPredictionContext(events, eventRecord, { excludeEvent: eventRecord, onlyHistorical: true });
      eventRecord.PredictedAttendance = prediction.prediction;
      eventRecord.PredictionLow = prediction.low;
      eventRecord.PredictionHigh = prediction.high;
      eventRecord.PredictionConfidence = prediction.confidence;
      eventRecord.PredictionConfidenceLabel = prediction.confidenceLabel;
      eventRecord.PredictionWhy = prediction.explanation;
      eventRecord.PredictionDelta = eventRecord.Attendance - prediction.prediction;
    });

    return events.sort((a, b) => a._sortDate - b._sortDate);
  }

  function summarizeSelection(events) {
    if (!events.length) {
      return {
        totalEvents: 0,
        totalResponses: 0,
        avgAttendance: 0,
        avgRating: 0,
        avgEngagement: 0,
        avgRetentionScore: 0,
        avgQualityScore: 0,
        avgReturnIntent: 0,
        avgReturningRate: 0,
        avgFirstTimeConversion: 0,
        avgFirstTimerShare: 0,
        avgRecentParticipation: 0,
        avgPredictedAttendance: 0,
        growthRate: 0,
        attendanceConsistency: 0,
        medianAttendance: 0
      };
    }

    const attendances = events.map(eventRecord => eventRecord.Attendance);
    const totals = events.reduce((summary, eventRecord) => {
      summary.totalResponses += eventRecord.ResponseCount;
      summary.avgAttendance += eventRecord.Attendance;
      summary.avgRating += eventRecord.AvgRating;
      summary.avgEngagement += eventRecord.EngagementIndex;
      summary.avgRetentionScore += eventRecord.RetentionScore;
      summary.avgQualityScore += eventRecord.QualityScore;
      summary.avgReturnIntent += eventRecord.WouldAttendPercent;
      summary.avgReturningRate += eventRecord.ReturningRate;
      summary.avgFirstTimeConversion += eventRecord.FirstTimeConversion;
      summary.avgFirstTimerShare += eventRecord.FirstTimerShare;
      summary.avgRecentParticipation += eventRecord.RecentParticipationRate;
      summary.avgPredictedAttendance += eventRecord.PredictedAttendance;
      return summary;
    }, {
      totalResponses: 0,
      avgAttendance: 0,
      avgRating: 0,
      avgEngagement: 0,
      avgRetentionScore: 0,
      avgQualityScore: 0,
      avgReturnIntent: 0,
      avgReturningRate: 0,
      avgFirstTimeConversion: 0,
      avgFirstTimerShare: 0,
      avgRecentParticipation: 0,
      avgPredictedAttendance: 0
    });

    // Order by date so "growth" compares the earliest and latest events in the selection.
    const chronological = [...events].sort((a, b) => a._sortDate - b._sortDate);
    const first = chronological[0];
    const last = chronological[chronological.length - 1];
    const consistency = 100 - clamp((standardDeviation(attendances) / Math.max(average(attendances), 1)) * 100, 0, 100);

    return {
      totalEvents: events.length,
      totalResponses: totals.totalResponses,
      eventsWithFeedback: events.filter(eventRecord => eventRecord.HasFeedback).length,
      avgAttendance: totals.avgAttendance / events.length,
      avgRating: feedbackAverage(events, eventRecord => eventRecord.AvgRating, eventRecord => eventRecord.HasRatings),
      avgEngagement: totals.avgEngagement / events.length,
      avgRetentionScore: feedbackAverage(events, eventRecord => eventRecord.RetentionScore),
      avgQualityScore: totals.avgQualityScore / events.length,
      avgReturnIntent: feedbackAverage(events, eventRecord => eventRecord.WouldAttendPercent),
      avgReturningRate: feedbackAverage(events, eventRecord => eventRecord.ReturningRate),
      avgFirstTimeConversion: feedbackAverage(events, eventRecord => eventRecord.FirstTimeConversion, eventRecord => eventRecord.HasFirstTimers),
      avgFirstTimerShare: feedbackAverage(events, eventRecord => eventRecord.FirstTimerShare),
      avgRecentParticipation: feedbackAverage(events, eventRecord => eventRecord.RecentParticipationRate),
      avgPredictedAttendance: totals.avgPredictedAttendance / events.length,
      growthRate: first && last ? growthRate(last.Attendance, first.Attendance) : 0,
      attendanceConsistency: consistency,
      medianAttendance: median(attendances)
    };
  }

  function buildMonthlySeries(events, selectedYearKey) {
    const yearKeys = selectedYearKey === 'all' ? [...new Set(events.map(eventRecord => eventRecord._sourceYearKey))] : [selectedYearKey];
    return yearKeys.map(yearKey => {
      const yearEvents = events.filter(eventRecord => eventRecord._sourceYearKey === yearKey);
      return {
        yearKey,
        label: schoolYearLabelFromKey(yearKey),
        attendance: FBLA_MONTH_ORDER.map(monthName => yearEvents.filter(eventRecord => eventRecord['Month Name'] === monthName).reduce((sum, eventRecord) => sum + eventRecord.Attendance, 0)),
        quality: FBLA_MONTH_ORDER.map(monthName => {
          const monthEvents = yearEvents.filter(eventRecord => eventRecord['Month Name'] === monthName);
          return monthEvents.length ? average(monthEvents.map(eventRecord => eventRecord.QualityScore)) : null;
        }),
        retention: FBLA_MONTH_ORDER.map(monthName => {
          const monthEvents = yearEvents.filter(eventRecord => eventRecord['Month Name'] === monthName && eventRecord.HasFeedback);
          return monthEvents.length ? average(monthEvents.map(eventRecord => eventRecord.RetentionScore)) : null;
        })
      };
    });
  }

  function buildTypePerformance(events) {
    const types = [...new Set(events.map(eventRecord => eventRecord['Event Type']))];
    return types.map(type => {
      const typeEvents = events.filter(eventRecord => eventRecord['Event Type'] === type);
      const attendanceValues = typeEvents.map(eventRecord => eventRecord.Attendance);
      return {
        type,
        count: typeEvents.length,
        avgAttendance: average(attendanceValues),
        avgQualityScore: average(typeEvents.map(eventRecord => eventRecord.QualityScore)),
        avgRetentionScore: feedbackAverage(typeEvents, eventRecord => eventRecord.RetentionScore),
        avgReturnIntent: feedbackAverage(typeEvents, eventRecord => eventRecord.WouldAttendPercent),
        avgFirstTimeConversion: feedbackAverage(typeEvents, eventRecord => eventRecord.FirstTimeConversion, eventRecord => eventRecord.HasFirstTimers),
        consistency: 100 - clamp((standardDeviation(attendanceValues) / Math.max(average(attendanceValues), 1)) * 100, 0, 100)
      };
    }).sort((a, b) => b.avgQualityScore - a.avgQualityScore);
  }

  function buildSeasonPerformance(events) {
    return ['Fall', 'Winter', 'Spring', 'Summer'].map(season => {
      const seasonEvents = events.filter(eventRecord => eventRecord._season === season);
      return {
        season,
        count: seasonEvents.length,
        avgAttendance: average(seasonEvents.map(eventRecord => eventRecord.Attendance)),
        avgQualityScore: average(seasonEvents.map(eventRecord => eventRecord.QualityScore)),
        avgRetentionScore: feedbackAverage(seasonEvents, eventRecord => eventRecord.RetentionScore)
      };
    }).filter(entry => entry.count > 0);
  }

  function buildMonthPerformance(events) {
    return sortFblaMonths([...new Set(events.map(eventRecord => eventRecord['Month Name']))]).map(monthName => {
      const monthEvents = events.filter(eventRecord => eventRecord['Month Name'] === monthName);
      return {
        month: monthName,
        count: monthEvents.length,
        avgAttendance: average(monthEvents.map(eventRecord => eventRecord.Attendance)),
        avgQualityScore: average(monthEvents.map(eventRecord => eventRecord.QualityScore)),
        avgRetentionScore: feedbackAverage(monthEvents, eventRecord => eventRecord.RetentionScore)
      };
    });
  }

  function buildTimingInsights(events) {
    const weekdayInsights = WEEKDAY_NAMES.map(day => {
      const dayEvents = events.filter(eventRecord => eventRecord._weekday === day);
      return {
        label: day,
        count: dayEvents.length,
        avgAttendance: average(dayEvents.map(eventRecord => eventRecord.Attendance)),
        avgQualityScore: average(dayEvents.map(eventRecord => eventRecord.QualityScore))
      };
    }).filter(entry => entry.count > 0).sort((a, b) => b.avgQualityScore - a.avgQualityScore);

    const timeInsights = TIME_BUCKETS.map(bucket => {
      const bucketEvents = events.filter(eventRecord => eventRecord._timeBucket === bucket);
      return {
        label: bucket,
        count: bucketEvents.length,
        avgAttendance: average(bucketEvents.map(eventRecord => eventRecord.Attendance)),
        avgQualityScore: average(bucketEvents.map(eventRecord => eventRecord.QualityScore))
      };
    }).filter(entry => entry.count > 0).sort((a, b) => b.avgQualityScore - a.avgQualityScore);

    return {
      bestWeekday: weekdayInsights[0] || null,
      bestTimeBucket: timeInsights[0] || null,
      weekdayInsights,
      timeInsights,
      hasTimeData: timeInsights.some(entry => entry.label !== 'Unknown')
    };
  }

  function buildExecutiveSummary(events) {
    const summary = summarizeSelection(events);
    const typePerformance = buildTypePerformance(events);
    const timing = buildTimingInsights(events);
    return [
      {
        title: 'Top growth lever',
        detail: typePerformance[0] ? `${typePerformance[0].type} events are leading at ${typePerformance[0].avgQualityScore.toFixed(1)} quality with ${typePerformance[0].avgAttendance.toFixed(0)} average attendance.` : 'Add more event data to detect the strongest format.'
      },
      {
        title: 'Current chapter health',
        detail: `The chapter is averaging ${summary.avgAttendance.toFixed(0)} attendance, ${summary.avgQualityScore.toFixed(1)} quality, and ${summary.avgRetentionScore.toFixed(1)} retention.`
      },
      {
        title: 'Best timing signal',
        detail: timing.bestWeekday ? `${timing.bestWeekday.label} is the strongest day signal so far${timing.hasTimeData && timing.bestTimeBucket ? `, with ${timing.bestTimeBucket.label.toLowerCase()} as the strongest time bucket` : ''}.` : 'Timing insights will appear once more event data is available.'
      }
    ];
  }

  function buildRiskAlerts(events) {
    const alerts = [];
    const recentEvents = [...events].sort((a, b) => a._sortDate - b._sortDate).slice(-4);
    if (recentEvents.length >= 3) {
      const trend = growthRate(average(recentEvents.slice(-2).map(eventRecord => eventRecord.Attendance)), average(recentEvents.slice(0, 2).map(eventRecord => eventRecord.Attendance)));
      if (trend < -0.12) alerts.push({ level: 'high', title: 'Attendance trend is slipping', detail: `Recent events are down ${(Math.abs(trend) * 100).toFixed(0)}% versus the earlier recent baseline.` });
    }
    const lowIntentEvents = events.filter(eventRecord => eventRecord.HasFeedback && eventRecord.WouldAttendPercent < 0.55);
    if (lowIntentEvents.length) alerts.push({ level: 'medium', title: 'Return intent risk detected', detail: `${lowIntentEvents.length} event${lowIntentEvents.length === 1 ? '' : 's'} are under 55% return intent and should be reviewed for format or messaging changes.` });
    const predictionMisses = events.filter(eventRecord => eventRecord.PredictionConfidence > 0.5 && eventRecord.Attendance < eventRecord.PredictionLow);
    if (predictionMisses.length) alerts.push({ level: 'medium', title: 'Forecast misses suggest execution issues', detail: `${predictionMisses.length} event${predictionMisses.length === 1 ? '' : 's'} underperformed even against the lower confidence bound.` });
    const weakConversion = events.filter(eventRecord => eventRecord.FirstTimeConversion > 0 && eventRecord.FirstTimeConversion < 0.5);
    if (weakConversion.length) alerts.push({ level: 'low', title: 'First-time conversion can improve', detail: `${weakConversion.length} event${weakConversion.length === 1 ? '' : 's'} are bringing in first-timers but not converting them strongly into likely returners.` });
    return alerts.slice(0, 4);
  }

  function returnIntentText(eventRecord) {
    return eventRecord.HasFeedback ? `${(eventRecord.WouldAttendPercent * 100).toFixed(0)}% return intent` : 'no survey responses yet';
  }

  function buildRecommendations(events) {
    const typePerformance = buildTypePerformance(events);
    const monthPerformance = buildMonthPerformance(events).sort((a, b) => b.avgQualityScore - a.avgQualityScore);
    const timing = buildTimingInsights(events);
    const bestEvent = [...events].sort((a, b) => b.QualityScore - a.QualityScore)[0];
    const worstEvent = [...events].sort((a, b) => a.QualityScore - b.QualityScore)[0];
    const recommendations = [];
    if (typePerformance[0]) recommendations.push({ title: `Scale ${typePerformance[0].type} events`, detail: `${typePerformance[0].type} leads the portfolio with ${typePerformance[0].avgQualityScore.toFixed(1)} quality and ${typePerformance[0].avgRetentionScore.toFixed(1)} retention.` });
    if (monthPerformance[0]) recommendations.push({ title: `Lean into ${monthPerformance[0].month}`, detail: `${monthPerformance[0].month} is the strongest month signal so far with ${monthPerformance[0].avgQualityScore.toFixed(1)} average quality.` });
    if (timing.bestWeekday) recommendations.push({ title: `Optimize toward ${timing.bestWeekday.label}`, detail: `${timing.bestWeekday.label} events are currently producing the best timing results.` });
    if (bestEvent) recommendations.push({ title: `Reuse the pattern from ${bestEvent['Event Name']}`, detail: `${bestEvent['Event Name']} is your best-performing event at ${bestEvent.QualityScore.toFixed(1)} quality with ${returnIntentText(bestEvent)}.` });
    if (worstEvent) recommendations.push({ title: `Rebuild the ${worstEvent['Event Name']} playbook`, detail: `Its quality score is only ${worstEvent.QualityScore.toFixed(1)}. Focus on timing, promotion, and a clearer value proposition.` });
    return recommendations.slice(0, 5);
  }

  function buildEventInsights(events) {
    const sorted = [...events].sort((a, b) => b.QualityScore - a.QualityScore);
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    return {
      best,
      worst,
      bestInsight: best ? `${best['Event Name']} is leading with ${best.QualityScore.toFixed(1)} quality, ${returnIntentText(best)}, and ${best.Attendance} attendance.` : 'No best-event insight available yet.',
      worstInsight: worst ? `${worst['Event Name']} is trailing at ${worst.QualityScore.toFixed(1)} quality. Improve promotion, event structure, or timing before repeating the format unchanged.` : 'No worst-event insight available yet.'
    };
  }

  function buildCommentThemeSummary(events) {
    const totals = {};
    events.forEach(eventRecord => {
      Object.entries(eventRecord.CommentThemeCounts || {}).forEach(([theme, count]) => {
        totals[theme] = (totals[theme] || 0) + count;
      });
    });

    return Object.entries(totals)
      .sort((a, b) => b[1] - a[1])
      .map(([theme, count]) => ({ theme, count }));
  }

  function buildWeeklyBrief(events) {
    const recentEvents = [...events].sort((a, b) => a._sortDate - b._sortDate).slice(-4);
    const summary = summarizeSelection(recentEvents);
    const themeSummary = buildCommentThemeSummary(recentEvents);
    const bestEvent = [...recentEvents].sort((a, b) => b.QualityScore - a.QualityScore)[0];
    const watchEvent = [...recentEvents].sort((a, b) => a.QualityScore - b.QualityScore)[0];

    return {
      headline: recentEvents.length
        ? `Weekly brief based on the latest ${recentEvents.length} event${recentEvents.length === 1 ? '' : 's'}`
        : 'Weekly brief unavailable until events are loaded',
      bullets: recentEvents.length ? [
        `Average attendance is ${summary.avgAttendance.toFixed(0)} with a ${(summary.growthRate * 100).toFixed(0)}% trend across the latest window.`,
        bestEvent ? `${bestEvent['Event Name']} is the strongest recent model at ${bestEvent.QualityScore.toFixed(1)} quality.` : 'No strongest event identified yet.',
        watchEvent ? `${watchEvent['Event Name']} needs attention with ${watchEvent.QualityScore.toFixed(1)} quality and ${returnIntentText(watchEvent)}.` : 'No watch-list event identified yet.',
        themeSummary.length ? `Top comment themes this week: ${themeSummary.slice(0, 3).map(item => `${item.theme} (${item.count})`).join(', ')}.` : 'No comment themes available yet.'
      ] : ['Add more event history to generate the officer brief.']
    };
  }

  function buildGoalTracking(events, goals) {
    const summary = summarizeSelection(events);
    const resolvedGoals = { ...DEFAULT_CONFIG.goals, ...(goals || {}) };
    return [
      { key: 'averageAttendance', label: 'Average Attendance Goal', current: summary.avgAttendance, target: resolvedGoals.averageAttendance },
      { key: 'averageQualityScore', label: 'Quality Score Goal', current: summary.avgQualityScore, target: resolvedGoals.averageQualityScore },
      { key: 'averageRetentionScore', label: 'Retention Score Goal', current: summary.avgRetentionScore, target: resolvedGoals.averageRetentionScore },
      { key: 'totalEvents', label: 'Events Run Goal', current: summary.totalEvents, target: resolvedGoals.totalEvents }
    ].map(goal => ({ ...goal, progress: goal.target ? clamp((goal.current / goal.target) * 100, 0, 100) : 0, remaining: Math.max(goal.target - goal.current, 0) }));
  }

  function summarizeFinance(financeRows) {
    if (!financeRows.length) {
      return {
        totalEntries: 0,
        totalGrossCost: 0,
        totalNetCost: 0,
        totalCoveredAmount: 0,
        totalMembers: 0,
        avgNetCostPerMember: 0,
        avgNetCostPerEvent: 0,
        coveredShare: 0
      };
    }

    const eventSummaries = buildFinanceEventSummary(financeRows);
    const totalGrossCost = financeRows.reduce((sum, row) => sum + row.TotalCost, 0);
    const totalNetCost = financeRows.reduce((sum, row) => sum + row.NetCost, 0);
    const totalCoveredAmount = financeRows.reduce((sum, row) => sum + row.CoveredAmount, 0);
    const totalMembers = eventSummaries.reduce((sum, row) => sum + row.memberCount, 0);

    return {
      totalEntries: financeRows.length,
      totalGrossCost,
      totalNetCost,
      totalCoveredAmount,
      totalMembers,
      avgNetCostPerMember: totalMembers ? totalNetCost / totalMembers : 0,
      avgNetCostPerEvent: eventSummaries.length ? totalNetCost / eventSummaries.length : 0,
      coveredShare: totalGrossCost ? totalCoveredAmount / totalGrossCost : 0
    };
  }

  function buildFinanceCategorySummary(financeRows) {
    const grouped = {};
    financeRows.forEach(row => {
      const key = row.Category || 'General';
      if (!grouped[key]) grouped[key] = { category: key, grossCost: 0, netCost: 0, coveredAmount: 0, count: 0 };
      grouped[key].grossCost += row.TotalCost;
      grouped[key].netCost += row.NetCost;
      grouped[key].coveredAmount += row.CoveredAmount;
      grouped[key].count += 1;
    });

    return Object.values(grouped).sort((a, b) => b.netCost - a.netCost);
  }

  function buildFinanceEventSummary(financeRows) {
    const grouped = {};
    financeRows.forEach(row => {
      if (!grouped[row._eventKey]) {
        grouped[row._eventKey] = {
          eventKey: row._eventKey,
          label: row._eventLabel,
          yearKey: row._sourceYearKey,
          yearLabel: row._sourceLabel,
          sortDate: row._sortDate,
          eventType: row.LinkedEventType,
          memberCount: row.EffectiveMemberCount,
          grossCost: 0,
          netCost: 0,
          coveredAmount: 0,
          lineItems: 0
        };
      }

      grouped[row._eventKey].grossCost += row.TotalCost;
      grouped[row._eventKey].netCost += row.NetCost;
      grouped[row._eventKey].coveredAmount += row.CoveredAmount;
      grouped[row._eventKey].lineItems += 1;
      grouped[row._eventKey].memberCount = Math.max(grouped[row._eventKey].memberCount, row.EffectiveMemberCount);
    });

    return Object.values(grouped).map(entry => ({
      ...entry,
      costPerMember: entry.memberCount ? entry.netCost / entry.memberCount : 0
    })).sort((a, b) => a.sortDate - b.sortDate);
  }

  function buildFinanceRecommendations(financeRows) {
    const summary = summarizeFinance(financeRows);
    const categories = buildFinanceCategorySummary(financeRows);
    const events = buildFinanceEventSummary(financeRows);
    const highestCostEvent = [...events].sort((a, b) => b.netCost - a.netCost)[0];
    const highestPerMemberEvent = [...events].filter(entry => entry.memberCount > 0).sort((a, b) => b.costPerMember - a.costPerMember)[0];
    const topCategory = categories[0];

    const recommendations = [];
    if (topCategory) recommendations.push({ title: `Watch ${topCategory.category} spending`, detail: `${topCategory.category} is your largest finance category at $${topCategory.netCost.toFixed(2)} net.` });
    if (highestCostEvent) recommendations.push({ title: `Review ${highestCostEvent.label}`, detail: `It is the highest-spend event at $${highestCostEvent.netCost.toFixed(2)} net across ${highestCostEvent.lineItems} line items.` });
    if (highestPerMemberEvent) recommendations.push({ title: 'Use cost-per-member as your planning guardrail', detail: `${highestPerMemberEvent.label} is currently the most expensive per member at $${highestPerMemberEvent.costPerMember.toFixed(2)}.` });
    recommendations.push({ title: 'Track gross and covered amounts separately', detail: `Your current covered share is ${(summary.coveredShare * 100).toFixed(0)}%, which helps you see true chapter exposure instead of only sticker price.` });
    return recommendations.slice(0, 4);
  }

  function buildABTest(events, options) {
    const groupA = events.filter(eventRecord => (!options.groupAType || options.groupAType === 'All' || eventRecord['Event Type'] === options.groupAType) && (!options.groupAMonth || options.groupAMonth === 'All' || eventRecord['Month Name'] === options.groupAMonth));
    const groupB = events.filter(eventRecord => (!options.groupBType || options.groupBType === 'All' || eventRecord['Event Type'] === options.groupBType) && (!options.groupBMonth || options.groupBMonth === 'All' || eventRecord['Month Name'] === options.groupBMonth));

    const metricsA = {
      attendance: average(groupA.map(eventRecord => eventRecord.Attendance)),
      quality: average(groupA.map(eventRecord => eventRecord.QualityScore)),
      retention: feedbackAverage(groupA, eventRecord => eventRecord.RetentionScore)
    };
    const metricsB = {
      attendance: average(groupB.map(eventRecord => eventRecord.Attendance)),
      quality: average(groupB.map(eventRecord => eventRecord.QualityScore)),
      retention: feedbackAverage(groupB, eventRecord => eventRecord.RetentionScore)
    };

    const qualityDelta = metricsA.quality - metricsB.quality;
    const winner = qualityDelta >= 0 ? 'A' : 'B';
    return {
      groupA,
      groupB,
      metricsA,
      metricsB,
      winner,
      summary: groupA.length && groupB.length ? `Format ${winner} is stronger on quality by ${Math.abs(qualityDelta).toFixed(1)} points.` : 'Select two event segments with data to compare them.'
    };
  }

  function filterEvents(events, filters = {}) {
    return events.filter(eventRecord => {
      if (filters.yearKey && filters.yearKey !== 'all' && eventRecord._sourceYearKey !== filters.yearKey) return false;
      if (filters.type && filters.type !== 'All' && eventRecord['Event Type'] !== filters.type) return false;
      if (filters.month && filters.month !== 'All' && eventRecord['Month Name'] !== filters.month) return false;
      return true;
    });
  }

  async function loadOpportunityCatalog(configOverride) {
    const config = configOverride || await loadConfig();
    const source = await loadFirstAvailable(config.opportunitiesSources || DEFAULT_CONFIG.opportunitiesSources);
    return source ? source.rows.map(normalizeOpportunity) : [];
  }

  async function loadConfig() {
    const configured = await fetchJsonIfPresent('data-sources.json');
    if (!configured) return DEFAULT_CONFIG;
    return {
      ...DEFAULT_CONFIG,
      ...configured,
      goals: { ...DEFAULT_CONFIG.goals, ...(configured.goals || {}) },
      sources: configured.sources && configured.sources.length ? configured.sources : DEFAULT_CONFIG.sources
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
        engagement: source.engagement || source.engagementUrl || [],
        finance: source.finance || source.financeUrl || []
      };

      const eventsSource = await loadFirstAvailable(normalizedSource.events);
      if (!eventsSource || !eventsSource.rows.length) continue;
      const engagementSource = await loadFirstAvailable(normalizedSource.engagement);
      const financeSource = await loadFirstAvailable(normalizedSource.finance);
      normalizedSource._eventsPath = eventsSource.path;
      normalizedSource._engagementPath = engagementSource ? engagementSource.path : '';
      normalizedSource._financePath = financeSource ? financeSource.path : '';

      sourceResults.push({
        source: normalizedSource,
        events: eventsSource.rows.map(record => normalizeEvent(record, normalizedSource)),
        engagement: (engagementSource?.rows || []).map(record => normalizeEngagement(record, normalizedSource)),
        finance: (financeSource?.rows || []).map(record => normalizeFinance(record, normalizedSource))
      });
    }

    const events = sourceResults.flatMap(result => result.events);
    const engagement = sourceResults.flatMap(result => result.engagement);
    const computedEvents = computeMetrics(events, engagement);
    const finance = computeFinanceMetrics(sourceResults.flatMap(result => result.finance), computedEvents);

    return {
      config,
      sources: sourceResults.map(result => ({
        yearKey: result.source.yearKey,
        label: result.source.label,
        eventsPath: result.source._eventsPath,
        engagementPath: result.source._engagementPath,
        financePath: result.source._financePath,
        eventCount: result.events.length,
        responseCount: result.engagement.length,
        financeCount: result.finance.length
      })),
      years: sourceResults.map(result => ({ yearKey: result.source.yearKey, label: result.source.label })),
      events: computedEvents,
      engagement,
      finance,
      refreshIntervalMs: (config.refreshIntervalMinutes || DEFAULT_CONFIG.refreshIntervalMinutes) * 60 * 1000
    };
  }

  // Parse an event-style date ("9/3", "9/3/2026", "2026-09-03") for a given school year key.
  // ISO dates are read as local calendar dates (not UTC midnight, which shows as the previous day).
  function parseRecordDate(rawDate, yearKey) {
    const raw = String(rawDate || '').trim();
    if (!raw) return null;
    const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoMatch) return new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    const schoolYearEnd = Number(yearKey) || null;
    return parseEventDate({ Date: raw }, schoolYearEnd);
  }

  return {
    FBLA_MONTH_ORDER,
    parseRecordDate,
    WEEKDAY_NAMES,
    TIME_BUCKETS,
    DEFAULT_CONFIG,
    sortFblaMonths,
    schoolYearLabelFromKey,
    loadAllData,
    loadOpportunityCatalog,
    filterEvents,
    summarizeSelection,
    buildMonthlySeries,
    buildTypePerformance,
    buildSeasonPerformance,
    buildMonthPerformance,
    buildTimingInsights,
    buildExecutiveSummary,
    buildRiskAlerts,
    buildRecommendations,
    buildEventInsights,
    buildCommentThemeSummary,
    buildWeeklyBrief,
    buildGoalTracking,
    buildScenarioPrediction,
    buildABTest,
    computeFinanceMetrics,
    summarizeFinance,
    buildFinanceCategorySummary,
    buildFinanceEventSummary,
    buildFinanceRecommendations
  };
})();
