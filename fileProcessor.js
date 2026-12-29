/* ==========================================================================
   MODULE: FILE PROCESSOR & UPLOAD CONTROLLER
   Single or multiple Mainline Excel files (merged for annual / multi-month)
   ========================================================================== */
const FileProcessor = (() => {
  let storedAllRows = null;
  let storedSlu = null;
  let storedColMap = null;
  let storedDates = [];
  let storedRouteSummary = [];
  let storedFileNames = [];

  function updateFileListUi() {
    const el = document.getElementById('lrFileList');
    if (!el) return;
    if (!storedFileNames.length) {
      el.innerHTML = '';
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    el.innerHTML =
      '<div style="font-size:0.82rem;font-weight:700;color:#555;margin-bottom:6px;">Loaded files (' +
      storedFileNames.length + ')</div>' +
      '<ul style="margin:0;padding-left:18px;font-size:0.8rem;color:#424242;">' +
      storedFileNames.map(function (n) {
        return '<li>' + String(n).replace(/</g, '&lt;') + '</li>';
      }).join('') +
      '</ul>';
  }

  function parseRouteSummarySheet(workbook) {
    try {
      const names = workbook.SheetNames || [];
      const name = names.find(n => /per\s*route\s*summary/i.test(String(n)))
        || names.find(n => /route\s*summary/i.test(String(n)))
        || names.find(n => /summary/i.test(String(n)) && /route/i.test(String(n)));
      if (!name) {
        console.warn('[LR] PER ROUTE SUMMARY sheet not found. Sheets:', names);
        return [];
      }
      const sheet = workbook.Sheets[name];
      const ref = sheet['!ref'] || 'A1';
      const range = XLSX.utils.decode_range(ref);
      const matrix = [];
      for (let R = range.s.r; R <= range.e.r; R++) {
        const row = [];
        for (let C = range.s.c; C <= Math.min(range.e.c, 40); C++) {
          const addr = XLSX.utils.encode_cell({ r: R, c: C });
          const cell = sheet[addr];
          row.push(cell ? (cell.v != null ? cell.v : null) : null);
        }
        matrix.push(row);
      }

      const routeRe = /^\d{3,4}-\d{3,4}(?:\/\d{3,4})?(?:-\d{3,4})?$/;
      const out = [];
      let section = 'UNKNOWN';
      let group = '';
      let targetCol = -1;
      let achCol = -1;
      let monthCols = [];

      function num(v) {
        if (v == null || v === '' || v === '-') return null;
        if (typeof v === 'number' && isFinite(v)) return v;
        const n = parseFloat(String(v).replace(/,/g, '').replace(/%/g, ''));
        return isNaN(n) ? null : n;
      }

      for (let r = 0; r < matrix.length; r++) {
        const row = matrix[r] || [];

        for (let c = 0; c < Math.min(row.length, 5); c++) {
          const t = row[c] != null ? String(row[c]).trim() : '';
          if (/VISMIN/i.test(t) && /Average|Loading/i.test(t)) { section = 'VISMIN'; group = ''; }
          if (/LUZON/i.test(t) && /Average|Loading/i.test(t)) { section = 'LUZON'; group = ''; }
          if (/^(WVA|BSL|CDO|DVO)$/i.test(t)) group = t.toUpperCase();
          if (/\d{3,4}-Luzon/i.test(t)) group = t;
        }

        let sawRoute = false;
        let tc = -1, ac = -1, mc = [];
        for (let c = 0; c < row.length; c++) {
          const t = row[c] != null ? String(row[c]).trim().toLowerCase() : '';
          if (t === 'route') sawRoute = true;
          if (t === 'target') tc = c;
          if (t.indexOf('achiv') >= 0 || t.indexOf('achiev') >= 0) ac = c;
          if (/^(january|february|march|april|may|june|july|august|september|october|november|december)$/i.test(t)) mc.push(c);
        }
        if (sawRoute && (tc >= 0 || ac >= 0)) {
          targetCol = tc;
          achCol = ac;
          monthCols = mc;
          continue;
        }

        let route = null;
        for (let c = 0; c < row.length; c++) {
          const t = row[c] != null ? String(row[c]).trim() : '';
          if (routeRe.test(t)) { route = t; break; }
        }
        if (!route) continue;

        const target = targetCol >= 0 ? num(row[targetCol]) : null;
        let achievement = achCol >= 0 ? num(row[achCol]) : null;
        if (achievement != null && achievement > 1.5) achievement = achievement / 100;

        const monthNums = monthCols.map(c => num(row[c])).filter(v => v != null && v >= 50);
        const latestMonth = monthNums.length ? monthNums[monthNums.length - 1] : null;
        const prevMonth = monthNums.length >= 2 ? monthNums[monthNums.length - 2] : null;

        const dailyVals = [];
        const startDaily = Math.max(achCol >= 0 ? achCol + 1 : 0, targetCol >= 0 ? targetCol + 2 : 0);
        for (let c = startDaily; c < row.length; c++) {
          const v = num(row[c]);
          if (v != null && v >= 50 && v < 100000) dailyVals.push(v);
        }
        const latestDaily = dailyVals.length ? dailyVals[dailyVals.length - 1] : null;
        const prevDaily = dailyVals.length >= 2 ? dailyVals[dailyVals.length - 2] : null;

        out.push({
          route: route,
          section: section,
          group: group || '',
          target: target,
          achievement: achievement,
          latestMonth: latestMonth,
          prevMonth: prevMonth,
          latestDaily: latestDaily,
          prevDaily: prevDaily,
          underTarget: target != null && latestMonth != null ? latestMonth < target : (achievement != null ? achievement < 1 : false)
        });
      }
      console.log('[LR] PER ROUTE SUMMARY parsed:', out.length, 'routes, under target:', out.filter(r => r.underTarget).length);
      return out;
    } catch (err) {
      console.error('[LR] parseRouteSummarySheet failed:', err);
      return [];
    }
  }

  function buildColMap(rows) {
    const colMap = {};
    if (!rows.length) return colMap;
    Object.keys(rows[0]).forEach(k => {
      const lower = k.toLowerCase().trim();
      if (lower.includes('loading tickets')) colMap.lt = k;
      if (lower.includes('装车包数') || lower.includes('packages')) colMap.pkgs = k;
      if (lower === 'route') colMap.route = k;
      if (lower.includes('shipping branch')) colMap.branch = k;
      if (lower === 'date') colMap.date = k;
      if (lower === 'region') colMap.region = k;
      if (lower === 'shipmentno' || lower === 'shipment no') colMap.shipmentNo = k;
      if (lower === 'check-out' || lower === 'check out' || lower === 'checkout') colMap.checkout = k;
      if (lower === 'route owner') colMap.routeOwner = k;
      if (lower.includes('vehicle plate')) colMap.plateNo = k;
      if (lower === 'actual size') colMap.actualSize = k;
      if (lower.includes('planning truck')) colMap.planningSize = k;
      if (lower === 'destination branch') colMap.destBranch = k;
      if (lower === 'shipping region') colMap.shipRegion = k;
      if (lower === 'destination region') colMap.destRegion = k;
      if (lower.includes('vehicle carrier')) colMap.vehicleCarrier = k;
      if (lower === 'carrier') colMap.carrier = k;
      if (lower === 'wheels') colMap.wheels = k;
    });
    return colMap;
  }

  function extractFromWorkbook(workbook, fileName) {
    if (!workbook.SheetNames.includes('Mainline')) {
      throw new Error((fileName || 'File') + ': Mainline sheet not found.');
    }
    const sheet = workbook.Sheets['Mainline'];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: null });
    const colMap = buildColMap(rows);
    if (!colMap.lt || !colMap.date || !colMap.region) {
      throw new Error((fileName || 'File') + ': missing Loading Tickets / Date / Region columns.');
    }
    const slu = rows.filter(r => String(r[colMap.region] || '').toUpperCase().trim() === 'SLU');
    const dates = [...new Set(slu.map(r => String(r[colMap.date]).substring(0, 10)))]
      .filter(d => d && d !== 'null' && d !== 'undefined').sort();
    const routeSummary = parseRouteSummarySheet(workbook);
    return { rows, slu, colMap, dates, routeSummary, fileName: fileName || 'file' };
  }

  function mergeParsed(parts) {
    if (!parts.length) return null;
    // Prefer colMap with most keys
    let colMap = parts[0].colMap;
    parts.forEach(p => {
      if (Object.keys(p.colMap).length > Object.keys(colMap).length) colMap = p.colMap;
    });

    const allRows = [];
    const slu = [];
    const dateSet = new Set();
    const routeMap = {};
    const fileNames = [];

    parts.forEach(p => {
      fileNames.push(p.fileName);
      (p.rows || []).forEach(r => allRows.push(r));
      (p.slu || []).forEach(r => {
        slu.push(r);
        const d = String(r[p.colMap.date]).substring(0, 10);
        if (d && d !== 'null' && d !== 'undefined') dateSet.add(d);
      });
      (p.routeSummary || []).forEach(rs => {
        const key = (rs.section || '') + '|' + (rs.route || '');
        routeMap[key] = rs;
      });
    });

    const dates = [...dateSet].sort();
    return {
      allRows,
      slu,
      colMap,
      dates,
      routeSummary: Object.values(routeMap),
      fileNames
    };
  }

  function applyMerged(merged, onComplete) {
    const loading = document.getElementById('loading');
    if (!merged || !merged.slu || !merged.slu.length) {
      alert('No SLU rows found in the uploaded file(s).');
      if (loading) loading.classList.add('hidden');
      return;
    }
    if (merged.dates.length < 1) {
      alert('No valid dates found in SLU data.');
      if (loading) loading.classList.add('hidden');
      return;
    }
    // Day comparison still needs 2 dates; annual/weekly can work with 1+
    if (merged.dates.length < 2) {
      console.warn('[LR] Only 1 date found — day comparison limited. Dates:', merged.dates);
    }

    storedAllRows = merged.allRows;
    storedSlu = merged.slu;
    storedColMap = merged.colMap;
    storedDates = merged.dates;
    storedRouteSummary = merged.routeSummary || [];
    storedFileNames = merged.fileNames || [];
    updateFileListUi();

    const selPrev = document.getElementById('selectPrev');
    const selLatest = document.getElementById('selectLatest');
    if (selPrev && selLatest) {
      const dates = merged.dates;
      selPrev.innerHTML = dates.map(d => '<option value="' + d + '">' + d + '</option>').join('');
      selLatest.innerHTML = dates.map(d => '<option value="' + d + '">' + d + '</option>').join('');
      if (dates.length >= 2) {
        selPrev.value = dates[dates.length - 2];
        selLatest.value = dates[dates.length - 1];
      } else {
        selPrev.value = dates[0];
        selLatest.value = dates[0];
      }
    }

    const d1 = merged.dates.length >= 2 ? merged.dates[merged.dates.length - 2] : merged.dates[0];
    const d2 = merged.dates[merged.dates.length - 1];
    onComplete(d1, d2, 'ALL');
  }

  function handleFile(file, onComplete) {
    handleFiles([file], onComplete);
  }

  function handleFiles(fileList, onComplete) {
    const files = Array.from(fileList || []).filter(f => f && /\.xlsx?$/i.test(f.name));
    if (!files.length) {
      alert('Please select one or more .xlsx / .xls files.');
      return;
    }

    const loading = document.getElementById('loading');
    const results = document.getElementById('results');
    if (loading) loading.classList.remove('hidden');
    if (results) results.classList.add('hidden');

    const startTime = Date.now();
    const parts = [];
    let pending = files.length;
    let failed = 0;

    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = function (e) {
        try {
          const data = new Uint8Array(e.target.result);
          const workbook = XLSX.read(data, { type: 'array' });
          parts.push(extractFromWorkbook(workbook, file.name));
        } catch (err) {
          failed += 1;
          console.error(err);
          alert(err.message || String(err));
        }
        pending -= 1;
        if (pending === 0) {
          const elapsed = Date.now() - startTime;
          const wait = Math.max(0, 2500 - elapsed);
          setTimeout(() => {
            if (!parts.length) {
              if (loading) loading.classList.add('hidden');
              return;
            }
            const merged = mergeParsed(parts);
            applyMerged(merged, onComplete);
          }, wait);
        }
      };
      reader.onerror = function () {
        failed += 1;
        pending -= 1;
        alert('Could not read ' + file.name);
        if (pending === 0 && loading) loading.classList.add('hidden');
      };
      reader.readAsArrayBuffer(file);
    });
  }

  function init(onFileParsed) {
    const dropZone = document.getElementById('dropZone');
    const fileInput = document.getElementById('fileInput');
    if (!dropZone || !fileInput) return;

    fileInput.setAttribute('multiple', 'multiple');

    dropZone.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('dragover'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
    dropZone.addEventListener('drop', e => {
      e.preventDefault();
      dropZone.classList.remove('dragover');
      if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files, onFileParsed);
    });
    fileInput.addEventListener('change', e => {
      if (e.target.files.length) handleFiles(e.target.files, onFileParsed);
    });
  }

  function getState() {
    return {
      storedAllRows,
      storedSlu,
      storedColMap,
      storedDates,
      storedRouteSummary,
      storedFileNames
    };
  }

  return { init, getState, handleFiles };
})();
