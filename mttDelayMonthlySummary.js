/* ==========================================================================
   MODULE: MTT DELAY PERIOD SUMMARY
   Overall Monthly / Weekly / Date Range Summary
   Luzon / VisMin by region · Overall by problem / category · trip type + trucker filter
   Click region / problem / category → detailed task rows
   ========================================================================== */
const MttDelayMonthlySummary = (() => {
  let activePanel = null; // null | 'monthly' | 'weekSummary' | 'rangeSummary'
  let monthKey = '';
  let weekKeySel = '';
  let rangeFrom = '';
  let rangeTo = '';
  let truckerFilter = 'ALL';
  let lastTruckerList = []; // canonical names for select index values
  let tripTypeFilter = 'ALL'; // ALL | DIRECT | MULTI | BACKLOAD

  // Region drill (Luzon/VisMin columns)
  let selectedSide = null;
  let selectedRegion = null;
  let selectedProblem = null; // problem within region drill

  // Overall by problem / category drill
  let overallMode = null; // null | 'problem' | 'category'
  let overallKey = null;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function monthLabel(ym) {
    if (!ym) return '';
    const [y, m] = ym.split('-').map(Number);
    const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    return months[m - 1] + ' ' + y;
  }

  function weekKeyOf(dateKey) {
    return (typeof MttUtils !== 'undefined' && MttUtils.weekKey)
      ? MttUtils.weekKey(dateKey) : null;
  }
  function weekNumOf(dateKey) {
    return (typeof MttUtils !== 'undefined' && MttUtils.excelWeekNum)
      ? MttUtils.excelWeekNum(dateKey) : null;
  }

  function weekLabel(wk) {
    if (!wk) return '';
    const rows = getRows().filter(r => weekKeyOf(r.dateKey) === wk);
    const dates = [...new Set(rows.map(r => r.dateKey).filter(Boolean))].sort();
    const wn = dates.length ? weekNumOf(dates[0]) : null;
    const range = dates.length
      ? (dates[0] + (dates.length > 1 ? ' → ' + dates[dates.length - 1] : ''))
      : '';
    return (wn != null ? ('WK ' + wn) : wk) + (range ? (' · ' + range) : '');
  }

  function getRows() {
    if (typeof MttDelayReason === 'undefined') return [];
    return (MttDelayReason.getState() || {}).delayRows || [];
  }

  function availableMonths() {
    const set = new Set();
    getRows().forEach(r => { if (r.dateKey) set.add(String(r.dateKey).slice(0, 7)); });
    return [...set].sort();
  }

  function availableWeeks() {
    const map = new Map();
    getRows().forEach(r => {
      if (!r.dateKey) return;
      const wk = weekKeyOf(r.dateKey);
      if (!wk) return;
      if (!map.has(wk) || r.dateKey < map.get(wk)) map.set(wk, r.dateKey);
    });
    return [...map.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(e => ({ key: e[0], sample: e[1], label: weekLabel(e[0]) }));
  }

  function availableDates() {
    const set = new Set();
    getRows().forEach(function (r) {
      if (r.hasIssue && r.dateKey) set.add(r.dateKey);
    });
    return [...set].sort();
  }

  function buildRouteRegionMap() {
    const map = new Map();
    const byTask = new Map();
    if (typeof MttFileProcessor === 'undefined') return { map, byTask };
    (MttFileProcessor.getState().storedRows || []).forEach(function (tr) {
      const reg = String(tr.region || '').trim();
      if (!reg || reg === '(blank)') return;
      const route = String(tr.route || '').trim();
      if (route && !map.has(route)) map.set(route, reg);
      if (route) {
        const compact = route.replace(/\s+/g, '');
        if (!map.has(compact)) map.set(compact, reg);
      }
      const tid = String(tr.taskId || '').trim();
      if (tid && !byTask.has(tid)) byTask.set(tid, reg);
    });
    return { map, byTask };
  }

  function regionKey(r, routeMap, taskMap) {
    const explicit = String(r.region || '').trim();
    if (explicit && explicit !== '(blank)') return explicit.toUpperCase();
    const tid = String(r.taskId || '').trim();
    if (tid && taskMap && taskMap.has(tid)) return String(taskMap.get(tid)).toUpperCase();
    const route = String(r.route || '').trim();
    if (route && routeMap) {
      if (routeMap.has(route)) return String(routeMap.get(route)).toUpperCase();
      const compact = route.replace(/\s+/g, '');
      if (routeMap.has(compact)) return String(routeMap.get(compact)).toUpperCase();
    }
    const probe = (route || String(r.taskName || '') || '').toUpperCase();
    const known = ['NCR', 'NEL', 'NELU', 'NWL', 'BSL', 'SLU', 'CDO', 'DVO', 'WVA', 'CLB', 'VSA'];
    for (let i = 0; i < known.length; i++) {
      const k = known[i];
      if (probe === k || probe.indexOf(k + '-') === 0 || probe.indexOf(k + ' ') === 0) {
        return k === 'NELU' ? 'NEL' : k;
      }
    }
    return '(blank)';
  }

  function periodLabel() {
    if (activePanel === 'weekSummary') return weekLabel(weekKeySel) || weekKeySel || '—';
    if (activePanel === 'rangeSummary') {
      if (rangeFrom && rangeTo) {
        if (rangeFrom === rangeTo) return rangeFrom;
        const a = rangeFrom <= rangeTo ? rangeFrom : rangeTo;
        const b = rangeFrom <= rangeTo ? rangeTo : rangeFrom;
        return a + ' → ' + b;
      }
      return '—';
    }
    return monthLabel(monthKey) || monthKey || '—';
  }

  function rowsForPeriodRaw() {
    const all = getRows().filter(r => r.hasIssue && r.dateKey);
    if (activePanel === 'weekSummary') {
      if (!weekKeySel) return [];
      return all.filter(r => weekKeyOf(r.dateKey) === weekKeySel);
    }
    if (activePanel === 'rangeSummary') {
      if (!rangeFrom || !rangeTo) return [];
      const a = rangeFrom <= rangeTo ? rangeFrom : rangeTo;
      const b = rangeFrom <= rangeTo ? rangeTo : rangeFrom;
      return all.filter(r => r.dateKey >= a && r.dateKey <= b);
    }
    if (!monthKey) return [];
    return all.filter(r => String(r.dateKey).slice(0, 7) === monthKey);
  }

  function normTrucker(v) {
    return String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  }

  function normText(v) {
    return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toUpperCase();
  }

  /** Same idea as Rate Matrix / Travel Report */
  function isMultiDropRoute(route) {
    const s = normText(route);
    if (!s || s === '(BLANK)' || s === 'BLANK' || s === 'N/A' || s === '-') return false;
    if (s.indexOf('TWO DROP') >= 0 || s.indexOf('2 DROP') >= 0 || s.indexOf('TWODROP') >= 0) return true;
    if (s.indexOf('3+') >= 0 || s.indexOf('MULTI DROP') >= 0 || s.indexOf('MULTIDROP') >= 0) return true;
    const parts = s.split(/[-–—_/,;|\s]+/).map(function (x) {
      return x.replace(/\.0$/, '').trim();
    }).filter(Boolean);
    if (parts.length >= 3) {
      const numericish = parts.filter(function (p) { return /^\d{2,}$/.test(p); });
      // 490-520-551 style, or any 3+ leg code
      if (numericish.length >= 3) return true;
      if (parts.length >= 3) return true;
    }
    return false;
  }

  function isBackloadText(s) {
    const u = normText(s);
    return u.indexOf('BACKLOAD') >= 0 || u.indexOf('BACK LOAD') >= 0 || u === 'BL' ||
      u.indexOf('BACK-LOAD') >= 0;
  }

  function isTwoDropsText(s) {
    const u = normText(s);
    if (!u) return false;
    if (u === 'TWO DROPS' || u === 'TWODROPS' || u === 'TWO-DROPS' || u === '2 DROPS' || u === '2DROPS') return true;
    if (u.indexOf('TWO DROP') >= 0 || u.indexOf('2 DROP') >= 0 || u.indexOf('TWODROP') >= 0) return true;
    return false;
  }

  function isBackloadRow(r) {
    if (!r) return false;
    return isBackloadText(r.region) || isBackloadText(r.route) || isBackloadText(r.location) ||
      isBackloadText(r.routeGroup) || isBackloadText(r.taskName) || isBackloadText(r.category) ||
      isBackloadText(r.problem);
  }

  function isTwoDropsRow(r) {
    if (!r) return false;
    // Region intended / checker-style region often labeled TWO DROPS on delay sheet
    if (isTwoDropsText(r.region) || isTwoDropsText(r.location) || isTwoDropsText(r.routeGroup) ||
        isTwoDropsText(r.taskName) || isTwoDropsText(r.category)) return true;
    // Multi-leg route codes (490-520-551)
    if (isMultiDropRoute(r.route)) return true;
    if (isMultiDropRoute(r.taskName)) return true;
    return false;
  }

  /**
   * DIRECT | MULTI | BACKLOAD
   * Order matters: Backload → Two drops → Direct
   * so two drops / backload never fall into Direct.
   */
  function tripTypeOf(r) {
    if (isBackloadRow(r)) return 'BACKLOAD';
    if (isTwoDropsRow(r)) return 'MULTI';
    return 'DIRECT';
  }

  function tripTypeLabel(t) {
    if (t === 'DIRECT') return 'Direct (2-leg)';
    if (t === 'MULTI') return 'Two drops / 3+ leg';
    if (t === 'BACKLOAD') return 'Backload';
    return 'All trip types';
  }

  function rowsForPeriod() {
    let list = rowsForPeriodRaw();
    if (tripTypeFilter && tripTypeFilter !== 'ALL') {
      list = list.filter(function (r) { return tripTypeOf(r) === tripTypeFilter; });
    }
    if (truckerFilter && truckerFilter !== 'ALL') {
      if (truckerFilter === '(blank)') {
        list = list.filter(function (r) { return !normTrucker(r.trucker); });
      } else {
        const want = normTrucker(truckerFilter).toUpperCase();
        list = list.filter(function (r) {
          return normTrucker(r.trucker).toUpperCase() === want;
        });
      }
    }
    return list;
  }

  function rowsAfterTripType() {
    let list = rowsForPeriodRaw();
    if (tripTypeFilter && tripTypeFilter !== 'ALL') {
      list = list.filter(function (r) { return tripTypeOf(r) === tripTypeFilter; });
    }
    return list;
  }

  function availableTruckers() {
    // Basis: Delay Reason sheet Trucker column; counts respect trip-type filter
    const counts = new Map();
    rowsAfterTripType().forEach(function (r) {
      const t = normTrucker(r.trucker) || '(blank)';
      counts.set(t, (counts.get(t) || 0) + 1);
    });
    const list = [...counts.keys()].sort(function (a, b) {
      if (a === '(blank)') return 1;
      if (b === '(blank)') return -1;
      return a.localeCompare(b, undefined, { sensitivity: 'base' });
    });
    lastTruckerList = list;
    return list;
  }

  function truckerPeriodCounts() {
    const counts = {};
    rowsAfterTripType().forEach(function (r) {
      const t = normTrucker(r.trucker) || '(blank)';
      counts[t] = (counts[t] || 0) + 1;
    });
    return counts;
  }

  function tripTypePeriodCounts() {
    const counts = { ALL: 0, DIRECT: 0, MULTI: 0, BACKLOAD: 0 };
    rowsForPeriodRaw().forEach(function (r) {
      counts.ALL++;
      const t = tripTypeOf(r);
      if (counts[t] != null) counts[t]++;
    });
    return counts;
  }

  function sideRows(side) {
    return rowsForPeriod().filter(r => r.side === side);
  }

  function regionStats(list, routeMap, taskMap) {
    const map = new Map();
    list.forEach(r => {
      const k = regionKey(r, routeMap, taskMap);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(r);
    });
    return [...map.entries()]
      .map(([region, rows]) => ({
        region, count: rows.length,
        routes: new Set(rows.map(x => x.route || '')).size, rows
      }))
      .sort((a, b) => b.count - a.count || a.region.localeCompare(b.region));
  }

  function groupStats(list, keyFn) {
    const map = new Map();
    list.forEach(r => {
      const title = keyFn(r);
      if (!map.has(title)) map.set(title, []);
      map.get(title).push(r);
    });
    return [...map.entries()]
      .map(([key, rows]) => ({ key, count: rows.length, rows }))
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  }

  function problemTitle(r) {
    return (r.problem || r.category || 'Unspecified delay').trim() || 'Unspecified delay';
  }
  function categoryTitle(r) {
    return (r.category || 'Uncategorized').trim() || 'Uncategorized';
  }

  function ensurePeriod() {
    if (activePanel === 'weekSummary') {
      const weeks = availableWeeks();
      if (!weeks.length) { weekKeySel = ''; return; }
      if (!weekKeySel || !weeks.some(w => w.key === weekKeySel)) {
        weekKeySel = weeks[weeks.length - 1].key;
      }
      return;
    }
    if (activePanel === 'rangeSummary') {
      const dates = availableDates();
      if (!dates.length) { rangeFrom = ''; rangeTo = ''; return; }
      if (!rangeFrom || dates.indexOf(rangeFrom) < 0) {
        rangeFrom = dates.length > 6 ? dates[dates.length - 7] : dates[0];
      }
      if (!rangeTo || dates.indexOf(rangeTo) < 0) {
        rangeTo = dates[dates.length - 1];
      }
      return;
    }
    const months = availableMonths();
    if (!months.length) { monthKey = ''; return; }
    if (!monthKey || months.indexOf(monthKey) < 0) {
      monthKey = months[months.length - 1];
    }
  }

  function syncPeriodSelects() {
    const monthSel = document.getElementById('selectDelayMonth');
    if (monthSel) {
      const months = availableMonths();
      monthSel.innerHTML = months.length
        ? months.map(m => '<option value="' + m + '">' + monthLabel(m) + '</option>').join('')
        : '<option value="">No delay months</option>';
      if (monthKey) monthSel.value = monthKey;
    }
    const weekSel = document.getElementById('selectDelayWeekSummary');
    if (weekSel) {
      const weeks = availableWeeks();
      weekSel.innerHTML = weeks.length
        ? weeks.map(w => '<option value="' + w.key + '">' + esc(w.label) + '</option>').join('')
        : '<option value="">No delay weeks</option>';
      if (weekKeySel) weekSel.value = weekKeySel;
    }
    const dates = availableDates();
    function fillRange(id, cur) {
      const sel = document.getElementById(id);
      if (!sel) return;
      sel.innerHTML = dates.length
        ? dates.map(d => '<option value="' + d + '">' + d + '</option>').join('')
        : '<option value="">No delay dates</option>';
      if (cur && dates.indexOf(cur) >= 0) sel.value = cur;
      else if (dates.length) sel.value = dates[dates.length - 1];
    }
    fillRange('selectDelayRangeFrom', rangeFrom);
    fillRange('selectDelayRangeTo', rangeTo);
    const rf = document.getElementById('selectDelayRangeFrom');
    const rt = document.getElementById('selectDelayRangeTo');
    if (rf) rangeFrom = rf.value || rangeFrom;
    if (rt) rangeTo = rt.value || rangeTo;
  }

  function renderTruckerFilter() {
    const truckers = availableTruckers();
    const periodCounts = truckerPeriodCounts();
    const ttCounts = tripTypePeriodCounts();
    let h = '<div class="dms-filter-bar">';

    // Trip type filter
    h += '<label class="pe-label">Trip type';
    h += '<select id="dmsTripTypeFilter" class="dms-trucker-select">';
    [
      ['ALL', 'All trip types'],
      ['DIRECT', 'Direct (2-leg)'],
      ['MULTI', 'Two drops / 3+ leg'],
      ['BACKLOAD', 'Backload']
    ].forEach(function (pair) {
      const id = pair[0];
      const label = pair[1];
      const n = ttCounts[id] != null ? ttCounts[id] : 0;
      const sel = tripTypeFilter === id ? ' selected' : '';
      h += '<option value="' + id + '"' + sel + '>' + label + ' (' + n + ')</option>';
    });
    h += '</select></label>';

    // Trucker filter (Delay Reason sheet Trucker col)
    h += '<label class="pe-label">Trucker <span class="section-note">(Delay Reason sheet)</span>';
    h += '<select id="dmsTruckerFilter" class="dms-trucker-select">';
    h += '<option value="ALL"' + (truckerFilter === 'ALL' ? ' selected' : '') + '>All truckers</option>';
    truckers.forEach(function (t, i) {
      const n = periodCounts[t] || 0;
      const selected = (truckerFilter !== 'ALL' && normTrucker(truckerFilter).toUpperCase() === t.toUpperCase())
        ? ' selected' : '';
      h += '<option value="' + i + '"' + selected + '>' + esc(t) + ' (' + n + ')</option>';
    });
    h += '</select></label>';

    if (tripTypeFilter && tripTypeFilter !== 'ALL') {
      h += '<span class="dms-filter-chip">' + esc(tripTypeLabel(tripTypeFilter)) + '</span>';
      h += '<button type="button" class="wm-mini-btn" id="dmsClearTripType">Clear type</button>';
    }
    if (truckerFilter && truckerFilter !== 'ALL') {
      const n = periodCounts[truckerFilter] || periodCounts[normTrucker(truckerFilter)] || 0;
      h += '<span class="dms-filter-chip">Trucker: ' + esc(truckerFilter) + ' · ' + n + '</span>';
      h += '<button type="button" class="wm-mini-btn" id="dmsClearTrucker">Clear trucker</button>';
    }
    h += '</div>';
    return h;
  }

  function renderSideColumn(side, label, routeMap, taskMap) {
    const list = sideRows(side);
    const regions = regionStats(list, routeMap, taskMap);
    const total = list.length;
    let h = '<div class="dms-side-card dms-side-' + side.toLowerCase() + '">';
    h += '<div class="dms-side-head"><h3>' + esc(label) + '</h3>';
    h += '<span class="dms-side-count">' + total + ' delay' + (total === 1 ? '' : 's') + '</span></div>';
    if (!regions.length) {
      h += '<p class="section-note">No delay reasons for this side in ' + esc(periodLabel()) + '.</p></div>';
      return h;
    }
    h += '<p class="section-note">Click a region (BSL, NCR, SLU, CDO…) to see grouped delay reasons</p>';
    h += '<div class="table-scroll dms-region-scroll"><table class="dms-table">';
    h += '<thead><tr><th>Region</th><th>Delays</th><th>Share</th><th>Routes</th></tr></thead><tbody>';
    regions.forEach(function (reg) {
      const share = total ? ((reg.count / total) * 100).toFixed(1) + '%' : '—';
      const active = selectedSide === side && selectedRegion === reg.region ? ' is-active' : '';
      h += '<tr class="dms-region-row' + active + '" data-dms-side="' + side + '" data-dms-region="' + esc(reg.region) + '">';
      h += '<td class="dms-region-name"><strong>' + esc(reg.region) + '</strong></td>';
      h += '<td class="dms-num">' + reg.count + '</td><td>' + share + '</td>';
      h += '<td class="dms-num">' + reg.routes + '</td></tr>';
    });
    h += '</tbody></table></div></div>';
    return h;
  }

  function renderOverallGroupTables() {
    const list = rowsForPeriod();
    const total = list.length;
    const byProblem = groupStats(list, problemTitle);
    const byCategory = groupStats(list, categoryTitle);

    function oneTable(title, mode, groups) {
      let html = '<div class="dms-overall-card">';
      html += '<div class="dms-overall-head"><h3>' + esc(title) + '</h3>';
      html += '<span class="dms-side-count">' + groups.length + ' group' + (groups.length === 1 ? '' : 's') + '</span></div>';
      if (!groups.length) {
        html += '<p class="section-note">No data.</p></div>';
        return html;
      }
      html += '<p class="section-note">Click a row to view detailed delay reasons &amp; task IDs</p>';
      html += '<div class="table-scroll dms-region-scroll"><table class="dms-table">';
      html += '<thead><tr><th>' + (mode === 'problem' ? 'Problem Encountered' : 'Category') +
        '</th><th>Delays</th><th>Share</th></tr></thead><tbody>';
      groups.forEach(function (g) {
        const share = total ? ((g.count / total) * 100).toFixed(1) + '%' : '—';
        const active = overallMode === mode && overallKey === g.key ? ' is-active' : '';
        html += '<tr class="dms-overall-row' + active + '" data-dms-omode="' + mode +
          '" data-dms-okey="' + esc(g.key) + '">';
        html += '<td class="dms-region-name"><strong>' + esc(g.key) + '</strong></td>';
        html += '<td class="dms-num">' + g.count + '</td><td>' + share + '</td></tr>';
      });
      html += '</tbody></table></div></div>';
      return html;
    }

    let h = '<div class="dms-overall-section">';
    h += '<h3 class="dms-section-title">Overall delay breakdown · ' + esc(periodLabel()) + '</h3>';
    h += '<div class="dms-columns">';
    h += oneTable('By Problem Encountered', 'problem', byProblem);
    h += oneTable('By Category', 'category', byCategory);
    h += '</div></div>';
    return h;
  }

  function renderDetailTable(rows) {
    let h = '<div class="table-scroll"><table class="dms-table dms-detail-table"><thead><tr>';
    h += '<th>Date</th><th>Task ID</th><th>Plate</th><th>Route</th><th>Region</th><th>Trucker</th>';
    h += '<th>Category</th><th>Problem Encountered</th><th>Remarks</th>';
    h += '</tr></thead><tbody>';
    const maps = buildRouteRegionMap();
    rows.slice().sort(function (a, b) {
      return String(a.dateKey).localeCompare(String(b.dateKey)) ||
        String(a.taskId).localeCompare(String(b.taskId));
    }).forEach(function (r) {
      h += '<tr>';
      h += '<td>' + esc(r.dateKey) + '</td>';
      h += '<td><code>' + esc(r.taskId || '—') + '</code></td>';
      h += '<td>' + esc(r.plate || '—') + '</td>';
      h += '<td>' + esc(r.route || '—') + '</td>';
      h += '<td>' + esc(regionKey(r, maps.map, maps.byTask)) + '</td>';
      h += '<td>' + esc(r.trucker || '—') + '</td>';
      h += '<td>' + esc(r.category || '—') + '</td>';
      h += '<td class="dms-problem-cell">' + esc(r.problem || '—') + '</td>';
      h += '<td class="dms-remarks">' + esc(r.remarks || '—') + '</td>';
      h += '</tr>';
    });
    h += '</tbody></table></div>';
    return h;
  }

  function renderRegionDrill(routeMap, taskMap) {
    if (!selectedSide || !selectedRegion) {
      return '<div class="dms-drill dms-drill-empty">' +
        '<p class="section-note">Select a region (BSL, NCR, NWL, SLU, CDO…) above to view delay reasons and task IDs.</p></div>';
    }
    const list = sideRows(selectedSide).filter(function (r) {
      return regionKey(r, routeMap, taskMap) === selectedRegion;
    });
    const problems = groupStats(list, problemTitle);
    let h = '<div class="dms-drill">';
    h += '<div class="dms-drill-head"><div>';
    h += '<span class="dms-crumb">' + esc(selectedSide) + ' · REGION</span>';
    h += '<h3>' + esc(selectedRegion) + '</h3>';
    h += '<p class="section-note">' + list.length + ' delay' + (list.length === 1 ? '' : 's') +
      ' · ' + problems.length + ' reason' + (problems.length === 1 ? '' : 's') +
      ' · ' + esc(periodLabel()) + '</p></div>';
    h += '<button type="button" class="wm-mini-btn" id="dmsClearRegion">Clear</button></div>';

    if (!problems.length) {
      h += '<p class="section-note">No grouped problems.</p></div>';
      return h;
    }

    h += '<div class="dms-problem-list">';
    problems.forEach(function (p) {
      const open = selectedProblem === p.key;
      h += '<div class="dms-problem-card' + (open ? ' is-open' : '') + '">';
      h += '<button type="button" class="dms-problem-toggle" data-dms-problem="' + esc(p.key) + '">';
      h += '<span class="dms-problem-title">' + esc(p.key) + '</span>';
      h += '<span class="dms-problem-count">' + p.count + ' delay' + (p.count === 1 ? '' : 's') + '</span>';
      h += '<span class="dms-problem-chev">' + (open ? '▾' : '▸') + '</span></button>';
      if (open) {
        h += '<div class="dms-problem-detail">' + renderDetailTable(p.rows) + '</div>';
      }
      h += '</div>';
    });
    h += '</div></div>';
    return h;
  }

  function renderOverallDrill() {
    if (!overallMode || !overallKey) {
      return '<div class="dms-drill dms-drill-empty">' +
        '<p class="section-note">Select a problem or category above to view all related delay details.</p></div>';
    }
    const list = rowsForPeriod().filter(function (r) {
      if (overallMode === 'problem') return problemTitle(r) === overallKey;
      return categoryTitle(r) === overallKey;
    });
    let h = '<div class="dms-drill dms-drill-overall">';
    h += '<div class="dms-drill-head"><div>';
    h += '<span class="dms-crumb">OVERALL · ' + esc(overallMode.toUpperCase()) + '</span>';
    h += '<h3>' + esc(overallKey) + '</h3>';
    h += '<p class="section-note">' + list.length + ' delay' + (list.length === 1 ? '' : 's') +
      ' · ' + esc(periodLabel()) +
      (truckerFilter && truckerFilter !== 'ALL' ? (' · trucker ' + esc(truckerFilter)) : '') +
      '</p></div>';
    h += '<button type="button" class="wm-mini-btn" id="dmsClearOverall">Clear</button></div>';
    if (!list.length) {
      h += '<p class="section-note">No matching rows.</p></div>';
      return h;
    }
    h += renderDetailTable(list);
    h += '</div>';
    return h;
  }

  function hostId() {
    if (activePanel === 'weekSummary') return 'peWeekSummaryView';
    if (activePanel === 'rangeSummary') return 'peRangeSummaryView';
    return 'peMonthlyView';
  }

  function render() {
    const host = document.getElementById(hostId());
    if (!host || !activePanel) return;
    ensurePeriod();
    syncPeriodSelects();

    if (!getRows().length) {
      host.innerHTML = '<p class="section-note">No Delay Reason data loaded.</p>';
      return;
    }
    let hasPeriod = false;
    if (activePanel === 'weekSummary') hasPeriod = !!weekKeySel;
    else if (activePanel === 'rangeSummary') hasPeriod = !!(rangeFrom && rangeTo);
    else hasPeriod = !!monthKey;
    if (!hasPeriod) {
      const kind = activePanel === 'weekSummary' ? 'weeks'
        : (activePanel === 'rangeSummary' ? 'dates' : 'months');
      host.innerHTML = '<p class="section-note">No ' + kind + ' with delay issues found.</p>';
      return;
    }

    // keep trucker filter valid for current period
    const truckers = availableTruckers();
    if (truckerFilter !== 'ALL') {
      const up = normTrucker(truckerFilter).toUpperCase();
      const hit = truckers.find(function (t) { return t.toUpperCase() === up; });
      if (!hit) truckerFilter = 'ALL';
      else truckerFilter = hit; // canonical casing from list
    }

    const all = rowsForPeriod();
    const title = activePanel === 'weekSummary' ? 'Overall Weekly Summary'
      : (activePanel === 'rangeSummary' ? 'Date Range Summary' : 'Overall Monthly Summary');
    const maps = buildRouteRegionMap();

    let h = '<div class="dms-wrap">';
    h += '<div class="dms-intro"><strong>' + esc(title) + ' · ' + esc(periodLabel()) + '</strong> · ';
    h += all.length + ' delay issue' + (all.length === 1 ? '' : 's');
    if (tripTypeFilter && tripTypeFilter !== 'ALL') h += ' · <strong>' + esc(tripTypeLabel(tripTypeFilter)) + '</strong>';
    if (truckerFilter && truckerFilter !== 'ALL') h += ' · trucker <strong>' + esc(truckerFilter) + '</strong>';
    h += ' (Luzon + VisMin)</div>';
    h += renderTruckerFilter();
    h += '<div class="dms-columns">';
    h += renderSideColumn('LUZON', 'Luzon Route', maps.map, maps.byTask);
    h += renderSideColumn('VISMIN', 'VisMin Route', maps.map, maps.byTask);
    h += '</div>';
    h += renderRegionDrill(maps.map, maps.byTask);
    h += renderOverallGroupTables();
    h += renderOverallDrill();
    h += '</div>';
    host.innerHTML = h;
    bindEvents();
  }

  function clearRegionDrill() {
    selectedSide = null;
    selectedRegion = null;
    selectedProblem = null;
  }
  function clearOverallDrill() {
    overallMode = null;
    overallKey = null;
  }

  function bindEvents() {
    const tripSel = document.getElementById('dmsTripTypeFilter');
    if (tripSel) {
      tripSel.addEventListener('change', function () {
        tripTypeFilter = tripSel.value || 'ALL';
        truckerFilter = 'ALL'; // reset trucker when type changes (list rebuilds)
        clearRegionDrill();
        clearOverallDrill();
        render();
      });
    }
    const clearTt = document.getElementById('dmsClearTripType');
    if (clearTt) {
      clearTt.addEventListener('click', function () {
        tripTypeFilter = 'ALL';
        clearRegionDrill();
        clearOverallDrill();
        render();
      });
    }
    const truckerSel = document.getElementById('dmsTruckerFilter');
    if (truckerSel) {
      truckerSel.addEventListener('change', function () {
        const v = truckerSel.value;
        if (v === 'ALL' || v === '' || v == null) {
          truckerFilter = 'ALL';
        } else {
          const idx = parseInt(v, 10);
          if (!isNaN(idx) && lastTruckerList[idx] != null) {
            truckerFilter = lastTruckerList[idx];
          } else {
            truckerFilter = v;
          }
        }
        clearRegionDrill();
        clearOverallDrill();
        render();
      });
    }
    const clearT = document.getElementById('dmsClearTrucker');
    if (clearT) {
      clearT.addEventListener('click', function () {
        truckerFilter = 'ALL';
        clearRegionDrill();
        clearOverallDrill();
        render();
      });
    }

    document.querySelectorAll('.dms-region-row').forEach(function (tr) {
      tr.addEventListener('click', function () {
        const side = tr.getAttribute('data-dms-side');
        const region = tr.getAttribute('data-dms-region');
        if (selectedSide === side && selectedRegion === region) {
          clearRegionDrill();
        } else {
          selectedSide = side;
          selectedRegion = region;
          selectedProblem = null;
          clearOverallDrill();
        }
        render();
        const drill = document.querySelector('.dms-drill:not(.dms-drill-empty)');
        if (drill) drill.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });

    document.querySelectorAll('.dms-problem-toggle').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const prob = btn.getAttribute('data-dms-problem');
        selectedProblem = (selectedProblem === prob) ? null : prob;
        render();
      });
    });

    document.querySelectorAll('.dms-overall-row').forEach(function (tr) {
      tr.addEventListener('click', function () {
        const mode = tr.getAttribute('data-dms-omode');
        const key = tr.getAttribute('data-dms-okey');
        if (overallMode === mode && overallKey === key) {
          clearOverallDrill();
        } else {
          overallMode = mode;
          overallKey = key;
          clearRegionDrill();
        }
        render();
        const drill = document.querySelector('.dms-drill-overall');
        if (drill) drill.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });

    const clearR = document.getElementById('dmsClearRegion');
    if (clearR) clearR.addEventListener('click', function () {
      clearRegionDrill();
      render();
    });
    const clearO = document.getElementById('dmsClearOverall');
    if (clearO) clearO.addEventListener('click', function () {
      clearOverallDrill();
      render();
    });
  }

  function setFilterVisibility(panel) {
    const dateWrap = document.getElementById('peDateFilterWrap');
    const weekWrap = document.getElementById('peWeekFilterWrap');
    const monthWrap = document.getElementById('peMonthFilterWrap');
    const weekSumWrap = document.getElementById('peWeekSummaryFilterWrap');
    const rangeFromWrap = document.getElementById('peRangeFilterWrap');
    const rangeToWrap = document.getElementById('peRangeFilterWrapTo');
    const isRange = panel === 'rangeSummary';
    if (dateWrap) dateWrap.style.display = (panel === 'monthly' || panel === 'weekSummary' || panel === 'weekly' || isRange) ? 'none' : '';
    if (weekWrap) weekWrap.style.display = panel === 'weekly' ? '' : 'none';
    if (monthWrap) monthWrap.style.display = panel === 'monthly' ? '' : 'none';
    if (weekSumWrap) weekSumWrap.style.display = panel === 'weekSummary' ? '' : 'none';
    if (rangeFromWrap) rangeFromWrap.style.display = isRange ? '' : 'none';
    if (rangeToWrap) rangeToWrap.style.display = isRange ? '' : 'none';
  }

  function showView(panel) {
    activePanel = panel || null;
    clearRegionDrill();
    clearOverallDrill();
    truckerFilter = 'ALL';
    tripTypeFilter = 'ALL';

    const monthly = document.getElementById('peMonthlyView');
    const weekSum = document.getElementById('peWeekSummaryView');
    const rangeSum = document.getElementById('peRangeSummaryView');
    if (monthly) monthly.classList.toggle('hidden', activePanel !== 'monthly');
    if (weekSum) weekSum.classList.toggle('hidden', activePanel !== 'weekSummary');
    if (rangeSum) rangeSum.classList.toggle('hidden', activePanel !== 'rangeSummary');

    if (activePanel === 'monthly' || activePanel === 'weekSummary' || activePanel === 'rangeSummary') {
      setFilterVisibility(activePanel);
      render();
    }
  }

  function onDataReady() {
    monthKey = '';
    weekKeySel = '';
    rangeFrom = '';
    rangeTo = '';
    truckerFilter = 'ALL';
    tripTypeFilter = 'ALL';
    clearRegionDrill();
    clearOverallDrill();
    ensurePeriod();
    syncPeriodSelects();
    if (activePanel === 'monthly' || activePanel === 'weekSummary' || activePanel === 'rangeSummary') render();
  }

  function init() {
    const monthSel = document.getElementById('selectDelayMonth');
    if (monthSel) {
      monthSel.addEventListener('change', function () {
        monthKey = monthSel.value || '';
        truckerFilter = 'ALL';
        tripTypeFilter = 'ALL';
        clearRegionDrill();
        clearOverallDrill();
        if (activePanel === 'monthly') render();
      });
    }
    const weekSel = document.getElementById('selectDelayWeekSummary');
    if (weekSel) {
      weekSel.addEventListener('change', function () {
        weekKeySel = weekSel.value || '';
        truckerFilter = 'ALL';
        tripTypeFilter = 'ALL';
        clearRegionDrill();
        clearOverallDrill();
        if (activePanel === 'weekSummary') render();
      });
    }
    function onRangeChange() {
      const rf = document.getElementById('selectDelayRangeFrom');
      const rt = document.getElementById('selectDelayRangeTo');
      rangeFrom = rf ? (rf.value || '') : rangeFrom;
      rangeTo = rt ? (rt.value || '') : rangeTo;
      truckerFilter = 'ALL';
      tripTypeFilter = 'ALL';
      clearRegionDrill();
      clearOverallDrill();
      if (activePanel === 'rangeSummary') render();
    }
    const rangeFromSel = document.getElementById('selectDelayRangeFrom');
    const rangeToSel = document.getElementById('selectDelayRangeTo');
    if (rangeFromSel) rangeFromSel.addEventListener('change', onRangeChange);
    if (rangeToSel) rangeToSel.addEventListener('change', onRangeChange);
  }

  return { init, render, onDataReady, showView };
})();
