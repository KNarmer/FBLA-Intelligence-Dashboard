const FBLA_OPPS = window.FBLADashboardData;
const GEOCODE_CACHE_KEY = 'fbla-opportunity-geocode-cache-v2';
const CRHS_ORIGIN = { label: 'Cinco Ranch High School', aliases: ['cinco ranch high school', 'crhs', '23440 cinco ranch blvd', '23440 cinco ranch boulevard'], lat: 29.7398, lng: -95.7774 };
const TAG_ALIASES = { service: 'community_service', community_visibility: 'chapter_visibility', outreach: 'chapter_visibility', career: 'career_exposure', education: 'career_exposure', stem: 'career_exposure' };
const GOALS = {
  community_service: { label: 'Community Service', tags: ['community_service', 'service', 'chapter_visibility'], weights: { proximity: 0.2, alignment: 0.22, impact: 0.24, readiness: 0.14, history: 0.12, contact: 0.08 }, metric: { community: 0.48, leadership: 0.2, reach: 0.14, career: 0.04, affordability: 0.14 }, pitch: 'service-driven community partnership' },
  career_exposure: { label: 'Career Exposure', tags: ['career_exposure', 'career', 'networking', 'education'], weights: { proximity: 0.18, alignment: 0.22, impact: 0.28, readiness: 0.12, history: 0.12, contact: 0.08 }, metric: { community: 0.06, leadership: 0.14, reach: 0.18, career: 0.48, affordability: 0.14 }, pitch: 'career-connected speaker or workshop partnership' },
  leadership: { label: 'Leadership', tags: ['leadership', 'chapter_visibility', 'education'], weights: { proximity: 0.18, alignment: 0.24, impact: 0.24, readiness: 0.14, history: 0.12, contact: 0.08 }, metric: { community: 0.18, leadership: 0.42, reach: 0.16, career: 0.08, affordability: 0.16 }, pitch: 'student-led leadership development collaboration' },
  networking: { label: 'Networking', tags: ['networking', 'career_exposure', 'career'], weights: { proximity: 0.17, alignment: 0.24, impact: 0.24, readiness: 0.12, history: 0.15, contact: 0.08 }, metric: { community: 0.08, leadership: 0.18, reach: 0.4, career: 0.22, affordability: 0.12 }, pitch: 'business networking and panel-style partnership' },
  chapter_visibility: { label: 'Chapter Visibility', tags: ['chapter_visibility', 'community_visibility', 'outreach'], weights: { proximity: 0.19, alignment: 0.22, impact: 0.25, readiness: 0.14, history: 0.12, contact: 0.08 }, metric: { community: 0.26, leadership: 0.16, reach: 0.34, career: 0.06, affordability: 0.18 }, pitch: 'high-visibility public-facing community event' }
};
const state = { allEvents: [], opportunities: [], charts: {}, known: new Map(), origin: CRHS_ORIGIN, token: 0, filters: { origin: CRHS_ORIGIN.label, radius: 12, goal: 'community_service', type: 'All', viability: 'viable_only' } };

const n = value => String(value || '').trim().toLowerCase();
const clamp = value => Math.max(0, Math.min(100, value));
const tagKey = value => TAG_ALIASES[n(value).replace(/\s+/g, '_')] || n(value).replace(/\s+/g, '_');
const monthNow = () => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][new Date().getMonth()];
const setStatus = text => { const node = document.getElementById('geocodeStatus'); if (node) node.textContent = text; };

function miles(lat1, lng1, lat2, lng2) {
  const rad = degrees => degrees * Math.PI / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * 3958.8 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function readCache() {
  try { return JSON.parse(localStorage.getItem(GEOCODE_CACHE_KEY) || '{}'); } catch { return {}; }
}

function writeCache(value) {
  localStorage.setItem(GEOCODE_CACHE_KEY, JSON.stringify(value));
}

function knownOrigin(input) {
  const raw = String(input || '').trim();
  const match = raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!raw) return CRHS_ORIGIN;
  if (match) return { label: `Custom Coordinates (${match[1]}, ${match[2]})`, lat: Number(match[1]), lng: Number(match[2]) };
  return state.known.get(n(raw)) || null;
}

function buildKnownLocations(opportunities) {
  const map = new Map();
  const add = (label, lat, lng, aliases = []) => [label, ...aliases].forEach(alias => map.set(n(alias), { label, lat, lng }));
  add(CRHS_ORIGIN.label, CRHS_ORIGIN.lat, CRHS_ORIGIN.lng, CRHS_ORIGIN.aliases);
  opportunities.forEach(item => add(item.Name, item.Latitude, item.Longitude, [item.Address, `${item.Address} ${item.City}`, `${item.City} ${item.Name}`]));
  add('University of Houston at Katy', 29.7905, -95.7572, ['uh katy']);
  add('Houston Community College Katy Campus', 29.7898, -95.7564, ['hcc katy']);
  add('Downtown Katy', 29.7857, -95.8245, ['katy tx']);
  return map;
}

async function geocode(input) {
  const known = knownOrigin(input);
  if (known) return { ...known, source: 'known' };

  const query = String(input || '').trim();
  if (!query) return { ...CRHS_ORIGIN, source: 'default' };

  const cache = readCache();
  if (cache[n(query)]) return { ...cache[n(query)], source: 'cache' };

  const variants = /texas|tx|katy|houston/i.test(query) ? [query] : [query, `${query}, Katy, Texas`];
  for (const variant of variants) {
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us&q=${encodeURIComponent(variant)}`, { headers: { Accept: 'application/json' } });
      if (!response.ok) continue;
      const rows = await response.json();
      if (!Array.isArray(rows) || !rows.length) continue;
      const hit = { label: rows[0].display_name, lat: Number(rows[0].lat), lng: Number(rows[0].lon) };
      cache[n(query)] = hit;
      writeCache(cache);
      return { ...hit, source: 'geocoded' };
    } catch {}
  }

  return { ...CRHS_ORIGIN, source: 'fallback' };
}

function performanceContext(events) {
  const types = FBLA_OPPS.buildTypePerformance(events);
  return { maxAttendance: Math.max(...types.map(item => item.avgAttendance), 1), map: types.reduce((memo, item) => ({ ...memo, [item.type]: item }), {}) };
}

function alignmentScore(item, goal) {
  const wanted = GOALS[goal];
  const bag = new Set([...item.FocusTags, ...item.BestForTags].map(tagKey));
  const matches = wanted.tags.map(tagKey).filter(entry => bag.has(entry)).length;
  return clamp(34 + (matches / wanted.tags.length) * 56 + (bag.has(goal) ? 10 : 0));
}

function impactScore(item, goal) {
  const w = GOALS[goal].metric;
  return clamp((item.CommunityImpact / 5) * 100 * w.community + (item.LeadershipPotential / 5) * 100 * w.leadership + (item.Reach / 5) * 100 * w.reach + (item.CareerExposure / 5) * 100 * w.career + (item.LowCost / 5) * 100 * w.affordability);
}

function readinessScore(item) {
  return clamp((item.Readiness / 5) * 32 + (item.YouthFriendly / 5) * 20 + (item.GroupFriendly / 5) * 18 + (item.PublicEvents / 5) * 16 + (item.LowCost / 5) * 14);
}

function contactScore(item) {
  return clamp((item.PrimaryContactEmail || item.PrimaryContactPhone ? 70 : 22) + (item.SecondaryContactEmail || item.SecondaryContactPhone ? 20 : 0) + (item.SourceUrl ? 10 : 0));
}

function historyScore(item, context) {
  const type = context.map[item.SuggestedEventType];
  if (!type) return 56;
  return clamp(type.avgQualityScore * 0.44 + type.avgRetentionScore * 0.34 + (type.avgAttendance / context.maxAttendance) * 22 + Math.min(type.count, 4) * 3);
}

function proximityScore(distance, radius) {
  return clamp((1 - Math.min(distance, Math.max(radius, 1)) / Math.max(radius, 1)) * 100);
}

function viability(score) {
  if (score >= 82) return { label: 'High Impact', tone: 'high', detail: 'Best near-term lead for officer outreach.' };
  if (score >= 68) return { label: 'Strong Fit', tone: 'strong', detail: 'Worth pursuing this cycle with a clear pitch.' };
  if (score >= 55) return { label: 'Promising', tone: 'medium', detail: 'Viable if officers shape the event well.' };
  return { label: 'Long Shot', tone: 'low', detail: 'Keep as a backup or revisit later.' };
}

function buildBlueprint(item, context) {
  const bestMonth = FBLA_OPPS.buildMonthPerformance(state.allEvents).filter(entry => entry.count > 0).sort((a, b) => b.avgQualityScore - a.avgQualityScore)[0]?.month || monthNow();
  const timing = FBLA_OPPS.buildTimingInsights(state.allEvents);
  const forecast = FBLA_OPPS.buildScenarioPrediction(state.allEvents, { eventType: item.SuggestedEventType, monthName: bestMonth, weekday: timing.bestWeekday?.label || 'Wednesday', timeBucket: timing.bestTimeBucket?.label || 'Afternoon', promotionStrength: 'Standard' });
  const type = context.map[item.SuggestedEventType];
  return {
    name: `${item.Name} x CRHS FBLA ${item.SuggestedEventType}`,
    month: bestMonth,
    weekday: timing.bestWeekday?.label || 'Wednesday',
    bucket: timing.bestTimeBucket?.label || 'Afternoon',
    projected: Math.round(forecast.prediction || type?.avgAttendance || 0),
    range: `${Math.round(forecast.low)}-${Math.round(forecast.high)}`,
    confidence: forecast.confidenceLabel || 'Medium',
    note: type ? `${item.SuggestedEventType} events have averaged ${type.avgQualityScore.toFixed(1)} quality and ${type.avgRetentionScore.toFixed(1)} retention for CRHS FBLA.` : 'Use this as a pilot and feed the outcome back into the model.'
  };
}

function scoreBreakdown(parts, weights) {
  return [
    ['Proximity', parts.proximity, weights.proximity],
    ['Goal Fit', parts.alignment, weights.alignment],
    ['Impact', parts.impact, weights.impact],
    ['Readiness', parts.readiness, weights.readiness],
    ['History', parts.history, weights.history],
    ['Contacts', parts.contact, weights.contact]
  ];
}

function scoreWhy(item) {
  return [
    `${item.DistanceMiles.toFixed(1)} miles from ${item._originLabel} keeps travel manageable.`,
    `${GOALS[item._goal].label} alignment scored ${item._parts.alignment.toFixed(0)} from the opportunity tags.`,
    `${item.SuggestedEventType} history scored ${item._parts.history.toFixed(0)} using CRHS FBLA event data.`
  ];
}

function actionQueue(item) {
  return [
    `Reach out to ${item.PrimaryContactName || item.Name} with a short pitch and one proposed date window.`,
    'Ask for a 15-minute discovery call to confirm student roles, group size, and space.',
    'Build a one-page officer plan for promotion, staffing, logistics, and follow-up.'
  ];
}

function opportunityPlan(item, goal) {
  return `Lead with a ${GOALS[goal].pitch}, frame FBLA students as planners and hosts, and propose a ${item.SuggestedEventType.toLowerCase()} that supports ${GOALS[goal].label.toLowerCase()} outcomes. ${item.PotentialPlan}`;
}

function scoredOpportunities() {
  const goal = state.filters.goal;
  const weights = GOALS[goal].weights;
  const radius = Number(state.filters.radius) || 12;
  const origin = state.origin || CRHS_ORIGIN;
  const context = performanceContext(state.allEvents);

  return state.opportunities
    .map(item => {
      const distance = miles(origin.lat, origin.lng, item.Latitude, item.Longitude);
      const parts = {
        proximity: proximityScore(distance, radius),
        alignment: alignmentScore(item, goal),
        impact: impactScore(item, goal),
        readiness: readinessScore(item),
        history: historyScore(item, context),
        contact: contactScore(item)
      };
      const total = clamp(parts.proximity * weights.proximity + parts.alignment * weights.alignment + parts.impact * weights.impact + parts.readiness * weights.readiness + parts.history * weights.history + parts.contact * weights.contact);
      const fit = viability(total);
      return {
        ...item,
        DistanceMiles: distance,
        ImpactScore: total,
        ViabilityLabel: fit.label,
        ViabilityTone: fit.tone,
        ViabilityDetail: fit.detail,
        _goal: goal,
        _originLabel: origin.label,
        _parts: parts,
        _plan: opportunityPlan(item, goal),
        _blueprint: buildBlueprint(item, context),
        _why: [],
        _next: actionQueue(item),
        _breakdown: scoreBreakdown(parts, weights),
        _isViable: total >= 55 && parts.alignment >= 45 && parts.readiness >= 45
      };
    })
    .map(item => ({ ...item, _why: scoreWhy(item) }))
    .filter(item => item.DistanceMiles <= radius && (state.filters.type === 'All' || item.OrganizationType === state.filters.type))
    .filter(item => state.filters.viability === 'all' || item._isViable)
    .sort((a, b) => b.ImpactScore - a.ImpactScore);
}

function chart(key, id, config) {
  if (state.charts[key]) state.charts[key].destroy();
  state.charts[key] = new Chart(document.getElementById(id), config);
}

function renderFilters() {
  const type = document.getElementById('opportunityType');
  type.innerHTML = '<option value="All">All Types</option>';
  [...new Set(state.opportunities.map(item => item.OrganizationType))].sort().forEach(entry => type.insertAdjacentHTML('beforeend', `<option value="${entry}">${entry}</option>`));
  type.value = state.filters.type;

  const labels = [...new Set([CRHS_ORIGIN.label, ...state.opportunities.map(item => item.Name), ...state.opportunities.map(item => item.Address), 'University of Houston at Katy', 'Houston Community College Katy Campus', 'Downtown Katy'])];
  document.getElementById('originOptions').innerHTML = labels.map(label => `<option value="${label}"></option>`).join('');
  document.getElementById('originInput').value = state.filters.origin;
  document.getElementById('radiusInput').value = state.filters.radius;
  document.getElementById('goalMode').value = state.filters.goal;
  document.getElementById('viabilityFilter').value = state.filters.viability;
}

function renderMetrics(results) {
  const top = results[0];
  const avgDistance = results.length ? results.reduce((sum, item) => sum + item.DistanceMiles, 0) / results.length : 0;
  const strong = results.filter(item => item.ImpactScore >= 68).length;
  const contacts = results.filter(item => item._parts.contact >= 70).length;
  document.getElementById('opportunityStatus').textContent = `${results.length} ranked opportunit${results.length === 1 ? 'y' : 'ies'} within ${state.filters.radius} miles of ${(state.origin || CRHS_ORIGIN).label}.`;
  document.getElementById('opportunityMetrics').innerHTML = `<div class="metric-card"><div class="metric-label">Top Impact Score</div><div class="metric-value">${top ? top.ImpactScore.toFixed(1) : '0.0'}</div><div class="metric-meta">${top ? `${top.Name} (${top.ViabilityLabel})` : 'No viable lead in range'}</div></div><div class="metric-card"><div class="metric-label">Actionable Leads</div><div class="metric-value">${results.length}</div><div class="metric-meta">After radius, type, and viability filters</div></div><div class="metric-card"><div class="metric-label">Strong-Fit Leads</div><div class="metric-value">${strong}</div><div class="metric-meta">Impact score 68+ for this goal mode</div></div><div class="metric-card"><div class="metric-label">Average Distance</div><div class="metric-value">${avgDistance.toFixed(1)} mi</div><div class="metric-meta">From your selected origin</div></div><div class="metric-card"><div class="metric-label">Contact-Ready Leads</div><div class="metric-value">${contacts}</div><div class="metric-meta">Direct contact methods available</div></div><div class="metric-card"><div class="metric-label">Best Suggested Format</div><div class="metric-value">${top ? top.SuggestedEventType : 'N/A'}</div><div class="metric-meta">${top ? `${top._blueprint.projected} projected attendees` : 'No result in range'}</div></div>`;
}

function renderCharts(results) {
  chart('impactScatter', 'impactScatter', {
    type: 'scatter',
    data: { datasets: [{ label: 'Nearby Opportunities', data: results.map(item => ({ x: Number(item.DistanceMiles.toFixed(2)), y: Number(item.ImpactScore.toFixed(1)) })), backgroundColor: results.map(item => item.ViabilityTone === 'high' ? 'rgba(10, 135, 84, 0.72)' : item.ViabilityTone === 'strong' ? 'rgba(0, 61, 165, 0.72)' : item.ViabilityTone === 'medium' ? 'rgba(255, 184, 28, 0.72)' : 'rgba(201, 72, 59, 0.72)') }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { x: { title: { display: true, text: 'Distance (miles)' } }, y: { title: { display: true, text: 'Impact Score' }, min: 0, max: 100 } } }
  });

  const focus = {};
  results.forEach(item => item.FocusTags.forEach(entry => { focus[entry] = (focus[entry] || 0) + 1; }));
  const labels = Object.keys(focus).length ? Object.keys(focus) : ['No focus tags in range'];
  const values = Object.values(focus).length ? Object.values(focus) : [1];
  chart('focusMixChart', 'focusMixChart', { type: 'doughnut', data: { labels, datasets: [{ data: values, backgroundColor: ['#003da5', '#ffb81c', '#0a8754', '#d94841', '#4a6572', '#8b5cf6'] }] }, options: { responsive: true, maintainAspectRatio: false } });
}

function renderCards(results) {
  const top = results.slice(0, 3);
  document.getElementById('topOpportunityQueue').innerHTML = top.length ? top.map((item, index) => `<div class="insight-card"><div class="section-label">Priority ${index + 1}</div><div class="metric-value" style="font-size:1.35rem;">${item.Name}</div><p>${item.ViabilityLabel} at ${item.ImpactScore.toFixed(1)}. Recommended launch: ${item._blueprint.name} with about ${item._blueprint.projected} attendees.</p><p class="small-note">${item._next[0]}</p></div>`).join('') : '<div class="insight-card"><div class="section-label">No shortlist yet</div><p>Broaden the search radius or switch to all results.</p></div>';
  document.getElementById('metricInputsCards').innerHTML = `<div class="insight-card"><div class="section-label">Distance + Travel</div><p>Distance affects officer time, carpools, buses, and after-school logistics.</p></div><div class="insight-card"><div class="section-label">Mission Fit</div><p>Use tags like service, networking, career exposure, and visibility so the engine ranks by chapter goal.</p></div><div class="insight-card"><div class="section-label">Impact Signals</div><p>Community impact, reach, leadership value, and affordability are the minimum comparison metrics.</p></div><div class="insight-card"><div class="section-label">Execution Readiness</div><p>You also need contact access, youth friendliness, group friendliness, and public-event openness.</p></div>`;
  const goal = GOALS[state.filters.goal];
  document.getElementById('scoreModelCards').innerHTML = `<div class="insight-card"><div class="section-label">Impact Formula</div><p>Impact Score = proximity (${Math.round(goal.weights.proximity * 100)}%) + goal fit (${Math.round(goal.weights.alignment * 100)}%) + impact potential (${Math.round(goal.weights.impact * 100)}%) + readiness (${Math.round(goal.weights.readiness * 100)}%) + CRHS history (${Math.round(goal.weights.history * 100)}%) + contact access (${Math.round(goal.weights.contact * 100)}%).</p></div><div class="insight-card"><div class="section-label">Why This Helps</div><p>It avoids ranking only by distance by blending chapter fit, execution realism, and CRHS event history.</p></div><div class="insight-card"><div class="section-label">Necessary Metrics</div><p>The strongest inputs are distance, goal tags, youth friendliness, public-event openness, reach, impact, leadership value, and 1-2 contacts.</p></div><div class="insight-card"><div class="section-label">Chapter Edge</div><p>The history factor personalizes results to CRHS FBLA by boosting event formats your chapter already executes well.</p></div>`;
  document.getElementById('upgradePlanCards').innerHTML = `<div class="insight-card"><div class="section-label">Phase 2</div><p>Replace the seed CSV with live feeds from Google Places, chamber listings, municipal calendars, and volunteer platforms.</p></div><div class="insight-card"><div class="section-label">Phase 3</div><p>Add officer CRM fields for owner, outreach date, response status, proposed date, and meeting notes.</p></div><div class="insight-card"><div class="section-label">Phase 4</div><p>Feed real event outcomes back into the scoring model so it learns from attendance, satisfaction, and chapter visibility.</p></div><div class="insight-card"><div class="section-label">Best Upgrade Path</div><p>The strongest version is a live catalog plus outreach tracking, outcome feedback, and AI-generated pitch drafts for officers.</p></div>`;
}

function contactRow(label, role, email, phone) {
  const bits = [];
  if (email) bits.push(`<a href="mailto:${email}">${email}</a>`);
  if (phone) bits.push(`<a href="tel:${phone}">${phone}</a>`);
  return `<div class="contact-row"><strong>${label}</strong><span>${role || 'Contact'}</span><span>${bits.length ? bits.join(' | ') : 'Use the official source page'}</span></div>`;
}

function renderResults(results) {
  document.getElementById('opportunityList').innerHTML = results.length ? results.map(item => `<article class="opportunity-card"><div class="opportunity-top"><div><div class="section-label">${item.OrganizationType} | ${item.City}, ${item.State}</div><h3>${item.Name}</h3></div><div class="score-stack"><div class="score-pill">${item.ImpactScore.toFixed(1)}</div><div class="viability-pill ${item.ViabilityTone}">${item.ViabilityLabel}</div></div></div><div class="event-badges"><span class="badge">${item.DistanceMiles.toFixed(1)} mi away</span><span class="badge">${item.SuggestedEventType}</span>${item.FocusTags.slice(0, 3).map(entry => `<span class="badge">${entry.replace(/_/g, ' ')}</span>`).join('')}</div><p>${item.Description}</p><div class="opportunity-panel-grid"><div class="panel compact-panel"><div class="section-label">Recommended Event Blueprint</div><p><strong>${item._blueprint.name}</strong></p><p>${item._blueprint.month} | ${item._blueprint.weekday} | ${item._blueprint.bucket}</p><p>Projected attendance: ${item._blueprint.projected} <span class="small-note">(${item._blueprint.range}, ${item._blueprint.confidence} confidence)</span></p><p class="small-note">${item._blueprint.note}</p></div><div class="panel compact-panel"><div class="section-label">Potential Plan</div><p>${item._plan}</p></div></div><div class="panel compact-panel" style="margin-top:12px;"><div class="section-label">Why It Ranked Here</div><ul>${item._why.map(entry => `<li>${entry}</li>`).join('')}</ul><div class="score-breakdown">${item._breakdown.map(entry => `<div class="score-chip"><strong>${entry[0]}</strong><span>${entry[1].toFixed(0)} / 100</span><span>${Math.round(entry[2] * 100)}% weight</span></div>`).join('')}</div></div><div class="opportunity-panel-grid" style="margin-top:12px;"><div class="panel compact-panel"><div class="section-label">Officer Action Queue</div><ul>${item._next.map(step => `<li>${step}</li>`).join('')}</ul></div><div class="panel compact-panel"><div class="section-label">Contacts</div><div class="contact-list">${contactRow(item.PrimaryContactName || 'Primary Contact', item.PrimaryContactRole, item.PrimaryContactEmail, item.PrimaryContactPhone)}${item.SecondaryContactName || item.SecondaryContactEmail || item.SecondaryContactPhone ? contactRow(item.SecondaryContactName || 'Secondary Contact', item.SecondaryContactRole, item.SecondaryContactEmail, item.SecondaryContactPhone) : ''}</div></div></div><p class="small-note"><a href="${item.SourceUrl}" target="_blank" rel="noreferrer">Official source</a> | ${item.Address}, ${item.City}, ${item.State} ${item.Zip} | ${item.ViabilityDetail}</p></article>`).join('') : '<div class="insight-card"><div class="section-label">No results in range</div><p>Increase the radius, switch to all results, or use another origin.</p></div>';
}

function renderAll() {
  const results = scoredOpportunities();
  renderMetrics(results);
  renderCharts(results);
  renderCards(results);
  renderResults(results);
}

async function runSearch() {
  state.filters.origin = document.getElementById('originInput').value || CRHS_ORIGIN.label;
  state.filters.radius = Number(document.getElementById('radiusInput').value) || 12;
  state.filters.goal = document.getElementById('goalMode').value;
  state.filters.type = document.getElementById('opportunityType').value;
  state.filters.viability = document.getElementById('viabilityFilter').value;

  const token = ++state.token;
  setStatus('Resolving origin and ranking nearby opportunities...');
  const resolved = await geocode(state.filters.origin);
  if (token !== state.token) return;
  state.origin = resolved;
  setStatus(resolved.source === 'geocoded' ? `Address matched successfully: ${resolved.label}.` : resolved.source === 'cache' ? `Using cached geocode for ${state.filters.origin}.` : resolved.source === 'fallback' ? `Could not geocode "${state.filters.origin}". Falling back to Cinco Ranch High School.` : `Using known location: ${resolved.label}.`);
  renderAll();
}

async function init() {
  const data = await FBLA_OPPS.loadAllData();
  state.allEvents = data.events;
  state.opportunities = (await FBLA_OPPS.loadOpportunityCatalog(data.config)).map(item => ({ ...item, FocusTags: item.FocusTags || [], BestForTags: item.BestForTags || [] }));
  state.known = buildKnownLocations(state.opportunities);
  state.origin = CRHS_ORIGIN;
  renderFilters();
  setStatus('Using Cinco Ranch High School as the current origin.');
  renderAll();

  document.getElementById('runOpportunitySearch').onclick = () => { runSearch(); };
  document.getElementById('resetOpportunitySearch').onclick = () => {
    state.filters = { ...state.filters, origin: CRHS_ORIGIN.label, radius: 12, type: 'All', viability: 'viable_only' };
    state.origin = CRHS_ORIGIN;
    renderFilters();
    setStatus('Search reset to Cinco Ranch High School.');
    renderAll();
  };
  document.getElementById('originInput').onchange = () => { runSearch(); };
  document.getElementById('radiusInput').oninput = event => { state.filters.radius = Number(event.target.value) || 12; renderAll(); };
  document.getElementById('goalMode').onchange = event => { state.filters.goal = event.target.value; renderAll(); };
  document.getElementById('opportunityType').onchange = event => { state.filters.type = event.target.value; renderAll(); };
  document.getElementById('viabilityFilter').onchange = event => { state.filters.viability = event.target.value; renderAll(); };
}

init();

const sidebar = document.getElementById('sidebar');
const sidebarToggle = document.getElementById('sidebarToggle');
const mainContent = document.getElementById('mainContent');
sidebarToggle.onclick = () => {
  sidebar.classList.toggle('collapsed');
  mainContent.classList.toggle('expanded');
  sidebarToggle.textContent = sidebar.classList.contains('collapsed') ? '+' : 'x';
};
