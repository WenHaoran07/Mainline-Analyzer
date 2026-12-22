/* ==========================================================================
   MODULE: YUNYI & CJ DEPARTURE MONITOR — APP
   ========================================================================== */
const YcdApp = (() => {
  function init() {
    if (typeof YcdYunyiCj !== 'undefined') YcdYunyiCj.init();
    if (typeof YcdFileProcessor !== 'undefined') {
      YcdFileProcessor.init(function () {
        if (typeof YcdYunyiCj !== 'undefined') YcdYunyiCj.onDataReady();
      });
    }
  }
  return { init };
})();

document.addEventListener('DOMContentLoaded', YcdApp.init);
