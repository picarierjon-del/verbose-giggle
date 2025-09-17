(function () {
  // ---------- Selettori rapidi ----------
  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);
  const fmt = n => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n || 0);

  // ---------- Stato ----------
  const LS_STATE = 'contabilita_supersmart_v2';
  const LS_THEME = 'cont_theme';
  const state = JSON.parse(localStorage.getItem(LS_STATE) || '{"vendite":[],"spese":[]}');
  let filter = { start: null, end: null };

  function save() { localStorage.setItem(LS_STATE, JSON.stringify(state)); }
  function showSnack(msg) {
    const el = $('#snackbar');
    el.textContent = msg;
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 2000);
  }

  // ---------- Tema chiaro/scuro ----------
  function applyTheme(theme) {
    document.body.dataset.theme = theme;
    $('#darkToggle').checked = theme === 'dark';
  }
  const pref = localStorage.getItem(LS_THEME)
    || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(pref);

  $('#darkToggle').addEventListener('change', e => {
    const t = e.target.checked ? 'dark' : 'light';
    localStorage.setItem(LS_THEME, t);
    applyTheme(t);
  });
  $('#darkToggleTop').addEventListener('click', () => {
    const cur = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem(LS_THEME, cur);
    applyTheme(cur);
  });

  // ---------- Menu laterale (drawer) ----------
  const drawer = $('#drawer'), scrim = $('#scrim');
  const openDrawer = () => { drawer.classList.add('open'); scrim.hidden = false; };
  const closeDrawer = () => { drawer.classList.remove('open'); scrim.hidden = true; };

  $('#menuToggle').addEventListener('click', openDrawer);
  $('#drawerClose').addEventListener('click', closeDrawer);
  scrim.addEventListener('click', closeDrawer);
  $$('.drawer-link').forEach(btn =>
    btn.addEventListener('click', () => { switchTab(btn.dataset.tab); closeDrawer(); })
  );

  // ---------- Tab switching ----------
  function switchTab(tab) {
    $$('.tab-button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    $$('.tab').forEach(s => s.classList.toggle('active', s.id === tab));
    if (tab === 'riepilogo') renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  $$('.tab-button').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

  // ---------- Tabelle vendite e spese ----------
  function row(tbody, item, type) {
    const tr = document.createElement('tr');
    tr.innerHTML =
      `<td>${item.data}</td>
       <td>${item.desc}</td>
       <td>${fmt(item.netto)}</td>
       <td>${item.ivaPerc}%</td>
       <td>${fmt(item.iva)}</td>
       <td>${fmt(item.tot)}</td>
       <td><button class="danger" data-type="${type}" data-id="${item.id}">✕</button></td>`;
    tbody.appendChild(tr);
  }

  function renderTables() {
    const vtb = $('#tableVendite tbody'), stb = $('#tableSpese tbody');
    vtb.innerHTML = ''; stb.innerHTML = '';
    state.vendite.forEach(v => row(vtb, v, 'vendite'));
    state.spese.forEach(s => row(stb, s, 'spese'));
  }

  // ---------- KPI e grafici ----------
  let chSaldo, chWeek, chMonth, chYear;

  function inRange(d) {
    if (!filter.start && !filter.end) return true;
    const dt = new Date(d);
    if (filter.start && dt < filter.start) return false;
    if (filter.end && dt > filter.end) return false;
    return true;
  }

  function sums() {
    const vendite = state.vendite.filter(v => inRange(v.data));
    const spese = state.spese.filter(s => inRange(s.data));
    const vNet = vendite.reduce((a, b) => a + b.netto, 0);
    const vIva = vendite.reduce((a, b) => a + b.iva, 0);
    const sNet = spese.reduce((a, b) => a + b.netto, 0);
    const sIva = spese.reduce((a, b) => a + b.iva, 0);
    const utile = vNet - sNet, ivaVers = vIva - sIva, saldo = utile + ivaVers;
    return { vendite, spese, vNet, vIva, sNet, sIva, utile, ivaVers, saldo };
  }

  function renderKPI() {
    const { vNet, vIva, sNet, sIva, utile, ivaVers, saldo } = sums();
    $('#v-netto-sum').textContent = fmt(vNet);
    $('#v-iva-sum').textContent = fmt(vIva);
    $('#s-netto-sum').textContent = fmt(sNet);
    $('#s-iva-sum').textContent = fmt(sIva);
    $('#utile').textContent = fmt(utile);
    $('#iva-versare').textContent = fmt(ivaVers);
    $('#saldo').textContent = fmt(saldo);
  }

  function renderCharts() {
    [chSaldo, chWeek, chMonth, chYear].forEach(c => c && c.destroy());

    const { vendite, spese } = sums();
    const now = new Date();

    // Saldo cumulativo
    const all = [
      ...vendite.map(v => ({ t: v.data, val: v.netto })),
      ...spese.map(s => ({ t: s.data, val: -s.netto }))
    ].sort((a, b) => (a.t || '').localeCompare(b.t || ''));

    let cum = 0, labels = [], values = [];
    all.forEach(p => { cum += p.val; labels.push(p.t); values.push(cum); });
    if (labels.length === 0) { labels = ['']; values = [0]; }

    chSaldo = new Chart($('#chartSaldo').getContext('2d'), {
      type: 'line',
      data: { labels, datasets: [{ label: 'Saldo cumulativo', data: values, borderColor: '#1f6feb', fill: false }] },
      options: { responsive: true, maintainAspectRatio: false }
    });

    // Helpers per range
    const startOf = (type) => {
      const d = new Date();
      if (type === 'week') { const day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day); }
      if (type === 'month') { d.setDate(1); }
      if (type === 'year') { d.setMonth(0, 1); }
      d.setHours(0, 0, 0, 0);
      return d;
    };
    const sum = (arr, start, end) =>
      arr.filter(x => { const dx = new Date(x.data); return dx >= start && dx < end; })
         .reduce((a, b) => a + b.netto, 0);

    const endOfWeek = new Date(startOf('week')); endOfWeek.setDate(endOfWeek.getDate() + 7);
    const endOfMonth = new Date(startOf('month').getFullYear(), startOf('month').getMonth() + 1, 1);
    const endOfYear = new Date(startOf('year').getFullYear() + 1, 0, 1);

    chWeek = new Chart($('#chartWeek').getContext('2d'), {
      type: 'bar',
      data: { labels: ['Vendite', 'Spese'],
              datasets: [{ label: 'Settimana', data: [sum(vendite, startOf('week'), endOfWeek),
                                                     sum(spese, startOf('week'), endOfWeek)],
                          backgroundColor: ['#1f6feb', '#d1242f'] }] },
      options: { responsive: true, maintainAspectRatio: false }
    });

    chMonth = new Chart($('#chartMonth').getContext('2d'), {
      type: 'bar',
      data: { labels: ['Vendite', 'Spese'],
              datasets: [{ label: 'Mese', data: [sum(vendite, startOf('month'), endOfMonth),
                                                sum(spese, startOf('month'), endOfMonth)],
                          backgroundColor: ['#1f6feb', '#d1242f'] }] },
      options: { responsive: true, maintainAspectRatio: false }
    });

    chYear = new Chart($('#chartYear').getContext('2d'), {
      type: 'bar',
      data: { labels: ['Vendite', 'Spese'],
              datasets: [{ label: 'Anno', data: [sum(vendite, startOf('year'), endOfYear),
                                               sum(spese, startOf('year'), endOfYear)],
                          backgroundColor: ['#1f6feb', '#d1242f'] }] },
      options: { responsive: true, maintainAspectRatio: false }
    });
  }

  function renderAll() {
    renderTables();
    renderKPI();
    renderCharts();
  }

  // ---------- Aggiungi / Elimina ----------
  function addItem(type, data, desc, nettoStr, ivaPerc) {
    const netto = Function(`"use strict";return (${nettoStr.replace(',', '.').replace(/[^-+*/().0-9]/g, '')||0})`)();
    const n = isFinite(netto) ? +netto : 0;
    const p = +ivaPerc || 0;
    const iva = n * p / 100, tot = n + iva;
    state[type].push({ id: Date.now().toString(), data, desc, netto: n, ivaPerc: p, iva, tot });
    save(); renderAll(); showSnack(type === 'vendite' ? 'Vendita aggiunta' : 'Spesa aggiunta');
  }

  $('#formVendite').addEventListener('submit', e => {
    e.preventDefault();
    addItem('vendite', $('#v-data').value, $('#v-desc').value, $('#v-netto').value, $('#v-iva').value);
    e.target.reset();
  });
  $('#formSpese').addEventListener('submit', e => {
    e.preventDefault();
    addItem('spese', $('#s-data').value, $('#s-desc').value, $('#s-netto').value, $('#s-iva').value);
    e.target.reset();
  });

  document.body.addEventListener('click', e => {
    const btn = e.target.closest('button[data-id]');
    if (!btn) return;
    const t = btn.dataset.type, id = btn.dataset.id;
    state[t] = state[t].filter(x => x.id !== id);
    save(); renderAll(); showSnack('Riga eliminata');
  });

  // ---------- Backup / Ripristino ----------
  $('#btnExport').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'backup_contabilita.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $('#fileImport').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(r.result);
        state.vendite = d.vendite || [];
        state.spese = d.spese || [];
        save(); renderAll(); showSnack('Dati importati');
      } catch { alert('File non valido'); }
    };
    r.readAsText(f); e.target.value = '';
  });

  $('#btnReset').addEventListener('click', () => {
    if (confirm('Cancellare tutti i dati?')) {
      state.vendite = [];
      state.spese = [];
      save(); renderAll();
      showSnack('Dati cancellati');
    }
  });

  // ---------- Avvio ----------
  renderAll();
})();