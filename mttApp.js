/* ==========================================================================
   MODULE: MTT MAIN APPLICATION COORDINATOR
   ========================================================================== */
const MttApp = (() => {
  function getRouteFilter() {
    const el = document.getElementById('selectRouteType');
    return el ? el.value : 'ALL';
  }

  function getOwnerFilter() {
    const el = document.getElementById('selectOwner');
    if (el && el.value) return el.value;
    if (typeof MttFileProcessor !== 'undefined' && MttFileProcessor.getOwnerFilter) {
      return MttFileProcessor.getOwnerFilter();
    }
    return 'SLU';
  }

  function updateOwnerBadge() {
    const badge = document.getElementById('ownerBadge');
    const f = getOwnerFilter();
    if (badge) {
      badge.textContent = f === 'ALL' ? 'All owners' : f;
      badge.style.background = f === 'SLU' ? '#6A1B9A' : (f === 'ALL' ? '#E65100' : '#1565C0');
    }
  }

  function onOwnerFilterChange() {
    const next = getOwnerFilter();
    if (typeof MttFileProcessor !== 'undefined' && MttFileProcessor.setOwnerFilter) {
      MttFileProcessor.setOwnerFilter(next);
    }
    updateOwnerBadge();
    const prev = document.getElementById('selectPrev');
    const latest = document.getElementById('selectLatest');
    const dPrev = prev ? prev.value : null;
    const dLatest = latest ? latest.value : null;
    if (dPrev && dLatest) {
      runCompare(dPrev, dLatest, getRouteFilter(), false);
    }
    // Refresh active secondary modules that read storedRows
    try {
      if (typeof MttAllData !== 'undefined' && MttAllData.render) MttAllData.render();
      if (typeof MttTravelReport !== 'undefined' && MttTravelReport.render) MttTravelReport.render();
      if (typeof MttMonthlyReport !== 'undefined' && MttMonthlyReport.render) MttMonthlyReport.render();
      if (typeof MttRateMatrix !== 'undefined' && MttRateMatrix.render) MttRateMatrix.render();
      if (typeof MttWeeklyMonthly !== 'undefined' && MttWeeklyMonthly.render) MttWeeklyMonthly.render();
      if (typeof MttRouteExplorer !== 'undefined' && MttRouteExplorer.run) MttRouteExplorer.run();
      if (typeof MttTruckSizeDispatch !== 'undefined' && MttTruckSizeDispatch.run) MttTruckSizeDispatch.run();
      if (typeof Mtt490Departure !== 'undefined' && Mtt490Departure.run) Mtt490Departure.run();
      if (typeof MttPlanFeasibility !== 'undefined' && MttPlanFeasibility.run) MttPlanFeasibility.run();
      if (typeof MttPlanAbnormality !== 'undefined' && MttPlanAbnormality.run) MttPlanAbnormality.run();
      if (typeof MttSupervisor !== 'undefined' && MttSupervisor.render) MttSupervisor.render();
    } catch (e) { console.warn('Owner filter refresh', e); }
  }

  function runCompare(datePrev, dateLatest, routeFilter, useCompareLoader) {
    if (!routeFilter) routeFilter = getRouteFilter();
    const { storedRows, storedDates } = MttFileProcessor.getState();
    if (!storedRows) {
      alert('Please upload an Excel file first.');
      return;
    }
    const loading = document.getElementById('loading');
    const loadingCompare = document.getElementById('loadingCompare');
    const results = document.getElementById('results');

    if (useCompareLoader && loadingCompare) {
      loadingCompare.classList.remove('hidden');
      if (loading) loading.classList.add('hidden');
    } else if (loading) {
      loading.classList.remove('hidden');
    }
    if (results) results.classList.add('hidden');

    setTimeout(() => {
      try {
        const data = MttDataAnalyzer.compute(datePrev, dateLatest, routeFilter, storedRows, storedDates);
        MttUIManager.render(data);
        // Refresh Delay Reason / Problem Encountered for focus day
        if (typeof MttDelayReason !== 'undefined') {
          MttDelayReason.render(dateLatest);
        }
        if (typeof MttDelayMonthlySummary !== 'undefined') {
          MttDelayMonthlySummary.onDataReady();
        }
        if (typeof MttProblemReport !== 'undefined') {
          MttProblemReport.render();
        }
        if (typeof MttWeeklyMonthly !== 'undefined') {
          MttWeeklyMonthly.onDataReady();
        }
        if (typeof MttRateMatrix !== 'undefined') {
          MttRateMatrix.onDataReady();
        }
        if (typeof MttPlanFeasibility !== 'undefined') {
          MttPlanFeasibility.onDataReady();
        }
        if (typeof MttPlanAbnormality !== 'undefined') {
          MttPlanAbnormality.onDataReady();
        }
        if (typeof MttTruckSizeDispatch !== 'undefined') {
          MttTruckSizeDispatch.onDataReady();
        }
        if (typeof Mtt490Departure !== 'undefined') {
          Mtt490Departure.onDataReady();
        }
        if (typeof MttRouteExplorer !== 'undefined') {
          MttRouteExplorer.onDataReady();
        }
        if (typeof MttAllData !== 'undefined') {
          MttAllData.onDataReady();
        }
        if (typeof MttSupervisor !== 'undefined') {
          MttSupervisor.onDataReady();
        }
        if (typeof MttTravelReport !== 'undefined') {
          MttTravelReport.onDataReady();
        }
        if (typeof MttMonthlyReport !== 'undefined') {
          MttMonthlyReport.onDataReady();
        }
      } catch (err) {
        console.error(err);
        alert('Error during comparison: ' + err.message);
        if (loading) loading.classList.add('hidden');
        if (loadingCompare) loadingCompare.classList.add('hidden');
      }
    }, 100);
  }

  function triggerCompare() {
    const d1 = document.getElementById('selectPrev').value;
    const d2 = document.getElementById('selectLatest').value;
    const filter = getRouteFilter();
    if (!d1 || !d2) {
      alert('Please select both dates.');
      return;
    }
    runCompare(d1, d2, filter, true);
  }

  function init() {
    MttUIManager.initTabs();
    if (typeof MttChartManager !== 'undefined' && MttChartManager.initGraphFocus) MttChartManager.initGraphFocus();
    if (typeof MttDelayReason !== 'undefined') MttDelayReason.init();
    if (typeof MttDelayMonthlySummary !== 'undefined') MttDelayMonthlySummary.init();
    if (typeof MttProblemReport !== 'undefined') MttProblemReport.init();
    if (typeof MttWeeklyMonthly !== 'undefined') MttWeeklyMonthly.init();
    if (typeof MttRateMatrix !== 'undefined') MttRateMatrix.init();
    if (typeof MttPlanFeasibility !== 'undefined') MttPlanFeasibility.init();
    if (typeof MttPlanAbnormality !== 'undefined') MttPlanAbnormality.init();
    if (typeof MttTruckSizeDispatch !== 'undefined') MttTruckSizeDispatch.init();
    if (typeof Mtt490Departure !== 'undefined') Mtt490Departure.init();
    if (typeof MttRouteExplorer !== 'undefined') MttRouteExplorer.init();
    if (typeof MttAllData !== 'undefined') MttAllData.init();
    if (typeof MttSupervisor !== 'undefined') MttSupervisor.init();
    if (typeof MttTravelReport !== 'undefined') MttTravelReport.init();
    if (typeof MttMonthlyReport !== 'undefined') MttMonthlyReport.init();

    MttFileProcessor.init((d1, d2, group) => {
      runCompare(d1, d2, group || 'ALL', false);
    });

    const btn = document.getElementById('btnCompare');
    if (btn) btn.addEventListener('click', triggerCompare);

    const selRoute = document.getElementById('selectRouteType');
    if (selRoute) selRoute.addEventListener('change', triggerCompare);

    // Top-level: Day Comparison / All Data / TT Report / On-time by Supervisor
    function switchMainTab(which) {
      const day = document.getElementById('mttDayPanel');
      const all = document.getElementById('mttAllDataPanel');
      const report = document.getElementById('mttTravelReportPanel');
      const monthly = document.getElementById('mttMonthlyReportPanel');
      const sup = document.getElementById('mttSupPanel');
      const plan = document.getElementById('mttPlanPanel');
      const planAbn = document.getElementById('mttPlanAbnPanel');
      const routeEx = document.getElementById('mttRouteExPanel');
      const truckSize = document.getElementById('mttTruckSizePanel');
      const d490 = document.getElementById('mtt490Panel');
      const btnDay = document.getElementById('tabMttDay');
      const btnAll = document.getElementById('tabMttAllData');
      const btnReport = document.getElementById('tabMttReport');
      const btnMonthly = document.getElementById('tabMttMonthly');
      const btnSup = document.getElementById('tabMttSup');
      const btnPlan = document.getElementById('tabMttPlan');
      const btnPlanAbn = document.getElementById('tabMttPlanAbn');
      const btnRouteEx = document.getElementById('tabMttRouteEx');
      const btnTruckSize = document.getElementById('tabMttTruckSize');
      const btn490 = document.getElementById('tabMtt490');
      if (day) day.classList.add('hidden');
      if (all) all.classList.add('hidden');
      if (report) report.classList.add('hidden');
      if (monthly) monthly.classList.add('hidden');
      if (sup) sup.classList.add('hidden');
      if (plan) plan.classList.add('hidden');
      if (planAbn) planAbn.classList.add('hidden');
      if (routeEx) routeEx.classList.add('hidden');
      if (truckSize) truckSize.classList.add('hidden');
      if (d490) d490.classList.add('hidden');
      if (btnDay) btnDay.classList.remove('active');
      if (btnAll) btnAll.classList.remove('active');
      if (btnReport) btnReport.classList.remove('active');
      if (btnMonthly) btnMonthly.classList.remove('active');
      if (btnSup) btnSup.classList.remove('active');
      if (btnPlan) btnPlan.classList.remove('active');
      if (btnPlanAbn) btnPlanAbn.classList.remove('active');
      if (btnRouteEx) btnRouteEx.classList.remove('active');
      if (btnTruckSize) btnTruckSize.classList.remove('active');
      if (btn490) btn490.classList.remove('active');
      if (which === 'all') {
        if (all) all.classList.remove('hidden');
        if (btnAll) btnAll.classList.add('active');
        if (typeof MttAllData !== 'undefined') MttAllData.render();
      } else if (which === 'report') {
        if (report) report.classList.remove('hidden');
        if (btnReport) btnReport.classList.add('active');
        if (typeof MttTravelReport !== 'undefined') MttTravelReport.render();
      } else if (which === 'monthly') {
        if (monthly) monthly.classList.remove('hidden');
        if (btnMonthly) btnMonthly.classList.add('active');
        if (typeof MttMonthlyReport !== 'undefined') MttMonthlyReport.render();
      } else if (which === 'sup') {
        if (sup) sup.classList.remove('hidden');
        if (btnSup) btnSup.classList.add('active');
        if (typeof MttSupervisor !== 'undefined') MttSupervisor.render();
      } else if (which === 'plan') {
        if (plan) plan.classList.remove('hidden');
        if (btnPlan) btnPlan.classList.add('active');
        if (typeof MttPlanFeasibility !== 'undefined') MttPlanFeasibility.run();
      } else if (which === 'planAbn') {
        if (planAbn) planAbn.classList.remove('hidden');
        if (btnPlanAbn) btnPlanAbn.classList.add('active');
        if (typeof MttPlanAbnormality !== 'undefined') MttPlanAbnormality.run();
      } else if (which === 'truckSize') {
        if (truckSize) truckSize.classList.remove('hidden');
        if (btnTruckSize) btnTruckSize.classList.add('active');
        if (typeof MttTruckSizeDispatch !== 'undefined') MttTruckSizeDispatch.run();
      } else if (which === 'd490') {
        if (d490) d490.classList.remove('hidden');
        if (btn490) btn490.classList.add('active');
        if (typeof Mtt490Departure !== 'undefined') Mtt490Departure.run();
      } else if (which === 'routeEx') {
        if (routeEx) routeEx.classList.remove('hidden');
        if (btnRouteEx) btnRouteEx.classList.add('active');
        if (typeof MttRouteExplorer !== 'undefined') MttRouteExplorer.run();
      } else {
        if (day) day.classList.remove('hidden');
        if (btnDay) btnDay.classList.add('active');
      }
    }
    const btnDay = document.getElementById('tabMttDay');
    const btnAll = document.getElementById('tabMttAllData');
    const btnReport = document.getElementById('tabMttReport');
    const btnMonthly = document.getElementById('tabMttMonthly');
    const btnSup = document.getElementById('tabMttSup');
    const btnPlan = document.getElementById('tabMttPlan');
    const btnPlanAbn = document.getElementById('tabMttPlanAbn');
    if (btnDay) btnDay.addEventListener('click', () => switchMainTab('day'));
    if (btnAll) btnAll.addEventListener('click', () => switchMainTab('all'));
    if (btnReport) btnReport.addEventListener('click', () => switchMainTab('report'));
    if (btnMonthly) btnMonthly.addEventListener('click', () => switchMainTab('monthly'));
    if (btnSup) btnSup.addEventListener('click', () => switchMainTab('sup'));
    if (btnPlan) btnPlan.addEventListener('click', () => switchMainTab('plan'));
    if (btnPlanAbn) btnPlanAbn.addEventListener('click', () => switchMainTab('planAbn'));
    const btnRouteEx = document.getElementById('tabMttRouteEx');
    const btnTruckSizeOuter = document.getElementById('tabMttTruckSize');
    if (btnTruckSizeOuter) btnTruckSizeOuter.addEventListener('click', () => switchMainTab('truckSize'));
    const btn490Outer = document.getElementById('tabMtt490');
    if (btn490Outer) btn490Outer.addEventListener('click', () => switchMainTab('d490'));
    if (btnRouteEx) btnRouteEx.addEventListener('click', () => switchMainTab('routeEx'));

    // Truck owner filter (default SLU; All / other owners on demand)
    const selOwner = document.getElementById('selectOwner');
    if (selOwner) {
      selOwner.addEventListener('change', onOwnerFilterChange);
      updateOwnerBadge();
    }
  }

  return { init, runCompare, getOwnerFilter, onOwnerFilterChange, updateOwnerBadge };
})();

document.addEventListener('DOMContentLoaded', MttApp.init);
