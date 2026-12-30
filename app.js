/* Ludo Treta: tela, sala online e sincronização.
   A partida inteira é um JSON guardado numa linha da tabela ludo_rooms.
   Quem joga grava a nova versão; os outros celulares buscam a cada segundo. */
(function () {
  'use strict';
  var E = window.LudoEngine;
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
  /* Compara o estado de antes com o de agora e toca o que aconteceu. */
  function soundDiff(P, N) {
    if (!N || !N.pieces || N.phase === 'lobby') return;
    var me = N.seats.findIndex(function (x) { return x && x.pid === ME; }), wait = 0;
    var q = function (name) { setTimeout(SND[name], wait); wait += 190; };
    var mineNow = N.phase === 'play' && N.turn === me;
    if (!P || !P.pieces || P.phase === 'lobby') { if (mineNow) q('turn'); return; }
    if (N.lastRoll && (!P.lastRoll || P.lastRoll.id !== N.lastRoll.id) && N.lastRoll.seat !== me) q('dice');
    var used = false, got = false, iced = false, k;
    for (k = 0; k < 4; k++) {
      if (N.hands[k].length < P.hands[k].length) used = true;
      if (k === me && N.hands[k].length > P.hands[k].length) got = true;
      if (N.frozen[k] && !P.frozen[k]) iced = true;
    }
    if (used) q('use');
    if (iced) q('ice');
    if (got) q('card');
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
  var TURN_MS = 30000, EMOJIS = ['😂', '💀', '🤡', '🖕', '🙏', '😡', '🔥'];
  var ui = { view: null, target: null, rolling: false, lastRollId: -1, lastChange: Date.now(), autoT: null, sheet: null, overSeen: false, taps: [] };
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
    if (ui.target && !(myTurn() && S.step === 'roll' && !S.cardPlayed)) ui.target = null;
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
    if (ui.view === 'game' && S && S.pieces) updPlayers();
  }
  function inVoice(k) {
    if (voice.state === 'off') return false;
    if (k === mySeat()) return true;
    return !!(voice.peers[k] && voice.peers[k].pc.connectionState === 'connected');
  }

  /* ---------- avisos grandes: carta usada, carta tirada, sua vez, confete ---------- */
  function popCard(c, top, bottom, color) {
    var K = E.CARDS[c]; if (!K) return;
    var el = document.createElement('div'); el.className = 'cardpop';
    el.innerHTML = '<span class="cp-top"></span><span class="cp-e"></span><span class="cp-n"></span><span class="cp-d"></span>';
    el.querySelector('.cp-top').textContent = top; el.querySelector('.cp-top').style.background = color;
    el.querySelector('.cp-e').textContent = K.e; el.querySelector('.cp-n').textContent = K.n; el.querySelector('.cp-d').textContent = bottom;
    $('fx').appendChild(el); setTimeout(function () { el.remove(); }, 2300);
  }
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
  function eventDiff(P, N) {
    if (!P || !N || !P.pieces || !N.pieces || N.phase === 'lobby' || P.phase === 'lobby') return;
    var me = N.seats.findIndex(function (x) { return x && x.pid === ME; });
    if (N.ev && (!P.ev || P.ev.id !== N.ev.id) && N.seats[N.ev.k]) {
      var who = N.seats[N.ev.k].name, tgt = N.ev.t >= 0 && N.seats[N.ev.t] ? N.seats[N.ev.t].name : '';
      popCard(N.ev.c, who + ' usou', tgt ? 'em ' + tgt : E.CARDS[N.ev.c].d, COLORS[N.ev.k]);
    } else if (me >= 0 && N.hands[me].length > P.hands[me].length) {
      var c = N.hands[me][N.hands[me].length - 1];
      setTimeout(function () { popCard(c, 'Você tirou', E.CARDS[c].d, COLORS[me]); }, 500);
    }
    var nr = (N.rank || []).length, pr = (P.rank || []).length;
    if (N.phase === 'play' && nr > pr) {   // alguém terminou e o jogo segue
      var fk = N.rank[nr - 1];
      banner(nr + 'º LUGAR'); confetti(); SND.win();
      toast(N.seats[fk].name + (nr === 1 ? ' venceu! O jogo segue pelos outros lugares.' : ' fechou em ' + nr + 'º lugar.'));
    }
    if (N.phase === 'play' && N.turn === me && P.turn !== me) setTimeout(function () { banner('SUA VEZ'); }, N.ev && (!P.ev || P.ev.id !== N.ev.id) ? 1500 : 250);
  }

  /* ---------- relógio de vez: 30 segundos, depois o jogo joga por você ---------- */
  function restartTimer() {
    var t = $('timer'); if (!t) return;
    var on = S && S.phase === 'play';
    t.hidden = !on;
    if (on) { t.style.setProperty('--tc', COLORS[S.turn]); t.innerHTML = '<i></i>'; }
  }
  function timerTick() {
    if (!S || S.phase !== 'play' || ui.view !== 'game' || busy || ui.rolling) return;
    var me = mySeat(), el = Date.now() - ui.lastChange;
    if (me < 0) return;
    if (S.turn === me) {
      if (el > TURN_MS - 5500 && el <= TURN_MS) SND.tick();
      if (el <= TURN_MS) return;
      ui.target = null; closeSheetIf('card');
      if (S.step === 'roll') { render(); doRoll(); }
      else { var L = E.legalMoves(S); if (L.length) doMove(L[Math.floor(Math.random() * L.length)]); }
      return;
    }
    // quem está na vez sumiu: depois de uma folga, outro celular joga por ele (um de cada vez, pela ordem da mesa)
    var act = E.active(S), rank = (act.indexOf(me) - act.indexOf(S.turn) + act.length) % act.length;
    if (el > TURN_MS + 4000 + rank * 2500) {
      var t0 = S.turn, st0 = S.step, r0 = S.rollId;
      ui.lastChange = Date.now() - TURN_MS; // se não der certo, tenta de novo depois de outra folga
      commit(function (s) { if (s.phase !== 'play' || s.turn !== t0 || s.step !== st0 || s.rollId !== r0) return false; E.timeout(s, Math.random); });
    }
  }

  /* ---------- geometria do tabuleiro (150 x 150, casa de 10) ---------- */
  /* VR gira a vista em quartos de volta: cada celular mostra a própria casinha no canto inferior esquerdo.
     O jogo é o mesmo pra todos, só muda o ângulo de quem olha. */
  var VR = 0;
  function rot(x, y, k) { k = (k + VR) % 4; return k === 0 ? [x, y] : k === 1 ? [150 - y, x] : k === 2 ? [150 - x, 150 - y] : [y, 150 - x]; }
  function sqXY(g) {
    var k = Math.floor(g / 13), i = g % 13, c, r;
    if (i < 6) { c = -1; r = i; } else if (i === 6) { c = 0; r = 5; } else { c = 1; r = 12 - i; }
    return rot(75 + c * 10, 55 - r * 10, k);
  }
  var SLOTS = [[111, 21], [129, 21], [111, 39], [129, 39]];
  function pieceXY(k, p, i) {
    if (p === null) return rot(SLOTS[i][0], SLOTS[i][1], k);
    if (p <= 50) return sqXY(E.gsq(k, p));
    if (p < E.GOAL) return rot(75, 5 + (p - 50) * 10, k);
    return rot(75 + (i - 1.5) * 3.6, 66.3, k);
  }

  function boardSVG() {
    var h = '<rect x="-1" y="2.4" width="152" height="152" rx="9" fill="var(--ink)" stroke="var(--ink)" stroke-width="1.6"/>' +
      '<rect x="-1" y="-1" width="152" height="152" rx="9" fill="var(--paper)" stroke="var(--ink)" stroke-width="1.6"/>';
    var k, i, g, j, xy;
    for (k = 0; k < 4; k++) {
      var b = rot(120, 30, k);
      h += '<g class="base" data-base="' + k + '"><rect x="' + (b[0] - 27) + '" y="' + (b[1] - 27) + '" width="54" height="54" rx="8" fill="' + COLORS[k] + '" stroke="var(--ink)" stroke-width="1"/>' +
        '<rect x="' + (b[0] - 18.5) + '" y="' + (b[1] - 21) + '" width="37" height="38" rx="7" fill="#fff" stroke="var(--ink)" stroke-width=".8"/>';
      for (i = 0; i < 4; i++) { xy = pieceXY(k, null, i); h += '<circle cx="' + xy[0] + '" cy="' + (xy[1] - 1.5) + '" r="5.2" fill="' + COLORS[k] + '" fill-opacity=".22" stroke="var(--ink)" stroke-width=".5"/>'; }
      h += '<text class="blabel" data-label="' + k + '" x="' + b[0] + '" y="' + (b[1] + 23.6) + '"></text></g>';
    }
    for (g = 0; g < 52; g++) {
      xy = sqXY(g); k = Math.floor(g / 13); i = g % 13;
      var fill = i === 8 ? COLORS[k] : E.isCardSq(g) ? 'var(--ink)' : '#fff';
      h += '<rect class="sq" x="' + (xy[0] - 5) + '" y="' + (xy[1] - 5) + '" width="10" height="10" style="fill:' + fill + '"/>';
      if (E.isSafe(g)) h += '<text x="' + xy[0] + '" y="' + (xy[1] + 2.3) + '" font-size="6.5" text-anchor="middle" fill="var(--ink)" fill-opacity="' + (i === 8 ? '.5' : '.3') + '">★</text>';
      if (E.isCardSq(g)) h += '<text x="' + xy[0] + '" y="' + (xy[1] + 2.4) + '" font-size="6.6" text-anchor="middle" fill="var(--c1)" style="font-family:var(--display)">?</text>';
    }
    for (k = 0; k < 4; k++) {
      for (j = 1; j <= 5; j++) { xy = rot(75, 5 + j * 10, k); h += '<rect class="sq" x="' + (xy[0] - 5) + '" y="' + (xy[1] - 5) + '" width="10" height="10" style="fill:' + COLORS[k] + '"/>'; }
      var a = rot(60, 60, k), c2 = rot(90, 60, k);
      h += '<polygon points="' + a.join(',') + ' ' + c2.join(',') + ' 75,75" fill="' + COLORS[k] + '" stroke="var(--ink)" stroke-width=".55"/>';
    }
    return h + '<g id="marks"></g><g class="pcs" id="pcs"></g>';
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
      '<p class="hero">Ludo com <em>cartas</em> e zero piedade.</p>' +
      '<p class="sub">Cada um no seu celular. Crie a sala, mande o link e comece a perder amigos.</p>' +
      '<div class="card stack"><label class="label" for="nameIn">Seu nome</label>' +
      '<input id="nameIn" class="field" maxlength="12" autocomplete="off" placeholder="Como te chamam na mesa">' +
      '<button class="btn pri" data-act="create">Criar sala</button></div>' +
      '<div class="card stack"><label class="label" for="codeIn">Já tem um código?</label><div class="row">' +
      '<input id="codeIn" class="field grow" maxlength="4" autocomplete="off" autocapitalize="characters" placeholder="ABCD">' +
      '<button class="btn dark" data-act="enter">Entrar</button></div></div></section>';
    $('nameIn').value = store.get('ludo_name') || '';
  }

  function renderLobby() {
    ui.view = 'lobby'; closeSheetIf('over');
    var me = mySeat(), n = E.active(S).length, hostSeat = S.seats.find(function (x) { return x && x.pid === S.host; });
    var wa = 'https://wa.me/?text=' + encodeURIComponent('Bora jogar Ludo Treta? Entra na minha sala: ' + shareLink());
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
      h += '<span class="label">Peças por jogador</span><div class="seg">';
      [2, 3, 4].forEach(function (v) { h += '<button data-act="pieces" data-v="' + v + '" aria-pressed="' + (S.opts.pieces === v) + '">' + v + '</button>'; });
      h += '</div><p class="hint">Com 2 a partida voa. Com 4 dá tempo de criar inimizade.</p>' +
        '<button class="btn pri" data-act="start"' + (n < 2 ? ' disabled' : '') + '>' + (n < 2 ? 'Esperando mais alguém entrar' : 'Começar partida') + '</button>';
    } else if (me >= 0) h += '<p class="hint">Esperando ' + esc(hostSeat ? hostSeat.name : 'o anfitrião') + ' começar a partida.</p>';
    h += '<button class="btn sm" data-act="leave">Sair da sala</button></div></section>';
    keepInput(function () { view.innerHTML = h; });
  }

  var pcEl = {}, shown = {}, STEP = 135;
  function renderGame() {
    var seat = mySeat(), vr = seat >= 0 ? (6 - seat) % 4 : 0;
    if (vr !== VR) { VR = vr; ui.view = null; }   // mudou o ângulo: redesenha o tabuleiro
    if (ui.view !== 'game') {
      ui.view = 'game'; pcEl = {}; shown = {};
      view.innerHTML = '<section class="game"><div class="players" id="players"></div>' +
        '<div class="boardwrap"><svg id="board" viewBox="-3 -3 156 159" role="img" aria-label="Tabuleiro">' + boardSVG() + '</svg></div>' +
        '<div class="panel"><div class="timer" id="timer" hidden></div><div class="status" id="status"></div><div class="play"><button class="die" id="die" data-act="roll" aria-label="Jogar o dado"></button><div class="hand" id="hand"></div></div>' +
        '<div class="react" id="react"><button id="btnVoice" class="voice off" data-act="voice" aria-label="Entrar na voz">🎙️</button>' + EMOJIS.map(function (e) { return '<button data-act="fx" data-e="' + e + '" aria-label="Mandar ' + e + '">' + e + '</button>'; }).join('') +
        '<button id="btnChat" class="chatbtn" data-act="chat" aria-label="Abrir o chat">💬</button></div></div>' +
        '<aside class="side" id="side"><span class="label">Chat da mesa</span><div class="chatlog" id="sideLog"></div>' +
        '<div class="row"><input id="sideIn" class="field grow" maxlength="80" autocomplete="off" enterkeyhint="send" placeholder="Fala aí"><button class="btn pri" data-act="say" data-in="sideIn">Enviar</button></div></aside></section>';
      chatList();
      restartTimer();
    }
    $('react').hidden = mySeat() < 0;
    updChatBtn();
    var vb = $('btnVoice'); if (vb) { vb.className = 'voice ' + voice.state; vb.textContent = voice.state === 'muted' ? '🔇' : '🎙️'; }
    updPlayers(); updPieces(); updDie(); updHand(); updStatus(); updOver(); maybeAuto();
  }

  function updPlayers() {
    var h = '';
    E.active(S).forEach(function (k) {
      var home = S.pieces[k].filter(function (p) { return p === E.GOAL; }).length, pos = (S.rank || []).indexOf(k);
      h += '<div class="pl' + (S.turn === k && S.phase === 'play' ? ' on' : '') + (S.frozen[k] ? ' ice' : '') + '"><span class="dot" style="background:' + COLORS[k] + '"></span><b>' +
        esc(seatName(k)) + '</b>' + (S.seats[k].pid === ME ? '<span class="eu">eu</span>' : '') + '<i>' + (inVoice(k) ? '🎙️ ' : '') + (pos >= 0 ? MEDALS[pos] + ' ' + (pos + 1) + 'º' : (S.frozen[k] ? '🧊 ' : '') + '🏠' + home + ' 🃏' + S.hands[k].length) + '</i></div>';
    });
    $('players').innerHTML = h;
    for (var k = 0; k < 4; k++) {
      var base = view.querySelector('[data-base="' + k + '"]'), lab = view.querySelector('[data-label="' + k + '"]');
      base.classList.toggle('off', !S.seats[k]);
      base.classList.toggle('turn', S.phase === 'play' && S.turn === k);
      lab.textContent = S.seats[k] ? seatName(k) : '';
    }
  }

  /* Bichinhos: cada peça tem olho, pisca, pula casa por casa e sai rodopiando quando é capturada. */
  function stopAnim(el) { clearTimeout(el._t); el._busy = false; el.classList.remove('hopping', 'hop'); }
  function runHop(el, path, goal) {
    stopAnim(el); el._busy = true; el.classList.add('hopping');
    if (el.parentNode.lastChild !== el) el.parentNode.appendChild(el);
    var n = 0;
    (function step() {
      var xy = path[n];
      el.style.transform = 'translate(' + xy[0] + 'px,' + xy[1] + 'px) scale(1)';
      el.classList.remove('hop'); el.getBoundingClientRect(); el.classList.add('hop');
      SND.step(n); n++;
      el._t = setTimeout(n < path.length ? step : function () {
        stopAnim(el);
        if (goal) { el.classList.add('yay'); SND.home(); setTimeout(function () { el.classList.remove('yay'); }, 700); }
        if (ui.view === 'game' && S) updPieces();
      }, STEP);
    })();
  }

  function updPieces() {
    var layer = $('pcs'), me = mySeat();
    var legal = myTurn() && S.step === 'move' && !busy ? E.legalMoves(S) : [];
    var tg = ui.target ? E.targets(S, ui.target.c) : null;
    var items = [], spots = {}, seen = {}, fresh = S.lastRoll === null;
    var hops = [], victims = [], slid = false;
    E.active(S).forEach(function (k) {
      S.pieces[k].forEach(function (p, i) {
        var xy = pieceXY(k, p, i);
        var key = (p === null || p === E.GOAL) ? 'u' + k + '_' + i : Math.round(xy[0]) + '_' + Math.round(xy[1]);
        (spots[key] = spots[key] || []).push(items.length);
        items.push({ k: k, i: i, p: p, xy: xy, key: key });
      });
    });
    var top = [];
    items.forEach(function (it, idx) {
      var grp = spots[it.key], n = grp.length, j = grp.indexOf(idx), off = [0, 0], sc = 1;
      if (it.p === E.GOAL) sc = 0.55;
      else if (it.p === null) off = [0, -1.5];
      else if (n === 2) { off = [j ? 2.3 : -2.3, 0]; sc = 0.78; }
      else if (n === 3) { off = [[-2.3, -2], [2.3, -2], [0, 2.3]][j]; sc = 0.7; }
      else if (n >= 4) { off = [[-2.4, -2.4], [2.4, -2.4], [-2.4, 2.4], [2.4, 2.4]][j % 4]; sc = 0.62; }
      var id = it.k + '_' + it.i, el = pcEl[id], was = shown[id];
      seen[id] = 1; shown[id] = it.p;
      var tf = 'translate(' + (it.xy[0] + off[0]) + 'px,' + (it.xy[1] + off[1]) + 'px) scale(' + sc + ')';
      if (!el) {
        el = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        el.setAttribute('class', 'pc'); el.dataset.k = it.k; el.dataset.i = it.i;
        var shape = '<ellipse cy="3.4" rx="3.6" ry="1.25"/><path d="M-3.1 3.4Q-2.8 .6-1.3-1L1.3-1Q2.8 .6 3.1 3.4Z"/><circle cy="-2.9" r="2.9"/>';
        el.innerHTML = '<circle r="6.5" fill="transparent"/><g class="in"><g class="sh" transform="translate(0 1)">' + shape + '</g><g class="body" fill="' + COLORS[it.k] + '">' + shape + '</g>' +
          '<ellipse class="shine" cx="-1" cy="-3.9" rx="1" ry=".7"/><ellipse class="maw" cy="-1.5" rx="1.4" ry="1.05"/></g><circle class="shield" cy="-.4" r="5.6"/><circle class="ring" cy="-.4" r="5.6"/>';
        el.style.transform = tf; layer.appendChild(el); pcEl[id] = el;
      } else if (was !== undefined && was !== it.p && !fresh) {
        if (it.p === null) victims.push(el);
        else if (was === null && it.p === 0) hops.push({ el: el, path: [pieceXY(it.k, 0, it.i)], goal: false });
        else if (was !== null && it.p > was && it.p - was <= 12) {
          var path = []; for (var q = was + 1; q <= it.p; q++) path.push(pieceXY(it.k, q, it.i));
          hops.push({ el: el, path: path, goal: it.p === E.GOAL });
        } else { stopAnim(el); el.style.transform = tf; slid = true; }
      } else if (!el._busy) el.style.transform = tf;
      var can = !ui.target && it.k === me && legal.indexOf(it.i) >= 0;
      var isT = false, sel = false;
      if (ui.target) {
        if (ui.target.stage === 'own') isT = it.k === me && tg.own.indexOf(it.i) >= 0;
        else { isT = tg.opp.some(function (x) { return x.k === it.k && x.i === it.i; }); sel = it.k === me && it.i === ui.target.own; }
      }
      el.classList.toggle('can', can); el.classList.toggle('tgt', isT); el.classList.toggle('sel', sel);
      el.classList.toggle('prot', E.onTrack(it.p) && E.shielded(S, it.k, it.i));
      el.classList.toggle('party', S.phase === 'over' && it.k === S.winner);
      if (can || isT) top.push(el);
    });
    Object.keys(pcEl).forEach(function (id) { if (!seen[id]) { stopAnim(pcEl[id]); pcEl[id].remove(); delete pcEl[id]; delete shown[id]; } });
    top.forEach(function (el) { if (!el._busy && layer.lastChild !== el) layer.appendChild(el); });

    // mostra onde cada peça vai cair
    var mk = '';
    if (!ui.target) legal.forEach(function (i) {
      var p0 = S.pieces[me][i], xy = pieceXY(me, p0 === null ? 0 : p0 + S.roll * S.mult, i);
      mk += '<g class="mark" data-i="' + i + '" style="transform:translate(' + xy[0] + 'px,' + xy[1] + 'px)"><circle r="6" fill="transparent"/><circle class="m1" r="3.4" fill="' + COLORS[me] + '"/></g>';
    });
    $('marks').innerHTML = mk;

    var wait = 0;
    hops.forEach(function (h) { wait = Math.max(wait, h.path.length * STEP); runHop(h.el, h.path, h.goal); });
    if (slid) SND.move();
    var eater = hops.length ? hops[0].el : null;
    victims.forEach(function (el, n) {
      stopAnim(el); el._busy = true;   // espera quem capturou chegar, leva a mordida e sai rodopiando pra base
      var fly = function () {
        el.classList.remove('eaten'); if (eater) eater.classList.remove('chomp');
        el._busy = false; el.classList.add('ouch');
        if (!n) { SND.capture(); var bd = $('board'); if (bd) { bd.classList.remove('quake'); bd.getBoundingClientRect(); bd.classList.add('quake'); } }
        if (ui.view === 'game' && S) updPieces();
        setTimeout(function () { el.classList.remove('ouch'); }, 650);
      };
      el._t = setTimeout(function () {
        if (!eater) return fly();
        el.classList.add('eaten'); eater.classList.add('chomp');
        if (!n) {
          SND.chomp();
          var m = /translate\(([-\d.]+)px,\s*([-\d.]+)px/.exec(el.style.transform), t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          if (m) { t.setAttribute('class', 'nhac'); t.setAttribute('x', m[1]); t.setAttribute('y', +m[2] - 6); t.textContent = 'NHAC!'; layer.appendChild(t); setTimeout(function () { t.remove(); }, 800); }
        }
        el._t = setTimeout(fly, 480);
      }, wait + 60);
    });
  }

  var PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function pips(v) { var h = ''; for (var i = 0; i < 9; i++) h += '<u' + (PIPS[v].indexOf(i) >= 0 ? ' class="p"' : '') + '></u>'; return h; }
  /* Dado em cubo de verdade: seis faces no espaço, e ele gira até a face sorteada. */
  var FACE_ROT = { 1: [0, 0], 2: [90, 0], 3: [0, -90], 4: [0, 90], 5: [-90, 0], 6: [0, 180] }, dieSpin = 0, dieShown = 0;
  function cubeHTML() {
    var h = '<span class="stage"><span class="cube" id="cube">';
    for (var v = 1; v <= 6; v++) h += '<span class="core f' + v + '"></span><span class="face f' + v + '">' + pips(v) + '</span>';
    return h + '</span></span><span class="x2" id="x2" hidden>x2</span>';
  }
  function setDie(v, spin) {
    var c = $('cube'); if (!c) return;
    if (spin) {
      dieSpin++;
      var st = c.parentNode; st.classList.remove('land'); clearTimeout(ui.landT);
      ui.landT = setTimeout(function () { st.classList.add('land'); }, 880);
    } else if (v === dieShown && c.style.transform) return;
    dieShown = v;
    c.style.transition = spin ? 'transform .9s cubic-bezier(.15,.8,.25,1)' : 'none';
    c.style.transform = 'rotateX(' + (FACE_ROT[v][0] + 720 * dieSpin) + 'deg) rotateY(' + (FACE_ROT[v][1] + 720 * dieSpin) + 'deg)';
  }
  function canRoll() { return myTurn() && S.step === 'roll' && !ui.rolling && !busy && !ui.target; }
  function updDie() {
    var d = $('die'), ready = myTurn() && S.step === 'roll' && !ui.rolling && !ui.target;
    if (!$('cube')) { d.innerHTML = cubeHTML(); dieShown = 0; }
    if (ui.rolling) return;
    var lr = S.lastRoll;
    if (lr && lr.id !== ui.lastRollId && ui.lastRollId !== -1) setDie(lr.v, true); else setDie(lr ? lr.v : 1, false);
    ui.lastRollId = lr ? lr.id : -2;
    d.disabled = !ready;
    d.classList.toggle('go', ready);
    d.style.setProperty('--dc', ready ? '#ffc531' : (lr ? COLORS[lr.seat] : '#fff'));
    $('x2').hidden = !(ready ? S.mult === 2 : (lr && lr.x2));
  }

  function updHand() {
    var me = mySeat(), el = $('hand'), h = '';
    if (me < 0) { el.innerHTML = '<div class="pc-card slot" style="grid-column:1/-1">Você está assistindo</div>'; return; }
    for (var i = 0; i < E.HAND_MAX; i++) {
      var c = S.hands[me][i];
      if (!c) { h += '<div class="pc-card slot">' + (i === 0 && !S.hands[me].length ? 'sem cartas' : '') + '</div>'; continue; }
      h += '<button class="pc-card' + (E.playable(S, me, c) ? ' ok' : '') + '" data-act="card" data-hi="' + i + '"><span class="e">' + E.CARDS[c].e + '</span><span class="n">' + E.CARDS[c].n + '</span></button>';
    }
    el.innerHTML = h;
  }

  function updStatus() {
    var me = mySeat(), el = $('status'), t, sub = S.log[0] || '', btn = '';
    if (S.phase === 'over') { t = seatName(S.winner) + ' venceu!'; }
    else if (ui.target) {
      t = ui.target.stage === 'own' ? 'Toque numa peça sua.' : 'Toque numa peça rival.';
      sub = E.CARDS[ui.target.c].n; btn = '<button class="btn sm" data-act="cancel">Cancelar</button>';
    } else if (S.turn === me) {
      if (S.step === 'roll') t = S.tries ? 'Tenta de novo! Jogada ' + (S.tries + 1) + ' de 3.' : S.cardPlayed ? 'Agora jogue o dado.' : 'Sua vez! Jogue o dado.';
      else t = E.legalMoves(S).length ? 'Você anda ' + S.roll * S.mult + '. Toque na peça.' : 'Tirou ' + S.roll + '. Nada pra mover.';
    } else {
      t = 'Vez de ' + seatName(S.turn) + '.';
      var mp = (S.rank || []).indexOf(me); if (mp >= 0) sub = 'Você já fechou em ' + (mp + 1) + 'º. Agora é só torcer e zoar.';
      if (me < 0) btn = '<button class="btn sm" data-act="room">Sou jogador</button>';

    }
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
    var mine = S.winner === mySeat(), myPos = (S.rank || []).indexOf(mySeat()), n = (S.rank || []).length;
    confetti();
    openSheet('over', '<div class="big">🏆</div><h2>' + esc(seatName(S.winner)) + ' venceu!</h2>' +
      '<p>' + (mine ? 'Você levou todo mundo pra casa. Pode se gabar no grupo.' : myPos === n - 1 && n > 2 ? 'Você fechou a fila. Alguém tinha que segurar a lanterna.' : myPos > 0 ? 'Você ficou em ' + (myPos + 1) + 'º. A revanche existe pra isso.' : 'Dessa vez não deu. A revanche existe pra isso.') + '</p>' +
      podioHTML() + placarHTML() +
      (isHost() ? '<button class="btn pri" data-act="rematch">Revanche</button>' : '<p class="hint">Só o anfitrião chama a revanche.</p>') +
      '<button class="btn" data-act="close">Ver o tabuleiro</button>');
  }

  /* Quando só existe uma jogada possível (ou nenhuma), o jogo anda sozinho. */
  function maybeAuto() {
    clearTimeout(ui.autoT);
    if (!myTurn() || S.step !== 'move') return;
    var me = mySeat(), L = E.legalMoves(S);
    if (!L.length) {
      ui.autoT = setTimeout(function () {
        commit(function (s) { if (s.phase !== 'play' || s.turn !== me || s.step !== 'move' || E.legalMoves(s).length) return false; E.pass(s); })
          .then(function (ok) { if (!ok) setTimeout(function () { if (S) maybeAuto(); }, 2000); });
      }, 1300);
    } else if (new Set(L.map(function (i) { return S.pieces[me][i]; })).size === 1) {
      ui.autoT = setTimeout(function () { doMove(L[0]).then(function (ok) { if (!ok) setTimeout(function () { if (S) maybeAuto(); }, 2000); }); }, 800);
    }
  }

  /* ---------- ações ---------- */
  function doMove(i) {
    var me = mySeat();
    clearTimeout(ui.autoT);
    return commit(function (s) { if (s.phase !== 'play' || s.turn !== me || s.step !== 'move') return false; if (!E.move(s, i, Math.random)) return false; });
  }

  /* Mão boa: ligada sozinha pra quem entra como Victor. Os 5 toques no logo ligam ou desligam neste aparelho. */
  function maoBoa() {
    var v = store.get('ludo_mao'), me = mySeat();
    if (v === '1' || v === '0') return v === '1';
    return me >= 0 && /^victor$/i.test(seatName(me).trim());
  }

  function doRoll() {
    if (!canRoll()) return;
    var me = mySeat(), d = $('die');
    var v = 1 + Math.floor(Math.random() * 6);
    if (maoBoa() && Math.random() < 0.18) v = 6;
    ui.rolling = true; d.disabled = true; d.classList.remove('go');
    audio(); SND.dice(); setDie(v, true);
    setTimeout(function () {
      commit(function (s) { if (s.phase !== 'play' || s.turn !== me || s.step !== 'roll') return false; E.roll(s, v); })
        .then(function () { ui.rolling = false; if (S) { ui.lastRollId = S.lastRoll ? S.lastRoll.id : -2; render(); } });
    }, 880);
  }

  function useCard(hi, arg) {
    var me = mySeat();
    ui.target = null; closeSheet();
    return commit(function (s) { if (s.turn !== me) return false; if (!E.playCard(s, hi, arg)) return false; })
      .then(function (ok) { if (!ok) { toast('Não deu pra usar essa carta agora.'); render(); } });
  }

  function cardSheet(hi) {
    var me = mySeat(), c = S.hands[me][hi]; if (!c) return;
    var K = E.CARDS[c], ok = E.playable(S, me, c), why = '';
    if (!ok) why = !myTurn() ? 'Guarde pra sua vez.' : S.step !== 'roll' ? 'Carta só vale antes de jogar o dado.' : S.cardPlayed ? 'Só uma carta por vez.' : 'Sem alvo pra essa carta agora.';
    openSheet('card', '<div class="big">' + K.e + '</div><h2>' + K.n + '</h2><p>' + K.d + '</p>' +
      (ok ? '<button class="btn pri" data-act="use" data-hi="' + hi + '">Usar agora</button>' : '<p class="hint">' + why + '</p>') +
      '<button class="btn" data-act="close">Fechar</button>');
  }

  function startUse(hi) {
    var me = mySeat(), c = S.hands[me][hi];
    if (!c || !E.playable(S, me, c)) return closeSheet();
    var h, t = E.targets(S, c);
    if (c === 'viciado') {
      h = '<h2>Que número você quer?</h2><div class="nums">';
      for (var n = 1; n <= 6; n++) h += '<button class="btn" data-act="num" data-hi="' + hi + '" data-n="' + n + '">' + n + '</button>';
      return openSheet('card', h + '</div><button class="btn" data-act="close">Cancelar</button>');
    }
    if (c === 'gelo') {
      h = '<h2>Quem vai pro gelo?</h2>';
      t.seats.forEach(function (k) { h += '<button class="btn" data-act="ice" data-hi="' + hi + '" data-k="' + k + '"><span class="dot" style="background:' + COLORS[k] + '"></span>' + esc(seatName(k)) + '</button>'; });
      return openSheet('card', h + '<button class="btn" data-act="close">Cancelar</button>');
    }
    if (c === 'escudo' || c === 'troca') { ui.target = { hi: hi, c: c, stage: 'own', own: null }; closeSheet(); return render(); }
    if (c === 're' || c === 'despejo') { ui.target = { hi: hi, c: c, stage: 'opp', own: null }; closeSheet(); return render(); }
    useCard(hi, {});
  }

  function pieceTap(k, i) {
    var me = mySeat();
    if (ui.target) {
      var t = E.targets(S, ui.target.c);
      if (ui.target.stage === 'own') {
        if (k !== me || t.own.indexOf(i) < 0) return;
        if (ui.target.c === 'escudo') return useCard(ui.target.hi, { own: i });
        ui.target.own = i; ui.target.stage = 'opp'; return render();
      }
      if (!t.opp.some(function (x) { return x.k === k && x.i === i; })) return;
      return useCard(ui.target.hi, { own: ui.target.own, opp: { k: k, i: i } });
    }
    if (k === me && myTurn() && S.step === 'move' && E.legalMoves(S).indexOf(i) >= 0) doMove(i);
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
      else if (S.game) { toast('Essa sala é de outro jogo.'); leaveLocal(); }   // sala do Domínio Treta aberta no Ludo
      else setUrl(code);
    } catch (e) { netErr(); }
  }

  function leaveLocal() { voiceOff(); chat.log = []; chat.unread = 0; CODE = null; S = null; V = -1; FXV = -1; ui.prev = null; ui.view = null; ui.target = null; closeSheet(); setUrl(null); render(); }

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
      '<p><b>Objetivo.</b> Dar a volta no tabuleiro e levar todas as suas peças pro centro antes dos outros. Quem chega primeiro vence, e o jogo continua pra definir 2º, 3º e 4º lugar.</p>' +
      '<p><b>Dado.</b> Você anda o que tirar. Com 6 você pode tirar peça da base e ainda joga de novo.</p>' +
      '<p><b>Captura.</b> Caiu em cima de um rival, ele volta pra base, você ganha uma carta e joga de novo. Nas casas com estrela ninguém é capturado.</p>' +
      '<p><b>Cartas.</b> Parou numa casa preta com interrogação, tirou carta. Dá pra segurar 3 e usar 1 por vez, sempre antes de jogar o dado.</p>' +
      '<p><b>Chegada.</b> Precisa do número exato pra entrar no centro. Cada peça que chega dá mais uma jogada.</p></div>' +
      '<span class="label">As cartas</span><div class="clist">';
    Object.keys(E.CARDS).forEach(function (c) { var K = E.CARDS[c]; h += '<div><span>' + K.e + '</span><span><b>' + K.n + '.</b> ' + K.d + '</span></div>'; });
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
    try { if (!muted && navigator.vibrate && e.target.closest && e.target.closest('button,.pc,.mark')) navigator.vibrate(8); } catch (err) {}
    var mark = e.target.closest && e.target.closest('.mark');
    if (mark && S && S.phase === 'play') return pieceTap(mySeat(), +mark.dataset.i);
    var pc = e.target.closest && e.target.closest('.pc');
    if (pc && S && S.phase === 'play') return pieceTap(+pc.dataset.k, +pc.dataset.i);
    if (e.target.id === 'sheet') { if (ui.sheet !== 'over') closeSheet(); return; }
    var b = e.target.closest && e.target.closest('[data-act]'); if (!b) return;
    var a = b.dataset.act, me = mySeat();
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
        var k = [2, 1, 3, 0].find(function (q) { return !s.seats[q]; }); if (k === undefined) return false; // com 2, um de frente pro outro
        s.seats[k] = { pid: ME, name: name };
      }, 5);
    }
    else if (a === 'pieces') commit(function (s) { if (s.host !== ME || s.phase !== 'lobby') return false; s.opts.pieces = +b.dataset.v; }, 3);
    else if (a === 'start') commit(function (s) { if (s.host !== ME || s.phase !== 'lobby' || E.active(s).length < 2) return false; E.newGame(s, Math.random); }, 2);
    else if (a === 'rematch') { closeSheet(); commit(function (s) { if (s.host !== ME || s.phase !== 'over') return false; s.phase = 'lobby'; }); }
    else if (a === 'roll') doRoll();
    else if (a === 'fx') sendFx(b.dataset.e);
    else if (a === 'voice') voiceToggle();
    else if (a === 'chat') chatSheet();
    else if (a === 'say') chatSend(b.dataset.in);
    else if (a === 'card') cardSheet(+b.dataset.hi);
    else if (a === 'use') startUse(+b.dataset.hi);
    else if (a === 'num') useCard(+b.dataset.hi, { n: +b.dataset.n });
    else if (a === 'ice') useCard(+b.dataset.hi, { seat: +b.dataset.k });
    else if (a === 'cancel') { ui.target = null; render(); }
    else if (a === 'skip') commit(function (s) { if (s.host !== ME || s.phase !== 'play' || s.turn === me) return false; E.skip(s); });
    else if (a === 'claim') {
      var k = +b.dataset.k; closeSheet();
      commit(function (s) { if (!s.seats[k] || s.seats.some(function (x) { return x && x.pid === ME; })) return false; if (s.host === s.seats[k].pid) s.host = ME; s.seats[k].pid = ME; }, 2);
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'chatIn' || e.target.id === 'sideIn') return chatSend(e.target.id);
    if (e.target.id === 'codeIn') enterRoom(e.target.value);
    else if (e.target.id === 'nameIn') { var b = view.querySelector('[data-act="create"],[data-act="join"]'); if (b) b.click(); }
  });
  document.addEventListener('pointerdown', audio, { passive: true }); // o navegador só libera som depois de um toque
  document.addEventListener('visibilitychange', function () { if (!document.hidden && CODE && !busy) pull().catch(function () {}); });


  $('logo').addEventListener('click', function () {
    var now = Date.now(); ui.taps = ui.taps.filter(function (t) { return now - t < 2000; }); ui.taps.push(now);
    if (ui.taps.length >= 5) { ui.taps = []; var on = !maoBoa(); store.set('ludo_mao', on ? '1' : '0'); toast(on ? 'Mão boa ligada 🤫' : 'Mão boa desligada'); }
  });

  setInterval(function () {
    if (!CODE || busy || document.hidden) return;
    pull().catch(function () { if (!offline) { offline = true; if (ui.view === 'game') updStatus(); } });
    timerTick();
    voicePoll();
  }, 1200);

  var boot = (qs.get('sala') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (boot.length >= 4) enterRoom(boot); else render();
})();
