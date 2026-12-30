/* Ludo Treta: regras do jogo. Funções puras que alteram o estado recebido.
   Posição de uma peça (p): null = na base; -1..50 = pista (0 é a saída);
   51..55 = reta final; 56 = em casa. */
(function (root) {
  'use strict';
  var T = 52, GOAL = 56;

  var CARDS = {
    turbo:   { n: 'Turbo',        e: '🚀', d: 'Seu próximo dado vale em dobro.', w: 4 },
    viciado: { n: 'Dado Viciado', e: '🎯', d: 'Você escolhe o número do dado nesta jogada.', w: 3 },
    escudo:  { n: 'Escudo',       e: '🛡️', d: 'Uma peça sua fica intocável até a sua próxima vez.', w: 4 },
    troca:   { n: 'Troca-Troca',  e: '🔁', d: 'Troque de lugar uma peça sua com a de um rival.', w: 3 },
    re:      { n: 'Marcha à Ré',  e: '⏪', d: 'Empurre uma peça rival 6 casas pra trás.', w: 4 },
    gelo:    { n: 'Gelo',         e: '🧊', d: 'Um rival perde a próxima vez.', w: 3 },
    alvara:  { n: 'Alvará',       e: '🚪', d: 'Tire uma peça da base sem precisar de 6.', w: 4 },
    despejo: { n: 'Despejo',      e: '💣', d: 'Mande uma peça rival de volta pra base. Não vale em casa segura.', w: 2 },
    bis:     { n: 'Bis',          e: '🎲', d: 'Jogue de novo depois desta jogada.', w: 3 }
  };
  var HAND_MAX = 3;

  function start(k) { return k * 13 + 8; }
  function gsq(k, p) { return (((start(k) + p) % T) + T) % T; }
  function onTrack(p) { return p !== null && p <= 50; }
  function isSafe(g) { return g % 13 === 8 || g % 13 === 3; }
  function isCardSq(g) { return g % 13 === 5 || g % 13 === 11; }
  function active(s) { return [0, 1, 2, 3].filter(function (k) { return !!s.seats[k]; }); }
  /* Quem ainda está correndo: sentou na mesa e não terminou. s.rank guarda a ordem de chegada. */
  function playing(s) { var r = s.rank || []; return active(s).filter(function (k) { return r.indexOf(k) < 0; }); }
  function nm(s, k) { return s.seats[k] ? s.seats[k].name : '?'; }
  function shielded(s, k, i) { return s.shields[k].indexOf(i) >= 0; }

  function say(s, t) {
    s.log.unshift(t);
    if (s.log.length > 6) s.log.length = 6;
    s.logId++;
  }

  function randomCard(rng) {
    var ids = Object.keys(CARDS), total = 0, i;
    for (i = 0; i < ids.length; i++) total += CARDS[ids[i]].w;
    var r = rng() * total;
    for (i = 0; i < ids.length; i++) { r -= CARDS[ids[i]].w; if (r < 0) return ids[i]; }
    return ids[0];
  }

  function give(s, k, rng) {
    if (s.hands[k].length >= HAND_MAX) { say(s, nm(s, k) + ' ia pegar carta, mas a mão está cheia.'); return; }
    s.hands[k].push(randomCard(rng));
    say(s, nm(s, k) + ' pegou uma carta.');
  }

  function newRoom(pid, name) {
    return {
      phase: 'lobby', host: pid,
      seats: [{ pid: pid, name: name }, null, null, null],
      opts: { pieces: 4 }, wins: [0, 0, 0, 0]
    };
  }

  function newGame(s, rng) {
    var n = s.opts.pieces, act = active(s);
    s.pieces = [[], [], [], []];
    s.hands = [[], [], [], []];
    s.shields = [[], [], [], []];
    s.frozen = [0, 0, 0, 0];
    s.log = []; s.logId = 0;
    if (!s.wins) s.wins = [0, 0, 0, 0];
    act.forEach(function (k) {
      for (var i = 0; i < n; i++) s.pieces[k].push(null); // todo mundo começa dentro da casinha
      s.hands[k].push(randomCard(rng));
    });
    s.turn = act[Math.floor(rng() * act.length)];
    s.step = 'roll'; s.roll = null; s.rollId = 0; s.lastRoll = null;
    s.mult = 1; s.cardPlayed = false; s.extra = false; s.tries = 0;
    s.winner = null; s.phase = 'play'; s.ev = null; s.rank = [];
    say(s, 'Valendo! ' + nm(s, s.turn) + ' começa.');
  }

  function legalMoves(s) {
    var k = s.turn, r = s.roll, out = [];
    if (s.phase !== 'play' || s.step !== 'move' || r === null) return out;
    s.pieces[k].forEach(function (p, i) {
      if (p === null) { if (r === 6) out.push(i); }
      else if (p < GOAL && p + r * s.mult <= GOAL) out.push(i);
    });
    return out;
  }

  function endTurn(s, again) {
    s.roll = null; s.step = 'roll'; s.mult = 1; s.cardPlayed = false; s.extra = false; s.tries = 0;
    if (again) return;
    var act = playing(s), guard = 0;   // quem já terminou não joga mais
    if (!act.length) return;
    while (guard++ < 20) {
      for (var i = 1; i <= 4; i++) { var c = (s.turn + i) % 4; if (act.indexOf(c) >= 0) { s.turn = c; break; } }
      if (s.frozen[s.turn] > 0) {
        s.frozen[s.turn]--;
        say(s, nm(s, s.turn) + ' está no gelo e perdeu a vez.');
        continue;
      }
      break;
    }
    s.shields[s.turn] = [];
  }

  function roll(s, v, chosen) {
    s.roll = v; s.rollId++; s.step = 'move';
    s.lastRoll = { seat: s.turn, v: v, id: s.rollId, x2: s.mult === 2 };
    say(s, nm(s, s.turn) + (chosen ? ' escolheu ' : ' tirou ') + v + (s.mult === 2 ? ' (vale em dobro).' : '.'));
  }

  /* Sem nenhuma peça na rua, a pessoa tem até 3 jogadas pra tentar o 6. */
  function locked(s, k) {
    return s.pieces[k].indexOf(null) >= 0 && s.pieces[k].every(function (p) { return p === null || p === GOAL; });
  }
  function pass(s) {
    var k = s.turn, t = s.tries || 0;
    if (s.roll !== 6 && locked(s, k) && t < 2) {
      s.tries = t + 1; s.roll = null; s.step = 'roll';
      say(s, nm(s, k) + ' não tirou 6. Tentativa ' + (t + 2) + ' de 3.');
      return;
    }
    say(s, nm(s, k) + ' tirou ' + s.roll + ' e não tinha o que mover.');
    endTurn(s, s.roll === 6 || s.extra);
  }

  /* Tempo esgotado: o jogo joga por quem está na vez. */
  function timeout(s, rng) {
    var name = nm(s, s.turn);
    var who = s.turn, n = 0, L;
    say(s, name + ' dormiu no ponto. O jogo jogou no lugar.');
    do {   // quem tem direito a tentar de novo usa todas as tentativas de uma vez
      if (s.step === 'roll') roll(s, 1 + Math.floor(rng() * 6));
      L = legalMoves(s);
      if (L.length) { move(s, L[Math.floor(rng() * L.length)], rng); break; }
      pass(s);
    } while (++n < 3 && s.phase === 'play' && s.turn === who && s.step === 'roll' && s.tries > 0);
  }

  function skip(s) {
    say(s, 'A vez de ' + nm(s, s.turn) + ' foi pulada.');
    endTurn(s, false);
  }

  function move(s, i, rng) {
    if (legalMoves(s).indexOf(i) < 0) return false;
    var k = s.turn, name = nm(s, k), p = s.pieces[k][i];
    var again = s.roll === 6 || s.extra;
    if (p === null) { p = 0; say(s, name + ' botou mais uma peça na rua.'); }
    else p += s.roll * s.mult;
    s.pieces[k][i] = p;
    if (p === GOAL) {
      again = true;
      if (s.pieces[k].every(function (x) { return x === GOAL; })) {
        if (!s.rank) s.rank = [];
        s.rank.push(k);
        if (s.rank.length === 1) {
          s.winner = k;
          if (!s.wins) s.wins = [0, 0, 0, 0];
          s.wins[k]++;
        }
        var left = playing(s);
        if (left.length <= 1) {   // sobrou um só: ele fica com o último lugar e acabou
          if (left.length) s.rank.push(left[0]);
          s.phase = 'over'; s.step = 'roll'; s.roll = null;
          say(s, s.rank.length === 2 ? name + ' levou todo mundo pra casa e venceu!' : name + ' fechou em ' + (s.rank.length - 1) + 'º lugar. Fim de jogo!');
          return true;
        }
        say(s, s.rank.length === 1 ? name + ' venceu! A briga agora é pelo 2º lugar.' : name + ' fechou em ' + s.rank.length + 'º lugar. Segue o jogo.');
        endTurn(s, false);
        return true;
      }
      say(s, name + ' levou uma peça pra casa e joga de novo.');
    } else if (p <= 50) {
      var g = gsq(k, p), hit = [];
      if (!isSafe(g)) {
        active(s).forEach(function (o) {
          if (o === k) return;
          s.pieces[o].forEach(function (q, j) {
            if (onTrack(q) && gsq(o, q) === g && !shielded(s, o, j)) {
              s.pieces[o][j] = null;
              if (hit.indexOf(nm(s, o)) < 0) hit.push(nm(s, o));
            }
          });
        });
      }
      if (hit.length) { again = true; say(s, name + ' mandou ' + hit.join(' e ') + ' de volta pra base e joga de novo!'); give(s, k, rng); }
      if (isCardSq(g)) give(s, k, rng);
    }
    endTurn(s, again);
    return true;
  }

  /* Alvos possíveis de uma carta para quem está na vez. */
  function targets(s, c) {
    var k = s.turn, t = { own: [], opp: [], seats: [] };
    if (c === 'escudo' || c === 'troca') {
      s.pieces[k].forEach(function (p, i) { if (onTrack(p) && !(c === 'escudo' && shielded(s, k, i))) t.own.push(i); });
    }
    if (c === 'troca' || c === 're' || c === 'despejo') {
      active(s).forEach(function (o) {
        if (o === k) return;
        s.pieces[o].forEach(function (q, j) {
          if (!onTrack(q) || shielded(s, o, j)) return;
          if (c === 're' && q <= 0) return;
          if (c === 'despejo' && isSafe(gsq(o, q))) return;
          t.opp.push({ k: o, i: j });
        });
      });
    }
    if (c === 'gelo') playing(s).forEach(function (o) { if (o !== k && !s.frozen[o]) t.seats.push(o); });
    return t;
  }

  function playable(s, k, c) {
    if (s.phase !== 'play' || s.turn !== k || s.step !== 'roll' || s.cardPlayed) return false;
    var t = targets(s, c);
    switch (c) {
      case 'alvara': return s.pieces[k].indexOf(null) >= 0;
      case 'escudo': return t.own.length > 0;
      case 'troca': return t.own.length > 0 && t.opp.length > 0;
      case 're': case 'despejo': return t.opp.length > 0;
      case 'gelo': return t.seats.length > 0;
      default: return true;
    }
  }

  function hasOpp(t, a) { return a && t.opp.some(function (x) { return x.k === a.k && x.i === a.i; }); }

  /* arg: {n} viciado · {own} escudo · {own, opp:{k,i}} troca · {opp:{k,i}} ré e despejo · {seat} gelo */
  function playCard(s, hi, arg) {
    var k = s.turn, c = s.hands[k][hi];
    if (!c || !playable(s, k, c)) return false;
    arg = arg || {};
    var t = targets(s, c), name = nm(s, k), o, q;
    if (c === 'viciado' && !(arg.n >= 1 && arg.n <= 6)) return false;
    if ((c === 'escudo' || c === 'troca') && t.own.indexOf(arg.own) < 0) return false;
    if ((c === 'troca' || c === 're' || c === 'despejo') && !hasOpp(t, arg.opp)) return false;
    if (c === 'gelo' && t.seats.indexOf(arg.seat) < 0) return false;

    s.hands[k].splice(hi, 1);
    s.cardPlayed = true;
    s.evId = (s.evId || 0) + 1;
    s.ev = { id: s.evId, c: c, k: k, t: c === 'gelo' ? arg.seat : (arg.opp ? arg.opp.k : -1) };
    if (c === 'turbo') { s.mult = 2; say(s, name + ' usou Turbo. O próximo dado vale em dobro.'); }
    else if (c === 'bis') { s.extra = true; say(s, name + ' usou Bis e vai jogar de novo.'); }
    else if (c === 'viciado') { say(s, name + ' usou Dado Viciado.'); roll(s, arg.n, true); }
    else if (c === 'alvara') { s.pieces[k][s.pieces[k].indexOf(null)] = 0; say(s, name + ' usou Alvará e botou uma peça na rua.'); }
    else if (c === 'escudo') { s.shields[k].push(arg.own); say(s, name + ' usou Escudo numa peça.'); }
    else if (c === 'gelo') { s.frozen[arg.seat] = 1; say(s, name + ' botou ' + nm(s, arg.seat) + ' no gelo.'); }
    else {
      o = arg.opp.k; q = s.pieces[o][arg.opp.i];
      if (c === 're') { s.pieces[o][arg.opp.i] = Math.max(0, q - 6); say(s, name + ' deu Marcha à Ré em ' + nm(s, o) + '.'); }
      else if (c === 'despejo') { s.pieces[o][arg.opp.i] = null; say(s, name + ' despejou uma peça de ' + nm(s, o) + '!'); }
      else {
        var gMine = gsq(k, s.pieces[k][arg.own]), gTheirs = gsq(o, q);
        var toP = function (seat, g) { var d = (((g - start(seat)) % T) + T) % T; return d === 51 ? -1 : d; };
        s.pieces[k][arg.own] = toP(k, gTheirs);
        s.pieces[o][arg.opp.i] = toP(o, gMine);
        say(s, name + ' fez Troca-Troca com ' + nm(s, o) + '.');
      }
    }
    return true;
  }

  var api = {
    T: T, GOAL: GOAL, CARDS: CARDS, HAND_MAX: HAND_MAX,
    start: start, gsq: gsq, onTrack: onTrack, isSafe: isSafe, isCardSq: isCardSq,
    active: active, playing: playing, shielded: shielded,
    newRoom: newRoom, newGame: newGame, legalMoves: legalMoves,
    roll: roll, pass: pass, skip: skip, timeout: timeout, move: move,
    targets: targets, playable: playable, playCard: playCard
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LudoEngine = api;
})(typeof self !== 'undefined' ? self : this);
