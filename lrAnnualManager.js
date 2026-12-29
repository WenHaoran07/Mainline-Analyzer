/* ==========================================================================
   MODULE: LOADING RATE — ANNUAL COMPARISON
   Year / month rollup · YoY · quarterly · region/DC · export
   ========================================================================== */
const LrAnnualManager = (() => {
  const TARGET_AVG = 10800;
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

  function exportCsv(monthly, year) {
    if (!monthly.length) {
      alert('No monthly data to export.');
      return;
    }
    const lines = ['Year,Month,Quarter,HitTarget,Trips,Packages,AvgLoadingQty,TotalLoadingQty,VsTarget'];
    monthly.forEach(m => {
      lines.push([
        year,
        m.month,
        m.quarter,
        m.hit ? 'HIT' : 'MISS',
        m.trips,
        Math.round(m.pkgs),
        Math.round(m.avgLt),
        Math.round(m.totalLt),
        Math.round(m.avgLt - TARGET_AVG)
      ].join(','));
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'SLU_LoadingRate_Annual_' + (year || 'export') + '.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  function run() {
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
      exp.addEventListener('click', () => {
        const rows = getRows();
        const monthly = buildMonthlySeries(rows, yearA || (document.getElementById('lrYearA') || {}).value);
        exportCsv(monthly, yearA);
      });
    }
  }

  return { init: init, onFileReady: onFileReady, run: run, switchToTab: switchToTab };
})();
