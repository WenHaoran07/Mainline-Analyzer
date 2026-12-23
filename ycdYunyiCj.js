/* ==========================================================================
   MODULE: YUNYI & CJ DEPARTURE MONITOR
   Same share logic / UI as Mainline & Loading Rate Yunyi tabs.
   File: Transportation Comprehensive Report
   Date basis: Actual Truck Departure Time (col AF)
   Trucker: Carrier's full name (R) + abbreviation (S)
   Own vs 3PL: Carrier column (CD) = Own | Third party
   ========================================================================== */
const YcdYunyiCj = (() => {
  let mode = 'threeMonths'; // daily|weekly|monthly|range|specific|threeMonths
  let specificKey = '';
  let rangeFrom = '';
  let rangeTo = '';
  let wired = false;
  let lang = 'en'; // 'en' | 'zh'
  let chartPie = null;
  let chartBar = null;
  let chartTrend = null;
  let trendMode = 'day7'; // day7 | week8 | month

  const YUNYI_RE = /YUNYI/i;
  const CJ_RE = /CJ\s*SMART|CJSMART|\bCJ\b/i;
  const OWN_RE = /OWN\s*TRUCK|自有|SELU|SWL|NELU\s*FLEET|NCR\s*FLEET|NWL\s*FLEET/i;

  const I18N = {
    en: {
      title: 'Yunyi & CJ Dispatches',
      tag: 'Dispatches · Share',
      subtitle: 'Dispatches by Yunyi & CJ Smart · date = Actual departure (op-day 18:00 cut-off) · Carrier Name (AB) · Own/3PL (AC)',
      mode3m: '3 months',
      modeMonthly: 'Monthly',
      modeWeekly: 'Weekly',
      modeDaily: 'Daily',
      modeSpecific: 'Specific',
      modeRange: 'Range',
      period: 'Period',
      from: 'From',
      to: 'To',
      apply: 'Apply',
      export: '⬇ Export Excel',
      header: 'Header',
      company: 'Company',
      type: 'Type',
      trips: 'Trips',
      share: 'Share',
      delta: 'Δ',
      luzVis: 'Luzon=VisMin',
      others: 'Others',
      total: 'Total',
      plIncl: 'Yunyi 3PL (incl. CJ Smart)',
      plExcl: 'Other 3PL (ex-Yunyi & CJ)',
      footer: 'Yunyi + CJ Smart · share of all 3PL',
      pieTitle: 'Dispatch mix',
      barTitle: 'Dispatches by period',
      trendTitle: 'Dispatch trend',
      trendDay7: 'Last 7 days',
      trendWeek8: 'Last 8 weeks',
      trendMonth: 'All months',
      metricYunyi: 'Yunyi dispatches',
      metricCJ: 'CJ Smart dispatches',
      metricBoth: 'Yunyi + CJ Smart',
      metric3pl: 'All 3PL',
      metricGrand: 'All dispatches',
      noPeriod: 'No periods available. Upload data or adjust the filter.',
      needUpload: 'Upload the Transportation tracking query export (Actual departure / Carrier Name) first.',
      info: 'Mode {mode} · {n} period(s) · Date = Actual departure (op-day 18:00) · Merged share = company ÷ Grand · Total share = company ÷ 3PL',
      nothingExport: 'Nothing to export.'
    },
    zh: {
      title: 'Yunyi & CJ 发车数',
      tag: '发车数 · 占比',
      subtitle: 'Yunyi 与 CJ Smart 发车数 · 日期=实际发车时间（18:00运营日切分）· 承运商 AB · 自有/三方 = AC列',
      mode3m: '近3个月',
      modeMonthly: '月度',
      modeWeekly: '周度',
      modeDaily: '日度',
      modeSpecific: '指定',
      modeRange: '区间',
      period: '周期',
      from: '从',
      to: '到',
      apply: '应用',
      export: '⬇ 导出 Excel',
      header: '表头',
      company: '公司',
      type: '类型',
      trips: '车次',
      share: '占比',
      delta: 'Δ',
      luzVis: 'Luzon=VisMin',
      others: 'Others',
      total: 'Total',
      plIncl: 'Yunyi 3PL（含 CJ Smart）',
      plExcl: '其他3PL（不含 Yunyi & CJ）',
      footer: 'Yunyi + CJ Smart · 占全部3PL 比例',
      pieTitle: '发车占比',
      barTitle: '各周期发车数',
      trendTitle: '发车趋势',
      trendDay7: '近7天',
      trendWeek8: '近8周',
      trendMonth: '全部月份',
      metricYunyi: 'Yunyi 发车数',
      metricCJ: 'CJ Smart 发车数',
      metricBoth: 'Yunyi + CJ Smart',
      metric3pl: '全部 3PL',
      metricGrand: '全部发车',
      noPeriod: '没有可用周期。请上传数据或调整筛选。',
      needUpload: '请先上传 Transportation tracking query 导出（实际发车时间 / 承运商名称）。',
      info: '模式 {mode} · {n} 个周期 · 日期=实际发车时间（18:00运营日）· 合并占比=公司÷总计 · Total占比=公司÷3PL',
      nothingExport: '没有可导出的数据。'
    }
  };

  function t(key) {
    const pack = I18N[lang] || I18N.en;
    return pack[key] != null ? pack[key] : (I18N.en[key] || key);
  }

  function applyStaticI18n() {
    const title = document.getElementById('ycTitleText');
    if (title) title.textContent = t('title');
    const tag = document.getElementById('ycTitleTag');
    if (tag) tag.textContent = t('tag');
    const sub = document.getElementById('ycSubtitle');
    if (sub) sub.textContent = t('subtitle');
    document.querySelectorAll('[data-yc-i18n]').forEach(el => {
      const k = el.getAttribute('data-yc-i18n');
      if (k) el.textContent = t(k);
    });
    const exp = document.getElementById('btnYcExport');
    if (exp) exp.textContent = t('export');
    const pieT = document.getElementById('ycPieTitle');
    if (pieT) pieT.textContent = t('pieTitle');
    const barT = document.getElementById('ycBarTitle');
    if (barT) barT.textContent = t('barTitle');
    const trendT = document.getElementById('ycTrendTitle');
    if (trendT) trendT.textContent = t('trendTitle');
    document.querySelectorAll('[data-yc-lang]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-yc-lang') === lang);
    });
  }

  /** Series for daily / weekly / monthly trend & export sheets */
  function buildPeriodSeries(all, kind) {
    let keys = [];
    if (kind === 'day') keys = listDays(all);
    else if (kind === 'week') keys = listWeeks(all);
    else keys = listMonths(all);
    return keys.map(function (k) {
      const period = kind === 'day' ? { kind: 'day', key: k, label: k }
        : (kind === 'week' ? { kind: 'week', key: k, label: k }
          : { kind: 'month', key: k, label: monthLabel(k) });
      const st = bucket(rowsForPeriod(all, period));
      return {
        label: period.label,
        yunyi: st.yunyi.tot,
        cj: st.cj.tot,
        ycj: st.yunyi.tot + st.cj.tot,
        other: st.other3pl != null ? st.other3pl : st.plExYunyi,
        all3pl: st.all3pl != null ? st.all3pl : st.plInclYunyi,
        grand: st.grand
      };
    });
  }


  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function getAllRows() {
    if (typeof YcdFileProcessor === 'undefined') return [];
    const st = YcdFileProcessor.getState() || {};
    const all = st.allRows && st.allRows.length ? st.allRows : (st.storedRows || []);
    return all.slice();
  }

  /** Already resolved from Actual Truck Departure Time in file processor */
  function dispatchDateKey(r) {
    return r && r.dateKey ? r.dateKey : null;
  }

  function weekKey(dk) {
    if (typeof MttUtils !== 'undefined' && MttUtils.weekKey) return MttUtils.weekKey(dk); // optional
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

  function monthLabel(ym) {
    if (!ym) return '—';
    const [y, m] = ym.split('-').map(Number);
    const names = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return names[m - 1] + '-' + String(y).slice(2);
  }

  function isYunyi(r) {
    return YUNYI_RE.test(String(r.trucker || ''))
      || YUNYI_RE.test(String(r.truckerAbbr || ''))
      || YUNYI_RE.test(String(r.owner || ''));
  }
  function isCJ(r) {
    const t = String(r.trucker || '') + ' ' + String(r.truckerAbbr || '');
    const o = String(r.owner || '');
    return CJ_RE.test(t) || CJ_RE.test(o);
  }
  function isOwn(r) {
    if (r && r.ownFlag === 'OWN') return true;
    if (r && r.ownFlag === '3PL') return false;
    const flag = String(r.carrierFlag || '');
    if (/^OWN/i.test(flag.trim())) return true;
    if (/THIRD/i.test(flag)) return false;
    const o = String(r.owner || '');
    const t = String(r.trucker || '');
    if (OWN_RE.test(o) || OWN_RE.test(t)) return true;
    if (/^OWN/i.test(o) || /OWN TRUCK/i.test(o) || /\bFLEET\b/i.test(t)) {
      // NCR FLEET / SELU FLEET etc. when Carrier col missing
      if (/FLEET/i.test(t) || /FLEET/i.test(o)) return true;
    }
    return false;
  }
  function is3pl(r) {
    if (isYunyi(r) || isCJ(r)) return true;
    if (r && r.ownFlag === '3PL') return true;
    if (isOwn(r)) return false;
    const flag = String(r.carrierFlag || '');
    if (/THIRD|3\s*PL|三方/i.test(flag)) return true;
    return !isOwn(r);
  }
  function isLuzVis(r) {
    return r.routeType === 'LUZON' || r.routeType === 'VISMIN';
  }

  function bucket(rows) {
    let yL = 0, yO = 0, cL = 0, cO = 0;
    let other3pl = 0, all3pl = 0, grand = 0;
    rows.forEach(r => {
      grand++;
      const lv = isLuzVis(r);
      const y = isYunyi(r);
      const c = isCJ(r);
      // Prefer exclusive: Yunyi first, then CJ, then other 3PL
      if (y) {
        if (lv) yL++; else yO++;
        all3pl++;
      } else if (c) {
        if (lv) cL++; else cO++;
        all3pl++;
      } else if (is3pl(r)) {
        other3pl++;
        all3pl++;
      }
    });
    const yTot = yL + yO;
    const cTot = cL + cO;
    return {
      yunyi: { luz: yL, oth: yO, tot: yTot },
      cj: { luz: cL, oth: cO, tot: cTot },
      // Yunyi 3PL including CJ Smart = Yunyi + CJ dispatch total
      yunyi3plInclCj: yTot + cTot,
      plExYunyi: other3pl + cTot, // legacy: 3PL without Yunyi only
      other3pl: other3pl,
      plInclYunyi: all3pl, // all 3PL
      all3pl: all3pl,
      grand
    };
  }

  function pct(n, d) {
    if (!d) return null;
    return n / d;
  }
  function fmtPct(p) {
    if (p == null || isNaN(p)) return '—';
    return (p * 100).toFixed(1) + '%';
  }
  function fmtDelta(p) {
    if (p == null || isNaN(p)) return '';
    const v = (p * 100);
    const sign = v > 0 ? '+' : '';
    return sign + v.toFixed(1) + '%';
  }

  function listDays(rows) {
    return [...new Set(rows.map(r => dispatchDateKey(r)).filter(Boolean))].sort();
  }
  function listWeeks(rows) {
    return [...new Set(rows.map(r => weekKey(dispatchDateKey(r))).filter(Boolean))].sort();
  }
  function listMonths(rows) {
    return [...new Set(rows.map(r => monthKey(dispatchDateKey(r))).filter(Boolean))].sort();
  }

  function rowsForPeriod(all, period) {
    if (!period) return [];
    if (period.kind === 'day') return all.filter(r => dispatchDateKey(r) === period.key);
    if (period.kind === 'week') return all.filter(r => weekKey(dispatchDateKey(r)) === period.key);
    if (period.kind === 'month') return all.filter(r => monthKey(dispatchDateKey(r)) === period.key);
    if (period.kind === 'range') {
      const a = period.from <= period.to ? period.from : period.to;
      const b = period.from <= period.to ? period.to : period.from;
      return all.filter(r => {
        const dk = dispatchDateKey(r);
        return dk && dk >= a && dk <= b;
      });
    }
    return [];
  }

  function periodsToShow(all) {
    const days = listDays(all);
    const weeks = listWeeks(all);
    const months = listMonths(all);

    if (mode === 'threeMonths') {
      const last3 = months.slice(-3);
      return last3.map(m => ({ kind: 'month', key: m, label: monthLabel(m) }));
    }
    if (mode === 'daily' || mode === 'specific') {
      const key = specificKey || (days.length ? days[days.length - 1] : '');
      if (!key) return [];
      return [{ kind: 'day', key, label: key }];
    }
    if (mode === 'weekly') {
      const key = specificKey || (weeks.length ? weeks[weeks.length - 1] : '');
      if (!key) return [];
      return [{ kind: 'week', key, label: key }];
    }
    if (mode === 'monthly') {
      const key = specificKey || (months.length ? months[months.length - 1] : '');
      if (!key) return [];
      return [{ kind: 'month', key, label: monthLabel(key) }];
    }
    if (mode === 'range') {
      if (!rangeFrom || !rangeTo) return [];
      return [{
        kind: 'range',
        from: rangeFrom,
        to: rangeTo,
        label: rangeFrom === rangeTo ? rangeFrom : (rangeFrom + ' → ' + rangeTo)
      }];
    }
    return [];
  }

  function buildColumns(all) {
    return periodsToShow(all).map(p => ({
      period: p,
      label: p.label,
      stats: bucket(rowsForPeriod(all, p))
    }));
  }

  function renderTable(cols) {
    const host = document.getElementById('ycTable');
    if (!host) return;
    if (!cols.length) {
      host.innerHTML = '<p class="section-note">' + esc(t('noPeriod')) + '</p>';
      return;
    }

    // Header
    let h = '<div class="table-scroll yc-scroll"><table class="yc-table">';
    h += '<thead>';
    h += '<tr class="yc-head-1"><th colspan="2" class="yc-corner">表头 / Header</th>';
    cols.forEach(c => {
      h += '<th colspan="2" class="yc-period">' + esc(c.label) + '</th>';
    });
    if (cols.length >= 2) h += '<th class="yc-delta">Δ last</th>';
    h += '</tr>';
    h += '<tr class="yc-head-2"><th>公司</th><th>类型</th>';
    cols.forEach(() => {
      h += '<th>车次</th><th>占比</th>';
    });
    if (cols.length >= 2) h += '<th></th>';
    h += '</tr></thead><tbody>';

    function shareGrand(st) {
      // company total / grand — used on Luzon/Others band like sample 16.3%
      return pct(st.yunyi.tot, st.grand);
    }
    function sharePl(st, n) {
      return pct(n, st.plInclYunyi);
    }

    // Yunyi block
    h += rowCompanyStart('Yunyi', cols.length, cols.length >= 2);
    h += rowType('Luzon=VisMin', cols, s => s.yunyi.luz, (s, n) => shareGrand(s), true);
    h += rowType('Others', cols, s => s.yunyi.oth, (s, n) => null, false);
    h += rowTypeTotal('Total', cols, s => s.yunyi.tot, (s, n) => sharePl(s, n), true);
    h += rowCompanyEnd();

    // CJ block
    h += rowCompanyStart('CJ', cols.length, cols.length >= 2);
    h += rowType('Luzon=VisMin', cols, s => s.cj.luz, (s, n) => shareGrand(s), true);
    h += rowType('Others', cols, s => s.cj.oth, (s, n) => null, false);
    h += rowTypeTotal('Total', cols, s => s.cj.tot, (s, n) => sharePl(s, n), true);
    h += rowCompanyEnd();

    // Total block
    h += rowCompanyStart('Total', cols.length, cols.length >= 2);
    h += rowTypeTotal('Total', cols, s => s.grand, () => null, false);
    h += rowType('（含yunyi）3PL', cols, s => s.plInclYunyi, (s, n) => pct(n, s.grand), false);
    h += rowType('3PL (ex-Yunyi)', cols, s => s.plExYunyi, () => null, false);
    h += rowCompanyEnd();

    // Footer Yunyi&CJ / 3PL-incl
    h += '<tr class="yc-footer">';
    h += '<td colspan="2"><strong>Yunyi &amp; CJ</strong> / （含yunyi）3PL</td>';
    cols.forEach((c, i) => {
      const s = c.stats;
      const p = pct(s.yunyi.tot + s.cj.tot, s.plInclYunyi);
      h += '<td colspan="2" class="yc-pct">' + fmtPct(p) + '</td>';
    });
    if (cols.length >= 2) {
      const a = cols[cols.length - 2].stats;
      const b = cols[cols.length - 1].stats;
      const pa = pct(a.yunyi.tot + a.cj.tot, a.plInclYunyi);
      const pb = pct(b.yunyi.tot + b.cj.tot, b.plInclYunyi);
      const d = (pa != null && pb != null) ? (pb - pa) : null;
      h += '<td class="yc-delta-cell">' + fmtDelta(d) + '</td>';
    }
    h += '</tr>';

    h += '</tbody></table></div>';
    host.innerHTML = h;

    function rowCompanyStart(name, nCols, hasDelta) {
      return '';
    }
    function rowCompanyEnd() { return ''; }

    function rowType(label, cols, valFn, pctFn, showPctOnFirstOfPair) {
      let r = '<tr>';
      r += '<td class="yc-co"></td><td class="yc-type">' + esc(label) + '</td>';
      cols.forEach((c, i) => {
        const s = c.stats;
        const n = valFn(s);
        const p = pctFn ? pctFn(s, n) : null;
        r += '<td class="yc-num">' + (n || 0).toLocaleString() + '</td>';
        if (showPctOnFirstOfPair && p != null) {
          r += '<td class="yc-pct" rowspan="2">' + fmtPct(p) + '</td>';
        } else if (!showPctOnFirstOfPair && pctFn && pctFn !== null) {
          // Others row — empty 占比 if pair already rowspan'd
          // If pctFn returns null intentionally for others in pair mode, skip cell
          r += ''; // rowspan covers it
        } else {
          r += '<td class="yc-pct">' + (p != null ? fmtPct(p) : '') + '</td>';
        }
      });
      // Fix: rowspan approach is messy in string builder when second row shouldn't add td
      // Rebuild simpler without rowspan for reliability
      return r;
    }
    function rowTypeTotal(label, cols, valFn, pctFn, isCoTotal) {
      return '';
    }
  }

  // Cleaner table builder (no broken rowspan)
  function renderTable2(cols) {
    const host = document.getElementById('ycTable');
    if (!host) return;
    if (!cols.length) {
      host.innerHTML = '<p class="section-note">' + esc(t('noPeriod')) + '</p>';
      return;
    }
    const hasDelta = cols.length >= 2;
    let h = '<div class="table-scroll yc-scroll"><table class="yc-table">';
    h += '<thead><tr class="yc-head-1"><th colspan="2">' + esc(t('header')) + '</th>';
    cols.forEach(c => { h += '<th colspan="2">' + esc(c.label) + '</th>'; });
    if (hasDelta) h += '<th>' + esc(t('delta')) + '</th>';
    h += '</tr><tr class="yc-head-2"><th>' + esc(t('company')) + '</th><th>' + esc(t('type')) + '</th>';
    cols.forEach(() => { h += '<th>' + esc(t('trips')) + '</th><th>' + esc(t('share')) + '</th>'; });
    if (hasDelta) h += '<th></th>';
    h += '</tr></thead><tbody>';

    function addCoRows(coName, getLuz, getOth, getTot, pctBandFn, pctTotFn) {
      // Luzon=VisMin — share cell rowspan=2 merges with Others (company total ÷ grand)
      h += '<tr>';
      h += '<td class="yc-co" rowspan="3"><strong>' + esc(coName) + '</strong></td>';
      h += '<td class="yc-type">' + esc(t('luzVis')) + '</td>';
      cols.forEach(c => {
        const n = getLuz(c.stats);
        const band = pctBandFn(c.stats);
        h += '<td class="yc-num">' + n.toLocaleString() + '</td>';
        h += '<td class="yc-pct yc-share-merge" rowspan="2"><strong>' + fmtPct(band) + '</strong></td>';
      });
      if (hasDelta) {
        // delta on band % (last two periods)
        const sa = cols[cols.length - 2].stats;
        const sb = cols[cols.length - 1].stats;
        const pa = pctBandFn(sa);
        const pb = pctBandFn(sb);
        const d = (pa != null && pb != null) ? (pb - pa) : null;
        h += '<td class="yc-delta-cell" rowspan="2">' + fmtDelta(d) + '</td>';
      }
      h += '</tr>';
      // Others — trips only; share already merged above
      h += '<tr>';
      h += '<td class="yc-type">' + esc(t('others')) + '</td>';
      cols.forEach(c => {
        const n = getOth(c.stats);
        h += '<td class="yc-num">' + n.toLocaleString() + '</td>';
      });
      h += '</tr>';
      // Total — share = company ÷ 3PL (incl. Yunyi)
      h += '<tr class="yc-total-row">';
      h += '<td class="yc-type"><strong>' + esc(t('total')) + '</strong></td>';
      cols.forEach(c => {
        const n = getTot(c.stats);
        h += '<td class="yc-num"><strong>' + n.toLocaleString() + '</strong></td>';
        h += '<td class="yc-pct"><strong>' + fmtPct(pctTotFn(c.stats, n)) + '</strong></td>';
      });
      if (hasDelta) {
        const sa = cols[cols.length - 2].stats;
        const sb = cols[cols.length - 1].stats;
        const pa = pctTotFn(sa, getTot(sa));
        const pb = pctTotFn(sb, getTot(sb));
        const d = (pa != null && pb != null) ? (pb - pa) : null;
        h += '<td class="yc-delta-cell">' + fmtDelta(d) + '</td>';
      }
      h += '</tr>';
    }

    addCoRows(
      'Yunyi',
      s => s.yunyi.luz, s => s.yunyi.oth, s => s.yunyi.tot,
      s => pct(s.yunyi.tot, s.grand),
      (s, n) => pct(n, s.plInclYunyi)
    );
    addCoRows(
      'CJ',
      s => s.cj.luz, s => s.cj.oth, s => s.cj.tot,
      s => pct(s.cj.tot, s.grand),
      (s, n) => pct(n, s.plInclYunyi)
    );

    // Total section
    h += '<tr>';
    h += '<td class="yc-co" rowspan="3"><strong>Total</strong></td>';
    h += '<td class="yc-type"><strong>' + esc(t('total')) + '</strong></td>';
    cols.forEach(c => {
      h += '<td class="yc-num"><strong>' + c.stats.grand.toLocaleString() + '</strong></td>';
      h += '<td class="yc-pct"></td>';
    });
    if (hasDelta) {
      const a = cols[cols.length - 2].stats.grand;
      const b = cols[cols.length - 1].stats.grand;
      h += '<td class="yc-delta-cell">' + (b - a).toLocaleString() + '</td>';
    }
    h += '</tr>';

    // Yunyi 3PL including CJ Smart = Yunyi dispatches + CJ Smart dispatches
    h += '<tr class="yc-total-row">';
    h += '<td class="yc-type"><strong>' + esc(t('plIncl')) + '</strong></td>';
    cols.forEach(c => {
      const n = (c.stats.yunyi3plInclCj != null)
        ? c.stats.yunyi3plInclCj
        : (c.stats.yunyi.tot + c.stats.cj.tot);
      h += '<td class="yc-num"><strong>' + n.toLocaleString() + '</strong></td>';
      h += '<td class="yc-pct"><strong>' + fmtPct(pct(n, c.stats.grand)) + '</strong></td>';
    });
    if (hasDelta) {
      const a = cols[cols.length - 2].stats;
      const b = cols[cols.length - 1].stats;
      const na = a.yunyi.tot + a.cj.tot;
      const nb = b.yunyi.tot + b.cj.tot;
      h += '<td class="yc-delta-cell">' + (nb - na).toLocaleString() + '</td>';
    }
    h += '</tr>';

    h += '<tr>';
    h += '<td class="yc-type">' + esc(t('plExcl')) + '</td>';
    cols.forEach(c => {
      const n = c.stats.other3pl != null ? c.stats.other3pl : c.stats.plExYunyi;
      h += '<td class="yc-num">' + n.toLocaleString() + '</td>';
      h += '<td class="yc-pct">' + fmtPct(pct(n, c.stats.grand)) + '</td>';
    });
    if (hasDelta) {
      const a = cols[cols.length - 2].stats;
      const b = cols[cols.length - 1].stats;
      const na = a.other3pl != null ? a.other3pl : a.plExYunyi;
      const nb = b.other3pl != null ? b.other3pl : b.plExYunyi;
      h += '<td class="yc-delta-cell">' + (nb - na).toLocaleString() + '</td>';
    }
    h += '</tr>';

    // Footer
    h += '<tr class="yc-footer"><td colspan="2"><strong>' + esc(t('footer')) + '</strong></td>';
    cols.forEach(c => {
      const p = pct(c.stats.yunyi.tot + c.stats.cj.tot, c.stats.plInclYunyi);
      h += '<td colspan="2" class="yc-pct"><strong>' + fmtPct(p) + '</strong></td>';
    });
    if (hasDelta) {
      const a = cols[cols.length - 2].stats;
      const b = cols[cols.length - 1].stats;
      const pa = pct(a.yunyi.tot + a.cj.tot, a.plInclYunyi);
      const pb = pct(b.yunyi.tot + b.cj.tot, b.plInclYunyi);
      h += '<td class="yc-delta-cell"><strong>' + fmtDelta(pa != null && pb != null ? pb - pa : null) + '</strong></td>';
    }
    h += '</tr>';

    h += '</tbody></table></div>';
    host.innerHTML = h;
  }

  function syncPeriodUI() {
    const wrap = document.getElementById('ycSpecificWrap');
    const rangeWrap = document.getElementById('ycRangeWrap');
    if (wrap) wrap.classList.toggle('hidden', !(mode === 'daily' || mode === 'weekly' || mode === 'monthly' || mode === 'specific'));
    if (rangeWrap) rangeWrap.classList.toggle('hidden', mode !== 'range');

    const all = getAllRows();
    const sel = document.getElementById('ycSpecific');
    if (sel && (mode === 'daily' || mode === 'weekly' || mode === 'monthly' || mode === 'specific')) {
      let items = [];
      if (mode === 'daily' || mode === 'specific') items = listDays(all).map(d => ({ v: d, t: d }));
      else if (mode === 'weekly') items = listWeeks(all).map(w => ({ v: w, t: w }));
      else items = listMonths(all).map(m => ({ v: m, t: monthLabel(m) }));
      const prev = specificKey || (items.length ? items[items.length - 1].v : '');
      sel.innerHTML = items.map(i => '<option value="' + esc(i.v) + '">' + esc(i.t) + '</option>').join('');
      if (prev && items.some(i => i.v === prev)) {
        sel.value = prev;
        specificKey = prev;
      } else if (items.length) {
        specificKey = items[items.length - 1].v;
        sel.value = specificKey;
      }
    }
    const df = document.getElementById('ycDateFrom');
    const dt = document.getElementById('ycDateTo');
    if (df && dt && mode === 'range') {
      const days = listDays(all);
      const opts = days.map(d => '<option value="' + esc(d) + '">' + esc(d) + '</option>').join('');
      df.innerHTML = opts;
      dt.innerHTML = opts;
      if (rangeFrom && days.includes(rangeFrom)) df.value = rangeFrom;
      else if (days.length) { rangeFrom = days[0]; df.value = rangeFrom; }
      if (rangeTo && days.includes(rangeTo)) dt.value = rangeTo;
      else if (days.length) { rangeTo = days[days.length - 1]; dt.value = rangeTo; }
    }
  }


  function destroyChart(ch) {
    if (ch) { try { ch.destroy(); } catch (e) {} }
    return null;
  }

  /** Focus stats: last column when multi-period, else the only period */
  function focusStats(cols) {
    if (!cols.length) return null;
    return cols[cols.length - 1].stats;
  }

  function renderMetrics(cols) {
    const el = document.getElementById('ycMetrics');
    if (!el) return;
    const s = focusStats(cols);
    if (!s) {
      el.innerHTML = '';
      return;
    }
    const both = s.yunyi.tot + s.cj.tot;
    el.innerHTML =
      '<div class="metric d490-metric-hero">' +
        '<div class="label">' + esc(t('metricYunyi')) + '</div>' +
        '<div class="value">' + s.yunyi.tot.toLocaleString() + '</div>' +
        '<div class="diff neutral">Luzon=VisMin ' + s.yunyi.luz + ' · Others ' + s.yunyi.oth + '</div>' +
      '</div>' +
      '<div class="metric d490-metric-hero">' +
        '<div class="label">' + esc(t('metricCJ')) + '</div>' +
        '<div class="value">' + s.cj.tot.toLocaleString() + '</div>' +
        '<div class="diff neutral">Luzon=VisMin ' + s.cj.luz + ' · Others ' + s.cj.oth + '</div>' +
      '</div>' +
      '<div class="metric highlight-up">' +
        '<div class="label">' + esc(t('metricBoth')) + '</div>' +
        '<div class="value">' + both.toLocaleString() + '</div>' +
        '<div class="diff neutral">' + esc(t('plIncl')) + '</div>' +
      '</div>' +
      '<div class="metric">' +
        '<div class="label">' + esc(t('metric3pl')) + '</div>' +
        '<div class="value">' + (s.all3pl || s.plInclYunyi).toLocaleString() + '</div>' +
      '</div>' +
      '<div class="metric">' +
        '<div class="label">' + esc(t('metricGrand')) + '</div>' +
        '<div class="value">' + s.grand.toLocaleString() + '</div>' +
      '</div>';
  }

  function renderTrendChart(all) {
    chartTrend = destroyChart(chartTrend);
    if (typeof Chart === 'undefined') return;
    const el = document.getElementById('ycChartTrend');
    if (!el) return;

    let series = [];
    if (trendMode === 'day7') {
      series = buildPeriodSeries(all, 'day').slice(-7);
    } else if (trendMode === 'week8') {
      series = buildPeriodSeries(all, 'week').slice(-8);
    } else {
      series = buildPeriodSeries(all, 'month');
    }
    if (!series.length) return;

    if (typeof ChartDataLabels !== 'undefined' && !Chart._ycDatalabelsReg) {
      Chart.register(ChartDataLabels);
      Chart._ycDatalabelsReg = true;
    }

    chartTrend = new Chart(el, {
      type: 'bar',
      data: {
        labels: series.map(function (s) { return s.label; }),
        datasets: [
          {
            label: 'Yunyi',
            data: series.map(function (s) { return s.yunyi; }),
            backgroundColor: '#E60012',
            borderRadius: 4,
            datalabels: {
              anchor: 'end', align: 'top', color: '#B71C1C',
              font: { weight: '700', size: 11 },
              formatter: function (v) { return v ? v.toLocaleString() : ''; }
            }
          },
          {
            label: 'CJ Smart',
            data: series.map(function (s) { return s.cj; }),
            backgroundColor: '#1565C0',
            borderRadius: 4,
            datalabels: {
              anchor: 'end', align: 'top', color: '#0D47A1',
              font: { weight: '700', size: 11 },
              formatter: function (v) { return v ? v.toLocaleString() : ''; }
            }
          },
          {
            label: lang === 'zh' ? 'Yunyi+CJ 合计' : 'Yunyi + CJ',
            data: series.map(function (s) { return s.ycj; }),
            type: 'line',
            borderColor: '#F9A825',
            backgroundColor: 'transparent',
            borderWidth: 2,
            pointRadius: 5,
            pointBackgroundColor: '#F9A825',
            tension: 0.25,
            datalabels: {
              anchor: 'end', align: 'top', offset: 4, color: '#E65100',
              backgroundColor: 'rgba(255,248,225,0.92)', borderRadius: 4,
              padding: { top: 2, bottom: 2, left: 4, right: 4 },
              font: { weight: '800', size: 11 },
              formatter: function (v) { return v ? v.toLocaleString() : ''; }
            }
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 22 } },
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 12, font: { weight: '600' } } },
          datalabels: { display: true }
        },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0 }, grace: '14%' }
        }
      }
    });
  }

  function renderCharts(cols) {
    chartPie = destroyChart(chartPie);
    chartBar = destroyChart(chartBar);
    if (typeof Chart === 'undefined' || !cols.length) return;

    // Register datalabels once if the plugin is loaded
    if (typeof ChartDataLabels !== 'undefined' && !Chart._ycDatalabelsReg) {
      Chart.register(ChartDataLabels);
      Chart._ycDatalabelsReg = true;
    }

    const s = focusStats(cols);
    const pieEl = document.getElementById('ycChartPie');
    if (pieEl && s) {
      const other = s.other3pl != null ? s.other3pl : Math.max(0, (s.all3pl || s.plInclYunyi) - s.yunyi.tot - s.cj.tot);
      chartPie = new Chart(pieEl, {
        type: 'pie',
        data: {
          labels: ['Yunyi', 'CJ Smart', lang === 'zh' ? '其他3PL' : 'Other 3PL'],
          datasets: [{
            data: [s.yunyi.tot, s.cj.tot, other],
            backgroundColor: ['#E60012', '#1565C0', '#90A4AE']
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 12, font: { weight: '600' } } },
            tooltip: {
              callbacks: {
                label: function (ctx) {
                  const v = ctx.parsed || 0;
                  const sum = ctx.dataset.data.reduce(function (a, b) { return a + b; }, 0);
                  const p = sum ? ((v / sum) * 100).toFixed(1) : '0';
                  return ' ' + ctx.label + ': ' + v.toLocaleString() + ' (' + p + '%)';
                }
              }
            },
            datalabels: {
              color: '#fff',
              font: { weight: '700', size: 12 },
              textStrokeColor: 'rgba(0,0,0,0.25)',
              textStrokeWidth: 2,
              formatter: function (value, ctx) {
                if (!value) return '';
                const sum = ctx.dataset.data.reduce(function (a, b) { return a + b; }, 0);
                const p = sum ? ((value / sum) * 100).toFixed(1) : '0';
                return value.toLocaleString() + '\n' + p + '%';
              }
            }
          }
        }
      });
    }

    const barEl = document.getElementById('ycChartBar');
    if (barEl) {
      chartBar = new Chart(barEl, {
        type: 'bar',
        data: {
          labels: cols.map(function (c) { return c.label; }),
          datasets: [
            {
              label: 'Yunyi',
              data: cols.map(function (c) { return c.stats.yunyi.tot; }),
              backgroundColor: '#E60012',
              borderRadius: 4,
              datalabels: {
                anchor: 'end',
                align: 'top',
                color: '#B71C1C',
                font: { weight: '700', size: 11 },
                formatter: function (v) { return v ? v.toLocaleString() : ''; }
              }
            },
            {
              label: 'CJ Smart',
              data: cols.map(function (c) { return c.stats.cj.tot; }),
              backgroundColor: '#1565C0',
              borderRadius: 4,
              datalabels: {
                anchor: 'end',
                align: 'top',
                color: '#0D47A1',
                font: { weight: '700', size: 11 },
                formatter: function (v) { return v ? v.toLocaleString() : ''; }
              }
            },
            {
              label: lang === 'zh' ? 'Yunyi+CJ 合计' : 'Yunyi + CJ',
              data: cols.map(function (c) { return c.stats.yunyi.tot + c.stats.cj.tot; }),
              type: 'line',
              borderColor: '#F9A825',
              backgroundColor: 'transparent',
              borderWidth: 2,
              pointRadius: 5,
              pointBackgroundColor: '#F9A825',
              tension: 0.2,
              datalabels: {
                anchor: 'end',
                align: 'top',
                offset: 4,
                color: '#E65100',
                backgroundColor: 'rgba(255,248,225,0.92)',
                borderRadius: 4,
                padding: { top: 2, bottom: 2, left: 4, right: 4 },
                font: { weight: '800', size: 11 },
                formatter: function (v) { return v ? v.toLocaleString() : ''; }
              }
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          layout: { padding: { top: 18 } },
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 12, font: { weight: '600' } } },
            datalabels: { display: true }
          },
          scales: {
            y: {
              beginAtZero: true,
              ticks: { precision: 0 },
              grace: '12%'
            }
          }
        }
      });
    }
  }

  function render() {
    const all = getAllRows();
    const info = document.getElementById('ycInfo');
    if (!all.length) {
      if (info) info.textContent = t('needUpload');
      applyStaticI18n();
      const host = document.getElementById('ycTable');
      if (host) host.innerHTML = '';
      return;
    }
    syncPeriodUI();
    const cols = buildColumns(all);
    if (info) {
      const msg = t('info')
        .replace('{mode}', mode)
        .replace('{n}', String(cols.length));
      info.innerHTML = esc(msg);
    }
    applyStaticI18n();
    renderMetrics(cols);
    renderCharts(cols);
    renderTrendChart(all);
    renderTable2(cols);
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
    const b = { style: 'thin', color: { argb: 'FF000000' } };
    return { top: b, left: b, bottom: b, right: b };
  }

  function paintRed(cell) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFF0000' } };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11, name: 'Microsoft YaHei' };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = thinBorder();
  }

  function paintCell(cell, opts) {
    opts = opts || {};
    cell.border = thinBorder();
    cell.alignment = {
      horizontal: opts.h || 'center',
      vertical: 'middle',
      wrapText: !!opts.wrap
    };
    if (opts.bold) cell.font = Object.assign({ name: 'Microsoft YaHei', size: 10 }, cell.font || {}, { bold: true });
    else cell.font = Object.assign({ name: 'Microsoft YaHei', size: 10 }, cell.font || {});
    if (opts.fill) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: opts.fill } };
    }
    if (opts.color) {
      cell.font = Object.assign({}, cell.font, { color: { argb: opts.color } });
    }
  }

  async function exportExcel() {
    const all = getAllRows();
    const cols = buildColumns(all);
    if (!cols.length) {
      alert(t('nothingExport'));
      return;
    }
    try {
      await ensureExcelJS();
      const wb = new ExcelJS.Workbook();
      wb.creator = 'Yunyi & CJ Departure Monitor';
      const ws = wb.addWorksheet(lang === 'zh' ? 'YunyiCJ占比' : 'YunyiCJ Share', {
        views: [{ state: 'frozen', ySplit: 2, xSplit: 2 }]
      });

      const nP = cols.length;
      const hasDelta = nP >= 2;
      // columns: A company, B type, then pairs (trips, share) per period, optional delta
      const lastCol = 2 + nP * 2 + (hasDelta ? 1 : 0);

      // Row 1 — period headers (red)
      // A1:B1 = 表头
      ws.mergeCells(1, 1, 1, 2);
      const corner = ws.getCell(1, 1);
      corner.value = t('header');
      paintRed(corner);
      ws.getCell(1, 2).border = thinBorder();
      paintRed(ws.getCell(1, 2));

      cols.forEach(function (c, i) {
        const c0 = 3 + i * 2;
        ws.mergeCells(1, c0, 1, c0 + 1);
        const cell = ws.getCell(1, c0);
        cell.value = c.label;
        paintRed(cell);
        paintRed(ws.getCell(1, c0 + 1));
      });
      if (hasDelta) {
        const dCell = ws.getCell(1, lastCol);
        dCell.value = t('delta');
        paintRed(dCell);
      }

      // Row 2 — sub headers
      ws.getCell(2, 1).value = t('company');
      ws.getCell(2, 2).value = t('type');
      paintRed(ws.getCell(2, 1));
      paintRed(ws.getCell(2, 2));
      cols.forEach(function (c, i) {
        const c0 = 3 + i * 2;
        ws.getCell(2, c0).value = t('trips');
        ws.getCell(2, c0 + 1).value = t('share');
        paintRed(ws.getCell(2, c0));
        paintRed(ws.getCell(2, c0 + 1));
      });
      if (hasDelta) paintRed(ws.getCell(2, lastCol));

      let row = 3;

      function writeCoBlock(name, getL, getO, getT) {
        const rL = row;
        const rO = row + 1;
        const rT = row + 2;

        // Company merge 3 rows
        ws.mergeCells(rL, 1, rT, 1);
        const co = ws.getCell(rL, 1);
        co.value = name;
        paintCell(co, { bold: true, fill: 'FFFFF8E1', h: 'center' });
        paintCell(ws.getCell(rO, 1), { fill: 'FFFFF8E1' });
        paintCell(ws.getCell(rT, 1), { fill: 'FFFFF8E1' });

        // Type labels
        ws.getCell(rL, 2).value = t('luzVis');
        ws.getCell(rO, 2).value = t('others');
        ws.getCell(rT, 2).value = t('total');
        paintCell(ws.getCell(rL, 2), { h: 'center', fill: 'FFFAFAFA' });
        paintCell(ws.getCell(rO, 2), { h: 'center', fill: 'FFFAFAFA' });
        paintCell(ws.getCell(rT, 2), { bold: true, h: 'center', fill: 'FFFFF3E0' });

        cols.forEach(function (c, i) {
          const cTrips = 3 + i * 2;
          const cShare = cTrips + 1;
          const s = c.stats;
          const luz = getL(s);
          const oth = getO(s);
          const tot = getT(s);
          const band = s.grand ? tot / s.grand : null;
          const totPct = s.plInclYunyi ? tot / s.plInclYunyi : null;

          // trips
          ws.getCell(rL, cTrips).value = luz;
          ws.getCell(rO, cTrips).value = oth;
          ws.getCell(rT, cTrips).value = tot;
          paintCell(ws.getCell(rL, cTrips));
          paintCell(ws.getCell(rO, cTrips));
          paintCell(ws.getCell(rT, cTrips), { bold: true, fill: 'FFFFF3E0' });

          // share: merge Luzon+Others (band %), Total has own %
          ws.mergeCells(rL, cShare, rO, cShare);
          const bandCell = ws.getCell(rL, cShare);
          bandCell.value = band;
          bandCell.numFmt = '0.0%';
          paintCell(bandCell, { bold: true, fill: 'FFFFF8E1' });
          paintCell(ws.getCell(rO, cShare), { fill: 'FFFFF8E1' });

          const totShare = ws.getCell(rT, cShare);
          totShare.value = totPct;
          totShare.numFmt = '0.0%';
          paintCell(totShare, { bold: true, fill: 'FFFFF3E0' });
        });

        if (hasDelta) {
          const sa = cols[cols.length - 2].stats;
          const sb = cols[cols.length - 1].stats;
          const bandA = sa.grand ? getT(sa) / sa.grand : null;
          const bandB = sb.grand ? getT(sb) / sb.grand : null;
          const totA = sa.plInclYunyi ? getT(sa) / sa.plInclYunyi : null;
          const totB = sb.plInclYunyi ? getT(sb) / sb.plInclYunyi : null;

          ws.mergeCells(rL, lastCol, rO, lastCol);
          const dBand = ws.getCell(rL, lastCol);
          dBand.value = (bandA != null && bandB != null) ? (bandB - bandA) : null;
          dBand.numFmt = '0.0%';
          paintCell(dBand, { bold: true, fill: 'FFF5F5F5' });
          paintCell(ws.getCell(rO, lastCol), { fill: 'FFF5F5F5' });

          const dTot = ws.getCell(rT, lastCol);
          dTot.value = (totA != null && totB != null) ? (totB - totA) : null;
          dTot.numFmt = '0.0%';
          paintCell(dTot, { bold: true, fill: 'FFFFF3E0' });
        }

        row += 3;
      }

      writeCoBlock('Yunyi', s => s.yunyi.luz, s => s.yunyi.oth, s => s.yunyi.tot);
      writeCoBlock('CJ', s => s.cj.luz, s => s.cj.oth, s => s.cj.tot);

      // Total block
      const rG = row;
      const rP = row + 1;
      const rX = row + 2;
      ws.mergeCells(rG, 1, rX, 1);
      const totCo = ws.getCell(rG, 1);
      totCo.value = 'Total';
      paintCell(totCo, { bold: true, fill: 'FFFFF8E1', h: 'center' });
      paintCell(ws.getCell(rP, 1), { fill: 'FFFFF8E1' });
      paintCell(ws.getCell(rX, 1), { fill: 'FFFFF8E1' });

      ws.getCell(rG, 2).value = t('total');
      ws.getCell(rP, 2).value = t('plIncl');
      ws.getCell(rX, 2).value = t('plExcl');
      paintCell(ws.getCell(rG, 2), { bold: true, h: 'center', fill: 'FFFAFAFA' });
      paintCell(ws.getCell(rP, 2), { h: 'center', fill: 'FFFAFAFA' });
      paintCell(ws.getCell(rX, 2), { h: 'center', fill: 'FFFAFAFA' });

      cols.forEach(function (c, i) {
        const cTrips = 3 + i * 2;
        const cShare = cTrips + 1;
        const s = c.stats;
        ws.getCell(rG, cTrips).value = s.grand;
        const ycj = s.yunyi.tot + s.cj.tot;
        const oth = s.other3pl != null ? s.other3pl : s.plExYunyi;
        ws.getCell(rP, cTrips).value = ycj;
        ws.getCell(rX, cTrips).value = oth;
        paintCell(ws.getCell(rG, cTrips), { bold: true });
        paintCell(ws.getCell(rP, cTrips), { bold: true });
        paintCell(ws.getCell(rX, cTrips));

        ws.getCell(rG, cShare).value = null;
        paintCell(ws.getCell(rG, cShare));
        const pCell = ws.getCell(rP, cShare);
        pCell.value = s.grand ? ycj / s.grand : null;
        pCell.numFmt = '0.0%';
        paintCell(pCell, { bold: true });
        const oCell = ws.getCell(rX, cShare);
        oCell.value = s.grand ? oth / s.grand : null;
        oCell.numFmt = '0.0%';
        paintCell(oCell);
      });

      if (hasDelta) {
        const a = cols[cols.length - 2].stats;
        const b = cols[cols.length - 1].stats;
        ws.getCell(rG, lastCol).value = b.grand - a.grand;
        paintCell(ws.getCell(rG, lastCol), { bold: true, fill: 'FFF5F5F5' });
        const dP = ws.getCell(rP, lastCol);
        const ya = a.yunyi.tot + a.cj.tot;
        const yb = b.yunyi.tot + b.cj.tot;
        dP.value = yb - ya;
        paintCell(dP, { bold: true, fill: 'FFF5F5F5' });
        const oa = a.other3pl != null ? a.other3pl : a.plExYunyi;
        const ob = b.other3pl != null ? b.other3pl : b.plExYunyi;
        ws.getCell(rX, lastCol).value = ob - oa;
        paintCell(ws.getCell(rX, lastCol), { fill: 'FFF5F5F5' });
      }

      row += 3;

      // Footer Yunyi & CJ
      ws.mergeCells(row, 1, row, 2);
      const foot = ws.getCell(row, 1);
      foot.value = t('footer');
      paintCell(foot, { bold: true, fill: 'FFFFEBEE', h: 'center' });
      paintCell(ws.getCell(row, 2), { fill: 'FFFFEBEE' });

      cols.forEach(function (c, i) {
        const cTrips = 3 + i * 2;
        const cShare = cTrips + 1;
        ws.mergeCells(row, cTrips, row, cShare);
        const s = c.stats;
        const p = s.plInclYunyi ? (s.yunyi.tot + s.cj.tot) / s.plInclYunyi : null;
        const cell = ws.getCell(row, cTrips);
        cell.value = p;
        cell.numFmt = '0.0%';
        paintCell(cell, { bold: true, fill: 'FFFFEBEE' });
        paintCell(ws.getCell(row, cShare), { fill: 'FFFFEBEE' });
      });
      if (hasDelta) {
        const a = cols[cols.length - 2].stats;
        const b = cols[cols.length - 1].stats;
        const pa = a.plInclYunyi ? (a.yunyi.tot + a.cj.tot) / a.plInclYunyi : null;
        const pb = b.plInclYunyi ? (b.yunyi.tot + b.cj.tot) / b.plInclYunyi : null;
        const dCell = ws.getCell(row, lastCol);
        dCell.value = (pa != null && pb != null) ? (pb - pa) : null;
        dCell.numFmt = '0.0%';
        paintCell(dCell, { bold: true, fill: 'FFFFEBEE' });
      }

      // Column widths — Share sheet
      ws.getColumn(1).width = 14;
      ws.getColumn(2).width = 22;
      for (let i = 0; i < nP; i++) {
        ws.getColumn(3 + i * 2).width = 10;
        ws.getColumn(4 + i * 2).width = 10;
      }
      if (hasDelta) ws.getColumn(lastCol).width = 10;
      ws.getRow(1).height = 22;
      ws.getRow(2).height = 20;

      // ========== Separate sheets: Daily / Weekly / Monthly ==========
      function writePeriodSheet(sheetName, title, series) {
        const sh = wb.addWorksheet(sheetName, { views: [{ state: 'frozen', ySplit: 2 }] });
        const headers = lang === 'zh'
          ? ['周期', 'Yunyi', 'CJ Smart', 'Yunyi+CJ（含）', '其他3PL（不含）', '全部3PL', '全部发车']
          : ['Period', 'Yunyi', 'CJ Smart', 'Yunyi+CJ (incl.)', 'Other 3PL (excl.)', 'All 3PL', 'All dispatches'];

        // Title
        sh.mergeCells(1, 1, 1, headers.length);
        const titleCell = sh.getCell(1, 1);
        titleCell.value = title;
        paintRed(titleCell);
        for (let c = 2; c <= headers.length; c++) paintRed(sh.getCell(1, c));

        // Headers
        headers.forEach(function (lab, i) {
          const cell = sh.getCell(2, i + 1);
          cell.value = lab;
          paintRed(cell);
        });

        let r = 3;
        let sumY = 0, sumC = 0, sumYC = 0, sumO = 0, sumA = 0, sumG = 0;
        series.forEach(function (row, idx) {
          const vals = [row.label, row.yunyi, row.cj, row.ycj, row.other, row.all3pl, row.grand != null ? row.grand : ''];
          vals.forEach(function (v, i) {
            const cell = sh.getCell(r, i + 1);
            cell.value = v;
            paintCell(cell, {
              h: 'center',
              fill: idx % 2 ? 'FFF5F5F5' : null,
              bold: false
            });
          });
          sumY += row.yunyi;
          sumC += row.cj;
          sumYC += row.ycj;
          sumO += row.other;
          sumA += row.all3pl;
          sumG += row.grand || 0;
          r++;
        });

        const totals = lang === 'zh'
          ? ['合计', sumY, sumC, sumYC, sumO, sumA, sumG]
          : ['Total', sumY, sumC, sumYC, sumO, sumA, sumG];
        totals.forEach(function (v, i) {
          const cell = sh.getCell(r, i + 1);
          cell.value = v;
          paintCell(cell, { bold: true, fill: 'FFFFF3E0', h: 'center' });
        });

        sh.getColumn(1).width = 16;
        sh.getColumn(2).width = 12;
        sh.getColumn(3).width = 12;
        sh.getColumn(4).width = 16;
        sh.getColumn(5).width = 16;
        sh.getColumn(6).width = 12;
        sh.getColumn(7).width = 14;
        sh.getRow(1).height = 22;
        sh.getRow(2).height = 20;
      }

      writePeriodSheet(
        lang === 'zh' ? '每日发车' : 'Daily',
        lang === 'zh' ? '每日发车数 · Yunyi / CJ Smart / 3PL' : 'Daily dispatches · Yunyi / CJ Smart / 3PL',
        buildPeriodSeries(all, 'day')
      );
      writePeriodSheet(
        lang === 'zh' ? '每周发车' : 'Weekly',
        lang === 'zh' ? '每周发车数 · Yunyi / CJ Smart / 3PL' : 'Weekly dispatches · Yunyi / CJ Smart / 3PL',
        buildPeriodSeries(all, 'week')
      );
      writePeriodSheet(
        lang === 'zh' ? '每月发车' : 'Monthly',
        lang === 'zh' ? '每月发车数 · Yunyi / CJ Smart / 3PL' : 'Monthly dispatches · Yunyi / CJ Smart / 3PL',
        buildPeriodSeries(all, 'month')
      );

      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const a = document.createElement('a');
      const url = URL.createObjectURL(blob);
      a.href = url;
      a.download = lang === 'zh' ? 'Yunyi_CJ_发车监控.xlsx' : 'Yunyi_CJ_Departure_Monitor.xlsx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert('Export failed: ' + (err && err.message ? err.message : err));
    }
  }

  function onDataReady() {
    specificKey = '';
    rangeFrom = '';
    rangeTo = '';
    render();
  }



  function init() {
    if (wired) return;
    wired = true;
    document.querySelectorAll('[data-yc-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        mode = btn.getAttribute('data-yc-mode') || 'threeMonths';
        document.querySelectorAll('[data-yc-mode]').forEach(b => {
          const on = b === btn;
          b.classList.toggle('active', on);
          if (on) {
            b.style.background = '#E60012';
            b.style.color = '#fff';
            b.style.borderColor = '#E60012';
          } else {
            b.style.background = '#FAFAFA';
            b.style.color = '#757575';
            b.style.borderColor = '#E0E0E0';
          }
        });
        render();
      });
    });
    const sel = document.getElementById('ycSpecific');
    if (sel) sel.addEventListener('change', () => { specificKey = sel.value; render(); });
    const df = document.getElementById('ycDateFrom');
    const dt = document.getElementById('ycDateTo');
    if (df) df.addEventListener('change', () => { rangeFrom = df.value; render(); });
    if (dt) dt.addEventListener('change', () => { rangeTo = dt.value; render(); });
    const exp = document.getElementById('btnYcExport');
    if (exp) exp.addEventListener('click', exportExcel);
    const run = document.getElementById('btnYcRun');
    if (run) run.addEventListener('click', render);
    document.querySelectorAll('[data-yc-lang]').forEach(btn => {
      btn.addEventListener('click', () => {
        lang = btn.getAttribute('data-yc-lang') === 'zh' ? 'zh' : 'en';
        applyStaticI18n();
        render();
      });
    });
    document.querySelectorAll('[data-yc-trend]').forEach(btn => {
      btn.addEventListener('click', () => {
        trendMode = btn.getAttribute('data-yc-trend') || 'day7';
        document.querySelectorAll('[data-yc-trend]').forEach(b => {
          const on = b === btn;
          b.classList.toggle('active', on);
          if (on) {
            b.style.background = '#E60012';
            b.style.color = '#fff';
            b.style.borderColor = '#E60012';
          } else {
            b.style.background = '#FAFAFA';
            b.style.color = '#757575';
            b.style.borderColor = '#E0E0E0';
          }
        });
        const all = getAllRows();
        if (all.length) renderTrendChart(all);
      });
    });
    applyStaticI18n();
  }

  return { init, render, onDataReady };
})();
