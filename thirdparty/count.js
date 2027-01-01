// Page views only. Load this listener before statistics.js, never on a privacy notice.
(() => {
  'use strict';
  if (location.origin !== 'https://brdauria.github.io' || window !== window.top) return;
  const path = location.pathname.replace(/\/index\.html$/, '/');
  const pages = ['/', '/en/', '/VQTPlot/', '/VQTPlot/index-mathjs.html',
    '/VQTPlot/index-pyodide.html', '/RatchetingRegionPlot/'];
  if (!pages.includes(path)) return;

  // Send a fixed public path only. ns asks GoatCounter to skip session matching.
  document.addEventListener('bd:count-approved', () => {
    if (document.visibilityState !== 'visible' || !window.fetch) return;
    const url = 'https://brdauria.goatcounter.com/count?p=' + encodeURIComponent(path) + '&ns=true';
    fetch(url, {
      method: 'GET', mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer',
      cache: 'no-store', redirect: 'error'
    }).catch(() => {}); // No fallback or retries if blocked.
  }, { once: true });
})();
