/* ==========================================================
   Tischrunde – Spiele direkt am Handy
   Kartenstapel, Flaschendreher und spielbare Modi.
   Jeder Modus wird unten mit  modes['id'] = { ... }  registriert;
   in games.json verweist das Feld "handy" auf diese id.
   ========================================================== */
'use strict';

(() => {
  const TR = window.Tischrunde;
  const { esc, toast, shuffle, rand, pick, sleep, state, modes, tools } = TR;
  const t = (s) => TR.t(s);
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // ---------- Karten ----------
  const SUITS = [
    { id: 'herz', sym: '♥︎', name: 'Herz', red: true },
    { id: 'karo', sym: '♦︎', name: 'Karo', red: true },
    { id: 'pik', sym: '♠︎', name: 'Pik', red: false },
    { id: 'kreuz', sym: '♣︎', name: 'Kreuz', red: false },
  ];
  const SHORT = { 11: 'B', 12: 'D', 13: 'K', 14: 'A' };
  const LONG = { 11: 'Bube', 12: 'Dame', 13: 'König', 14: 'Ass' };
  const rankLabel = (v) => SHORT[v] || String(v);
  const cardName = (c) => `${c.s.name} ${LONG[c.v] || c.v}`;

  function makeDeck(size = 52) {
    const min = size === 32 ? 7 : 2;
    const d = [];
    for (const s of SUITS) for (let v = min; v <= 14; v++) d.push({ v, s });
    return shuffle(d);
  }
  function cardHTML(c, cls = '') {
    if (!c) return `<div class="pcard back ${cls}" aria-label="verdeckte Karte"></div>`;
    const mid = c.v >= 11 && c.v <= 13 ? rankLabel(c.v) : c.s.sym;
    return `<div class="pcard ${c.s.red ? 'red' : ''} ${cls}" aria-label="${esc(cardName(c))}">
      <span class="pc-tl">${rankLabel(c.v)}<br>${c.s.sym}</span>
      <span class="pc-mid">${mid}</span>
      <span class="pc-br">${rankLabel(c.v)}<br>${c.s.sym}</span></div>`;
  }

  // ---------- Würfel ----------
  const PIPS = '<span class="pip p1"></span><span class="pip p2"></span><span class="pip p3"></span><span class="pip p4"></span><span class="pip p5"></span><span class="pip p6"></span><span class="pip p7"></span><span class="pip p8"></span><span class="pip p9"></span>';
  const dieHTML = (v, cls = '') => `<div class="die ${cls}" data-v="${v}">${PIPS}</div>`;

  // ---------- Spieler & Texte ----------
  // Reihum-Zähler über die Namen aus „Wer ist dran?“
  function rotation() {
    let i = 0;
    return {
      get cur() { return state.players.length ? state.players[i % state.players.length] : ''; },
      next() { i++; },
    };
  }
  const sips = (n) => (n === 1 ? 'einen Schluck' : `${n} Schlücke`);
  // Satz in 3. Person mit Namen, sonst in 2. Person („Du trinkst …“)
  const say = (name, withName, withoutName) => (name ? withName.replace('{n}', name) : withoutName);
  const drinks = (name, n) => say(name, `{n} trinkt ${sips(n)}.`, `Du trinkst ${sips(n)}.`);
  const gives = (name, n) => say(name, `{n} verteilt ${sips(n)}.`, `Du verteilst ${sips(n)}.`);

  function turnHTML(name) {
    return name
      ? `<div class="turn">🎯 <b>${esc(name)}</b> ist dran</div>`
      : `<div class="turn muted"><a href="#tools-spieler">Namen eintragen</a>, dann sagt die App an, wer dran ist.</div>`;
  }
  const verdict = (text, kind = '') => `<div class="verdict ${kind}">${esc(t(text))}</div>`;
  const rulesLink = (gameId) => gameId ? `<a class="rules-link" href="#spiel-${gameId}">📜 Regeln</a>` : '';
  const head = (intro, gameId) => `<div class="play-head"><p>${esc(t(intro))}</p>${rulesLink(gameId)}</div>`;

  function pop(el) { if (!el) return; el.classList.remove('deal'); void el.offsetWidth; el.classList.add('deal'); }
  function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* egal */ } }

  // Kleines Namens-Formular für Modi, die Namen brauchen
  function playerSetup(box, min, onReady, text) {
    const draw = () => {
      box.innerHTML = `
        <section class="tool">
          <h2>Wer spielt mit?</h2>
          <p class="sub">${esc(text)}</p>
          <form class="player-form" id="psForm">
            <input id="psName" placeholder="Name eingeben" maxlength="24" autocomplete="off" enterkeyhint="done">
            <button type="submit" aria-label="Hinzufügen">+</button>
          </form>
          <div class="players">${state.players.map((p, i) => `<span class="player">${esc(p)}<button data-del="${i}" aria-label="${esc(p)} entfernen">×</button></span>`).join('') || '<span style="color:var(--muted)">Noch niemand eingetragen.</span>'}</div>
          <button class="big-action" id="psGo" ${state.players.length >= min ? '' : 'disabled'}>Los geht's (${state.players.length} Spieler)</button>
        </section>`;
      $('#psForm', box).onsubmit = (e) => {
        e.preventDefault();
        const v = $('#psName', box).value.trim();
        if (!v) return;
        state.players.push(v);
        TR.store.set('players', state.players);
        draw();
        $('#psName', box).focus();
      };
      $$('[data-del]', box).forEach((b) => b.onclick = () => {
        state.players.splice(Number(b.dataset.del), 1);
        TR.store.set('players', state.players);
        draw();
      });
      $('#psGo', box).onclick = () => { if (state.players.length >= min) onReady(); };
    };
    draw();
  }

  // =========================================================
  //  HILFSMITTEL
  // =========================================================

  // Kartenstapel
  const kartenTool = { size: 52, deck: null, hist: [], hidden: false };
  tools.karten = (box) => {
    const k = kartenTool;
    if (!k.deck) k.deck = makeDeck(k.size);
    box.innerHTML = `
      <section class="tool">
        <h2>♠️ Kartenstapel</h2>
        <p class="sub">Ein komplettes Kartenspiel zum Ziehen – für alle Spiele mit Stapel in der Mitte.</p>
        <div class="chips center">
          <button class="chip" data-size="52" aria-pressed="${k.size === 52}">52 Karten</button>
          <button class="chip" data-size="32" aria-pressed="${k.size === 32}">32 Karten (Skat)</button>
          <button class="chip" id="kHide" aria-pressed="${k.hidden}">🙈 Verdeckt ziehen</button>
        </div>
        <div class="card-stage" id="kStage">${k.hist[0] ? cardHTML(k.hist[0], 'big') : cardHTML(null, 'big')}</div>
        <p class="coin-stats" id="kInfo"></p>
        <button class="big-action" id="kDraw">Karte ziehen</button>
        <div class="hist" id="kHist"></div>
        <button class="btn ghost" id="kShuffle" style="width:100%;margin-top:12px">🔀 Neu mischen</button>
      </section>`;
    const info = () => {
      $('#kInfo').textContent = `Noch ${k.deck.length} von ${k.size} Karten im Stapel`;
      $('#kHist').innerHTML = k.hist.slice(1, 9).map((c) => cardHTML(c, 'sm')).join('');
    };
    $('#kDraw').onclick = () => {
      if (!k.deck.length) { toast('Stapel leer – neu gemischt 🔀'); k.deck = makeDeck(k.size); k.hist = []; }
      const c = k.deck.pop();
      k.hist.unshift(c);
      const st = $('#kStage');
      if (k.hidden) {
        st.innerHTML = `<button class="reveal" id="kReveal">${cardHTML(null, 'big')}<span>Antippen zum Aufdecken</span></button>`;
        $('#kReveal').onclick = () => { st.innerHTML = cardHTML(c, 'big'); pop(st.firstElementChild); };
      } else {
        st.innerHTML = cardHTML(c, 'big');
      }
      pop(st.firstElementChild);
      info();
    };
    $('#kShuffle').onclick = () => { k.deck = makeDeck(k.size); k.hist = []; $('#kStage').innerHTML = cardHTML(null, 'big'); info(); toast('Neu gemischt 🔀'); };
    $$('[data-size]', box).forEach((b) => b.onclick = () => { k.size = Number(b.dataset.size); k.deck = null; k.hist = []; tools.karten(box); });
    $('#kHide').onclick = (e) => { k.hidden = !k.hidden; e.currentTarget.setAttribute('aria-pressed', k.hidden); };
    info();
  };

  // Flaschendreher
  let spinRot = 0;
  tools.drehen = (box) => {
    box.innerHTML = `
      <section class="tool">
        <h2>🍾 Flaschendreher</h2>
        <p class="sub">Handy flach in die Mitte legen und antippen. Wohin die Spitze zeigt, den trifft's.</p>
        <button class="spinner" id="spinner" aria-label="Drehen">
          <svg viewBox="0 0 200 200" id="arrow" style="transform:rotate(${spinRot}deg)">
            <circle cx="100" cy="100" r="96" fill="none" stroke="currentColor" stroke-opacity=".15" stroke-width="4"/>
            <path d="M100 14 L124 58 L110 58 L110 150 Q110 176 100 176 Q90 176 90 150 L90 58 L76 58 Z" fill="var(--accent)"/>
            <circle cx="100" cy="100" r="9" fill="#1a1424"/>
          </svg>
        </button>
        <button class="big-action" id="spinBtn">Drehen!</button>
      </section>`;
    let busy = false;
    const spin = () => {
      if (busy) return;
      busy = true;
      spinRot += 1440 + rand(360) + rand(720);
      $('#arrow').style.transform = `rotate(${spinRot}deg)`;
      setTimeout(() => { busy = false; vibrate(60); }, 4100);
    };
    $('#spinner').onclick = spin;
    $('#spinBtn').onclick = spin;
  };

  // =========================================================
  //  KARTEN-MODI
  // =========================================================

  // ---------- Königsrunde ----------
  const KINGS = {
    14: ['Wasserfall', 'Alle fangen gleichzeitig an zu trinken. Du darfst erst aufhören, wenn die Person vor dir aufgehört hat.'],
    2: ['Du', '{n} sucht sich jemanden aus, der 2 Schlücke trinkt.'],
    3: ['Ich', '{n} trinkt 2 Schlücke.'],
    4: ['Boden', 'Alle berühren den Boden! Wer zuletzt unten ist, trinkt 2 Schlücke.'],
    5: ['Daumen', '{n} ist Daumenmeister bis zur nächsten 5: Daumen heimlich auf den Tisch – wer zuletzt nachzieht, trinkt 2 Schlücke.'],
    6: ['Himmel', 'Alle zeigen nach oben! Wer zuletzt zeigt, trinkt 2 Schlücke.'],
    7: ['Kategorie', '{n} nennt eine Kategorie. Reihum zählt jeder etwas auf – wer stockt, trinkt 2 Schlücke.'],
    8: ['Partner', '{n} wählt einen Trinkpartner. Der trinkt bis zur nächsten 8 immer mit.'],
    9: ['Reim', '{n} sagt ein Wort. Reihum wird gereimt – wer nichts findet, trinkt 2 Schlücke.'],
    10: ['Fragenmeister', '{n} ist Fragenmeister bis zur nächsten 10. Wer eine Frage von ihm beantwortet, trinkt 2 Schlücke.'],
    11: ['Regel', '{n} stellt eine neue Regel auf. Wer dagegen verstößt, trinkt einen Schluck.'],
    12: ['Ich hab noch nie', 'Lies vor – alle, die es schon getan haben, trinken 2 Schlücke:'],
    13: ['König', '{n} kippt einen Schluck aus dem eigenen Glas in den Königsbecher.'],
  };
  modes.koenigsrunde = {
    title: 'Königsrunde', farbe: '#ff4d6d',
    render(box) {
      const rot = rotation();
      let deck = makeDeck(52); let kings = 0; let over = false;
      const meister = { daumen: '', fragen: '' };
      const regeln = [];
      const who = (n) => n || 'Wer gezogen hat';
      const draw = (c, by) => {
        let [title, text] = c ? KINGS[c.v] : ['', ''];
        let extra = '';
        if (c && c.v === 12) extra = `<div class="mini-q">Ich hab noch nie … ${esc(t(pick(state.fragen.decks.ichhabnochnie.karten)))}</div>`;
        if (c && c.v === 13) {
          kings++;
          if (kings === 4) { over = true; title = 'Vierter König!'; text = `${by ? '{n}' : 'Du'} ${by ? 'trinkt' : 'trinkst'} den Königsbecher aus. Spiel vorbei!`; }
          else text += ` (${kings}/4)`;
        }
        if (c && c.v === 5) meister.daumen = by || '✓';
        if (c && c.v === 10) meister.fragen = by || '✓';
        box.innerHTML = `
          ${head('Karte ziehen, Regel ausführen, Handy weitergeben.', 'koenigsrunde')}
          ${over ? '' : turnHTML(rot.cur)}
          <div class="card-stage">${c ? cardHTML(c, 'big') : cardHTML(null, 'big')}</div>
          ${c ? `<div class="rule-box ${over ? 'bad' : ''}"><div class="rule-title">${esc(title)}</div><div>${esc(t(text.replace('{n}', who(by))))}</div>${extra}
            ${c.v === 11 ? `<form class="player-form" id="rForm" style="margin-top:10px"><input id="rIn" placeholder="Neue Regel notieren" maxlength="80" autocomplete="off"><button type="submit">+</button></form>` : ''}</div>` : ''}
          <div class="statusbar"><span>🃏 ${deck.length} Karten</span><span>👑 ${kings}/4 Könige</span>${meister.daumen ? `<span>👍 ${esc(meister.daumen)}</span>` : ''}${meister.fragen ? `<span>❓ ${esc(meister.fragen)}</span>` : ''}</div>
          ${over ? `<button class="big-action" id="again">Neues Spiel</button>` : `<button class="big-action" id="drawBtn">Karte ziehen</button>`}
          ${regeln.length ? `<div class="rule-list"><b>Aktive Regeln</b><ol>${regeln.map((r) => `<li>${esc(r)}</li>`).join('')}</ol></div>` : ''}`;
        pop($('.pcard', box));
        const f = $('#rForm', box);
        if (f) f.onsubmit = (e) => { e.preventDefault(); const v = $('#rIn', box).value.trim(); if (v) { regeln.push(v); toast('Regel notiert ✓'); draw(c, by); } };
        const d = $('#drawBtn', box);
        if (d) d.onclick = () => { const name = rot.cur; const card = deck.pop(); rot.next(); draw(card, name); };
        const a = $('#again', box);
        if (a) a.onclick = () => { deck = makeDeck(52); kings = 0; over = false; meister.daumen = ''; meister.fragen = ''; regeln.length = 0; draw(null, ''); };
      };
      draw(null, '');
    },
  };

  // ---------- Höher oder Tiefer ----------
  modes.hoehertiefer = {
    title: 'Höher oder Tiefer', farbe: '#ff4d6d',
    render(box) {
      const rot = rotation();
      let deck = makeDeck(52); let cur = deck.pop(); let streak = 0; let msg = '';
      const draw = () => {
        box.innerHTML = `
          ${head('Ist die nächste Karte höher oder tiefer? Ass ist hoch.', 'hoehertiefer')}
          ${turnHTML(rot.cur)}
          <div class="card-stage">${cardHTML(cur, 'big')}</div>
          ${msg}
          <div class="statusbar"><span>🔥 Serie: ${streak}</span><span>🃏 ${deck.length} Karten</span></div>
          <div class="two-btn"><button class="big-action" data-g="hi">⬆ Höher</button><button class="big-action" data-g="lo">⬇ Tiefer</button></div>
          ${streak > 0 ? `<button class="btn ghost wide" id="pass">Weitergeben${streak >= 3 ? ' und 3 Schlücke verteilen' : ''}</button>` : ''}`;
        pop($('.pcard', box));
        $$('[data-g]', box).forEach((b) => b.onclick = () => guess(b.dataset.g));
        const p = $('#pass', box);
        if (p) p.onclick = () => { msg = streak >= 3 ? verdict(gives(rot.cur, 3), 'ok') : ''; streak = 0; rot.next(); draw(); };
      };
      const guess = (g) => {
        if (!deck.length) { deck = makeDeck(52); toast('Neu gemischt 🔀'); }
        const n = deck.pop(); const name = rot.cur;
        if (n.v === cur.v) msg = verdict('Gleich hoch! Alle trinken einen Schluck.', 'warn');
        else if ((n.v > cur.v) === (g === 'hi')) { streak++; msg = verdict(`Richtig! Serie: ${streak}${streak >= 3 ? ' – du darfst weitergeben und verteilen.' : ''}`, 'ok'); }
        else { msg = verdict(`Falsch! ${drinks(name, Math.max(1, streak))}`, 'bad'); streak = 0; rot.next(); }
        cur = n; draw();
      };
      draw();
    },
  };

  // ---------- Rot oder Schwarz ----------
  modes.rotschwarz = {
    title: 'Rot oder Schwarz', farbe: '#ff4d6d',
    render(box) {
      const rot = rotation();
      let deck = makeDeck(52); let last = null; let msg = '';
      const draw = () => {
        box.innerHTML = `
          ${head('Rot oder Schwarz? Oder ganz mutig die genaue Farbe.', 'rotschwarz')}
          ${turnHTML(rot.cur)}
          <div class="card-stage">${cardHTML(last, 'big')}</div>
          ${msg}
          <div class="two-btn"><button class="big-action red-btn" data-c="rot">Rot</button><button class="big-action black-btn" data-c="schwarz">Schwarz</button></div>
          <div class="suit-row">${SUITS.map((s) => `<button class="suit-btn ${s.red ? 'red' : ''}" data-s="${s.id}" aria-label="${s.name}">${s.sym}</button>`).join('')}</div>
          <p class="coin-stats">Farbe richtig: 4 Schlücke verteilen · falsch: nur einen trinken</p>`;
        pop($('.pcard', box));
        $$('[data-c]', box).forEach((b) => b.onclick = () => play((c) => (b.dataset.c === 'rot') === c.s.red, 1, 1));
        $$('[data-s]', box).forEach((b) => b.onclick = () => play((c) => c.s.id === b.dataset.s, 4, 1));
      };
      const play = (ok, win, lose) => {
        if (!deck.length) { deck = makeDeck(52); toast('Neu gemischt 🔀'); }
        last = deck.pop(); const name = rot.cur;
        msg = ok(last) ? verdict(`Richtig! ${gives(name, win)}`, 'ok') : verdict(`Daneben! ${drinks(name, lose)}`, 'bad');
        rot.next(); draw();
      };
      draw();
    },
  };

  // ---------- Pik-Ass-Roulette ----------
  modes.pikass = {
    title: 'Pik-Ass-Roulette', farbe: '#ff4d6d',
    render(box) {
      const rot = rotation();
      let deck = makeDeck(52); let drawn = 0; let last = null; let msg = '';
      const draw = () => {
        box.innerHTML = `
          ${head('Reihum eine Karte ziehen – bis das Pik-Ass kommt.', 'pikass')}
          ${turnHTML(rot.cur)}
          <div class="card-stage">${cardHTML(last, 'big')}</div>
          ${msg}
          <div class="statusbar"><span>🃏 ${drawn} gezogen</span><span>☠️ Pik-Ass kostet jetzt ${sips(Math.min(5, Math.max(1, Math.ceil((drawn + 1) / 5))))}</span></div>
          <button class="big-action" id="drawBtn">Karte ziehen</button>`;
        pop($('.pcard', box));
        $('#drawBtn', box).onclick = () => {
          const name = rot.cur; last = deck.pop(); drawn++;
          if (last.v === 14 && last.s.id === 'pik') {
            msg = verdict(`☠️ Pik-Ass! ${drinks(name, Math.min(5, Math.max(1, Math.ceil(drawn / 5))))} Der Stapel wird neu gemischt.`, 'bad');
            deck = makeDeck(52); drawn = 0; vibrate([200, 100, 200]);
          } else if (last.v === 14 && last.s.id === 'kreuz') msg = verdict(`Kreuz-Ass! ${gives(name, 3)}`, 'ok');
          else if (last.v >= 11 && last.v <= 13 && !last.s.red) msg = verdict(`Schwarze Bildkarte: ${drinks(name, 1)}`, 'warn');
          else msg = verdict('Glück gehabt. Weiter!', '');
          rot.next(); draw();
        };
      };
      draw();
    },
  };

  // ---------- Busfahrer ----------
  modes.busfahrer = {
    title: 'Busfahrer', farbe: '#ff4d6d',
    render(box) {
      let deck; let p = 0; let step = 0; let hands = []; let wrong = []; let answered = null;
      let driver = ''; let row = []; let pos = 0; let tries = 1; let rideMsg = '';
      const QUESTIONS = [
        { q: 'Rot oder Schwarz?', a: [['rot', 'Rot'], ['schwarz', 'Schwarz']] },
        { q: 'Höher oder tiefer als deine erste Karte?', a: [['hi', '⬆ Höher'], ['lo', '⬇ Tiefer']] },
        { q: 'Zwischen deinen ersten beiden Karten oder außerhalb?', a: [['in', 'Zwischen'], ['out', 'Außerhalb']] },
        { q: 'Welche Farbe?', a: SUITS.map((s) => [s.id, s.sym + ' ' + s.name]) },
      ];
      const correct = (st, ans, c, hand) => {
        if (st === 0) return (ans === 'rot') === c.s.red;
        if (st === 1) return c.v !== hand[0].v && ((c.v > hand[0].v) === (ans === 'hi'));
        if (st === 2) {
          const lo = Math.min(hand[0].v, hand[1].v), hi = Math.max(hand[0].v, hand[1].v);
          if (c.v === lo || c.v === hi) return false;
          return (c.v > lo && c.v < hi) === (ans === 'in');
        }
        return c.s.id === ans;
      };
      const start = () => {
        deck = makeDeck(52); p = 0; step = 0; answered = null;
        hands = state.players.map(() => []); wrong = state.players.map(() => 0);
        drawRound();
      };
      const drawRound = () => {
        const name = state.players[p]; const hand = hands[p]; const Q = QUESTIONS[step];
        box.innerHTML = `
          ${head('Runde 1: Jeder beantwortet vier Fragen. Danach fährt, wer am meisten falsch lag, Bus.', 'busfahrer')}
          ${turnHTML(name)}
          <div class="hand">${hand.map((c) => cardHTML(c, 'md')).join('')}${answered ? '' : cardHTML(null, 'md')}</div>
          ${answered ? answered.html : `<div class="question">Karte ${step + 1}: ${esc(Q.q)}</div>
            <div class="${Q.a.length > 2 ? 'suit-grid' : 'two-btn'}">${Q.a.map(([id, l]) => `<button class="big-action" data-a="${id}">${esc(l)}</button>`).join('')}</div>`}
          ${answered ? `<button class="big-action" id="next">Weiter ➜</button>` : ''}`;
        $$('[data-a]', box).forEach((b) => b.onclick = () => {
          if (!deck.length) deck = makeDeck(52);
          const c = deck.pop(); const ok = correct(step, b.dataset.a, c, hand);
          hand.push(c);
          if (!ok) wrong[p] += step + 1;
          answered = { html: ok ? verdict('Richtig!', 'ok') : verdict(`Falsch! ${drinks(name, step + 1)}`, 'bad') };
          drawRound();
          pop($$('.hand .pcard', box).pop());
        });
        const n = $('#next', box);
        if (n) n.onclick = () => {
          answered = null; p++;
          if (p >= state.players.length) { p = 0; step++; }
          if (step >= 4) results(); else drawRound();
        };
      };
      const results = () => {
        const max = Math.max(...wrong);
        const cands = state.players.filter((_, i) => wrong[i] === max);
        driver = pick(cands);
        box.innerHTML = `
          ${head('Auswertung der ersten Runde', 'busfahrer')}
          <div class="score-list">${state.players.map((n, i) => `<div class="${n === driver ? 'hot' : ''}"><span>${esc(n)}</span><span>${wrong[i]} Fehler-Schlücke</span></div>`).join('')}</div>
          <div class="rule-box bad"><div class="rule-title">🚌 ${esc(driver)} fährt Bus!</div>${cands.length > 1 ? '<div>Gleichstand – die App hat gelost.</div>' : ''}</div>
          <button class="big-action" id="ride">Busfahrt starten</button>`;
        $('#ride', box).onclick = () => { tries = 1; newRow(); };
      };
      const newRow = () => { deck = makeDeck(52); row = Array.from({ length: 9 }, () => deck.pop()); pos = 0; drawRide(); };
      const drawRide = (done) => {
        box.innerHTML = `
          ${head('Die Busfahrt: neun Karten, immer höher oder tiefer als die letzte. Gleich ist falsch.', 'busfahrer')}
          <div class="turn">🚌 <b>${esc(driver)}</b> fährt · Versuch ${tries}</div>
          <div class="ride">${row.map((c, i) => (i <= pos ? cardHTML(c, 'md') : cardHTML(null, 'md'))).join('')}</div>
          ${rideMsg}
          ${done ? `<button class="big-action" id="again">Neues Spiel</button>` : `<div class="two-btn"><button class="big-action" data-g="hi">⬆ Höher</button><button class="big-action" data-g="lo">⬇ Tiefer</button></div>`}`;
        $$('[data-g]', box).forEach((b) => b.onclick = () => {
          const a = row[pos], c = row[pos + 1];
          const ok = c.v !== a.v && ((c.v > a.v) === (b.dataset.g === 'hi'));
          pos++;
          if (ok && pos === 8) { rideMsg = verdict(`🎉 Angekommen! ${driver} ist erlöst.`, 'ok'); drawRide(true); return; }
          if (ok) { rideMsg = verdict('Richtig! Weiter geht die Fahrt.', 'ok'); drawRide(); return; }
          rideMsg = verdict(`Falsch! ${drinks(driver, pos + 1)} Neue Karten, von vorn.`, 'bad');
          drawRide();
          setTimeout(() => { if (box.isConnected) { tries++; newRow(); } }, 1800);
          $$('[data-g]', box).forEach((x) => { x.disabled = true; });
        });
        const a = $('#again', box);
        if (a) a.onclick = () => { rideMsg = ''; start(); };
      };
      playerSetup(box, 2, start, 'Busfahrer braucht mindestens zwei Namen, damit die App weiß, wer gerade rät.');
    },
  };

  // ---------- Pferderennen ----------
  modes.pferderennen = {
    title: 'Pferderennen', farbe: '#ff4d6d',
    render(box, ctx) {
      let timer = null;
      ctx.onLeave(() => clearInterval(timer));
      const setup = () => {
        clearInterval(timer);
        box.innerHTML = `
          ${head('Vier Asse rennen um die Wette. Jede gezogene Karte bringt ihre Farbe ein Feld weiter.', 'pferderennen')}
          <div class="rule-box"><div class="rule-title">Wetten, bitte!</div><div>Jede Person setzt jetzt laut 1 bis 5 Schlücke auf eine Farbe: ${SUITS.map((s) => `<span class="${s.red ? 'redtxt' : ''}">${s.sym} ${s.name}</span>`).join(' · ')}</div></div>
          <button class="big-action" id="go">🏁 Rennen starten</button>`;
        $('#go', box).onclick = race;
      };
      const race = () => {
        const deck = makeDeck(52).filter((c) => c.v !== 14);
        const side = deck.splice(0, 7);
        const pos = { herz: 0, karo: 0, pik: 0, kreuz: 0 };
        let revealed = 0; let last = null; let paused = false; let winner = null;
        box.innerHTML = `
          ${head('Abwarten und anfeuern!', 'pferderennen')}
          <div class="track" id="track"></div>
          <div class="race-info" id="raceInfo">Gleich geht's los …</div>
          <button class="big-action" id="pause">⏸ Pause</button>`;
        const render = () => {
          const tr = $('#track', box); if (!tr) return;
          tr.innerHTML = `<div class="lane side">${side.map((c, i) => `<div class="rslot" style="left:${(i + 1) * 11.1}%">${i < revealed ? cardHTML(c, 'xs') : cardHTML(null, 'xs')}</div>`).join('')}<div class="finish"></div></div>`
            + SUITS.map((s) => `<div class="lane"><div class="horse" style="left:${pos[s.id] * 11.1}%">${cardHTML({ v: 14, s }, 'xs')}</div><div class="finish"></div></div>`).join('');
          $('#raceInfo', box).innerHTML = winner
            ? `🏆 <b class="${winner.red ? 'redtxt' : ''}">${winner.sym} ${winner.name}</b> gewinnt!`
            : (last ? (last.back
              ? `Seitenkarte aufgedeckt: <b class="${last.s.red ? 'redtxt' : ''}">${last.s.sym} ${esc(last.s.name)}</b> muss ein Feld zurück!`
              : `Gezogen: <b class="${last.s.red ? 'redtxt' : ''}">${last.s.sym} ${esc(cardName(last))}</b>`) : 'Gleich geht\'s los …');
        };
        const step = () => {
          if (paused || winner) return;
          if (!deck.length) { clearInterval(timer); return; }
          last = deck.pop();
          pos[last.s.id]++;
          if (pos[last.s.id] >= 8) {
            winner = last.s;
            clearInterval(timer); render(); vibrate([100, 50, 100]);
            const minPos = Math.min(...SUITS.map((s) => pos[s.id]));
            const losers = SUITS.filter((s) => pos[s.id] === minPos && s !== winner);
            $('#pause', box).remove();
            box.insertAdjacentHTML('beforeend', `
              <div class="rule-box ok"><div class="rule-title">${winner.sym} ${winner.name} gewinnt!</div>
              <div>${esc(t(`Wer auf ${winner.name} gesetzt hat, verteilt seinen doppelten Einsatz. Wer auf ${losers.map((s) => s.name).join(' oder ')} gesetzt hat, trinkt seinen Einsatz. Alle anderen trinken die Hälfte ihres Einsatzes.`))}</div></div>
              <button class="big-action" id="again">Neues Rennen</button>`);
            $('#again', box).onclick = setup;
            return;
          }
          while (revealed < 7 && SUITS.every((s) => pos[s.id] > revealed)) {
            const c = side[revealed]; revealed++;
            pos[c.s.id] = Math.max(0, pos[c.s.id] - 1);
            last = { ...c, back: true };
          }
          render();
        };
        render();
        timer = setInterval(step, 900);
        $('#pause', box).onclick = (e) => { paused = !paused; e.currentTarget.textContent = paused ? '▶ Weiter' : '⏸ Pause'; };
      };
      setup();
    },
  };

  // =========================================================
  //  WÜRFEL-MODI
  // =========================================================
  function diceMode(id, title, count, intro, gameId, rule) {
    modes[id] = {
      title, farbe: '#ff9f1c',
      render(box) {
        const rot = rotation();
        let vals = Array.from({ length: count }, () => rand(6) + 1); let msg = ''; let busy = false;
        const draw = () => {
          box.innerHTML = `
            ${head(intro, gameId)}
            ${turnHTML(rot.cur)}
            <div class="dice-tray">${vals.map((v) => dieHTML(v)).join('')}</div>
            ${msg}
            <button class="big-action" id="roll">Würfeln!</button>`;
          $('#roll', box).onclick = async () => {
            if (busy) return; busy = true;
            const els = $$('.die', box);
            els.forEach((d) => d.classList.add('rolling'));
            for (let k = 0; k < 7; k++) { els.forEach((d) => { d.dataset.v = rand(6) + 1; }); await sleep(60); }
            vals = vals.map(() => rand(6) + 1);
            const name = rot.cur; rot.next();
            const [text, kind] = rule(vals, name);
            msg = verdict(text, kind); busy = false; draw();
          };
        };
        draw();
      },
    };
  }
  diceMode('siebener', 'Siebener', 2, 'Zwei Würfel: Die 7 bestimmt, die 11 erwischt alle, Päsche verteilen.', 'siebener', (v, n) => {
    const [a, b] = v; const sum = a + b;
    if (a === 1 && b === 1) return [say(n, '{n} trinkt 2 Schlücke und erfindet eine neue Regel.', 'Du trinkst 2 Schlücke und erfindest eine neue Regel.'), 'bad'];
    if (a === b) return [`Pasch! ${gives(n, a)}`, 'ok'];
    if (sum === 7) return [say(n, 'Sieben! {n} bestimmt jemanden, der 2 Schlücke trinkt.', 'Sieben! Du bestimmst jemanden, der 2 Schlücke trinkt.'), 'ok'];
    if (sum === 11) return [say(n, 'Elf! Alle außer {n} trinken einen Schluck.', 'Elf! Alle außer dir trinken einen Schluck.'), 'warn'];
    return [`${sum} – nichts passiert. Weiter!`, ''];
  });
  diceMode('regelwuerfel', 'Regelwürfel', 1, 'Ein Würfel, sechs Aktionen. Einfach würfeln und machen.', 'regelwuerfel', (v, n) => {
    const r = {
      1: [drinks(n, 1), 'bad'],
      2: [say(n, 'Die Person links von {n} trinkt einen Schluck.', 'Die Person links von dir trinkt einen Schluck.'), 'warn'],
      3: [say(n, 'Die Person rechts von {n} trinkt einen Schluck.', 'Die Person rechts von dir trinkt einen Schluck.'), 'warn'],
      4: ['Alle trinken einen Schluck!', 'warn'],
      5: [say(n, 'Kategorie! {n} nennt eine, reihum wird aufgezählt. Wer stockt, trinkt einen Schluck.', 'Kategorie! Du nennst eine, reihum wird aufgezählt. Wer stockt, trinkt einen Schluck.'), ''],
      6: [say(n, '{n} stellt eine Regel auf, die bis zur nächsten 6 gilt.', 'Du stellst eine Regel auf, die bis zur nächsten 6 gilt.'), 'ok'],
    };
    return r[v[0]];
  });

  // =========================================================
  //  REINE HANDY-SPIELE
  // =========================================================

  // ---------- Tickende Bombe ----------
  modes.bombe = {
    title: 'Tickende Bombe', farbe: '#7c83ff',
    render(box, ctx) {
      const prompts = shuffle(state.fragen.bombe || ['Nenne Tiere']);
      let i = 0; let tick = null; let boom = null;
      const stop = () => { clearTimeout(tick); clearTimeout(boom); TR.keepAwake(false); };
      ctx.onLeave(stop);
      const idle = () => {
        stop();
        box.innerHTML = `
          ${head('Aufgabe lösen, Handy weitergeben. Irgendwann explodiert die Bombe – niemand weiß, wann.', 'tickendebombe')}
          <div class="bomb-card"><div class="rule-title">Eure Aufgabe</div><div class="bomb-task">${esc(prompts[i % prompts.length])}</div></div>
          <button class="big-action" id="arm">💣 Scharf machen</button>
          <button class="btn ghost wide" id="skip">Andere Aufgabe</button>`;
        $('#skip', box).onclick = () => { i++; idle(); };
        $('#arm', box).onclick = arm;
      };
      const arm = () => {
        TR.unlockAudio(); TR.keepAwake(true);
        const total = 20000 + rand(35000); const t0 = Date.now();
        box.innerHTML = `
          <div class="bomb-live" id="bomb">
            <div class="bomb-icon">💣</div>
            <div class="bomb-task">${esc(prompts[i % prompts.length])}</div>
            <p>Begriff sagen – Handy weitergeben!</p>
          </div>`;
        const loop = () => {
          const left = total - (Date.now() - t0);
          if (left <= 0) return;
          TR.tone(left < 6000 ? 1100 : 800, 0.05, 'square', 0.15);
          const b = $('#bomb', box); if (b) { b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse'); }
          tick = setTimeout(loop, Math.max(180, Math.min(900, left / 12)));
        };
        loop();
        boom = setTimeout(explode, total);
      };
      const explode = () => {
        clearTimeout(tick); TR.keepAwake(false);
        TR.tone(90, 0.9, 'sawtooth', 0.35); TR.tone(60, 1.1, 'square', 0.25, 0.05);
        vibrate([400, 100, 400]);
        i++;
        box.innerHTML = `
          <div class="bomb-live boom"><div class="bomb-icon">💥</div><div class="bomb-task">BUMM!</div>
          <p>${esc(t('Wer das Handy in der Hand hält, trinkt 2 Schlücke.'))}</p></div>
          <button class="big-action" id="again">Nächste Runde</button>`;
        $('#again', box).onclick = idle;
      };
      idle();
    },
  };

  // ---------- Reaktionsduell ----------
  modes.reaktion = {
    title: 'Reaktionsduell', farbe: '#7c83ff',
    render(box, ctx) {
      let phase = 'idle'; let timer = null; const score = { top: 0, bottom: 0 };
      ctx.onLeave(() => clearTimeout(timer));
      box.innerHTML = `
        <div class="duel">
          <div class="half top" data-side="top"><div class="htxt"></div></div>
          <button class="duel-mid" id="duelGo">Start</button>
          <div class="half bottom" data-side="bottom"><div class="htxt"></div></div>
        </div>`;
      const halves = $$('.half', box);
      const set = (cls, txtTop, txtBottom) => {
        halves.forEach((h) => { h.className = `half ${h.dataset.side} ${cls}`; });
        $('.top .htxt', box).innerHTML = txtTop;
        $('.bottom .htxt', box).innerHTML = txtBottom;
      };
      const label = (side) => `<small>Punkte: ${score[side]}</small>`;
      const ready = () => set('', `Handy flach zwischen euch legen.<br>Tippen, sobald es grün wird!${label('top')}`, `Handy flach zwischen euch legen.<br>Tippen, sobald es grün wird!${label('bottom')}`);
      $('#duelGo', box).onclick = () => {
        if (phase === 'wait' || phase === 'go') return;
        phase = 'wait'; TR.unlockAudio();
        $('#duelGo', box).hidden = true;
        set('wait', 'Warten …', 'Warten …');
        timer = setTimeout(() => { phase = 'go'; set('go', 'JETZT!', 'JETZT!'); TR.tone(880, 0.12, 'square', 0.2); }, 1500 + rand(3500));
      };
      halves.forEach((h) => h.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const side = h.dataset.side; const other = side === 'top' ? 'bottom' : 'top';
        if (phase === 'wait') {
          clearTimeout(timer); phase = 'done'; score[other]++;
          finish(other, `Fehlstart! ${t('2 Schlücke')}`, side);
        } else if (phase === 'go') {
          phase = 'done'; score[side]++;
          finish(side, `Zu langsam! ${t('Ein Schluck')}`, other);
        }
      }));
      const finish = (winner, loserText, loser) => {
        vibrate(80);
        const txt = { [winner]: `🏆 Gewonnen!${label(winner)}`, [loser]: `${esc(loserText)}${label(loser)}` };
        set('', txt.top, txt.bottom);
        $(`.${winner}`, box).classList.add('win'); $(`.${loser}`, box).classList.add('lose');
        const b = $('#duelGo', box); b.hidden = false; b.textContent = 'Nochmal';
      };
      ready();
    },
  };

  // ---------- Begriffe erklären ----------
  modes.begriffe = {
    title: 'Begriffe erklären', farbe: '#7c83ff',
    render(box, ctx) {
      let words = shuffle(state.fragen.begriffe || []); let iv = null; const rot = rotation();
      ctx.onLeave(() => { clearInterval(iv); TR.keepAwake(false); });
      let dur = 60;
      const idle = (sum) => {
        clearInterval(iv); TR.keepAwake(false);
        box.innerHTML = `
          ${head('Erkläre so viele Begriffe wie möglich, ohne das Wort selbst oder Teile davon zu sagen. Die anderen raten.', 'begriffeerklaeren')}
          ${turnHTML(rot.cur)}
          ${sum || ''}
          <div class="chips center">${[45, 60, 90].map((s) => `<button class="chip" data-d="${s}" aria-pressed="${dur === s}">${s} Sek.</button>`).join('')}</div>
          <button class="big-action" id="go">▶ Runde starten</button>`;
        $$('[data-d]', box).forEach((b) => b.onclick = () => { dur = Number(b.dataset.d); idle(sum); });
        $('#go', box).onclick = run;
      };
      const run = () => {
        TR.unlockAudio(); TR.keepAwake(true);
        let ok = 0; let skip = 0; const end = Date.now() + dur * 1000;
        const next = () => { if (!words.length) words = shuffle(state.fragen.begriffe); return words.pop(); };
        let w = next();
        box.innerHTML = `
          <div class="statusbar big"><span id="left">${dur}</span><span>✓ <b id="ok">0</b></span><span>⏭ <b id="sk">0</b></span></div>
          <div class="word-card" id="word">${esc(w)}</div>
          <div class="two-btn"><button class="big-action ok-btn" id="hit">✓ Erraten</button><button class="big-action" id="pass">⏭ Weiter</button></div>`;
        const show = () => { $('#word', box).textContent = w; pop($('#word', box)); $('#ok', box).textContent = ok; $('#sk', box).textContent = skip; };
        $('#hit', box).onclick = () => { ok++; TR.tone(990, 0.08); w = next(); show(); };
        $('#pass', box).onclick = () => { skip++; TR.tone(300, 0.08); w = next(); show(); };
        iv = setInterval(() => {
          const left = Math.ceil((end - Date.now()) / 1000);
          const el = $('#left', box); if (el) el.textContent = Math.max(0, left);
          if (left <= 5 && left > 0) TR.tone(700, 0.05);
          if (left <= 0) {
            clearInterval(iv); TR.tone(440, 0.5, 'square', 0.25); vibrate([300, 100, 300]);
            const name = rot.cur; rot.next();
            let res;
            if (ok >= 10) res = verdict(`${ok} Begriffe! ${gives(name, 5)}`, 'ok');
            else if (ok >= 5) res = verdict(`${ok} Begriffe – solide. ${gives(name, 2)}`, 'ok');
            else res = verdict(`Nur ${ok} Begriffe. Erklärer und Ratende trinken je 2 Schlücke.`, 'bad');
            idle(res + (skip ? verdict(`Übersprungen: ${skip}. ${drinks(name, Math.min(skip, 3))}`, 'warn') : ''));
          }
        }, 250);
      };
      idle();
    },
  };

  // ---------- Zehn Sekunden ----------
  modes.zehnsekunden = {
    title: 'Zehn Sekunden', farbe: '#7c83ff',
    render(box, ctx) {
      const rot = rotation(); let iv = null; const results = [];
      ctx.onLeave(() => clearInterval(iv));
      const idle = (msg = '') => {
        clearInterval(iv);
        box.innerHTML = `
          ${head('Stoppe die Uhr bei genau 10,00 Sekunden. Nach drei Sekunden wird die Anzeige ausgeblendet.', 'zehnsekunden')}
          ${turnHTML(rot.cur)}
          <div class="timer-display" id="clock">0,00</div>
          ${msg}
          <button class="big-action" id="go">▶ Start</button>
          ${results.length ? `<div class="score-list">${results.slice().sort((a, b) => a.d - b.d).map((r) => `<div><span>${esc(r.n)}</span><span>${r.time} s</span></div>`).join('')}</div>` : ''}`;
        $('#go', box).onclick = run;
      };
      const run = () => {
        const t0 = performance.now();
        box.innerHTML = `
          ${turnHTML(rot.cur)}
          <div class="timer-display" id="clock">0,00</div>
          <button class="big-action stop-btn" id="stop">⏹ STOPP</button>`;
        iv = setInterval(() => {
          const s = (performance.now() - t0) / 1000;
          $('#clock', box).textContent = s < 3 ? s.toFixed(2).replace('.', ',') : '?,??';
        }, 30);
        $('#stop', box).onclick = () => {
          clearInterval(iv);
          const s = (performance.now() - t0) / 1000; const d = Math.abs(s - 10);
          const name = rot.cur || `Versuch ${results.length + 1}`;
          results.push({ n: name, d, time: s.toFixed(2).replace('.', ',') });
          const nm = rot.cur; rot.next();
          let v;
          if (d < 0.005) v = verdict('Exakt 10,00! Alle anderen trinken 2 Schlücke.', 'ok');
          else if (d <= 0.3) v = verdict(`Fast perfekt! ${gives(nm, 3)}`, 'ok');
          else if (d <= 1) v = verdict('Knapp daneben – sicher.', '');
          else v = verdict(`${d.toFixed(2).replace('.', ',')} Sekunden daneben! ${drinks(nm, 2)}`, 'bad');
          idle(`<div class="timer-display small">${s.toFixed(2).replace('.', ',')} s</div>${v}`);
        };
      };
      idle();
    },
  };

  // ---------- Daumen-Sprint ----------
  modes.daumensprint = {
    title: 'Daumen-Sprint', farbe: '#7c83ff',
    render(box, ctx) {
      const rot = rotation(); let results = []; let tmo = null;
      ctx.onLeave(() => clearTimeout(tmo));
      const idle = (msg = '') => {
        box.innerHTML = `
          ${head('Zehn Sekunden so oft wie möglich auf das Feld tippen. Danach ist die nächste Person dran.', 'daumensprint')}
          ${turnHTML(rot.cur)}
          ${msg}
          <button class="tap-pad" id="pad">Antippen zum Starten</button>
          ${results.length ? `<div class="score-list">${results.slice().sort((a, b) => b.c - a.c).map((r) => `<div><span>${esc(r.n)}</span><span>${r.c} Taps</span></div>`).join('')}</div>
            <button class="btn ghost wide" id="end">Runde auswerten</button>` : ''}`;
        let count = 0; let running = false; let over = false;
        const pad = $('#pad', box);
        pad.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          if (over) return;
          if (!running) {
            running = true; TR.unlockAudio();
            tmo = setTimeout(() => {
              over = true; running = false; TR.tone(440, 0.4, 'square', 0.2); vibrate(150);
              const nm = rot.cur || `Versuch ${results.length + 1}`;
              results.push({ n: nm, c: count }); rot.next();
              pad.textContent = `${count} Taps!`; pad.classList.add('done');
              setTimeout(() => { if (box.isConnected) idle(verdict(`${nm}: ${count} Taps`, '')); }, 1300);
            }, 10000);
          }
          count++; pad.textContent = count;
        });
        const end = $('#end', box);
        if (end && results.length) end.onclick = () => {
          const s = results.slice().sort((a, b) => b.c - a.c);
          const msg2 = verdict(`🏆 ${s[0].n} verteilt 2 Schlücke.`, 'ok') + (s.length > 1 ? verdict(`🐌 ${s[s.length - 1].n} trinkt 2 Schlücke.`, 'bad') : '');
          results = []; idle(msg2);
        };
      };
      idle();
    },
  };

  // ---------- Farbenfolge ----------
  const PADS = [
    { c: '#ff4d6d', f: 330 }, { c: '#ffd23f', f: 392 }, { c: '#3ddc84', f: 494 }, { c: '#4da3ff', f: 587 },
  ];
  modes.farbenfolge = {
    title: 'Farbenfolge', farbe: '#7c83ff',
    render(box, ctx) {
      const rot = rotation(); let seq = []; let input = 0; let showing = false; let alive = true;
      ctx.onLeave(() => { alive = false; });
      const layout = (msg = '') => {
        box.innerHTML = `
          ${head('Merke dir die Farbfolge und tippe sie nach. Jede Runde kommt eine Farbe dazu – dann ist die nächste Person dran.', 'farbenfolge')}
          ${turnHTML(rot.cur)}
          ${msg}
          <div class="statusbar"><span>Länge: ${seq.length || 3}</span></div>
          <div class="pads">${PADS.map((p, i) => `<button class="pad" data-i="${i}" style="--pc:${p.c}" aria-label="Farbe ${i + 1}"></button>`).join('')}</div>
          <button class="big-action" id="go">${seq.length ? 'Folge zeigen' : '▶ Start'}</button>`;
        $$('.pad', box).forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); press(Number(b.dataset.i)); }));
        $('#go', box).onclick = () => { TR.unlockAudio(); if (!seq.length) seq = [rand(4), rand(4), rand(4)]; play(); };
      };
      const flash = async (i, ms) => {
        const el = $(`.pad[data-i="${i}"]`, box); if (!el) return;
        el.classList.add('lit'); TR.tone(PADS[i].f, ms / 1000, 'triangle', 0.25);
        await sleep(ms); el.classList.remove('lit');
      };
      const play = async () => {
        showing = true; input = 0;
        const go = $('#go', box); if (go) go.hidden = true;
        await sleep(400);
        for (const i of seq) { if (!alive) return; await flash(i, 420); await sleep(160); }
        showing = false;
        const st = $('.statusbar', box); if (st) st.innerHTML = `<span>Länge: ${seq.length}</span><span>👉 Jetzt nachtippen!</span>`;
      };
      const press = async (i) => {
        if (showing || !seq.length) return;
        flash(i, 180);
        if (seq[input] !== i) {
          const nm = rot.cur; const len = seq.length; rot.next(); seq = [];
          vibrate([200, 80, 200]);
          layout(verdict(`Falsch! ${drinks(nm, Math.max(1, Math.ceil(len / 3)))} Neue Folge für die nächste Person.`, 'bad'));
          return;
        }
        input++;
        if (input === seq.length) {
          seq.push(rand(4)); rot.next();
          await sleep(300);
          if (alive) layout(verdict(`Richtig! Weitergeben – die Folge wird länger (${seq.length}).`, 'ok'));
        }
      };
      layout();
    },
  };
})();
