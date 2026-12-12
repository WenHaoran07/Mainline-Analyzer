/* ==========================================================================
   MODULE: MTT FILE PROCESSOR (Excel upload & normalization)
   ========================================================================== */
const MttFileProcessor = (() => {
  let allRows = null;          // all owners (status-filtered)
  let storedRows = null;       // view filtered by ownerFilter (default SLU)
  let storedDates = [];
  let supervisorPack = null;
  let onReadyCallback = null;
  let ownerFilter = 'SLU';     // 'SLU' | 'ALL' | specific owner name

  function normalizeOwner(v) {
    const s = String(v == null ? '' : v).trim();
    return s || '(blank)';
  }

  function applyOwnerFilter(rows, filter) {
    if (!rows || !rows.length) return [];
    const f = filter == null ? ownerFilter : filter;
    if (!f || f === 'ALL') return rows.slice();
    const fu = String(f).toUpperCase();
    return rows.filter(r => normalizeOwner(r.owner).toUpperCase() === fu);
  }

  function rebuildView() {
    storedRows = applyOwnerFilter(allRows, ownerFilter);
    storedDates = [...new Set((storedRows || []).map(r => r.dateKey))].filter(Boolean).sort();
    return { storedRows, storedDates };
  }

  function listOwners() {
    if (!allRows || !allRows.length) return [];
    const set = new Set();
    allRows.forEach(r => set.add(normalizeOwner(r.owner)));
    return [...set].sort((a, b) => {
      if (a.toUpperCase() === 'SLU') return -1;
      if (b.toUpperCase() === 'SLU') return 1;
      return a.localeCompare(b);
    });
  }

  function getOwnerFilter() { return ownerFilter; }

  function setOwnerFilter(next) {
    ownerFilter = next == null || next === '' ? 'SLU' : String(next);
    rebuildView();
    syncDateSelects();
    return getState();
  }

  function syncDateSelects() {
    const dates = storedDates || [];
    const selPrev = document.getElementById('selectPrev');
    const selLatest = document.getElementById('selectLatest');
    if (!dates.length) return;
    const prevVal = selPrev ? selPrev.value : null;
    const latVal = selLatest ? selLatest.value : null;
    const opts = dates.map(d => '<option value="'+d+'">'+d+'</option>').join('');
    if (selPrev) selPrev.innerHTML = opts;
    if (selLatest) selLatest.innerHTML = opts;
    const latest = dates[dates.length - 1];
    const prev = dates.length >= 2 ? dates[dates.length - 2] : dates[0];
    if (selPrev) selPrev.value = dates.includes(prevVal) ? prevVal : prev;
    if (selLatest) selLatest.value = dates.includes(latVal) ? latVal : latest;
  }

  function populateOwnerSelect() {
    const sel = document.getElementById('selectOwner');
    if (!sel) return;
    const owners = listOwners();
    let html = '<option value="SLU">SLU only (default)</option>';
    html += '<option value="ALL">All owners</option>';
    owners.forEach(o => {
      if (String(o).toUpperCase() === 'SLU') return;
      html += '<option value="'+o.replace(/"/g, '&quot;')+'">'+o+'</option>';
    });
    sel.innerHTML = html;
    // keep current if still valid
    const cur = ownerFilter || 'SLU';
    const has = [...sel.options].some(o => o.value === cur);
    sel.value = has ? cur : 'SLU';
    ownerFilter = sel.value;
  }

  function getState() {
    return {
      storedRows: storedRows || [],
      storedDates: storedDates || [],
      supervisorPack,
      allRows: allRows || [],
      ownerFilter
    };
  }

  function processDelaySheet(workbook) {
    if (typeof MttDelayReason !== 'undefined' && MttDelayReason.ingestWorkbook) {
      return MttDelayReason.ingestWorkbook(workbook);
    }
    return { count: 0 };
  }

  function handleFile(file) {
    const loading = document.getElementById('loading');
    const results = document.getElementById('results');
    if (loading) loading.classList.remove('hidden');
    if (results) results.classList.add('hidden');

    const reader = new FileReader();
    reader.onload = e => {
      try {
        const workbook = XLSX.read(new Uint8Array(e.target.result), { type: 'array', cellDates: false, raw: true });
        processWorkbook(workbook);
      } catch (err) {
        alert('Error reading file: ' + err.message);
        if (loading) loading.classList.add('hidden');
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function processWorkbook(workbook) {
    const loading = document.getElementById('loading');
    let sheetName = workbook.SheetNames.includes('DATA') ? 'DATA' : null;
    if (!sheetName) {
      for (const n of workbook.SheetNames) {
        const sample = XLSX.utils.sheet_to_json(workbook.Sheets[n], { defval: null });
        if (sample.length && Object.keys(sample[0]).some(k => /wether on time|actual travel time/i.test(k))) {
          sheetName = n;
          break;
        }
      }
    }
    if (!sheetName) {
      alert('No DATA sheet found with travel-time columns.');
      if (loading) loading.classList.add('hidden');
      return;
    }

    // Array-of-arrays so duplicate "route" headers are not collapsed
    const aoa = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: null, raw: true });
    if (!aoa.length) {
      alert('DATA sheet is empty.');
      if (loading) loading.classList.add('hidden');
      return;
    }

    const headers = aoa[0].map(h => (h == null ? '' : String(h)));
    const colMap = {};
    headers.forEach((h, i) => {
      const lower = h.toLowerCase().trim().replace(/\n/g, ' ');
      if (lower.includes('wether on time') || lower.includes('whether on time')) colMap.onTime = i;
      if (lower.includes('actual travel time')) colMap.actualTT = i;
      if (lower.includes('plan travel time')) colMap.planTT = i;
      if (lower === 'route label') colMap.routeLabel = i;
      if (lower === 'route') {
        if (colMap.routeType == null) colMap.routeType = i;
        else colMap.routeTypeAlt = i;
      }
      if (lower.includes('vehiclerier') || (lower.includes('trucker') && !lower.includes('name'))) colMap.truckerAbbr = i;
      if (lower.includes('trucker name')) colMap.truckerName = i;
      if (lower.includes('dc intended')) colMap.dcIntended = i;
      if (lower.includes('truck ownner') || lower.includes('carrier owner') || lower.includes('车辆归属')) colMap.owner = i;
      if (lower === 'checker region' || lower.includes('checker region')) colMap.checkerRegion = i;
      if (lower === 'region' || lower === 'region intended') colMap.region = i;
      if (lower.includes('actual arrival') || lower.includes('check in')) colMap.arrival = i;
      if (lower.includes('actual departure') || lower.includes('check out')) colMap.departure = i;
      if (lower.includes('scheduled departure') || lower === 'schedule departure time' ||
          lower.includes('planned departure')) colMap.scheduledDeparture = i;
      if (lower === 'date') colMap.date = i;
      if (lower.includes('task status')) colMap.status = i;
      if (lower.includes('number plate') || lower === 'plate' || lower.includes('plate number')) colMap.plate = i;
      if (lower === 'task id' || lower === 'taskid' || lower === 'task_id' ||
          lower === 'tasklist' || lower === 'task list' || lower.includes('task list')) colMap.taskId = i;
      if (lower.includes('supervisor') || lower.includes('incharge') || lower.includes('in charge')) colMap.supervisor = i;
      // Vehicle / truck size — Vehicle Type is the primary column on Mainline DATA
      if (lower === 'vehicle type' || lower === 'vehicletype' || lower.includes('vehicle type')) colMap.vehicleType = i;
      if (lower === 'actual size' || lower.includes('actual truck size') || lower === 'vehicle size') colMap.actualSize = i;
      if (lower.includes('planning truck size') || lower === 'planned size' || lower === 'planning size') colMap.plannedSize = i;
      if ((lower.includes('truck size') || lower.includes('vehicle size')) && colMap.actualSize == null) colMap.actualSize = i;
    });

    function looksLikeRouteType(val) {
      const u = String(val || '').toUpperCase();
      return u.includes('LUZON ROUTE') || u.includes('VISMIN ROUTE') || u.includes('VISMIN TO');
    }
    let routeTypeIdx = colMap.routeType;
    if (routeTypeIdx != null) {
      const sample = aoa.slice(1, 80).map(r => r[routeTypeIdx]);
      const hits = sample.filter(looksLikeRouteType).length;
      if (hits < 3 && colMap.routeTypeAlt != null) {
        const sample2 = aoa.slice(1, 80).map(r => r[colMap.routeTypeAlt]);
        if (sample2.filter(looksLikeRouteType).length > hits) routeTypeIdx = colMap.routeTypeAlt;
      }
    }

    const { parseDateKey, classifyRouteType } = MttUtils;

    /** Clean vehicle size labels: "9.6M", "9.6 M", "7.6m-6w" → consistent */
    function normalizeSizeLabel(val) {
      if (val == null || val === '') return '';
      let s = String(val).trim().toUpperCase().replace(/\s+/g, '');
      if (!s || s === 'NULL' || s === 'N/A' || s === '-' || s === 'NONE') return '';
      // 9.6M / 7.6M-6W style
      s = s.replace(/MTR|METER|METRES?$/i, 'M');
      return s;
    }

    /** Format Excel date/time cell for display (CHECK IN / CHECK OUT) */
    function formatDateTimeCell(val) {
      if (val == null || val === '') return '';
      if (val instanceof Date && !isNaN(val.getTime())) {
        const y = val.getFullYear();
        const m = String(val.getMonth() + 1).padStart(2, '0');
        const d = String(val.getDate()).padStart(2, '0');
        const hh = String(val.getHours()).padStart(2, '0');
        const mm = String(val.getMinutes()).padStart(2, '0');
        const ss = String(val.getSeconds()).padStart(2, '0');
        return y + '-' + m + '-' + d + ' ' + hh + ':' + mm + ':' + ss;
      }
      if (typeof val === 'number' && isFinite(val)) {
        // Excel serial (UTC-ish) → JS date
        const ms = Math.round((val - 25569) * 86400 * 1000);
        const dt = new Date(ms);
        if (!isNaN(dt.getTime())) {
          const y = dt.getUTCFullYear();
          const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
          const d = String(dt.getUTCDate()).padStart(2, '0');
          const hh = String(dt.getUTCHours()).padStart(2, '0');
          const mm = String(dt.getUTCMinutes()).padStart(2, '0');
          const ss = String(dt.getUTCSeconds()).padStart(2, '0');
          // pure time serial (< 1) → time only
          if (val > 0 && val < 1) return hh + ':' + mm + ':' + ss;
          return y + '-' + m + '-' + d + ' ' + hh + ':' + mm + ':' + ss;
        }
      }
      return String(val).trim();
    }

    const normalized = aoa.slice(1).map(r => {
      const arrivalVal = (colMap.arrival != null ? r[colMap.arrival] : null) ?? (colMap.date != null ? r[colMap.date] : null);
      const dateKey = parseDateKey(arrivalVal);
      const owner = String((colMap.owner != null ? r[colMap.owner] : '') || '').toUpperCase().trim();
      const status = String((colMap.status != null ? r[colMap.status] : '') || '').trim();
      const routeTypeRaw = routeTypeIdx != null ? r[routeTypeIdx] : null;
      const get = (idx) => (idx != null ? r[idx] : null);
      // Supervisor: raw + optional next columns (W/X style split names)
      const supervisorRaw = String(get(colMap.supervisor) || '').trim();
      const colW = colMap.supervisor != null && r.length > colMap.supervisor + 1
        ? String(r[colMap.supervisor + 1] || '').trim() : '';
      const colX = colMap.supervisor != null && r.length > colMap.supervisor + 2
        ? String(r[colMap.supervisor + 2] || '').trim() : '';
      let supervisors = [];
      if (colW || colX) {
        if (colW) supervisors.push(colW);
        if (colX && colX !== colW) supervisors.push(colX);
      }
      if (!supervisors.length && supervisorRaw) {
        supervisors = supervisorRaw.split(/\s*[&/,+]\s*|\s+and\s+/i).map(s => s.trim()).filter(Boolean);
      }
      if (!supervisors.length) supervisors = ['Unassigned'];
      const supervisor = supervisors[0] || 'Unassigned';
      return {
        dateKey,
        taskId: String(get(colMap.taskId) || '').trim(),
        plate: String(get(colMap.plate) || '').trim(),
        supervisor,
        supervisors,
        supervisorRaw: supervisorRaw || supervisor,
        onTime: String(get(colMap.onTime) || '').toUpperCase().trim(),
        actualTT: parseFloat(get(colMap.actualTT)) || 0,
        planTT: parseFloat(get(colMap.planTT)) || 0,
        route: String(get(colMap.routeLabel) || '').trim() || '(blank)',
        routeType: classifyRouteType(routeTypeRaw),
        routeTypeRaw: String(routeTypeRaw || '').trim(),
        trucker: String(get(colMap.truckerName) || get(colMap.truckerAbbr) || '').trim() || '(blank)',
        dcIntended: String(get(colMap.dcIntended) || '').trim() || '(blank)',
        region: String(get(colMap.checkerRegion) || get(colMap.region) || '').trim() || '(blank)',
        owner, status,
        actualDeparture: formatDateTimeCell(get(colMap.departure)),
        departureMs: (function () {
          const val = get(colMap.departure);
          if (val == null || val === '') return null;
          if (val instanceof Date && !isNaN(val.getTime())) {
            // Use wall-clock components (avoid pure UTC shift for ops 3PM cut)
            return new Date(
              val.getFullYear(), val.getMonth(), val.getDate(),
              val.getHours(), val.getMinutes(), val.getSeconds()
            ).getTime();
          }
          if (typeof val === 'number' && isFinite(val)) {
            // Excel serial = calendar datetime; interpret as local wall clock
            const whole = Math.floor(val);
            const frac = val - whole;
            const totalSec = Math.round(frac * 86400);
            const h = Math.floor(totalSec / 3600);
            const mi = Math.floor((totalSec % 3600) / 60);
            const sec = totalSec % 60;
            // Excel epoch 1899-12-30
            const base = new Date(Date.UTC(1899, 11, 30));
            base.setUTCDate(base.getUTCDate() + whole);
            return new Date(
              base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(),
              h, mi, sec
            ).getTime();
          }
          const s = String(val).trim();
          const m = s.match(/(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
          if (m) {
            return new Date(+m[1], +m[2]-1, +m[3], +(m[4]||0), +(m[5]||0), +(m[6]||0)).getTime();
          }
          const m2 = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
          if (m2) {
            return new Date(+m2[3], +m2[1]-1, +m2[2], +(m2[4]||0), +(m2[5]||0), +(m2[6]||0)).getTime();
          }
          return null;
        })(),
        actualArrival: formatDateTimeCell(
          colMap.arrival != null ? get(colMap.arrival) : arrivalVal
        ),
        scheduledDeparture: formatDateTimeCell(get(colMap.scheduledDeparture)),
        // Size: Vehicle Type (primary) → Actual size → Planning size
        actualSize: normalizeSizeLabel(
          get(colMap.vehicleType) != null && String(get(colMap.vehicleType)).trim() !== ''
            ? get(colMap.vehicleType)
            : get(colMap.actualSize)
        ),
        plannedSize: normalizeSizeLabel(get(colMap.plannedSize)),
        vehicleType: normalizeSizeLabel(get(colMap.vehicleType))
      };
    }).filter(r => r.dateKey);

    // Keep all owners; status filter only. Default view = SLU via ownerFilter.
    const statusOk = normalized.filter(r => {
      if (!r.status) return true;
      const s = r.status.toLowerCase();
      return s.includes('completed') || s.includes('on the way');
    });

    if (!statusOk.length) {
      alert('No trips with valid arrival dates found.');
      if (loading) loading.classList.add('hidden');
      return;
    }

    allRows = statusOk;
    ownerFilter = 'SLU';
    rebuildView();
    populateOwnerSelect();
    syncDateSelects();

    const dates = storedDates || [];
    if (!dates.length) {
      // Fall back to ALL owners if SLU has no rows in this file
      ownerFilter = 'ALL';
      rebuildView();
      populateOwnerSelect();
      syncDateSelects();
    }
    if (!(storedDates || []).length) {
      alert('No trips with valid arrival dates found.');
      if (loading) loading.classList.add('hidden');
      return;
    }
    const latest = storedDates[storedDates.length - 1];
    const prev = storedDates.length >= 2 ? storedDates[storedDates.length - 2] : storedDates[0];
    const selPrev = document.getElementById('selectPrev');
    const selLatest = document.getElementById('selectLatest');
    if (selPrev) selPrev.value = prev;
    if (selLatest) selLatest.value = latest;

    // Also parse Delay Reason sheet (optional — does not block travel-time analysis)
    processDelaySheet(workbook);
    // Supervisor performance — built from DATA (Own = SELU/SWL, rest = 3PL)
    if (typeof MttSupervisor !== 'undefined' && MttSupervisor.ingestWorkbook) {
      try { supervisorPack = MttSupervisor.ingestWorkbook(workbook); }
      catch (e) { console.warn('Supervisor DATA build failed', e); supervisorPack = null; }
    } else {
      supervisorPack = null;
    }

    if (onReadyCallback) onReadyCallback(prev, latest, 'ALL');
  }

  function init(onReady) {
    onReadyCallback = onReady;
    const dropZone = document.getElementById('dropZone');
    const fileInput = document.getElementById('fileInput');
    if (!dropZone || !fileInput) return;

    dropZone.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('dragover'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
    dropZone.addEventListener('drop', e => {
      e.preventDefault();
      dropZone.classList.remove('dragover');
      if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener('change', e => {
      if (e.target.files.length) handleFile(e.target.files[0]);
    });
  }

  return {
    init, getState, handleFile,
    setOwnerFilter, getOwnerFilter, listOwners, applyOwnerFilter
  };
})();
