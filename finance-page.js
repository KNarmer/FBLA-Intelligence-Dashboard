const FBLA_FINANCE = window.FBLADashboardData;
const FINANCE_STORAGE_KEY = 'fbla-finance-manual-rows-v1';
const FINANCE_SHARED_STORE = window.FBLAAuth?.store || null;

function readLegacyFinanceRows() {
  try {
    const rows = JSON.parse(localStorage.getItem(FINANCE_STORAGE_KEY) || '[]');
    return Array.isArray(rows) ? rows : [];
  } catch (error) {
    return [];
  }
}

// Manual line items are shared through Firestore so every officer (and the Treasurer and Advisor
// workspace tabs) sees the same ledger. Rows only come back as plain data, so rebuild the date fields.
function hydrateFinanceRow(row) {
  const date = FBLA_FINANCE.parseRecordDate ? FBLA_FINANCE.parseRecordDate(row.Date, row._sourceYearKey) : null;
  const validDate = date && !Number.isNaN(date.getTime()) ? date : null;
  return {
    ...row,
    _date: validDate,
    _sortDate: validDate ? validDate.getTime() : Number.MAX_SAFE_INTEGER
  };
}

function financeRowKey(row) {
  return row._id || [row._eventKey, row.Category, row.TotalCost, row.CoveredAmount, row.Notes, row.FundingSource].join('|');
}

function storableFinanceRow(row) {
  const { _date, ...rest } = row;
  return { ...rest, _sortDate: Number.isFinite(rest._sortDate) && rest._sortDate !== Number.MAX_SAFE_INTEGER ? rest._sortDate : null };
}

function escapeAttr(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const financeState = {
  allEvents: [],
  baseFinanceRows: [],
  manualFinanceRows: readLegacyFinanceRows().map(hydrateFinanceRow),
  activeYear: 'all',
  activeType: 'All',
  charts: {},
  draftItems: [createDraftItem()]
};

function createDraftItem() {
  return { id: `${Date.now()}-${Math.random()}`, category: 'Supplies', quantity: '', unitCost: '', totalCost: '', coveredAmount: '', notes: '' };
}

function money(value) {
  return `$${(Number(value) || 0).toFixed(2)}`;
}

function financeRows() {
  return [...financeState.baseFinanceRows, ...financeState.manualFinanceRows].filter(row => {
    if (financeState.activeYear !== 'all' && row._sourceYearKey !== financeState.activeYear) return false;
    if (financeState.activeType !== 'All' && row.LinkedEventType !== financeState.activeType) return false;
    return true;
  });
}

function eventOptions(events) {
  return events
    .filter(event => financeState.activeYear === 'all' || event._sourceYearKey === financeState.activeYear)
    .sort((a, b) => a._sortDate - b._sortDate);
}

function chart(key, elementId, config) {
  if (financeState.charts[key]) financeState.charts[key].destroy();
  financeState.charts[key] = new Chart(document.getElementById(elementId), config);
}

function buildManualRows() {
  const eventSelect = document.getElementById('financeEventSelect').value;
  const selectedEvent = financeState.allEvents.find(event => `${event._sourceYearKey}|||${event['Event Name']}|||${event.Date}` === eventSelect);
  const yearKey = selectedEvent?._sourceYearKey || (financeState.activeYear !== 'all' ? financeState.activeYear : financeState.allEvents[0]?._sourceYearKey || String(new Date().getFullYear()));
  const sourceLabel = selectedEvent?._sourceLabel || FBLA_FINANCE.schoolYearLabelFromKey(yearKey);
  const eventName = selectedEvent?.['Event Name'] || document.getElementById('draftCustomName').value.trim();
  const eventDate = selectedEvent?.Date || document.getElementById('draftCustomDate').value.trim();
  const eventType = selectedEvent?.['Event Type'] || document.getElementById('draftEventType').value.trim() || 'Custom';
  const fundingSource = document.getElementById('draftFundingSource').value.trim();
  const memberCount = Number(document.getElementById('draftMemberCount').value) || selectedEvent?.Attendance || 0;
  // Event dates like "9/3" have no year; use the event's own parsed date (or the school year) so
  // they sort and filter into the right year instead of being read as the year 2001.
  const parsedDate = selectedEvent?._date || (FBLA_FINANCE.parseRecordDate ? FBLA_FINANCE.parseRecordDate(eventDate, yearKey) : null);
  const sortDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.getTime() : Number.MAX_SAFE_INTEGER;
  const entryId = `finance-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  return financeState.draftItems
    .map(item => {
      const quantity = Number(item.quantity) || 0;
      const unitCost = Number(item.unitCost) || 0;
      const explicitTotal = Number(item.totalCost) || 0;
      const totalCost = explicitTotal || (quantity * unitCost);
      const coveredAmount = Number(item.coveredAmount) || 0;
      if (!eventName || !totalCost) return null;
      return {
        _id: `${entryId}-${item.id}`,
        'Event Name': eventName,
        Date: eventDate,
        Category: item.category || 'General',
        FundingSource: fundingSource,
        Quantity: quantity,
        UnitCost: unitCost,
        TotalCost: totalCost,
        CoveredAmount: coveredAmount,
        NetCost: Math.max(totalCost - coveredAmount, 0),
        MemberCount: memberCount,
        Notes: item.notes || '',
        _sourceYearKey: yearKey,
        _sourceLabel: sourceLabel,
        _date: sortDate === Number.MAX_SAFE_INTEGER ? null : new Date(sortDate),
        _sortDate: sortDate,
        LinkedEventType: eventType,
        LinkedAttendance: selectedEvent?.Attendance || memberCount,
        EffectiveMemberCount: memberCount,
        CostPerMember: memberCount ? Math.max(totalCost - coveredAmount, 0) / memberCount : 0,
        GrossCostPerMember: memberCount ? totalCost / memberCount : 0,
        _eventKey: `${yearKey}|||${eventName}|||${eventDate}`,
        _eventLabel: `${eventName}${eventDate ? ` (${eventDate})` : ''}`
      };
    })
    .filter(Boolean);
}

function renderStatus(sourceSummary) {
  document.getElementById('financeStatus').textContent = sourceSummary.map(source => `${source.label}: ${source.financeCount || 0} finance rows${source.financePath ? ` from ${source.financePath}` : ' (manual entry only unless a finance CSV is added)'}`).join(' | ');
}

function renderFilters(data) {
  const yearSelect = document.getElementById('financeYear');
  yearSelect.innerHTML = '<option value="all">All Years</option>';
  data.years.forEach(year => yearSelect.insertAdjacentHTML('beforeend', `<option value="${year.yearKey}">${year.label}</option>`));
  yearSelect.value = financeState.activeYear;

  const typeSelect = document.getElementById('financeType');
  typeSelect.innerHTML = '<option value="All">All Types</option>';
  [...new Set(financeState.allEvents.map(event => event['Event Type']))].sort().forEach(type => typeSelect.insertAdjacentHTML('beforeend', `<option value="${type}">${type}</option>`));
  typeSelect.value = financeState.activeType;

  const eventSelect = document.getElementById('financeEventSelect');
  const currentValue = eventSelect.value;
  eventSelect.innerHTML = '<option value="">Select an event</option><option value="custom">Custom event</option>';
  eventOptions(financeState.allEvents).forEach(event => {
    eventSelect.insertAdjacentHTML('beforeend', `<option value="${event._sourceYearKey}|||${event['Event Name']}|||${event.Date}">${event['Event Name']} (${event.Date})</option>`);
  });
  eventSelect.value = currentValue || '';
}

function renderMetrics(rows) {
  const summary = FBLA_FINANCE.summarizeFinance(rows);
  const eventSummary = FBLA_FINANCE.buildFinanceEventSummary(rows);
  const highest = [...eventSummary].sort((a, b) => b.netCost - a.netCost)[0];

  document.getElementById('financeMetrics').innerHTML = `
    <div class="metric-card"><div class="metric-label">Net Chapter Cost</div><div class="metric-value">${money(summary.totalNetCost)}</div><div class="metric-meta">Gross ${money(summary.totalGrossCost)} with ${money(summary.totalCoveredAmount)} covered</div></div>
    <div class="metric-card"><div class="metric-label">Average Cost / Event</div><div class="metric-value">${money(summary.avgNetCostPerEvent)}</div><div class="metric-meta">${eventSummary.length} tracked event${eventSummary.length === 1 ? '' : 's'}</div></div>
    <div class="metric-card"><div class="metric-label">Average Cost / Member</div><div class="metric-value">${money(summary.avgNetCostPerMember)}</div><div class="metric-meta">Uses event attendance or entered member count</div></div>
    <div class="metric-card"><div class="metric-label">Covered Share</div><div class="metric-value">${(summary.coveredShare * 100).toFixed(0)}%</div><div class="metric-meta">How much of gross spending is offset</div></div>
    <div class="metric-card"><div class="metric-label">Largest Spend Event</div><div class="metric-value">${highest ? highest.label : 'N/A'}</div><div class="metric-meta">${highest ? money(highest.netCost) : 'Add finance entries to unlock this insight'}</div></div>
  `;
}

function renderRecommendations(rows) {
  const recommendations = FBLA_FINANCE.buildFinanceRecommendations(rows);
  document.getElementById('financeRecommendations').innerHTML = recommendations.map(item => `<div class="insight-card"><div class="section-label">${item.title}</div><p>${item.detail}</p></div>`).join('');
}

function renderDraftItems() {
  document.getElementById('draftLineItems').innerHTML = financeState.draftItems.map((item, index) => `
    <div class="draft-item" data-id="${item.id}">
      <div class="feature-grid">
        <div class="filter-group"><label>Category</label><input data-field="category" value="${escapeAttr(item.category)}"></div>
        <div class="filter-group"><label>Quantity</label><input data-field="quantity" type="number" min="0" step="1" value="${escapeAttr(item.quantity)}"></div>
        <div class="filter-group"><label>Unit Cost</label><input data-field="unitCost" type="number" min="0" step="0.01" value="${escapeAttr(item.unitCost)}"></div>
        <div class="filter-group"><label>Fixed Total</label><input data-field="totalCost" type="number" min="0" step="0.01" value="${escapeAttr(item.totalCost)}"></div>
        <div class="filter-group"><label>Covered Amount</label><input data-field="coveredAmount" type="number" min="0" step="0.01" value="${escapeAttr(item.coveredAmount)}"></div>
        <div class="filter-group"><label>Notes</label><input data-field="notes" value="${escapeAttr(item.notes)}"></div>
      </div>
      <div class="draft-item-actions">
        <span class="small-note" data-role="line-total">Line total: ${money(Number(item.totalCost) || ((Number(item.quantity) || 0) * (Number(item.unitCost) || 0)))}</span>
        <button class="remove-line-btn" data-index="${index}" ${financeState.draftItems.length === 1 ? 'disabled' : ''}>Remove</button>
      </div>
    </div>
  `).join('');

  document.querySelectorAll('.draft-item').forEach(container => {
    container.querySelectorAll('input').forEach(input => {
      input.oninput = event => {
        const draft = financeState.draftItems.find(entry => entry.id === container.dataset.id);
        draft[event.target.dataset.field] = event.target.value;
        const lineTotal = Number(draft.totalCost) || ((Number(draft.quantity) || 0) * (Number(draft.unitCost) || 0));
        const label = container.querySelector('[data-role="line-total"]');
        if (label) label.textContent = `Line total: ${money(lineTotal)}`;
        renderDraftSummary();
      };
    });
  });

  document.querySelectorAll('.remove-line-btn').forEach(button => {
    button.onclick = () => {
      financeState.draftItems.splice(Number(button.dataset.index), 1);
      renderDraftItems();
      renderDraftSummary();
    };
  });
}

function renderDraftSummary() {
  const previewRows = buildManualRows();
  const summary = FBLA_FINANCE.summarizeFinance(previewRows);
  document.getElementById('draftSummary').innerHTML = `
    <div class="metric-card"><div class="metric-label">Draft Gross Cost</div><div class="metric-value">${money(summary.totalGrossCost)}</div><div class="metric-meta">${previewRows.length} line item${previewRows.length === 1 ? '' : 's'}</div></div>
    <div class="metric-card"><div class="metric-label">Draft Net Cost</div><div class="metric-value">${money(summary.totalNetCost)}</div><div class="metric-meta">After covered amounts / offsets</div></div>
    <div class="metric-card"><div class="metric-label">Draft Cost / Member</div><div class="metric-value">${money(summary.avgNetCostPerMember)}</div><div class="metric-meta">Based on entered member count</div></div>
  `;
}

function renderTables(rows) {
  const eventSummary = FBLA_FINANCE.buildFinanceEventSummary(rows).slice(-10).reverse();
  document.getElementById('financeEventsBody').innerHTML = eventSummary.length ? eventSummary.map(entry => `
    <tr>
      <td>${entry.label}<div class="small-note">${entry.yearLabel}</div></td>
      <td>${entry.eventType}</td>
      <td>${money(entry.netCost)}</td>
      <td>${entry.memberCount || 'N/A'}</td>
      <td>${entry.memberCount ? money(entry.costPerMember) : 'N/A'}</td>
    </tr>
  `).join('') : '<tr><td colspan="5">No finance data loaded yet. Add finance CSVs or save manual line items.</td></tr>';

  document.getElementById('financeEntriesBody').innerHTML = rows.slice(-12).reverse().map(entry => `
    <tr>
      <td>${entry.Date || 'No date'}</td>
      <td>${entry['Event Name'] || 'Unassigned'}</td>
      <td>${entry.Category}</td>
      <td>${money(entry.NetCost)}</td>
      <td>${entry.FundingSource || 'N/A'}</td>
    </tr>
  `).join('') || '<tr><td colspan="5">No line items yet.</td></tr>';
}

function renderCharts(rows) {
  const eventSummary = FBLA_FINANCE.buildFinanceEventSummary(rows).slice(-8);
  const categories = FBLA_FINANCE.buildFinanceCategorySummary(rows).slice(0, 6);
  const coverageSummary = FBLA_FINANCE.summarizeFinance(rows);

  chart('financeByEventChart', 'financeByEventChart', {
    type: 'bar',
    data: {
      labels: eventSummary.map(entry => entry.label),
      datasets: [{ label: 'Net Cost', data: eventSummary.map(entry => Number(entry.netCost.toFixed(2))), backgroundColor: 'rgba(0, 61, 165, 0.72)', borderColor: '#003da5' }]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });

  chart('financeByCategoryChart', 'financeByCategoryChart', {
    type: 'doughnut',
    data: {
      labels: categories.map(entry => entry.category),
      datasets: [{ data: categories.map(entry => Number(entry.netCost.toFixed(2))), backgroundColor: ['#003da5', '#ffb81c', '#0a8754', '#7c4dff', '#d94841', '#4a6572'] }]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });

  chart('costPerMemberTrend', 'costPerMemberTrend', {
    type: 'line',
    data: {
      labels: eventSummary.map(entry => entry.label),
      datasets: [{ label: 'Cost / Member', data: eventSummary.map(entry => Number(entry.costPerMember.toFixed(2))), borderColor: '#ffb81c', backgroundColor: '#ffb81c', fill: false, tension: 0.28 }]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });

  chart('coverageChart', 'coverageChart', {
    type: 'bar',
    data: {
      labels: ['Finance Mix'],
      datasets: [
        { label: 'Gross Cost', data: [Number(coverageSummary.totalGrossCost.toFixed(2))], backgroundColor: 'rgba(0, 61, 165, 0.62)' },
        { label: 'Covered Amount', data: [Number(coverageSummary.totalCoveredAmount.toFixed(2))], backgroundColor: 'rgba(10, 135, 84, 0.62)' },
        { label: 'Net Cost', data: [Number(coverageSummary.totalNetCost.toFixed(2))], backgroundColor: 'rgba(255, 184, 28, 0.82)' }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });
}

function renderFinancePage() {
  const rows = financeRows();
  renderMetrics(rows);
  renderRecommendations(rows);
  renderDraftItems();
  renderDraftSummary();
  renderCharts(rows);
  renderTables(rows);
}

// Refresh totals, charts, and tables without rebuilding the draft form (used for live updates so
// an officer typing a new line item does not lose focus or input).
function renderFinanceResults() {
  const rows = financeRows();
  renderMetrics(rows);
  renderRecommendations(rows);
  renderCharts(rows);
  renderTables(rows);
}

function applySharedFinanceRows(rows) {
  financeState.manualFinanceRows = (Array.isArray(rows) ? rows : []).map(hydrateFinanceRow);
}

// Load the shared ledger, move any rows that were only saved in this browser into it (once), and
// keep the page in sync when another officer adds a line item.
async function connectSharedFinance() {
  if (!FINANCE_SHARED_STORE || !window.FBLAAuth?.ready) return;
  await window.FBLAAuth.ready();

  const legacyRows = readLegacyFinanceRows();
  let shared;
  if (legacyRows.length) {
    try {
      shared = await FINANCE_SHARED_STORE.update(FINANCE_STORAGE_KEY, [], current => {
        const list = Array.isArray(current) ? current : [];
        const known = new Set(list.map(financeRowKey));
        legacyRows.forEach(row => {
          if (!known.has(financeRowKey(row))) list.push(storableFinanceRow(row));
        });
        return list;
      });
      localStorage.setItem(`${FINANCE_STORAGE_KEY}-migrated-backup`, JSON.stringify(legacyRows));
      localStorage.removeItem(FINANCE_STORAGE_KEY);
    } catch (error) {
      console.error('Could not move this browser\'s finance rows to the shared ledger:', error);
      shared = await FINANCE_SHARED_STORE.read(FINANCE_STORAGE_KEY, []);
      shared = [...(Array.isArray(shared) ? shared : []), ...legacyRows.map(storableFinanceRow)];
    }
  } else {
    shared = await FINANCE_SHARED_STORE.read(FINANCE_STORAGE_KEY, []);
  }

  applySharedFinanceRows(shared);
  renderFinanceResults();

  FINANCE_SHARED_STORE.subscribe([FINANCE_STORAGE_KEY], async () => {
    applySharedFinanceRows(await FINANCE_SHARED_STORE.read(FINANCE_STORAGE_KEY, []));
    renderFinanceResults();
  });
}

function resetDraft() {
  financeState.draftItems = [createDraftItem()];
  document.getElementById('financeEventSelect').value = '';
  document.getElementById('draftMemberCount').value = '';
  document.getElementById('draftFundingSource').value = '';
  document.getElementById('draftEventType').value = '';
  document.getElementById('draftCustomName').value = '';
  document.getElementById('draftCustomDate').value = '';
  document.getElementById('customEventFields').style.display = 'none';
  renderDraftItems();
  renderDraftSummary();
}

async function initializeFinancePage() {
  const data = await FBLA_FINANCE.loadAllData();
  financeState.allEvents = data.events;
  financeState.baseFinanceRows = data.finance || [];
  renderStatus(data.sources);
  renderFilters(data);
  renderFinancePage();

  document.getElementById('financeYear').onchange = event => {
    financeState.activeYear = event.target.value;
    renderFilters(data);
    renderFinancePage();
  };

  document.getElementById('financeType').onchange = event => {
    financeState.activeType = event.target.value;
    renderFinancePage();
  };

  document.getElementById('financeEventSelect').onchange = event => {
    const isCustom = event.target.value === 'custom';
    document.getElementById('customEventFields').style.display = isCustom ? 'grid' : 'none';
    if (!isCustom) {
      const selectedEvent = financeState.allEvents.find(item => `${item._sourceYearKey}|||${item['Event Name']}|||${item.Date}` === event.target.value);
      document.getElementById('draftMemberCount').value = selectedEvent?.Attendance || '';
      document.getElementById('draftEventType').value = selectedEvent?.['Event Type'] || '';
    }
    renderDraftSummary();
  };

  document.getElementById('addLineItem').onclick = () => {
    financeState.draftItems.push(createDraftItem());
    renderDraftItems();
    renderDraftSummary();
  };

  document.getElementById('clearFinanceDraft').onclick = () => resetDraft();

  document.getElementById('saveFinanceEntry').onclick = async () => {
    const rows = buildManualRows();
    if (!rows.length) return;
    const newRows = FBLA_FINANCE.computeFinanceMetrics(rows, financeState.allEvents);

    if (!FINANCE_SHARED_STORE) {
      financeState.manualFinanceRows = [...financeState.manualFinanceRows, ...newRows];
      localStorage.setItem(FINANCE_STORAGE_KEY, JSON.stringify(financeState.manualFinanceRows.map(storableFinanceRow)));
      resetDraft();
      renderFinancePage();
      return;
    }

    try {
      // Server-side append, so line items saved by two officers at once are both kept.
      await FINANCE_SHARED_STORE.append(FINANCE_STORAGE_KEY, newRows.map(storableFinanceRow));
      applySharedFinanceRows(await FINANCE_SHARED_STORE.read(FINANCE_STORAGE_KEY, []));
      resetDraft();
      renderFinancePage();
    } catch (error) {
      console.error('Finance entry save failed:', error);
      window.alert('This line item was not saved because the shared ledger could not be reached. Your draft is still here; try saving again.');
    }
  };

  ['draftMemberCount', 'draftFundingSource', 'draftEventType', 'draftCustomName', 'draftCustomDate'].forEach(id => {
    document.getElementById(id).oninput = () => renderDraftSummary();
  });

  connectSharedFinance().catch(error => console.error('Shared finance ledger unavailable:', error));
}

initializeFinancePage();
