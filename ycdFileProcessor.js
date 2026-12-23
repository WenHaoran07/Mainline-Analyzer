/* ==========================================================================
   MODULE: YUNYI & CJ DEPARTURE — FILE PROCESSOR
   Source: Transportation tracking query export (October.xlsx style)
   Date basis: Actual departure time (col V) with operational-day cut-off
     Window: 18:00 on day D → 17:59:59 on day D+1  →  operational date = D
     Example: Dec 22 data = Dec 22 18:00 through Dec 23 17:59
   Trucker: Carrier Name (col AB)
   Own vs 3PL: Carrier (col AC) = Own | Third party
   Route type: Destination Region (col P) → LUZON / VISMIN / OTHER
   ========================================================================== */
const YcdFileProcessor = (() => {
  let storedRows = [];
  let storedDates = [];

  function pad2(n) { return String(n).padStart(2, '0'); }

  /**
   * Parse a cell value into a Date (local wall-clock as recorded in Excel).
   * Supports Date objects, Excel serials, ISO strings, and M/D/YYYY.
   */
  function toDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v.getTime())) {
      // ExcelJS/SheetJS with cellDates often already local; avoid double-offset
      return new Date(
        v.getFullYear(),
        v.getMonth(),
        v.getDate(),
        v.getHours(),
        v.getMinutes(),
        v.getSeconds()
      );
    }
    if (typeof v === 'number' && isFinite(v) && v > 20000 && v < 100000) {
      const daySerial = Math.floor(v + 1e-9);
      const frac = v - daySerial;
      const epoch = Date.UTC(1899, 11, 30);
      const d = new Date(epoch + daySerial * 86400000);
      const ms = Math.round(frac * 86400000);
      return new Date(
        d.getUTCFullYear(),
        d.getUTCMonth(),
        d.getUTCDate(),
        Math.floor(ms / 3600000),
        Math.floor((ms % 3600000) / 60000),
        Math.floor((ms % 60000) / 1000)
      );
    }
    const s = String(v).trim();
    if (/^\d+(\.\d+)?$/.test(s)) {
      const n = parseFloat(s);
      if (n > 20000 && n < 100000) return toDate(n);
    }
    // ISO / "YYYY-MM-DD HH:mm:ss"
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) {
      return new Date(
        +m[1], +m[2] - 1, +m[3],
        +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)
      );
    }
    // M/D/YYYY or M/D/YYYY H:mm
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) {
      return new Date(
        +m[3], +m[1] - 1, +m[2],
        +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)
      );
    }
    const parsed = new Date(s);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  /**
   * Operational date key (YYYY-MM-DD).
   * Cut-off 18:00 (6pm): timestamps from 18:00 day D through 17:59 day D+1
   * count as operational day D.
   * Matches user rule: Dec 22 = Dec 22 18:00 → Dec 23 17:59.
   */
  function toOpDateKey(v) {
    const dt = toDate(v);
    if (!dt) return null;
    let y = dt.getFullYear();
    let m = dt.getMonth();
    let d = dt.getDate();
    const hour = dt.getHours();
    // Before 18:00 → belong to previous calendar day
    if (hour < 18) {
      const prev = new Date(y, m, d - 1);
      y = prev.getFullYear();
      m = prev.getMonth();
      d = prev.getDate();
    }
    return y + '-' + pad2(m + 1) + '-' + pad2(d);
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

  /** Luzon vs VisMin from Destination Region (preferred) or branch/line fallback */
  function routeTypeFromRegion(destRegion, destBranch, lineName) {
    const r = String(destRegion || '').toUpperCase().trim();
    if (r) {
      if (/^(CDO|WVA|BSL|DVO)$/.test(r) || /VIS|MINDANAO|VISAYAS|MIN/.test(r)) {
        return 'VISMIN';
      }
      if (/^(SLU|NCR|NEL|NWL|SWL|SELU|NCR)$/.test(r) || /LUZON/.test(r)) {
        return 'LUZON';
      }
    }
    // Branch name hints
    const b = String(destBranch || '').toUpperCase();
    if (/CDO|DAVAO|CAGAYAN|ILOILO|BACOLOD|CEBU|TAGBILARAN|DUMAGUETE|BUTUAN|GENSAN|ZAMBOANGA|VISAYAS|MINDANAO/.test(b)) {
      return 'VISMIN';
    }
    if (/CAVITE|LAGUNA|MANILA|PASIG|PARADA|BULACAN|PAMPANGA|URDANETA|BATANGAS|NCR|SLU|NEL|NWL/.test(b)) {
      return 'LUZON';
    }
    // Line name / dest code bands (legacy)
    let code = parseInt(String(destBranch || '').replace(/\D/g, ''), 10);
    if (isNaN(code) && lineName) {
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
    return 'OTHER';
  }

  function normalizeCarrierOwn(v) {
    const u = String(v || '').toUpperCase().trim();
    if (!u) return null;
    if (u === 'OWN' || u.startsWith('OWN ') || u === '自有') return 'OWN';
    if (u.includes('THIRD') || u.includes('3PL') || u.includes('3 PL') || u.includes('三方') || u.includes('SP')) {
      return '3PL';
    }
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

        // --- New format (October.xlsx / Transportation tracking query) ---
        // V  = Actual departure time
        // AB = Carrier Name (trucker)
        // AC = Carrier (Own / Third party)
        // P  = Destination Region
        // N  = Destination Branch
        // T  = Reference Line Name
        // G  = Route Owner
        // J  = Plate No.
        // B  = Task ID
        // AI = Loading Tickets
        // W  = Check-out (fallback if Actual departure missing)

        let iDep = findCol(headers, [
          'actual departure time',
          /^actual departure$/,
          'actual truck departure time',
          /^actual truck departure/
        ]);
        // Prefer exact "Actual departure time" over "Set time to leave"
        if (iDep < 0) {
          iDep = findCol(headers, [/^set time to leave$/]);
        }

        const iCheckout = findCol(headers, [/^check-out$/, 'check out', 'checkout']);

        // Carrier Name (AB) — primary trucker field
        let iCarrierName = findCol(headers, [
          /^carrier name$/,
          "carrier's full name",
          'carrier full name',
          /^carrier.*full/
        ]);
        // Fallback: scan near end for "Carrier Name"
        if (iCarrierName < 0) {
          for (let i = headers.length - 1; i >= 0; i--) {
            if (String(headers[i]).toLowerCase().trim() === 'carrier name') {
              iCarrierName = i;
              break;
            }
          }
        }

        // Carrier flag Own / Third party (AC) — prefer last column literally named "Carrier"
        let iCarrierFlag = -1;
        for (let i = headers.length - 1; i >= 0; i--) {
          if (String(headers[i]).toLowerCase().trim() === 'carrier') {
            iCarrierFlag = i;
            break;
          }
        }
        if (iCarrierFlag < 0) {
          iCarrierFlag = findCol(headers, [/^carrier type$/, 'own / third', 'own or third']);
        }

        // Optional abbreviation column (old format)
        const iAbbr = findCol(headers, [
          'vehiclerier abbreviation',
          'carrier abbreviation',
          'abbreviation'
        ]);

        const iLine = findCol(headers, [
          'reference line name',
          'line name (task name)',
          'line name',
          'task name',
          'mission name'
        ]);
        const iRef = findCol(headers, ['reference line name']);
        const iDest = findCol(headers, ['destination dc code', 'dest dc']);
        const iDestBranch = findCol(headers, [
          'destination branch',
          'dest branch',
          'arrival branch'
        ]);
        const iDestRegion = findCol(headers, [
          'destination region',
          'dest region',
          'arrival region'
        ]);
        const iShipRegion = findCol(headers, [
          'shipping region',
          'departure region',
          'origin region'
        ]);
        const iArrArea = findCol(headers, ['arrival branch assigned agency area']);
        const iDepArea = findCol(headers, ['departure branch assigned agency area']);
        const iOwner = findCol(headers, ['route owner']);
        const iLt = findCol(headers, ['loading tickets']);
        const iTask = findCol(headers, ['task id', 'task number', 'task no']);
        const iPlate = findCol(headers, ['plate no', 'plate no.', 'plate number']);
        const iOpDay = findCol(headers, ['originating branch operation day']);

        if (iDep < 0 && iCheckout < 0) {
          throw new Error(
            'Column "Actual departure time" (col V) not found. ' +
            'Please upload the Transportation tracking query export.'
          );
        }
        if (iCarrierName < 0 && iAbbr < 0) {
          throw new Error(
            'Column "Carrier Name" (col AB) not found. ' +
            'Please upload the Transportation tracking query export.'
          );
        }

        const rows = [];
        for (let r = 1; r < aoa.length; r++) {
          const row = aoa[r];
          if (!row || !row.length) continue;

          const depVal = iDep >= 0 ? row[iDep] : null;
          const coVal = iCheckout >= 0 ? row[iCheckout] : null;
          // Operational date from Actual departure time (preferred), else Check-out
          const dateKey = toOpDateKey(depVal) || toOpDateKey(coVal);
          if (!dateKey) continue;

          const fullName = iCarrierName >= 0
            ? String(row[iCarrierName] == null ? '' : row[iCarrierName]).trim()
            : '';
          const abbr = iAbbr >= 0
            ? String(row[iAbbr] == null ? '' : row[iAbbr]).trim()
            : '';
          const carrierFlag = iCarrierFlag >= 0
            ? String(row[iCarrierFlag] == null ? '' : row[iCarrierFlag]).trim()
            : '';
          const lineName = iLine >= 0
            ? String(row[iLine] == null ? '' : row[iLine]).trim()
            : '';
          const refLine = iRef >= 0
            ? String(row[iRef] == null ? '' : row[iRef]).trim()
            : '';
          const destCode = iDest >= 0 ? row[iDest] : null;
          const destBranch = iDestBranch >= 0
            ? String(row[iDestBranch] == null ? '' : row[iDestBranch]).trim()
            : '';
          const destRegion = iDestRegion >= 0
            ? String(row[iDestRegion] == null ? '' : row[iDestRegion]).trim()
            : '';
          const shipRegion = iShipRegion >= 0
            ? String(row[iShipRegion] == null ? '' : row[iShipRegion]).trim()
            : '';
          const arrArea = iArrArea >= 0
            ? String(row[iArrArea] == null ? '' : row[iArrArea]).trim()
            : '';
          const depArea = iDepArea >= 0
            ? String(row[iDepArea] == null ? '' : row[iDepArea]).trim()
            : '';
          const routeOwner = iOwner >= 0
            ? String(row[iOwner] == null ? '' : row[iOwner]).trim()
            : '';
          const ownFlag = normalizeCarrierOwn(carrierFlag);

          rows.push({
            dateKey,
            taskId: iTask >= 0 ? row[iTask] : null,
            plate: iPlate >= 0 ? row[iPlate] : null,
            trucker: fullName || abbr,
            truckerAbbr: abbr,
            owner: routeOwner || fullName,
            carrierFlag,
            ownFlag,
            route: refLine || lineName,
            lineName,
            destCode,
            destBranch,
            destRegion,
            shipRegion,
            routeType: routeTypeFromRegion(
              destRegion || arrArea || depArea,
              destBranch,
              refLine || lineName
            ),
            depArea,
            arrArea,
            lt: iLt >= 0 ? (parseFloat(row[iLt]) || 0) : 0,
            opDay: iOpDay >= 0 ? toOpDateKey(row[iOpDay]) : null
          });
        }

        if (!rows.length) {
          throw new Error(
            'No rows with a valid Actual departure time. ' +
            'Check that the file uses the Transportation tracking query layout.'
          );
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
    dropZone.addEventListener('dragover', e => {
      e.preventDefault();
      dropZone.classList.add('dragover');
    });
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
