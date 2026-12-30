/* Domínio Treta: regras do jogo. Funções puras que alteram o estado recebido.
   Jogo de conquista de território no molde clássico do gênero: reforço, ataque no dado,
   remanejamento, cartas que viram tropas e objetivo secreto. O mapa, os nomes, as cartas
   e os objetivos são originais. */
(function (root) {
  'use strict';

  var REGIONS = {
    A: { n: 'Serra do Fiado',    bonus: 2, color: '#ff8fd0' },
    B: { n: 'Costa do Rolê',     bonus: 3, color: '#2fd6d9' },
    C: { n: 'Planalto da Treta', bonus: 5, color: '#ffffff' },
    D: { n: 'Vale do Perrengue', bonus: 3, color: '#c98a5a' },
    E: { n: 'Baía do Sossego',   bonus: 4, color: '#a98bff' }
  };
  /* Cada território: nome, região, coluna e linha numa grade de hexágonos (linhas ímpares deslocadas meia casa).
     A grade só serve de esqueleto: a tela entorta as bordas pra virar mapa. */
  var T = [
    ['Fiado', 'A', 0, 0], ['Calote', 'A', 1, 0], ['Boleto', 'A', 0, 1], ['Pindaíba', 'A', 1, 1], ['Vaquinha', 'A', 1, 2],
    ['Rolê', 'B', 5, 0], ['Balada', 'B', 6, 0], ['Pagode', 'B', 5, 1], ['Churras', 'B', 6, 1], ['Praia', 'B', 7, 1], ['Ressaca', 'B', 6, 2],
    ['Indireta', 'C', 3, 1], ['Fofoca', 'C', 2, 2], ['Treta', 'C', 3, 2], ['Barraco', 'C', 4, 2], ['Climão', 'C', 2, 3], ['Textão', 'C', 3, 3],
    ['Busão', 'D', 0, 3], ['Fila', 'D', 0, 4], ['Perrengue', 'D', 1, 4], ['Gambiarra', 'D', 2, 4], ['Sufoco', 'D', 0, 5], ['Aperto', 'D', 1, 5],
    ['Sossego', 'E', 5, 3], ['Rede', 'E', 6, 3], ['Preguiça', 'E', 5, 4], ['Folga', 'E', 6, 4], ['Cochilo', 'E', 7, 4], ['Feriado', 'E', 5, 5]
  ].map(function (x, i) { return { id: i, n: x[0], r: x[1], c: x[2], row: x[3] }; });
  var BRIDGES = [[11, 7], [16, 23], [20, 25]];   // rotas pelo mar: Indireta–Pagode, Textão–Sossego, Gambiarra–Preguiça
  var NT = T.length, HAND_MAX = 5;

  var ADJ = T.map(function () { return []; });
  (function () {
    var at = {};
    T.forEach(function (t) { at[t.c + ',' + t.row] = t.id; });
    T.forEach(function (t) {
      var odd = t.row % 2 === 1, c = t.c, r = t.row;
      var nb = odd ? [[c - 1, r], [c + 1, r], [c, r - 1], [c + 1, r - 1], [c, r + 1], [c + 1, r + 1]]
                   : [[c - 1, r], [c + 1, r], [c - 1, r - 1], [c, r - 1], [c - 1, r + 1], [c, r + 1]];
      nb.forEach(function (p) { var o = at[p[0] + ',' + p[1]]; if (o !== undefined) ADJ[t.id].push(o); });
    });
    BRIDGES.forEach(function (b) { ADJ[b[0]].push(b[1]); ADJ[b[1]].push(b[0]); });
  })();

  /* Cartas: três naipes e um coringa. Três iguais ou três diferentes viram tropas. */
  var CARDS = {
    a: { n: 'Boteco',  e: '🍺', w: 30 },
    b: { n: 'Pagode',  e: '🎸', w: 30 },
    c: { n: 'Pelada',  e: '⚽', w: 30 },
    w: { n: 'Coringa', e: '🃏', w: 10 }
  };
  var TRADE = [4, 6, 8, 10, 12, 15];   // cada troca vale mais que a anterior; depois sobe de 5 em 5

  /* Metas que mudam com o número de jogadores. */
  var GOAL = {
    count:  { 2: 21, 3: 17, 4: 15 },
    strong: { 2: 13, 3: 10, 4: 9 },
    spread: { 2: 18, 3: 14, 4: 12 },
    regn:   { 2: 16, 3: 13, 4: 12 }
  };

  function active(s) { return [0, 1, 2, 3].filter(function (k) { return !!s.seats[k]; }); }
  function nm(s, k) { return s.seats[k] ? s.seats[k].name : '?'; }
  function count(s, k) { var n = 0; for (var i = 0; i < NT; i++) if (s.terr[i].o === k) n++; return n; }
  function armies(s, k) { var n = 0; for (var i = 0; i < NT; i++) if (s.terr[i].o === k) n += s.terr[i].a; return n; }
  function alive(s) { return active(s).filter(function (k) { return count(s, k) > 0; }); }
  function ownsRegion(s, k, r) { return T.every(function (t) { return t.r !== r || s.terr[t.id].o === k; }); }
  function income(s, k) {
    var n = Math.max(3, Math.floor(count(s, k) / 2));
    Object.keys(REGIONS).forEach(function (r) { if (ownsRegion(s, k, r)) n += REGIONS[r].bonus; });
    return n;
  }
  function firstRound(s) { return s.turns < s.np; }
  function say(s, t) { s.log.unshift(t); if (s.log.length > 6) s.log.length = 6; s.logId++; }

  function randomCard(rng) {
    var ids = Object.keys(CARDS), total = 0, i;
    for (i = 0; i < ids.length; i++) total += CARDS[ids[i]].w;
    var r = rng() * total;
    for (i = 0; i < ids.length; i++) { r -= CARDS[ids[i]].w; if (r < 0) return ids[i]; }
    return ids[0];
  }
  function shuffle(a, rng) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; } return a; }

  /* ---------- objetivos secretos ---------- */
  function objText(s, o) {
    if (!o) return '';
    var rn = function (r) { return REGIONS[r].n; };
    if (o.t === 'reg') return 'Domine por inteiro ' + rn(o.r[0]) + ' e ' + rn(o.r[1]) + '.';
    if (o.t === 'regn') return 'Domine por inteiro ' + rn(o.r[0]) + ' e tenha ' + o.n + ' territórios no total.';
    if (o.t === 'count') return (o.conv ? 'Seu alvo caiu pela mão de outro. Novo objetivo: tenha ' : 'Tenha ') + o.n + ' territórios.';
    if (o.t === 'strong') return 'Tenha ' + o.n + ' territórios com ' + o.a + ' tropas ou mais em cada um.';
    if (o.t === 'spread') return 'Tenha pelo menos ' + o.per + ' territórios em cada uma das 5 regiões e ' + o.n + ' no total.';
    if (o.t === 'kill') return 'Elimine ' + nm(s, o.k) + ' do mapa. Tem que ser você.';
    return '';
  }
  function objProgress(s, k) {
    var o = s.obj[k], c = count(s, k); if (!o) return '';
    if (o.t === 'reg' || o.t === 'regn') {
      var parts = o.r.map(function (r) {
        var tot = 0, mine = 0; T.forEach(function (t) { if (t.r === r) { tot++; if (s.terr[t.id].o === k) mine++; } });
        return REGIONS[r].n + ' ' + mine + '/' + tot;
      });
      if (o.t === 'regn') parts.push('territórios ' + c + '/' + o.n);
      return parts.join(' · ');
    }
    if (o.t === 'count') return 'Você tem ' + c + ' de ' + o.n + ' territórios.';
    if (o.t === 'strong') { var st = 0; s.terr.forEach(function (x) { if (x.o === k && x.a >= o.a) st++; }); return st + ' de ' + o.n + ' territórios com ' + o.a + '+ tropas.'; }
    if (o.t === 'spread') {
      var low = Object.keys(REGIONS).filter(function (r) { return T.filter(function (t) { return t.r === r && s.terr[t.id].o === k; }).length < o.per; });
      return 'Territórios ' + c + '/' + o.n + (low.length ? ' · falta presença em ' + low.map(function (r) { return REGIONS[r].n; }).join(', ') : ' · presente em todas as regiões');
    }
    if (o.t === 'kill') return nm(s, o.k) + ' ainda tem ' + count(s, o.k) + ' territórios.';
    return '';
  }
  function objDone(s, k) {
    var o = s.obj[k], c = count(s, k); if (!o) return false;
    if (o.t === 'reg') return o.r.every(function (r) { return ownsRegion(s, k, r); });
    if (o.t === 'regn') return c >= o.n && o.r.every(function (r) { return ownsRegion(s, k, r); });
    if (o.t === 'count') return c >= o.n;
    if (o.t === 'strong') { var st = 0; s.terr.forEach(function (x) { if (x.o === k && x.a >= o.a) st++; }); return st >= o.n; }
    if (o.t === 'spread') return c >= o.n && Object.keys(REGIONS).every(function (r) { return T.filter(function (t) { return t.r === r && s.terr[t.id].o === k; }).length >= o.per; });
    if (o.t === 'kill') return s.out.some(function (x) { return x.k === o.k && x.by === k; });
    return false;
  }
  function dealObjectives(s, rng) {
    var np = s.np, act = active(s), pool = [
      { t: 'regn', r: ['C'], n: GOAL.regn[np] }, { t: 'count', n: GOAL.count[np] },
      { t: 'strong', n: GOAL.strong[np], a: 3 }, { t: 'spread', per: 2, n: GOAL.spread[np] }
    ];
    if (np >= 3) {
      [['A', 'B'], ['A', 'E'], ['D', 'E'], ['B', 'D'], ['A', 'D']].forEach(function (r) { pool.push({ t: 'reg', r: r }); });
      pool.push({ t: 'kill' }, { t: 'kill' });
    }
    shuffle(pool, rng);
    s.obj = [null, null, null, null];
    act.forEach(function (k, i) {
      var o = pool[i];
      if (o.t === 'kill') { var others = act.filter(function (x) { return x !== k; }); o = { t: 'kill', k: others[Math.floor(rng() * others.length)] }; }
      s.obj[k] = o;
    });
  }

  /* ---------- sala e começo de partida ---------- */
  function newRoom(pid, name) {
    return { game: 'dominio', phase: 'lobby', host: pid, seats: [{ pid: pid, name: name }, null, null, null], opts: {}, wins: [0, 0, 0, 0] };
  }

  function newGame(s, rng) {
    var act = active(s), np = act.length, tries = 0;
    s.np = np; s.gid = Math.floor(rng() * 1e9);
    if (!s.wins) s.wins = [0, 0, 0, 0];
    var first = act[Math.floor(rng() * np)];
    var order = []; for (var i = 0; i < 4; i++) { var c = (first + i) % 4; if (act.indexOf(c) >= 0) order.push(c); }
    do {
      // quem joga por último recebe território primeiro: compensa a vantagem de sair na frente
      var ids = shuffle(T.map(function (t) { return t.id; }), rng), rev = order.slice().reverse();
      s.terr = T.map(function () { return { o: -1, a: 1 }; });
      ids.forEach(function (id, n) { s.terr[id].o = rev[n % np]; });
      s.out = [];
      dealObjectives(s, rng);
    } while (tries++ < 30 && act.some(function (k) { return objDone(s, k); }));
    s.hands = [[], [], [], []];
    s.log = []; s.logId = 0; s.turns = 0; s.bid = 0; s.battle = null; s.trades = 0;
    s.rank = []; s.winner = null; s.why = null; s.phase = 'play';
    s.turn = first;
    say(s, 'Valendo! Na primeira rodada todo mundo só reforça. ' + nm(s, first) + ' começa.');
    startTurn(s);
  }

  function startTurn(s) {
    var k = s.turn;
    s.step = 'reinforce'; s.pool = income(s, k);
    s.conquered = false; s.pending = null; s.mv = {};
    while (s.hands[k].length >= HAND_MAX) tradeNow(s, k);   // mão cheia troca sozinha
    finishIfDone(s, k);
  }

  function endTurn(s, rng) {
    var k = s.turn;
    if (s.conquered && s.hands[k].length < HAND_MAX) { s.hands[k].push(randomCard(rng)); say(s, nm(s, k) + ' ganhou uma carta pela conquista.'); }
    s.turns++;
    var al = alive(s);
    for (var i = 1; i <= 4; i++) { var c = (k + i) % 4; if (al.indexOf(c) >= 0) { s.turn = c; break; } }
    startTurn(s);
  }

  function finish(s, k, why) {
    var w = function (x) { return count(s, x) * 1000 + armies(s, x); };
    var rest = alive(s).filter(function (x) { return x !== k; }).sort(function (a, b) { return w(b) - w(a); });
    var dead = s.out.map(function (x) { return x.k; }).reverse();
    s.rank = [k].concat(rest, dead);
    s.phase = 'over'; s.winner = k; s.why = why; s.pending = null;
    if (!s.wins) s.wins = [0, 0, 0, 0];
    s.wins[k]++;
    say(s, why === 'last' ? nm(s, k) + ' ficou sozinho no mapa e venceu!' : nm(s, k) + ' cumpriu o objetivo secreto e venceu!');
  }
  function finishIfDone(s, k) {
    if (s.phase !== 'play') return true;
    if (alive(s).length <= 1) { finish(s, alive(s)[0], 'last'); return true; }
    if (objDone(s, k)) { finish(s, k, 'obj'); return true; }
    return false;
  }

  /* ---------- cartas ---------- */
  /* Acha um trio trocável: três iguais ou três diferentes. O coringa vale por qualquer naipe. Prefere gastar menos coringas. */
  function bestSet(hand) {
    var best = null, bw = 9;
    for (var a = 0; a < hand.length; a++) for (var b = a + 1; b < hand.length; b++) for (var c = b + 1; c < hand.length; c++) {
      var ks = [hand[a], hand[b], hand[c]].filter(function (x) { return x !== 'w'; }), w = 3 - ks.length;
      var same = ks.every(function (x) { return x === ks[0]; }), diff = ks.length === ks.filter(function (x, i) { return ks.indexOf(x) === i; }).length;
      if ((same || diff) && w < bw) { best = [a, b, c]; bw = w; }
    }
    return best;
  }
  function tradeValue(s) { var n = s.trades || 0; return n < TRADE.length ? TRADE[n] : 15 + 5 * (n - TRADE.length + 1); }
  function canTrade(s, k) { return s.phase === 'play' && s.turn === k && s.step === 'reinforce' && !!bestSet(s.hands[k]); }
  function tradeNow(s, k) {
    var set = bestSet(s.hands[k]); if (!set) return false;
    var v = tradeValue(s);
    set.reverse().forEach(function (i) { s.hands[k].splice(i, 1); });
    s.pool += v; s.trades = (s.trades || 0) + 1;
    say(s, nm(s, k) + ' trocou 3 cartas por ' + v + ' tropas.');
    return true;
  }
  function trade(s) { return canTrade(s, s.turn) ? tradeNow(s, s.turn) : false; }

  /* ---------- reforço ---------- */
  function place(s, t, n, rng) {
    var k = s.turn;
    if (s.phase !== 'play' || s.step !== 'reinforce' || !s.terr[t] || s.terr[t].o !== k || !s.pool) return false;
    n = Math.max(1, Math.min(n | 0, s.pool));
    s.terr[t].a += n; s.pool -= n;
    if (s.pool === 0) afterReinforce(s, rng);
    return true;
  }
  function afterReinforce(s, rng) {
    var k = s.turn;
    if (finishIfDone(s, k)) return;
    if (firstRound(s)) { say(s, nm(s, k) + ' colocou os reforços.'); endTurn(s, rng); }
    else { s.step = 'attack'; say(s, nm(s, k) + ' reforçou e partiu pro ataque.'); }
  }

  /* ---------- ataque ---------- */
  function canAttack(s, from, to) {
    var k = s.turn, A = s.terr[from], D = s.terr[to];
    return s.phase === 'play' && s.step === 'attack' && !s.pending && !!A && !!D && A.o === k && A.a >= 2 && D.o !== k && ADJ[from].indexOf(to) >= 0;
  }
  function rollDice(n, rng) { var d = []; for (var i = 0; i < n; i++) d.push(1 + Math.floor(rng() * 6)); return d.sort(function (a, b) { return b - a; }); }

  /* Uma rodada de dados (ou várias seguidas, com all). Ataque joga até 3 dados (tropas menos 1), defesa até 3.
     Compara maior com maior. Empate é da defesa. */
  function attack(s, from, to, rng, all) {
    if (!canAttack(s, from, to)) return false;
    var k = s.turn, A = s.terr[from], D = s.terr[to], d = D.o, la = 0, ld = 0, ad, dd, na, rounds = 0;
    do {
      na = Math.min(3, A.a - 1);
      ad = rollDice(na, rng); dd = rollDice(Math.min(3, D.a), rng);
      for (var i = 0; i < Math.min(ad.length, dd.length); i++) { if (ad[i] > dd[i]) { D.a--; ld++; } else { A.a--; la++; } }
      rounds++;
    } while (all && D.a > 0 && A.a > 1);
    s.bid++;
    s.battle = { id: s.bid, from: from, to: to, k: k, d: d, ad: ad, dd: dd, la: la, ld: ld, n: rounds, took: false };
    if (D.a > 0) {
      say(s, nm(s, k) + ' atacou ' + T[to].n + ': perdeu ' + la + ' e derrubou ' + ld + '.');
      return true;
    }
    D.o = k; D.a = 1; A.a -= 1;   // uma tropa entra na hora; dá pra levar mais, até o número de dados do ataque
    s.battle.took = true; s.conquered = true;
    say(s, nm(s, k) + ' tomou ' + T[to].n + ' de ' + nm(s, d) + '!');
    if (count(s, d) === 0) {
      s.out.push({ k: d, by: k });
      while (s.hands[d].length && s.hands[k].length < HAND_MAX) s.hands[k].push(s.hands[d].shift());
      s.hands[d] = [];
      active(s).forEach(function (x) {   // quem tinha esse alvo e não foi quem derrubou troca de objetivo
        var o = s.obj[x];
        if (o && o.t === 'kill' && o.k === d && x !== k) s.obj[x] = { t: 'count', n: GOAL.count[s.np], conv: true };
      });
      say(s, nm(s, d) + ' foi varrido do mapa por ' + nm(s, k) + '!');
    }
    if (finishIfDone(s, k)) return true;
    var extra = Math.min(na - 1, A.a - 1);
    if (extra > 0) s.pending = { from: from, to: to, max: extra };
    return true;
  }

  /* Depois de conquistar: leva mais tropas pro território novo (0 = só a que já entrou). */
  function advance(s, n) {
    var p = s.pending; if (s.phase !== 'play' || !p) return false;
    n = Math.max(0, Math.min(n | 0, p.max));
    s.terr[p.from].a -= n; s.terr[p.to].a += n; s.pending = null;
    finishIfDone(s, s.turn);
    return true;
  }

  function toMove(s) {
    if (s.phase !== 'play' || s.step !== 'attack') return false;
    s.pending = null; s.step = 'move'; s.mv = {};
    return true;
  }
  function pass(s, rng) {
    if (s.phase !== 'play' || (s.step !== 'attack' && s.step !== 'move')) return false;
    s.pending = null;
    say(s, nm(s, s.turn) + ' passou a vez.');
    endTurn(s, rng);
    return true;
  }

  /* ---------- remanejamento: entre vizinhos seus, quantas vezes quiser, mas cada tropa só anda uma vez ---------- */
  function movable(s, t) {
    var x = s.terr[t]; if (!x || x.o !== s.turn) return 0;
    return Math.max(0, x.a - 1 - ((s.mv && s.mv[t]) || 0));
  }
  function canFortify(s, from, to) {
    var k = s.turn;
    return s.phase === 'play' && s.step === 'move' && !!s.terr[from] && !!s.terr[to] && from !== to &&
      s.terr[from].o === k && s.terr[to].o === k && ADJ[from].indexOf(to) >= 0 && movable(s, from) > 0;
  }
  function fortify(s, from, to, n) {
    if (!canFortify(s, from, to)) return false;
    n = n | 0; if (n < 1 || n > movable(s, from)) return false;
    s.terr[from].a -= n; s.terr[to].a += n;
    if (!s.mv) s.mv = {};
    s.mv[to] = (s.mv[to] || 0) + n;
    say(s, nm(s, s.turn) + ' moveu ' + n + ' de ' + T[from].n + ' pra ' + T[to].n + '.');
    finishIfDone(s, s.turn);
    return true;
  }

  /* Tempo esgotado: o jogo coloca os reforços na fronteira e passa a vez. */
  function timeout(s, rng) {
    if (s.phase !== 'play') return false;
    var k = s.turn;
    s.pending = null;
    say(s, nm(s, k) + ' dormiu no ponto. O jogo passou a vez.');
    if (s.step === 'reinforce' && s.pool > 0) {
      var mine = []; s.terr.forEach(function (x, i) { if (x.o === k) mine.push(i); });
      var border = mine.filter(function (i) { return ADJ[i].some(function (j) { return s.terr[j].o !== k; }); });
      var where = border.length ? border : mine;
      while (s.pool > 0) { s.terr[where[Math.floor(rng() * where.length)]].a++; s.pool--; }
      if (finishIfDone(s, k)) return true;
    }
    endTurn(s, rng);
    return true;
  }

  var api = {
    T: T, NT: NT, ADJ: ADJ, REGIONS: REGIONS, BRIDGES: BRIDGES, CARDS: CARDS, HAND_MAX: HAND_MAX,
    active: active, alive: alive, count: count, armies: armies, income: income, ownsRegion: ownsRegion, firstRound: firstRound,
    objText: objText, objProgress: objProgress, objDone: objDone,
    newRoom: newRoom, newGame: newGame,
    bestSet: bestSet, tradeValue: tradeValue, canTrade: canTrade, trade: trade,
    place: place, canAttack: canAttack, attack: attack, advance: advance, toMove: toMove, pass: pass,
    movable: movable, canFortify: canFortify, fortify: fortify, timeout: timeout
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DominioEngine = api;
})(typeof self !== 'undefined' ? self : this);
