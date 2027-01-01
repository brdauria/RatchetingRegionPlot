// A single local choice for the academic site and its two simulators.
// This file makes no network requests. Privacy notices load it without count.js.
(() => {
  'use strict';
  if (location.origin !== 'https://brdauria.github.io' || window !== window.top) return;
  const panel = document.querySelector('[data-statistics]');
  if (!panel) return;
  const key = 'bd-stats-v1';
  const lifetime = 365 * 86400000;
  const italian = document.documentElement.lang === 'it';
  const labels = italian ? {
    on: 'Statistiche attive', off: 'Statistiche disattivate',
    question: 'Vuoi contribuire alle statistiche?',
    info: 'Con il tuo consenso, GoatCounter conta le pagine viste per migliorare il sito di Bernardo D’Auria e i simulatori VQTPlot e RatchetingRegionPlot. Riceve il percorso della pagina, l’IP e i dati tecnici del browser. La scelta vale per tutti e tre e puoi cambiarla in qualsiasi momento.',
    yes: 'Accetta', no: 'Rifiuta', change: 'Modifica', revoke: 'Revoca il consenso',
    error: 'Statistiche disattivate. Il browser non permette di salvare la scelta.',
    privacy: 'Informativa privacy', url: '/legal.html#visits'
  } : {
    on: 'Statistics enabled', off: 'Statistics disabled',
    question: 'Would you like to contribute to usage statistics?',
    info: 'With your consent, GoatCounter counts page views to improve Bernardo D’Auria’s website and the VQTPlot and RatchetingRegionPlot simulators. It receives the page path, IP address and technical browser data. Your choice covers all three and you can change it at any time.',
    yes: 'Accept', no: 'Decline', change: 'Change', revoke: 'Withdraw consent',
    error: 'Statistics disabled. Your browser cannot save this preference.',
    privacy: 'Privacy notice', url: '/en/legal.html#visits'
  };

  function read() {
    try {
      if (localStorage.getItem('skipgc') === 't') return 'no';
      const record = JSON.parse(localStorage.getItem(key));
      if (!record) return '';
      const age = Date.now() - record.at;
      if (!Number.isSafeInteger(record.at) || age < 0 || age >= lifetime) {
        localStorage.removeItem(key);
        return '';
      }
      return ['yes', 'no'].includes(record.choice) ? record.choice : '';
    } catch { return 'blocked'; }
  }

  let blocked = false;
  function save(choice) {
    try {
      localStorage.setItem(key, JSON.stringify({ choice, at: Date.now() }));
      if (choice === 'yes') localStorage.removeItem('skipgc');
      if (read() !== choice) throw new Error();
    } catch {
      blocked = true;
      try { localStorage.removeItem(key); } catch { /* Storage is disabled. */ }
    }
    refresh();
    status.focus({preventScroll: true});
  }

  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  status.tabIndex = -1;
  function button(label, action) {
    const node = document.createElement('button');
    node.type = 'button';
    node.textContent = label;
    node.addEventListener('click', action);
    return node;
  }
  const link = document.createElement('a');
  link.href = labels.url;
  link.textContent = labels.privacy;
  function render(choice) {
    status.textContent = choice === 'blocked' ? labels.error : choice === 'yes' ? labels.on :
      choice === 'no' ? labels.off : labels.question;
    panel.replaceChildren(status);
    if (!choice) {
      const details = document.createElement('span');
      details.textContent = labels.info + ' ';
      details.append(link);
      panel.append(details, button(labels.no, () => save('no')), button(labels.yes, () => save('yes')));
    } else if (choice === 'yes') {
      panel.append(button(labels.revoke, () => save('no')));
    } else if (choice === 'no') {
      panel.append(button(labels.change, () => { render(''); status.focus(); }));
    }
    panel.hidden = false;
  }

  function refresh() {
    const choice = blocked ? 'blocked' : read();
    render(choice);
    if (choice === 'yes' && document.visibilityState === 'visible') {
      document.dispatchEvent(new Event('bd:count-approved'));
    }
  }
  // Old exclusion bookmarks may still opt out, but a URL must never grant consent.
  if (location.hash === '#toggle-goatcounter') save('no');
  else refresh();
  window.addEventListener('storage', e => {
    if (e.key === key || e.key === 'skipgc' || e.key === null) refresh();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
})();
