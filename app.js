/* ==========================================================
   Tischrunde – App-Logik
   Kein Framework, kein Server. Daten kommen aus games.json
   und fragen.json. Einstellungen landen im localStorage.
   ========================================================== */
'use strict';

(() => {
  // ---------- kleine Helfer ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').toLowerCase()
    .replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss')
    .replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const rand = (n) => Math.floor(Math.random() * n);
  const pick = (arr) => arr[rand(arr.length)];
  const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const store = {
    get(k, d) { try { const v = localStorage.getItem('kk_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('kk_' + k, JSON.stringify(v)); } catch (e) { /* privat-Modus o. ä. */ } },
  };

  const EMPTY_FILTER = { spieler: 0, material: [], level: [], ort: '', handy: false };

  const state = {
    data: null,
    fragen: null,
    favs: new Set(store.get('favs', [])),
    af: store.get('alkoholfrei', false),
    filter: Object.assign({}, EMPTY_FILTER, store.get('filter', {})),
    q: '',
    filterOpen: false,
    players: store.get('players', []),
    turn: 0,
    decks: {},
    navDepth: 0,
  };

  // ---------- Alkoholfrei-Modus ----------
  // Ersetzt Trink-Formulierungen durch Punkte/Aufgaben. Die Reihenfolge ist wichtig:
  // erst die langen, speziellen Wendungen, dann die allgemeinen.
  const AF_RULES = [
    [/Trinkregeln/g, 'Strafregeln'], [/Trinkregel/g, 'Strafregel'],
    [/Trinkspiele/g, 'Partyspiele'], [/Trinkspiel/g, 'Partyspiel'],
    [/Trinkpartner(in)?/g, 'Strafpartner'], [/Trinkkumpel/g, 'Strafpartner'],
    [/Sauflevel/g, 'Chaoslevel'],
    [/\btrinkt (?:[\wäöüÄÖÜß-]+ ){1,2}(?:aus|leer)\b(?!\s+(?:dem|der|einem|einer|seinem|ihrem|deinem|eurem))/g, 'kassiert 5 Punkte'],
    [/\btrinken (?:[\wäöüÄÖÜß-]+ ){1,2}(?:aus|leer)\b(?!\s+(?:dem|der|einem|einer|seinem|ihrem|deinem|eurem))/g, 'kassieren 5 Punkte'],
    [/\b(?:[\wäöüÄÖÜß-]+ )?(?:Glas|Getränk|Becher|Bier) (?:austrinken|leeren|leer trinken)\b/g, '5 Punkte kassieren'],
    [/\bTrinke\b/g, 'Kassiere'],
    [/\btrinkt (sein Glas )?auf ex\b/g, 'kassiert 5 Punkte'],
    [/\btrinken (ihr Glas )?auf ex\b/g, 'kassieren 5 Punkte'],
    [/\bauf ex\b/g, 'mit 5 Punkten'],
    [/\bzu trinken\b/g, 'zu kassieren'], [/\bzum Trinken\b/g, 'zum Punktekassieren'],
    [/\bmittrinkt\b/g, 'mitkassiert'], [/\baustrinken\b/g, '5 Punkte kassieren'],
    [/\b(?:einen |ein )?kleine[nr]? Schluck\b/g, 'ein Punkt'],
    [/Trinkvariante/g, 'Partyvariante'], [/Trink-Aktion/g, 'Straf-Aktion'], [/Trinkwort/g, 'Strafwort'],
    [/\bext\b/g, 'kassiert 5 Punkte'], [/\bexen\b/g, '5 Punkte kassieren'],
    [/\btrinkt (einen|ein) (Shot|Kurzen)/g, 'zieht eine Strafaufgabe'],
    [/\btrinken (einen|ein) (Shot|Kurzen)/g, 'ziehen eine Strafaufgabe'],
    [/\b(einen|ein) (Shot|Kurzen)/g, 'eine Strafaufgabe'],
    [/\bShots\b/g, 'Strafaufgaben'], [/\bShot\b/g, 'Strafaufgabe'],
    [/Schlücke/g, 'Punkte'], [/Schluck/g, 'Punkt'], [/schlücke/g, 'punkte'], [/schluck/g, 'punkt'],
    [/\btrinkt(?=\s*([.,;:!?)–]|$))/g, 'kassiert einen Punkt'],
    [/\btrinken(?=\s*([.,;:!?)–]|$))/g, 'kassieren einen Punkt'],
    [/\bTrinkt\b/g, 'Kassiert'], [/\btrinkt\b/g, 'kassiert'],
    [/\btrinken\b/g, 'kassieren'], [/\btrinke\b/g, 'kassiere'], [/\btrinkst\b/g, 'kassierst'], [/\btrink\b/g, 'kassier'],
    [/\bgetrunken\b/g, 'kassiert'], [/\bmittrinken\b/g, 'mitkassieren'],
    [/\bBiere\b/g, 'Getränke'], [/\bBier\b/g, 'Getränk'],
  ];
  const t = (s) => {
    if (!state.af || !s) return s;
    let out = String(s);
    for (const [re, rep] of AF_RULES) out = out.replace(re, rep);
    return out;
  };

  // Leichte Variante für Spiele, bei denen das Trinken selbst die Aufgabe ist
  // (Bierpong, Flunkyball …): nur „Bier“ wird zu „Getränk“.
  const tLight = (s) => (!state.af || !s) ? s : String(s)
    .replace(/Trinkspiel/g, 'Partyspiel').replace(/\bBiere\b/g, 'Getränke').replace(/\bBier\b/g, 'Getränk');

  const LEVEL_NAMES =['', 'gemütlich', 'mittel', 'heftig'];
  const LEVEL_NAMES_AF = ['', 'entspannt', 'mittel', 'wild'];
  const levelName = (n) => (state.af ? LEVEL_NAMES_AF : LEVEL_NAMES)[n] || '';
  const levelIcons = (n) => {
    const ic = state.af ? '🔥' : '🍺';
    let h = '<span class="level" aria-label="Level ' + n + ' von 3">';
    for (let i = 1; i <= 3; i++) h += `<span class="${i <= n ? 'on' : 'off'}">${ic}</span>`;
    return h + '</span>';
  };
  const playersText = (g) => {
    const { min, max } = g.spieler;
    if (!max || max >= 20) return `ab ${min}`;
    if (min === max) return `${min}`;
    return `${min}–${max}`;
  };
  const ORT_NAMES = { drinnen: 'Drinnen', draussen: 'Draußen', beides: 'Drinnen & draußen' };

  const WATER_TIPS = [
    'Kleiner Boxenstopp: Ein Glas Wasser zwischendurch, und der Abend hält länger.',
    'Profi-Move: Jede dritte Runde ein Wasser. Euer Morgen-Ich sagt danke.',
    'Wasser ist auch ein Getränk. Ein überraschend gutes sogar.',
    'Kurz auftanken: Ein Glas Wasser, dann geht\'s weiter.',
    'Die besten Spieler haben immer ein Wasser neben dem Glas stehen.',
  ];
  const waterHint = () => state.af ? '' :
    `<div class="water"><span class="wi">💧</span><span>${esc(pick(WATER_TIPS))}</span></div>`;

  // ---------- Daten ----------
  const cat = (id) => state.data.kategorien.find((k) => k.id === id) || { id, name: id, icon: '🎉', farbe: '#ffd23f' };
  const mat = (id) => state.data.material.find((m) => m.id === id) || { id, name: id, icon: '•' };
  const game = (id) => state.data.spiele.find((g) => g.id === id);

  function matchesFilter(g, f, kat) {
    if (kat && !(g.kategorie === kat || (kat === 'handy' && g.handy))) return false;
    if (f.handy && !g.handy) return false;
    if (f.spieler && (f.spieler < g.spieler.min || (g.spieler.max && f.spieler > g.spieler.max))) return false;
    if (f.material.length && !f.material.some((m) => g.material.includes(m))) return false;
    if (f.level.length && !f.level.includes(g.sauflevel)) return false;
    if (f.ort && !(g.ort === f.ort || g.ort === 'beides')) return false;
    return true;
  }
  function matchesQuery(g, q) {
    if (!q) return true;
    const nq = norm(q);
    return [g.name, ...(g.alias || [])].some((s) => norm(s).includes(nq));
  }
  const filterCount = () => (state.filter.handy ? 1 : 0) + (state.filter.spieler ? 1 : 0) + state.filter.material.length + state.filter.level.length + (state.filter.ort ? 1 : 0);
  const saveFilter = () => store.set('filter', state.filter);

  // ---------- UI-Grundgerüst ----------
  const view = $('#view');
  const modal = $('#modal');

  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 2200);
  }

  function setTopbar({ title = '', back = false, color = '' } = {}) {
    $('#backBtn').hidden = !back;
    $('#brand').hidden = back;
    const tt = $('#topTitle');
    tt.hidden = !back;
    tt.textContent = title;
    document.documentElement.style.setProperty('--c', color || 'var(--accent)');
  }
  function setTab(name) {
    $$('#tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === name));
  }

  function applyAF() {
    document.body.classList.toggle('af', state.af);
    $('#afToggle').setAttribute('aria-pressed', String(state.af));
  }

  $('#afToggle').addEventListener('click', () => {
    state.af = !state.af;
    store.set('alkoholfrei', state.af);
    applyAF();
    toast(state.af ? 'Alkoholfrei: Punkte statt Schlücke ✓' : 'Alkoholfrei aus 🍺');
    route(true);
  });
  $('#backBtn').addEventListener('click', () => {
    if (state.navDepth > 0) history.back();
    else location.hash = '#start';
  });

  // ---------- Router ----------
  const scrollPos = {};
  let currentHash = null;

  function route(keepScroll) {
    // Adressen haben die Form #spiel-busfahrer, #kategorie-karten, #tools-timer.
    const hash = location.hash.replace(/^#\/?/, '') || 'start';
    if (currentHash && !keepScroll) scrollPos[currentHash] = window.scrollY;
    const cut = hash.indexOf('-');
    const name = cut < 0 ? hash : hash.slice(0, cut);
    const param = cut < 0 ? '' : hash.slice(cut + 1);
    stopRunningAnimations();
    const y = keepScroll ? window.scrollY : (scrollPos[hash] || 0);
    currentHash = hash;

    if (!state.data) return;
    switch (name) {
      case 'start': renderHome(); break;
      case 'spiele': renderList(null); break;
      case 'kategorie': renderList(param); break;
      case 'spiel': renderGame(param); break;
      case 'favoriten': renderFavs(); break;
      case 'tools': renderTools(param || 'wuerfel'); break;
      case 'fragen': param ? renderDeck(param) : renderDeckList(); break;
      case 'play': renderPlay(param); break;
      default: renderHome();
    }
    window.scrollTo(0, y);
  }
  window.addEventListener('hashchange', () => { state.navDepth++; route(); });

  // ---------- Startseite ----------
  function renderHome() {
    setTopbar();
    setTab('home');
    const d = state.data;
    const n = d.spiele.length;
    const fc = filterCount();
    view.innerHTML = `
      <section class="hero">
        <h1>${state.af ? 'Was spielen wir heute?' : 'Was trinken wir heute?'}</h1>
        <p>${n} Spiele für jede Runde – vom Küchentisch bis zur Wiese.</p>
      </section>
      <label class="searchbar">
        <span aria-hidden="true">🔎</span>
        <input id="homeSearch" type="search" placeholder="Spiel suchen …" autocomplete="off" enterkeyhint="search" value="${esc(state.q)}">
        <button class="clear" id="homeClear" aria-label="Suche leeren" ${state.q ? '' : 'hidden'}>✕</button>
      </label>
      <div id="homeResults"></div>
      <div id="homeMain">
        <button class="btn-random" id="randomBtn"><span class="dice">🎲</span> Was spielen wir?</button>
        <p class="filter-hint">${fc ? `${fc} Filter aktiv · <a href="#spiele">ändern</a>` : `Tipp: Unter <a href="#spiele">Spiele</a> könnt ihr nach Spielerzahl & Co. filtern.`}</p>

        <h2 class="section">Kategorien</h2>
        <div class="cat-grid">
          ${d.kategorien.map((k) => `
            <a class="cat-tile ${k.id === 'handy' ? 'wide' : ''}" href="#kategorie-${k.id}" style="--c:${k.farbe}">
              <span class="icon">${k.icon}</span>
              <span><span class="name">${esc(k.name)}</span><br><span class="count">${d.spiele.filter((g) => matchesFilter(g, EMPTY_FILTER, k.id)).length} Spiele${k.id === 'handy' ? ' · ohne Karten und Würfel' : ''}</span></span>
            </a>`).join('')}
        </div>

        <h2 class="section">Fragekarten & Hilfsmittel</h2>
        <div class="quick-grid">
          ${Object.entries(state.fragen.decks).map(([id, dk]) => `
            <a class="quick" href="#fragen-${id}"><span class="qi">${dk.icon}</span>${esc(dk.titel)}</a>`).join('')}
          <a class="quick" href="#tools-wuerfel"><span class="qi">🎲</span>Würfel</a>
          <a class="quick" href="#tools-spieler"><span class="qi">👉</span>Wer ist dran?</a>
          <a class="quick" href="#tools-timer"><span class="qi">⏱️</span>Timer</a>
        </div>
        ${waterHint()}
        <p class="footer-note">Alle Spiele sind für Erwachsene gedacht. Spielt fair – keiner muss, alle dürfen.</p>
      </div>`;

    $('#randomBtn').onclick = () => randomGame(null);
    const input = $('#homeSearch');
    const update = () => {
      state.q = input.value;
      $('#homeClear').hidden = !state.q;
      const res = $('#homeResults');
      const main = $('#homeMain');
      if (!state.q.trim()) { res.innerHTML = ''; main.hidden = false; return; }
      main.hidden = true;
      const hits = d.spiele.filter((g) => matchesQuery(g, state.q));
      res.innerHTML = hits.length
        ? `<p class="result-count">${hits.length} Treffer</p><div class="game-list">${hits.map(gameCard).join('')}</div>`
        : `<div class="empty"><span class="ei">🤷</span>Kein Spiel heißt so. Versucht's mit einem anderen Wort.</div>`;
    };
    input.addEventListener('input', update);
    $('#homeClear').onclick = (e) => { e.preventDefault(); input.value = ''; update(); input.focus(); };
    update();
  }

  function gameCard(g) {
    const k = cat(g.kategorie);
    return `
      <a class="game-card" href="#spiel-${g.id}" style="--c:${k.farbe}">
        <span class="gi">${g.icon || k.icon}</span>
        <span class="gbody">
          <span class="gname">${esc(g.name)}</span>
          <span class="gdesc">${esc((g.afModus === 'getraenk' ? tLight : t)(g.beschreibung))}</span>
          <span class="gmeta">${g.handy ? '<span class="hb">📱 am Handy</span>' : ''}<span>👥 ${playersText(g)}</span><span>⏱ ${esc(g.dauer)}</span>${levelIcons(g.sauflevel)}</span>
        </span>
        ${state.favs.has(g.id) ? '<span class="gfav">⭐</span>' : ''}
      </a>`;
  }

  // ---------- Spieleliste mit Filtern ----------
  function renderList(kat, q) {
    const k = kat ? cat(kat) : null;
    if (k) { setTopbar({ title: k.name, back: true, color: k.farbe }); } else { setTopbar(); }
    setTab('spiele');
    if (typeof q === 'string' && q) state.q = q;

    view.innerHTML = `
      ${k ? `<div class="list-head"><span class="big-icon">${k.icon}</span><div><h1>${esc(k.name)}</h1><p>${esc(t(k.beschreibung || ''))}</p></div></div>`
          : `<div class="list-head"><span class="big-icon">🔎</span><div><h1>Alle Spiele</h1><p>Suchen, filtern, losspielen.</p></div></div>`}
      <label class="searchbar">
        <span aria-hidden="true">🔎</span>
        <input id="listSearch" type="search" placeholder="Name suchen …" autocomplete="off" enterkeyhint="search" value="${esc(state.q)}">
        <button class="clear" id="listClear" aria-label="Suche leeren" ${state.q ? '' : 'hidden'}>✕</button>
      </label>
      <button class="filter-toggle" id="filterToggle" aria-expanded="${state.filterOpen}">
        <span>⚙️ Filter <span class="badge" id="filterBadge" hidden></span></span><span id="filterArrow">${state.filterOpen ? '▲' : '▼'}</span>
      </button>
      <div class="filter-panel" id="filterPanel" ${state.filterOpen ? '' : 'hidden'}></div>
      <button class="btn-random" id="randomBtn"><span class="dice">🎲</span> Was spielen wir?</button>
      <div id="results"></div>
      ${waterHint()}`;

    const input = $('#listSearch');
    input.addEventListener('input', () => { state.q = input.value; $('#listClear').hidden = !state.q; updateResults(kat); });
    $('#listClear').onclick = (e) => { e.preventDefault(); input.value = ''; state.q = ''; $('#listClear').hidden = true; updateResults(kat); };
    $('#filterToggle').onclick = () => {
      state.filterOpen = !state.filterOpen;
      $('#filterPanel').hidden = !state.filterOpen;
      $('#filterArrow').textContent = state.filterOpen ? '▲' : '▼';
    };
    $('#randomBtn').onclick = () => randomGame(kat);
    renderFilterPanel(kat);
    updateResults(kat);
  }

  function renderFilterPanel(kat) {
    const f = state.filter;
    const p = $('#filterPanel');
    const chip = (group, val, label, on) => `<button class="chip" data-g="${group}" data-v="${val}" aria-pressed="${on}">${label}</button>`;
    p.innerHTML = `
      <div class="filter-group">
        <div class="fl">Wie viele seid ihr?</div>
        <div class="stepper">
          <button data-step="-1" aria-label="weniger">−</button>
          <span class="val">${f.spieler ? f.spieler + ' Leute' : 'egal'}</span>
          <button data-step="1" aria-label="mehr">+</button>
        </div>
      </div>
      <div class="filter-group">
        <div class="fl">Material</div>
        <div class="chips">${state.data.material.map((m) => chip('material', m.id, `${m.icon} ${esc(m.name)}`, f.material.includes(m.id))).join('')}</div>
      </div>
      <div class="filter-group">
        <div class="fl">${t('Sauflevel')}</div>
        <div class="chips">${[1, 2, 3].map((n) => chip('level', n, `${levelIcons(n)} ${levelName(n)}`, f.level.includes(n))).join('')}</div>
      </div>
      <div class="filter-group">
        <div class="fl">Wo?</div>
        <div class="chips">${chip('ort', 'drinnen', '🏠 Drinnen', f.ort === 'drinnen')}${chip('ort', 'draussen', '🌳 Draußen', f.ort === 'draussen')}</div>
      </div>
      <div class="filter-group">
        <div class="fl">Ohne Material?</div>
        <div class="chips">${chip('handy', '1', '📱 Direkt am Handy spielbar', !!f.handy)}</div>
      </div>
      <button class="filter-reset" id="filterReset">Alle Filter zurücksetzen</button>`;

    p.querySelectorAll('[data-step]').forEach((b) => b.onclick = () => {
      f.spieler = Math.max(0, Math.min(30, (f.spieler || (b.dataset.step > 0 ? 1 : 0)) + Number(b.dataset.step)));
      if (f.spieler === 1) f.spieler = b.dataset.step > 0 ? 2 : 0;
      changed();
    });
    p.querySelectorAll('.chip').forEach((b) => b.onclick = () => {
      const g = b.dataset.g;
      if (g === 'handy') f.handy = !f.handy;
      else if (g === 'ort') f.ort = f.ort === b.dataset.v ? '' : b.dataset.v;
      else {
        const v = g === 'level' ? Number(b.dataset.v) : b.dataset.v;
        const arr = f[g];
        const i = arr.indexOf(v);
        i >= 0 ? arr.splice(i, 1) : arr.push(v);
      }
      changed();
    });
    $('#filterReset').onclick = () => { state.filter = Object.assign({}, EMPTY_FILTER, { material: [], level: [] }); changed(); };

    function changed() { saveFilter(); renderFilterPanel(kat); updateResults(kat); }
  }

  function updateResults(kat) {
    const fc = filterCount();
    const badge = $('#filterBadge');
    if (badge) { badge.hidden = !fc; badge.textContent = fc; }
    const hits = state.data.spiele.filter((g) => matchesFilter(g, state.filter, kat) && matchesQuery(g, state.q));
    $('#results').innerHTML = hits.length
      ? `<p class="result-count">${hits.length} ${hits.length === 1 ? 'Spiel' : 'Spiele'}</p><div class="game-list">${hits.map(gameCard).join('')}</div>`
      : `<div class="empty"><span class="ei">🙈</span>Nichts gefunden. Lockert mal die Filter.</div>`;
  }

  // ---------- Favoriten ----------
  function renderFavs() {
    setTopbar();
    setTab('favoriten');
    const favs = state.data.spiele.filter((g) => state.favs.has(g.id));
    view.innerHTML = `
      <div class="list-head"><span class="big-icon">⭐</span><div><h1>Favoriten</h1><p>Eure Lieblingsspiele – gespeichert auf diesem Gerät.</p></div></div>
      ${favs.length
        ? `<button class="btn-random" id="randomBtn"><span class="dice">🎲</span> Zufälliger Favorit</button><div class="game-list">${favs.map(gameCard).join('')}</div>`
        : `<div class="empty"><span class="ei">☆</span>Noch keine Favoriten.<br>Tippt in einem Spiel auf den Stern, dann landet es hier.</div>
           <a class="btn primary" href="#spiele" style="--c:var(--accent)">Spiele durchstöbern</a>`}`;
    const rb = $('#randomBtn');
    if (rb) rb.onclick = () => spinTo(favs, 'Euer Favorit');
  }

  // ---------- Zufall ----------
  function randomGame(kat) {
    const pool = state.data.spiele.filter((g) => matchesFilter(g, state.filter, kat));
    if (!pool.length) { toast('Keine Spiele passen zu euren Filtern 🤷'); return; }
    spinTo(pool, kat ? cat(kat).name : (filterCount() ? 'Passend zu euren Filtern' : 'Aus allen Spielen'));
  }

  let spinToken = 0;
  async function spinTo(pool, kicker) {
    const token = ++spinToken;
    const winner = pick(pool);
    modal.hidden = false;
    modal.innerHTML = `
      <div class="modal-card" role="dialog" aria-label="Zufallsspiel">
        <div class="kicker">${esc(kicker)}</div>
        <div class="slot spinning" id="slot"><span class="si"></span><span class="sn"></span><span class="sd"></span></div>
        <div id="slotBtns" hidden>
          <a class="btn primary" id="goBtn" href="#spiel-${winner.id}" style="--c:${cat(winner.kategorie).farbe}">Los geht's!</a>
          <button class="btn" id="againBtn">🎲 Nochmal</button>
          <button class="btn ghost" id="closeBtn">Schließen</button>
        </div>
      </div>`;
    const slot = $('#slot');
    const show = (g) => {
      slot.querySelector('.si').textContent = g.icon || cat(g.kategorie).icon;
      slot.querySelector('.sn').textContent = g.name;
    };
    const steps = Math.min(16, pool.length > 1 ? 16 : 1);
    for (let i = 0; i < steps; i++) {
      if (token !== spinToken) return;
      show(pool.length > 1 ? pick(pool) : winner);
      await sleep(40 + i * i * 1.6);
    }
    if (token !== spinToken) return;
    show(winner);
    slot.querySelector('.sd').textContent = t(winner.beschreibung);
    slot.classList.remove('spinning');
    slot.classList.add('done');
    $('#slotBtns').hidden = false;
    $('#goBtn').onclick = closeModal;
    $('#againBtn').onclick = () => spinTo(pool, kicker);
    $('#closeBtn').onclick = closeModal;
  }
  function closeModal() { spinToken++; modal.hidden = true; modal.innerHTML = ''; }
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

  // ---------- Spiel-Detail ----------
  function renderGame(id) {
    const g = game(id);
    if (!g) { view.innerHTML = '<div class="empty"><span class="ei">🤔</span>Dieses Spiel gibt es nicht (mehr).</div>'; setTopbar({ back: true }); return; }
    const k = cat(g.kategorie);
    setTopbar({ title: g.name, back: true, color: k.farbe });
    setTab('spiele');
    const fav = state.favs.has(g.id);
    const mats = g.material.map((m) => `${mat(m).icon} ${esc(mat(m).name)}`).join(' · ');
    const tools = (g.hilfsmittel || []).map((tl) => TOOL_META[tl]).filter(Boolean);
    const deck = g.fragen && state.fragen.decks[g.fragen];
    const drinkGame = g.afModus === 'getraenk';
    const tt = drinkGame ? tLight : t;

    view.innerHTML = `
      <section class="detail-hero">
        <button class="fav-btn" id="favBtn" aria-pressed="${fav}" aria-label="Favorit">${fav ? '⭐' : '☆'}</button>
        <span class="cat-pill">${k.icon} ${esc(k.name)}</span>
        <h1>${esc(g.name)}</h1>
        <p class="desc">${esc(tt(g.beschreibung))}</p>
        ${g.alias && g.alias.length ? `<div class="alias">Auch bekannt als: ${g.alias.map(esc).join(', ')}</div>` : ''}
      </section>

      <div class="meta-grid">
        <div class="meta"><div class="ml">Spieler</div><div class="mv">👥 ${playersText(g)}</div></div>
        <div class="meta"><div class="ml">Dauer</div><div class="mv">⏱ ${esc(g.dauer)}</div></div>
        <div class="meta"><div class="ml">${t('Sauflevel')}</div><div class="mv">${levelIcons(g.sauflevel)} ${levelName(g.sauflevel)}</div></div>
        <div class="meta"><div class="ml">Wo</div><div class="mv">${g.ort === 'draussen' ? '🌳' : g.ort === 'drinnen' ? '🏠' : '🏠🌳'} ${ORT_NAMES[g.ort] || ''}</div></div>
        <div class="meta wide"><div class="ml">Material</div><div class="mv">${mats}</div>${g.materialText ? `<div style="color:var(--muted);font-size:16px;margin-top:4px">${esc(tt(g.materialText))}</div>` : ''}</div>
      </div>

      ${(deck || tools.length || g.handy) ? `<div class="action-row">
        ${g.handy && modes[g.handy] ? `<a class="btn primary" href="#play-${g.handy}">📱 Jetzt am Handy spielen</a>` : ''}
        ${deck ? `<a class="btn ${g.handy ? '' : 'primary'}" href="#fragen-${g.fragen}">💬 Kartenmodus starten</a>` : ''}
        ${tools.map((tl) => `<a class="btn" href="#tools-${tl.id}">${tl.icon} ${esc(tl.name)} öffnen</a>`).join('')}
      </div>` : ''}

      <section class="block">
        <h2>📜 So geht's</h2>
        <ol class="steps">${g.regeln.map((r) => `<li>${esc(tt(r))}</li>`).join('')}</ol>
      </section>

      <section class="block drink-box">
        <h2>${state.af ? (drinkGame ? '🥤 Trinkregeln' : '⭐ Strafregeln') : '🍺 Trinkregeln'}</h2>
        ${state.af ? (drinkGame
          ? `<p class="af-note">Hier ist das Trinken selbst die Spielaufgabe – also einfach mit Wasser, Limo oder alkoholfreiem Bier spielen.</p>`
          : `<p class="af-note">Statt zu trinken sammelt ihr Punkte. Wer zuerst 10 hat, zieht eine <a href="#tools-aufgabe">Strafaufgabe</a> – danach geht's bei null los.</p>`) : ''}
        <ul>${g.trinkregeln.map((r) => `<li>${esc(tt(r))}</li>`).join('')}</ul>
      </section>

      ${g.varianten && g.varianten.length ? `<section class="block"><h2>🔀 Varianten</h2><ul class="bullets">${g.varianten.map((v) => `<li>${esc(tt(v))}</li>`).join('')}</ul></section>` : ''}
      ${g.tipps && g.tipps.length ? `<section class="block"><h2>💡 Tipps</h2><ul class="bullets tips">${g.tipps.map((v) => `<li>${esc(tt(v))}</li>`).join('')}</ul></section>` : ''}
      ${waterHint()}`;

    $('#favBtn').onclick = (e) => {
      const b = e.currentTarget;
      if (state.favs.has(g.id)) { state.favs.delete(g.id); toast('Aus Favoriten entfernt'); }
      else { state.favs.add(g.id); toast('⭐ Zu Favoriten hinzugefügt'); }
      store.set('favs', [...state.favs]);
      const on = state.favs.has(g.id);
      b.setAttribute('aria-pressed', on);
      b.textContent = on ? '⭐' : '☆';
    };
  }

  // ---------- Hilfsmittel ----------
  const TOOL_META = {
    wuerfel: { id: 'wuerfel', name: 'Würfel', icon: '🎲' },
    karten: { id: 'karten', name: 'Karten', icon: '♠️' },
    muenze: { id: 'muenze', name: 'Münze', icon: '🪙' },
    drehen: { id: 'drehen', name: 'Drehen', icon: '🍾' },
    spieler: { id: 'spieler', name: 'Wer ist dran?', icon: '👉' },
    timer: { id: 'timer', name: 'Timer', icon: '⏱️' },
    aufgabe: { id: 'aufgabe', name: 'Aufgabe', icon: '🎯' },
    fragen: { id: 'fragen', name: 'Fragen', icon: '💬' },
  };

  function renderTools(which) {
    setTopbar();
    setTab('tools');
    const tabs = Object.values(TOOL_META);
    view.innerHTML = `
      <div class="list-head"><span class="big-icon">🧰</span><div><h1>Hilfsmittel</h1><p>Alles, was am Tisch fehlt.</p></div></div>
      <nav class="seg">${tabs.map((tl) => `<a href="${tl.id === 'fragen' ? '#fragen' : '#tools-' + tl.id}" class="${tl.id === which ? 'active' : ''}"><span class="si">${tl.icon}</span>${esc(tl.name)}</a>`).join('')}</nav>
      <div id="toolBox"></div>`;
    const box = $('#toolBox');
    ({ wuerfel: toolDice, muenze: toolCoin, spieler: toolPlayers, timer: toolTimer, aufgabe: toolTask }[which] || extraTools[which] || toolDice)(box, { onLeave: (fn) => leaveFns.push(fn) });
  }

  // Würfel
  const dice = { n: store.get('diceN', 2), vals: [], held: [], hidden: false, covered: false, rolling: false };
  function toolDice(box) {
    if (dice.vals.length !== dice.n) { dice.vals = Array.from({ length: dice.n }, () => rand(6) + 1); dice.held = Array(dice.n).fill(false); }
    box.innerHTML = `
      <section class="tool">
        <h2>🎲 Würfel</h2>
        <p class="sub">Tippt einen Würfel an, um ihn zu halten.</p>
        <div class="dice-tray" id="tray"></div>
        <div class="dice-sum" id="diceSum"></div>
        <button class="big-action" id="rollBtn">Würfeln!</button>
        <div class="dice-controls">
          <div class="stepper">
            <button data-d="-1" aria-label="weniger Würfel">−</button>
            <span class="val" id="diceN">${dice.n} ${dice.n === 1 ? 'Würfel' : 'Würfel'}</span>
            <button data-d="1" aria-label="mehr Würfel">+</button>
          </div>
        </div>
        <div class="switch-row">
          <button class="chip" id="hideBtn" aria-pressed="${dice.hidden}">🙈 Verdeckt würfeln (Mäxchen)</button>
        </div>
      </section>`;
    const tray = $('#tray');
    const pips = '<span class="pip p1"></span><span class="pip p2"></span><span class="pip p3"></span><span class="pip p4"></span><span class="pip p5"></span><span class="pip p6"></span><span class="pip p7"></span><span class="pip p8"></span><span class="pip p9"></span>';
    const draw = () => {
      tray.innerHTML = dice.vals.map((v, i) => `<button class="die ${dice.held[i] ? 'held' : ''}" data-i="${i}" data-v="${v}" aria-label="Würfel ${i + 1}: ${v}">${pips}</button>`).join('')
        + (dice.covered ? '<button class="cover" id="cover">🙈 Antippen zum Aufdecken</button>' : '');
      tray.querySelectorAll('.die').forEach((d) => d.onclick = () => {
        if (dice.n < 2 || dice.rolling) return;
        dice.held[d.dataset.i] = !dice.held[d.dataset.i];
        d.classList.toggle('held');
      });
      const cv = $('#cover');
      if (cv) cv.onclick = () => { dice.covered = false; draw(); };
      $('#diceSum').innerHTML = dice.covered ? '&nbsp;' : diceText();
    };
    const diceText = () => {
      const v = dice.vals;
      if (dice.n === 2) {
        const hi = Math.max(...v), lo = Math.min(...v);
        if (hi === 2 && lo === 1) return '🎉 Mäxchen! (21)';
        if (hi === lo) return `Pasch: ${hi}${lo}`;
        return `Wert ${hi}${lo} · Summe ${hi + lo}`;
      }
      return dice.n === 1 ? `Gewürfelt: ${v[0]}` : `Summe: ${v.reduce((a, b) => a + b, 0)}`;
    };
    $('#rollBtn').onclick = async () => {
      if (dice.rolling) return;
      dice.rolling = true;
      dice.covered = false;
      draw();
      const els = tray.querySelectorAll('.die');
      els.forEach((d, i) => { if (!dice.held[i]) d.classList.add('rolling'); });
      for (let k = 0; k < 7; k++) {
        els.forEach((d, i) => { if (!dice.held[i]) d.dataset.v = rand(6) + 1; });
        await sleep(60);
      }
      dice.vals = dice.vals.map((v, i) => (dice.held[i] ? v : rand(6) + 1));
      dice.rolling = false;
      dice.covered = dice.hidden;
      draw();
    };
    box.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => {
      dice.n = Math.max(1, Math.min(6, dice.n + Number(b.dataset.d)));
      store.set('diceN', dice.n);
      dice.vals = []; dice.covered = false;
      toolDice(box);
    });
    $('#hideBtn').onclick = (e) => {
      dice.hidden = !dice.hidden;
      e.currentTarget.setAttribute('aria-pressed', dice.hidden);
      toast(dice.hidden ? 'Ergebnis bleibt verdeckt, bis ihr antippt' : 'Ergebnis wird sofort gezeigt');
    };
    draw();
  }

  // Münze
  const coin = { rot: 0, kopf: 0, zahl: 0, last: '' };
  function toolCoin(box) {
    box.innerHTML = `
      <section class="tool">
        <h2>🪙 Münzwurf</h2>
        <p class="sub">Kopf oder Zahl? Tippt auf die Münze.</p>
        <div class="coin-wrap"><div class="coin" id="coin" style="transform:rotateY(${coin.rot}deg)">
          <div class="face front">KOPF</div><div class="face back">ZAHL</div>
        </div></div>
        <div class="coin-result" id="coinRes">${coin.last ? esc(coin.last) : '&nbsp;'}</div>
        <div class="coin-stats" id="coinStats">${coin.kopf + coin.zahl ? `Kopf ${coin.kopf} × · Zahl ${coin.zahl} ×` : ''}</div>
        <button class="big-action" id="flipBtn">Werfen!</button>
      </section>`;
    let busy = false;
    const flip = async () => {
      if (busy) return;
      busy = true;
      const res = Math.random() < 0.5 ? 'Kopf' : 'Zahl';
      coin.rot = coin.rot - (coin.rot % 360) + 1800 + (res === 'Zahl' ? 180 : 0);
      $('#coin').style.transform = `rotateY(${coin.rot}deg)`;
      $('#coinRes').innerHTML = '&nbsp;';
      await sleep(1650);
      coin.last = res + '!';
      res === 'Kopf' ? coin.kopf++ : coin.zahl++;
      if (!$('#coinRes')) return;
      $('#coinRes').textContent = coin.last;
      $('#coinStats').textContent = `Kopf ${coin.kopf} × · Zahl ${coin.zahl} ×`;
      busy = false;
    };
    $('#flipBtn').onclick = flip;
    $('#coin').onclick = flip;
  }

  // Spieler / Wer ist dran?
  function toolPlayers(box) {
    box.innerHTML = `
      <section class="tool">
        <h2>👉 Wer ist dran?</h2>
        <p class="sub">Namen eintragen – die Liste wird gespeichert und auch bei den Fragekarten benutzt.</p>
        <form class="player-form" id="pForm">
          <input id="pName" placeholder="Name eingeben" maxlength="24" autocomplete="off" enterkeyhint="done">
          <button type="submit" aria-label="Hinzufügen">+</button>
        </form>
        <div class="players" id="pList"></div>
        <div class="chosen" id="chosen">&nbsp;</div>
        <button class="big-action" id="pickBtn">Zufällig auswählen</button>
        <div class="dice-controls">
          <button class="btn small" id="orderBtn">🔀 Reihenfolge mischen</button>
          <button class="btn small ghost" id="clearBtn">Alle löschen</button>
        </div>
        <ol class="order" id="order"></ol>
      </section>`;
    const list = $('#pList');
    const draw = () => {
      list.innerHTML = state.players.length
        ? state.players.map((p, i) => `<span class="player" data-i="${i}">${esc(p)}<button data-del="${i}" aria-label="${esc(p)} entfernen">×</button></span>`).join('')
        : '<span style="color:var(--muted)">Noch niemand da. Mindestens zwei Namen eintragen.</span>';
      list.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => {
        state.players.splice(Number(b.dataset.del), 1);
        store.set('players', state.players);
        draw();
      });
    };
    $('#pForm').onsubmit = (e) => {
      e.preventDefault();
      const inp = $('#pName');
      const name = inp.value.trim();
      if (!name) return;
      state.players.push(name);
      store.set('players', state.players);
      inp.value = '';
      draw();
      inp.focus();
    };
    let busy = false;
    $('#pickBtn').onclick = async () => {
      if (busy) return;
      if (state.players.length < 2) { toast('Erst mindestens zwei Namen eintragen'); return; }
      busy = true;
      $('#order').innerHTML = '';
      const els = $$('.player', list);
      const winner = rand(els.length);
      const total = 18 + rand(els.length);
      let idx = rand(els.length);
      for (let s = 0; s < total; s++) {
        els.forEach((el) => el.classList.remove('lit'));
        idx = s === total - 1 ? winner : (idx + 1) % els.length;
        els[idx].classList.add('lit');
        if (!document.body.contains(list)) return;
        await sleep(50 + s * 9);
      }
      $('#chosen').textContent = '👉 ' + state.players[winner];
      busy = false;
    };
    $('#orderBtn').onclick = () => {
      if (state.players.length < 2) { toast('Erst mindestens zwei Namen eintragen'); return; }
      $('#chosen').innerHTML = '&nbsp;';
      $('#order').innerHTML = shuffle(state.players).map((p) => `<li>${esc(p)}</li>`).join('');
    };
    $('#clearBtn').onclick = () => {
      if (!state.players.length) return;
      const btn = $('#clearBtn');
      if (!btn.dataset.sure) {
        btn.dataset.sure = '1';
        btn.textContent = 'Wirklich alle löschen?';
        setTimeout(() => { if (btn.isConnected) { delete btn.dataset.sure; btn.textContent = 'Alle löschen'; } }, 3000);
        return;
      }
      state.players = [];
      store.set('players', state.players);
      $('#order').innerHTML = '';
      $('#chosen').innerHTML = '&nbsp;';
      draw();
    };
    draw();
  }

  // Timer
  const timer = { total: 60, left: 60, running: false, end: 0, iv: null, done: false };
  let actx = null;
  let wakeLock = null;
  function unlockAudio() {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
    } catch (e) { /* kein Audio */ }
  }
  function beep() {
    if (!actx) return;
    const now = actx.currentTime;
    for (let i = 0; i < 4; i++) {
      const o = actx.createOscillator();
      const gn = actx.createGain();
      o.type = 'square';
      o.frequency.value = i % 2 ? 660 : 880;
      gn.gain.setValueAtTime(0.0001, now + i * 0.3);
      gn.gain.exponentialRampToValueAtTime(0.25, now + i * 0.3 + 0.02);
      gn.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.3 + 0.25);
      o.connect(gn).connect(actx.destination);
      o.start(now + i * 0.3);
      o.stop(now + i * 0.3 + 0.27);
    }
  }
  function tone(freq, dur = 0.15, type = 'sine', vol = 0.2, delay = 0) {
    if (!actx) return;
    try {
      const now = actx.currentTime + delay;
      const o = actx.createOscillator();
      const gn = actx.createGain();
      o.type = type;
      o.frequency.value = freq;
      gn.gain.setValueAtTime(0.0001, now);
      gn.gain.exponentialRampToValueAtTime(vol, now + 0.01);
      gn.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      o.connect(gn).connect(actx.destination);
      o.start(now);
      o.stop(now + dur + 0.02);
    } catch (e) { /* kein Audio */ }
  }
  async function keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator && !wakeLock) wakeLock = await navigator.wakeLock.request('screen');
      if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (e) { wakeLock = null; }
  }
  const fmt = (s) => { s = Math.ceil(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  function timerTick() {
    if (timer.running) {
      timer.left = Math.max(0, (timer.end - Date.now()) / 1000);
      if (timer.left <= 0) {
        timer.running = false;
        timer.done = true;
        clearInterval(timer.iv);
        beep();
        if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]);
        keepAwake(false);
        const box = $('#timerBox');
        if (box) { box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash'); }
        else toast('⏰ Die Zeit ist um!');
      }
    }
    const d = $('#timerDisplay');
    if (!d) return;
    d.textContent = fmt(timer.left);
    d.classList.toggle('done', timer.done);
    $('#timerBarFill').style.width = (timer.total ? (timer.left / timer.total) * 100 : 0) + '%';
    $('#tStart').textContent = timer.running ? '⏸ Pause' : (timer.done ? '↺ Nochmal' : '▶ Start');
  }
  function toolTimer(box) {
    const presets = [[30, '0:30'], [60, '1:00'], [120, '2:00'], [300, '5:00'], [600, '10:00']];
    box.innerHTML = `
      <section class="tool" id="timerBox">
        <h2>⏱️ Timer</h2>
        <p class="sub">Für Zeitlimits, Runden oder die „Jede Minute ein Schluck“-Challenge.</p>
        <div class="timer-display" id="timerDisplay">${fmt(timer.left)}</div>
        <div class="timer-bar"><div id="timerBarFill"></div></div>
        <div class="preset-row" style="margin-top:12px">
          ${presets.map(([s, l]) => `<button class="chip" data-s="${s}" aria-pressed="${timer.total === s}">${l}</button>`).join('')}
        </div>
        <div class="dice-controls">
          <button class="btn small" data-add="-10">−10 s</button>
          <button class="btn small" data-add="10">+10 s</button>
        </div>
        <button class="big-action" id="tStart">▶ Start</button>
        <button class="btn ghost" id="tReset" style="width:100%;margin-top:10px">Zurücksetzen</button>
      </section>`;
    const setTotal = (s) => {
      timer.running = false; clearInterval(timer.iv); keepAwake(false);
      timer.total = s; timer.left = s; timer.done = false;
      box.querySelectorAll('[data-s]').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.s) === s));
      timerTick();
    };
    box.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => setTotal(Number(b.dataset.s)));
    box.querySelectorAll('[data-add]').forEach((b) => b.onclick = () => {
      const add = Number(b.dataset.add);
      if (timer.running) { timer.end = Math.max(Date.now() + 1000, timer.end + add * 1000); timer.total = Math.max(timer.total + add, 1); }
      else { const n = Math.max(5, Math.round(timer.left) + add); timer.total = n; timer.left = n; timer.done = false; }
      timerTick();
    });
    $('#tStart').onclick = () => {
      unlockAudio();
      if (timer.running) {
        timer.running = false; clearInterval(timer.iv); keepAwake(false);
      } else {
        if (timer.done || timer.left <= 0) { timer.left = timer.total; timer.done = false; }
        timer.running = true;
        timer.end = Date.now() + timer.left * 1000;
        clearInterval(timer.iv);
        timer.iv = setInterval(timerTick, 200);
        keepAwake(true);
      }
      timerTick();
    };
    $('#tReset').onclick = () => setTotal(timer.total);
    timerTick();
  }

  // Strafaufgabe
  function toolTask(box) {
    const tasks = state.fragen.aufgaben || [];
    box.innerHTML = `
      <section class="tool">
        <h2>🎯 Aufgabe ziehen</h2>
        <p class="sub">Für den Alkoholfrei-Modus – oder einfach so als Strafe.</p>
        <div class="task-card" id="taskCard">Tippt auf „Ziehen“.</div>
        <button class="big-action" id="taskBtn">Aufgabe ziehen</button>
      </section>`;
    let deck = shuffle(tasks);
    $('#taskBtn').onclick = () => {
      if (!deck.length) deck = shuffle(tasks);
      const c = $('#taskCard');
      c.textContent = t(deck.pop());
      c.classList.remove('enter'); void c.offsetWidth; c.classList.add('enter');
    };
  }

  // ---------- Fragekarten ----------
  function renderDeckList() {
    setTopbar();
    setTab('tools');
    const decks = Object.entries(state.fragen.decks);
    view.innerHTML = `
      <div class="list-head"><span class="big-icon">🃏</span><div><h1>Fragekarten</h1><p>Handy in die Mitte, Karte vorlesen, weiterwischen.</p></div></div>
      <div class="deck-list">
        ${decks.map(([id, d]) => {
          const n = d.karten ? d.karten.length : (d.wahrheit.length + d.pflicht.length);
          return `<a class="game-card" href="#fragen-${id}" style="--c:${d.farbe}"><span class="gi">${d.icon}</span><span class="gbody"><span class="gname">${esc(d.titel)}</span><span class="gdesc">${esc(t(d.anleitung))}</span><span class="gmeta"><span>🃏 ${n} Karten</span></span></span></a>`;
        }).join('')}
      </div>
      ${waterHint()}`;
  }

  function deckState(id, key, len) {
    const k = id + ':' + key;
    if (!state.decks[k] || state.decks[k].order.length !== len) state.decks[k] = { order: shuffle([...Array(len).keys()]), pos: -1 };
    return state.decks[k];
  }
  function nextFrom(id, key, arr) {
    const ds = deckState(id, key, arr.length);
    ds.pos++;
    if (ds.pos >= ds.order.length) { ds.order = shuffle(ds.order); ds.pos = 0; toast('Alle Karten durch – neu gemischt 🔀'); }
    return { text: arr[ds.order[ds.pos]], pos: ds.pos + 1, len: arr.length };
  }
  function nextPlayer() {
    if (!state.players.length) return '';
    const p = state.players[state.turn % state.players.length];
    state.turn++;
    return p;
  }

  function renderDeck(id) {
    const d = state.fragen.decks[id];
    if (!d) { renderDeckList(); return; }
    setTopbar({ title: d.titel, back: true, color: d.farbe });
    setTab('tools');
    const isWoP = !d.karten;
    view.innerHTML = `
      <div class="deck-screen">
        <p class="deck-intro">${esc(t(d.anleitung))}</p>
        <button class="qcard" id="qcard" aria-live="polite"></button>
        ${isWoP ? `<div class="wop-buttons"><button class="w" id="wBtn">🤔 Wahrheit</button><button class="p" id="pBtn">🔥 Pflicht</button></div>`
                : `<button class="big-action" id="nextBtn" style="background:var(--c)">Nächste Karte ➜</button>`}
        <p class="deck-progress" id="deckProg"></p>
        <p class="deck-progress">${state.players.length ? `Reihum mit ${state.players.length} Spielern · ` : ''}<a href="#tools-spieler" style="text-decoration:underline">Namen ${state.players.length ? 'ändern' : 'eintragen'}</a></p>
      </div>`;
    const card = $('#qcard');
    const showCard = (label, text, who, hint, prog) => {
      card.innerHTML = `
        ${who ? `<span class="qwho"><span>🎯 ${esc(who)} ist dran</span></span>` : ''}
        <span class="qlabel">${esc(label)}</span>
        <span class="qtext">${esc(t(text))}</span>
        ${hint ? `<span class="qhint">${esc(hint)}</span>` : ''}`;
      card.classList.remove('enter'); void card.offsetWidth; card.classList.add('enter');
      $('#deckProg').textContent = prog || '';
    };

    if (isWoP) {
      const draw = (kind) => {
        const r = nextFrom(id, kind, d[kind]);
        showCard(kind === 'wahrheit' ? 'Wahrheit' : 'Pflicht', r.text, card.dataset.who, 'Erledigt? Nächste Person wählt.', `${kind === 'wahrheit' ? 'Wahrheit' : 'Pflicht'} ${r.pos} / ${r.len}`);
      };
      const ask = () => {
        card.dataset.who = nextPlayer();
        showCard('Wahrheit oder Pflicht?', 'Entscheide dich!', card.dataset.who, '', '');
      };
      $('#wBtn').onclick = () => { if (card.dataset.drawn) ask(); draw('wahrheit'); card.dataset.drawn = '1'; };
      $('#pBtn').onclick = () => { if (card.dataset.drawn) ask(); draw('pflicht'); card.dataset.drawn = '1'; };
      card.onclick = () => { if (card.dataset.drawn) { delete card.dataset.drawn; ask(); } };
      ask();
    } else {
      const next = () => {
        const r = nextFrom(id, 'karten', d.karten);
        showCard(d.prefix || '', r.text, id === 'werwuerdeeher' ? '' : '', d.hinweis || 'Antippen oder wischen für die nächste Karte', `Karte ${r.pos} / ${r.len}`);
      };
      card.onclick = next;
      $('#nextBtn').onclick = next;
      next();
    }
    // Wischen
    let sx = null;
    card.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    card.addEventListener('touchend', (e) => {
      if (sx === null) return;
      const dx = e.changedTouches[0].clientX - sx;
      sx = null;
      if (Math.abs(dx) > 60 && !isWoP) { e.preventDefault(); card.onclick(); }
    });
  }

  function stopRunningAnimations() {
    if (!modal.hidden) closeModal();
    const fns = leaveFns.splice(0);
    fns.forEach((fn) => { try { fn(); } catch (e) { /* egal */ } });
  }

  // ---------- Am Handy spielen (Modi kommen aus handy.js) ----------
  const modes = {};
  const extraTools = {};
  const leaveFns = [];
  function renderPlay(id) {
    const m = modes[id];
    if (!m) { renderHome(); return; }
    setTopbar({ title: m.title, back: true, color: m.farbe });
    setTab('spiele');
    view.innerHTML = '<div class="play" id="playBox"></div>';
    m.render($('#playBox'), { onLeave: (fn) => leaveFns.push(fn) });
  }

  // ---------- Start ----------
  async function init() {
    applyAF();
    try {
      const [g, f] = await Promise.all([
        fetch('games.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('games.json'); return r.json(); }),
        fetch('fragen.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('fragen.json'); return r.json(); }),
      ]);
      state.data = g;
      state.fragen = f;
    } catch (e) {
      view.innerHTML = `<div class="empty"><span class="ei">😵</span>Die Spieldaten konnten nicht geladen werden.<br><small>${esc(e.message)} – Ist die Datei vorhanden und gültiges JSON? Lokal bitte über einen Webserver öffnen, nicht per Doppelklick.</small></div>`;
      return;
    }
    route();
  }

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  // Für Tests / Konsole
  window.Tischrunde = {
    state, t, AF_RULES, esc, toast, store, shuffle, rand, pick, sleep, cat, game,
    modes, tools: extraTools, unlockAudio, tone, keepAwake, waterHint,
  };

  init();
})();
