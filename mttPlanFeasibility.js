/* ==========================================================================
   MODULE: MTT PLAN FEASIBILITY
   Average Actual Travel Time vs Plan Travel Time by route
   Filters: route search · on-time · scope · week / month
   Highlights most problematic (over-plan) routes
   ========================================================================== */
const MttPlanFeasibility = (() => {
  let periodMode = 'all'; // all | week | month
  let scope = 'ALL';
  let onTimeFilter = 'ALL';
  let searchRoute = '';
  let sortMode = 'overrun-desc';
  let tripTypeFilter = 'ALL'; // ALL | DIRECT | MULTI | BACKLOAD
  let selectedWeek = null;
  let selectedMonth = null;
  let selectedTruckers = null; // null = all, Set of names = filter
  let chartTop = null;
  let chartScatter = null;
  let chartTdDaily = null;
  let chartTdWeekly = null;
  let chartTdExpand = null;
  let lastTdDaily = [];
  let lastTdWeekly = [];
  let lastTdTruckerName = null;
  let lastRows = [];
  let lastAgg = [];
  let lastPlanAgg = [];
  let selectedDetailTrucker = null;

  function pad2(n) { return String(n).padStart(2, '0'); }

  function weekKey(dk) {
    if (typeof MttUtils !== 'undefined' && MttUtils.weekKey) return MttUtils.weekKey(dk);
    if (!dk) return null;
    const [y, m, d] = String(dk).split('-').map(Number);
    if (!y || !m || !d) return null;
    const dt = new Date(Date.UTC(y, m - 1, d));
    const day = dt.getUTCDay() || 7;
    dt.setUTCDate(dt.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((dt - yearStart) / 86400000) + 1) / 7);
    return dt.getUTCFullYear() + '-W' + pad2(weekNo);
  }
  function monthKey(dk) {
    return dk ? String(dk).slice(0, 7) : null;
  }

  function getAllRows() {
    if (typeof MttFileProcessor === 'undefined') return [];
    const st = MttFileProcessor.getState();
    return (st.storedRows || []).slice();
  }

  function normText(v) {
    return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toUpperCase();
  }

  function isMultiDropRoute(route) {
    const s = normText(route);
    if (!s || s === '(BLANK)' || s === 'BLANK') return false;
    if (s.indexOf('TWO DROP') >= 0 || s.indexOf('2 DROP') >= 0 || s.indexOf('TWODROP') >= 0) return true;
    const parts = s.split(/[-–—_/,;|\s]+/).map(function (x) {
      return x.replace(/\.0$/, '').trim();
    }).filter(Boolean);
    return parts.length >= 3;
  }

  function isBackloadRow(r) {
    return [r && r.region, r && r.route, r && r.dcIntended].some(function (v) {
      const u = normText(v);
      return u.indexOf('BACKLOAD') >= 0 || u.indexOf('BACK LOAD') >= 0;
    });
  }

  function isTwoDropsRow(r) {
    const reg = normText(r && r.region);
    if (reg === 'TWO DROPS' || reg.indexOf('TWO DROP') >= 0 || reg.indexOf('2 DROP') >= 0) return true;
    return isMultiDropRoute(r && r.route);
  }

  function tripTypeOf(r) {
    if (isBackloadRow(r)) return 'BACKLOAD';
    if (isTwoDropsRow(r)) return 'MULTI';
    return 'DIRECT';
  }

  function tripTypeLabel(t) {
    if (t === 'DIRECT') return 'Direct';
    if (t === 'MULTI') return 'Two drops';
    if (t === 'BACKLOAD') return 'Backload';
    return t || '—';
  }

  function filteredBase() {
    let rows = getAllRows();
    if (scope === 'LUZON') rows = rows.filter(r => r.routeType === 'LUZON');
    else if (scope === 'VISMIN') rows = rows.filter(r => r.routeType === 'VISMIN');

    if (onTimeFilter === 'YES') rows = rows.filter(r => r.onTime === 'YES');
    else if (onTimeFilter === 'NO') rows = rows.filter(r => r.onTime === 'NO');

    if (tripTypeFilter === 'DIRECT' || tripTypeFilter === 'MULTI' || tripTypeFilter === 'BACKLOAD') {
      rows = rows.filter(r => tripTypeOf(r) === tripTypeFilter);
    }

    if (periodMode === 'week' && selectedWeek) {
      rows = rows.filter(r => weekKey(r.dateKey) === selectedWeek);
    } else if (periodMode === 'month' && selectedMonth) {
      rows = rows.filter(r => monthKey(r.dateKey) === selectedMonth);
    }

    if (selectedTruckers && selectedTruckers.size) {
      rows = rows.filter(r => selectedTruckers.has(String(r.trucker || '').trim() || '(blank)'));
    }

    const q = String(searchRoute || '').trim().toLowerCase();
    if (q) {
      rows = rows.filter(r =>
        String(r.route || '').toLowerCase().includes(q) ||
        String(r.region || '').toLowerCase().includes(q) ||
        String(r.dcIntended || '').toLowerCase().includes(q) ||
        String(r.trucker || '').toLowerCase().includes(q)
      );
    }
    return rows;
  }

  function listTruckers(rows) {
    return [...new Set((rows || []).map(r => String(r.trucker || '').trim() || '(blank)'))]
      .filter(Boolean)
      .sort(function (a, b) { return a.localeCompare(b); });
  }

  function getSelectedTruckerSet() {
    const list = document.getElementById('pfTruckerList');
    if (!list) return null;
    const boxes = [...list.querySelectorAll('input[type=checkbox]')];
    if (!boxes.length) return null;
    const checked = boxes.filter(b => b.checked).map(b => b.value);
    if (!checked.length || checked.length === boxes.length) return null; // all
    return new Set(checked);
  }

  function updateTruckerToggleLabel() {
    const toggle = document.getElementById('pfTruckerToggle');
    const list = document.getElementById('pfTruckerList');
    if (!toggle || !list) return;
    const boxes = [...list.querySelectorAll('input[type=checkbox]')];
    const n = boxes.filter(b => b.checked).length;
    const total = boxes.length;
    if (!total || n === total) toggle.textContent = 'All truckers ▾';
    else if (n === 0) toggle.textContent = 'None selected ▾';
    else if (n === 1) toggle.textContent = (boxes.find(b => b.checked).value) + ' ▾';
    else toggle.textContent = n + ' truckers selected ▾';
  }

  function fillTruckerList() {
    const list = document.getElementById('pfTruckerList');
    if (!list) return;
    const names = listTruckers(getAllRows());
    const prev = getSelectedTruckerSet();
    list.innerHTML = names.map(function (n) {
      const checked = !prev || prev.has(n) ? ' checked' : '';
      return '<label class="wm-dd-item"><input type="checkbox" value="' +
        String(n).replace(/"/g, '&quot;') + '"' + checked + '> ' +
        String(n).replace(/</g, '&lt;') + '</label>';
    }).join('');
    // if nothing was previous filter, all checked
    if (!prev) {
      list.querySelectorAll('input[type=checkbox]').forEach(c => { c.checked = true; });
    }
    list.querySelectorAll('input[type=checkbox]').forEach(c => {
      c.addEventListener('change', function () {
        selectedTruckers = getSelectedTruckerSet();
        updateTruckerToggleLabel();
      });
    });
    updateTruckerToggleLabel();
  }

  function aggregateByRoute(rows) {
    const map = {};
    rows.forEach(r => {
      const route = (r.route || '(blank)').trim() || '(blank)';
      const trucker = String(r.trucker || '').trim() || '(blank)';
      const key = route + '\t' + trucker;
      if (!map[key]) {
        map[key] = {
          route: route,
          trucker: trucker,
          region: r.region || '(blank)',
          type: r.routeType || 'OTHER',
          tripTypeCounts: {},
          trips: 0,
          onTime: 0,
          late: 0,
          sumActual: 0,
          sumPlan: 0,
          overPlan: 0,
          underPlan: 0,
          sumOverrun: 0
        };
      }
      const a = map[key];
      const actual = Number(r.actualTT) || 0;
      const plan = Number(r.planTT) || 0;
      a.trips += 1;
      const _tt = tripTypeOf(r);
      a.tripTypeCounts[_tt] = (a.tripTypeCounts[_tt] || 0) + 1;
      if (r.onTime === 'YES') a.onTime += 1;
      else if (r.onTime === 'NO') a.late += 1;
      a.sumActual += actual;
      a.sumPlan += plan;
      if (plan > 0 && actual > plan) {
        a.overPlan += 1;
        a.sumOverrun += (actual - plan);
      } else if (plan > 0 && actual <= plan) {
        a.underPlan += 1;
      }
      if (a.region === '(blank)' && r.region) a.region = r.region;
    });

    return Object.values(map).map(a => {
      const avgActual = a.trips ? a.sumActual / a.trips : 0;
      const avgPlan = a.trips ? a.sumPlan / a.trips : 0;
      const avgDiff = avgActual - avgPlan;
      const pctOver = a.trips ? a.overPlan / a.trips : 0;
      const lateRate = a.trips ? a.late / a.trips : 0;
      const avgOverrunWhenLate = a.overPlan ? a.sumOverrun / a.overPlan : 0;
      // Feasibility score: lower is worse (more over plan)
      const feasible = avgPlan > 0 ? avgActual / avgPlan : null;
      let tripType = 'DIRECT';
      let best = -1;
      Object.keys(a.tripTypeCounts || {}).forEach(function (k) {
        if ((a.tripTypeCounts[k] || 0) > best) { best = a.tripTypeCounts[k]; tripType = k; }
      });
      return {
        route: a.route,
        trucker: a.trucker || '(blank)',
        region: a.region,
        type: a.type,
        tripType: tripType,
        trips: a.trips,
        onTime: a.onTime,
        late: a.late,
        lateRate,
        avgActual,
        avgPlan,
        avgDiff,
        pctOver,
        overPlan: a.overPlan,
        underPlan: a.underPlan,
        avgOverrunWhenLate,
        feasible,
        problemScore: (pctOver * 100) + Math.max(0, avgDiff) * 0.5 + (lateRate * 20)
      };
    });
  }


  function modeValue(arr) {
    if (!arr || !arr.length) return null;
    const counts = {};
    arr.forEach(function (v) {
      const k = String(+(Number(v).toFixed(6)));
      counts[k] = (counts[k] || 0) + 1;
    });
    let bestK = null, bestN = -1;
    Object.keys(counts).forEach(function (k) {
      if (counts[k] > bestN) { bestN = counts[k]; bestK = k; }
    });
    return bestK == null ? null : Number(bestK);
  }

  function aggregatePlanByRoute(rows) {
    const map = {};
    rows.forEach(function (r) {
      const route = (r.route || '(blank)').trim() || '(blank)';
      const trucker = String(r.trucker || '').trim() || '(blank)';
      const key = route + '\t' + trucker;
      if (!map[key]) {
        map[key] = {
          route: route,
          trucker: trucker,
          region: r.region || '(blank)',
          type: r.routeType || 'OTHER',
          tripTypeCounts: {},
          plans: [],
          trips: 0
        };
      }
      const a = map[key];
      a.trips += 1;
      const plan = Number(r.planTT);
      if (!isNaN(plan) && plan > 0) a.plans.push(plan);
      const tt = tripTypeOf(r);
      a.tripTypeCounts[tt] = (a.tripTypeCounts[tt] || 0) + 1;
      if (a.region === '(blank)' && r.region) a.region = r.region;
    });
    return Object.values(map).map(function (a) {
      const plans = a.plans.slice().sort(function (x, y) { return x - y; });
      let tripType = 'DIRECT', best = -1;
      Object.keys(a.tripTypeCounts || {}).forEach(function (k) {
        if ((a.tripTypeCounts[k] || 0) > best) { best = a.tripTypeCounts[k]; tripType = k; }
      });
      const distinct = new Set(plans.map(function (v) { return +(v.toFixed(6)); }));
      return {
        route: a.route,
        trucker: a.trucker || '(blank)',
        region: a.region,
        type: a.type,
        tripType: tripType,
        trips: a.trips,
        minPlan: plans.length ? plans[0] : null,
        maxPlan: plans.length ? plans[plans.length - 1] : null,
        avgPlan: plans.length ? plans.reduce(function (s, v) { return s + v; }, 0) / plans.length : null,
        modePlan: modeValue(plans),
        distinctPlans: distinct.size
      };
    }).sort(function (a, b) {
      const tr = String(a.trucker || '').localeCompare(String(b.trucker || ''));
      return tr || a.route.localeCompare(b.route);
    });
  }

  function sortRows(list) {
    const arr = list.slice();
    switch (sortMode) {
      case 'overrun-asc':
        arr.sort((a, b) => a.avgDiff - b.avgDiff);
        break;
      case 'pct-desc':
        arr.sort((a, b) => b.pctOver - a.pctOver || b.avgDiff - a.avgDiff);
        break;
      case 'late-desc':
        arr.sort((a, b) => b.lateRate - a.lateRate || b.avgDiff - a.avgDiff);
        break;
      case 'trips-desc':
        arr.sort((a, b) => b.trips - a.trips);
        break;
      case 'route-asc':
        arr.sort((a, b) => a.route.localeCompare(b.route) || String(a.trucker || '').localeCompare(String(b.trucker || '')));
        break;
      case 'trucker-asc':
        arr.sort((a, b) => String(a.trucker || '').localeCompare(String(b.trucker || '')) || a.route.localeCompare(b.route));
        break;
      case 'overrun-desc':
      default:
        arr.sort((a, b) => b.problemScore - a.problemScore);
        break;
    }
    return arr;
  }

  function populatePeriodSelectors(allRows) {
    const weeks = [...new Set(allRows.map(r => weekKey(r.dateKey)).filter(Boolean))].sort();
    const months = [...new Set(allRows.map(r => monthKey(r.dateKey)).filter(Boolean))].sort();
    const selW = document.getElementById('pfWeek');
    const selM = document.getElementById('pfMonth');
    if (selW) {
      const prev = selectedWeek || selW.value;
      selW.innerHTML = weeks.map(w => `<option value="${w}">${w}</option>`).join('');
      if (prev && weeks.includes(prev)) selectedWeek = prev;
      else selectedWeek = weeks.length ? weeks[weeks.length - 1] : null;
      if (selectedWeek) selW.value = selectedWeek;
    }
    if (selM) {
      const prev = selectedMonth || selM.value;
      selM.innerHTML = months.map(m => `<option value="${m}">${m}</option>`).join('');
      if (prev && months.includes(prev)) selectedMonth = prev;
      else selectedMonth = months.length ? months[months.length - 1] : null;
      if (selectedMonth) selM.value = selectedMonth;
    }
  }

  /** Format minutes (number) as H:MM:SS */
  /** Decimal hours → H:MM:SS (Excel plan/actual TT is in hours) */
  function fmtHms(hours) {
    if (hours == null || hours === '' || isNaN(Number(hours))) return '—';
    const totalSec = Math.max(0, Math.round(Math.abs(Number(hours)) * 3600));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }
  function fmtHmsSigned(mins) {
    if (mins == null || isNaN(mins)) return '—';
    const sign = mins > 0.0005 ? '+' : (mins < -0.0005 ? '−' : '');
    return sign + fmtHms(Math.abs(mins));
  }
  function fmtMin(v) { return fmtHms(v); }
  function fmtPct(v) {
    if (v == null || isNaN(v)) return '—';
    return (v * 100).toFixed(1) + '%';
  }
  function fmtNum(v) {
    if (v == null || isNaN(v)) return '—';
    return Math.round(v).toLocaleString();
  }
  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function diffCls(v) {
    if (v == null || isNaN(v)) return '';
    if (v > 5) return 'neg';
    if (v < -5) return 'pos';
    return '';
  }
  function statusBadge(r) {
    if (r.avgDiff > 15 || r.pctOver >= 0.4) {
      return '<span class="pf-badge pf-badge-bad">Hard to achieve</span>';
    }
    if (r.avgDiff > 5 || r.pctOver >= 0.25) {
      return '<span class="pf-badge pf-badge-warn">Tight vs plan</span>';
    }
    if (r.avgDiff <= 0) {
      return '<span class="pf-badge pf-badge-ok">Plan achievable</span>';
    }
    return '<span class="pf-badge pf-badge-mid">Near plan</span>';
  }

  function renderMetrics(agg, baseRows) {
    const el = document.getElementById('pfMetrics');
    if (!el) return;
    const trips = baseRows.length;
    const routes = agg.length;
    const onTime = baseRows.filter(r => r.onTime === 'YES').length;
    const late = baseRows.filter(r => r.onTime === 'NO').length;
    const overPlanTrips = baseRows.filter(r => {
      const a = Number(r.actualTT) || 0;
      const p = Number(r.planTT) || 0;
      return p > 0 && a > p;
    }).length;
    const avgActual = trips ? baseRows.reduce((s, r) => s + (Number(r.actualTT) || 0), 0) / trips : 0;
    const avgPlan = trips ? baseRows.reduce((s, r) => s + (Number(r.planTT) || 0), 0) / trips : 0;
    const avgDiff = avgActual - avgPlan;
    const problemRoutes = agg.filter(r => r.avgDiff > 0 || r.pctOver >= 0.3).length;

    el.innerHTML = `
      <div class="pf-metric pf-m-routes">
        <div class="pf-m-label">Routes</div>
        <div class="pf-m-value">${fmtNum(routes)}</div>
        <div class="pf-m-sub">${fmtNum(trips)} total trips</div>
      </div>
      <div class="pf-metric pf-m-ontime">
        <div class="pf-m-label">On Time</div>
        <div class="pf-m-value">${fmtNum(onTime)}</div>
        <div class="pf-m-sub">${fmtPct(trips ? onTime / trips : 0)} of trips</div>
      </div>
      <div class="pf-metric pf-m-late">
        <div class="pf-m-label">Not On Time</div>
        <div class="pf-m-value">${fmtNum(late)}</div>
        <div class="pf-m-sub">${fmtPct(trips ? late / trips : 0)} of trips</div>
      </div>
      <div class="pf-metric pf-m-plan">
        <div class="pf-m-label">Avg Plan TT</div>
        <div class="pf-m-value pf-time">${fmtHms(avgPlan)}</div>
        <div class="pf-m-sub">target travel time</div>
      </div>
      <div class="pf-metric pf-m-actual">
        <div class="pf-m-label">Avg Actual TT</div>
        <div class="pf-m-value pf-time">${fmtHms(avgActual)}</div>
        <div class="pf-m-sub">what really happened</div>
      </div>
      <div class="pf-metric ${avgDiff > 5 ? 'pf-m-over' : (avgDiff < -5 ? 'pf-m-under' : 'pf-m-flat')}">
        <div class="pf-m-label">Avg vs Plan</div>
        <div class="pf-m-value pf-time">${fmtHmsSigned(avgDiff)}</div>
        <div class="pf-m-sub">${avgDiff > 0.5 ? 'slower than plan' : (avgDiff < -0.5 ? 'faster than plan' : 'about on plan')}</div>
      </div>
      <div class="pf-metric pf-m-overtrips">
        <div class="pf-m-label">Trips Over Plan</div>
        <div class="pf-m-value">${fmtNum(overPlanTrips)}</div>
        <div class="pf-m-sub">${fmtPct(trips ? overPlanTrips / trips : 0)} exceeded plan TT</div>
      </div>
      <div class="pf-metric ${problemRoutes ? 'pf-m-problem' : 'pf-m-okroutes'}">
        <div class="pf-m-label">Problem Routes</div>
        <div class="pf-m-value">${fmtNum(problemRoutes)}</div>
        <div class="pf-m-sub">slower than plan on average</div>
      </div>`;
  }

  function renderTopProblems(agg) {
    const el = document.getElementById('pfTopProblems');
    if (!el) return;
    const top = agg.filter(r => r.avgDiff > 0 || r.pctOver >= 0.25).slice(0, 8);
    if (!top.length) {
      el.innerHTML = '<div class="ok-panel pf-ok-panel">✓ All filtered routes look achievable vs plan — no major overruns.</div>';
      return;
    }
    el.innerHTML = `
      <div class="pf-problem-panel">
        <div class="pf-problem-head">
          <div>
            <h3>⚠ Routes that struggle vs plan</h3>
            <p class="pf-problem-note">These routes often take <strong>longer than the planned travel time</strong>. Review plan TT or operations.</p>
          </div>
          <span class="pf-problem-count">${top.length} flagged</span>
        </div>
        <div class="pf-problem-grid">
          ${top.map((r, i) => {
            const severity = (r.avgDiff > 15 || r.pctOver >= 0.4) ? 'bad' : 'warn';
            return `
            <div class="pf-problem-card pf-sev-${severity}">
              <div class="pf-problem-rank">#${i + 1}</div>
              <div class="pf-problem-main">
                <div class="pf-problem-route">${escapeHtml(r.route)}</div>
                <div class="pf-problem-meta">${escapeHtml(r.region)} · ${r.type} · ${r.trips} trips</div>
                <div class="pf-problem-times">
                  <div class="pf-pt"><span>Plan</span><strong>${fmtHms(r.avgPlan)}</strong></div>
                  <div class="pf-pt-arrow">→</div>
                  <div class="pf-pt"><span>Actual</span><strong>${fmtHms(r.avgActual)}</strong></div>
                  <div class="pf-pt pf-pt-diff"><span>Diff</span><strong class="${diffCls(r.avgDiff)}">${fmtHmsSigned(r.avgDiff)}</strong></div>
                </div>
                <div class="pf-problem-stats">
                  <span class="pf-stat pf-stat-ok">On time <b>${r.onTime}</b></span>
                  <span class="pf-stat pf-stat-late">Not on time <b>${r.late}</b></span>
                  <span class="pf-stat pf-stat-over" title="Share of trips where actual travel time was longer than plan travel time">Slower than plan <b>${fmtPct(r.pctOver)}</b></span>
                </div>
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
  }

  function renderTable(agg) {
    const body = document.getElementById('pfTableBody');
    const count = document.getElementById('pfTableCount');
    if (!body) return;
    if (!agg.length) {
      body.innerHTML = '<tr><td colspan="14">No routes match the current filters.</td></tr>';
      if (count) count.textContent = '0 routes';
      return;
    }
    body.innerHTML = agg.map((r, i) => {
      const bad = r.avgDiff > 15 || r.pctOver >= 0.4;
      const warn = !bad && (r.avgDiff > 5 || r.pctOver >= 0.25);
      const rowCls = bad ? 'late-row' : (warn ? 'pf-warn-row' : '');
      return `<tr class="${rowCls}">
        <td>${i + 1}</td>
        <td><strong>${escapeHtml(r.route)}</strong></td>
        <td>${escapeHtml(r.trucker || '(blank)')}</td>
        <td>${escapeHtml(r.region)}</td>
        <td><span class="pf-type-pill">${escapeHtml(tripTypeLabel(r.tripType))}</span></td>
        <td><span class="pf-type-pill">${escapeHtml(r.type)}</span></td>
        <td>${r.trips}</td>
        <td class="pf-ontime-cell">${r.onTime}</td>
        <td class="pf-late-cell">${r.late}</td>
        <td class="pf-time-cell">${fmtHms(r.avgPlan)}</td>
        <td class="pf-time-cell">${fmtHms(r.avgActual)}</td>
        <td class="pf-time-cell ${diffCls(r.avgDiff)}">${fmtHmsSigned(r.avgDiff)}</td>
        <td>${fmtPct(r.pctOver)}</td>
        <td>${statusBadge(r)}</td>
      </tr>`;
    }).join('');
    if (count) count.textContent = `${agg.length.toLocaleString()} routes`;
  }

  function yMaxPad(values) {
    const nums = (values || []).map(Number).filter(v => !isNaN(v));
    if (!nums.length) return 1;
    const m = Math.max(...nums, 0);
    return m <= 0 ? 1 : m * 1.15 + 1;
  }

  function renderPlanTable(list) {
    const body = document.getElementById('pfPlanTableBody');
    const count = document.getElementById('pfPlanTableCount');
    if (!body) return;
    if (!list || !list.length) {
      body.innerHTML = '<tr><td colspan="12">No routes match the current filters.</td></tr>';
      if (count) count.textContent = '0 routes';
      return;
    }
    body.innerHTML = list.map(function (r, i) {
      return '<tr>' +
        '<td>' + (i + 1) + '</td>' +
        '<td><strong>' + escapeHtml(r.route) + '</strong></td>' +
        '<td>' + escapeHtml(r.trucker || '(blank)') + '</td>' +
        '<td>' + escapeHtml(r.region) + '</td>' +
        '<td><span class="pf-type-pill">' + escapeHtml(tripTypeLabel(r.tripType)) + '</span></td>' +
        '<td><span class="pf-type-pill">' + escapeHtml(r.type) + '</span></td>' +
        '<td>' + r.trips + '</td>' +
        '<td class="pf-time-cell">' + fmtHms(r.minPlan) + '</td>' +
        '<td class="pf-time-cell"><strong>' + fmtHms(r.modePlan) + '</strong></td>' +
        '<td class="pf-time-cell">' + fmtHms(r.maxPlan) + '</td>' +
        '<td class="pf-time-cell">' + fmtHms(r.avgPlan) + '</td>' +
        '<td>' + (r.distinctPlans != null ? r.distinctPlans : '—') + '</td>' +
        '</tr>';
    }).join('');
    if (count) count.textContent = list.length.toLocaleString() + ' routes';
  }

  function renderCharts(agg) {
    if (typeof Chart === 'undefined') return;
    if (chartTop) try { chartTop.destroy(); } catch (e) {}
    if (chartScatter) try { chartScatter.destroy(); } catch (e) {}
    chartScatter = null;

    const el1 = document.getElementById('pfChartOverrun');
    const titleEl = document.getElementById('pfChartTitle');
    const card = document.getElementById('pfChartCard');
    if (!el1) return;

    // Single route → trip-level Actual vs Plan line chart
    if (agg.length === 1) {
      const route = agg[0].route;
      const trips = (lastRows || [])
        .filter(r => (r.route || '(blank)').trim() === route &&
          (String(r.trucker || '').trim() || '(blank)') === (agg[0].trucker || '(blank)'))
        .slice()
        .sort((a, b) => String(a.dateKey || '').localeCompare(String(b.dateKey || '')) || String(a.taskId || '').localeCompare(String(b.taskId || '')));

      if (titleEl) titleEl.textContent = 'Trip detail · ' + route;
      if (card) card.classList.remove('hidden');

      if (!trips.length) {
        if (chartTop) try { chartTop.destroy(); } catch (e) {}
        chartTop = null;
        return;
      }

      const labels = trips.map((r, i) => {
        const dk = r.dateKey ? String(r.dateKey).slice(5) : '';
        const tid = r.taskId ? String(r.taskId).slice(-4) : String(i + 1);
        return dk ? (dk + ' ·' + tid) : ('#' + (i + 1));
      });
      const actual = trips.map(r => +(Number(r.actualTT) || 0).toFixed(2));
      const plan = trips.map(r => +(Number(r.planTT) || 0).toFixed(2));

      chartTop = new Chart(el1, {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Actual TT',
              data: actual,
              borderColor: '#E60012',
              backgroundColor: 'rgba(230,0,18,0.08)',
              borderWidth: 2.5,
              pointRadius: 3,
              pointBackgroundColor: '#E60012',
              tension: 0.2,
              spanGaps: false
            },
            {
              label: 'Plan TT',
              data: plan,
              borderColor: '#1565C0',
              backgroundColor: 'transparent',
              borderWidth: 2,
              borderDash: [6, 4],
              pointRadius: 0,
              tension: 0.15,
              spanGaps: false
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              display: true,
              position: 'bottom',
              labels: { boxWidth: 12, font: { size: 11, weight: '600' } }
            },
            tooltip: {
              callbacks: {
                title: items => {
                  const i = items[0] && items[0].dataIndex;
                  const t = trips[i];
                  if (!t) return '';
                  return (t.dateKey || '') + (t.taskId ? ' · ' + t.taskId : '');
                },
                label: ctx => {
                  const v = ctx.parsed.y;
                  return ' ' + ctx.dataset.label + ': ' + fmtHms(v);
                },
                afterBody: items => {
                  const i = items[0] && items[0].dataIndex;
                  const t = trips[i];
                  if (!t) return [];
                  const diff = (Number(t.actualTT) || 0) - (Number(t.planTT) || 0);
                  const ot = t.onTime === 'YES' ? 'On time' : (t.onTime === 'NO' ? 'Not on time' : t.onTime || '—');
                  return [' Diff: ' + fmtHmsSigned(diff), ' ' + ot];
                }
              }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: {
                font: { size: 9 },
                maxRotation: 45,
                autoSkip: true,
                maxTicksLimit: 16
              }
            },
            y: {
              title: { display: true, text: 'Travel time', font: { size: 11 } },
              grid: { color: '#F0F0F0' },
              ticks: {
                callback: v => fmtHms(v),
                font: { size: 10 }
              }
            }
          }
        }
      });
      return;
    }

    // Multi-route → avg overrun bars
    if (titleEl) titleEl.textContent = 'Avg time vs plan';
    const top = agg.slice(0, 12);
    if (!top.length) {
      if (card) card.classList.add('hidden');
      return;
    }
    if (card) card.classList.remove('hidden');

    const labels = top.map(r => r.route.length > 16 ? r.route.slice(0, 14) + '…' : r.route);
    const data = top.map(r => Math.round(r.avgDiff));
    chartTop = new Chart(el1, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Avg Actual − Plan',
          data,
          backgroundColor: data.map(v => v > 0 ? '#E60012' : '#2E7D32'),
          borderRadius: 5,
          maxBarThickness: 18
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: ctx => {
                const mins = Number(ctx.raw);
                return ' ' + fmtHmsSigned(mins);
              }
            }
          }
        },
        scales: {
          x: {
            grid: { color: '#F0F0F0' },
            ticks: { callback: v => fmtHms(Math.abs(v)) }
          },
          y: { grid: { display: false }, ticks: { font: { size: 10, weight: '600' } } }
        }
      }
    });
  }

  function renderInsight(agg) {
    const el = document.getElementById('pfInsight');
    if (!el) return;
    if (!agg.length) {
      el.innerHTML = '';
      return;
    }
    const over = agg.filter(r => r.avgDiff > 0);
    const worst = agg[0];
    const tight = agg.filter(r => r.avgDiff <= 0 && r.trips >= 3).slice(0, 3);
    let html = '<div class="summary-box pf-insight-box">';
    if (worst && (worst.avgDiff > 0 || worst.pctOver >= 0.25)) {
      html += `<strong>${escapeHtml(worst.route)}</strong> is hardest vs plan: actual <strong>${fmtHms(worst.avgActual)}</strong> vs plan <strong>${fmtHms(worst.avgPlan)}</strong> (${fmtHmsSigned(worst.avgDiff)}). On time <strong>${worst.onTime}</strong> · Not on time <strong>${worst.late}</strong> · <strong>${fmtPct(worst.pctOver)}</strong> of its trips were slower than plan.`;
    } else {
      html += 'Filtered routes are largely within plan travel time — plans look achievable.';
    }
    if (over.length) html += ` · <strong>${over.length}</strong> route(s) average above plan.`;
    if (tight.length) {
      html += ` · Often beating plan: ${tight.map(r => escapeHtml(r.route)).join(', ')}.`;
    }
    html += '</div>';
    el.innerHTML = html;
  }


  function summarizeTrucker(name, rows) {
    const trips = rows.length;
    const onTime = rows.filter(r => r.onTime === 'YES').length;
    const late = rows.filter(r => r.onTime === 'NO').length;
    const sumA = rows.reduce((s, r) => s + (Number(r.actualTT) || 0), 0);
    const sumP = rows.reduce((s, r) => s + (Number(r.planTT) || 0), 0);
    const avgA = trips ? sumA / trips : 0;
    const avgP = trips ? sumP / trips : 0;
    const over = rows.filter(r => {
      const a = Number(r.actualTT) || 0, p = Number(r.planTT) || 0;
      return p > 0 && a > p;
    }).length;
    const routes = new Set(rows.map(r => (r.route || '').trim()).filter(Boolean)).size;
    return {
      trucker: name,
      trips, onTime, late, routes,
      avgActual: avgA,
      avgPlan: avgP,
      avgDiff: avgA - avgP,
      pctOver: trips ? over / trips : 0,
      lateRate: trips ? late / trips : 0,
      ttRate: trips ? onTime / trips : 0  // travel time achievement rate
    };
  }


  function destroyTdCharts() {
    if (chartTdDaily) try { chartTdDaily.destroy(); } catch (e) {}
    if (chartTdWeekly) try { chartTdWeekly.destroy(); } catch (e) {}
    chartTdDaily = null;
    chartTdWeekly = null;
  }

  /** Draw numeric labels on line/bar points */
  const valueLabelPlugin = {
    id: 'pfValueLabels',
    afterDatasetsDraw: function (chart) {
      const ctx = chart.ctx;
      chart.data.datasets.forEach(function (ds, di) {
        const meta = chart.getDatasetMeta(di);
        if (meta.hidden) return;
        meta.data.forEach(function (el, i) {
          const raw = ds.data[i];
          if (raw == null || raw === '') return;
          const pos = el.tooltipPosition ? el.tooltipPosition() : { x: el.x, y: el.y };
          let text;
          if (ds.yAxisID === 'y1') {
            text = (Number(raw) * 100).toFixed(0) + '%';
          } else {
            text = String(Math.round(Number(raw)));
          }
          ctx.save();
          ctx.font = 'bold 10px Segoe UI, system-ui, sans-serif';
          ctx.fillStyle = ds.borderColor || ds.backgroundColor || '#424242';
          if (typeof ctx.fillStyle === 'string' && ctx.fillStyle.indexOf('rgba') === 0) {
            ctx.fillStyle = '#424242';
          }
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(text, pos.x, pos.y - 4);
          ctx.restore();
        });
      });
    }
  };

  function buildDailyTrend(rows) {
    const map = {};
    rows.forEach(function (r) {
      const dk = r.dateKey || '';
      if (!dk) return;
      if (!map[dk]) map[dk] = { dateKey: dk, trips: 0, onTime: 0, late: 0 };
      map[dk].trips += 1;
      if (r.onTime === 'YES') map[dk].onTime += 1;
      else if (r.onTime === 'NO') map[dk].late += 1;
    });
    return Object.values(map).sort(function (a, b) {
      return String(a.dateKey).localeCompare(String(b.dateKey));
    }).map(function (d) {
      d.rate = d.trips ? d.onTime / d.trips : 0;
      return d;
    });
  }

  function buildWeeklyTrend(rows) {
    const map = {};
    rows.forEach(function (r) {
      const wk = weekKey(r.dateKey);
      if (!wk) return;
      if (!map[wk]) map[wk] = { week: wk, trips: 0, onTime: 0, late: 0 };
      map[wk].trips += 1;
      if (r.onTime === 'YES') map[wk].onTime += 1;
      else if (r.onTime === 'NO') map[wk].late += 1;
    });
    return Object.values(map).sort(function (a, b) {
      return String(a.week).localeCompare(String(b.week));
    }).map(function (d) {
      d.rate = d.trips ? d.onTime / d.trips : 0;
      return d;
    });
  }

  function statusOfRouteRow(r) {
    if (r.avgDiff > 15 || r.pctOver >= 0.4) return 'Tight / over plan';
    if (r.avgDiff > 5 || r.pctOver >= 0.25) return 'Watch';
    return 'OK';
  }

  function openTruckerDetail(name) {
    const panel = document.getElementById('pfTruckerDetail');
    if (!panel) return;
    const rows = (lastRows || []).filter(function (r) {
      return (String(r.trucker || '').trim() || '(blank)') === name;
    });
    selectedDetailTrucker = name;

    // Highlight active card
    document.querySelectorAll('.pf-trucker-card').forEach(function (c) {
      c.classList.toggle('pf-tc-active', c.getAttribute('data-trucker') === name);
    });

    const s = summarizeTrucker(name, rows);
    const nameEl = document.getElementById('pfTdName');
    const subEl = document.getElementById('pfTdSub');
    if (nameEl) nameEl.textContent = name;
    if (subEl) {
      subEl.textContent = s.routes + ' routes · ' + s.trips + ' trips under current filters';
    }

    const kpis = document.getElementById('pfTdKpis');
    if (kpis) {
      const rateCls = s.ttRate >= 0.88 ? 'ok' : (s.ttRate >= 0.75 ? 'mid' : 'bad');
      kpis.innerHTML =
        '<div class="pf-td-kpi"><span>Total trips</span><strong>' + s.trips.toLocaleString() + '</strong></div>' +
        '<div class="pf-td-kpi ok"><span>On time</span><strong>' + s.onTime.toLocaleString() + '</strong></div>' +
        '<div class="pf-td-kpi bad"><span>Late</span><strong>' + s.late.toLocaleString() + '</strong></div>' +
        '<div class="pf-td-kpi ' + rateCls + '"><span>Travel time rate</span><strong>' + fmtPct(s.ttRate) + '</strong></div>' +
        '<div class="pf-td-kpi"><span>Routes</span><strong>' + s.routes.toLocaleString() + '</strong></div>' +
        '<div class="pf-td-kpi"><span>vs plan</span><strong class="' + diffCls(s.avgDiff) + '">' + fmtHmsSigned(s.avgDiff) + '</strong></div>';
    }

    // Routes table
    const routeAgg = aggregateByRoute(rows).sort(function (a, b) {
      return (b.late - a.late) || (b.trips - a.trips) || String(a.route).localeCompare(String(b.route));
    });
    const body = document.getElementById('pfTdRouteBody');
    const cnt = document.getElementById('pfTdRouteCount');
    if (cnt) cnt.textContent = routeAgg.length + ' route' + (routeAgg.length === 1 ? '' : 's');
    if (body) {
      if (!routeAgg.length) {
        body.innerHTML = '<tr><td colspan="12">No routes for this trucker under current filters.</td></tr>';
      } else {
        body.innerHTML = routeAgg.map(function (r, i) {
          const st = statusOfRouteRow(r);
          const stCls = st === 'OK' ? 'pos' : (st.indexOf('Watch') >= 0 ? '' : 'neg');
          return '<tr>' +
            '<td>' + (i + 1) + '</td>' +
            '<td><strong>' + escapeHtml(r.route) + '</strong></td>' +
            '<td>' + escapeHtml(r.region || '—') + '</td>' +
            '<td>' + escapeHtml(tripTypeLabel(r.tripType)) + '</td>' +
            '<td>' + r.trips + '</td>' +
            '<td class="pos">' + r.onTime + '</td>' +
            '<td class="neg">' + r.late + '</td>' +
            '<td>' + fmtPct(r.trips ? r.onTime / r.trips : 0) + '</td>' +
            '<td>' + fmtHms(r.avgPlan) + '</td>' +
            '<td>' + fmtHms(r.avgActual) + '</td>' +
            '<td class="' + diffCls(r.avgDiff) + '">' + fmtHmsSigned(r.avgDiff) + '</td>' +
            '<td class="' + stCls + '">' + st + '</td>' +
            '</tr>';
        }).join('');
      }
    }

    // Charts
    destroyTdCharts();
    const daily = buildDailyTrend(rows);
    const weekly = buildWeeklyTrend(rows);
    lastTdDaily = daily;
    lastTdWeekly = weekly;
    lastTdTruckerName = name;
    const elD = document.getElementById('pfTdDailyChart');
    const elW = document.getElementById('pfTdWeeklyChart');
    if (typeof Chart !== 'undefined' && elD) {
      chartTdDaily = new Chart(elD, {
        type: 'line',
        data: {
          labels: daily.map(function (d) { return String(d.dateKey).slice(5); }),
          datasets: [
            {
              label: 'Trips',
              data: daily.map(function (d) { return d.trips; }),
              borderColor: '#1565C0',
              backgroundColor: 'rgba(21,101,192,0.08)',
              borderWidth: 2.5,
              pointRadius: 4,
              pointBackgroundColor: '#1565C0',
              tension: 0.25,
              yAxisID: 'y'
            },
            {
              label: 'On time',
              data: daily.map(function (d) { return d.onTime; }),
              borderColor: '#2E7D32',
              backgroundColor: 'transparent',
              borderWidth: 2,
              pointRadius: 3,
              tension: 0.25,
              yAxisID: 'y'
            },
            {
              label: 'Late',
              data: daily.map(function (d) { return d.late; }),
              borderColor: '#C62828',
              backgroundColor: 'transparent',
              borderWidth: 2,
              pointRadius: 3,
              tension: 0.25,
              yAxisID: 'y'
            },
            {
              label: 'Travel time rate',
              data: daily.map(function (d) { return d.rate; }),
              borderColor: '#FF8F00',
              borderDash: [5, 4],
              borderWidth: 2,
              pointRadius: 3,
              tension: 0.2,
              yAxisID: 'y1'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10, weight: '600' } } },
            tooltip: {
              callbacks: {
                label: function (ctx) {
                  if (ctx.dataset.yAxisID === 'y1') {
                    return ' ' + ctx.dataset.label + ': ' + (Number(ctx.parsed.y) * 100).toFixed(1) + '%';
                  }
                  return ' ' + ctx.dataset.label + ': ' + ctx.parsed.y;
                }
              }
            }
          },
          scales: {
            x: { ticks: { font: { size: 9 }, maxRotation: 45 }, grid: { display: false } },
            y: {
              beginAtZero: true,
              title: { display: true, text: 'Trips', font: { size: 10 } },
              ticks: { precision: 0, font: { size: 10 } },
              grid: { color: '#F0F0F0' }
            },
            y1: {
              position: 'right',
              min: 0,
              max: 1,
              grid: { drawOnChartArea: false },
              ticks: {
                callback: function (v) { return Math.round(v * 100) + '%'; },
                font: { size: 10 }
              },
              title: { display: true, text: 'Rate', font: { size: 10 } }
            }
          }
        },
        plugins: [valueLabelPlugin]
      });
    }
    if (typeof Chart !== 'undefined' && elW) {
      chartTdWeekly = new Chart(elW, {
        type: 'bar',
        data: {
          labels: weekly.map(function (d) { return d.week; }),
          datasets: [
            {
              label: 'Trips',
              data: weekly.map(function (d) { return d.trips; }),
              backgroundColor: 'rgba(21,101,192,0.55)',
              borderColor: '#1565C0',
              borderWidth: 1,
              borderRadius: 4,
              yAxisID: 'y'
            },
            {
              label: 'Late',
              data: weekly.map(function (d) { return d.late; }),
              backgroundColor: 'rgba(198,40,40,0.55)',
              borderColor: '#C62828',
              borderWidth: 1,
              borderRadius: 4,
              yAxisID: 'y'
            },
            {
              type: 'line',
              label: 'Travel time rate',
              data: weekly.map(function (d) { return d.rate; }),
              borderColor: '#FF8F00',
              backgroundColor: 'transparent',
              borderWidth: 2.5,
              pointRadius: 4,
              pointBackgroundColor: '#FF8F00',
              tension: 0.2,
              yAxisID: 'y1'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10, weight: '600' } } },
            tooltip: {
              callbacks: {
                label: function (ctx) {
                  if (ctx.dataset.yAxisID === 'y1') {
                    return ' ' + ctx.dataset.label + ': ' + (Number(ctx.parsed.y) * 100).toFixed(1) + '%';
                  }
                  return ' ' + ctx.dataset.label + ': ' + ctx.parsed.y;
                }
              }
            }
          },
          scales: {
            x: { ticks: { font: { size: 9 }, maxRotation: 30 }, grid: { display: false } },
            y: {
              beginAtZero: true,
              stacked: false,
              title: { display: true, text: 'Trips', font: { size: 10 } },
              ticks: { precision: 0, font: { size: 10 } },
              grid: { color: '#F0F0F0' }
            },
            y1: {
              position: 'right',
              min: 0,
              max: 1,
              grid: { drawOnChartArea: false },
              ticks: {
                callback: function (v) { return Math.round(v * 100) + '%'; },
                font: { size: 10 }
              },
              title: { display: true, text: 'Rate', font: { size: 10 } }
            }
          }
        },
        plugins: [valueLabelPlugin]
      });
    }

    panel.classList.remove('hidden');
    try { panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
  }


  function closeChartExpand() {
    if (chartTdExpand) try { chartTdExpand.destroy(); } catch (e) {}
    chartTdExpand = null;
    const ov = document.getElementById('pfChartExpandOverlay');
    if (ov) {
      ov.classList.add('hidden');
      ov.setAttribute('aria-hidden', 'true');
    }
  }

  function openChartExpand(kind) {
    const ov = document.getElementById('pfChartExpandOverlay');
    const canvas = document.getElementById('pfChartExpandCanvas');
    const titleEl = document.getElementById('pfChartExpandTitle');
    const subEl = document.getElementById('pfChartExpandSub');
    if (!ov || !canvas || typeof Chart === 'undefined') return;

    const isDaily = kind === 'daily';
    const data = isDaily ? lastTdDaily : lastTdWeekly;
    if (!data || !data.length) {
      alert('No trend data to expand for this trucker.');
      return;
    }

    if (titleEl) {
      titleEl.textContent = (isDaily ? 'Daily trend' : 'Weekly trend') +
        (lastTdTruckerName ? ' · ' + lastTdTruckerName : '');
    }
    if (subEl) {
      subEl.textContent = isDaily
        ? 'Trips, on time, late and travel time rate by day'
        : 'Weekly volume, late count and travel time rate';
    }

    if (chartTdExpand) try { chartTdExpand.destroy(); } catch (e) {}
    chartTdExpand = null;

    const labels = isDaily
      ? data.map(function (d) { return String(d.dateKey).slice(5); })
      : data.map(function (d) { return d.week; });

    let config;
    if (isDaily) {
      config = {
        type: 'line',
        data: {
          labels: labels,
          datasets: [
            {
              label: 'Trips',
              data: data.map(function (d) { return d.trips; }),
              borderColor: '#1565C0',
              backgroundColor: 'rgba(21,101,192,0.08)',
              borderWidth: 3,
              pointRadius: 5,
              pointBackgroundColor: '#1565C0',
              tension: 0.25,
              yAxisID: 'y'
            },
            {
              label: 'On time',
              data: data.map(function (d) { return d.onTime; }),
              borderColor: '#2E7D32',
              backgroundColor: 'transparent',
              borderWidth: 2.5,
              pointRadius: 4,
              tension: 0.25,
              yAxisID: 'y'
            },
            {
              label: 'Late',
              data: data.map(function (d) { return d.late; }),
              borderColor: '#C62828',
              backgroundColor: 'transparent',
              borderWidth: 2.5,
              pointRadius: 4,
              tension: 0.25,
              yAxisID: 'y'
            },
            {
              label: 'Travel time rate',
              data: data.map(function (d) { return d.rate; }),
              borderColor: '#FF8F00',
              borderDash: [5, 4],
              borderWidth: 2.5,
              pointRadius: 4,
              tension: 0.2,
              yAxisID: 'y1'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 12, weight: '600' } } },
            tooltip: {
              callbacks: {
                label: function (ctx) {
                  if (ctx.dataset.yAxisID === 'y1') {
                    return ' ' + ctx.dataset.label + ': ' + (Number(ctx.parsed.y) * 100).toFixed(1) + '%';
                  }
                  return ' ' + ctx.dataset.label + ': ' + ctx.parsed.y;
                }
              }
            }
          },
          scales: {
            x: { ticks: { font: { size: 11 }, maxRotation: 45 }, grid: { display: false } },
            y: {
              beginAtZero: true,
              title: { display: true, text: 'Trips', font: { size: 12 } },
              ticks: { precision: 0, font: { size: 11 } },
              grid: { color: '#F0F0F0' }
            },
            y1: {
              position: 'right',
              min: 0,
              max: 1,
              grid: { drawOnChartArea: false },
              ticks: {
                callback: function (v) { return Math.round(v * 100) + '%'; },
                font: { size: 11 }
              },
              title: { display: true, text: 'Rate', font: { size: 12 } }
            }
          }
        },
        plugins: [valueLabelPlugin]
      };
    } else {
      config = {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [
            {
              label: 'Trips',
              data: data.map(function (d) { return d.trips; }),
              backgroundColor: 'rgba(21,101,192,0.55)',
              borderColor: '#1565C0',
              borderWidth: 1,
              borderRadius: 4,
              yAxisID: 'y'
            },
            {
              label: 'Late',
              data: data.map(function (d) { return d.late; }),
              backgroundColor: 'rgba(198,40,40,0.55)',
              borderColor: '#C62828',
              borderWidth: 1,
              borderRadius: 4,
              yAxisID: 'y'
            },
            {
              type: 'line',
              label: 'Travel time rate',
              data: data.map(function (d) { return d.rate; }),
              borderColor: '#FF8F00',
              backgroundColor: 'transparent',
              borderWidth: 3,
              pointRadius: 5,
              pointBackgroundColor: '#FF8F00',
              tension: 0.2,
              yAxisID: 'y1'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 12, weight: '600' } } },
            tooltip: {
              callbacks: {
                label: function (ctx) {
                  if (ctx.dataset.yAxisID === 'y1') {
                    return ' ' + ctx.dataset.label + ': ' + (Number(ctx.parsed.y) * 100).toFixed(1) + '%';
                  }
                  return ' ' + ctx.dataset.label + ': ' + ctx.parsed.y;
                }
              }
            }
          },
          scales: {
            x: { ticks: { font: { size: 11 }, maxRotation: 30 }, grid: { display: false } },
            y: {
              beginAtZero: true,
              title: { display: true, text: 'Trips', font: { size: 12 } },
              ticks: { precision: 0, font: { size: 11 } },
              grid: { color: '#F0F0F0' }
            },
            y1: {
              position: 'right',
              min: 0,
              max: 1,
              grid: { drawOnChartArea: false },
              ticks: {
                callback: function (v) { return Math.round(v * 100) + '%'; },
                font: { size: 11 }
              },
              title: { display: true, text: 'Rate', font: { size: 12 } }
            }
          }
        },
        plugins: [valueLabelPlugin]
      };
    }

    chartTdExpand = new Chart(canvas, config);
    ov.classList.remove('hidden');
    ov.setAttribute('aria-hidden', 'false');
  }

  function closeTruckerDetail() {
    selectedDetailTrucker = null;
    destroyTdCharts();
    closeChartExpand();
    const panel = document.getElementById('pfTruckerDetail');
    if (panel) panel.classList.add('hidden');
    document.querySelectorAll('.pf-trucker-card').forEach(function (c) {
      c.classList.remove('pf-tc-active');
    });
  }

  function renderTruckerSummary(baseRows) {
    const el = document.getElementById('pfTruckerSummary');
    if (!el) return;
    // Show only when a subset of truckers is selected
    if (!selectedTruckers || !selectedTruckers.size) {
      el.classList.add('hidden');
      el.innerHTML = '';
      closeTruckerDetail();
      return;
    }
    const names = [...selectedTruckers].sort(function (a, b) { return a.localeCompare(b); });
    const cards = names.map(function (name) {
      const rows = baseRows.filter(r => (String(r.trucker || '').trim() || '(blank)') === name);
      const s = summarizeTrucker(name, rows);
      const rateTone = s.ttRate >= 0.88 ? 'pf-tc-tone-ok' : (s.ttRate >= 0.75 ? 'pf-tc-tone-mid' : 'pf-tc-tone-bad');
      return (
        '<div class="pf-trucker-card ' + rateTone + '" data-trucker="' + escapeHtml(s.trucker).replace(/"/g, '&quot;') + '" role="button" tabindex="0" title="Click to open trucker detail">' +
          '<div class="pf-tc-head">' +
            '<div class="pf-tc-avatar">🚛</div>' +
            '<div class="pf-tc-name">' + escapeHtml(s.trucker) + '</div>' +
            '<div class="pf-tc-late-pill">Travel time rate <strong>' + fmtPct(s.ttRate) + '</strong></div>' +
            '<span class="pf-tc-click-hint">Click for routes & trends →</span>' +
          '</div>' +
          '<div class="pf-tc-grid">' +
            '<div class="pf-tc-cell"><span>Trips</span><strong>' + s.trips.toLocaleString() + '</strong></div>' +
            '<div class="pf-tc-cell"><span>Routes</span><strong>' + s.routes.toLocaleString() + '</strong></div>' +
            '<div class="pf-tc-cell pf-tc-ok"><span>On time</span><strong>' + s.onTime.toLocaleString() + '</strong></div>' +
            '<div class="pf-tc-cell pf-tc-bad"><span>Late</span><strong>' + s.late.toLocaleString() + '</strong></div>' +
            '<div class="pf-tc-cell"><span>Avg plan</span><strong>' + fmtHms(s.avgPlan) + '</strong></div>' +
            '<div class="pf-tc-cell"><span>Avg actual</span><strong>' + fmtHms(s.avgActual) + '</strong></div>' +
            '<div class="pf-tc-cell"><span>vs plan</span><strong class="' + diffCls(s.avgDiff) + '">' + fmtHmsSigned(s.avgDiff) + '</strong></div>' +
            '<div class="pf-tc-cell"><span>Slower than plan</span><strong>' + fmtPct(s.pctOver) + '</strong></div>' +
          '</div>' +
          //'<div class="pf-tc-foot">Scoped to current filters · scope / period / trip type / on-time</div>' +
        '</div>'
      );
    }).join('');
    el.innerHTML =
      '<div class="pf-trucker-summary-title">' +
        '<span class="pf-ts-icon">📊</span>' +
        '<span>Selected trucker summary</span>' +
        '<span class="pf-ts-count">' + names.length + '</span>' +
      '</div>' + cards;
    el.classList.remove('hidden');
    el.querySelectorAll('.pf-trucker-card').forEach(function (card) {
      card.addEventListener('click', function () {
        const n = card.getAttribute('data-trucker');
        if (n) openTruckerDetail(n);
      });
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const n = card.getAttribute('data-trucker');
          if (n) openTruckerDetail(n);
        }
      });
    });
    // Keep detail open if still selected
    if (selectedDetailTrucker && names.indexOf(selectedDetailTrucker) >= 0) {
      openTruckerDetail(selectedDetailTrucker);
    } else {
      closeTruckerDetail();
    }
  }

  function run() {
    selectedTruckers = getSelectedTruckerSet();
    updateTruckerToggleLabel();
    const all = getAllRows();
    if (!all.length) {
      const body = document.getElementById('pfTableBody');
      if (body) body.innerHTML = '<tr><td colspan="13">Upload a Mainline workbook first.</td></tr>';
      const body2 = document.getElementById('pfPlanTableBody');
      if (body2) body2.innerHTML = '<tr><td colspan="11">Upload a Mainline workbook first.</td></tr>';
      return;
    }
    populatePeriodSelectors(all);
    const base = filteredBase();
    lastRows = base;
    let agg = aggregateByRoute(base);
    agg = sortRows(agg);
    lastAgg = agg;
    const planAgg = aggregatePlanByRoute(base);
    lastPlanAgg = planAgg;

    const info = document.getElementById('pfInfo');
    if (info) {
      const periodLabel = periodMode === 'week'
        ? (selectedWeek || '—')
        : (periodMode === 'month' ? (selectedMonth || '—') : 'All dates');
      const tt = tripTypeFilter === 'ALL' ? 'All types' : tripTypeLabel(tripTypeFilter);
      const trLab = (selectedTruckers && selectedTruckers.size)
        ? (selectedTruckers.size === 1 ? [...selectedTruckers][0] : (selectedTruckers.size + ' truckers'))
        : 'All truckers';
      info.innerHTML = `Scope <span class="badge">${scope}</span> · Period <span class="badge">${periodLabel}</span> · Trip type <span class="badge">${tt}</span> · On-time <span class="badge">${onTimeFilter}</span> · Trucker <span class="badge">${escapeHtml(trLab)}</span>`;
    }

    renderMetrics(agg, base);
    renderTruckerSummary(base);
    renderTopProblems(agg);
    renderInsight(agg);
    renderTable(agg);
    renderPlanTable(planAgg);
    renderCharts(agg);
  }

  function syncPeriodUI() {
    const w = document.getElementById('pfWeekWrap');
    const m = document.getElementById('pfMonthWrap');
    if (w) w.classList.toggle('hidden', periodMode !== 'week');
    if (m) m.classList.toggle('hidden', periodMode !== 'month');
  }

  function onDataReady() {
    selectedTruckers = null;
    fillTruckerList();
    const all = getAllRows();
    if (!all.length) return;
    populatePeriodSelectors(all);
    run();
  }

  function init() {
    const btnRun = document.getElementById('btnPfRun');
    if (btnRun) btnRun.addEventListener('click', run);

    document.querySelectorAll('[data-pf-period]').forEach(b => {
      b.addEventListener('click', () => {
        periodMode = b.getAttribute('data-pf-period') || 'all';
        document.querySelectorAll('[data-pf-period]').forEach(x => {
          x.classList.toggle('active', x === b);
        });
        syncPeriodUI();
        run();
      });
    });

    const scopeSel = document.getElementById('pfScope');
    if (scopeSel) {
      scopeSel.addEventListener('change', () => {
        scope = scopeSel.value || 'ALL';
        run();
      });
    }

    const ot = document.getElementById('pfOnTime');
    if (ot) {
      ot.addEventListener('change', () => {
        onTimeFilter = ot.value || 'ALL';
        run();
      });
    }

    const search = document.getElementById('pfSearchRoute');
    if (search) {
      let t;
      search.addEventListener('input', () => {
        clearTimeout(t);
        t = setTimeout(() => {
          searchRoute = search.value || '';
          run();
        }, 200);
      });
    }

    const sortSel = document.getElementById('pfSort');
    if (sortSel) {
      sortSel.addEventListener('change', () => {
        sortMode = sortSel.value || 'overrun-desc';
        run();
      });
    }

    const selW = document.getElementById('pfWeek');
    if (selW) {
      selW.addEventListener('change', () => {
        selectedWeek = selW.value;
        run();
      });
    }
    const selM = document.getElementById('pfMonth');
    if (selM) {
      selM.addEventListener('change', () => {
        selectedMonth = selM.value;
        run();
      });
    }

    const clear = document.getElementById('pfClear');
    if (clear) {
      clear.addEventListener('click', () => {
        selectedTruckers = null;
        fillTruckerList();
        searchRoute = '';
        onTimeFilter = 'ALL';
        tripTypeFilter = 'ALL';
        scope = 'ALL';
        sortMode = 'overrun-desc';
        periodMode = 'all';
        if (search) search.value = '';
        if (ot) ot.value = 'ALL';
        if (scopeSel) scopeSel.value = 'ALL';
        if (sortSel) sortSel.value = 'overrun-desc';
        const ttSel = document.getElementById('pfTripType');
        if (ttSel) ttSel.value = 'ALL';
        document.querySelectorAll('[data-pf-period]').forEach(x => {
          x.classList.toggle('active', x.getAttribute('data-pf-period') === 'all');
        });
        syncPeriodUI();
        run();
      });
    }



    const tripSel = document.getElementById('pfTripType');
    if (tripSel) {
      tripSel.addEventListener('change', () => {
        tripTypeFilter = tripSel.value || 'ALL';
        run();
      });
    }


    // Multi-select trucker dropdown
    fillTruckerList();
    const pfToggle = document.getElementById('pfTruckerToggle');
    const pfPanel = document.getElementById('pfTruckerPanel');
    if (pfToggle && pfPanel) {
      pfToggle.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        const open = pfPanel.classList.contains('hidden');
        // close other panels first
        document.querySelectorAll('.wm-dd-panel').forEach(function (p) {
          if (p !== pfPanel) p.classList.add('hidden');
        });
        pfPanel.classList.toggle('hidden', !open);
      });
    }
    const pfAll = document.getElementById('pfTruckerAll');
    if (pfAll) {
      pfAll.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        document.querySelectorAll('#pfTruckerList input[type=checkbox]').forEach(function (c) { c.checked = true; });
        selectedTruckers = null;
        updateTruckerToggleLabel();
      });
    }
    const pfNone = document.getElementById('pfTruckerNone');
    if (pfNone) {
      pfNone.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        document.querySelectorAll('#pfTruckerList input[type=checkbox]').forEach(function (c) { c.checked = false; });
        selectedTruckers = new Set();
        updateTruckerToggleLabel();
      });
    }
    // Single shared outside-click closer (once)
    if (!window.__mttWmDdCloser) {
      window.__mttWmDdCloser = true;
      document.addEventListener('click', function (e) {
        if (e.target.closest && e.target.closest('.wm-dd')) return;
        document.querySelectorAll('.wm-dd-panel').forEach(function (p) {
          p.classList.add('hidden');
        });
      });
    }

    const btnExpF = document.getElementById('btnPfExportFeas');
    if (btnExpF) btnExpF.addEventListener('click', () => exportFeasibilityTable());
    const btnExpP = document.getElementById('btnPfExportPlan');
    if (btnExpP) btnExpP.addEventListener('click', () => exportPlanTable());
    const tdClose = document.getElementById('pfTdClose');
    if (tdClose) tdClose.addEventListener('click', closeTruckerDetail);
    const expD = document.getElementById('pfTdExpandDaily');
    const expW = document.getElementById('pfTdExpandWeekly');
    const expClose = document.getElementById('pfChartExpandClose');
    const expOv = document.getElementById('pfChartExpandOverlay');
    if (expD) expD.addEventListener('click', function (e) { e.stopPropagation(); openChartExpand('daily'); });
    if (expW) expW.addEventListener('click', function (e) { e.stopPropagation(); openChartExpand('weekly'); });
    if (expClose) expClose.addEventListener('click', closeChartExpand);
    if (expOv) expOv.addEventListener('click', function (e) { if (e.target === expOv) closeChartExpand(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeChartExpand();
    });

    syncPeriodUI();
  }

  async function ensureExcelJS() {
    if (typeof ExcelJS !== 'undefined') return;
    await new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function thinBorder() {
    const b = { style: 'thin', color: { argb: 'FFBDBDBD' } };
    return { top: b, left: b, bottom: b, right: b };
  }

  function styleHeaderRow(row) {
    row.eachCell(function (cell) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC00000' } };
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = thinBorder();
    });
    row.height = 22;
  }

  function styleDataRow(row, alt) {
    row.eachCell(function (cell) {
      cell.border = thinBorder();
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      if (alt) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F5F5' } };
    });
  }

  async function downloadWorkbook(wb, filename) {
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }


  function safeSheetName(name, used) {
    let base = String(name || 'Sheet').replace(/[\\/*?:\[\]]/g, ' ').trim() || 'Sheet';
    if (base.length > 28) base = base.slice(0, 28);
    let n = base, i = 2;
    while (used.has(n.toLowerCase())) {
      const suffix = '_' + i;
      n = (base.slice(0, Math.max(1, 31 - suffix.length)) + suffix);
      i++;
    }
    used.add(n.toLowerCase());
    return n;
  }

  function writeFeasSheet(wb, sheetName, rows, usedNames) {
    const name = safeSheetName(sheetName, usedNames);
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 2 }] });
    ws.mergeCells(1, 1, 1, 14);
    const title = ws.getCell(1, 1);
    title.value = 'Plan Feasibility · ' + sheetName;
    title.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
    title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC00000' } };
    title.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(1).height = 24;
    const headers = ['#', 'Route', 'Trucker', 'Region', 'Trip type', 'Scope', 'Trips', 'On Time', 'Not On Time',
      'Avg Plan TT', 'Avg Actual TT', 'Avg Diff (hrs)', 'Slower than plan', 'Status'];
    const hr = ws.addRow(headers);
    styleHeaderRow(hr);
    rows.forEach(function (r, i) {
      const status = r.avgDiff > 15 || r.pctOver >= 0.4 ? 'Tight / over plan'
        : (r.avgDiff > 5 || r.pctOver >= 0.25 ? 'Watch' : 'OK');
      const row = ws.addRow([
        i + 1, r.route, r.trucker || '', r.region, tripTypeLabel(r.tripType), r.type, r.trips, r.onTime, r.late,
        r.avgPlan, r.avgActual, r.avgDiff, r.pctOver, status
      ]);
      styleDataRow(row, i % 2 === 1);
      row.getCell(10).numFmt = '0.00';
      row.getCell(11).numFmt = '0.00';
      row.getCell(12).numFmt = '0.00';
      row.getCell(13).numFmt = '0.0%';
    });
    [6, 14, 14, 12, 12, 10, 8, 10, 12, 12, 12, 12, 14, 14].forEach(function (w, i) {
      ws.getColumn(i + 1).width = w;
    });
  }

  function writePlanSheet(wb, sheetName, rows, usedNames) {
    const name = safeSheetName(sheetName, usedNames);
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 2 }] });
    ws.mergeCells(1, 1, 1, 12);
    const title = ws.getCell(1, 1);
    title.value = 'Plan TT by Route · ' + sheetName;
    title.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
    title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC00000' } };
    title.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(1).height = 24;
    const headers = ['#', 'Route', 'Trucker', 'Region', 'Trip type', 'Scope', 'Trips',
      'Min Plan', 'Mode Plan', 'Max Plan', 'Avg Plan', 'Distinct plans'];
    const hr = ws.addRow(headers);
    styleHeaderRow(hr);
    rows.forEach(function (r, i) {
      const row = ws.addRow([
        i + 1, r.route, r.trucker || '', r.region, tripTypeLabel(r.tripType), r.type, r.trips,
        r.minPlan, r.modePlan, r.maxPlan, r.avgPlan, r.distinctPlans
      ]);
      styleDataRow(row, i % 2 === 1);
      [8, 9, 10, 11].forEach(function (c) { row.getCell(c).numFmt = '0.00'; });
    });
    [6, 14, 14, 12, 12, 10, 8, 12, 12, 12, 12, 12].forEach(function (w, i) {
      ws.getColumn(i + 1).width = w;
    });
  }

  function writeSummarySheet(wb, baseRows, usedNames) {
    const name = safeSheetName('Summary', usedNames);
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 2 }] });
    ws.mergeCells(1, 1, 1, 10);
    const title = ws.getCell(1, 1);
    title.value = 'Selected trucker summary';
    title.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
    title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC00000' } };
    title.alignment = { horizontal: 'center', vertical: 'middle' };
    const headers = ['Trucker', 'Trips', 'Routes', 'On Time', 'Late', 'Travel time rate',
      'Avg Plan', 'Avg Actual', 'vs Plan', 'Slower than plan'];
    const hr = ws.addRow(headers);
    styleHeaderRow(hr);
    let names;
    if (selectedTruckers && selectedTruckers.size) names = [...selectedTruckers].sort();
    else names = listTruckers(baseRows);
    names.forEach(function (n, i) {
      const rows = baseRows.filter(r => (String(r.trucker || '').trim() || '(blank)') === n);
      const s = summarizeTrucker(n, rows);
      const row = ws.addRow([
        s.trucker, s.trips, s.routes, s.onTime, s.late, s.ttRate,
        s.avgPlan, s.avgActual, s.avgDiff, s.pctOver
      ]);
      styleDataRow(row, i % 2 === 1);
      row.getCell(6).numFmt = '0.0%';
      row.getCell(7).numFmt = '0.00';
      row.getCell(8).numFmt = '0.00';
      row.getCell(9).numFmt = '0.00';
      row.getCell(10).numFmt = '0.0%';
    });
    [18, 10, 10, 10, 10, 10, 12, 12, 12, 14].forEach(function (w, i) {
      ws.getColumn(i + 1).width = w;
    });
  }


  function writeTruckerDetailSheet(wb, truckerName, tripRows, routeAgg, usedNames) {
    const name = safeSheetName(truckerName, usedNames);
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 2 }] });
    const s = summarizeTrucker(truckerName, tripRows);
    const daily = buildDailyTrend(tripRows);
    const weekly = buildWeeklyTrend(tripRows);

    // Title
    ws.mergeCells(1, 1, 1, 12);
    const title = ws.getCell(1, 1);
    title.value = 'Plan Feasibility · ' + truckerName;
    title.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
    title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC00000' } };
    title.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(1).height = 24;

    // KPI block
    ws.addRow(['Trucker summary']);
    ws.getRow(2).font = { bold: true, color: { argb: 'FFB71C1C' } };
    const kpiHeader = ws.addRow(['Trucker', 'Total trips', 'On time', 'Late', 'Travel time rate', 'Routes', 'Avg plan (hrs)', 'Avg actual (hrs)', 'vs plan (hrs)', 'Slower than plan']);
    styleHeaderRow(kpiHeader);
    const kpiRow = ws.addRow([
      s.trucker, s.trips, s.onTime, s.late, s.ttRate, s.routes, s.avgPlan, s.avgActual, s.avgDiff, s.pctOver
    ]);
    styleDataRow(kpiRow, false);
    kpiRow.getCell(5).numFmt = '0.0%';
    kpiRow.getCell(7).numFmt = '0.00';
    kpiRow.getCell(8).numFmt = '0.00';
    kpiRow.getCell(9).numFmt = '0.00';
    kpiRow.getCell(10).numFmt = '0.0%';

    ws.addRow([]);
    ws.addRow(['Routes run by trucker']);
    ws.lastRow.font = { bold: true, color: { argb: 'FFB71C1C' } };
    const rh = ws.addRow(['#', 'Route', 'Region', 'Trip type', 'Trips', 'On Time', 'Late', 'Travel time rate', 'Avg Plan', 'Avg Actual', 'vs Plan', 'Status']);
    styleHeaderRow(rh);
    (routeAgg || []).forEach(function (r, i) {
      const row = ws.addRow([
        i + 1, r.route, r.region, tripTypeLabel(r.tripType), r.trips, r.onTime, r.late,
        (r.trips ? r.onTime / r.trips : 0), r.avgPlan, r.avgActual, r.avgDiff, statusOfRouteRow(r)
      ]);
      styleDataRow(row, i % 2 === 1);
      row.getCell(8).numFmt = '0.0%';
      row.getCell(9).numFmt = '0.00';
      row.getCell(10).numFmt = '0.00';
      row.getCell(11).numFmt = '0.00';
    });

    ws.addRow([]);
    ws.addRow(['Daily trend']);
    ws.lastRow.font = { bold: true, color: { argb: 'FFB71C1C' } };
    const dh = ws.addRow(['Date', 'Trips', 'On time', 'Late', 'Travel time rate']);
    styleHeaderRow(dh);
    daily.forEach(function (d, i) {
      const row = ws.addRow([d.dateKey, d.trips, d.onTime, d.late, d.rate]);
      styleDataRow(row, i % 2 === 1);
      row.getCell(5).numFmt = '0.0%';
    });

    ws.addRow([]);
    ws.addRow(['Weekly trend']);
    ws.lastRow.font = { bold: true, color: { argb: 'FFB71C1C' } };
    const wh = ws.addRow(['Week', 'Trips', 'On time', 'Late', 'Travel time rate']);
    styleHeaderRow(wh);
    weekly.forEach(function (d, i) {
      const row = ws.addRow([d.week, d.trips, d.onTime, d.late, d.rate]);
      styleDataRow(row, i % 2 === 1);
      row.getCell(5).numFmt = '0.0%';
    });

    [6, 16, 12, 12, 10, 10, 10, 12, 12, 12, 12, 16].forEach(function (w, i) {
      ws.getColumn(i + 1).width = w;
    });
  }

  async function exportFeasibilityTable() {
    if (!lastAgg || !lastAgg.length) {
      alert('No feasibility rows to export. Apply filters first.');
      return;
    }
    try {
      await ensureExcelJS();
      const wb = new ExcelJS.Workbook();
      wb.creator = 'Mainline Travel Time Analyzer';
      const used = new Set();
      const base = lastRows || [];
      writeSummarySheet(wb, base, used);

      writeFeasSheet(wb, 'All selected', lastAgg, used);

      // One detailed sheet per trucker: KPI + routes + daily/weekly trend
      const byTrRows = {};
      (lastRows || []).forEach(function (r) {
        const k = String(r.trucker || '').trim() || '(blank)';
        if (!byTrRows[k]) byTrRows[k] = [];
        byTrRows[k].push(r);
      });
      let names = Object.keys(byTrRows).sort(function (a, b) { return a.localeCompare(b); });
      if (selectedTruckers && selectedTruckers.size) {
        names = names.filter(function (n) { return selectedTruckers.has(n); });
      }
      // Cap sheets if huge (safety)
      names.slice(0, 40).forEach(function (n) {
        const tripRows = byTrRows[n] || [];
        const routeAgg = aggregateByRoute(tripRows).sort(function (a, b) {
          return (b.late - a.late) || (b.trips - a.trips);
        });
        writeTruckerDetailSheet(wb, n, tripRows, routeAgg, used);
      });
      await downloadWorkbook(wb, 'Plan_Feasibility_by_Trucker.xlsx');
    } catch (err) {
      console.error(err);
      alert('Export failed: ' + (err && err.message ? err.message : err));
    }
  }

  async function exportPlanTable() {
    if (!lastPlanAgg || !lastPlanAgg.length) {
      alert('No plan TT rows to export. Apply filters first.');
      return;
    }
    try {
      await ensureExcelJS();
      const wb = new ExcelJS.Workbook();
      wb.creator = 'Mainline Travel Time Analyzer';
      const used = new Set();
      const base = lastRows || [];
      writeSummarySheet(wb, base, used);
      writePlanSheet(wb, 'All selected', lastPlanAgg, used);
      const byTr = {};
      lastPlanAgg.forEach(function (r) {
        const k = r.trucker || '(blank)';
        if (!byTr[k]) byTr[k] = [];
        byTr[k].push(r);
      });
      Object.keys(byTr).sort(function (a, b) { return a.localeCompare(b); }).forEach(function (n) {
        writePlanSheet(wb, n, byTr[n], used);
      });
      await downloadWorkbook(wb, 'Plan_TT_by_Trucker.xlsx');
    } catch (err) {
      console.error(err);
      alert('Export failed: ' + (err && err.message ? err.message : err));
    }
  }

  return { init, onDataReady, run };
})();
