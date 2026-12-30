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
  var COLORS = ['#ff4d3d', '#ffc531', '#19b36b', '#2d8cff'];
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
    if (N.battle && (!P.battle || P.battle.id !== N.battle.id)) { q('dice'); wait += 260; q(N.battle.took ? 'take' : 'hit'); }
    else {
      for (k = 0; k < N.terr.length; k++) if (N.terr[k].o === P.terr[k].o && N.terr[k].a > P.terr[k].a) grew = true;
      if (grew) q(P.step === 'reinforce' ? 'place' : 'march');
    }
    if ((N.trades || 0) > (P.trades || 0)) q('trade');
    else if (me >= 0 && N.hands[me].length > P.hands[me].length) q('card');
    if ((N.out || []).length > (P.out || []).length) q('out');
    if (N.phase === 'over' && P.phase !== 'over') q('win');
    else if (mineNow && P.turn !== me) { q('turn'); try { if (!muted && navigator.vibrate) navigator.vibrate([90, 70, 90, 70, 160]); } catch (e) {} }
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
  function toast(t) { var el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(function () { el.classList.remove('show'); }, 2600); }
  function netErr() { offline = true; toast('Sem conexão. Tentando de novo.'); }

  function onChange() {
    ui.lastChange = Date.now();
    try { soundDiff(ui.prev, S); eventDiff(ui.prev, S); } catch (e) {}
    setTimeout(restartTimer, 0);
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
      if (row && row.version > V) { S = row.state; V = row.version; onChange(); }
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

  /* Aplica uma mudança no estado e grava. Toques seguidos entram em fila, nenhum se perde.
     Se alguém gravou antes, recarrega (e tenta de novo, se pedido). */
  var chain = Promise.resolve();
  function commit(mut, tries) {
    var p = chain.then(function () { return commitNow(mut, tries); });
    chain = p.catch(function () {});
    return p;
  }
  async function commitNow(mut, tries) {
    if (!S) return false;
    busy = true;
    var ok = false;
    try {
      for (var t = 0; t < (tries || 1); t++) {
        var s = JSON.parse(JSON.stringify(S));
        if (mut(s) === false) return false;
        var base = V;
        if (await Net.save(CODE, s, base)) { offline = false; S = s; V = base + 1; ok = true; break; }
        polling = false; await pull();
      }
    } catch (e) { netErr(); }
    finally { busy = false; }
    if (ok) onChange(); else if (S) render();
    return ok;
  }

  /* ---------- zoeira ao vivo ---------- */
  function showFx(k, e) {
    if (EMOJIS.indexOf(e) < 0 || !S || !S.seats[k]) return;
    var box = $('fx'), big = document.createElement('div'), em = document.createElement('span'), who = document.createElement('span');
    big.className = 'fxbig'; big.style.left = (22 + Math.random() * 56) + '%'; big.style.top = (24 + Math.random() * 26) + '%';
    em.className = 'em'; em.textContent = e; who.className = 'who'; who.textContent = seatName(k); who.style.background = COLORS[k];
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
    if (chat.log.length > 60) chat.log.shift();
    chatList();
    if (ui.sheet === 'chat' || quiet || (ui.view === 'game' && wide())) return;
    if (k !== mySeat()) {
      chat.unread++; updChatBtn(); SND.msg();
      var b = document.createElement('div'), who = document.createElement('b'), tx = document.createElement('span');
      b.className = 'bubble'; who.textContent = seatName(k); who.style.background = COLORS[k]; tx.textContent = text;
      b.appendChild(who); b.appendChild(tx); $('bubbles').appendChild(b);
      setTimeout(function () { b.remove(); }, 4200);
    }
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
      var row = document.createElement('div'), who = document.createElement('b'), tx = document.createElement('span');
      row.className = 'msg' + (m.k === mySeat() ? ' mine' : ''); who.textContent = m.name; who.style.background = COLORS[m.k]; tx.textContent = m.t;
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
  function battlePop(N) {
    var b = N.battle, old = document.querySelector('.battlepop'); if (old) old.remove();
    var el = document.createElement('div'); el.className = 'battlepop';
    var row = function (dice, other, color, atk) {
      var h = '';
      for (var i = 0; i < 3; i++) {
        if (dice[i] === undefined) { h += '<span></span>'; continue; }
        var lost = other[i] !== undefined && (atk ? dice[i] <= other[i] : dice[i] < other[i]);
        h += '<span class="mini' + (lost ? ' lost' : '') + '" style="background:' + color + ';animation-delay:' + (i * 0.06) + 's">' + pips(dice[i]) + '</span>';
      }
      return h;
    };
    el.innerHTML = '<div class="bp-h"><b class="a"></b><span>⚔️</span><b class="d"></b></div><div class="bp-t"></div>' +
      '<div class="bp-d"><em>ataque</em>' + row(b.ad, b.dd, COLORS[b.k], true) + '<em>defesa</em>' + row(b.dd, b.ad, COLORS[b.d], false) + '</div><div class="bp-r"></div>';
    var an = N.seats[b.k] ? N.seats[b.k].name : '', dn = N.seats[b.d] ? N.seats[b.d].name : '';
    el.querySelector('.a').textContent = an; el.querySelector('.a').style.background = COLORS[b.k];
    el.querySelector('.d').textContent = dn; el.querySelector('.d').style.background = COLORS[b.d];
    el.querySelector('.bp-t').textContent = E.T[b.from].n + ' contra ' + E.T[b.to].n + (b.n > 1 ? ' · ' + b.n + ' rodadas, aqui a última' : '');
    el.querySelector('.bp-r').textContent = b.took ? an + ' TOMOU ' + E.T[b.to].n.toUpperCase() + '!' : an + ' perdeu ' + b.la + ' · ' + dn + ' perdeu ' + b.ld;
    // aparece em cima do mapa, sem tampar o painel de comandos
    var host = document.querySelector('.boardwrap') || $('fx');
    host.appendChild(el); setTimeout(function () { el.remove(); }, 2600);
  }
  function eventDiff(P, N) {
    if (!P || !N || !P.terr || !N.terr || N.phase === 'lobby' || P.phase === 'lobby') return;
    var me = N.seats.findIndex(function (x) { return x && x.pid === ME; });
    if (N.battle && (!P.battle || P.battle.id !== N.battle.id)) battlePop(N);
    if (me >= 0 && (N.trades || 0) === (P.trades || 0) && N.hands[me].length > P.hands[me].length) {
      var c = E.CARDS[N.hands[me][N.hands[me].length - 1]];
      toast('Você ganhou uma carta: ' + c.e + ' ' + c.n);
    }
    var no = (N.out || []).length, po = (P.out || []).length;
    if (no > po) { var o = N.out[no - 1]; if (o.k === me) banner('VOCÊ CAIU'); else toast(N.seats[o.k].name + ' foi varrido do mapa.'); }
    if (N.phase === 'play' && N.turn === me && P.turn !== me) setTimeout(function () { banner('SUA VEZ'); }, 300);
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
    if (S.turn === me) {
      if (el > TURN_MS - 5500 && el <= TURN_MS) SND.tick();
      if (el <= TURN_MS) return;
      ui.lastChange = Date.now() - TURN_MS + 6000;
      commit(function (s) { if (s.phase !== 'play' || s.turn !== me) return false; E.timeout(s, Math.random); });
      return;
    }
    // quem está na vez sumiu: depois de uma folga, outro jogador passa a vez por ele (um de cada vez, pela ordem da mesa)
    var act = E.active(S), rank = (act.indexOf(me) - act.indexOf(S.turn) + act.length) % act.length;
    if (el > TURN_MS + 4000 + rank * 2500) {
      var t0 = S.turn, n0 = S.turns;
      ui.lastChange = Date.now() - TURN_MS; // se não der certo, tenta de novo depois de outra folga
      commit(function (s) { if (s.phase !== 'play' || s.turn !== t0 || s.turns !== n0) return false; E.timeout(s, Math.random); });
    }
  }

  /* ---------- seleção: o que está marcado no mapa só vale enquanto fizer sentido ---------- */
  function fixSelection() {
    var me = mySeat();
    if (!S || S.phase !== 'play' || S.turn !== me) { ui.from = null; ui.to = null; ui.pkey = null; return; }
    if (S.step !== ui.stepWas) { ui.from = null; ui.to = null; ui.stepWas = S.step; }
    if (S.step === 'reinforce') { ui.from = null; ui.to = null; }
    else if (S.step === 'attack') {
      if (S.pending) {
        var key = S.bid + ':' + S.pending.from + ':' + S.pending.to;
        if (ui.pkey !== key) { ui.pkey = key; ui.amount = S.pending.max; }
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

  /* ---------- mapa ----------
     O esqueleto é uma grade de hexágonos, que garante quem é vizinho de quem. Pra virar mapa, cada canto
     da grade é empurrado pra um lado, cada fronteira ganha um serrilhado e o conjunto todo é entortado.
     Tudo sai de uma conta fixa, então o desenho é idêntico no computador de todo mundo. */
  var HR = 10, HX = Math.sqrt(3) * HR, HY = 15, OX = 15.5, OY = 15.5, GEO = null, MAPW = 165, MAPH = 109, tEl = {}, lbEl = {}, shownO = {}, shownA = {};
  function hsh(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 13; h = Math.imul(h, 1540483477); h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }
  function warp(x, y) {
    return [x + 2.4 * Math.sin(y * 0.085 + 0.6) + 1.3 * Math.sin(x * 0.05 + y * 0.12 + 2),
            y + 2.2 * Math.sin(x * 0.07 + 1.9) + 1.1 * Math.cos(x * 0.14 - y * 0.05)];
  }
  function buildGeo() {
    var edgeN = {};
    var cells = E.T.map(function (t) {
      var cx = HX * (t.c + (t.row % 2 ? 0.5 : 0)) + OX, cy = HY * t.row + OY, vs = [];
      for (var i = 0; i < 6; i++) {
        var a = Math.PI / 180 * (60 * i - 90), x = cx + HR * Math.cos(a), y = cy + HR * Math.sin(a);
        vs.push({ k: Math.round(x * 10) + '_' + Math.round(y * 10), x: x, y: y });
      }
      return vs;
    });
    var ekey = function (a, b) { return a.k < b.k ? a.k + '|' + b.k : b.k + '|' + a.k; };
    cells.forEach(function (vs) { for (var i = 0; i < 6; i++) { var k = ekey(vs[i], vs[(i + 1) % 6]); edgeN[k] = (edgeN[k] || 0) + 1; } });
    var vtx = function (v) { var a = hsh(v.k + 'a') * 6.2832, r = hsh(v.k + 'r') * 2.9; return warp(v.x + r * Math.cos(a), v.y + r * Math.sin(a)); };
    var edge = function (v1, v2) {   // pontos de v1 até v2, sem repetir v2. Litoral é mais recortado que fronteira.
      var fwd = v1.k < v2.k, A = fwd ? v1 : v2, B = fwd ? v2 : v1, ek = A.k + '|' + B.k, p = vtx(A), q = vtx(B), amp = edgeN[ek] > 1 ? 1.1 : 1.9;
      var dx = q[0] - p[0], dy = q[1] - p[1], len = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / len, ny = dx / len, pts = [p];
      for (var i = 1; i <= 3; i++) { var t = i / 4, o = (hsh(ek + i) - 0.5) * 2 * amp; pts.push([p[0] + dx * t + nx * o, p[1] + dy * t + ny * o]); }
      pts.push(q);
      if (!fwd) pts.reverse();
      pts.pop();
      return pts;
    };
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    var polys = cells.map(function (vs) {
      var pts = [], sx = 0, sy = 0;
      for (var i = 0; i < 6; i++) pts = pts.concat(edge(vs[i], vs[(i + 1) % 6]));
      vs.forEach(function (v) { var p = vtx(v); sx += p[0]; sy += p[1]; });
      pts.forEach(function (p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
      return { pts: pts, x: sx / 6, y: sy / 6 };
    });
    var dx = 5.5 - x0, dy = 5.5 - y0;   // encosta o desenho na margem e mede o tamanho final
    MAPW = x1 - x0 + 11; MAPH = y1 - y0 + 11;
    GEO = polys.map(function (g) {
      return { d: 'M' + g.pts.map(function (p) { return (p[0] + dx).toFixed(2) + ' ' + (p[1] + dy).toFixed(2); }).join('L') + 'Z', x: g.x + dx, y: g.y + dy };
    });
  }
  function mapSVG() {
    if (!GEO) buildGeo();
    var w = (MAPW - 1.2).toFixed(1), hh = (MAPH - 1.2).toFixed(1);
    var h = '<rect x="0.6" y="3.2" width="' + w + '" height="' + hh + '" rx="7" fill="var(--ink)"/><rect class="sea" x="0.6" y="0.6" width="' + w + '" height="' + hh + '" rx="7"/><defs>';
    E.T.forEach(function (t) { h += '<clipPath id="cp' + t.id + '"><path d="' + GEO[t.id].d + '"/></clipPath>'; });
    h += '</defs>';
    E.BRIDGES.forEach(function (b) {   // rota pelo mar, em arco
      var p = GEO[b[0]], q = GEO[b[1]], mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2 - 5;
      h += '<path class="bridge" d="M' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) + 'Q' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + q.x.toFixed(1) + ' ' + q.y.toFixed(1) + '"/>';
    });
    h += '<g class="land" transform="translate(0 1.7)">'; E.T.forEach(function (t) { h += '<path d="' + GEO[t.id].d + '"/>'; }); h += '</g>';   // sombra da terra
    h += '<g class="coast">'; E.T.forEach(function (t) { h += '<path d="' + GEO[t.id].d + '"/>'; }); h += '</g>';                               // contorno do litoral
    E.T.forEach(function (t) {
      var g = GEO[t.id], x = g.x.toFixed(2);
      h += '<g class="t" data-t="' + t.id + '"><path class="fillp" d="' + g.d + '"/>' +
        '<path class="band" d="' + g.d + '" stroke="' + E.REGIONS[t.r].color + '" clip-path="url(#cp' + t.id + ')"/><path class="edge" d="' + g.d + '"/></g>';
    });
    h += '<line id="arrow" class="arrow" visibility="hidden"/>';
    E.T.forEach(function (t) {   // número e nome ficam numa camada por cima, pra nenhum vizinho tampar
      var g = GEO[t.id], x = g.x.toFixed(2);
      h += '<g class="lb" data-t="' + t.id + '"><circle class="badge" cx="' + x + '" cy="' + (g.y - 1.6).toFixed(2) + '" r="4.3"/>' +
        '<text class="num" x="' + x + '" y="' + (g.y + 0.3).toFixed(2) + '"></text><text class="tn" x="' + x + '" y="' + (g.y + 6.2).toFixed(2) + '">' + t.n + '</text></g>';
    });
    return h;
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
    var wa = 'https://wa.me/?text=' + encodeURIComponent('Bora jogar Domínio Treta? Abre no computador e entra na minha sala: ' + shareLink());
    var h = '<section class="stack home"><div class="card stack"><span class="label">Sala</span><div class="code">' + esc(CODE) + '</div>' +
      '<p class="hint">Mande o link pra galera. Quem abrir já cai nesta sala.</p>' +
      '<div class="row"><button class="btn pri grow" data-act="copy">Copiar link</button><a class="btn grow" target="_blank" rel="noopener" href="' + esc(wa) + '">WhatsApp</a></div></div>' +
      '<div class="card stack"><span class="label">Jogadores ' + n + '/4</span><div class="seats">';
    S.seats.forEach(function (x, k) {
      h += x ? '<div class="seat"><span class="dot" style="background:' + COLORS[k] + '"></span>' + esc(x.name) + (S.wins && S.wins[k] ? ' <span class="wins">🏆 ' + S.wins[k] + '</span>' : '') + '<small>' + (x.pid === ME ? 'você' : '') + (x.pid === S.host ? (x.pid === ME ? ' · ' : '') + 'anfitrião' : '') + '</small></div>'
             : '<div class="seat free"><span class="dot" style="background:' + COLORS[k] + ';opacity:.4"></span>vaga livre</div>';
    });
    h += '</div>';
    if (me < 0 && n < 4) h += '<input id="nameIn" class="field" maxlength="12" autocomplete="off" placeholder="Seu nome"><button class="btn pri" data-act="join">Entrar na sala</button>';
    else if (me < 0) h += '<p class="hint">A sala lotou. Peça pra alguém abrir outra.</p>';
    if (me >= 0 && isHost()) {
      h += '<p class="hint">O mapa tem 29 territórios, sorteados entre quem estiver na sala. Cada um recebe um objetivo secreto.</p>' +
        '<button class="btn pri" data-act="start"' + (n < 2 ? ' disabled' : '') + '>' + (n < 2 ? 'Esperando mais alguém entrar' : 'Começar partida') + '</button>';
    } else if (me >= 0) h += '<p class="hint">Esperando ' + esc(hostSeat ? hostSeat.name : 'o anfitrião') + ' começar a partida.</p>';
    h += '<button class="btn sm" data-act="leave">Sair da sala</button></div></section>';
    keepInput(function () { view.innerHTML = h; });
  }

  function renderGame() {
    if (ui.view !== 'game') {
      ui.view = 'game'; tEl = {}; lbEl = {}; shownO = {}; shownA = {};
      if (!GEO) buildGeo();
      view.innerHTML = '<section class="game"><div class="boardwrap"><svg id="board" class="map" viewBox="0 0 ' + MAPW.toFixed(1) + ' ' + (MAPH + 2.8).toFixed(1) + '" role="img" aria-label="Mapa">' + mapSVG() + '</svg></div>' +
        '<div class="dock"><div class="players" id="players"></div>' +
        '<div class="panel"><div class="timer" id="timer" hidden></div><div class="status" id="status"></div><div class="ctrl" id="ctrl"></div><div class="hand" id="hand"></div>' +
        '<div class="react" id="react"><button id="btnVoice" class="voice off" data-act="voice" aria-label="Entrar na voz">🎙️</button>' + EMOJIS.map(function (e) { return '<button data-act="fx" data-e="' + e + '" aria-label="Mandar ' + e + '">' + e + '</button>'; }).join('') +
        '<button id="btnChat" class="chatbtn" data-act="chat" aria-label="Abrir o chat">💬</button></div></div>' +
        '<aside class="side" id="side"><span class="label">Chat da mesa</span><div class="chatlog" id="sideLog"></div>' +
        '<div class="row"><input id="sideIn" class="field grow" maxlength="80" autocomplete="off" enterkeyhint="send" placeholder="Fala aí"><button class="btn pri" data-act="say" data-in="sideIn">Enviar</button></div></aside></div></section>';
      view.querySelectorAll('.t').forEach(function (g) { tEl[g.dataset.t] = g; });
      view.querySelectorAll('.lb').forEach(function (g) { lbEl[g.dataset.t] = g; });
      chatList();
      restartTimer();
    }
    $('react').hidden = mySeat() < 0;
    updChatBtn();
    var vb = $('btnVoice'); if (vb) { vb.className = 'voice ' + voice.state; vb.textContent = voice.state === 'muted' ? '🔇' : '🎙️'; }
    updPlayers(); updMap(); updCtrl(); updHand(); updStatus(); updOver();
    // objetivo secreto aparece sozinho uma vez, no começo de cada partida
    if (S.phase === 'play' && mySeat() >= 0 && store.get('dom_gid') !== String(S.gid)) { store.set('dom_gid', String(S.gid)); objSheet(); }
  }

  function updPlayers() {
    var h = '';
    E.active(S).forEach(function (k) {
      var n = E.count(S, k), dead = n === 0;
      h += '<div class="pl' + (S.turn === k && S.phase === 'play' ? ' on' : '') + (dead ? ' dead' : '') + (S.seats[k].pid === ME ? ' me' : '') + '"><span class="dot" style="background:' + COLORS[k] + '"></span><b>' +
        esc(seatName(k)) + '</b><i>' + (inVoice(k) ? '🎙️ ' : '') +
        (dead ? '💀 fora' : '🚩' + n + ' 👥' + E.armies(S, k) + ' 🃏' + S.hands[k].length) + '</i></div>';
    });
    $('players').innerHTML = h;
  }

  function updMap() {
    var me = mySeat(), mine = myTurn(), svg = $('board'), arrow = $('arrow'), top = [], choosing = mine && ui.from !== null;
    E.T.forEach(function (t) {
      var g = tEl[t.id], lb = lbEl[t.id], x = S.terr[t.id], i = t.id, can = false, tgt = false;
      g.querySelector('.fillp').style.fill = COLORS[x.o];
      lb.querySelector('.num').textContent = x.a;
      if (mine && !busy) {
        if (S.step === 'reinforce') can = x.o === me;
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
      var dim = choosing && !can && !tgt && !sel && !sel2;
      g.classList.toggle('dim', dim); lb.classList.toggle('dim', dim); lb.classList.toggle('can', can);
      if (shownO[i] !== undefined && shownO[i] !== x.o) { g.classList.remove('flip'); g.getBoundingClientRect(); g.classList.add('flip'); }
      if (shownA[i] !== undefined && shownA[i] !== x.a) { lb.classList.remove('bump'); lb.getBoundingClientRect(); lb.classList.add('bump'); }
      shownO[i] = x.o; shownA[i] = x.a;
      if (sel || sel2) top.push(g);
    });
    top.forEach(function (g) { svg.insertBefore(g, arrow); });
    if (mine && ui.from !== null && ui.to !== null) {
      var p = GEO[ui.from], q = GEO[ui.to];
      arrow.setAttribute('x1', p.x); arrow.setAttribute('y1', p.y - 1.6); arrow.setAttribute('x2', q.x); arrow.setAttribute('y2', q.y - 1.6);
      arrow.setAttribute('visibility', 'visible');
    } else arrow.setAttribute('visibility', 'hidden');
  }

  function legend() {
    return '<div class="legend">' + Object.keys(E.REGIONS).map(function (r) {
      var R = E.REGIONS[r]; return '<span style="background:' + R.color + '"><b>+' + R.bonus + '</b> ' + R.n.split(' ').pop() + '</span>';
    }).join('') + '</div>';
  }
  function stepper(act, label) {
    return '<div class="stp"><button class="btn sm" data-act="minus" aria-label="Menos">−</button><b>' + ui.amount + '</b><button class="btn sm" data-act="plus" aria-label="Mais">+</button></div>' +
      '<button class="btn sm pri grow" data-act="' + act + '">' + label + '</button>';
  }
  function updCtrl() {
    var el = $('ctrl'), h;
    if (S.phase !== 'play' || !myTurn()) h = legend();
    else if (S.step === 'reinforce') {
      h = '<div class="pool"><b>' + S.pool + '</b><span>' + (S.pool === 1 ? 'tropa' : 'tropas') + '<br>pra colocar</span></div><div class="seg per" title="Quantas tropas entram a cada clique no mapa">' +
        [[1, '+1'], [5, '+5'], [0, 'Tudo']].map(function (o) { return '<button data-act="per" data-v="' + o[0] + '" aria-pressed="' + (ui.per === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';
    } else if (S.step === 'attack') {
      if (S.pending) h = stepper('adv', ui.amount ? 'Levar mais ' + ui.amount + ' pra ' + esc(E.T[S.pending.to].n) : 'Ficar só com 1 lá');
      else if (ui.from !== null && ui.to !== null) h = '<button class="btn sm pri grow" data-act="atk">Atacar</button><button class="btn sm dark grow" data-act="atkall" title="Repete o ataque até conquistar ou sobrar 1 tropa">Até o fim</button><button class="btn sm" data-act="unsel" aria-label="Desmarcar">✕</button>';
      else h = '<button class="btn sm grow" data-act="tomove">Encerrar ataques</button><button class="btn sm grow" data-act="pass">Passar a vez</button>';
    } else {
      if (ui.from !== null && ui.to !== null) h = stepper('fort', 'Mover') + '<button class="btn sm" data-act="unsel" aria-label="Desmarcar">✕</button>';
      else h = '<button class="btn sm pri grow" data-act="pass">Passar a vez</button>';
    }
    el.innerHTML = h;
  }

  function updHand() {
    var me = mySeat(), el = $('hand'), h = '<div class="cards">';
    if (me < 0) { el.innerHTML = '<span class="hint">Você está assistindo.</span>'; return; }
    for (var i = 0; i < E.HAND_MAX; i++) {
      var c = S.hands[me][i];
      h += c ? '<span class="cd" title="' + E.CARDS[c].n + '">' + E.CARDS[c].e + '</span>' : '<span class="cd slot"></span>';
    }
    var ok = E.canTrade(S, me);
    el.innerHTML = h + '</div><button class="btn sm' + (ok ? ' pri' : '') + '" data-act="trade"' + (ok ? '' : ' disabled') + ' title="Três cartas iguais ou três diferentes viram tropas, na hora do reforço">Trocar +' + E.tradeValue(S) + '</button>' +
      '<button class="btn sm dark" data-act="obj">🎯 Objetivo</button>';
  }

  function terrInfo(i) {
    var t = E.T[i], x = S.terr[i], R = E.REGIONS[t.r];
    return t.n + ' · ' + R.n + ' (+' + R.bonus + ') · ' + seatName(x.o) + ', ' + x.a + (x.a === 1 ? ' tropa' : ' tropas');
  }
  function updStatus() {
    var me = mySeat(), el = $('status'), t, sub = S.log[0] || '', btn = '';
    if (S.phase === 'over') t = seatName(S.winner) + ' venceu!';
    else if (S.turn === me) {
      if (S.step === 'reinforce') { t = 'Reforço: clique nos seus territórios.'; if (E.firstRound(S)) sub = 'Primeira rodada: todo mundo só reforça, ninguém ataca.'; }
      else if (S.step === 'attack') {
        if (S.pending) t = 'Você tomou ' + E.T[S.pending.to].n + '!';
        else if (ui.from === null) t = 'Ataque: clique num território seu.';
        else if (ui.to === null) t = 'Agora clique no vizinho inimigo.';
        else t = E.T[ui.from].n + ' (' + S.terr[ui.from].a + ') contra ' + E.T[ui.to].n + ' (' + S.terr[ui.to].a + ')';
      } else {
        if (ui.from === null) { t = 'Remanejar: clique de onde saem as tropas.'; sub = 'Só entre vizinhos seus. Cada tropa anda uma vez. Terminou, passe a vez.'; }
        else if (ui.to === null) t = 'Agora clique no vizinho de destino.';
        else t = 'De ' + E.T[ui.from].n + ' pra ' + E.T[ui.to].n;
      }
    } else {
      t = 'Vez de ' + seatName(S.turn) + '.';
      if (me >= 0 && E.count(S, me) === 0) sub = 'Você caiu. Agora é torcer e zoar.';
      if (me < 0) btn = '<button class="btn sm" data-act="room">Sou jogador</button>';
    }
    if (ui.info !== null && S.phase === 'play') sub = terrInfo(ui.info);
    if (offline) sub = 'Sem conexão. Tentando de novo.';
    el.innerHTML = '<div class="txt"><strong></strong><span></span></div>' + btn;
    el.querySelector('strong').textContent = t; el.querySelector('span').textContent = sub;
  }

  var MEDALS = ['🥇', '🥈', '🥉', '🫠'];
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
      '<p>' + (S.why === 'last' ? 'Ficou sozinho no mapa.' : 'Cumpriu o objetivo secreto.') + ' ' + (mine ? 'Pode se gabar no grupo.' : 'A revanche existe pra isso.') + '</p>' +
      '<span class="label">Os objetivos secretos</span><div class="clist">';
    E.active(S).forEach(function (k) { h += '<div><span class="dot sm" style="background:' + COLORS[k] + '"></span><span><b>' + esc(seatName(k)) + '.</b> ' + esc(E.objText(S, S.obj[k])) + '</span></div>'; });
    openSheet('over', h + '</div>' + podioHTML() + placarHTML() +
      (isHost() ? '<button class="btn pri" data-act="rematch">Revanche</button>' : '<p class="hint">Só o anfitrião chama a revanche.</p>') +
      '<button class="btn" data-act="close">Ver o mapa</button>');
  }

  function objSheet() {
    var me = mySeat(); if (me < 0 || !S || !S.obj || !S.obj[me]) return;
    openSheet('obj', '<div class="big">🎯</div><h2>Seu objetivo secreto</h2><p>' + esc(E.objText(S, S.obj[me])) + '</p>' +
      '<p class="hint">' + esc(E.objProgress(S, me)) + '</p><p class="hint">Só você vê isto. Cumpriu, venceu na hora.</p>' +
      '<button class="btn pri" data-act="close">Entendi</button>');
  }

  /* ---------- ações ---------- */
  /* Toda jogada passa por aqui: só vale se ainda for a minha vez quando a gravação acontecer. */
  function act(fn) {
    var me = mySeat();
    return commit(function (s) { if (s.phase !== 'play' || s.turn !== me) return false; if (fn(s) === false) return false; });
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
    if (S.step === 'reinforce') {
      if (x.o !== me) { toast('Reforço só entra em território seu.'); return showInfo(i); }
      var n = ui.per === 0 ? S.pool : Math.min(ui.per, S.pool);
      return act(function (s) { return E.place(s, i, n, Math.random); });
    }
    if (S.step === 'attack') {
      if (S.pending) return;
      if (x.o === me) {
        if (ui.from === i) { ui.from = null; ui.to = null; }
        else if (x.a >= 2 && E.ADJ[i].some(function (j) { return E.canAttack(S, i, j); })) { ui.from = i; ui.to = null; }
        else { toast(x.a < 2 ? 'Com 1 tropa não dá pra atacar.' : 'Daqui não tem inimigo vizinho.'); return showInfo(i); }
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
    act(function (s) { return E.attack(s, f, t, Math.random, all); });
  }
  function stepAmount(d) {
    var max = S.pending ? S.pending.max : (ui.from !== null ? E.movable(S, ui.from) : 1), min = S.pending ? 0 : 1;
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
        var st = E.newRoom(ME, name);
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
      E.active(S).forEach(function (k) { h += '<button class="btn" data-act="claim" data-k="' + k + '"><span class="dot" style="background:' + COLORS[k] + '"></span>Sou ' + esc(seatName(k)) + '</button>'; });
    }
    openSheet('room', h + '<button class="btn sm" data-act="leave">Sair da sala</button><button class="btn" data-act="close">Fechar</button>');
  }

  function rulesSheet() {
    var h = '<h2>Como joga</h2><div class="rules">' +
      '<p><b>Objetivo.</b> Cada um recebe um objetivo secreto. Quem cumprir o seu primeiro vence na hora. Ficar sozinho no mapa também vale.</p>' +
      '<p><b>Sua vez tem 3 partes.</b> Reforço, ataque e remanejamento, nessa ordem.</p>' +
      '<p><b>Reforço.</b> Você ganha metade dos seus territórios em tropas, no mínimo 3. Dominar uma região inteira dá bônus todo turno. Clique nos seus territórios pra colocar.</p>' +
      '<p><b>Ataque.</b> Só se ataca vizinho, e precisa de 2 tropas ou mais. O ataque joga até 3 dados (sempre uma tropa fica em casa), a defesa até 3. Compara o maior com o maior, depois o segundo, depois o terceiro. Empate é da defesa. Quem perde tira uma tropa.</p>' +
      '<p><b>Conquista.</b> Zerou o território inimigo, ele é seu. Uma tropa entra na hora e dá pra levar até 3 no total.</p>' +
      '<p><b>Remanejamento.</b> No fim da vez, mova tropas entre territórios seus que sejam vizinhos. Cada tropa só anda uma vez.</p>' +
      '<p><b>Primeira rodada.</b> Todo mundo só reforça. Ninguém ataca ainda.</p>' +
      '<p><b>Cartas.</b> Conquistou pelo menos um território na vez, ganha uma carta. Três iguais ou três diferentes viram tropas na hora do reforço: 4, depois 6, 8, 10, 12, 15 e daí de 5 em 5. O coringa vale por qualquer uma. Com 5 cartas na mão, a troca é automática.</p></div>' +
      '<span class="label">As regiões e o bônus</span><div class="clist">';
    Object.keys(E.REGIONS).forEach(function (r) { var R = E.REGIONS[r]; h += '<div><span class="dot sm" style="background:' + R.color + '"></span><span><b>' + R.n + '.</b> +' + R.bonus + ' tropas por turno pra quem dominar inteira.</span></div>'; });
    h += '</div><span class="label">As cartas</span><div class="clist">';
    Object.keys(E.CARDS).forEach(function (c) { var K = E.CARDS[c]; h += '<div><span>' + K.e + '</span><span><b>' + K.n + '.</b> ' + (c === 'w' ? 'Vale por qualquer uma das outras.' : 'Um dos três naipes.') + '</span></div>'; });
    openSheet('rules', h + '</div><button class="btn" data-act="close">Entendi</button>');
  }

  function openSheet(kind, html) { ui.sheet = kind; $('sheetBox').innerHTML = html; $('sheet').hidden = false; }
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
    var tg = e.target.closest && e.target.closest('svg [data-t]');
    if (tg && S && S.phase === 'play' && ui.view === 'game') return terrTap(+tg.dataset.t);
    if (e.target.id === 'sheet') { if (ui.sheet !== 'over') closeSheet(); return; }
    var b = e.target.closest && e.target.closest('[data-act]'); if (!b) return;
    var a = b.dataset.act;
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
        var k = s.seats.findIndex(function (x) { return !x; }); if (k < 0) return false;
        s.seats[k] = { pid: ME, name: name };
      }, 5);
    }
    else if (a === 'start') commit(function (s) { if (s.host !== ME || s.phase !== 'lobby' || E.active(s).length < 2) return false; E.newGame(s, Math.random); }, 2);
    else if (a === 'rematch') { closeSheet(); commit(function (s) { if (s.host !== ME || s.phase !== 'over') return false; s.phase = 'lobby'; }); }
    else if (a === 'fx') sendFx(b.dataset.e);
    else if (a === 'voice') voiceToggle();
    else if (a === 'chat') chatSheet();
    else if (a === 'say') chatSend(b.dataset.in);
    else if (a === 'obj') objSheet();
    else if (a === 'trade') act(function (s) { return E.trade(s); });
    else if (a === 'per') { ui.per = +b.dataset.v; updCtrl(); }
    else if (a === 'atk') doAttack(false);
    else if (a === 'atkall') doAttack(true);
    else if (a === 'unsel') { ui.from = null; ui.to = null; render(); }
    else if (a === 'plus') stepAmount(1);
    else if (a === 'minus') stepAmount(-1);
    else if (a === 'tomove') act(function (s) { return E.toMove(s); });
    else if (a === 'pass') act(function (s) { return E.pass(s, Math.random); });
    else if (a === 'adv') {
      var n = ui.amount, won = S.pending ? S.pending.to : null;
      act(function (s) { return E.advance(s, n); }).then(function (ok) {   // já deixa o território novo marcado pra seguir atacando
        if (ok && won !== null && myTurn() && S.step === 'attack' && S.terr[won].a >= 2 && E.ADJ[won].some(function (j) { return E.canAttack(S, won, j); })) { ui.from = won; ui.to = null; render(); }
      });
    }
    else if (a === 'fort') {
      var f = ui.from, t = ui.to, m = ui.amount;
      if (f !== null && t !== null) act(function (s) { return E.fortify(s, f, t, m); }).then(function (ok) { if (ok) { ui.from = null; ui.to = null; render(); } });
    }
    else if (a === 'claim') {
      var k = +b.dataset.k; closeSheet();
      commit(function (s) { if (!s.seats[k] || s.seats.some(function (x) { return x && x.pid === ME; })) return false; if (s.host === s.seats[k].pid) s.host = ME; s.seats[k].pid = ME; }, 2);
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (ui.sheet && ui.sheet !== 'over') closeSheet(); else if (ui.from !== null) { ui.from = null; ui.to = null; if (S && ui.view === 'game') render(); } return; }
    if (e.key !== 'Enter') return;
    if (e.target.id === 'chatIn' || e.target.id === 'sideIn') return chatSend(e.target.id);
    if (e.target.id === 'codeIn') enterRoom(e.target.value);
    else if (e.target.id === 'nameIn') { var b = view.querySelector('[data-act="create"],[data-act="join"]'); if (b) b.click(); }
  });
  document.addEventListener('pointerdown', audio, { passive: true }); // o navegador só libera som depois de um clique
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
