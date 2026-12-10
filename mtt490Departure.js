/* ==========================================================================
   MODULE: MTT 490 DEPARTURE MONITOR
   Departures from DC 490 (Laguna DC1 origin).
   Ops window: 15:00 selected day → 15:00 next day (Actual Departure / CHECK OUT).
   Filters: route scope, trip type, region, trucker, size, on-time.
   Charts: hourly line, multi-day trend, mix pies.
   ========================================================================== */
const Mtt490Departure = (() => {
  const ORIGIN = '490';
  const CUT_HOUR = 15; // 3PM

  let opsDay = null;
  let dateFrom = null;
  let dateTo = null;
  let scope = 'ALL';
  let tripType = 'ALL';
  let regionFilter = 'ALL';
  let truckerFilter = 'ALL';
  let sizeFilter = 'ALL';
  let onTimeFilter = 'ALL';
  let wired = false;

  let chartHourly = null;
  let chartTrend = null;
  let chartPieRoute = null;
  let chartPieSize = null;
  let chartPieRegion = null;

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function allRows() {
    if (typeof MttFileProcessor === 'undefined') return [];
    return (MttFileProcessor.getState().storedRows || []).slice();
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  /** Parse departure to {y,m,d,h,mi,s} without TZ shift when possible */
  function parseDepartureParts(r) {
    if (r && r.actualDeparture) {
      const s = String(r.actualDeparture).trim();
      let m = s.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
      if (m) {
        return { y: +m[1], m: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: +(m[6] || 0) };
      }
      m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
      if (m) {
        return { y: +m[3], m: +m[1], d: +m[2], h: +m[4], mi: +m[5], s: +(m[6] || 0) };
      }
    }
    if (r && r.departureMs != null && !isNaN(r.departureMs)) {
      const dt = new Date(r.departureMs);
      // Prefer local wall-clock so 3PM cut matches ops reality
      return {
        y: dt.getFullYear(),
        m: dt.getMonth() + 1,
        d: dt.getDate(),
        h: dt.getHours(),
        mi: dt.getMinutes(),
        s: dt.getSeconds()
      };
    }
    return null;
  }

  function partsToMs(p) {
    if (!p) return null;
    return new Date(p.y, p.m - 1, p.d, p.h, p.mi, p.s || 0).getTime();
  }

  function opsDayFromParts(p) {
    if (!p) return null;
    let y = p.y, m = p.m, d = p.d;
    if (p.h < CUT_HOUR) {
      const dt = new Date(y, m - 1, d);
      dt.setDate(dt.getDate() - 1);
      y = dt.getFullYear();
      m = dt.getMonth() + 1;
      d = dt.getDate();
    }
    return y + '-' + pad2(m) + '-' + pad2(d);
  }

  function windowForOpsDay(ops) {
    if (!ops) return null;
    const [y, m, d] = ops.split('-').map(Number);
    const start = new Date(y, m - 1, d, CUT_HOUR, 0, 0).getTime();
    const end = start + 24 * 3600 * 1000;
    return { start, end };
  }

  function isFrom490(r) {
    const route = String(r.route || '').trim().toUpperCase();
    if (route && route !== '(BLANK)') {
      const parts = route.split(/[-–—_/\s]+/).map(x => x.replace(/\.0$/, '').trim()).filter(Boolean);
      if (parts.length && parts[0] === ORIGIN) return true;
    }
    const dc = String(r.dcIntended || '').replace(/\.0$/, '').trim();
    return dc === ORIGIN;
  }

  function isMultiDrop(route) {
    const s = String(route || '').trim().toUpperCase();
    if (!s) return false;
    const parts = s.split(/[-–—_/\s]+/).map(x => x.trim()).filter(Boolean);
    if (parts.length >= 3) return true;
    return s.indexOf('TWO DROP') >= 0 || s.indexOf('2 DROP') >= 0;
  }

  function isBackload(r) {
    const reg = String(r.region || '').toUpperCase();
    const route = String(r.route || '').toUpperCase();
    return reg.indexOf('BACKLOAD') >= 0 || route.indexOf('BACKLOAD') >= 0 || route.indexOf('BACK LOAD') >= 0;
  }

  function sizeOf(r) {
    return String(r.vehicleType || r.actualSize || r.plannedSize || '').trim() || '(unknown)';
  }

  function tripTypeOf(r) {
    if (isBackload(r)) return 'BACKLOAD';
    if (isMultiDrop(r.route)) return 'MULTI';
    return 'DIRECT';
  }

  function enrich(r) {
    const parts = parseDepartureParts(r);
    const ms = partsToMs(parts);
    return Object.assign({}, r, {
      _parts: parts,
      _ms: ms,
      _opsDay: opsDayFromParts(parts)
    });
  }

  function departureBase() {
    return allRows().filter(isFrom490).map(enrich).filter(r => r._ms != null);
  }

  /** Dimension filters only (no date) */
  function applyDimFilters(rows) {
    let out = rows;
    if (scope === 'LUZON') out = out.filter(r => r.routeType === 'LUZON');
    else if (scope === 'VISMIN') out = out.filter(r => r.routeType === 'VISMIN');

    if (tripType === 'DIRECT') out = out.filter(r => tripTypeOf(r) === 'DIRECT');
    else if (tripType === 'MULTI') out = out.filter(r => tripTypeOf(r) === 'MULTI');
    else if (tripType === 'BACKLOAD') out = out.filter(r => tripTypeOf(r) === 'BACKLOAD');

    if (regionFilter && regionFilter !== 'ALL') {
      out = out.filter(r => String(r.region || '').trim() === regionFilter);
    }
    if (truckerFilter && truckerFilter !== 'ALL') {
      out = out.filter(r => String(r.trucker || '').trim() === truckerFilter);
    }
    if (sizeFilter && sizeFilter !== 'ALL') {
      out = out.filter(r => sizeOf(r) === sizeFilter);
    }
    if (onTimeFilter === 'YES' || onTimeFilter === 'NO') {
      out = out.filter(r => String(r.onTime || '').toUpperCase() === onTimeFilter);
    }
    return out;
  }

  function inOpsWindow(r, ops) {
    const win = windowForOpsDay(ops);
    if (!win || r._ms == null) return false;
    return r._ms >= win.start && r._ms < win.end;
  }

  function inOpsRange(r, from, to) {
    if (!r._opsDay) return false;
    const a = from <= to ? from : to;
    const b = from <= to ? to : from;
    return r._opsDay >= a && r._opsDay <= b;
  }

  function uniqueSorted(arr) {
    return [...new Set(arr.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b)));
  }

  function listOpsDays(rows) {
    return uniqueSorted(rows.map(r => r._opsDay).filter(Boolean));
  }

  function fillSelect(id, items, allLabel, current) {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = current != null ? current : sel.value;
    const opts = [];
    if (allLabel) opts.push('<option value="ALL">' + allLabel + '</option>');
    items.forEach(v => {
      opts.push('<option value="' + escapeHtml(v) + '">' + escapeHtml(v) + '</option>');
    });
    sel.innerHTML = opts.join('');
    if (prev && (prev === 'ALL' || items.indexOf(prev) >= 0 || (!allLabel && items.indexOf(prev) >= 0))) {
      sel.value = prev;
    } else if (!allLabel && items.length) {
      sel.value = items[items.length - 1];
    } else {
      sel.value = allLabel ? 'ALL' : (items[0] || '');
    }
  }

  function fillDateSelect(id, days, current, fallback) {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = current || sel.value;
    sel.innerHTML = days.map(d =>
      '<option value="' + d + '">' + d + ' · 3PM→3PM</option>'
    ).join('');
    if (prev && days.indexOf(prev) >= 0) sel.value = prev;
    else if (fallback && days.indexOf(fallback) >= 0) sel.value = fallback;
    else if (days.length) sel.value = days[days.length - 1];
  }

  function readFiltersFromDom() {
    const g = id => {
      const el = document.getElementById(id);
      return el ? el.value : null;
    };
    opsDay = g('d490OpsDay') || opsDay;
    dateFrom = g('d490DateFrom') || dateFrom;
    dateTo = g('d490DateTo') || dateTo;
    scope = g('d490Scope') || 'ALL';
    tripType = g('d490TripType') || 'ALL';
    regionFilter = g('d490Region') || 'ALL';
    truckerFilter = g('d490Trucker') || 'ALL';
    sizeFilter = g('d490Size') || 'ALL';
    onTimeFilter = g('d490OnTime') || 'ALL';
  }

  function populateSelectors(base) {
    const days = listOpsDays(base);
    const last = days.length ? days[days.length - 1] : null;
    const weekAgo = days.length ? days[Math.max(0, days.length - 7)] : last;

    fillDateSelect('d490OpsDay', days, opsDay, last);
    fillDateSelect('d490DateFrom', days, dateFrom, weekAgo);
    fillDateSelect('d490DateTo', days, dateTo, last);

    // Dimension lists from 490 base (before dim filters) so options stay available
    fillSelect('d490Region', uniqueSorted(base.map(r => String(r.region || '').trim() || '(blank)')), 'All regions', regionFilter);
    fillSelect('d490Trucker', uniqueSorted(base.map(r => String(r.trucker || '').trim() || '(blank)')), 'All truckers', truckerFilter);
    fillSelect('d490Size', uniqueSorted(base.map(sizeOf)), 'All sizes', sizeFilter);

    const sc = document.getElementById('d490Scope');
    if (sc) sc.value = scope || 'ALL';
    const tt = document.getElementById('d490TripType');
    if (tt) tt.value = tripType || 'ALL';
    const ot = document.getElementById('d490OnTime');
    if (ot) ot.value = onTimeFilter || 'ALL';

    readFiltersFromDom();
  }

  function stats(list) {
    const total = list.length;
    const yes = list.filter(r => String(r.onTime || '').toUpperCase() === 'YES').length;
    const plates = new Set(list.map(r => r.plate).filter(Boolean));
    const routes = new Set(list.map(r => r.route).filter(Boolean));
    return {
      total, yes, no: total - yes,
      rate: total ? yes / total : null,
      uniqueTrucks: plates.size,
      uniqueRoutes: routes.size
    };
  }

  function pct(v) {
    if (v == null || isNaN(v)) return '—';
    return (v * 100).toFixed(1) + '%';
  }

  function destroyChart(ch) {
    if (ch) { try { ch.destroy(); } catch (e) {} }
    return null;
  }

  function hourlyBuckets(rows, focusOps) {
    const win = windowForOpsDay(focusOps);
    const buckets = [];
    for (let i = 0; i < 24; i++) {
      const labelH = (CUT_HOUR + i) % 24;
      buckets.push({ label: pad2(labelH) + ':00', count: 0 });
    }
    if (!win) return buckets;
    rows.forEach(r => {
      if (r._ms == null || r._ms < win.start || r._ms >= win.end) return;
      const idx = Math.floor((r._ms - win.start) / 3600000);
      if (idx >= 0 && idx < 24) buckets[idx].count++;
    });
    return buckets;
  }

  function trendByOpsDay(rows) {
    const map = new Map();
    rows.forEach(r => {
      if (!r._opsDay) return;
      if (!map.has(r._opsDay)) map.set(r._opsDay, []);
      map.get(r._opsDay).push(r);
    });
    return [...map.keys()].sort().map(od => {
      const list = map.get(od);
      const s = stats(list);
      return { opsDay: od, total: s.total, rate: s.rate, uniqueTrucks: s.uniqueTrucks };
    });
  }

  function groupCount(rows, keyFn) {
    const map = new Map();
    rows.forEach(r => {
      const k = keyFn(r) || '(blank)';
      map.set(k, (map.get(k) || 0) + 1);
    });
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }

  function windowLabel(ops) {
    if (!ops) return '—';
    const [y, m, d] = ops.split('-').map(Number);
    const start = new Date(y, m - 1, d, CUT_HOUR, 0, 0);
    const end = new Date(start.getTime() + 24 * 3600 * 1000);
    function fmt(dt) {
      return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()) +
        ' ' + pad2(dt.getHours()) + ':00';
    }
    return fmt(start) + ' → ' + fmt(end);
  }

  function renderMetrics(s, focusLabel) {
    const el = document.getElementById('d490Metrics');
    if (!el) return;
    const rateCls = s.rate == null ? '' : (s.rate >= 0.96 ? 'highlight-up' : 'highlight-down');
    el.innerHTML =
      '<div class="metric d490-metric-hero">' +
        '<div class="label">Departures from 490</div>' +
        '<div class="value">' + s.total + '</div>' +
        '<div class="diff neutral">' + escapeHtml(focusLabel) + '</div>' +
      '</div>' +
      '<div class="metric">' +
        '<div class="label">Unique trucks</div>' +
        '<div class="value">' + s.uniqueTrucks + '</div>' +
      '</div>' +
      '<div class="metric">' +
        '<div class="label">Unique routes</div>' +
        '<div class="value">' + s.uniqueRoutes + '</div>' +
      '</div>' +
      '<div class="metric highlight-up">' +
        '<div class="label">On-time (YES)</div>' +
        '<div class="value">' + s.yes + '</div>' +
      '</div>' +
      '<div class="metric highlight-down">' +
        '<div class="label">Late (NO)</div>' +
        '<div class="value">' + s.no + '</div>' +
      '</div>' +
      '<div class="metric ' + rateCls + '">' +
        '<div class="label">On-time rate</div>' +
        '<div class="value">' + pct(s.rate) + '</div>' +
        '<div class="diff neutral">Target 96%</div>' +
      '</div>';
  }

  function renderCharts(dayRows, trendRows, focusOps) {
    chartHourly = destroyChart(chartHourly);
    chartTrend = destroyChart(chartTrend);
    chartPieRoute = destroyChart(chartPieRoute);
    chartPieSize = destroyChart(chartPieSize);
    chartPieRegion = destroyChart(chartPieRegion);

    const hourly = hourlyBuckets(dayRows, focusOps);
    const hCtx = document.getElementById('d490ChartHourly');
    if (hCtx && typeof Chart !== 'undefined') {
      chartHourly = new Chart(hCtx, {
        type: 'line',
        data: {
          labels: hourly.map(b => b.label),
          datasets: [{
            label: 'Departures',
            data: hourly.map(b => b.count),
            borderColor: '#C62828',
            backgroundColor: 'rgba(198,40,40,0.15)',
            fill: true,
            tension: 0.3,
            pointRadius: 4,
            pointBackgroundColor: '#C62828'
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            title: { display: true, text: 'Hourly · ' + (focusOps || '') + ' 15:00 → +24h', font: { size: 12 } },
            legend: { display: false }
          },
          scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
        }
      });
    }

    const trend = trendByOpsDay(trendRows);
    const tCtx = document.getElementById('d490ChartTrend');
    if (tCtx && typeof Chart !== 'undefined') {
      chartTrend = new Chart(tCtx, {
        type: 'line',
        data: {
          labels: trend.map(t => t.opsDay),
          datasets: [
            {
              label: 'Departures',
              data: trend.map(t => t.total),
              borderColor: '#1565C0',
              backgroundColor: 'rgba(21,101,192,0.12)',
              fill: true,
              tension: 0.3,
              yAxisID: 'y'
            },
            {
              label: 'On-time %',
              data: trend.map(t => t.rate == null ? null : +(t.rate * 100).toFixed(1)),
              borderColor: '#2E7D32',
              borderDash: [6, 4],
              tension: 0.3,
              yAxisID: 'y1'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { title: { display: true, text: 'Trend by ops day (3PM cut-off)', font: { size: 12 } } },
          scales: {
            y: { beginAtZero: true, position: 'left', title: { display: true, text: 'Trips' } },
            y1: { beginAtZero: true, max: 100, position: 'right', grid: { drawOnChartArea: false }, title: { display: true, text: 'On-time %' } }
          }
        }
      });
    }

    function makePie(canvasId, title, entries, colors) {
      const ctx = document.getElementById(canvasId);
      if (!ctx || typeof Chart === 'undefined') return null;
      const top = entries.slice(0, 8);
      if (!top.length) return null;
      return new Chart(ctx, {
        type: 'pie',
        data: {
          labels: top.map(e => e[0] + ' (' + e[1] + ')'),
          datasets: [{ data: top.map(e => e[1]), backgroundColor: colors.slice(0, top.length) }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            title: { display: true, text: title, font: { size: 12 } },
            legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } }
          }
        }
      });
    }

    const palette = ['#C62828', '#1565C0', '#2E7D32', '#F9A825', '#6A1B9A', '#00838F', '#EF6C00', '#546E7A'];
    // Pies reflect focus day (main result)
    chartPieRoute = makePie('d490PieRoute', 'Route type (ops day)', groupCount(dayRows, r => r.routeType || 'OTHER'), palette);
    chartPieSize = makePie('d490PieSize', 'Truck size (ops day)', groupCount(dayRows, sizeOf), palette);
    chartPieRegion = makePie('d490PieRegion', 'Region (ops day)', groupCount(dayRows, r => r.region || '(blank)'), palette);
  }

  function renderTable(rows) {
    const el = document.getElementById('d490Table');
    if (!el) return;
    if (!rows.length) {
      el.innerHTML = '<div class="d490-empty">No 490 departures in this ops window with the current filters.</div>';
      return;
    }
    const sorted = rows.slice().sort((a, b) => (a._ms || 0) - (b._ms || 0));
    let h = '<div class="table-scroll d490-table-scroll"><table class="d490-table"><thead><tr>';
    ['#', 'Ops day', 'Checkout (Actual)', 'Route', 'Type', 'Region', 'Trucker', 'Plate', 'Size', 'On time', 'Task ID'].forEach(c => {
      h += '<th>' + c + '</th>';
    });
    h += '</tr></thead><tbody>';
    sorted.forEach((r, i) => {
      const late = String(r.onTime || '').toUpperCase() === 'NO';
      const tt = tripTypeOf(r);
      h += '<tr class="' + (late ? 'row-late' : 'row-ok') + '">';
      h += '<td>' + (i + 1) + '</td>';
      h += '<td><strong>' + escapeHtml(r._opsDay || '—') + '</strong></td>';
      h += '<td class="d490-time">' + escapeHtml(r.actualDeparture || '—') + '</td>';
      h += '<td><strong>' + escapeHtml(r.route || '') + '</strong></td>';
      h += '<td><span class="d490-chip d490-chip-' + tt.toLowerCase() + '">' + escapeHtml(tt) + '</span></td>';
      h += '<td>' + escapeHtml(r.region || '') + '</td>';
      h += '<td>' + escapeHtml(r.trucker || '') + '</td>';
      h += '<td>' + escapeHtml(r.plate || '') + '</td>';
      h += '<td>' + escapeHtml(sizeOf(r)) + '</td>';
      h += '<td class="' + (late ? 'neg' : 'pos') + '"><strong>' + escapeHtml(r.onTime || '') + '</strong></td>';
      h += '<td class="muted-cell">' + escapeHtml(r.taskId || '') + '</td>';
      h += '</tr>';
    });
    h += '</tbody></table></div>';
    h += '<p class="section-note">' + sorted.length + ' trip(s) · sorted by actual departure</p>';
    el.innerHTML = h;
  }

  function renderFilterSummary(dayCount, trendCount) {
    const el = document.getElementById('d490FilterSummary');
    if (!el) return;
    const bits = [];
    bits.push('<span class="d490-pill d490-pill-main">Ops day: ' + escapeHtml(opsDay || '—') + '</span>');
    bits.push('<span class="d490-pill">' + dayCount + ' departures</span>');
    if (scope !== 'ALL') bits.push('<span class="d490-pill">' + escapeHtml(scope) + '</span>');
    if (tripType !== 'ALL') bits.push('<span class="d490-pill">' + escapeHtml(tripType) + '</span>');
    if (regionFilter !== 'ALL') bits.push('<span class="d490-pill">' + escapeHtml(regionFilter) + '</span>');
    if (truckerFilter !== 'ALL') bits.push('<span class="d490-pill">' + escapeHtml(truckerFilter) + '</span>');
    if (sizeFilter !== 'ALL') bits.push('<span class="d490-pill">' + escapeHtml(sizeFilter) + '</span>');
    if (onTimeFilter !== 'ALL') bits.push('<span class="d490-pill">On-time ' + escapeHtml(onTimeFilter) + '</span>');
    bits.push('<span class="d490-pill muted">Trend rows: ' + trendCount + '</span>');
    el.innerHTML = bits.join(' ');
  }

  function run() {
    const base = departureBase();
    if (!opsDay && !dateFrom && !dateTo) {
      populateSelectors(base);
    } else {
      // refresh option lists but keep current selections
      populateSelectors(base);
    }
    readFiltersFromDom();

    const dimmed = applyDimFilters(base);

    // MAIN RESULT: selected ops day only
    const dayRows = opsDay
      ? dimmed.filter(r => inOpsWindow(r, opsDay))
      : [];

    // TREND: from–to ops days (dimension filters still applied)
    const from = dateFrom || opsDay;
    const to = dateTo || opsDay;
    const trendRows = (from && to)
      ? dimmed.filter(r => inOpsRange(r, from, to))
      : dayRows;

    const s = stats(dayRows);
    const owner = (typeof MttFileProcessor !== 'undefined' && MttFileProcessor.getOwnerFilter)
      ? MttFileProcessor.getOwnerFilter() : 'SLU';

    const note = document.getElementById('d490WindowNote');
    if (note) {
      note.innerHTML = '<strong>Window:</strong> ' + escapeHtml(windowLabel(opsDay)) +
        ' · <strong>Basis:</strong> Actual Departure (CHECK OUT) · <strong>Origin:</strong> 490 · <strong>Owner:</strong> ' +
        escapeHtml(owner);
    }

    renderFilterSummary(dayRows.length, trendRows.length);
    renderMetrics(s, windowLabel(opsDay));
    renderCharts(dayRows, trendRows, opsDay);
    renderTable(dayRows);

    const hero = document.getElementById('d490HeroCount');
    if (hero) hero.textContent = String(s.total);
  }

  function onDataReady() {
    opsDay = null;
    dateFrom = null;
    dateTo = null;
    scope = 'ALL';
    tripType = 'ALL';
    regionFilter = 'ALL';
    truckerFilter = 'ALL';
    sizeFilter = 'ALL';
    onTimeFilter = 'ALL';
    run();
  }

  function init() {
    if (wired) return;
    wired = true;
    const ids = ['d490OpsDay', 'd490DateFrom', 'd490DateTo', 'd490Scope', 'd490TripType',
      'd490Region', 'd490Trucker', 'd490Size', 'd490OnTime'];
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('change', () => {
        readFiltersFromDom();
        run();
      });
    });
    const btn = document.getElementById('d490Refresh');
    if (btn) btn.addEventListener('click', () => run());
  }

  return { init, run, onDataReady };
})();
