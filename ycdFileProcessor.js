/* ==========================================================================
   MODULE: YUNYI & CJ DEPARTURE — FILE PROCESSOR
   Source: Transportation Comprehensive Report export
   Date basis: Actual Truck Departure Time (col AF)
   Trucker: Carrier's full name (R) / abbreviation (S)
   Own vs 3PL: Carrier (CD) = Own | Third party
   ========================================================================== */
const YcdFileProcessor = (() => {
  let storedRows = [];
  let storedDates = [];

  function pad2(n) { return String(n).padStart(2, '0'); }

  function toYmd(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v.getTime())) {
      const adjusted = new Date(v.getTime() + v.getTimezoneOffset() * 60000);
      return adjusted.getFullYear() + '-' + pad2(adjusted.getMonth() + 1) + '-' + pad2(adjusted.getDate());
    }
    if (typeof v === 'number' && isFinite(v) && v > 20000 && v < 100000) {
      const daySerial = Math.floor(v + 1e-9);
      const epoch = Date.UTC(1899, 11, 30);
      const d = new Date(epoch + daySerial * 86400000);
      return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
    }
    const s = String(v).trim();
    if (/^\d+(\.\d+)?$/.test(s)) {
      const n = parseFloat(s);
      if (n > 20000 && n < 100000) {
        const daySerial = Math.floor(n + 1e-9);
        const epoch = Date.UTC(1899, 11, 30);
        const d = new Date(epoch + daySerial * 86400000);
        return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
      }
    }
    const iso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
    const m2 = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m2) return m2[3] + '-' + pad2(m2[1]) + '-' + pad2(m2[2]);
    return null;
  }

  function findCol(headers, predicates) {
    for (let i = 0; i < headers.length; i++) {
      const h = String(headers[i] == null ? '' : headers[i]).toLowerCase().trim();
      for (const p of predicates) {
        if (typeof p === 'string') {
          if (h === p || h.includes(p)) return i;
        } else if (p.test(h)) return i;
      }
    }
    return -1;
  }

  /** VisMin dest DC bands (same as Mainline tools) */
  function routeTypeFromDest(destCode, lineName, arrArea) {
    let code = parseInt(String(destCode == null ? '' : destCode).replace(/\D/g, ''), 10);
    if (isNaN(code) && lineName) {
      // Line Name e.g. 490-650-620-0600 — skip trailing time-like 4-digit token
      const parts = String(lineName).split(/[-/]/).map(s => s.trim()).filter(Boolean);
      for (let i = parts.length - 1; i >= 0; i--) {
        const n = parseInt(parts[i], 10);
        if (!isNaN(n) && String(parts[i]).length <= 3) { code = n; break; }
        if (!isNaN(n) && n >= 100 && n <= 999) { code = n; break; }
      }
    }
    if (!isNaN(code)) {
      const isVisMin =
        (code >= 300 && code <= 399) ||
        (code >= 500 && code <= 599) ||
        (code >= 600 && code <= 699) ||
        (code >= 800 && code <= 899);
      return isVisMin ? 'VISMIN' : 'LUZON';
    }
    const a = String(arrArea || '').toUpperCase();
    if (/CDO|WVA|BSL|VIS|MINDANAO|VISAYAS/.test(a)) return 'VISMIN';
    if (/SLU|NCR|NEL|NWL|SWL|SELU|LUZON/.test(a)) return 'LUZON';
    return 'OTHER';
  }

  function normalizeCarrierOwn(v) {
    const u = String(v || '').toUpperCase().trim();
    if (!u) return null;
    if (u === 'OWN' || u.startsWith('OWN ') || u === '自有') return 'OWN';
    if (u.includes('THIRD') || u.includes('3PL') || u.includes('3 PL') || u.includes('三方')) return '3PL';
    return null;
  }

  function handleFile(file, onComplete) {
    const loading = document.getElementById('loading');
    if (loading) loading.classList.remove('hidden');
    const results = document.getElementById('results');
    if (results) results.classList.add('hidden');

    const reader = new FileReader();
    reader.onload = function (e) {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array', cellDates: true });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
        if (!aoa.length) throw new Error('Empty sheet');

        const headers = aoa[0].map(h => (h == null ? '' : String(h).trim()));
        const iFull = findCol(headers, ["carrier's full name", 'carrier full name', /^carrier.*full/]);
        const iAbbr = findCol(headers, ['vehiclerier abbreviation', 'carrier abbreviation', 'abbreviation']);
        const iCarrier = findCol(headers, [/^carrier$/, 'carrier type']);
        // Prefer last "Carrier" column (CD) over earlier matches — scan from end
        let iCarrierEnd = -1;
        for (let i = headers.length - 1; i >= 0; i--) {
          if (String(headers[i]).toLowerCase().trim() === 'carrier') { iCarrierEnd = i; break; }
        }
        const carrierIdx = iCarrierEnd >= 0 ? iCarrierEnd : iCarrier;

        const iDep = findCol(headers, [
          'actual truck departure time',
          'actual departure',
          /^actual truck departure/
        ]);
        const iCheckout = findCol(headers, [/^check-out$/, 'check out', 'checkout']);
        const iLine = findCol(headers, ['line name (task name)', 'line name', 'task name']);
        const iRef = findCol(headers, ['reference line name']);
        const iDest = findCol(headers, ['destination dc code', 'dest dc']);
        const iArrArea = findCol(headers, ['arrival branch assigned agency area']);
        const iDepArea = findCol(headers, ['departure branch assigned agency area']);
        const iOwner = findCol(headers, ['route owner']);
        const iLt = findCol(headers, ['loading tickets']);
        const iTask = findCol(headers, ['task number', 'task no']);
        const iPlate = findCol(headers, ['plate no', 'plate no.']);
        const iOpDay = findCol(headers, ['originating branch operation day']);

        if (iDep < 0 && iCheckout < 0) {
          throw new Error('Column "Actual Truck Departure Time" (or Check-out) not found.');
        }
        if (iFull < 0 && iAbbr < 0) {
          throw new Error('Carrier name columns (R/S) not found.');
        }

        const rows = [];
        for (let r = 1; r < aoa.length; r++) {
          const row = aoa[r];
          if (!row || !row.length) continue;
          const depVal = iDep >= 0 ? row[iDep] : null;
          const coVal = iCheckout >= 0 ? row[iCheckout] : null;
          // Date basis: Actual Truck Departure Time ONLY (per monitoring spec)
          const dateKey = toYmd(depVal) || toYmd(coVal);
          if (!dateKey) continue;

          const fullName = iFull >= 0 ? String(row[iFull] == null ? '' : row[iFull]).trim() : '';
          const abbr = iAbbr >= 0 ? String(row[iAbbr] == null ? '' : row[iAbbr]).trim() : '';
          const carrierFlag = carrierIdx >= 0 ? String(row[carrierIdx] == null ? '' : row[carrierIdx]).trim() : '';
          const lineName = iLine >= 0 ? String(row[iLine] == null ? '' : row[iLine]).trim() : '';
          const refLine = iRef >= 0 ? String(row[iRef] == null ? '' : row[iRef]).trim() : '';
          const destCode = iDest >= 0 ? row[iDest] : null;
          const arrArea = iArrArea >= 0 ? String(row[iArrArea] == null ? '' : row[iArrArea]).trim() : '';
          const depArea = iDepArea >= 0 ? String(row[iDepArea] == null ? '' : row[iDepArea]).trim() : '';
          const routeOwner = iOwner >= 0 ? String(row[iOwner] == null ? '' : row[iOwner]).trim() : '';
          const ownFlag = normalizeCarrierOwn(carrierFlag);

          rows.push({
            dateKey,
            taskId: iTask >= 0 ? row[iTask] : null,
            plate: iPlate >= 0 ? row[iPlate] : null,
            // trucker detection uses full name + abbreviation (cols R/S)
            trucker: fullName || abbr,
            truckerAbbr: abbr,
            owner: routeOwner || fullName,
            carrierFlag, // Own / Third party (col CD)
            ownFlag,     // OWN | 3PL | null
            route: refLine || lineName,
            lineName,
            destCode,
            routeType: routeTypeFromDest(destCode, refLine || lineName, arrArea || depArea),
            depArea,
            arrArea,
            lt: iLt >= 0 ? (parseFloat(row[iLt]) || 0) : 0,
            opDay: iOpDay >= 0 ? toYmd(row[iOpDay]) : null
          });
        }

        if (!rows.length) {
          throw new Error('No rows with a valid Actual Truck Departure Time.');
        }

        storedRows = rows;
        storedDates = [...new Set(rows.map(r => r.dateKey))].sort();

        if (loading) loading.classList.add('hidden');
        if (results) results.classList.remove('hidden');
        if (typeof onComplete === 'function') onComplete(storedDates);
      } catch (err) {
        console.error(err);
        if (loading) loading.classList.add('hidden');
        alert('Failed to read file: ' + (err && err.message ? err.message : err));
      }
    };
    reader.onerror = function () {
      if (loading) loading.classList.add('hidden');
      alert('Could not read the file.');
    };
    reader.readAsArrayBuffer(file);
  }

  function init(onFileParsed) {
    const dropZone = document.getElementById('dropZone');
    const fileInput = document.getElementById('fileInput');
    if (!dropZone || !fileInput) return;

    dropZone.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('dragover'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
    dropZone.addEventListener('drop', e => {
      e.preventDefault();
      dropZone.classList.remove('dragover');
      if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0], onFileParsed);
    });
    fileInput.addEventListener('change', e => {
      if (e.target.files.length) handleFile(e.target.files[0], onFileParsed);
    });
  }

  function getState() {
    return { storedRows, storedDates, allRows: storedRows };
  }

  return { init, getState, handleFile };
})();
