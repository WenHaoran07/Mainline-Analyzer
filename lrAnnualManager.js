/* ==========================================================================
   MODULE: LOADING RATE — ANNUAL COMPARISON
   Year / month rollup · YoY · quarterly · region/DC · export
   ========================================================================== */
const LrAnnualManager = (() => {
  const TARGET_AVG = 10500;
  let viewMode = 'SLU'; // SLU | REGION | DC
  let yearA = null;
  let yearB = null;
  let chartMonthAvg = null;
  let chartMonthVol = null;
  let chartYoY = null;
  let chartQuarter = null;

  function pad2(n) { return String(n).padStart(2, '0'); }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function toYmd(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v.getTime())) {
      return v.getFullYear() + '-' + pad2(v.getMonth() + 1) + '-' + pad2(v.getDate());
    }
    if (typeof v === 'number' && isFinite(v) && v > 20000 && v < 100000) {
      const ms = Date.UTC(1899, 11, 30) + Math.round(v) * 86400000;
      const d = new Date(ms);
      return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
    }
    const s = String(v).trim();
    if (/^\d+(\.\d+)?$/.test(s)) {
      const n = parseFloat(s);
      if (n > 20000 && n < 100000) {
        const ms = Date.UTC(1899, 11, 30) + Math.round(n) * 86400000;
        const d = new Date(ms);
        return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
      }
    }
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
    return s.length >= 10 ? s.substring(0, 10) : null;
  }

  function monthKey(dateKey) {
    return dateKey ? dateKey.slice(0, 7) : null;
  }

  function yearOf(dateKey) {
    return dateKey ? dateKey.slice(0, 4) : null;
  }

  function monthLabel(ym) {
    const m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
    if (!m) return ym || '—';
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return names[+m[2] - 1] + ' ' + m[1];
  }

  function quarterOf(ym) {
    const m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
    if (!m) return null;
    const q = Math.ceil(+m[2] / 3);
    return m[1] + '-Q' + q;
  }

  const valueLabelPlugin = {
    id: 'lrAnnualValueLabels',
    afterDatasetsDraw(chart) {
      const ctx = chart.ctx;
      ctx.save();
      ctx.font = '600 10px Segoe UI, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      chart.data.datasets.forEach((ds, di) => {
        const meta = chart.getDatasetMeta(di);
        if (meta.hidden) return;
        if (ds.label === 'Target') return;
        meta.data.forEach((el, i) => {
          const raw = ds.data[i];
          if (raw == null || isNaN(raw)) return;
          const pos = el.tooltipPosition ? el.tooltipPosition() : { x: el.x, y: el.y };
          const label = Number(raw).toLocaleString();
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(255,255,255,0.9)';
          ctx.strokeText(label, pos.x, pos.y - 4);
          ctx.fillStyle = '#212121';
          ctx.fillText(label, pos.x, pos.y - 4);
        });
      });
      ctx.restore();
    }
  };

  function normalizeRows(slu, colMap) {
    return (slu || []).map(r => {
      const dateKey = toYmd(r[colMap.date]);
      return {
        dateKey,
        year: yearOf(dateKey),
        month: monthKey(dateKey),
        lt: parseFloat(r[colMap.lt]) || 0,
        pkgs: parseFloat(r[colMap.pkgs]) || 0,
        branch: String(r[colMap.branch] || '').trim() || '(blank)',
        shipRegion: String(r[colMap.shipRegion] || r[colMap.region] || '').trim() || '(blank)',
        route: String(r[colMap.route] || '').trim()
      };
    }).filter(r => r.dateKey && r.year && r.month);
  }

  function stats(list) {
    if (!list || !list.length) return { trips: 0, pkgs: 0, totalLt: 0, avgLt: 0 };
    const trips = list.length;
    const pkgs = list.reduce((s, r) => s + r.pkgs, 0);
    const totalLt = list.reduce((s, r) => s + r.lt, 0);
    return { trips, pkgs, totalLt, avgLt: totalLt / trips };
  }

  function groupBy(list, keyFn) {
    const map = {};
    list.forEach(r => {
      const k = keyFn(r) || '(blank)';
      if (!map[k]) map[k] = [];
      map[k].push(r);
    });
    return map;
  }

  function destroyChart(c) {
    if (c) try { c.destroy(); } catch (e) {}
    return null;
  }

  function getRows() {
    const state = FileProcessor.getState();
    if (!state.storedSlu || !state.storedColMap) return [];
    return normalizeRows(state.storedSlu, state.storedColMap);
  }

  function populateYearSelectors(rows) {
    const years = [...new Set(rows.map(r => r.year).filter(Boolean))].sort();
    const selA = document.getElementById('lrYearA');
    const selB = document.getElementById('lrYearB');
    if (!selA || !selB) return years;
    const opts = years.map(y => '<option value="' + y + '">' + y + '</option>').join('');
    selA.innerHTML = opts;
    selB.innerHTML = '<option value="">— none (single year) —</option>' + opts;
    if (years.length) {
      yearA = years[years.length - 1];
      yearB = years.length >= 2 ? years[years.length - 2] : '';
      selA.value = yearA;
      selB.value = yearB || '';
    }
    return years;
  }

  function buildMonthlySeries(rows, year) {
    const list = rows.filter(r => r.year === year);
    const byM = groupBy(list, r => r.month);
    const months = Object.keys(byM).sort();
    return months.map(m => {
      const s = stats(byM[m]);
      return {
        month: m,
        label: monthLabel(m),
        quarter: quarterOf(m),
        trips: s.trips,
        pkgs: s.pkgs,
        totalLt: s.totalLt,
        avgLt: s.avgLt,
        hit: s.avgLt + 0.5 >= TARGET_AVG
      };
    });
  }

  function buildQuarterSeries(monthly) {
    const map = {};
    monthly.forEach(m => {
      const q = m.quarter;
      if (!map[q]) map[q] = { quarter: q, trips: 0, pkgs: 0, totalLt: 0, months: 0, sumAvg: 0 };
      map[q].trips += m.trips;
      map[q].pkgs += m.pkgs;
      map[q].totalLt += m.totalLt;
      map[q].sumAvg += m.avgLt;
      map[q].months += 1;
    });
    return Object.keys(map).sort().map(q => {
      const x = map[q];
      return {
        quarter: q,
        trips: x.trips,
        pkgs: x.pkgs,
        totalLt: x.totalLt,
        avgLt: x.months ? x.sumAvg / x.months : 0
      };
    });
  }

  function topRoutesForYear(rows, year, n) {
    const list = rows.filter(r => r.year === year && r.route);
    const byR = groupBy(list, r => r.route);
    return Object.keys(byR).map(route => {
      const s = stats(byR[route]);
      return { route, trips: s.trips, totalLt: s.totalLt, avgLt: s.avgLt };
    }).sort((a, b) => a.avgLt - b.avgLt).slice(0, n || 15);
  }

  function entityBreakdown(rows, year) {
    const list = rows.filter(r => r.year === year);
    if (viewMode === 'SLU') {
      return [{ name: 'SLU (All)', stats: stats(list) }];
    }
    const keyFn = viewMode === 'REGION' ? (r => r.shipRegion) : (r => r.branch);
    const map = groupBy(list, keyFn);
    return Object.keys(map).sort().map(name => ({
      name,
      stats: stats(map[name])
    })).sort((a, b) => a.stats.avgLt - b.stats.avgLt);
  }

  function renderKpis(monthly, year, yoyMonthly) {
    const el = document.getElementById('lrAnnualMetrics');
    if (!el) return;
    const yearRows = monthly;
    const allTrips = yearRows.reduce((s, m) => s + m.trips, 0);
    const allPkgs = yearRows.reduce((s, m) => s + m.pkgs, 0);
    const allLt = yearRows.reduce((s, m) => s + m.totalLt, 0);
    const avgAll = allTrips ? allLt / allTrips : 0;
    const hitN = yearRows.filter(m => m.hit).length;
    const missN = yearRows.length - hitN;
    const best = yearRows.length ? yearRows.reduce((a, b) => a.avgLt >= b.avgLt ? a : b) : null;
    const worst = yearRows.length ? yearRows.reduce((a, b) => a.avgLt <= b.avgLt ? a : b) : null;

    let yoyTxt = '—';
    let yoyCls = 'neutral';
    if (yoyMonthly && yoyMonthly.length && yearRows.length) {
      const prevAvg = yoyMonthly.reduce((s, m) => s + m.avgLt, 0) / yoyMonthly.length;
      const curAvg = yearRows.reduce((s, m) => s + m.avgLt, 0) / yearRows.length;
      const d = curAvg - prevAvg;
      yoyTxt = (d > 0 ? '+' : '') + Math.round(d).toLocaleString();
      yoyCls = Math.abs(d) < 0.5 ? 'neutral' : (d > 0 ? 'up' : 'down');
    }

    const fmt = n => Math.round(n).toLocaleString();
    el.innerHTML =
      '<div class="metric"><div class="label">Year</div><div class="value" style="font-size:1.2rem">' + escapeHtml(year || '—') + '</div><div class="diff neutral">selected</div></div>' +
      '<div class="metric"><div class="label">Trips (year)</div><div class="value">' + fmt(allTrips) + '</div><div class="diff neutral">' + yearRows.length + ' mo</div></div>' +
      '<div class="metric"><div class="label">Total Loading Qty</div><div class="value" style="font-size:1.1rem">' + fmt(allLt) + '</div><div class="diff neutral">tickets</div></div>' +
      '<div class="metric"><div class="label">Avg Loading Qty</div><div class="value">' + fmt(avgAll) + '</div><div class="diff neutral">target ' + fmt(TARGET_AVG) + '</div></div>' +
      '<div class="metric"><div class="label">Months hit target</div><div class="value" style="color:#2E7D32">' + hitN + '</div><div class="diff down">miss ' + missN + '</div></div>' +
      '<div class="metric"><div class="label">Best month</div><div class="value" style="font-size:0.95rem">' + (best ? escapeHtml(best.label) : '—') + '</div><div class="diff up">' + (best ? fmt(best.avgLt) : '') + '</div></div>' +
      '<div class="metric highlight-down"><div class="label">Lowest month</div><div class="value" style="font-size:0.95rem">' + (worst ? escapeHtml(worst.label) : '—') + '</div><div class="diff down">' + (worst ? fmt(worst.avgLt) : '') + '</div></div>' +
      '<div class="metric"><div class="label">YoY avg change</div><div class="value" style="font-size:1.1rem">' + yoyTxt + '</div><div class="diff ' + yoyCls + '">vs prior year</div></div>';
  }

  function renderNarrative(monthly, year, yoyMonthly) {
    const el = document.getElementById('lrAnnualNarrative');
    if (!el) return;
    if (!monthly.length) {
      el.innerHTML = '';
      return;
    }
    const allTrips = monthly.reduce((s, m) => s + m.trips, 0);
    const allLt = monthly.reduce((s, m) => s + m.totalLt, 0);
    const avgAll = allTrips ? allLt / allTrips : 0;
    const hitN = monthly.filter(m => m.hit).length;
    const worst = monthly.reduce((a, b) => a.avgLt <= b.avgLt ? a : b);
    const best = monthly.reduce((a, b) => a.avgLt >= b.avgLt ? a : b);
    let html = '<div class="sm-why-box' + (avgAll + 0.5 >= TARGET_AVG ? ' sm-why-ok' : '') + '">';
    html += '<strong>Annual snapshot ' + escapeHtml(year) + ':</strong> ';
    html += monthly.length + ' month(s) · ' + Math.round(allTrips).toLocaleString() + ' trips · avg LT ' + Math.round(avgAll).toLocaleString() + ' (target ' + TARGET_AVG.toLocaleString() + '). ';
    html += hitN + ' month(s) hit target. Best: <strong>' + escapeHtml(best.label) + '</strong> (' + Math.round(best.avgLt).toLocaleString() + '). ';
    html += 'Lowest: <strong>' + escapeHtml(worst.label) + '</strong> (' + Math.round(worst.avgLt).toLocaleString() + ').';
    if (yoyMonthly && yoyMonthly.length) {
      const prevAvg = yoyMonthly.reduce((s, m) => s + m.avgLt, 0) / yoyMonthly.length;
      const d = avgAll - prevAvg;
      html += ' YoY avg LT ' + (d >= 0 ? 'up ' : 'down ') + Math.abs(Math.round(d)).toLocaleString() + '.';
    }
    html += '</div>';
    el.innerHTML = html;
  }

  function renderMonthTable(monthly) {
    const body = document.getElementById('lrAnnualMonthBody');
    if (!body) return;
    if (!monthly.length) {
      body.innerHTML = '<tr><td colspan="8">No months in selected year.</td></tr>';
      return;
    }
    body.innerHTML = monthly.map((m, i) => {
      const status = m.hit
        ? '<span class="sm-status-hit">HIT</span>'
        : '<span class="sm-status-miss">MISS</span>';
      const vsT = m.avgLt - TARGET_AVG;
      const vsCls = vsT < 0 ? 'neg' : (vsT > 0 ? 'pos' : '');
      return '<tr class="' + (m.hit ? '' : 'top-culprit') + '">' +
        '<td class="td-rank">' + (i + 1) + '</td>' +
        '<td><strong>' + escapeHtml(m.label) + '</strong></td>' +
        '<td>' + escapeHtml(m.quarter || '') + '</td>' +
        '<td>' + status + '</td>' +
        '<td style="text-align:right">' + m.trips.toLocaleString() + '</td>' +
        '<td style="text-align:right">' + Math.round(m.avgLt).toLocaleString() + '</td>' +
        '<td style="text-align:right" class="' + vsCls + '">' + (vsT > 0 ? '+' : '') + Math.round(vsT).toLocaleString() + '</td>' +
        '<td style="text-align:right">' + Math.round(m.totalLt).toLocaleString() + '</td>' +
        '</tr>';
    }).join('');
  }

  function renderEntityTable(entities) {
    const body = document.getElementById('lrAnnualEntityBody');
    const col = document.getElementById('lrAnnualEntityCol');
    if (col) {
      col.textContent = viewMode === 'REGION' ? 'Shipping Region' : (viewMode === 'DC' ? 'Departure DC' : 'Scope');
    }
    if (!body) return;
    if (!entities.length) {
      body.innerHTML = '<tr><td colspan="5">No data.</td></tr>';
      return;
    }
    body.innerHTML = entities.map((e, i) => {
      const s = e.stats;
      const vs = s.avgLt - TARGET_AVG;
      return '<tr class="' + (s.avgLt + 0.5 < TARGET_AVG ? 'top-culprit' : '') + '">' +
        '<td class="td-rank">' + (i + 1) + '</td>' +
        '<td><strong>' + escapeHtml(e.name) + '</strong></td>' +
        '<td style="text-align:right">' + s.trips.toLocaleString() + '</td>' +
        '<td style="text-align:right">' + Math.round(s.avgLt).toLocaleString() + '</td>' +
        '<td style="text-align:right" class="' + (vs < 0 ? 'neg' : 'pos') + '">' +
          (vs > 0 ? '+' : '') + Math.round(vs).toLocaleString() + '</td>' +
        '</tr>';
    }).join('');
  }

  function renderTopRoutes(routes) {
    const body = document.getElementById('lrAnnualRouteBody');
    if (!body) return;
    if (!routes.length) {
      body.innerHTML = '<tr><td colspan="5">No routes.</td></tr>';
      return;
    }
    body.innerHTML = routes.map((r, i) =>
      '<tr class="' + (i < 3 ? 'top-culprit' : '') + '">' +
      '<td class="td-rank">' + (i + 1) + '</td>' +
      '<td><strong>' + escapeHtml(r.route) + '</strong></td>' +
      '<td style="text-align:right">' + r.trips.toLocaleString() + '</td>' +
      '<td style="text-align:right">' + Math.round(r.avgLt).toLocaleString() + '</td>' +
      '<td style="text-align:right">' + Math.round(r.totalLt).toLocaleString() + '</td>' +
      '</tr>'
    ).join('');
  }

  function renderCharts(monthly, yoyMonthly, quarters) {
    chartMonthAvg = destroyChart(chartMonthAvg);
    chartMonthVol = destroyChart(chartMonthVol);
    chartYoY = destroyChart(chartYoY);
    chartQuarter = destroyChart(chartQuarter);

    const labels = monthly.map(m => m.label);
    const avgData = monthly.map(m => Math.round(m.avgLt));
    const tripData = monthly.map(m => m.trips);
    const qtyData = monthly.map(m => Math.round(m.totalLt));

    const elAvg = document.getElementById('lrAnnualChartAvg');
    if (elAvg && monthly.length) {
      chartMonthAvg = new Chart(elAvg, {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Avg LT',
              data: avgData,
              borderColor: '#E60012',
              backgroundColor: 'rgba(230,0,18,0.12)',
              fill: true,
              tension: 0.25,
              pointRadius: 5,
              pointBackgroundColor: monthly.map(m => m.hit ? '#2E7D32' : '#E60012')
            },
            {
              label: 'Target',
              data: labels.map(() => TARGET_AVG),
              borderColor: '#1565C0',
              borderDash: [6, 4],
              pointRadius: 0,
              fill: false
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: true, position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } }
          },
          scales: {
            y: {
              beginAtZero: false,
              suggestedMax: Math.max.apply(null, avgData.concat([TARGET_AVG])) * 1.08 + 1,
              ticks: { callback: v => Number(v).toLocaleString() }
            },
            x: { grid: { display: false }, ticks: { maxRotation: 45, font: { size: 10 } } }
          }
        },
        plugins: [valueLabelPlugin]
      });
    }

    const elVol = document.getElementById('lrAnnualChartVol');
    if (elVol && monthly.length) {
      chartMonthVol = new Chart(elVol, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              type: 'bar',
              label: 'Trips',
              data: tripData,
              backgroundColor: '#90A4AE',
              yAxisID: 'yTrips',
              order: 2,
              maxBarThickness: 36
            },
            {
              type: 'line',
              label: 'Total Loading Qty',
              data: qtyData,
              borderColor: '#E60012',
              yAxisID: 'yQty',
              order: 1,
              tension: 0.25,
              pointRadius: 4
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: { legend: { display: true, position: 'bottom', labels: { boxWidth: 12, font: { size: 10 } } } },
          scales: {
            x: { grid: { display: false }, ticks: { maxRotation: 45, font: { size: 10 } } },
            yTrips: {
              type: 'linear', position: 'left', beginAtZero: true,
              title: { display: true, text: 'Trips', font: { size: 10 } },
              ticks: { callback: v => Number(v).toLocaleString() }
            },
            yQty: {
              type: 'linear', position: 'right', beginAtZero: true,
              title: { display: true, text: 'Total LT', font: { size: 10 } },
              grid: { drawOnChartArea: false },
              ticks: { callback: v => Number(v).toLocaleString() }
            }
          }
        },
        plugins: [valueLabelPlugin]
      });
    }

    const elYoy = document.getElementById('lrAnnualChartYoy');
    const yoyCard = document.getElementById('lrAnnualYoyCard');
    if (elYoy && yoyMonthly && yoyMonthly.length && monthly.length) {
      if (yoyCard) yoyCard.classList.remove('hidden');
      const monthNum = m => String(m.month).slice(5, 7);
      const mapA = {};
      yoyMonthly.forEach(m => { mapA[monthNum(m)] = Math.round(m.avgLt); });
      const mapB = {};
      monthly.forEach(m => { mapB[monthNum(m)] = Math.round(m.avgLt); });
      const keys = [...new Set([...Object.keys(mapA), ...Object.keys(mapB)])].sort();
      const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      chartYoY = new Chart(elYoy, {
        type: 'bar',
        data: {
          labels: keys.map(k => names[+k - 1] || k),
          datasets: [
            {
              label: yearB || 'Prior year',
              data: keys.map(k => mapA[k] != null ? mapA[k] : null),
              backgroundColor: '#90CAF9'
            },
            {
              label: yearA || 'Selected year',
              data: keys.map(k => mapB[k] != null ? mapB[k] : null),
              backgroundColor: '#E60012'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } } },
          scales: {
            y: { beginAtZero: false, ticks: { callback: v => Number(v).toLocaleString() } },
            x: { grid: { display: false } }
          }
        },
        plugins: [valueLabelPlugin]
      });
    } else if (yoyCard) {
      yoyCard.classList.add('hidden');
    }

    const elQ = document.getElementById('lrAnnualChartQuarter');
    if (elQ && quarters.length) {
      chartQuarter = new Chart(elQ, {
        type: 'bar',
        data: {
          labels: quarters.map(q => q.quarter),
          datasets: [
            {
              label: 'Avg LT',
              data: quarters.map(q => Math.round(q.avgLt)),
              backgroundColor: quarters.map(q => q.avgLt + 0.5 >= TARGET_AVG ? '#2E7D32' : '#E60012')
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: {
              beginAtZero: false,
              suggestedMax: Math.max.apply(null, quarters.map(q => q.avgLt).concat([TARGET_AVG])) * 1.08 + 1,
              ticks: { callback: v => Number(v).toLocaleString() }
            },
            x: { grid: { display: false } }
          }
        },
        plugins: [valueLabelPlugin]
      });
    }
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function ensureExcelJS() {
    if (typeof ExcelJS !== 'undefined') return;
    await loadScript('https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js');
  }

  function xlsFill(argb) {
    return { type: 'pattern', pattern: 'solid', fgColor: { argb: argb } };
  }
  function xlsFont(opts) {
    return Object.assign({ name: 'Calibri', size: 10, color: { argb: 'FF212121' } }, opts || {});
  }
  function xlsBorder() {
    const s = { style: 'thin', color: { argb: 'FFBDBDBD' } };
    return { top: s, left: s, bottom: s, right: s };
  }

  function styleTitle(ws, row, colCount, text) {
    ws.mergeCells(row, 1, row, colCount);
    const cell = ws.getCell(row, 1);
    cell.value = text;
    cell.font = xlsFont({ bold: true, size: 14, color: { argb: 'FFFFFFFF' } });
    cell.fill = xlsFill('FFC00000');
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(row).height = 26;
  }

  function styleHeader(ws, row, values) {
    values.forEach(function (v, i) {
      const cell = ws.getCell(row, i + 1);
      cell.value = v;
      cell.font = xlsFont({ bold: true, size: 10, color: { argb: 'FFFFFFFF' } });
      cell.fill = xlsFill('FFC00000');
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = xlsBorder();
    });
    ws.getRow(row).height = 22;
  }

  function setNum(cell, n, fmt) {
    if (n == null || isNaN(n)) {
      cell.value = '—';
      cell.alignment = { horizontal: 'center' };
      return;
    }
    cell.value = Math.round(n);
    cell.numFmt = fmt || '#,##0';
    cell.alignment = { horizontal: 'right' };
  }

  function renderOffscreenChart(cfg) {
    return new Promise(function (resolve) {
      if (typeof Chart === 'undefined') { resolve(null); return; }
      const canvas = document.createElement('canvas');
      canvas.width = cfg.width || 920;
      canvas.height = cfg.height || 360;
      canvas.style.cssText = 'position:fixed;left:-9999px;top:0;';
      document.body.appendChild(canvas);
      const chart = new Chart(canvas.getContext('2d'), {
        type: cfg.type || 'line',
        data: cfg.data,
        options: Object.assign({
          responsive: false,
          animation: false,
          plugins: {
            title: {
              display: true,
              text: cfg.title || '',
              font: { size: 15, weight: 'bold' },
              color: '#C00000'
            },
            legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } }
          },
          scales: cfg.scales || {}
        }, cfg.options || {})
      });
      setTimeout(function () {
        try {
          const url = canvas.toDataURL('image/png');
          chart.destroy();
          document.body.removeChild(canvas);
          resolve(url);
        } catch (e) {
          try { chart.destroy(); } catch (_) {}
          try { document.body.removeChild(canvas); } catch (_) {}
          resolve(null);
        }
      }, 120);
    });
  }

  async function exportExcel() {
    const rows = getRows();
    const selA = document.getElementById('lrYearA');
    const selB = document.getElementById('lrYearB');
    const year = (selA && selA.value) || yearA;
    const yB = (selB && selB.value) || yearB || '';
    const monthly = buildMonthlySeries(rows, year);
    if (!monthly.length) {
      alert('No monthly data to export. Run Annual first.');
      return;
    }
    const yoyMonthly = yB ? buildMonthlySeries(rows, yB) : [];
    const quarters = buildQuarterSeries(monthly);
    const entities = entityBreakdown(rows, year);
    const topRoutes = topRoutesForYear(rows, year, 20);

    const btn = document.getElementById('btnLrAnnualExport');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Exporting…';
    }

    try {
      await ensureExcelJS();
      const wb = new ExcelJS.Workbook();
      wb.creator = 'SLU Loading Rate Analyzer';
      wb.created = new Date();

      const wsSum = wb.addWorksheet('Summary', { views: [{ showGridLines: false }] });
      wsSum.columns = [{ width: 28 }, { width: 22 }, { width: 16 }, { width: 16 }, { width: 16 }];
      styleTitle(wsSum, 1, 5, 'SLU Loading Rate — Annual Report ' + year);
      wsSum.getCell(2, 1).value = 'Generated';
      wsSum.getCell(2, 2).value = new Date().toLocaleString();
      wsSum.getCell(3, 1).value = 'Target Avg LT';
      wsSum.getCell(3, 2).value = TARGET_AVG;
      wsSum.getCell(3, 2).numFmt = '#,##0';
      if (yB) {
        wsSum.getCell(4, 1).value = 'Compare year';
        wsSum.getCell(4, 2).value = yB;
      }
      const files = (FileProcessor.getState().storedFileNames || []);
      if (files.length) {
        wsSum.getCell(5, 1).value = 'Source files';
        wsSum.getCell(5, 2).value = files.join(', ');
      }

      const allTrips = monthly.reduce((s, m) => s + m.trips, 0);
      const allPkgs = monthly.reduce((s, m) => s + m.pkgs, 0);
      const allLt = monthly.reduce((s, m) => s + m.totalLt, 0);
      const avgAll = allTrips ? allLt / allTrips : 0;
      const hitN = monthly.filter(m => m.hit).length;
      const best = monthly.reduce((a, b) => a.avgLt >= b.avgLt ? a : b);
      const worst = monthly.reduce((a, b) => a.avgLt <= b.avgLt ? a : b);

      styleHeader(wsSum, 7, ['KPI', 'Value', '', '', '']);
      const kpis = [
        ['Year', year],
        ['Months in data', monthly.length],
        ['Total trips', allTrips],
        ['Total packages', Math.round(allPkgs)],
        ['Total loading qty', Math.round(allLt)],
        ['Average loading qty', Math.round(avgAll)],
        ['Months hit target', hitN],
        ['Months missed target', monthly.length - hitN],
        ['Best month', best.label + ' (' + Math.round(best.avgLt).toLocaleString() + ')'],
        ['Lowest month', worst.label + ' (' + Math.round(worst.avgLt).toLocaleString() + ')']
      ];
      kpis.forEach(function (row, i) {
        const r = 8 + i;
        wsSum.getCell(r, 1).value = row[0];
        wsSum.getCell(r, 1).font = xlsFont({ bold: true });
        wsSum.getCell(r, 1).border = xlsBorder();
        const cell = wsSum.getCell(r, 2);
        if (typeof row[1] === 'number') setNum(cell, row[1]);
        else cell.value = row[1];
        cell.border = xlsBorder();
        if (i % 2 === 1) {
          wsSum.getCell(r, 1).fill = xlsFill('FFFFF5F5');
          cell.fill = xlsFill('FFFFF5F5');
        }
      });

      const wsM = wb.addWorksheet('Monthly', { views: [{ state: 'frozen', ySplit: 2, showGridLines: false }] });
      wsM.columns = [
        { width: 6 }, { width: 14 }, { width: 12 }, { width: 10 },
        { width: 12 }, { width: 14 }, { width: 12 }, { width: 16 }, { width: 12 }
      ];
      styleTitle(wsM, 1, 9, 'Monthly Breakdown — ' + year);
      styleHeader(wsM, 2, ['#', 'Month', 'Quarter', 'Target', 'Trips', 'Packages', 'Avg LT', 'Total LT', 'vs Target']);
      monthly.forEach(function (m, i) {
        const r = 3 + i;
        wsM.getCell(r, 1).value = i + 1;
        wsM.getCell(r, 1).alignment = { horizontal: 'center' };
        wsM.getCell(r, 2).value = m.label;
        wsM.getCell(r, 3).value = m.quarter;
        wsM.getCell(r, 3).alignment = { horizontal: 'center' };
        const hitCell = wsM.getCell(r, 4);
        hitCell.value = m.hit ? 'HIT' : 'MISS';
        hitCell.alignment = { horizontal: 'center' };
        hitCell.font = xlsFont({ bold: true, color: { argb: m.hit ? 'FF006100' : 'FF9C0006' } });
        hitCell.fill = xlsFill(m.hit ? 'FFC6EFCE' : 'FFFFC7CE');
        setNum(wsM.getCell(r, 5), m.trips);
        setNum(wsM.getCell(r, 6), m.pkgs);
        setNum(wsM.getCell(r, 7), m.avgLt);
        setNum(wsM.getCell(r, 8), m.totalLt);
        const vs = Math.round(m.avgLt - TARGET_AVG);
        const vsCell = wsM.getCell(r, 9);
        vsCell.value = vs;
        vsCell.numFmt = '+#,##0;-#,##0;0';
        vsCell.font = xlsFont({ bold: true, color: { argb: vs < 0 ? 'FFC62828' : 'FF2E7D32' } });
        for (let c = 1; c <= 9; c++) {
          wsM.getCell(r, c).border = xlsBorder();
          if (!m.hit && c !== 4) wsM.getCell(r, c).fill = xlsFill('FFFFEBEE');
        }
      });

      const wsQ = wb.addWorksheet('Quarterly', { views: [{ showGridLines: false }] });
      wsQ.columns = [{ width: 12 }, { width: 12 }, { width: 14 }, { width: 12 }, { width: 16 }];
      styleTitle(wsQ, 1, 5, 'Quarterly Summary — ' + year);
      styleHeader(wsQ, 2, ['Quarter', 'Trips', 'Packages', 'Avg LT', 'Total LT']);
      quarters.forEach(function (q, i) {
        const r = 3 + i;
        wsQ.getCell(r, 1).value = q.quarter;
        setNum(wsQ.getCell(r, 2), q.trips);
        setNum(wsQ.getCell(r, 3), q.pkgs);
        setNum(wsQ.getCell(r, 4), q.avgLt);
        setNum(wsQ.getCell(r, 5), q.totalLt);
        const hit = q.avgLt + 0.5 >= TARGET_AVG;
        for (let c = 1; c <= 5; c++) {
          wsQ.getCell(r, c).border = xlsBorder();
          wsQ.getCell(r, c).fill = xlsFill(hit ? 'FFE8F5E9' : 'FFFFEBEE');
        }
      });

      const wsE = wb.addWorksheet('By Scope', { views: [{ showGridLines: false }] });
      wsE.columns = [{ width: 6 }, { width: 28 }, { width: 12 }, { width: 12 }, { width: 12 }];
      styleTitle(wsE, 1, 5, 'Scope Breakdown — ' + year + ' (' + viewMode + ')');
      styleHeader(wsE, 2, ['#', 'Scope', 'Trips', 'Avg LT', 'vs Target']);
      entities.forEach(function (e, i) {
        const r = 3 + i;
        const s = e.stats;
        wsE.getCell(r, 1).value = i + 1;
        wsE.getCell(r, 2).value = e.name;
        setNum(wsE.getCell(r, 3), s.trips);
        setNum(wsE.getCell(r, 4), s.avgLt);
        const vs = Math.round(s.avgLt - TARGET_AVG);
        const vsCell = wsE.getCell(r, 5);
        vsCell.value = vs;
        vsCell.numFmt = '+#,##0;-#,##0;0';
        vsCell.font = xlsFont({ bold: true, color: { argb: vs < 0 ? 'FFC62828' : 'FF2E7D32' } });
        for (let c = 1; c <= 5; c++) wsE.getCell(r, c).border = xlsBorder();
      });

      const wsR = wb.addWorksheet('Lowest Routes', { views: [{ showGridLines: false }] });
      wsR.columns = [{ width: 6 }, { width: 18 }, { width: 12 }, { width: 12 }, { width: 16 }];
      styleTitle(wsR, 1, 5, 'Lowest Average Loading Qty Routes — ' + year);
      styleHeader(wsR, 2, ['#', 'Route', 'Trips', 'Avg LT', 'Total LT']);
      topRoutes.forEach(function (rt, i) {
        const r = 3 + i;
        wsR.getCell(r, 1).value = i + 1;
        wsR.getCell(r, 2).value = rt.route;
        setNum(wsR.getCell(r, 3), rt.trips);
        setNum(wsR.getCell(r, 4), rt.avgLt);
        setNum(wsR.getCell(r, 5), rt.totalLt);
        for (let c = 1; c <= 5; c++) {
          wsR.getCell(r, c).border = xlsBorder();
          if (i < 5) wsR.getCell(r, c).fill = xlsFill('FFFFEBEE');
        }
      });

      const wsC = wb.addWorksheet('Charts', { views: [{ showGridLines: false }] });
      styleTitle(wsC, 1, 8, 'Annual Charts — ' + year);
      wsC.getCell(2, 1).value = 'Embedded charts for the annual report (Avg LT, Volume, Quarterly).';
      wsC.getCell(2, 1).font = xlsFont({ size: 9, color: { argb: 'FF757575' } });

      const labels = monthly.map(m => m.label);
      const avgData = monthly.map(m => Math.round(m.avgLt));
      const tripData = monthly.map(m => m.trips);
      const qtyData = monthly.map(m => Math.round(m.totalLt));

      const avgUrl = await renderOffscreenChart({
        type: 'line',
        title: 'Monthly Avg Loading Qty vs Target ' + TARGET_AVG.toLocaleString(),
        width: 960,
        height: 380,
        data: {
          labels: labels,
          datasets: [
            {
              label: 'Avg LT',
              data: avgData,
              borderColor: '#E60012',
              backgroundColor: 'rgba(230,0,18,0.12)',
              fill: true,
              tension: 0.25,
              pointRadius: 4,
              pointBackgroundColor: monthly.map(m => m.hit ? '#2E7D32' : '#E60012')
            },
            {
              label: 'Target',
              data: labels.map(function () { return TARGET_AVG; }),
              borderColor: '#1565C0',
              borderDash: [6, 4],
              pointRadius: 0,
              fill: false
            }
          ]
        },
        scales: {
          y: { beginAtZero: false, ticks: { callback: function (v) { return Number(v).toLocaleString(); } } },
          x: { grid: { display: false } }
        }
      });

      const volUrl = await renderOffscreenChart({
        type: 'bar',
        title: 'Monthly Trips & Total Loading Qty',
        width: 960,
        height: 380,
        data: {
          labels: labels,
          datasets: [
            {
              type: 'bar',
              label: 'Trips',
              data: tripData,
              backgroundColor: '#90A4AE',
              yAxisID: 'yTrips',
              order: 2
            },
            {
              type: 'line',
              label: 'Total Loading Qty',
              data: qtyData,
              borderColor: '#E60012',
              yAxisID: 'yQty',
              tension: 0.25,
              pointRadius: 3,
              order: 1
            }
          ]
        },
        options: {
          plugins: {
            title: {
              display: true,
              text: 'Monthly Trips & Total Loading Qty',
              font: { size: 15, weight: 'bold' },
              color: '#C00000'
            },
            legend: { position: 'bottom' }
          }
        },
        scales: {
          yTrips: {
            type: 'linear', position: 'left', beginAtZero: true,
            title: { display: true, text: 'Trips' },
            ticks: { callback: function (v) { return Number(v).toLocaleString(); } }
          },
          yQty: {
            type: 'linear', position: 'right', beginAtZero: true,
            title: { display: true, text: 'Total LT' },
            grid: { drawOnChartArea: false },
            ticks: { callback: function (v) { return Number(v).toLocaleString(); } }
          },
          x: { grid: { display: false } }
        }
      });

      const qUrl = await renderOffscreenChart({
        type: 'bar',
        title: 'Quarterly Avg Loading Qty',
        width: 720,
        height: 320,
        data: {
          labels: quarters.map(q => q.quarter),
          datasets: [{
            label: 'Avg LT',
            data: quarters.map(q => Math.round(q.avgLt)),
            backgroundColor: quarters.map(q => q.avgLt + 0.5 >= TARGET_AVG ? '#2E7D32' : '#E60012')
          }]
        },
        scales: {
          y: { beginAtZero: false, ticks: { callback: function (v) { return Number(v).toLocaleString(); } } },
          x: { grid: { display: false } }
        }
      });

      let imgRow = 4;
      function addChartImage(dataUrl, row, widthPt, heightPt) {
        if (!dataUrl) return row;
        const base64 = dataUrl.split(',')[1];
        const imageId = wb.addImage({ base64: base64, extension: 'png' });
        wsC.addImage(imageId, {
          tl: { col: 0, row: row - 1 },
          ext: { width: widthPt, height: heightPt }
        });
        return row + Math.ceil(heightPt / 18) + 2;
      }
      imgRow = addChartImage(avgUrl, imgRow, 720, 300);
      imgRow = addChartImage(volUrl, imgRow, 720, 300);
      addChartImage(qUrl, imgRow, 540, 250);

      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const a = document.createElement('a');
      const url = URL.createObjectURL(blob);
      a.href = url;
      a.download = 'SLU_LoadingRate_Annual_' + (year || 'export') + '.xlsx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert('Export failed: ' + (err && err.message ? err.message : err));
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Export Excel';
      }
    }
  }

  function run
() {
    const rows = getRows();
    if (!rows.length) {
      const body = document.getElementById('lrAnnualMonthBody');
      if (body) body.innerHTML = '<tr><td colspan="8">Upload one or more Mainline files first.</td></tr>';
      return;
    }
    const selA = document.getElementById('lrYearA');
    const selB = document.getElementById('lrYearB');
    yearA = selA ? selA.value : yearA;
    yearB = selB ? selB.value : yearB;

    const monthly = buildMonthlySeries(rows, yearA);
    const yoyMonthly = yearB ? buildMonthlySeries(rows, yearB) : [];
    const quarters = buildQuarterSeries(monthly);
    const entities = entityBreakdown(rows, yearA);
    const topRoutes = topRoutesForYear(rows, yearA, 15);

    const info = document.getElementById('lrAnnualInfo');
    if (info) {
      const files = (FileProcessor.getState().storedFileNames || []).length;
      info.innerHTML = '<span class="badge">' + escapeHtml(yearA || '—') + '</span>' +
        (yearB ? ' vs <span class="badge">' + escapeHtml(yearB) + '</span>' : '') +
        ' · Target <strong>' + TARGET_AVG.toLocaleString() + '</strong>' +
        (files ? ' · ' + files + ' file(s)' : '');
    }

    renderKpis(monthly, yearA, yoyMonthly);
    renderNarrative(monthly, yearA, yoyMonthly);
    renderMonthTable(monthly);
    renderEntityTable(entities);
    renderTopRoutes(topRoutes);
    renderCharts(monthly, yoyMonthly, quarters);
  }

  function onFileReady() {
    const rows = getRows();
    if (!rows.length) return;
    populateYearSelectors(rows);
  }

  function hideOthers() {
    ['lrDayPanel', 'lrWeeklyPanel', 'lrSummaryPanel', 'lrRoutePanel', 'lrTopDragPanel', 'lrMissTargetPanel'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.classList.add('hidden');
    });
  }

  function switchToTab() {
    hideOthers();
    const panel = document.getElementById('lrAnnualPanel');
    if (panel) panel.classList.remove('hidden');
    document.querySelectorAll('.lr-main-tab').forEach(function (b) { b.classList.remove('active'); });
    const btn = document.getElementById('tabLrAnnual');
    if (btn) btn.classList.add('active');
    onFileReady();
    setTimeout(function () { run(); }, 0);
  }

  function init() {
    const btn = document.getElementById('tabLrAnnual');
    if (btn) btn.addEventListener('click', switchToTab);

    const runBtn = document.getElementById('btnLrAnnualRun');
    if (runBtn) runBtn.addEventListener('click', run);

    document.querySelectorAll('[data-lr-annual-view]').forEach(b => {
      b.addEventListener('click', () => {
        viewMode = b.getAttribute('data-lr-annual-view') || 'SLU';
        document.querySelectorAll('[data-lr-annual-view]').forEach(x => x.classList.toggle('active', x === b));
        run();
      });
    });

    const exp = document.getElementById('btnLrAnnualExport');
    if (exp) {
      exp.addEventListener('click', function () { exportExcel(); });
    }
  }

  return { init: init, onFileReady: onFileReady, run: run, switchToTab: switchToTab };
})();
