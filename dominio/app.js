/* Domínio Treta: tela, sala online e sincronização. Pensado pra jogar no computador.
   A partida inteira é um JSON guardado numa linha da tabela ludo_rooms (a mesma do Ludo Treta).
   Quem joga grava a nova versão; os outros buscam a cada segundo.
   As partes de sala, som, reações, chat e voz são as mesmas do Ludo Treta. */
(function () {
  'use strict';
  var E = window.DominioEngine;
  var CFG = {
    url: 'https://stcskyelzuynfnmdrnth.supabase.co',
    key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN0Y3NreWVsenV5bmZubWRybnRoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAyNTc1MTcsImV4cCI6MjEwNTgzMzUxN30.NAMhdQBdFi1GdM9QUYAaCzpPwNZgZAJvaietjLIi2-A'
  };
  var COLORS = ['#ff4d3d', '#ffc531', '#19b36b', '#2d8cff', '#2a2433', '#ffffff'];   // vermelho, amarelo, verde, azul, preto, branco
  var DARK = [0, 0, 0, 0, 1, 0];   // cor escura pede letra clara por cima
  function onColor(k) { return DARK[k] ? '#fff8ea' : '#17131f'; }
  function paint(el, k) { el.style.background = COLORS[k]; el.style.color = onColor(k); }
  var qs = new URLSearchParams(location.search);
  var LOCAL = qs.has('local');           // modo de teste: guarda a sala no próprio navegador
  var SFX = qs.get('eu') || '';          // modo de teste: várias identidades no mesmo navegador

  var mem = {};
  var store = {
    get: function (k) { try { var v = localStorage.getItem(k); return v === null ? (mem[k] || null) : v; } catch (e) { return mem[k] || null; } },
    set: function (k, v) { mem[k] = v; try { localStorage.setItem(k, v); } catch (e) {} }
  };
  var ME = store.get('ludo_pid' + SFX);
  if (!ME) { ME = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); store.set('ludo_pid' + SFX, ME); }

  /* ---------- som (sintetizado na hora, sem arquivo de áudio) ---------- */
  var AC = null, muted = store.get('ludo_mudo') === '1';
  function audio() {
    if (!AC) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { AC = new C(); } catch (e) { return null; } }
    if (AC.state === 'suspended') { try { AC.resume(); } catch (e) {} }
    return AC;
  }
  function tone(f, at, dur, type, vol, f2) {
    if (muted || !AC || AC.state !== 'running') return;
    var o = AC.createOscillator(), g = AC.createGain(), t0 = AC.currentTime + at;
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(AC.destination); o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function rattle(at, dur, vol) {
    if (muted || !AC || AC.state !== 'running') return;
    var n = Math.floor(AC.sampleRate * dur), buf = AC.createBuffer(1, n, AC.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    src.buffer = buf; f.type = 'bandpass'; f.frequency.value = 1800 + Math.random() * 1400; g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(AC.destination); src.start(AC.currentTime + at);
  }
  var SND = {
    dice: function () { for (var i = 0; i < 6; i++) rattle(i * 0.075, 0.05, 0.5); },
    move: function () { tone(520, 0, 0.1, 'triangle', 0.25, 800); },
    chomp: function () { [0, 0.2].forEach(function (t) { rattle(t, 0.07, 0.7); tone(190, t, 0.08, 'square', 0.16, 85); }); },
    step: function (n) { tone(560 + n * 45, 0, 0.07, 'triangle', 0.2, 880 + n * 45); },
    capture: function () { tone(420, 0, 0.38, 'sawtooth', 0.18, 80); tone(210, 0.1, 0.32, 'square', 0.09, 55); },
    home: function () { [523, 659, 784].forEach(function (f, i) { tone(f, i * 0.09, 0.2, 'triangle', 0.22); }); },
    card: function () { tone(880, 0, 0.1, 'sine', 0.2); tone(1320, 0.08, 0.18, 'sine', 0.2); },
    use: function () { tone(300, 0, 0.24, 'square', 0.1, 1300); },
    ice: function () { tone(1900, 0, 0.28, 'sine', 0.14, 900); tone(2500, 0.06, 0.22, 'sine', 0.09, 1200); },
    // Sua vez: campainha de três notas subindo, com timbre de sino. É o único som do jogo com essa cara.
    turn: function () {
      [[784, 0], [1047, 0.17], [1568, 0.34]].forEach(function (n) {
        tone(n[0], n[1], 0.55, 'sine', 0.3); tone(n[0] * 2, n[1], 0.3, 'sine', 0.1); tone(n[0] * 3, n[1], 0.16, 'sine', 0.05);
      });
    },
    msg: function () { tone(740, 0, 0.07, 'sine', 0.16); tone(1110, 0.07, 0.1, 'sine', 0.16); },
    tick: function () { tone(1200, 0, 0.05, 'square', 0.12); },
    fx: {
      '😂': function () { [0, 1, 2, 3, 4].forEach(function (i) { tone(i % 2 ? 560 : 720, i * 0.11, 0.09, 'square', 0.12, i % 2 ? 480 : 640); }); },
      '💀': function () { tone(230, 0, 0.7, 'sawtooth', 0.16, 55); tone(115, 0.05, 0.7, 'square', 0.08, 40); },
      '🤡': function () { tone(330, 0, 0.13, 'square', 0.15); tone(247, 0.16, 0.26, 'square', 0.15); },
      '🖕': function () { tone(95, 0, 0.45, 'sawtooth', 0.2, 60); rattle(0, 0.4, 0.45); tone(70, 0.12, 0.3, 'square', 0.1, 50); },
      '🙏': function () { [523, 659, 784].forEach(function (f) { tone(f, 0, 0.7, 'sine', 0.12); }); },
      '😡': function () { tone(120, 0, 0.5, 'sawtooth', 0.2, 70); rattle(0, 0.3, 0.3); },
      '🔥': function () { rattle(0, 0.5, 0.5); tone(200, 0, 0.5, 'triangle', 0.14, 950); }
    },
    win: function () { [523, 659, 784, 1047, 784, 1047].forEach(function (f, i) { tone(f, i * 0.13, 0.24, 'triangle', 0.24); }); }
  };
  SND.place = function () { tone(440, 0, 0.07, 'triangle', 0.2, 680); };
  SND.hit = function () { rattle(0, 0.12, 0.6); tone(150, 0, 0.2, 'square', 0.16, 70); };
  SND.take = function () { [392, 523, 659, 784].forEach(function (f, i) { tone(f, i * 0.07, 0.17, 'triangle', 0.22); }); };
  SND.march = function () { [0, 0.11, 0.22].forEach(function (t) { tone(210, t, 0.06, 'square', 0.12); }); };
  SND.out = function () { tone(300, 0, 0.9, 'sawtooth', 0.18, 50); };
  SND.trade = function () { [660, 880, 1100, 1320].forEach(function (f, i) { tone(f, i * 0.06, 0.12, 'sine', 0.18); }); };
  /* Compara o estado de antes com o de agora e toca o que aconteceu. */
  function soundDiff(P, N) {
    if (!N || !N.terr || N.phase === 'lobby') return;
    var me = N.seats.findIndex(function (x) { return x && x.pid === ME; }), wait = 0;
    var q = function (name) { setTimeout(SND[name], wait); wait += 190; };
    var mineNow = N.phase === 'play' && N.turn === me;
    if (!P || !P.terr || P.phase === 'lobby') { if (mineNow) q('turn'); return; }
    var grew = false, k;
    if (N.battle && (!P.battle || P.battle.id !== N.battle.id)) { q('dice'); wait += 360 + (N.battle.ad.length + N.battle.dd.length) * 70; q(N.battle.took ? 'take' : 'hit'); }
    else {
      for (k = 0; k < N.terr.length; k++) if ((N.terr[k].o === P.terr[k].o && N.terr[k].a > P.terr[k].a) || (P.terr[k].o < 0 && N.terr[k].o >= 0)) grew = true;
      if (grew) q(P.step === 'reinforce' ? 'place' : 'march');
    }
    if ((N.trades || 0) > (P.trades || 0)) q('trade');
    else if (me >= 0 && N.hands[me].length > P.hands[me].length) q('card');
    if ((N.out || []).length > (P.out || []).length) q('out');
    if (N.phase === 'over' && P.phase !== 'over') q('win');
    else if (mineNow && (P.turn !== me || (P.step === 'pick' && N.step !== 'pick'))) { q('turn'); try { if (!muted && navigator.vibrate) navigator.vibrate([90, 70, 90, 70, 160]); } catch (e) {} }
  }

  /* ---------- rede ---------- */
  function api(path, opt) {
    opt = opt || {};
    opt.headers = Object.assign({ apikey: CFG.key, Authorization: 'Bearer ' + CFG.key, 'Content-Type': 'application/json' }, opt.headers || {});
    opt.cache = 'no-store';
    return fetch(CFG.url + '/rest/v1/ludo_rooms' + path, opt);
  }
  function sigApi(path, opt) {
    opt = opt || {};
    opt.headers = Object.assign({ apikey: CFG.key, Authorization: 'Bearer ' + CFG.key, 'Content-Type': 'application/json' }, opt.headers || {});
    opt.cache = 'no-store';
    return fetch(CFG.url + '/rest/v1/ludo_signal' + path, opt);
  }
  var LSG = function (code) { return JSON.parse(localStorage.getItem('ludo_sig_' + code) || '[]'); };
  var Sig = LOCAL ? {
    head: async function (code) { var a = LSG(code); return a.length ? a[a.length - 1].id : 0; },
    send: async function (code, src, dst, kind, data) { var a = LSG(code); a.push({ id: (a.length ? a[a.length - 1].id : 0) + 1, src: src, dst: dst, kind: kind, data: data }); localStorage.setItem('ludo_sig_' + code, JSON.stringify(a.slice(-60))); },
    load: async function (code, since, me) { return LSG(code).filter(function (r) { return r.id > since && (r.dst === -1 || r.dst === me); }); }
  } : {
    head: async function (code) {
      var r = await sigApi('?code=eq.' + code + '&select=id&order=id.desc&limit=1');
      if (!r.ok) throw new Error('rede ' + r.status);
      var rows = await r.json(); return rows[0] ? rows[0].id : 0;
    },
    send: async function (code, src, dst, kind, data) {
      var r = await sigApi('', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ code: code, src: src, dst: dst, kind: kind, data: data }) });
      if (!r.ok) throw new Error('rede ' + r.status);
    },
    load: async function (code, since, me) {
      var r = await sigApi('?code=eq.' + code + '&id=gt.' + since + '&dst=in.(-1,' + me + ')&order=id.asc&select=id,src,dst,kind,data');
      if (!r.ok) throw new Error('rede ' + r.status);
      return r.json();
    }
  };
  var LS = function (code) { return JSON.parse(localStorage.getItem('ludo_room_' + code) || 'null'); };
  var Net = LOCAL ? {
    load: async function (code, since, fxSince) { var r = LS(code); return r && (r.version > since || (r.fxv || 0) > fxSince) ? r : null; },
    create: async function (code, state) { if (LS(code)) return false; localStorage.setItem('ludo_room_' + code, JSON.stringify({ version: 0, state: state, fxv: 0, fx: [] })); return true; },
    save: async function (code, state, v) { var r = LS(code); if (!r || r.version !== v) return false; r.version = v + 1; r.state = state; localStorage.setItem('ludo_room_' + code, JSON.stringify(r)); return true; },
    react: async function (code, seat, e) { var r = LS(code); if (!r) return; r.fxv = (r.fxv || 0) + 1; r.fx = (r.fx || []).concat([{ n: r.fxv, k: seat, e: e }]).slice(-8); localStorage.setItem('ludo_room_' + code, JSON.stringify(r)); }
  } : {
    load: async function (code, since, fxSince) {
      var r = await api('?code=eq.' + code + '&or=(version.gt.' + since + ',fxv.gt.' + fxSince + ')&select=version,state,fxv,fx');
      if (!r.ok) throw new Error('rede ' + r.status);
      var rows = await r.json(); return rows[0] || null;
    },
    create: async function (code, state) {
      var r = await api('', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ code: code, version: 0, state: state }) });
      if (r.status === 409) return false;
      if (!r.ok) throw new Error('rede ' + r.status);
      return true;
    },
    save: async function (code, state, v) {
      var r = await api('?code=eq.' + code + '&version=eq.' + v + '&select=version', {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ version: v + 1, state: state, updated_at: new Date().toISOString() })
      });
      if (!r.ok) throw new Error('rede ' + r.status);
      return (await r.json()).length === 1;
    },
    react: async function (code, seat, e) {
      var r = await fetch(CFG.url + '/rest/v1/rpc/ludo_react', { method: 'POST', cache: 'no-store',
        headers: { apikey: CFG.key, Authorization: 'Bearer ' + CFG.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_code: code, p_seat: seat, p_e: e }) });
      if (!r.ok) throw new Error('rede ' + r.status);
    }
  };

  /* ---------- estado ---------- */
  var S = null, V = -1, FXV = -1, CODE = null, busy = false, polling = false, offline = false;
  var TURN_MS = 90000, EMOJIS = ['😂', '💀', '🤡', '🖕', '🙏', '😡', '🔥'];
  var ui = { view: null, from: null, to: null, per: 1, amount: 1, info: null, lastChange: Date.now(), sheet: null, overSeen: false };
  ui.mode = store.get('dom_mode') === 'dono' ? 'dono' : 'cont';
  var $ = function (id) { return document.getElementById(id); };
  var view = $('view');
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function mySeat() { return S ? S.seats.findIndex(function (x) { return x && x.pid === ME; }) : -1; }
  function isHost() { return S && S.host === ME; }
  function myTurn() { return S && S.phase === 'play' && S.turn === mySeat(); }
  function seatName(k) { return S.seats[k] ? S.seats[k].name : ''; }
  function shareLink() { return location.origin + location.pathname + '?sala=' + CODE + (LOCAL ? '&local=1' : ''); }
  function setUrl(code) {
    var p = [];
    if (code) p.push('sala=' + code);
    if (LOCAL) p.push('local=1');
    if (SFX) p.push('eu=' + encodeURIComponent(SFX));
    try { history.replaceState(null, '', location.pathname + (p.length ? '?' + p.join('&') : '')); } catch (e) {}
  }

  var toastT;
  function toast(t) { var el = $('toast'); el.textContent = t; el.classList.add('show'); ui.toastAt = Date.now(); clearTimeout(toastT); toastT = setTimeout(function () { el.classList.remove('show'); }, 2600); }
  function netErr() { offline = true; toast('Sem conexão. Tentando de novo.'); }

  function onChange() {
    ui.lastChange = Date.now();
    try { soundDiff(ui.prev, S); eventDiff(ui.prev, S); logDiff(ui.prev, S); } catch (e) {}
    setTimeout(restartTimer, 0);
    if (S && ui.prev && S.turn !== ui.prev.turn && S.turn === mySeat()) ui.mineAt = Date.now();   // a vez acabou de chegar: ver terrTap
    ui.prev = S ? JSON.parse(JSON.stringify(S)) : null;
    fixSelection();
    if (S && S.phase !== 'over') ui.overSeen = false;
    render();
  }

  async function pull() {
    if (!CODE || polling) return;
    polling = true;
    try {
      var row = await Net.load(CODE, V, FXV);
      offline = false;
      if (row && row.version > V && !opt) { S = fromWire(row.state); V = row.version; onChange(); }   // com jogada minha no ar, o estado espera: se ela não valer, commitNow desfaz e busca de novo
      if (row && (row.fxv || 0) > FXV) {
        var seen = FXV, mine = mySeat();
        FXV = row.fxv || 0;
        (row.fx || []).forEach(function (x) {
          if (x.n <= seen) return;
          if (EMOJIS.indexOf(x.e) >= 0) { if (seen >= 0 && x.k !== mine) showFx(x.k, x.e); }
          else if (seen < 0 || x.k !== mine) chatAdd(x.k, x.e, seen < 0);
        });
      }
    } finally { polling = false; }
  }

  /* Gravada na sala, a montagem do mapa vai como fase 'pick'. Aba que ficou aberta com o código de antes da montagem só mexe em partida na fase 'play':
     assim ela fica parada (o jogo escolhe por ela) em vez de passar a vez do jeito antigo e acabar com a partida. Aqui dentro continua fase 'play', passo 'pick'. */
  function toWire(s) { if (s.phase !== 'play' || s.step !== 'pick') return s; var w = Object.assign({}, s); w.phase = 'pick'; return w; }
  function fromWire(s) { if (s && s.phase === 'pick') s.phase = 'play'; return s; }

  /* Aplica uma mudança no estado e grava. Toques seguidos entram em fila, nenhum se perde.
     Se alguém gravou antes, recarrega (e tenta de novo, se pedido). */
  var chain = Promise.resolve(), opt = null, optN = 0;   // opt: a jogada que já está na tela e ainda não voltou da gravação
  function commit(mut, tries, shown) {
    var p = chain.then(function () { return commitNow(mut, tries, shown); });
    chain = p.catch(function () {});
    return p;
  }
  /* A jogada mostrada na hora não valeu: volta o estado e tira da tela o que só ela deixou (linhas no registro, quadro da batalha, aviso, fim de partida). */
  function undoOpt() {
    var o = opt; opt = null;
    if (!o || S !== o.s) return;
    S = o.prev; ui.prev = JSON.parse(JSON.stringify(o.prev));
    var n = chat.log.length;
    chat.log = chat.log.filter(function (m) { return m.opt !== o.n; });
    if (chat.log.length !== n) chatList();
    var bp = document.querySelector('.battlepop');
    if (bp && o.s.battle && (!o.prev.battle || o.prev.battle.id !== o.s.battle.id)) bp.remove();
    if ((ui.toastAt || 0) >= o.at) { clearTimeout(toastT); $('toast').classList.remove('show'); }
    if (S.phase !== 'over') ui.overSeen = false;   // a tela de fim que abriu não valeu: a de verdade ainda vai abrir
  }
  /* shown: roda junto com a jogada aparecendo na tela, pra quem precisa mexer na seleção na mesma hora (e não quando a gravação volta). */
  async function commitNow(mut, tries, shown) {
    if (!S) return false;
    busy = true;
    var ok = false;
    try {
      for (var t = 0; t < (tries || 1); t++) {
        var s = JSON.parse(JSON.stringify(S));
        if (mut(s) === false) return false;
        var base = V, prev = S, saved = false;
        opt = { n: ++optN, s: s, prev: prev, at: Date.now() };
        try {
          S = s; onChange(); if (shown) shown();   // a jogada aparece na hora. A gravação vai em seguida; se alguém gravou antes, desfaz e mostra o que valeu
          saved = await Net.save(CODE, toWire(s), base);
        } finally { if (saved) opt = null; else undoOpt(); }
        if (saved) { offline = false; V = base + 1; ok = true; break; }
        polling = false; await pull();
      }
    } catch (e) { netErr(); }
    finally { busy = false; }
    if (ok && S && ui.view === 'game') objOnce();   // se esta jogada sorteou os objetivos, o meu aparece agora que ela valeu
    if (!ok && S) { fixSelection(); render(); }
    return ok;
  }

  /* ---------- zoeira ao vivo ---------- */
  function showFx(k, e) {
    if (EMOJIS.indexOf(e) < 0 || !S || !S.seats[k]) return;
    var box = $('fx'), big = document.createElement('div'), em = document.createElement('span'), who = document.createElement('span');
    big.className = 'fxbig'; big.style.left = (22 + Math.random() * 56) + '%'; big.style.top = (24 + Math.random() * 26) + '%';
    em.className = 'em'; em.textContent = e; who.className = 'who'; who.textContent = seatName(k); paint(who, k);
    big.appendChild(em); big.appendChild(who); box.appendChild(big);
    for (var i = 0; i < 10; i++) {
      var p = document.createElement('span'); p.className = 'fxp'; p.textContent = e;
      p.style.left = (4 + Math.random() * 88) + '%'; p.style.fontSize = (20 + Math.random() * 22) + 'px';
      p.style.animationDuration = (1.3 + Math.random() * 1) + 's'; p.style.animationDelay = (Math.random() * 0.35) + 's';
      box.appendChild(p); setTimeout(function (n) { n.remove(); }, 2800, p);
    }
    setTimeout(function () { big.remove(); }, 1900);
    if (SND.fx[e]) SND.fx[e]();
  }
  function sendFx(e) {
    var me = mySeat(), now = Date.now();
    if (me < 0 || !CODE || now - (ui.fxAt || 0) < 1200) return;
    ui.fxAt = now; audio(); showFx(me, e);
    Net.react(CODE, me, e).catch(function () {});
  }

  /* ---------- chat de texto: viaja no mesmo canal das reações ---------- */
  var chat = { log: [], unread: 0 };
  function chatAdd(k, text, quiet) {
    if (!S || !S.seats[k] || typeof text !== 'string') return;
    chat.log.push({ k: k, name: seatName(k), t: text.slice(0, 120) });
    if (chat.log.length > 150) chat.log.shift();
    chatList();
    if (ui.sheet === 'chat' || quiet || (ui.view === 'game' && wide())) return;
    if (k !== mySeat()) {
      chat.unread++; updChatBtn(); SND.msg();
      var b = document.createElement('div'), who = document.createElement('b'), tx = document.createElement('span');
      b.className = 'bubble'; who.textContent = seatName(k); paint(who, k); tx.textContent = text;
      b.appendChild(who); b.appendChild(tx); $('bubbles').appendChild(b);
      setTimeout(function () { b.remove(); }, 4200);
    }
  }
  /* O que acontece na partida entra na coluna do chat como linha do jogo, pra quem piscou não perder nada. */
  function logDiff(P, N) {
    if (!N || !N.log || N.phase === 'lobby') return;
    var had = P && P.log && P.phase !== 'lobby' && P.gid === N.gid ? P.logId : 0, n = Math.min(N.log.length, Math.max(0, N.logId - had));
    for (var i = n - 1; i >= 0; i--) chat.log.push({ sys: true, t: N.log[i], opt: opt && N === opt.s ? opt.n : 0 });   // linha de jogada ainda não gravada: sai se a jogada não valer
    while (chat.log.length > 150) chat.log.shift();
    if (n) chatList();
  }
  function updChatBtn() {
    var b = $('btnChat'); if (!b) return;
    b.innerHTML = '💬' + (chat.unread ? '<em>' + Math.min(chat.unread, 9) + '</em>' : '');
  }
  function wide() { return window.matchMedia && window.matchMedia('(min-width: 900px)').matches; }
  function chatList() { ['chatLog', 'sideLog'].forEach(chatFill); }
  function chatFill(id) {
    var box = $(id); if (!box) return;
    box.innerHTML = '';
    if (!chat.log.length) { var e = document.createElement('p'); e.className = 'hint'; e.textContent = 'Ninguém falou nada ainda. Começa a provocação.'; box.appendChild(e); }
    chat.log.forEach(function (m) {
      if (m.sys) { var sy = document.createElement('div'); sy.className = 'msg sys'; sy.textContent = m.t; box.appendChild(sy); return; }
      var row = document.createElement('div'), who = document.createElement('b'), tx = document.createElement('span');
      row.className = 'msg' + (m.k === mySeat() ? ' mine' : ''); who.textContent = m.name; paint(who, m.k); tx.textContent = m.t;
      row.appendChild(who); row.appendChild(tx); box.appendChild(row);
    });
    box.scrollTop = box.scrollHeight;
  }
  function chatSheet() {
    chat.unread = 0; updChatBtn();
    openSheet('chat', '<h2>Chat da mesa</h2><div class="chatlog" id="chatLog"></div>' +
      '<div class="row"><input id="chatIn" class="field grow" maxlength="80" autocomplete="off" enterkeyhint="send" placeholder="Fala aí"><button class="btn pri" data-act="say" data-in="chatIn">Enviar</button></div>' +
      '<button class="btn sm" data-act="close">Fechar</button>');
    chatList();
  }
  function chatSend(id) {
    var el = $(id || 'chatIn'), me = mySeat(), now = Date.now(); if (!el) return;
    if (me < 0) return toast('Só quem está na mesa manda mensagem.');
    var t = el.value.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!t || now - (ui.sayAt || 0) < 700) return;
    if (EMOJIS.indexOf(t) >= 0) t += ' ';
    ui.sayAt = now; el.value = ''; el.focus();
    chatAdd(me, t, true);
    Net.react(CODE, me, t).catch(function () { toast('Mensagem não enviada. Sem conexão.'); });
  }

  /* ---------- voz: o áudio vai direto de um celular pro outro (WebRTC) ----------
     O banco só carrega os recados pra eles se acharem: "cheguei", "me liga", oferta e resposta.
     Entre dois jogadores, quem tem o assento de número menor é quem liga. */
  var voice = { state: 'off', sid: null, stream: null, peers: {}, last: 0, polling: false };
  var ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
  window.__ludoVoice = function () { var o = {}; Object.keys(voice.peers).forEach(function (k) { o[k] = voice.peers[k].pc.connectionState; }); return { state: voice.state, peers: o }; };

  function gathered(pc) {
    return new Promise(function (res) {
      if (pc.iceGatheringState === 'complete') return res();
      var t = setTimeout(res, 2500);
      pc.addEventListener('icegatheringstatechange', function () { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
    });
  }
  function dropPeer(seat) {
    var p = voice.peers[seat]; if (!p) return;
    delete voice.peers[seat];
    try { p.pc.onconnectionstatechange = null; p.pc.close(); } catch (e) {}
    if (p.audio) p.audio.remove();
    updVoice();
  }
  function mkPeer(seat, rsid, tries) {
    var pc = new RTCPeerConnection(ICE), peer = { pc: pc, rsid: rsid, audio: null, tries: tries || 0, oid: null };
    voice.stream.getTracks().forEach(function (t) { pc.addTrack(t, voice.stream); });
    pc.ontrack = function (e) {
      if (!peer.audio) { peer.audio = document.createElement('audio'); peer.audio.autoplay = true; peer.audio.setAttribute('playsinline', ''); peer.audio.style.display = 'none'; document.body.appendChild(peer.audio); }
      peer.audio.srcObject = e.streams[0]; var pl = peer.audio.play(); if (pl && pl.catch) pl.catch(function () {});
    };
    pc.onconnectionstatechange = function () {
      updVoice();
      if (pc.connectionState === 'failed' && voice.peers[seat] === peer) {
        var me = mySeat();
        if (me < seat && peer.tries < 2) setTimeout(function () { if (voice.peers[seat] === peer && voice.state !== 'off') { dropPeer(seat); callPeer(seat, rsid, peer.tries + 1).catch(function () {}); } }, 2000);
        else if (peer.tries >= 2) toast('Não consegui conectar a voz com ' + seatName(seat) + '.');
      }
    };
    voice.peers[seat] = peer;
    return peer;
  }
  async function callPeer(seat, rsid, tries) {
    var peer = mkPeer(seat, rsid, tries), pc = peer.pc;
    peer.oid = Math.random().toString(36).slice(2, 9);
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    if (voice.peers[seat] !== peer) return;
    await Sig.send(CODE, mySeat(), seat, 'offer', { sid: voice.sid, to: rsid, oid: peer.oid, sdp: pc.localDescription.sdp });
  }
  async function onSignal(r) {
    var me = mySeat(), d = r.data || {}, p;
    if (r.src === me || me < 0) return;
    if (r.kind === 'bye') return dropPeer(r.src);
    if (r.kind === 'hello') {
      dropPeer(r.src);
      if (me < r.src) await callPeer(r.src, d.sid, 0);
      else await Sig.send(CODE, me, r.src, 'ack', { sid: voice.sid, to: d.sid });
      return;
    }
    if (d.to !== voice.sid) return;   // recado pra uma sessão antiga minha
    if (r.kind === 'ack') {
      p = voice.peers[r.src];
      if (p && p.rsid === d.sid && p.pc.connectionState !== 'failed') return;
      dropPeer(r.src); await callPeer(r.src, d.sid, 0);
    } else if (r.kind === 'offer') {
      dropPeer(r.src);
      var peer = mkPeer(r.src, d.sid, 0), pc = peer.pc;
      await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      if (voice.peers[r.src] !== peer) return;
      await Sig.send(CODE, me, r.src, 'answer', { sid: voice.sid, to: d.sid, oid: d.oid, sdp: pc.localDescription.sdp });
    } else if (r.kind === 'answer') {
      p = voice.peers[r.src];
      if (p && p.oid === d.oid && p.pc.signalingState === 'have-local-offer') await p.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp });
    }
  }
  async function voicePoll() {
    if (voice.state === 'off' || voice.polling || !CODE) return;
    voice.polling = true;
    try {
      var rows = await Sig.load(CODE, voice.last, mySeat());
      for (var i = 0; i < rows.length; i++) { voice.last = Math.max(voice.last, rows[i].id); try { await onSignal(rows[i]); } catch (e) {} }
    } catch (e) {} finally { voice.polling = false; }
  }
  function voiceOff() {
    if (voice.state === 'off') return;
    var me = mySeat(); if (CODE && me >= 0) Sig.send(CODE, me, -1, 'bye', { sid: voice.sid }).catch(function () {});
    Object.keys(voice.peers).forEach(function (k) { dropPeer(+k); });
    if (voice.stream) voice.stream.getTracks().forEach(function (t) { t.stop(); });
    voice.stream = null; voice.state = 'off'; updVoice();
  }
  async function voiceToggle() {
    var me = mySeat(); if (me < 0 || voice.busy) return;
    if (voice.state === 'off') {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.RTCPeerConnection) return toast('Este navegador não deixa usar o microfone aqui.');
      voice.busy = true;
      try { voice.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
      catch (e) { voice.busy = false; return toast('Microfone bloqueado. Libera a permissão no navegador e toca de novo.'); }
      voice.sid = Math.random().toString(36).slice(2, 10); voice.state = 'on';
      try { voice.last = await Sig.head(CODE); await Sig.send(CODE, me, -1, 'hello', { sid: voice.sid }); toast('Voz ligada. De fone fica sem eco.'); }
      catch (e) { toast('Sem conexão pra ligar a voz. Tenta de novo.'); voice.busy = false; return voiceOff(); }
      voice.busy = false;
    } else {
      var mute = voice.state === 'on';
      voice.stream.getAudioTracks().forEach(function (t) { t.enabled = !mute; });
      voice.state = mute ? 'muted' : 'on';
      toast(mute ? 'Seu microfone está mudo. Você continua ouvindo.' : 'Microfone aberto.');
    }
    updVoice();
  }
  function updVoice() {
    var b = $('btnVoice');
    if (b) { b.className = 'voice ' + voice.state; b.textContent = voice.state === 'muted' ? '🔇' : '🎙️'; b.setAttribute('aria-label', voice.state === 'off' ? 'Entrar na voz' : voice.state === 'on' ? 'Deixar meu microfone mudo' : 'Abrir meu microfone'); }
    if (ui.view === 'game' && S && S.terr) updPlayers();
  }
  function inVoice(k) {
    if (voice.state === 'off') return false;
    if (k === mySeat()) return true;
    return !!(voice.peers[k] && voice.peers[k].pc.connectionState === 'connected');
  }

  /* ---------- avisos grandes: sua vez, batalha, confete ---------- */
  function banner(t) {
    var el = document.createElement('div'); el.className = 'banner'; el.textContent = t;
    $('fx').appendChild(el); setTimeout(function () { el.remove(); }, 1300);
  }
  function confetti() {
    var box = $('fx'), set = ['🎉', '🏆', '⭐', '🎊', '🥳'];
    for (var i = 0; i < 36; i++) {
      var p = document.createElement('span'); p.className = 'fxp'; p.textContent = set[i % set.length];
      p.style.left = (2 + Math.random() * 94) + '%'; p.style.fontSize = (18 + Math.random() * 24) + 'px';
      p.style.animationDuration = (1.6 + Math.random() * 1.6) + 's'; p.style.animationDelay = (Math.random() * 0.9) + 's';
      box.appendChild(p); setTimeout(function (n) { n.remove(); }, 4300, p);
    }
  }
  var PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function pips(v) { var h = ''; for (var i = 0; i < 9; i++) h += '<u' + (PIPS[v].indexOf(i) >= 0 ? ' class="p"' : '') + '></u>'; return h; }
  /* Batalha na tela de todo mundo: quem contra quem, os dados lado a lado e quanto cada um perdeu. */
  /* A batalha em três tempos: os dados rolam, param um por um, e só então aparece quem perdeu cada comparação. */
  function battlePop(N) {
    var b = N.battle, old = document.querySelector('.battlepop'); if (old) old.remove();
    var el = document.createElement('div'); el.className = 'battlepop';
    var row = function (dice, other, color, atk) {
      var h = '';
      for (var i = 0; i < 3; i++) {
        if (dice[i] === undefined) { h += '<span></span>'; continue; }
        var lost = other[i] !== undefined && (atk ? dice[i] <= other[i] : dice[i] < other[i]);
        h += '<span class="mini rolling' + (color === COLORS[4] ? ' dk' : '') + (lost ? ' lost' : (other[i] !== undefined ? ' won' : '')) + '" data-v="' + dice[i] + '" style="background:' + color + '">' + pips(1 + Math.floor(Math.random() * 6)) + '</span>';
      }
      return h;
    };
    el.innerHTML = '<div class="bp-h"><b class="a"></b><span>⚔️</span><b class="d"></b></div><div class="bp-t"></div>' +
      '<div class="bp-d"><em>ataque</em>' + row(b.ad, b.dd, COLORS[b.k], true) + '<em>defesa</em>' + row(b.dd, b.ad, COLORS[b.d], false) + '</div><div class="bp-r"></div>';
    var an = N.seats[b.k] ? N.seats[b.k].name : '', dn = N.seats[b.d] ? N.seats[b.d].name : '';
    el.querySelector('.a').textContent = an; paint(el.querySelector('.a'), b.k);
    el.querySelector('.d').textContent = dn; paint(el.querySelector('.d'), b.d);
    el.querySelector('.bp-t').textContent = E.T[b.from].n + ' contra ' + E.T[b.to].n + (b.n > 1 ? ' · ' + b.n + ' rodadas, aqui a última' : '');
    el.querySelector('.bp-r').textContent = b.took ? an + ' TOMOU ' + E.T[b.to].n.toUpperCase() + '!' : an + ' perdeu ' + b.la + ' · ' + dn + ' perdeu ' + b.ld;
    if (b.took) el.classList.add('took');
    // aparece em cima do mapa, do lado oposto ao da briga, sem tampar o painel de comandos
    var host = document.querySelector('.boardwrap') || $('fx');
    el.style.left = (GEO[b.from].x + GEO[b.to].x) / 2 < MAPW / 2 ? '72%' : '28%';
    host.appendChild(el);
    var dice = [].slice.call(el.querySelectorAll('.mini'));
    var spin = setInterval(function () {   // enquanto rola, cada dado fica trocando de face
      dice.forEach(function (d) { if (d.classList.contains('rolling')) d.innerHTML = pips(1 + Math.floor(Math.random() * 6)); });
    }, 75);
    dice.forEach(function (d, i) {         // os dados param um depois do outro, com uma batida
      setTimeout(function () { d.innerHTML = pips(+d.dataset.v); d.classList.remove('rolling'); d.classList.add('landed'); SND.tick(); }, 360 + i * 70);
    });
    var done = 360 + dice.length * 70 + 90;
    setTimeout(function () { clearInterval(spin); el.classList.add('judged'); }, done);   // agora sim: quem perdeu apaga e o resultado aparece
    setTimeout(function () { el.remove(); }, done + 1500);
    return done;
  }
  /* Regras que só o modo Rápido tem, lidas do engine: largada (teto de conquistas na rodada 2) e vitória só a partir de certa rodada. */
  function openLeft(st) { return E.openLeft ? E.openLeft(st) : Infinity; }
  function winFrom(st) { return (E.cfg(st).winFrom || 1); }
  function winLocked(st, k) {   // objetivo cumprido cedo demais: ainda não vale a vitória
    return !!st && st.phase === 'play' && k >= 0 && !!st.obj && !!st.obj[k] && (st.round || 1) < winFrom(st) && !!E.objDone && E.objDone(st, k);
  }
  var SEATS = E.NS || 6;
  var PICKHINT = ['O jogo divide os territórios e a partida já começa no reforço. É o começo mais rápido.',
    'O mapa começa vazio e cada um escolhe um território por vez, até fechar. Quem joga por último escolhe primeiro. O objetivo secreto só sai depois.'];
  function picking(st) { return !!st && st.phase === 'play' && st.step === 'pick'; }
  function eventDiff(P, N) {
    if (!P || !N || !P.terr || !N.terr || N.phase === 'lobby' || P.phase === 'lobby') return;
    var me = N.seats.findIndex(function (x) { return x && x.pid === ME; });
    if (N.battle && (!P.battle || P.battle.id !== N.battle.id)) battlePop(N);
    if (me >= 0 && (N.trades || 0) === (P.trades || 0) && N.hands[me].length > P.hands[me].length) {
      var cid = N.hands[me][N.hands[me].length - 1], c = E.CARDS[E.cardSym(cid)], ct = E.cardTerr(cid);
      toast('Você ganhou uma carta: ' + c.e + ' ' + c.n + (ct >= 0 ? ' · ' + E.T[ct].s : ''));
    }
    var no = (N.out || []).length, po = (P.out || []).length;
    if (no > po) { var o = N.out[no - 1]; if (o.k === me) banner('VOCÊ CAIU'); else toast(N.seats[o.k].name + ' foi varrido do mapa.'); }
    if (N.phase === 'play' && N.turn === me && (P.turn !== me || picking(P)) && !picking(N)) setTimeout(function () { banner('SUA VEZ'); }, 300);
    if (picking(P) && N.phase === 'play' && !picking(N)) toast('Mapa fechado! Agora cada um vê o seu objetivo.');
    else if (picking(N) && N.turn === me && P.turn !== me) toast('Sua vez de escolher um território.');
    else if (N.phase === 'play' && N.turn === me && P.turn !== me && E.canTrade(N, me)) setTimeout(function () { if (S && myTurn() && E.canTrade(S, mySeat())) toast('Você tem um trio de cartas: vale +' + E.tradeValue(S) + ' tropas. Clique em Trocar.'); }, 1700);   // na montagem a faixa grande cansaria: são muitas vezes seguidas
    if (me >= 0 && N.phase === 'play' && N.obj && P.obj && N.obj[me] && P.obj[me]) {   // avisos que só o dono do objetivo vê
      if (N.obj[me].t === 'kill' && P.obj[me].t === 'kill' && N.obj[me].k !== P.obj[me].k && N.seats[N.obj[me].k]) toast('Seu alvo mudou. Agora é ' + N.seats[N.obj[me].k].name + '.');
      else if (winLocked(N, me) && !winLocked(P, me)) toast('Objetivo cumprido! A vitória só vale a partir da rodada ' + winFrom(N) + '. Segure até lá.');
    }
  }

  /* ---------- relógio de vez: um minuto e meio parado e o jogo passa a vez ---------- */
  function restartTimer() {
    var t = $('timer'); if (!t) return;
    var on = S && S.phase === 'play';
    t.hidden = !on;
    if (on) { t.style.setProperty('--tc', COLORS[S.turn]); t.innerHTML = '<i></i>'; }
  }
  function timerTick() {
    if (!S || S.phase !== 'play' || ui.view !== 'game' || busy) return;
    var me = mySeat(), el = Date.now() - ui.lastChange;
    if (me < 0) return;
    var left = Math.ceil((TURN_MS - el) / 1000), tm = $('timer');
    if (tm) { tm.dataset.left = left <= 20 && left >= 0 ? left + ' s' : ''; tm.classList.toggle('hurry', left <= 20); }
    if (S.turn === me) {
      if (S.away && S.away[me] && !document.hidden && !ui.backAt && Date.now() - (ui.seenAt || 0) < 15000) {   // eu estava marcado como ausente e voltei: aviso a mesa e ganho o tempo cheio
        ui.backAt = Date.now(); setTimeout(function () { ui.backAt = 0; }, 5000);
        commit(function (s) { if (s.phase !== 'play' || s.turn !== me || !s.away || !s.away[me]) return false; s.away[me] = 0; });
        return;
      }
      if (el > TURN_MS - 5500 && el <= TURN_MS) SND.tick();
      if (el <= TURN_MS) return;
      ui.lastChange = Date.now() - TURN_MS + 6000;
      var wasPick = picking(S);
      commit(function (s) { if (s.phase !== 'play' || s.turn !== me) return false; E.timeout(s, Math.random); }).then(function (ok) { if (ok) toast(wasPick ? 'Seu tempo acabou. O jogo escolheu um território por você.' : 'Seu tempo acabou. O jogo passou a sua vez.'); });
      return;
    }
    // quem está na vez sumiu: depois de uma folga, outro jogador passa a vez por ele (um de cada vez, pela ordem da mesa)
    // quem já perdeu a vez por tempo é tratado como ausente: a mesa espera só 15 segundos por ele
    var act = E.active(S), rank = (act.indexOf(me) - act.indexOf(S.turn) + act.length) % act.length, lim = S.away && S.away[S.turn] ? 15000 : TURN_MS;
    if (el > lim + 4000 + rank * 2500) {
      var t0 = S.turn, n0 = S.turns + (S.picks || 0);   // na montagem a vez roda sem fechar turno: conta as escolhas também
      ui.lastChange = Date.now() - TURN_MS; // se não der certo, tenta de novo depois de outra folga
      commit(function (s) { if (s.phase !== 'play' || s.turn !== t0 || s.turns + (s.picks || 0) !== n0) return false; E.timeout(s, Math.random); });
    }
  }

  /* ---------- seleção: o que está marcado no mapa só vale enquanto fizer sentido ---------- */
  function fixSelection() {
    var me = mySeat();
    if (!S || S.phase !== 'play' || S.turn !== me) { ui.from = null; ui.to = null; ui.pkey = null; return; }
    if (S.step !== ui.stepWas) { ui.from = null; ui.to = null; ui.stepWas = S.step; ui.guardAt = Date.now(); }
    if (ui.turnWas !== S.turns) { ui.turnWas = S.turns; ui.per = 1; }
    if (S.step === 'reinforce') { ui.from = null; ui.to = null; }
    else if (S.step === 'attack') {
      if (S.pending) {
        var key = S.bid + ':' + S.pending.from + ':' + S.pending.to;
        if (ui.pkey !== key) { ui.pkey = key; ui.amount = S.pending.max; ui.guardAt = Date.now(); }
        ui.from = S.pending.from; ui.to = S.pending.to;
      } else {
        ui.pkey = null;
        if (ui.from !== null && (S.terr[ui.from].o !== me || S.terr[ui.from].a < 2)) { ui.from = null; ui.to = null; }
        if (ui.to !== null && (ui.from === null || !E.canAttack(S, ui.from, ui.to))) ui.to = null;
      }
    } else if (S.step === 'move') {
      if (ui.from !== null && E.movable(S, ui.from) < 1) { ui.from = null; ui.to = null; }
      if (ui.to !== null && !E.canFortify(S, ui.from, ui.to)) ui.to = null;
      if (ui.from !== null && ui.to !== null) ui.amount = Math.max(1, Math.min(ui.amount || 1, E.movable(S, ui.from)));
    }
  }

  /* ---------- mapa-múndi ----------
     O desenho vem de world.js: cada território é um conjunto de países reais, em projeção de Mercator.
     Dois jeitos de pintar: por continente, como num tabuleiro (a ficha mostra o dono), ou por dono.
     São dois desenhos empilhados: o de baixo (mar, água rasa, sombra e contorno da costa) nunca muda e fica numa camada só dele;
     o de cima tem só o que muda (territórios, fichas, seta), então animação nenhuma manda redesenhar o mar. */
  var WORLD = E.WORLD, MAPW = WORLD.w, MAPH = WORLD.h, GEO = WORLD.terr, tEl = {}, lbEl = {}, shownO = {}, shownA = {};
  /* Cada território ganha um tom do continente diferente dos vizinhos, como em atlas: assim a divisão aparece sem depender só da linha. */
  var SHADE = (function () {
    var steps = [0, 0.15, -0.10, 0.07, -0.17], out = [];   // variação pequena: o território muda de tom, mas o continente continua com cara de uma cor só
    E.T.forEach(function (t, i) {
      var used = {}; E.ADJ[i].forEach(function (j) { if (j < i && E.T[j].r === t.r) used[out[j]] = 1; });
      var k = 0; while (used[steps[k]] && k < steps.length - 1) k++;
      out.push(steps[k]);
    });
    return out;
  })();
  function tint(hex, t) {   // t > 0 clareia, t < 0 escurece. Cor quase branca não tem pra onde clarear, então só escurece.
    var n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255];
    if (c[0] + c[1] + c[2] > 700) t = -Math.abs(t) * 0.7 - (t === 0 ? 0 : 0.02);
    var to = t > 0 ? 255 : 60, a = Math.abs(t);
    return 'rgb(' + c.map(function (v) { return Math.round(v + (to - v) * a); }).join(',') + ')';
  }
  var VB = [-12, -6, MAPW + 24, MAPH + 20], VBOX = 'viewBox="' + VB.join(' ') + '" preserveAspectRatio="xMidYMax meet"';   // sobrou altura? o mapa encosta embaixo e o Ártico aparece inteiro

  /* Contorno arredondado. O dado é polígono de ponto em ponto (1:110m, serrilhado). Aqui cada quina vira uma curva de raio curto:
     onde os trechos são curtos dá uma B-spline, onde são longos (fronteira em linha reta) a reta continua reta.
     Ponto de encontro (três territórios, ou fronteira chegando na costa) fica preso no lugar, pra fronteira sair idêntica
     dos dois lados. De quebra separa, por território, o trecho que é costa (g.coast, e g.shoal sem curva e com menos pontos,
     pra faixa de água rasa) e junta a fronteira entre continentes (RIFT), que é desenhada mais grossa. */
  var RIFT = '';
  (function smoothWorld() {
    var R = 3.2, own = {}, key = function (p) { return p[0] + '_' + p[1]; }, f = function (v) { return String(Math.round(v * 10) / 10); };
    var rawPath = function (pts, close) {   // traçado simples pra água rasa: pula ponto a menos de 2,5 do anterior
      var s = '', lx = 1e9, ly = 1e9, n = pts.length;
      pts.forEach(function (p, i) { if (i && i < n - 1 && Math.abs(p[0] - lx) + Math.abs(p[1] - ly) < 2.5) return; s += (s ? 'L' : 'M') + Math.round(p[0]) + ' ' + Math.round(p[1]); lx = p[0]; ly = p[1]; });
      return s + (close ? 'Z' : '');
    };
    var rings = GEO.map(function (g, n) {
      if (/[^MLZ0-9 .\-]/.test(g.d)) return null;   // já veio com curva do gerador: não mexe
      return g.d.split('Z').filter(Boolean).map(function (s) {
        var pts = s.slice(1).split('L').map(function (p) { p = p.split(' '); return [+p[0], +p[1]]; });
        pts.forEach(function (p) { var k = key(p); (own[k] = own[k] || {})[n] = 1; });
        return pts;
      });
    });
    var extra = function (a, b) { for (var k in a) if (!b[k]) return true; return false; };
    var toward = function (p, q) { var dx = q[0] - p[0], dy = q[1] - p[1], t = Math.min(0.5, R / (Math.sqrt(dx * dx + dy * dy) || 1)); return f(p[0] + dx * t) + ' ' + f(p[1] + dy * t); };
    var other = function (n, a, b) { var m = -1, c = 0; for (var k in a) if (+k !== n && (!b || b[k])) { m = +k; c++; } return c ? m : -1; };
    rings.forEach(function (rs, n) {
      var d = '', COAST = '', COASTRAW = '';
      if (!rs) { GEO[n].coast = GEO[n].shoal = GEO[n].d; return; }
      rs.forEach(function (pts) {
        var N = pts.length, pin = [], start = -1, i, j, k, ring = '';
        for (i = 0; i < N; i++) {
          var o = own[key(pts[i])];
          pin[i] = extra(o, own[key(pts[(i + N - 1) % N])]) || extra(o, own[key(pts[(i + 1) % N])]);
          if (pin[i] && start < 0) start = i;
        }
        var s0 = start < 0 ? 0 : start, P = pts[s0], last, arc = '', arcRaw = [], mid = -1, from = s0;
        if (start < 0) { last = toward(P, pts[N - 1]); ring = 'M' + last; } else { last = f(P[0]) + ' ' + f(P[1]); ring = 'M' + last; arc = ring; arcRaw = [P]; }
        for (k = start < 0 ? 0 : 1; k <= (start < 0 ? N - 1 : N); k++) {
          j = (s0 + k) % N; P = pts[j];
          var seg;
          if (pin[j]) { last = f(P[0]) + ' ' + f(P[1]); seg = 'L' + last; }
          else {
            var a = toward(P, pts[(j + N - 1) % N]), b = toward(P, pts[(j + 1) % N]);
            seg = (a !== last ? 'L' + a : '') + 'Q' + f(P[0]) + ' ' + f(P[1]) + ' ' + b; last = b;
            if (mid < 0) mid = j;
          }
          if (k < N || !pin[j]) ring += seg;
          if (start >= 0) {
            arc += seg; arcRaw.push(P);
            if (pin[j]) {   // fechou um trecho entre dois pontos presos: é costa ou é fronteira? com quem?
              var m = mid >= 0 ? other(n, own[key(pts[mid])]) : other(n, own[key(pts[from])], own[key(P)]);
              if (m < 0) { COAST += arc; COASTRAW += rawPath(arcRaw); }
              else if (m > n && GEO[m].r !== GEO[n].r) RIFT += arc;
              arc = 'M' + last; arcRaw = [P]; mid = -1; from = j;
            }
          }
        }
        ring += 'Z';
        if (start < 0) { COAST += ring; COASTRAW += rawPath(pts, true); }   // ilha ou continente sem vizinho: tudo costa
        d += ring;
      });
      GEO[n].ds = d; GEO[n].coast = COAST; GEO[n].shoal = COASTRAW;
    });
  })();

  /* Camada de baixo: mar, água rasa, sombra e contorno da costa. Desenhada uma vez. */
  function seaSVG() {
    var h = '<defs>', shoal = '', shore = '';
    GEO.forEach(function (g, n) {
      h += '<path id="tp' + n + '" d="' + (g.ds || g.d) + '"/>';
      if (g.coast) { shoal += '<path d="' + g.shoal + '"/>'; shore += '<path d="' + g.coast + '"/>'; }   // um traçado por território: desenha bem mais rápido que um só do mundo inteiro
    });
    h += '<g id="tpAll" fill-rule="evenodd">' + GEO.map(function (g, n) { return '<use href="#tp' + n + '"/>'; }).join('') + '</g><g id="shoal">' + shoal + '</g></defs>';
    // linha do Equador e os dois trópicos, bem de leve, e a rosa dos ventos no Índico
    [[305.5, 't'], [372.5, 'eq'], [439.5, 't']].forEach(function (p) { h += '<line class="grat ' + p[1] + '" x1="-2000" y1="' + p[0] + '" x2="3000" y2="' + p[0] + '"/>'; });
    h += '<use class="shoal s1" href="#shoal"/><use class="shoal s2" href="#shoal"/>' +
      '<g class="rose" transform="translate(684 500)"><circle r="17"/><path class="r2" d="M0 -15L3.2 -3.2L15 0L3.2 3.2L0 15L-3.2 3.2L-15 0L-3.2 -3.2Z" transform="rotate(45)"/><path class="r1" d="M0 -27L4.6 -4.6L27 0L4.6 4.6L0 27L-4.6 4.6L-27 0L-4.6 -4.6Z"/><text y="-31">N</text></g>';
    WORLD.links.forEach(function (l) { h += '<path class="route" d="' + routeD(l) + '"/>'; });
    return h + '<use class="land" href="#tpAll" transform="translate(0 4.5)"/><use class="coast" href="#tpAll"/><g class="shore">' + shore + '</g>';
  }
  /* Rota pelo mar. A que liga pelas bordas (Bering) sai por um lado e entra pelo outro. */
  function routeD(l) {
    var p = GEO[l[0]], q = GEO[l[1]];
    if (l[2]) { var a = p.x < q.x ? p : q, b = p.x < q.x ? q : p; return 'M' + a.x + ' ' + a.y + 'L-2000 ' + a.y + 'M' + b.x + ' ' + b.y + 'L3000 ' + b.y; }
    var mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2 - Math.min(26, Math.abs(p.x - q.x) * 0.2 + 5);
    return 'M' + p.x + ' ' + p.y + 'Q' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + q.x + ' ' + q.y;
  }
  /* Onde escrever o nome de cada território: embaixo da ficha se couber, senão em cima, à direita ou à esquerda.
     Se não couber em lugar nenhum sem trombar em ficha ou em outro nome (Europa, Oriente Médio), o nome só aparece com zoom. */
  var NAMEF = 9.6;
  function layoutNames() {
    var boxes = [[-12, MAPH - 158, 268, MAPH + 8], [MAPW - 190, -6, MAPW + 12, 44]], out = [];   // legenda e botões do canto
    GEO.forEach(function (g) { boxes.push([g.x - 12.5, g.y - 12.5, g.x + 12.5, g.y + 14]); });
    var hit = function (r) { return boxes.some(function (b) { return r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1]; }); };
    var crowd = function (i) { return GEO.filter(function (g) { return Math.hypot(g.x - GEO[i].x, g.y - GEO[i].y) < 60; }).length; };
    GEO.map(function (g, i) { return i; }).sort(function (a, b) { return crowd(a) - crowd(b); }).forEach(function (i) {
      var g = GEO[i], w = E.T[i].s.length * NAMEF * 0.56 + 3, h = NAMEF + 1.5;
      var c = [[g.x - w / 2, g.y + 14.5], [g.x - w / 2, g.y - 13 - h], [g.x + 14, g.y - h / 2], [g.x - 14 - w, g.y - h / 2]], pick = null;
      for (var k = 0; k < c.length && !pick; k++) {
        var r = [c[k][0], c[k][1], c[k][0] + w, c[k][1] + h];
        if (r[0] > 2 && r[2] < MAPW - 2 && r[1] > 2 && r[3] < MAPH - 2 && !hit(r)) pick = r;
      }
      if (pick) boxes.push(pick);
      var q = pick || [c[0][0], c[0][1], c[0][0] + w, c[0][1] + h];
      out[i] = { x: (q[0] + q[2]) / 2, y: q[3] - 2.4, far: !pick };
    });
    return out;
  }
  /* Camada de cima: o que muda durante a partida. */
  function mapSVG() {
    var h = '<defs><marker id="ah" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3.4" markerHeight="3.4" orient="auto"><path class="ahp" d="M1.2 1.2L9 5L1.2 8.8L3 5Z"/></marker>';
    GEO.forEach(function (g, n) { h += '<clipPath id="cp' + n + '"><use href="#tp' + n + '" clip-rule="evenodd"/></clipPath>'; });
    h += '</defs>';
    GEO.forEach(function (g, n) {
      h += '<g class="t" data-t="' + n + '"><use class="fillp" href="#tp' + n + '" fill-rule="evenodd"/><use class="band" href="#tp' + n + '" clip-path="url(#cp' + n + ')"/><use class="edge" href="#tp' + n + '"/></g>';
    });
    h += '<path class="rift" d="' + RIFT + '"/>';
    WORLD.links.forEach(function (l) { h += '<path class="bridge" data-a="' + l[0] + '" data-b="' + l[1] + '"' + (l[2] ? ' data-w="1"' : '') + ' d="' + routeD(l) + '"/>'; });   // só aparece acesa, quando o território de saída está marcado
    h += '<g id="spokes"></g><line id="arrowbg" class="arrow bg" visibility="hidden"/><line id="arrow" class="arrow" marker-end="url(#ah)" visibility="hidden"/>';
    var NP = layoutNames();
    GEO.forEach(function (g, n) {   // nome do território escrito no mapa
      h += '<text class="tn' + (NP[n].far ? ' far' : '') + '" data-t="' + n + '" x="' + NP[n].x.toFixed(1) + '" y="' + NP[n].y.toFixed(1) + '">' + E.T[n].s + '</text>';
      if (E.T[n].cap) h += '<text class="tn city far" x="' + (g.x + 19) + '" y="' + (g.y - 9).toFixed(1) + '">' + E.T[n].cap + '</text>';
    });
    GEO.forEach(function (g, n) {   // ficha com o número de tropas, numa camada por cima
      h += '<g class="lb" data-t="' + n + '"><circle class="hit" cx="' + g.x + '" cy="' + g.y + '" r="14"/><circle class="bsh" cx="' + g.x + '" cy="' + (g.y + 2.4).toFixed(1) + '" r="10.5"/><circle class="badge" cx="' + g.x + '" cy="' + g.y + '" r="10.5"/><text class="num" x="' + g.x + '" y="' + (g.y + 4.4).toFixed(1) + '"></text>' +
        (E.T[n].cap ? '<text class="capstar" x="' + (g.x + 10.5) + '" y="' + (g.y - 5.5).toFixed(1) + '">★</text>' : '') + '</g>';
    });
    return h;
  }
  /* Legenda dos continentes: um cartão no canto do tabuleiro, por cima do Pacífico Sul. A coluna "seus" é preenchida em updMap. */
  function legendHTML() {
    var h = '<div class="mlegend"><div class="mlh"><b>Continente</b><span>seus</span><span>bônus</span></div>';
    Object.keys(E.REGIONS).forEach(function (r) {
      var R = E.REGIONS[r];
      h += '<div><i style="background:' + R.color + '"></i><span>' + R.n + '</span><small class="mlp" data-r="' + r + '"></small><em>+' + R.bonus + '</em></div>';
    });
    return h + '</div>';
  }

  /* ---------- câmera do mapa: a roda do mouse aproxima onde o cursor está, arrastar move, duplo clique volta ---------- */
  var cam = { x: VB[0], y: VB[1], k: 1 }, drag = null;
  function applyCam() {
    var svg = $('board'); if (!svg) return;
    var fw = VB[2], fh = VB[3], w = fw / cam.k, h = fh / cam.k, top = cam.k > 1.01 ? -92 : VB[1];   // de perto dá pra subir até a ponta da Groenlândia
    cam.x = Math.max(VB[0], Math.min(VB[0] + fw - w, cam.x)); cam.y = Math.max(top, Math.min(VB[1] + fh - h, cam.y));
    var vb = cam.x.toFixed(2) + ' ' + cam.y.toFixed(2) + ' ' + w.toFixed(2) + ' ' + h.toFixed(2), sea = $('sea');
    svg.setAttribute('viewBox', vb); if (sea) sea.setAttribute('viewBox', vb);   // os dois desenhos andam juntos
    svg.classList.toggle('zoomed', cam.k > 1.01);
    var z = $('btnZoomOut'); if (z) z.hidden = cam.k <= 1.01;
  }
  function svgPoint(svg, cx, cy) { var p = svg.createSVGPoint(); p.x = cx; p.y = cy; return p.matrixTransform(svg.getScreenCTM().inverse()); }
  function zoomAt(cx, cy, factor) {
    var svg = $('board'); if (!svg) return;
    var p = svgPoint(svg, cx, cy), k = Math.max(1, Math.min(5, cam.k * factor));
    cam.x = p.x - (p.x - cam.x) * (cam.k / k); cam.y = p.y - (p.y - cam.y) * (cam.k / k); cam.k = k;
    applyCam();
  }

  /* ---------- telas ---------- */
  function render() {
    var chip = $('btnRoom');
    chip.hidden = !CODE; chip.textContent = CODE || '';
    $('btnMute').textContent = muted ? '🔇' : '🔊';
    if (!CODE) return renderHome();
    if (!S) { ui.view = 'load'; view.innerHTML = '<section class="stack home"><div class="card"><strong>Entrando na sala ' + esc(CODE) + '…</strong></div></section>'; return; }
    if (S.phase === 'lobby') return renderLobby();
    renderGame();
  }

  function keepInput(build) {
    var old = $('nameIn'), val = old ? old.value : (store.get('ludo_name') || ''), had = old && document.activeElement === old;
    build();
    var n = $('nameIn'); if (n) { n.value = val; if (had) n.focus(); }
  }

  function renderHome() {
    if (ui.view === 'home') return;
    ui.view = 'home';
    view.innerHTML = '<section class="stack home">' +
      '<p class="hero">Conquiste o <em>mapa</em>. Perca os amigos.</p>' +
      '<p class="sub">Tropas, dado e um objetivo secreto pra cada um. Feito pra jogar no computador.</p>' +
      '<div class="card stack"><label class="label" for="nameIn">Seu nome</label>' +
      '<input id="nameIn" class="field" maxlength="12" autocomplete="off" placeholder="Como te chamam na mesa">' +
      '<button class="btn pri" data-act="create">Criar sala</button></div>' +
      '<div class="card stack"><label class="label" for="codeIn">Já tem um código?</label><div class="row">' +
      '<input id="codeIn" class="field grow" maxlength="4" autocomplete="off" autocapitalize="characters" placeholder="ABCD">' +
      '<button class="btn dark" data-act="enter">Entrar</button></div></div>' +
      '<a class="btn sm" href="../">Jogar Ludo Treta</a></section>';
    $('nameIn').value = store.get('ludo_name') || '';
  }

  function renderLobby() {
    ui.view = 'lobby'; closeSheetIf('over');
    var me = mySeat(), n = E.active(S).length, hostSeat = S.seats.find(function (x) { return x && x.pid === S.host; });
    var mode = E.MODES[S.opts && S.opts.mode] ? S.opts.mode : 'rapida', M = E.MODES[mode], pick = !!(S.opts && S.opts.pick);
    var wa = 'https://wa.me/?text=' + encodeURIComponent('Bora jogar Domínio Treta? Abre no computador e entra na minha sala: ' + shareLink());
    var h = '<section class="stack home lobby"><div class="card stack"><span class="label">Sala</span><div class="code">' + esc(CODE) + '</div>' +
      '<p class="hint">Mande o link pra galera. Quem abrir já cai nesta sala.</p>' +
      '<div class="row"><button class="btn pri grow" data-act="copy">Copiar link</button><a class="btn grow" target="_blank" rel="noopener" href="' + esc(wa) + '">WhatsApp</a></div></div>' +
      '<div class="card stack"><span class="label">Jogadores ' + n + '/' + SEATS + '</span><div class="seats">';
    for (var k = 0; k < SEATS; k++) { var x = S.seats[k];
      h += x ? '<div class="seat"><span class="dot" style="background:' + COLORS[k] + '"></span><span class="nm">' + esc(x.name) + '</span>' + (S.wins && S.wins[k] ? ' <span class="wins">🏆 ' + S.wins[k] + '</span>' : '') + '<small>' + (x.pid === ME ? 'você' : '') + (x.pid === S.host ? (x.pid === ME ? ' · ' : '') + 'anfitrião' : '') + '</small></div>'
             : '<div class="seat free"><span class="dot" style="background:' + COLORS[k] + ';opacity:.4"></span>vaga livre</div>';
    }
    h += '</div>';
    if (me < 0 && n < SEATS) h += '<input id="nameIn" class="field" maxlength="12" autocomplete="off" placeholder="Seu nome"><button class="btn pri" data-act="join">Entrar na sala</button>';
    else if (me < 0) h += '<p class="hint">A sala lotou. Peça pra alguém abrir outra.</p>';
    if (me >= 0 && isHost()) {
      h += '<span class="label">Tipo de partida</span><div class="seg">' + Object.keys(E.MODES).map(function (m) {
        return '<button data-act="modo" data-v="' + m + '" aria-pressed="' + (m === mode) + '">' + E.MODES[m].n + '</button>'; }).join('') + '</div>' +
        '<p class="hint">' + M.hint + '</p>' +
        '<span class="label">Territórios no começo</span><div class="seg">' +
        '<button data-act="montagem" data-v="1" aria-pressed="' + pick + '">A gente escolhe</button><button data-act="montagem" data-v="0" aria-pressed="' + !pick + '">Sorteio</button></div>' +
        '<p class="hint">' + PICKHINT[pick ? 1 : 0] + '</p>' +
        '<button class="btn pri" data-act="start"' + (n < 2 ? ' disabled' : '') + '>' + (n < 2 ? 'Esperando mais alguém entrar' : 'Começar partida') + '</button>';
    } else if (me >= 0) h += '<p class="hint"><b>Partida ' + M.n + '.</b> ' + M.hint + '</p><p class="hint"><b>Territórios:</b> ' + PICKHINT[pick ? 1 : 0] + '</p><p class="hint">Esperando ' + esc(hostSeat ? hostSeat.name : 'o anfitrião') + ' começar a partida.</p>';
    h += '<button class="btn sm" data-act="leave">Sair da sala</button></div></section>';
    keepInput(function () { view.innerHTML = h; });
  }

  function renderGame() {
    if (ui.view !== 'game') {
      ui.view = 'game'; tEl = {}; lbEl = {}; shownO = {}; shownA = {};
      view.innerHTML = '<section class="game"><div class="boardwrap"><svg id="sea" class="map" ' + VBOX + ' aria-hidden="true">' + seaSVG() + '</svg><svg id="board" class="map" ' + VBOX + ' role="img" aria-label="Mapa-múndi">' + mapSVG() + '</svg>' + legendHTML() +
        '<div class="maptools"><button class="chip" id="btnZoomOut" data-act="zoomout" hidden>Ver o mapa todo</button><button class="chip" data-act="zoomin" aria-label="Aproximar" title="Aproximar (ou use a roda do mouse)">＋</button>' +
        '<button class="chip" id="btnMode" data-act="mode"></button></div></div>' +
        '<div class="dock"><div class="players" id="players"></div>' +
        '<div class="panel"><div class="trow"><div class="timer" id="timer" hidden></div><span class="roundpill" id="rpill" hidden></span></div><div class="status" id="status"></div><div class="phase" id="phase"></div><div class="ctrl" id="ctrl"></div><div class="hand" id="hand"></div>' +
        '<div class="react" id="react"><button id="btnVoice" class="voice off" data-act="voice" aria-label="Entrar na voz">🎙️</button>' + EMOJIS.map(function (e) { return '<button data-act="fx" data-e="' + e + '" aria-label="Mandar ' + e + '">' + e + '</button>'; }).join('') +
        '<button id="btnChat" class="chatbtn" data-act="chat" aria-label="Abrir o chat">💬</button></div></div>' +
        '<aside class="side" id="side"><span class="label">Chat da mesa</span><div class="chatlog" id="sideLog"></div>' +
        '<div class="row"><input id="sideIn" class="field grow" maxlength="80" autocomplete="off" enterkeyhint="send" placeholder="Fala aí"><button class="btn pri" data-act="say" data-in="sideIn">Enviar</button></div></aside></div></section>';
      applyCam();
      view.querySelectorAll('.t').forEach(function (g) { tEl[g.dataset.t] = g; });
      view.querySelectorAll('.lb').forEach(function (g) { lbEl[g.dataset.t] = g; });
      chatList();
      restartTimer();
    }
    $('react').hidden = mySeat() < 0;
    updChatBtn();
    var vb = $('btnVoice'); if (vb) { vb.className = 'voice ' + voice.state; vb.textContent = voice.state === 'muted' ? '🔇' : '🎙️'; }
    var hv = ui.hover; ui.hover = undefined; if (hv !== undefined && hv !== null) hover(hv);
    updPlayers(); updMap(); updCtrl(); updHand(); updStatus(); updOver();
    objOnce();
    if (picking(S) && mySeat() >= 0 && ui.pickGid !== S.gid) { ui.pickGid = S.gid; banner('MONTE O MAPA'); }
  }

  /* O objetivo secreto aparece sozinho uma vez, no começo de cada partida. Só com o sorteio já gravado: quem fecha o mapa ou começa a partida
     sorteia os objetivos na própria tela, e se essa gravação não valer o sorteio que vale é outro. */
  function objOnce() {
    var me = mySeat();
    if (!opt && S.phase === 'play' && me >= 0 && S.obj && S.obj[me] && store.get('dom_gid' + SFX) !== String(S.gid)) { store.set('dom_gid' + SFX, String(S.gid)); objSheet(); }
  }

  function updPlayers() {
    var h = '';
    E.active(S).forEach(function (k) {
      var n = E.count(S, k), pk = picking(S), dead = n === 0 && !pk;
      h += '<div data-k="' + k + '" class="pl' + (S.turn === k && S.phase === 'play' ? ' on' : '') + (dead ? ' dead' : '') + (S.seats[k].pid === ME ? ' me' : '') + '"><span class="dot" style="background:' + COLORS[k] + '"></span><div class="who"><div><b>' +
        esc(seatName(k)) + '</b>' + (S.seats[k].pid === ME ? '<span class="eu">você</span>' : '') + '</div><i title="' + (pk ? 'territórios já escolhidos' : 'territórios · tropas · cartas · reforço na próxima vez · pontos (valem se as rodadas acabarem)') + '">' + (inVoice(k) ? '🎙️ ' : '') +
        (dead ? '💀 fora' : pk ? (S.away && S.away[k] ? '💤 ' : '') + '🚩' + n + (n === 1 ? ' escolhido' : ' escolhidos') : (S.away && S.away[k] ? '💤 ' : '') + '🚩' + n + ' 👥' + E.armies(S, k) + ' 🃏' + S.hands[k].length + ' <u>+' + E.income(S, k) + '</u>' + (S.cap ? ' ⭐' + E.score(S, k) : '')) + '</i></div></div>';
    });
    $('players').innerHTML = h; $('players').classList.toggle('many', E.active(S).length > 4);
  }

  function updMap() {
    var me = mySeat(), mine = myTurn(), svg = $('board'), arrow = $('arrow'), top = [], choosing = mine && ui.from !== null, byOwner = ui.mode === 'dono';
    $('btnMode').textContent = byOwner ? 'Ver por continente' : 'Ver por dono';
    svg.classList.toggle('dono', byOwner);
    svg.classList.toggle('caps', (E.cfg(S).capBonus || 0) > 0);   // estrela nas capitais só quando a partida usa capitais
    document.querySelectorAll('.mlp').forEach(function (el) {   // quantos territórios do continente são meus
      var r = el.dataset.r, tot = 0, own = 0;
      E.T.forEach(function (t) { if (t.r === r) { tot++; if (S.terr[t.id].o === me) own++; } });
      el.textContent = me < 0 ? '' : own + '/' + tot; el.classList.toggle('full', me >= 0 && own === tot);
    });
    E.T.forEach(function (t) {
      var g = tEl[t.id], lb = lbEl[t.id], x = S.terr[t.id], i = t.id, can = false, tgt = false;
      var free = x.o < 0;   // na montagem do mapa, território ainda sem dono
      g.querySelector('.fillp').style.fill = byOwner ? (free ? '#cfc8dc' : COLORS[x.o]) : tint(E.REGIONS[t.r].color, SHADE[i]);
      // por continente: quem manda aparece só na ficha, que tem a cor do dono. Por dono: o país todo é do dono e a faixa lembra o continente.
      var band = g.querySelector('.band');
      band.style.display = byOwner ? '' : 'none';
      band.style.stroke = E.REGIONS[t.r].color;
      lb.querySelector('.badge').style.fill = free ? '' : COLORS[x.o]; lb.dataset.o = g.dataset.o = x.o;
      lb.querySelector('.num').textContent = free ? '' : x.a; lb.querySelector('.num').style.fill = free || byOwner ? '' : onColor(x.o);   // por dono a ficha vira papel: número sempre de tinta
      lb.classList.toggle('free', free); g.classList.toggle('free', free);
      if (mine) {
        if (S.step === 'pick') can = free;
        else if (S.step === 'reinforce') can = x.o === me;
        else if (S.step === 'attack' && !S.pending) {
          if (ui.from === null) can = x.o === me && x.a >= 2 && E.ADJ[i].some(function (j) { return E.canAttack(S, i, j); });
          else tgt = E.canAttack(S, ui.from, i);
        } else if (S.step === 'move') {
          if (ui.from === null) can = E.movable(S, i) > 0 && E.ADJ[i].some(function (j) { return S.terr[j].o === me; });
          else tgt = E.canFortify(S, ui.from, i);
        }
      }
      var sel = mine && ui.from === i, sel2 = mine && ui.to === i;
      g.classList.toggle('can', can); g.classList.toggle('tgt', tgt && !sel2);
      g.classList.toggle('sel', sel); g.classList.toggle('sel2', sel2);
      var dim = (choosing || (mine && S.step === 'reinforce')) && !can && !tgt && !sel && !sel2;
      lb.classList.toggle('new', (mine && S.step === 'reinforce' && !!(S.placed && S.placed[i])) || (S.step === 'pick' && S.last === i));
      g.classList.toggle('dim', dim); lb.classList.toggle('dim', dim); lb.classList.toggle('can', can); lb.classList.toggle('tgt', tgt && !sel2);
      if (shownO[i] !== undefined && shownO[i] !== x.o) { g.classList.remove('flip'); g.getBoundingClientRect(); g.classList.add('flip'); }
      if (shownA[i] !== undefined && shownA[i] !== x.a) { lb.classList.remove('bump'); lb.getBoundingClientRect(); lb.classList.add('bump'); }
      shownO[i] = x.o; shownA[i] = x.a;
      if (sel || sel2) top.push(g);
    });
    var abg = $('arrowbg');
    top.forEach(function (g) { abg.parentNode.insertBefore(g, document.getElementById('spokes')); });
    svg.querySelectorAll('.bridge').forEach(function (b) {   // escolheu um território: as rotas pelo mar que saem dele acendem
      var ba = +b.dataset.a, bb = +b.dataset.b;   // escolhido o alvo, fica só a seta (e, na rota que dá a volta pela borda, o trecho que sai do território)
      b.classList.toggle('on', choosing && (ba === ui.from || bb === ui.from) && (ui.to === null || (!!b.dataset.w && (ba === ui.to || bb === ui.to))));
    });
    if (mine && ui.from !== null && ui.to !== null) {
      var p = GEO[ui.from], q = GEO[ui.to];
      // rota que dá a volta pela borda do mapa (Bering): a seta entra pela borda do lado do alvo, em vez de riscar o mapa inteiro
      if (WORLD.links.some(function (l) { return l[2] && ((l[0] === ui.from && l[1] === ui.to) || (l[1] === ui.from && l[0] === ui.to)); })) p = { x: q.x > p.x ? q.x + 150 : q.x - 150, y: q.y };
      var adx = q.x - p.x, ady = q.y - p.y, al = Math.sqrt(adx * adx + ady * ady) || 1, a0 = Math.min(13, al * 0.3) / al, a1 = Math.min(17, al * 0.4) / al;   // a seta sai da beira de uma ficha e para na beira da outra
      arrow.setAttribute('x1', p.x + adx * a0); arrow.setAttribute('y1', p.y + ady * a0); arrow.setAttribute('x2', q.x - adx * a1); arrow.setAttribute('y2', q.y - ady * a1);
      arrow.setAttribute('visibility', 'visible');
    } else arrow.setAttribute('visibility', 'hidden');
    ['x1', 'y1', 'x2', 'y2', 'visibility'].forEach(function (a) { abg.setAttribute(a, arrow.getAttribute(a) || 0); });   // a seta tem um contorno de tinta por baixo
  }

  function stepper(act, label) {
    return '<div class="stp"><button class="btn sm" data-act="minus" aria-label="Menos">−</button><b>' + ui.amount + '</b><button class="btn sm" data-act="plus" aria-label="Mais">+</button></div>' +
      '<button class="btn sm pri grow" data-act="' + act + '">' + label + '</button>';
  }
  function updCtrl() {
    var el = $('ctrl'), ph = $('phase'), h, fwd = '', mine = S.phase === 'play' && myTurn(), any = S.placed && Object.keys(S.placed).some(function (i) { return S.placed[i] > 0; });
    if (S.phase === 'over') h = '<button class="btn sm pri grow" data-act="results">Ver resultado</button>';
    else if (!mine) h = '<span class="hint">Passe o mouse num território pra ver o nome, o dono, as tropas e os vizinhos.</span>';
    else if (S.step === 'pick') h = '<span class="hint">Clique num território livre no mapa. Vale qualquer um, e o clique já fecha a escolha.</span>';
    else if (S.step === 'reinforce') {
      if (S.pool > 0) h = '<div class="pool"><b>' + S.pool + '</b><span>' + (S.pool === 1 ? 'tropa' : 'tropas') + '<br>pra colocar</span></div><div class="seg per" title="Quantas tropas entram a cada clique no mapa">' +
        [[1, '+1'], [5, '+5'], [0, 'Tudo']].map(function (o) { return '<button data-act="per" data-v="' + o[0] + '" aria-pressed="' + (ui.per === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>' +
        (any ? '<button class="btn sm" data-act="undo" title="Tira de volta tudo o que você colocou nesta vez (ou clique com o botão direito num território)">↩</button>' : '');
      else h = '<button class="btn sm" data-act="undo">↩ Desfazer</button><button class="btn sm pri grow" data-act="confirm">' + (E.firstRound(S) ? 'Confirmar e passar a vez' : 'Confirmar reforço') + '</button>';
    } else if (S.step === 'attack') {
      if (S.pending) h = '<button class="btn sm grow" data-act="adv0" title="Uma tropa já entrou no território. As outras ficam onde estão">Ficar com 1 lá</button>' +
        (S.pending.max > 0 ? stepper('adv', 'Levar +' + Math.max(1, ui.amount)) : '');
      else if (ui.from !== null && ui.to !== null) h = '<button class="btn sm pri grow" data-act="atk">Atacar</button><button class="btn sm dark grow" data-act="atkall" title="Repete o ataque até conquistar ou sobrar 1 tropa">Até o fim</button><button class="btn sm" data-act="unsel" aria-label="Desmarcar">✕</button>';
      else h = '<span class="hint">' + (openLeft(S) === 0 ? 'Na largada quem joga antes conquista menos. Seu limite desta rodada acabou: clique em Encerrar ataques.' : ui.from === null ? 'Escolha no mapa de onde sai o ataque.' : 'Agora o alvo: um vizinho inimigo destacado.') + '</span>';
      if (!S.pending) fwd = '<button class="btn sm" data-act="tomove">Encerrar ataques ›</button>';
    } else {
      if (ui.from !== null && ui.to !== null) h = stepper('fort', 'Mover') + '<button class="btn sm" data-act="unsel" aria-label="Desmarcar">✕</button>';
      else h = '<span class="hint">' + (ui.from === null ? 'Opcional: escolha de onde saem as tropas.' : 'Agora o destino: um vizinho seu destacado.') + '</span>';
      fwd = '<button class="btn sm pri" data-act="pass">Passar a vez ›</button>';
    }
    el.innerHTML = h;
    // faixa das fases: todo mundo vê em que parte da vez o jogador está; o botão de avançar mora aqui, longe do "Atacar"
    var steps = [['reinforce', 'Reforço'], ['attack', 'Ataque'], ['move', 'Mover']], p = '';
    if (picking(S)) p = '<span class="on">Montagem do mapa</span>' + E.pickOrder(S).map(function (k) { return '<i class="pk' + (S.turn === k ? ' on' : '') + '" style="background:' + COLORS[k] + '" title="' + esc(seatName(k)) + '"></i>'; }).join('');
    else if (S.phase === 'play') steps.forEach(function (x, n) { p += '<span class="' + (S.step === x[0] ? 'on' : '') + (E.firstRound(S) && n ? ' off' : '') + '">' + x[1] + '</span>'; });
    ph.innerHTML = '<div class="steps" style="--tc:' + COLORS[S.turn] + ';--tt:' + onColor(S.turn) + '">' + p + '</div>' + fwd;
  }

  /* Os três símbolos das cartas, desenhados: estrela, losango e hexágono. */
  var SYM = {
    a: '<svg viewBox="0 0 24 24" class="sy sa"><path d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6L12 17.4 6.1 20.7l1.3-6.6L2.5 9.5l6.6-.8z"/></svg>',
    b: '<svg viewBox="0 0 24 24" class="sy sb"><path d="M12 2l8.2 10L12 22 3.8 12z"/></svg>',
    c: '<svg viewBox="0 0 24 24" class="sy sc"><path d="M12 2.2l8.5 4.9v9.8L12 21.8l-8.5-4.9V7.1z"/></svg>',
    w: '<svg viewBox="0 0 24 24" class="sy sw"><path class="p1" d="M7.5 3l1.5 3.2 3.4.4-2.5 2.4.7 3.4-3.1-1.7-3.1 1.7.7-3.4L2.6 6.6 6 6.2z"/><path class="p2" d="M17 3.5l4 4.8-4 4.8-4-4.8z"/><path class="p3" d="M12 13l4.3 2.5v5L12 23l-4.3-2.5v-5z"/></svg>'
  };
  function cardHTML(c, me, inSet) {
    var sy = E.cardSym(c), t = E.cardTerr(c), own = t >= 0 && me >= 0 && S && S.terr && S.terr[t].o === me;
    return '<span class="cd s-' + sy + (inSet ? ' set' : '') + (own ? ' own' : '') + '" title="' + E.CARDS[sy].n + (t >= 0 ? ' · ' + E.T[t].n + (own ? ' · é seu: +' + E.TERR_BONUS + ' tropas nele ao trocar' : '') : ' · vale por qualquer símbolo') + '">' +
      SYM[sy] + '<small>' + (t >= 0 ? E.T[t].s : 'Coringa') + '</small>' + (own ? '<b>+' + E.TERR_BONUS + '</b>' : '') + '</span>';
  }
  function updHand() {
    var me = mySeat(), el = $('hand'), h = '<div class="cards">';
    if (me < 0) { el.innerHTML = '<span class="hint">Você está assistindo.</span>'; return; }
    var hand = S.hands[me], set = E.bestSet(hand) || [], ok = E.canTrade(S, me);
    for (var i = 0; i < E.HAND_MAX; i++) h += hand[i] ? cardHTML(hand[i], me, set.indexOf(i) >= 0) : '<span class="cd slot"></span>';
    el.innerHTML = h + '</div><div class="handbtns"><button class="btn sm' + (ok ? ' pri' : '') + '" data-act="trade"' + (ok ? '' : ' disabled') +
      ' title="' + (set.length ? (ok ? 'Troca as 3 cartas marcadas' : 'Você tem um trio. Dá pra trocar no começo da sua vez, no reforço') : 'Junte 3 cartas iguais ou 3 diferentes') + '">Trocar <b>+' + E.tradeValue(S) + '</b></button>' +
      '<button class="btn sm" data-act="cardhelp" aria-label="Como funcionam as cartas">Cartas ?</button>' +
      (winLocked(S, me) ? '<button class="btn sm pri" data-act="obj" title="Cumprido. A vitória vale a partir da rodada ' + winFrom(S) + '">🎯 Cumprido!</button>' : '<button class="btn sm dark" data-act="obj">🎯 Objetivo</button>') + '</div>';
  }
  /* Explicação das cartas, com as figuras e a tabela de quanto vale cada troca. */
  function cardSheet() {
    var me = mySeat(), n = (S && S.trades) || 0, c = S ? E.cfg(S) : E.MODES.rapida, tr = E.tradeTable(c, (S && S.np) || 4), vals = [], i;
    for (i = 0; i < Math.max(8, n + 3); i++) vals.push(i < tr.length ? tr[i] : tr[tr.length - 1] + c.tradeStep * (i - tr.length + 1));
    var fig = function (a, b, d) { return '<span class="cd s-' + a + '">' + SYM[a] + '</span><span class="cd s-' + b + '">' + SYM[b] + '</span><span class="cd s-' + d + '">' + SYM[d] + '</span>'; };
    var h = '<h2>As cartas</h2><div class="rules">' +
      '<p><b>1. Como ganha.</b> Conquistou pelo menos um território na sua vez, leva uma carta quando passa a vez. É uma só por vez, não importa quantos conquistou. Quem elimina um jogador fica com as cartas dele.</p>' +
      '<p><b>2. O que tem na carta.</b> Um símbolo (estrela, losango ou hexágono) e um território. O coringa vale por qualquer símbolo.</p>' +
      '<p><b>3. Como troca.</b> Juntou um trio, troca por tropas no começo da sua vez, na hora do reforço. Valem dois tipos de trio:</p>' +
      '<div class="fig col"><div class="trio"><i>3 iguais</i>' + fig('a', 'a', 'a') + '</div><div class="trio"><i>3 diferentes</i>' + fig('a', 'b', 'c') + '</div><div class="trio"><i>com coringa</i>' + fig('b', 'w', 'b') + '</div></div>' +
      '<p><b>4. Quanto vale.</b> Cada troca feita na partida, por qualquer jogador, vale mais que a anterior:</p><div class="fig vals">';
    vals.forEach(function (v, k) { h += '<span class="tv' + (k < n ? ' done' : k === n ? ' next' : '') + '">' + v + '</span>'; });
    h += '</div><p class="hint">' + (S && S.phase === 'play' ? 'Já foram ' + n + ' trocas nesta partida. A próxima vale ' + E.tradeValue(S) + ' tropas.' : 'A primeira troca da partida vale ' + tr[0] + ' tropas.') + '</p>' +
      '<p><b>5. Bônus do território.</b> Se uma das cartas trocadas for de um território que é seu, ele ganha ' + E.TERR_BONUS + ' tropas a mais na hora. Essas cartas aparecem marcadas com +' + E.TERR_BONUS + '.</p>' +
      '<p><b>6. Limite.</b> Dá pra segurar até ' + E.HAND_MAX + ' cartas. Chegou nisso, o jogo troca sozinho no começo da sua vez.</p></div>';
    if (S && S.phase === 'play' && me >= 0 && S.hands[me].length) {
      h += '<span class="label">Suas cartas agora</span><div class="cards big">' + S.hands[me].map(function (x, k) { return cardHTML(x, me, (E.bestSet(S.hands[me]) || []).indexOf(k) >= 0); }).join('') + '</div>';
    }
    openSheet('cards', h + '<button class="btn pri" data-act="close">Entendi</button>');
  }

  function terrInfo(i) {
    var t = E.T[i], x = S.terr[i], R = E.REGIONS[t.r];
    var cb = E.cfg(S).capBonus || 0;
    if (x.o < 0) return t.n + ' · ' + R.n + ' (+' + R.bonus + ') · livre' + (t.cap && cb ? ' · capital ' + t.cap + ': +' + cb + ' por turno' : '');
    return t.n + ' · ' + R.n + ' (+' + R.bonus + ') · ' + seatName(x.o) + ', ' + x.a + (x.a === 1 ? ' tropa' : ' tropas') + (t.cap && cb ? ' · capital ' + t.cap + ': +' + cb + ' por turno' : '');
  }
  function updStatus() {
    var me = mySeat(), el = $('status'), t, sub = S.log[0] || '', btn = '';
    if (S.phase === 'over') t = seatName(S.winner) + ' venceu!';
    else if (S.step === 'pick') {
      var fr = E.freeCount(S);
      t = S.turn === me ? 'Sua vez: escolha um território livre.' : 'Vez de ' + seatName(S.turn) + ': escolhendo território.';
      sub = (fr === 1 ? 'Falta 1 território livre.' : 'Faltam ' + fr + ' territórios livres.') + ' O objetivo secreto sai quando o mapa fechar.';
      if (me < 0) btn = '<button class="btn sm" data-act="room">Sou jogador</button>';
    } else if (S.turn === me) {
      if (S.step === 'reinforce') { t = S.pool ? 'Reforço: clique nos seus territórios.' : 'Tudo colocado. Confirma?'; if (!S.pool) sub = 'Dá pra desfazer antes de confirmar.' + (E.canTrade(S, me) ? ' Você ainda pode trocar cartas.' : ''); if (E.firstRound(S)) sub = 'Primeira rodada: todo mundo só reforça, ninguém ataca.'; }
      else if (S.step === 'attack') {
        var ol = openLeft(S);
        if (ol !== Infinity) sub = ol > 0 ? 'Largada: nesta rodada você ainda pode conquistar ' + ol + (ol === 1 ? ' território.' : ' territórios.') : 'Largada: você já conquistou o que podia nesta rodada. Encerre os ataques.';
        if (S.pending) { t = 'Você tomou ' + E.T[S.pending.to].n + '!'; sub = S.pending.max > 0 ? 'Uma tropa já entrou lá. Levar mais é opcional: pode ir até ' + S.pending.max + '.' : 'Uma tropa já entrou lá.'; }
        else if (ol === 0) t = 'Limite da largada atingido.';
        else if (ui.from === null) t = 'Ataque: clique num território seu.';
        else if (ui.to === null) t = 'Agora clique no vizinho inimigo.';
        else t = E.T[ui.from].n + ' (' + S.terr[ui.from].a + ') contra ' + E.T[ui.to].n + ' (' + S.terr[ui.to].a + ')';
      } else {
        if (ui.from === null) { t = 'Remanejar: clique de onde saem as tropas.'; sub = 'Só entre vizinhos seus. Cada tropa anda uma vez. Terminou, passe a vez.'; }
        else if (ui.to === null) t = 'Agora clique no vizinho de destino.';
        else t = 'De ' + E.T[ui.from].n + ' pra ' + E.T[ui.to].n;
      }
    } else {
      t = 'Vez de ' + seatName(S.turn) + ': ' + (S.step === 'reinforce' ? 'reforçando' + (S.pool ? ' (' + S.pool + ' pra colocar)' : '') : S.step === 'attack' ? 'atacando' : 'remanejando') + '.';
      if (me >= 0 && E.count(S, me) === 0 && !picking(S)) sub = 'Você caiu. Agora é torcer e zoar.';
      if (me < 0) btn = '<button class="btn sm" data-act="room">Sou jogador</button>';
    }
    if (ui.info !== null && S.phase === 'play') sub = terrInfo(ui.info);
    if (offline) sub = 'Sem conexão. Tentando de novo.';
    var rp = $('rpill');
    if (rp) {
      var last = S.cap && S.round >= S.cap;
      rp.hidden = S.phase !== 'play';
      rp.className = 'roundpill' + (last ? ' last' : '');
      rp.title = S.cap ? 'Se ninguém cumprir o objetivo até o fim da rodada ' + S.cap + ', vence quem tiver mais pontos' : 'Partida sem teto de rodadas';
      rp.textContent = last ? 'Última rodada' : 'Rodada ' + (S.round || 1) + (S.cap ? ' de ' + S.cap : '');
      if (picking(S)) { rp.className = 'roundpill'; rp.title = 'Montagem do mapa: territórios já escolhidos'; rp.textContent = 'Montagem ' + (E.NT - E.freeCount(S)) + '/' + E.NT; }
    }
    el.innerHTML = '<div class="txt"><strong></strong><span></span></div>' + btn;
    el.querySelector('strong').textContent = t; el.querySelector('span').textContent = sub;
  }

  var MEDALS = ['🥇', '🥈', '🥉', '🫠', '🫠', '🫠'];
  function podioHTML() {
    var h = '<span class="label">Classificação</span><div class="seats">';
    (S.rank || []).forEach(function (k, i) { h += '<div class="seat"><span class="medal">' + MEDALS[i] + '</span><span class="dot" style="background:' + COLORS[k] + '"></span>' + esc(seatName(k)) + '<small>' + (i + 1) + 'º lugar</small></div>'; });
    return h + '</div>';
  }
  function placarHTML() {
    var w = S.wins || [0, 0, 0, 0], rows = E.active(S).slice().sort(function (a, b) { return w[b] - w[a]; });
    var h = '<span class="label">Placar da sala</span><div class="seats">';
    rows.forEach(function (k) { h += '<div class="seat"><span class="dot" style="background:' + COLORS[k] + '"></span>' + esc(seatName(k)) + '<small>🏆 ' + w[k] + '</small></div>'; });
    return h + '</div>';
  }

  function updOver() {
    if (S.phase !== 'over') { closeSheetIf('over'); return; }
    if (ui.overSeen) return;
    ui.overSeen = true;
    var mine = S.winner === mySeat();
    confetti();
    var h = '<div class="big">🏆</div><h2>' + esc(seatName(S.winner)) + ' venceu!</h2>' +
      '<p>' + (S.why === 'last' ? 'Ficou sozinho no mapa.' : S.why === 'cap' ? 'Acabaram as rodadas e ninguém cumpriu o objetivo. Venceu por pontos.' : 'Cumpriu o objetivo secreto.') + ' ' + (mine ? 'Pode se gabar no grupo.' : 'A revanche existe pra isso.') + '</p>';
    if (S.why === 'cap' && S.scores) {
      h += '<span class="label">Pontos: 1 por território, mais o bônus de cada continente inteiro</span><div class="seats">';
      E.active(S).slice().sort(function (a, b) { return S.scores[b] - S.scores[a]; }).forEach(function (k) {
        h += '<div class="seat"><span class="dot" style="background:' + COLORS[k] + '"></span>' + esc(seatName(k)) + '<small>' + S.scores[k] + ' pontos</small></div>'; });
      h += '</div>';
    }
    h += '<span class="label">Os objetivos secretos</span><div class="clist">';
    E.active(S).forEach(function (k) { h += '<div><span class="dot sm" style="background:' + COLORS[k] + '"></span><span><b>' + esc(seatName(k)) + '.</b> ' + esc(E.objText(S, S.obj[k], k)) + '</span></div>'; });
    openSheet('over', h + '</div>' + podioHTML() + placarHTML() +
      (isHost() ? '<button class="btn pri" data-act="rematch">Revanche</button>' : '<p class="hint">Só o anfitrião chama a revanche.</p>') +
      '<button class="btn" data-act="close">Ver o mapa</button>');
  }

  function objSheet() {
    var me = mySeat(); if (me < 0 || !S) return;
    if (picking(S) && (!S.obj || !S.obj[me])) {
      return openSheet('obj', '<div class="big">🎯</div><h2>Objetivo ainda fechado</h2><p>O objetivo secreto de cada um sai quando o mapa fechar.</p>' +
        '<p class="hint">Na montagem todo mundo escolhe sem saber o que vai precisar. Vale pensar em continente inteiro, que dá tropa todo turno, e em não deixar ninguém fechar um sozinho.</p><button class="btn pri" data-act="close">Entendi</button>');
    }
    if (!S.obj || !S.obj[me]) return;
    if (S.phase === 'play' && E.count(S, me) === 0) {
      return openSheet('obj', '<div class="big">💀</div><h2>Você caiu</h2><p>Seu objetivo era: ' + esc(E.objText(S, S.obj[me], me)) + '</p>' +
        '<p class="hint">Agora é torcer, zoar no chat e esperar a revanche.</p><button class="btn pri" data-act="close">Entendi</button>');
    }
    openSheet('obj', '<div class="big">🎯</div><h2>Seu objetivo secreto</h2><p>' + esc(E.objText(S, S.obj[me], me)) + '</p>' +
      '<p class="hint">' + esc(E.objProgress(S, me)) + '</p>' +
      (winLocked(S, me) ? '<p class="hint"><b>Cumprido!</b> Mas a vitória só vale a partir da rodada ' + winFrom(S) + '. ' + (S.obj[me].t === 'kill' ? 'Esse não volta atrás: quando chegar a sua vez nessa rodada, você vence.' : 'Se ele ainda estiver cumprido quando chegar a sua vez nessa rodada, você vence. Segure até lá.') + '</p>'
        : '<p class="hint">Só você vê isto. Cumpriu, venceu na hora.' + (winFrom(S) > 1 && (S.round || 1) < winFrom(S) ? ' A única trava: ninguém vence antes da rodada ' + winFrom(S) + '.' : '') + '</p>') +
      (S.cap ? '<p class="hint"><b>Partida rápida:</b> se ninguém cumprir o objetivo até o fim da rodada ' + S.cap + ', vence quem tiver mais pontos. Cada território vale 1 e cada continente inteiro vale o bônus dele. Você tem ' + E.score(S, me) + ' agora.</p>' : '') +
      '<button class="btn pri" data-act="close">Entendi</button>');
  }

  /* ---------- ações ---------- */
  /* Toda jogada passa por aqui: só vale se ainda for a minha vez quando a gravação acontecer. */
  function act(fn, shown) {
    var me = mySeat();
    return commit(function (s) { if (s.phase !== 'play' || s.turn !== me) return false; if (fn(s) === false) return false; if (s.away) s.away[me] = 0; }, 1, shown);
  }
  function showInfo(i) {
    ui.info = i; clearTimeout(ui.infoT);
    ui.infoT = setTimeout(function () { ui.info = null; if (ui.view === 'game' && S) updStatus(); }, 4000);
    updStatus();
  }
  function terrTap(i) {
    var me = mySeat(), x = S.terr[i];
    if (!myTurn()) return showInfo(i);
    ui.info = null;
    if (S.step === 'pick') {
      if (x.o >= 0) { toast(x.o === me ? 'Esse já é seu. Escolha um livre.' : 'Esse já tem dono. Escolha um livre.'); return showInfo(i); }
      if (Date.now() - (ui.mineAt || 0) < 500) return showInfo(i);   // a vez acabou de chegar: esse clique ainda era de consulta
      if (Date.now() - (ui.pickAt || 0) < 500) return;   // dois cliques seguidos não viram duas escolhas
      ui.pickAt = Date.now();
      return act(function (s) { return E.claim(s, i, Math.random); });
    }
    if (S.step === 'reinforce') {
      if (x.o !== me) { toast('Reforço só entra em território seu.'); return showInfo(i); }
      var n = ui.per === 0 ? S.pool : Math.min(ui.per, S.pool);
      return act(function (s) { return E.place(s, i, n, Math.random, true); });
    }
    if (S.step === 'attack') {
      if (S.pending) return;
      if (x.o === me) {
        if (ui.from === i) { ui.from = null; ui.to = null; }
        else if (x.a >= 2 && E.ADJ[i].some(function (j) { return E.canAttack(S, i, j); })) { ui.from = i; ui.to = null; }
        else { toast(openLeft(S) === 0 ? 'Limite da largada: nesta rodada não dá mais pra atacar.' : x.a < 2 ? 'Com 1 tropa não dá pra atacar.' : 'Daqui não tem inimigo vizinho.'); return showInfo(i); }
        return render();
      }
      if (ui.from !== null && E.canAttack(S, ui.from, i)) { ui.to = i; return render(); }
      toast(ui.from === null ? 'Primeiro clique num território seu.' : 'Só dá pra atacar vizinho.');
      return showInfo(i);
    }
    if (x.o !== me) return showInfo(i);
    if (ui.from === i) { ui.from = null; ui.to = null; }
    else if (ui.from !== null && E.canFortify(S, ui.from, i)) { ui.to = i; ui.amount = E.movable(S, ui.from); }
    else if (E.movable(S, i) > 0 && E.ADJ[i].some(function (j) { return S.terr[j].o === me; })) { ui.from = i; ui.to = null; }
    else { toast(x.a < 2 ? 'Com 1 tropa não sai ninguém.' : E.movable(S, i) < 1 ? 'Essas tropas já andaram nesta vez.' : 'Esse território não tem vizinho seu.'); return showInfo(i); }
    render();
  }
  function doAttack(all) {
    var f = ui.from, t = ui.to; if (f === null || t === null) return;
    act(function (s) { return E.attack(s, f, t, Math.random, all); });   // sem tropa sobrando pra levar, o engine nem pergunta: a conquista já fecha
  }
  function stepAmount(d) {
    var max = S.pending ? S.pending.max : (ui.from !== null ? E.movable(S, ui.from) : 1), min = 1;
    ui.amount = Math.max(min, Math.min(max, ui.amount + d)); updCtrl();
  }

  function cleanName() {
    var el = $('nameIn'), n = el ? el.value.trim().replace(/\s+/g, ' ').slice(0, 12) : '';
    if (!n) { toast('Escreve seu nome primeiro.'); if (el) el.focus(); return null; }
    store.set('ludo_name', n); return n;
  }

  async function createRoom() {
    var name = cleanName(); if (!name || busy) return;
    busy = true;
    try {
      var A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      for (var t = 0; t < 6; t++) {
        var code = ''; for (var i = 0; i < 4; i++) code += A[Math.floor(Math.random() * A.length)];
        var st = E.newRoom(ME, name); st.opts.pick = true;   // montagem do mapa pelos jogadores é o padrão; o anfitrião pode trocar pra sorteio
        if (await Net.create(code, st)) { CODE = code; S = st; V = 0; FXV = 0; setUrl(code); busy = false; return onChange(); }
      }
      toast('Não consegui criar a sala. Tenta de novo.');
    } catch (e) { netErr(); } finally { busy = false; }
  }

  async function enterRoom(code) {
    code = (code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) return toast('O código tem 4 letras.');
    CODE = code; S = null; V = -1; FXV = -1; ui.view = null; render();
    try {
      polling = false; await pull();
      if (!S) { toast('Não achei a sala ' + code + '.'); leaveLocal(); }
      else if (S.game !== 'dominio') { toast('Essa sala é de outro jogo.'); leaveLocal(); }
      else setUrl(code);
    } catch (e) { netErr(); }
  }

  function leaveLocal() { voiceOff(); chat.log = []; chat.unread = 0; CODE = null; S = null; V = -1; FXV = -1; ui.prev = null; ui.view = null; ui.from = null; ui.to = null; closeSheet(); setUrl(null); render(); }

  async function leaveRoom() {
    var me = mySeat();
    if (S && S.phase === 'lobby' && me >= 0) {
      await commit(function (s) {
        var k = s.seats.findIndex(function (x) { return x && x.pid === ME; }); if (k < 0) return false;
        s.seats[k] = null; if (s.wins) s.wins[k] = 0;
        if (s.host === ME) { var nx = s.seats.find(function (x) { return x; }); if (nx) s.host = nx.pid; }
      }, 3);
    }
    leaveLocal();
  }

  function roomSheet() {
    if (!CODE || !S) return;
    var h = '<h2>Sala ' + esc(CODE) + '</h2><p class="hint">Mande este link pra quem for jogar ou assistir.</p>' +
      '<input class="field" id="linkOut" readonly value="' + esc(shareLink()) + '"><button class="btn pri" data-act="copy">Copiar link</button>';
    if (S.phase !== 'lobby' && mySeat() < 0) {
      h += '<span class="label">Trocou de aparelho? Assuma seu lugar</span>';
      E.active(S).forEach(function (k) { h += '<button class="btn" data-act="claimask" data-k="' + k + '"><span class="dot" style="background:' + COLORS[k] + '"></span>Sou ' + esc(seatName(k)) + '</button>'; });
    }
    openSheet('room', h + '<button class="btn sm" data-act="leave">Sair da sala</button><button class="btn" data-act="close">Fechar</button>');
  }

  /* Regras com desenho: cada parte mais visual ganha uma figurinha feita com as mesmas peças do jogo. */
  function figDice(ad, dd) {
    var row = function (dice, other, color, atk) {
      var h = '';
      for (var i = 0; i < 3; i++) {
        if (dice[i] === undefined) { h += '<span></span>'; continue; }
        var lost = other[i] !== undefined && (atk ? dice[i] <= other[i] : dice[i] < other[i]);
        h += '<span class="mini still' + (lost ? ' lost' : '') + '" style="background:' + color + '">' + pips(dice[i]) + '</span>';
      }
      return h;
    };
    return '<div class="bp-d"><em>ataque</em>' + row(ad, dd, COLORS[0], true) + '<em>defesa</em>' + row(dd, ad, COLORS[3], false) + '</div>';
  }
  function chipN(n, k) { return '<span class="tk" style="background:' + COLORS[k] + '">' + n + '</span>'; }
  /* O que a partida Rápida tem de diferente da Clássica. Os números vêm da configuração do engine, pra tela nunca prometer outra coisa. */
  function fastRules() {
    var c = E.MODES.rapida, li = [], NPS = [2, 3, 4, 5, 6];
    var list = function (a) { return a.length > 1 ? a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1] : a.join(''); };
    var per = function (v, f) { return list(NPS.filter(function (n) { return v[n] !== undefined; }).map(function (n, i) { return f(v[n], n, i); })); };
    if (c.cap) li.push('<b>Teto de rodadas,</b> que muda com a mesa: ' + per(c.cap, function (x, n, i) { return x + ' com ' + n + (i ? '' : ' jogadores'); }) + '. Acabou e ninguém cumpriu o objetivo, vence quem tiver mais pontos: 1 por território, mais o bônus de cada continente inteiro. Os pontos aparecem com ⭐ ao lado de cada jogador.');
    if (c.winFrom > 1) li.push('<b>Sem vitória relâmpago:</b> ninguém vence por objetivo antes da rodada ' + c.winFrom + '. Quem cumprir antes precisa segurar até lá.');
    if (c.open) li.push('<b>Largada:</b> a rodada 2 é a primeira com ataque, e nela quem joga antes conquista menos. O máximo de territórios, pela ordem de jogada: ' +
      NPS.filter(function (n) { return c.open[n]; }).map(function (n) { return 'mesa de ' + n + ': ' + list(c.open[n].map(String)); }).join('; ') + '. O último a jogar nunca tem limite, e da rodada 3 em diante ninguém tem.');
    var tt = function (n) { return E.tradeTable(c, n)[0]; };
    li.push('<b>Cartas valem mais:</b> ' + (c.startCards ? 'todo mundo começa com ' + c.startCards + (c.startCards === 1 ? ' carta' : ' cartas') + ', e ' : '') + 'a primeira troca vale ' + list(NPS.map(function (n, i) { return tt(n) + (i ? ' com ' + n : ' tropas com ' + n + ' jogadores'); })) + '.');
    var kc = c.pool.filter(function (p) { return p.t === 'kill' && p.leave; })[0];
    li.push('<b>Baralho de objetivos próprio,</b> com a meta de cada carta ajustada ao número de jogadores.' + (kc ? ' O de eliminar vira derrubar: basta conquistar um território do alvo deixando ele com poucos territórios (' +
      (typeof kc.leave === 'object' ? per(kc.leave, function (x, n) { return x + ' ou menos na mesa de ' + n; }) : kc.leave + ' ou menos') + ').' +
      (kc.down ? ' O golpe final tem que ser seu. Se outro jogador derrubar o seu alvo antes, você recebe o próximo da fila.' : '') : ''));
    return '<p><b>O que muda na Rápida:</b></p>' + li.map(function (x) { return '<p class="li">' + x + '</p>'; }).join('');
  }
  function rulesSheet() {
    var cd = function (x) { return '<span class="cd s-' + x + '">' + SYM[x] + '</span>'; };
    var h = '<h2>Como joga</h2><div class="rules">' +
      '<p><b>Objetivo.</b> Cada um recebe um objetivo secreto. Quem cumprir o seu primeiro vence na hora' + (E.MODES.rapida.winFrom > 1 ? ' (na Rápida, só a partir da rodada ' + E.MODES.rapida.winFrom + ')' : '') + '. Ficar sozinho no mapa também vale.</p>' +
      '<p><b>Sua vez tem 3 partes,</b> nessa ordem: reforço, ataque e remanejamento.</p>' +
      '<div class="fig steps"><span>1. Reforço</span><i>→</i><span>2. Ataque</span><i>→</i><span>3. Remanejar</span></div>' +

      '<p><b>Reforço.</b> Você ganha metade dos seus territórios em tropas, no mínimo 3. Dominar um continente inteiro dá bônus todo turno. Clique nos seus territórios pra colocar.</p>' +
      '<div class="fig"><span class="eq">10 territórios</span><i>÷ 2 =</i>' + chipN(5, 0) + '<i>+ continente inteiro</i>' + chipN('+3', 0) + '</div>' +

      '<p><b>Ataque.</b> Só se ataca vizinho, por terra ou pela rota tracejada do mar. Precisa de 2 tropas ou mais, porque uma sempre fica em casa. O ataque joga até 3 dados, a defesa até 3.</p>' +
      '<p>Compara o maior dado com o maior, depois o segundo com o segundo. <b>Empate é da defesa.</b> Quem perde a comparação tira uma tropa.</p>' +
      '<div class="fig col">' + figDice([6, 4, 2], [5, 4]) + '<span class="cap">6 ganha de 5: a defesa perde 1. 4 empata com 4: o ataque perde 1. O terceiro dado ficou sem par.</span></div>' +

      '<p><b>Conquista.</b> Zerou as tropas do inimigo, o território é seu. Uma tropa entra na hora e dá pra levar até 3 no total.</p>' +
      '<div class="fig">' + chipN(5, 0) + '<i>ataca</i>' + chipN(1, 3) + '<i>→ vira</i>' + chipN(2, 0) + chipN(3, 0) + '</div>' +

      '<p><b>Remanejamento.</b> No fim da vez, mova tropas entre territórios seus que sejam vizinhos. Cada tropa só anda uma vez por turno.</p>' +
      '<div class="fig">' + chipN(6, 0) + '<i>→ manda 4 →</i>' + chipN(1, 0) + '<i>fica</i>' + chipN(2, 0) + chipN(5, 0) + '</div>' +

      '<p><b>Cartas.</b> Conquistou pelo menos um território na vez, ganha uma carta. Cada carta tem um símbolo e um território. Três símbolos iguais ou três diferentes viram tropas na hora do reforço, e o coringa vale por qualquer um. Se a carta for de um território seu, ele ganha ' + E.TERR_BONUS + ' tropas a mais. Com 5 na mão, a troca é automática. O botão “Cartas ?” no painel explica tudo com a tabela de valores.</p>' +
      '<div class="fig col"><div class="trio">' + cd('a') + cd('a') + cd('a') + '<i>ou</i>' + cd('a') + cd('b') + cd('c') + '<i>ou</i>' + cd('a') + cd('w') + cd('a') + '</div>' +
      '<span class="cap">Cada troca vale mais que a anterior. Na Clássica: 4, 6, 8, 10, 12, 15 e daí de 5 em 5. Na Rápida começa mais alto, conforme a mesa.</span></div>' +

      (Object.keys(E.MODES).some(function (m) { return E.MODES[m].capBonus > 0; }) ? '<p><b>Capitais.</b> Cada continente tem uma capital, marcada com estrela no mapa: ' + E.T.filter(function (t) { return t.cap; }).map(function (t) { return t.cap + ' (' + t.n + ')'; }).join(', ') + '. Quem controla o território da capital ganha 1 tropa a mais por turno.</p>' : '') +
      '<p><b>Começo.</b> O anfitrião escolhe como o mapa é montado. <b>A gente escolhe:</b> o mapa começa vazio e cada um pega um território livre por vez, até fechar. Quem vai jogar por último escolhe primeiro, e o objetivo secreto só sai com o mapa fechado. <b>Sorteio:</b> o jogo divide os territórios e o objetivo sai na hora.</p>' +
      '<p><b>Primeira rodada.</b> Todo mundo só reforça. Ninguém ataca ainda. Da rodada 2 em diante, cada um ataca quantas vezes quiser na sua vez.</p>' +
      '<p><b>Quem começa.</b> Na primeira partida da sala é sorteio. Na revanche, a vez de começar passa pro próximo da mesa.</p>' +
      '<p><b>Tipo de partida.</b> ' + Object.keys(E.MODES).map(function (m) { return '<b>' + E.MODES[m].n + ':</b> ' + E.MODES[m].hint; }).join(' ') + '</p>' + fastRules() + '</div>' +
      '<span class="label">Os continentes e o bônus</span><div class="clist">';
    Object.keys(E.REGIONS).forEach(function (r) { var R = E.REGIONS[r]; h += '<div><span class="dot sm" style="background:' + R.color + '"></span><span><b>' + R.n + '.</b> +' + R.bonus + ' tropas por turno pra quem dominar inteiro.</span></div>'; });
    openSheet('rules', h + '</div><button class="btn" data-act="close">Entendi</button>');
  }

  function openSheet(kind, html) {
    ui.sheet = kind; ui.sheetAt = Date.now(); $('sheetBox').innerHTML = html; $('sheet').hidden = false; $('sheetBox').scrollTop = 0;   // abre sempre do começo, não onde a folha anterior ficou rolada
    hover(null);   // a dica do mouse não fica por cima da folha
    var f = $('sheetBox').querySelector(kind === 'chat' ? '#chatIn' : '.btn.pri:not([disabled]),[data-act=close]');
    if (f) { try { f.focus({ preventScroll: true }); } catch (e) {} }
  }
  function closeSheet() { ui.sheet = null; $('sheet').hidden = true; }
  function closeSheetIf(kind) { if (ui.sheet === kind) closeSheet(); }

  function copyLink() {
    var link = shareLink();
    var done = function () { toast('Link copiado. Cola no grupo.'); };
    var fallback = function () { roomSheet(); var el = $('linkOut'); if (el) { el.focus(); el.select(); } toast('Segura o dedo no link e copia.'); };
    try { navigator.clipboard.writeText(link).then(done, fallback); } catch (e) { fallback(); }
  }

  /* ---------- eventos ---------- */
  document.addEventListener('click', function (e) {
    if (ui.dragged) { ui.dragged = false; return; }   // soltou depois de arrastar o mapa: não é clique
    var tg = e.target.closest && e.target.closest('svg [data-t]');
    if (tg && S && S.phase === 'play' && ui.view === 'game') return terrTap(+tg.dataset.t);
    if (e.target.id === 'sheet') { if (ui.sheet !== 'over' && Date.now() - (ui.sheetAt || 0) > 600) closeSheet(); return; }   // a folha que acabou de abrir não fecha com o segundo clique de um clique duplo
    var b = e.target.closest && e.target.closest('[data-act]'); if (!b) return;
    var a = b.dataset.act;
    if ((a === 'tomove' || a === 'pass' || a === 'adv' || a === 'adv0') && Date.now() - (ui.guardAt || 0) < (a === 'adv' || a === 'adv0' ? 250 : 700)) return;   // clique em sequência não atravessa pra outro botão
    if (a === 'mute') { muted = !muted; store.set('ludo_mudo', muted ? '1' : '0'); b.textContent = muted ? '🔇' : '🔊'; if (!muted) { audio(); setTimeout(SND.card, 60); } }
    else if (a === 'rules') rulesSheet();
    else if (a === 'room') roomSheet();
    else if (a === 'close') closeSheet();
    else if (a === 'create') createRoom();
    else if (a === 'enter') enterRoom($('codeIn').value);
    else if (a === 'copy') copyLink();
    else if (a === 'leave') leaveRoom();
    else if (a === 'join') {
      var name = cleanName(); if (!name) return;
      commit(function (s) {
        if (s.phase !== 'lobby' || s.seats.some(function (x) { return x && x.pid === ME; })) return false;
        while (s.seats.length < SEATS) s.seats.push(null);   // sala criada quando a mesa era de 4
        var k = s.seats.findIndex(function (x) { return !x; }); if (k < 0) return false;
        s.seats[k] = { pid: ME, name: name };
      }, 5);
    }
    else if (a === 'modo') commit(function (s) { if (s.host !== ME || s.phase !== 'lobby' || !E.MODES[b.dataset.v]) return false; s.opts = s.opts || {}; s.opts.mode = b.dataset.v; }, 3);
    else if (a === 'montagem') commit(function (s) { if (s.host !== ME || s.phase !== 'lobby') return false; s.opts = s.opts || {}; s.opts.pick = b.dataset.v === '1'; }, 3);
    else if (a === 'start') commit(function (s) { if (s.host !== ME || s.phase !== 'lobby' || E.active(s).length < 2) return false; E.newGame(s, Math.random); }, 2);
    else if (a === 'rematch') { closeSheet(); commit(function (s) { if (s.host !== ME || s.phase !== 'over') return false; s.phase = 'lobby'; }); }
    else if (a === 'fx') sendFx(b.dataset.e);
    else if (a === 'voice') voiceToggle();
    else if (a === 'chat') chatSheet();
    else if (a === 'say') chatSend(b.dataset.in);
    else if (a === 'obj') objSheet();
    else if (a === 'cardhelp') cardSheet();
    else if (a === 'zoomin') { var bw = $('board').getBoundingClientRect(); zoomAt(bw.left + bw.width / 2, bw.top + bw.height / 2, 1.6); }
    else if (a === 'zoomout') { cam.k = 1; cam.x = 0; cam.y = 0; applyCam(); }
    else if (a === 'mode') { ui.mode = ui.mode === 'dono' ? 'cont' : 'dono'; store.set('dom_mode', ui.mode); updMap(); }
    else if (a === 'trade') act(function (s) { return E.trade(s); });
    else if (a === 'per') { ui.per = +b.dataset.v; updCtrl(); }
    else if (a === 'undo') act(function (s) { return E.unplace(s, -1); });
    else if (a === 'confirm') act(function (s) { return E.confirm(s, Math.random); });
    else if (a === 'atk') doAttack(false);
    else if (a === 'atkall') doAttack(true);
    else if (a === 'unsel') { ui.from = null; ui.to = null; render(); }
    else if (a === 'plus') stepAmount(1);
    else if (a === 'minus') stepAmount(-1);
    else if (a === 'tomove') act(function (s) { return E.toMove(s); });
    else if (a === 'pass') act(function (s) { return E.pass(s, Math.random); });
    else if (a === 'adv' || a === 'adv0') {
      var n = a === 'adv0' ? 0 : Math.max(1, ui.amount), won = S.pending ? S.pending.to : null, src = S.pending ? S.pending.from : null;
      var ready = function (t) { return t !== null && S.terr[t].o === mySeat() && S.terr[t].a >= 2 && E.ADJ[t].some(function (j) { return E.canAttack(S, t, j); }); };
      act(function (s) { return E.advance(s, n); }, function () {   // junto com a jogada, já deixa marcado de onde seguir atacando: o território novo, ou o de origem. Se nenhum dos dois pode atacar, nada fica marcado
        if (!myTurn() || S.step !== 'attack' || S.pending) return;
        ui.from = ready(won) ? won : ready(src) ? src : null; ui.to = null; render();
      });
    }
    else if (a === 'fort') {
      var f = ui.from, t = ui.to, m = ui.amount;
      if (f !== null && t !== null) { ui.from = null; ui.to = null; render(); act(function (s) { return E.fortify(s, f, t, m); }); }   // a marcação sai no clique, não quando a gravação volta: o que o jogador marcar em seguida fica
    }
    else if (a === 'results') { ui.overSeen = false; updOver(); }
    else if (a === 'claimask') {
      var ck = +b.dataset.k;
      openSheet('room', '<h2>Assumir o lugar de ' + esc(seatName(ck)) + '?</h2><p>Use isto só se você é essa pessoa e trocou de computador. Quem assume o lugar passa a ver o objetivo secreto dela.</p>' +
        '<button class="btn pri" data-act="claim" data-k="' + ck + '">Sim, sou eu</button><button class="btn" data-act="close">Cancelar</button>');
    }
    else if (a === 'claim') {
      var k = +b.dataset.k; closeSheet();
      commit(function (s) { if (!s.seats[k] || s.seats.some(function (x) { return x && x.pid === ME; })) return false; if (s.host === s.seats[k].pid) s.host = ME; s.seats[k].pid = ME; }, 2);
    }
  });
  document.addEventListener('contextmenu', function (e) {
    var tg = e.target.closest && e.target.closest('svg [data-t]');
    if (!tg || !S || !myTurn() || S.step !== 'reinforce') return;
    e.preventDefault();
    var i = +tg.dataset.t, n = ui.per === 0 ? 99 : ui.per;
    if (S.placed && S.placed[i]) act(function (s) { return E.unplace(s, i, n); }); else toast('Só dá pra tirar o que você colocou nesta vez.');
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (ui.sheet && ui.sheet !== 'over') closeSheet(); else if (ui.from !== null && !(S && S.pending)) { ui.from = null; ui.to = null; if (S && ui.view === 'game') render(); } return; }
    if (e.key !== 'Enter') return;
    if (e.target.id === 'chatIn' || e.target.id === 'sideIn') return chatSend(e.target.id);
    if (e.target.id === 'codeIn') enterRoom(e.target.value);
    else if (e.target.id === 'nameIn') { var b = view.querySelector('[data-act="create"],[data-act="join"]'); if (b) b.click(); }
  });
  document.addEventListener('pointerdown', audio, { passive: true }); // o navegador só libera som depois de um clique
  ['pointerdown', 'pointermove', 'keydown'].forEach(function (ev) { document.addEventListener(ev, function () { ui.seenAt = Date.now(); }, { passive: true }); });   // tem gente nesta aba: ver timerTick
  document.addEventListener('wheel', function (e) {
    if (!e.target.closest || !e.target.closest('#board')) return;
    e.preventDefault();
    zoomAt(e.clientX, e.clientY, Math.exp(-Math.max(-150, Math.min(150, e.deltaY)) * 0.002));   // proporcional ao giro: roda do mouse e trackpad dão o mesmo zoom
  }, { passive: false });
  document.addEventListener('pointerdown', function (e) {
    var svg = e.target.closest && e.target.closest('#board');
    if (svg && e.button === 0) drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false };
  });
  document.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var svg = $('board'); if (!svg) { drag = null; return; }
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 10) return;
    drag.moved = true; ui.dragged = true;
    var a = svgPoint(svg, 0, 0), b = svgPoint(svg, 1, 1);   // quanto vale um pixel da tela no desenho
    cam.x = drag.cx - dx * (b.x - a.x); cam.y = drag.cy - dy * (b.y - a.y);
    applyCam();
  });
  document.addEventListener('pointerup', function () { if (drag && !drag.moved) ui.dragged = false; drag = null; });
  document.addEventListener('dblclick', function (e) { if (e.target.closest && e.target.closest('#board') && !e.target.closest('[data-t]')) { cam.k = 1; cam.x = 0; cam.y = 0; applyCam(); } });
  /* Passou o mouse num território: aparece o nome, o dono e as tropas. */
  function hover(i) {
    if (ui.hover === i) return; ui.hover = i;
    var tip = $('tip'), sp = document.getElementById('spokes'); if (!sp) return;
    if (i === null) { tip.hidden = true; sp.innerHTML = ''; return; }
    var x = S.terr[i], g = GEO[i], h = '';
    E.ADJ[i].forEach(function (j) {
      var q = GEO[j], wrap = WORLD.links.some(function (l) { return l[2] && ((l[0] === i && l[1] === j) || (l[0] === j && l[1] === i)); });
      if (wrap) h += '<line x1="' + g.x + '" y1="' + g.y + '" x2="' + (g.x < q.x ? -2000 : 3000) + '" y2="' + g.y + '"/><line x1="' + q.x + '" y1="' + q.y + '" x2="' + (g.x < q.x ? 3000 : -2000) + '" y2="' + q.y + '"/>';
      else h += '<line x1="' + g.x + '" y1="' + g.y + '" x2="' + q.x + '" y2="' + q.y + '"/>';
      h += '<circle cx="' + q.x + '" cy="' + q.y + '" r="13.5"/>';
    });
    sp.innerHTML = h;
    tip.textContent = E.T[i].n;   // só o nome: dono e tropas já estão na ficha; o resto vai pra linha de status
    tip.hidden = false;
    if (ui.info === null) { var sp2 = document.querySelector('#status span'); if (sp2 && !offline) sp2.textContent = terrInfo(i); }
    var m = $('board').getScreenCTM(), cx = m.e + g.x * m.a, cy = m.f + g.y * m.d, r = 12 * m.a, w = tip.offsetWidth, hh = tip.offsetHeight, best = null, bs = 1e9;
    [[cx - w / 2, cy - r - hh - 6], [cx - w / 2, cy + r + 6], [cx + r + 6, cy - hh / 2], [cx - r - 6 - w, cy - hh / 2]].forEach(function (o) {
      var n = 0;
      GEO.forEach(function (q, j) { var px = m.e + q.x * m.a, py = m.f + q.y * m.d; if (j !== i && px > o[0] - r && px < o[0] + w + r && py > o[1] - r && py < o[1] + hh + r) n += E.ADJ[i].indexOf(j) >= 0 ? 4 : 1; });
      if (o[0] < 4 || o[0] + w > window.innerWidth - 4 || o[1] < 4) n += 50;
      if (n < bs) { bs = n; best = o; }
    });
    tip.style.left = best[0] + 'px'; tip.style.top = best[1] + 'px';
  }
  document.addEventListener('mousemove', function (e) {
    var tg = e.target.closest && e.target.closest('svg [data-t]');
    var bd = $('board'), pl = e.target.closest && e.target.closest('.pl[data-k]');   // passou o mouse num jogador do placar: só o que é dele fica aceso
    if (bd) { if (pl) bd.dataset.hl = pl.dataset.k; else delete bd.dataset.hl; }
    hover(tg && S && S.terr && ui.view === 'game' ? +tg.dataset.t : null);
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && CODE && !busy) pull().catch(function () {}); });

  setInterval(function () {
    if (!CODE || busy || document.hidden) return;
    pull().catch(function () { if (!offline) { offline = true; if (ui.view === 'game') updStatus(); } });
    timerTick();
    voicePoll();
  }, 1200);

  var boot = (qs.get('sala') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (boot.length >= 4) enterRoom(boot); else render();
})();
