/* Domínio Treta: regras do jogo. Funções puras que alteram o estado recebido.
   Jogo de conquista de território no molde clássico do gênero: reforço, ataque no dado,
   remanejamento, cartas que viram tropas e objetivo secreto. O tabuleiro é o mapa-múndi real,
   dividido em 46 territórios feitos de países de verdade.
   Dois modos: Rápida (teto de rodadas e baralho de objetivos próprio) e Clássica (sem teto). */
(function (root) {
  'use strict';

  /* O mapa vem de world.js: territórios feitos de países reais, quem faz fronteira com quem e as rotas pelo mar. */
  var WORLD = (typeof module !== 'undefined' && module.exports) ? require('./world.js') : root.DominioWorld;
  var REGIONS = {
    N: { n: 'América do Norte', s: 'A. Norte', bonus: 5, color: '#35c9c9' },
    S: { n: 'América do Sul',   s: 'A. Sul',   bonus: 3, color: '#a3dd45' },
    E: { n: 'Europa',           s: 'Europa',   bonus: 5, color: '#ff6aa9' },
    F: { n: 'África',           s: 'África',   bonus: 4, color: '#f0a25e' },
    A: { n: 'Ásia',             s: 'Ásia',     bonus: 7, color: '#a583ff' },
    O: { n: 'Oceania',          s: 'Oceania',  bonus: 2, color: '#9fb4d9' }
  };
  /* Uma capital por continente. Quem controla o território da capital ganha tropas a mais todo turno (capBonus do modo). */
  var CAPITALS = { 'Costa Leste': 'Washington', 'Brasil': 'Brasília', 'Europa Ocidental': 'Paris', 'Egito e Sudão': 'Cairo', 'China': 'Pequim', 'Austrália Oriental': 'Camberra' };
  /* Nome curto, pra caber escrito no mapa. O nome inteiro aparece ao passar o mouse. */
  var SHORT = {
    'América Central': 'Am. Central', 'Venezuela e Guianas': 'Venezuela', 'Colômbia e Equador': 'Colômbia', 'Bolívia e Paraguai': 'Bolívia',
    'Argentina e Uruguai': 'Argentina', 'Países Nórdicos': 'Nórdicos', 'Ilhas Britânicas': 'Britânicas', 'Europa Ocidental': 'Eur. Ocidental',
    'Europa Central': 'Eur. Central', 'Itália e Bálcãs': 'Bálcãs', 'Leste Europeu': 'Leste Europeu', 'Egito e Sudão': 'Egito',
    'África Ocidental': 'Áfr. Ocidental', 'África Central': 'Áfr. Central', 'África Oriental': 'Áfr. Oriental', 'África Austral': 'Áfr. Austral',
    'Turquia e Cáucaso': 'Turquia', 'Paquistão e Afeganistão': 'Paquistão', 'Tibete e Xinjiang': 'Tibete', 'Coreia e Japão': 'Japão',
    'Indonésia e Filipinas': 'Indonésia', 'Austrália Ocidental': 'Austrália Oc.', 'Austrália Oriental': 'Austrália Or.', 'Nova Zelândia': 'N. Zelândia'
  };
  var T = WORLD.terr.map(function (t, i) { return { id: i, n: t.n, s: SHORT[t.n] || t.n, r: t.r, cap: CAPITALS[t.n] || null }; });
  var ADJ = WORLD.adj, BRIDGES = WORLD.links;
  var NT = T.length, HAND_MAX = 5, NREG = Object.keys(REGIONS).length;

  /* Cartas: três símbolos e um coringa. Três iguais ou três diferentes viram tropas.
     Com terrCards ligado no modo, cada carta também traz um território: ela é um texto como 'a12' (símbolo a, território 12),
     e quem troca uma carta de um território que é seu ganha 2 tropas a mais nele. O coringa é só 'w'. */
  var CARDS = {
    a: { n: 'Estrela',  e: '★', w: 30 },
    b: { n: 'Losango',  e: '◆', w: 30 },
    c: { n: 'Hexágono', e: '⬢', w: 30 },
    w: { n: 'Coringa',  e: '🃏', w: 10 }
  };
  var TERR_BONUS = 2;
  function cardSym(c) { return c.charAt(0); }
  function cardTerr(c) { return c.length > 1 ? +c.slice(1) : -1; }

  /* Os dois modos de jogo. Tudo que muda a duração da partida mora aqui.
     cap: teto de rodadas (0 = sem teto) · atk/def: máximo de dados · div/min: reforço = territórios / div, no mínimo min
     start: tropas por território no começo · adv: máximo de tropas que entram num território conquistado (0 = quantos dados o ataque jogou)
     pickObj: na montagem por escolha, 'depois' = o objetivo só sai com o mapa fechado (sem o campo, sai antes) ·
     trade/tradeStep: quanto vale cada troca de cartas (uma tabela, ou uma por tamanho de mesa) · startCards: cartas que cada um já tem no começo · terrCards: cartas com território (+2 tropas se o território for seu) · capBonus: tropas a mais por capital controlada · goal: metas por número de jogadores
     pool: baralho de objetivos (min = mínimo de jogadores pra carta entrar; max = máximo; n = meta própria da carta, e sem n vale a de goal)
     winFrom: ninguém vence por objetivo antes desta rodada. Quem cumprir antes segue jogando e vence na própria vez, dessa rodada em diante, se ainda estiver cumprido.
              Existe porque uma largada de sorte fechava a partida na rodada 2 ou 3, antes de a mesa poder reagir
     open: teto de conquistas na rodada 2 (a primeira com ataque), por número de jogadores e por ordem de jogada: { 4: [2, 3, 4] } = com 4 jogadores,
           o primeiro conquista até 2 territórios, o segundo até 3, o terceiro até 4. Quem não aparece na lista não tem teto; sem o campo, ninguém tem
     carta { t: 'kill', leave: { 3: 4, 4: 3 }, down: true }: derrubar em vez de eliminar. Cumpre quem conquista um território do alvo e deixa ele com
           leave territórios ou menos. Com down, se outro jogador derrubar o alvo antes, o alvo passa a ser o próximo da cadeia que estava de pé antes do golpe */
  var MODES = {
    rapida: {
      n: 'Rápida', hint: 'Tem teto de rodadas, que muda com a mesa: 20 com 2 jogadores, 14 com 3, 11 com 4, 9 com 5 e 8 com 6. Costuma durar perto de 1 hora, no máximo 2.',
      cap: { 2: 20, 3: 14, 4: 11, 5: 9, 6: 8 }, atk: 3, def: 3, div: 2, min: 3, start: 1, adv: 0,
      // com pouca gente na mesa cada um recebe muita tropa por turno: a troca começa mais alta pra carta fazer diferença
      // nas mesas de 4, 5 e 6 a troca sobe de 2 em 2 até o fim da tabela: com o salto de 5 as trocas do fim da partida passavam de 40 tropas
      trade: { 2: [8, 10, 12, 15, 20, 25], 3: [6, 8, 10, 12, 15, 20], 4: [6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28],
               5: [5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27], 6: [5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27] }, tradeStep: 5,
      startCards: 1,   // cada um começa com uma carta: a primeira troca chega uma rodada antes
      // goal fica de reserva: toda carta do baralho abaixo traz a própria meta (n). Só valeria pra uma carta nova sem n
      goal: { count: { 2: 30, 3: 22, 4: 18, 5: 15, 6: 13 }, strong: { 2: 15, 3: 11, 4: 9, 5: 8, 6: 7 }, spread: { 2: 22, 3: 17, 4: 14, 5: 12, 6: 10 }, regn: { 2: 24, 3: 18, 4: 15, 5: 13, 6: 12 } },
      capBonus: 1, terrCards: true, pickObj: 'depois',
      winFrom: 4,   // ninguém vence por objetivo antes desta rodada
      // sem "open": o dono do jogo quis ataque livre desde a rodada 2. Em simulação o teto de conquistas da largada tirava de 3 a 8 pontos
      // de vantagem de quem joga primeiro; em troca, a vez de começar agora roda a cada revanche (ver newGame)
      // metas das mesas de 5 e 6 afinadas em simulação: a carta da Ásia e a de presença nos 6 continentes ficam de fora, porque com
      // tão pouco território por pessoa quase ninguém cumpria
      pool: [
        { t: 'count', n: { 2: 31, 3: 24, 4: 19, 5: 16, 6: 14 } },
        { t: 'strong', a: 3, min: 3, n: { 3: 15, 4: 13, 5: 11, 6: 10 } },
        { t: 'spread', per: 1, max: 4, n: { 2: 30, 3: 21, 4: 14 } },
        { t: 'regn', r: ['S'], n: { 2: 30, 3: 26, 4: 20, 5: 16, 6: 14 } },
        { t: 'regn', r: ['F'], n: { 2: 27, 3: 22, 4: 18, 5: 15, 6: 14 } },
        { t: 'regn', r: ['O'], n: { 2: 27, 3: 23, 4: 20, 5: 16, 6: 14 } },
        { t: 'regn', r: ['N'], n: { 2: 28, 3: 21, 4: 17, 5: 14, 6: 13 } },
        { t: 'regn', r: ['E'], n: { 2: 28, 3: 21, 4: 17, 5: 14, 6: 12 } },
        { t: 'regn', r: ['A'], max: 4, n: { 2: 27, 3: 19, 4: 14 } },
        { t: 'reg', r: ['S', 'O'], min: 4 },
        { t: 'reg', r: ['E', 'F'], min: 3, max: 3 },
        { t: 'reg', r: ['N', 'O'], min: 3, max: 3 },
        { t: 'reg', r: ['S', 'F'], min: 4, max: 4 },
        { t: 'kill', min: 3, leave: { 3: 4, 4: 3, 5: 3, 6: 2 }, down: true },
        { t: 'kill', min: 3, leave: { 3: 4, 4: 3, 5: 3, 6: 2 }, down: true }
      ]
    },
    classica: {
      n: 'Clássica', hint: 'Sem teto de rodadas, objetivos grandes. Pode passar de 3 horas.',
      cap: 0, atk: 3, def: 3, div: 2, min: 3, start: 1, adv: 0,
      trade: [4, 6, 8, 10, 12, 15], tradeStep: 5,
      goal: { count: { 2: 32, 3: 26, 4: 22, 5: 19, 6: 17 }, strong: { 2: 18, 3: 14, 4: 12, 5: 10, 6: 9 }, spread: { 2: 26, 3: 21, 4: 18, 5: 16, 6: 14 }, regn: { 2: 27, 3: 21, 4: 18, 5: 15, 6: 13 } },
      capBonus: 1, terrCards: true, pickObj: 'depois',
      pool: [
        { t: 'count' }, { t: 'strong', a: 3 }, { t: 'spread', per: 2 }, { t: 'regn', r: ['O'] },
        { t: 'reg', r: ['S', 'F'], min: 3 }, { t: 'reg', r: ['N', 'O'], min: 3 }, { t: 'reg', r: ['E', 'O'], min: 3 }, { t: 'reg', r: ['S', 'E'], min: 3 },
        { t: 'reg', r: ['N', 'F'], min: 3 }, { t: 'reg', r: ['F', 'O'], min: 3 }, { t: 'reg', r: ['A'], min: 3 },
        { t: 'kill', min: 3 }, { t: 'kill', min: 3 }
      ]
    }
  };
  function cfg(s) { return MODES[(s && s.opts && s.opts.mode) || 'rapida'] || MODES.rapida; }
  /* O teto de rodadas pode ser um número só ou um por quantidade de jogadores: { 2: 16, 3: 14, 4: 12 }. */
  function capOf(c, np) { return typeof c.cap === 'object' && c.cap ? (c.cap[np] || 0) : (c.cap || 0); }

  var NS = 6;   // cadeiras na mesa. Sala antiga, de 4 cadeiras, continua valendo: cadeira que não existe conta como vazia
  function seatIds() { var a = []; for (var i = 0; i < NS; i++) a.push(i); return a; }
  function fill(v) { return seatIds().map(function () { return typeof v === 'function' ? v() : v; }); }
  function active(s) { return seatIds().filter(function (k) { return !!s.seats[k]; }); }
  function nm(s, k) { return s.seats[k] ? s.seats[k].name : '?'; }
  function count(s, k) { var n = 0; for (var i = 0; i < NT; i++) if (s.terr[i].o === k) n++; return n; }
  function armies(s, k) { var n = 0; for (var i = 0; i < NT; i++) if (s.terr[i].o === k) n += s.terr[i].a; return n; }
  function alive(s) { return active(s).filter(function (k) { return count(s, k) > 0; }); }
  function ownsRegion(s, k, r) { return T.every(function (t) { return t.r !== r || s.terr[t.id].o === k; }); }
  function capitals(s, k) { var n = 0; T.forEach(function (t) { if (t.cap && s.terr[t.id].o === k) n++; }); return n; }
  function income(s, k) {
    var c = cfg(s), n = Math.max(c.min, Math.floor(count(s, k) / c.div));
    Object.keys(REGIONS).forEach(function (r) { if (ownsRegion(s, k, r)) n += REGIONS[r].bonus; });
    return n + (c.capBonus || 0) * capitals(s, k);
  }
  /* Pontos pra quando a partida acaba no teto de rodadas: 1 por território, mais o bônus de cada continente inteiro. */
  function score(s, k) {
    var n = count(s, k);
    Object.keys(REGIONS).forEach(function (r) { if (ownsRegion(s, k, r)) n += REGIONS[r].bonus; });
    return n;
  }
  function firstRound(s) { return (s.round || 1) === 1; }
  function nTerr(n) { return n + (n === 1 ? ' território' : ' territórios'); }
  /* Quem ataca primeiro sai na frente. Pra compensar, na rodada 2 (a primeira com ataque) quem joga antes conquista menos: c.open.
     Devolve quantas conquistas ainda cabem nesta vez (Infinity = sem teto). */
  function openLeft(s) {
    var o = cfg(s).open, a = o && o[s.np];
    if (!a || s.round !== 2) return Infinity;
    var pos = function (x) { return (x - s.first + NS) % NS; };
    var lim = a[active(s).filter(function (x) { return pos(x) < pos(s.turn); }).length];
    return lim ? Math.max(0, lim - (s.taken || 0)) : Infinity;
  }
  function say(s, t) { s.log.unshift(t); if (s.log.length > 6) s.log.length = 6; s.logId++; }

  function randomCard(rng) {
    var ids = Object.keys(CARDS), total = 0, i;
    for (i = 0; i < ids.length; i++) total += CARDS[ids[i]].w;
    var r = rng() * total;
    for (i = 0; i < ids.length; i++) { r -= CARDS[ids[i]].w; if (r < 0) return ids[i]; }
    return ids[0];
  }
  /* Baralho de territórios: uma carta por território, símbolos divididos por igual, mais dois coringas. */
  function buildDeck(rng) {
    var d = T.map(function (t, i) { return 'abc'.charAt(i % 3) + i; });
    d.push('w', 'w');
    return shuffle(d, rng);
  }
  function drawCard(s, rng) {
    if (!cfg(s).terrCards) return randomCard(rng);
    if (!s.deck || !s.deck.length) {   // acabou o monte: as cartas já trocadas voltam embaralhadas
      // o descarte volta inteiro. Só o baralho novo (sem descarte nenhum) tira o que já está na mão de alguém:
      // filtrar o descarte também fazia o coringa descartado sumir quando o outro coringa estava numa mão
      var held = {}; s.hands.forEach(function (h) { h.forEach(function (c) { held[c] = (held[c] || 0) + 1; }); });
      var back = !!(s.discard && s.discard.length);
      s.deck = shuffle(back ? s.discard.slice() : buildDeck(rng).filter(function (c) { if (held[c]) { held[c]--; return false; } return true; }), rng);
      s.discard = [];
    }
    return s.deck.length ? s.deck.pop() : randomCard(rng);
  }
  function shuffle(a, rng) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; } return a; }

  /* ---------- objetivos secretos ---------- */
  /* Alvo em cadeia: se outro jogador tirar o seu alvo do jogo antes de você, o alvo passa a ser o próximo da lista.
     Carta de eliminar: o próximo é quem ainda está no mapa. Carta de derrubar com down: o próximo é quem ainda está de pé,
     ou seja, tem mais de o.leave territórios (any = true aceita qualquer um que ainda esteja no mapa).
     hit = quem acabou de dar o golpe. O território que ele ganhou no golpe não conta: vale quem estava de pé antes do golpe,
     que é o nome que a carta mostrava. Sem isso, quem dava o golpe com exatamente o.leave territórios virava o alvo no lugar do prometido. */
  function nextTarget(s, k, o, any, hit) {
    var low = o.down && !any ? o.leave : 0;
    return o.chain.filter(function (y) { return y !== k && y !== o.k && count(s, y) - (low && y === hit ? 1 : 0) > low; })[0];
  }
  function objText(s, o, k) {
    if (!o) return '';
    var rn = function (r) { return 'a ' + REGIONS[r].n; };
    if (o.t === 'reg') return 'Domine por inteiro ' + o.r.map(rn).join(' e ') + '.';
    if (o.t === 'regn') return 'Domine por inteiro ' + rn(o.r[0]) + ' e tenha ' + o.n + ' territórios no total.';
    if (o.t === 'count') return 'Tenha ' + o.n + ' territórios.';
    if (o.t === 'strong') return 'Tenha ' + o.n + ' territórios com ' + o.a + ' tropas ou mais em cada um.';
    if (o.t === 'spread') return 'Tenha pelo menos ' + nTerr(o.per) + ' em cada um dos ' + NREG + ' continentes e ' + o.n + ' no total.';
    if (o.t === 'kill') {
      var nx = k === undefined || o.done ? undefined : nextTarget(s, k, o), who = nm(s, o.k);
      if (o.leave) {   // derrubar: o texto diz o que conta, que o golpe final é do dono da carta e pra quem o alvo passa
        var hit = o.down ? 'derrubar ' : 'eliminar ';
        return (o.moved ? 'Seu alvo antigo foi ' + (o.down ? 'derrubado' : 'eliminado') + ' por outro jogador. Agora derrube ' : 'Derrube ') + who +
          ': conquiste um território de ' + who + ' e deixe ' + who + ' com ' + nTerr(o.leave) + ' ou menos. O golpe final tem que ser seu.' +
          (nx !== undefined ? ' Se outro jogador ' + hit + who + ' antes, seu alvo passa a ser ' + nm(s, nx) + '.' : '');
      }
      return (o.moved ? 'Seu alvo antigo caiu pela mão de outro. Agora: elimine ' : 'Elimine ') + who + ' do mapa, com as suas tropas.' +
        (nx !== undefined ? ' Se outro eliminar antes, seu alvo passa a ser ' + nm(s, nx) + '.' : '');
    }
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
      return 'Territórios ' + c + '/' + o.n + (low.length ? ' · falta presença em ' + low.map(function (r) { return REGIONS[r].n; }).join(', ') : ' · presente em todos os continentes');
    }
    if (o.t === 'kill') {
      var who = nm(s, o.k), tc = count(s, o.k);
      if (!o.leave) return who + ' ainda tem ' + nTerr(tc) + '.';
      if (o.done) return 'Você já derrubou ' + who + '.';
      if (tc <= o.leave) return who + ' tem ' + nTerr(tc) + '. Conquiste um território de ' + who + ' pra cumprir.';
      return who + ' tem ' + nTerr(tc) + '. Falta você deixar ' + who + ' com ' + o.leave + ' ou menos.';
    }
    return '';
  }
  function objDone(s, k) {
    var o = s.obj[k], c = count(s, k); if (!o) return false;
    if (o.t === 'reg') return o.r.every(function (r) { return ownsRegion(s, k, r); });
    if (o.t === 'regn') return c >= o.n && o.r.every(function (r) { return ownsRegion(s, k, r); });
    if (o.t === 'count') return c >= o.n;
    if (o.t === 'strong') { var st = 0; s.terr.forEach(function (x) { if (x.o === k && x.a >= o.a) st++; }); return st >= o.n; }
    if (o.t === 'spread') return c >= o.n && Object.keys(REGIONS).every(function (r) { return T.filter(function (t) { return t.r === r && s.terr[t.id].o === k; }).length >= o.per; });
    if (o.t === 'kill') return !!o.done;
    return false;
  }
  /* Quanto falta pro objetivo, contado em territórios: os que ainda precisa conquistar (no objetivo de territórios fortes, os que ainda
     não têm as tropas; no de eliminar ou derrubar, os que o alvo ainda tem acima da meta). Não decide nada na regra: serve pra tela e pras simulações. */
  function objLeft(s, k) {
    var o = s.obj[k], c = count(s, k); if (!o) return NT;
    var miss = function (rs) { var m = 0; T.forEach(function (t) { if (rs.indexOf(t.r) >= 0 && s.terr[t.id].o !== k) m++; }); return m; };
    if (o.t === 'reg') return miss(o.r);
    if (o.t === 'regn') return Math.max(0, o.n - c, miss(o.r));
    if (o.t === 'count') return Math.max(0, o.n - c);
    if (o.t === 'strong') { var st = 0; s.terr.forEach(function (x) { if (x.o === k && x.a >= o.a) st++; }); return Math.max(0, o.n - st); }
    if (o.t === 'spread') {
      var lack = 0;
      Object.keys(REGIONS).forEach(function (r) { lack += Math.max(0, o.per - T.filter(function (t) { return t.r === r && s.terr[t.id].o === k; }).length); });
      return Math.max(0, o.n - c, lack);
    }
    if (o.t === 'kill') return o.done ? 0 : Math.max(1, count(s, o.k) - (o.leave || 0));
    return NT;
  }
  function dealObjectives(s, rng) {
    var c = cfg(s), np = s.np, act = active(s);
    var pool = shuffle(c.pool.filter(function (p) { return (p.min || 2) <= np && (!p.max || np <= p.max); }), rng);
    s.obj = fill(null);
    act.forEach(function (k, i) {
      var p = pool[i % pool.length], o = { t: p.t };
      if (p.r) o.r = p.r.slice();
      if (p.a) o.a = p.a;
      if (p.per) o.per = p.per;
      if (p.t === 'count' || p.t === 'strong' || p.t === 'spread' || p.t === 'regn') o.n = p.n ? p.n[np] : c.goal[p.t][np];
      if (p.t === 'kill') {
        o.chain = shuffle(act.filter(function (x) { return x !== k; }), rng); o.k = o.chain[0];
        if (p.leave) { o.leave = typeof p.leave === 'object' ? p.leave[np] : p.leave; if (p.down) o.down = true; }
      }
      s.obj[k] = o;
    });
  }

  /* ---------- sala e começo de partida ---------- */
  function newRoom(pid, name) {
    return { game: 'dominio', phase: 'lobby', host: pid, seats: [{ pid: pid, name: name }].concat(fill(null).slice(1)), opts: { mode: 'rapida' }, wins: fill(0) };
  }

  /* Começo da partida. Dois jeitos de montar o mapa, escolhidos na sala (s.opts.pick):
     - sorteio: os territórios saem divididos, com uma tropa em cada, e a partida já começa no reforço;
     - escolha: o mapa começa vazio e cada jogador pega um território livre por vez, até fechar. Só então a rodada 1 começa.
     Nos dois, quem joga por último sai na frente na montagem (recebe ou escolhe primeiro): compensa atacar depois. */
  function newGame(s, rng) {
    var c = cfg(s), act = active(s), np = act.length, tries = 0, pick = !!(s.opts && s.opts.pick);
    var again = typeof s.first === 'number' && s.gid !== undefined, last = s.first;   // a sala já teve partida: é revanche
    s.np = np; s.gid = Math.floor(rng() * 1e9);
    if (!s.wins) s.wins = fill(0);
    while (s.wins.length < NS) s.wins.push(0);
    // Na primeira partida da sala quem começa é sorteado. Na revanche a vez de começar passa pro próximo da mesa,
    // pra vantagem de atacar primeiro passar por todo mundo.
    var first = act[Math.floor(rng() * np)];
    if (again) for (var f = 1; f <= NS; f++) { var y = (last + f) % NS; if (act.indexOf(y) >= 0) { first = y; break; } }
    var order = []; for (var i = 0; i < NS; i++) { var x = (first + i) % NS; if (act.indexOf(x) >= 0) order.push(x); }
    s.out = []; s.obj = fill(null);
    if (pick) s.terr = T.map(function () { return { o: -1, a: 0 }; });
    else do {
      // quem joga por último recebe território primeiro: compensa a vantagem de sair na frente
      var ids = shuffle(T.map(function (t) { return t.id; }), rng), rev = order.slice().reverse();
      s.terr = T.map(function () { return { o: -1, a: c.start }; });
      ids.forEach(function (id, n) { s.terr[id].o = rev[n % np]; });
      s.out = [];
      dealObjectives(s, rng);
    } while (tries++ < 30 && act.some(function (k) { return objDone(s, k); }));
    s.hands = fill(function () { return []; });
    s.log = []; s.logId = 0; s.turns = 0; s.bid = 0; s.battle = null; s.trades = 0;
    s.round = 1; s.first = first; s.cap = capOf(c, np); s.scores = null; s.away = fill(0);
    s.deck = c.terrCards ? buildDeck(rng) : null; s.discard = [];
    for (var sc = 0; sc < (c.startCards || 0); sc++) act.forEach(function (k) { s.hands[k].push(drawCard(s, rng)); });
    s.rank = []; s.winner = null; s.why = null; s.phase = 'play';
    s.pool = 0; s.taken = 0; s.conquered = false; s.pending = null; s.mv = {}; s.placed = {}; s.last = -1; s.picks = 0;
    if (pick) {
      if (c.pickObj !== 'depois') dealObjectives(s, rng);   // objetivo na mão antes de escolher: dá pra montar o mapa pensando nele
      s.step = 'pick'; s.turn = pickOrder(s)[0];
      say(s, 'Montagem do mapa: cada um escolhe um território livre por vez. ' + nm(s, s.turn) + ' escolhe primeiro.');
      return;
    }
    s.turn = first;
    say(s, 'Valendo! Na primeira rodada todo mundo só reforça. ' + nm(s, first) + ' começa.');
    startTurn(s);
  }
  /* ---------- montagem do mapa pelos jogadores ---------- */
  function pickOrder(s) {   // ordem de escolha: a ordem de jogo de trás pra frente
    var o = []; for (var i = 0; i < NS; i++) { var x = (s.first + i) % NS; if (s.seats[x]) o.push(x); }
    return o.reverse();
  }
  function freeCount(s) { var n = 0; for (var i = 0; i < NT; i++) if (s.terr[i].o < 0) n++; return n; }
  function canClaim(s, t) { return s.phase === 'play' && s.step === 'pick' && !!s.terr[t] && s.terr[t].o < 0; }
  function claim(s, t, rng) {
    if (!canClaim(s, t)) return false;
    var k = s.turn;
    s.terr[t].o = k; s.terr[t].a = cfg(s).start; s.last = t; s.picks = (s.picks || 0) + 1;   // s.last: o último escolhido, pra tela destacar; s.picks: quantas escolhas já houve
    if (freeCount(s) > 0) { var ord = pickOrder(s); s.turn = ord[(ord.indexOf(k) + 1) % ord.length]; return true; }
    // mapa fechado: sai o objetivo (se ainda não saiu, sem deixar ninguém começar com ele pronto) e começa a rodada 1
    var act = active(s), tries = 0;
    if (!s.obj[act[0]]) { do { dealObjectives(s, rng); } while (tries++ < 30 && act.some(function (x) { return objDone(s, x); })); }
    s.last = -1; s.turn = s.first;
    say(s, 'Mapa fechado. Valendo! Na primeira rodada todo mundo só reforça. ' + nm(s, s.first) + ' começa.');
    startTurn(s);
    return true;
  }

  function startTurn(s) {
    var k = s.turn;
    s.step = 'reinforce'; s.pool = income(s, k); s.taken = 0;
    var ol = openLeft(s);
    if (ol !== Infinity) say(s, 'Largada: nesta rodada ' + nm(s, k) + ' conquista no máximo ' + nTerr(ol) + '.');
    s.conquered = false; s.pending = null; s.mv = {}; s.placed = {};
    while (s.hands[k].length >= HAND_MAX) tradeNow(s, k);   // mão cheia troca sozinha
    finishIfDone(s, k);
  }

  function endTurn(s, rng) {
    var k = s.turn, pos = function (x) { return (x - s.first + NS) % NS; };
    if (s.conquered && s.hands[k].length < HAND_MAX) { s.hands[k].push(drawCard(s, rng)); say(s, nm(s, k) + ' ganhou uma carta pela conquista.'); }
    s.turns++;
    var al = alive(s), nx = k;
    for (var i = 1; i <= NS; i++) { var x = (k + i) % NS; if (al.indexOf(x) >= 0) { nx = x; break; } }
    if (pos(nx) <= pos(k)) {   // a vez deu a volta na mesa: começa outra rodada
      s.round = (s.round || 1) + 1;
      if (s.cap && s.round > s.cap) { finishByScore(s); return; }
      if (cfg(s).winFrom > 1 && s.round === cfg(s).winFrom) say(s, 'Rodada ' + s.round + '. A partir de agora, quem cumprir o objetivo vence.');
      if (s.cap && s.round === s.cap) say(s, 'Última rodada! Se ninguém cumprir o objetivo, vence quem tiver mais pontos.');
    }
    s.turn = nx;
    startTurn(s);
  }

  function rankRest(s, k, w) {
    var rest = alive(s).filter(function (x) { return x !== k; }).sort(function (a, b) { return w(b) - w(a); });
    return [k].concat(rest, s.out.map(function (x) { return x.k; }).reverse());
  }
  function finish(s, k, why) {
    s.rank = rankRest(s, k, function (x) { return count(s, x) * 1000 + armies(s, x); });
    s.phase = 'over'; s.winner = k; s.why = why; s.pending = null;
    if (!s.wins) s.wins = fill(0);
    while (s.wins.length < NS) s.wins.push(0);
    s.wins[k]++;
    say(s, why === 'last' ? nm(s, k) + ' ficou sozinho no mapa e venceu!' : nm(s, k) + ' cumpriu o objetivo secreto e venceu!');
  }
  /* Acabaram as rodadas e ninguém cumpriu o objetivo: vence quem tem mais pontos. Empate, quem tem mais tropas. */
  function finishByScore(s) {
    var w = function (x) { return score(s, x) * 1000 + armies(s, x); };
    var k = alive(s).sort(function (a, b) { return w(b) - w(a); })[0];
    s.scores = seatIds().map(function (x) { return s.seats[x] ? score(s, x) : 0; });
    s.rank = rankRest(s, k, w);
    s.phase = 'over'; s.winner = k; s.why = 'cap'; s.pending = null;
    if (!s.wins) s.wins = fill(0);
    while (s.wins.length < NS) s.wins.push(0);
    s.wins[k]++;
    say(s, 'Fim das rodadas. ' + nm(s, k) + ' venceu por pontos!');
  }
  function finishIfDone(s, k) {
    if (s.phase !== 'play') return true;
    if (alive(s).length <= 1) { finish(s, alive(s)[0], 'last'); return true; }
    // antes da rodada winFrom o objetivo cumprido ainda não vale: a partida segue, sem aviso no registro, porque o objetivo é secreto
    if (objDone(s, k) && (s.round || 1) >= (cfg(s).winFrom || 1)) { finish(s, k, 'obj'); return true; }
    return false;
  }

  /* ---------- cartas ---------- */
  /* Acha um trio trocável: três iguais ou três diferentes. O coringa vale por qualquer naipe. Prefere gastar menos coringas. */
  function bestSet(hand) {
    var best = null, bw = 9;
    for (var a = 0; a < hand.length; a++) for (var b = a + 1; b < hand.length; b++) for (var c = b + 1; c < hand.length; c++) {
      var ks = [hand[a], hand[b], hand[c]].map(cardSym).filter(function (x) { return x !== 'w'; }), w = 3 - ks.length;
      var same = ks.every(function (x) { return x === ks[0]; }), diff = ks.length === ks.filter(function (x, i) { return ks.indexOf(x) === i; }).length;
      if ((same || diff) && w < bw) { best = [a, b, c]; bw = w; }
    }
    return best;
  }
  /* A tabela de troca pode ser uma só ou uma por tamanho de mesa. Com pouca gente cada um recebe muita tropa por turno,
     então a troca precisa valer mais pra fazer diferença. */
  function tradeTable(c, np) { var t = c.trade; return t.length !== undefined ? t : (t[np] || t[4]); }
  function tradeValue(s) {
    var c = cfg(s), n = s.trades || 0, t = tradeTable(c, s.np);
    return n < t.length ? t[n] : t[t.length - 1] + c.tradeStep * (n - t.length + 1);
  }
  function canTrade(s, k) { return s.phase === 'play' && s.turn === k && s.step === 'reinforce' && !!bestSet(s.hands[k]); }
  function tradeNow(s, k) {
    var set = bestSet(s.hands[k]); if (!set) return false;
    var v = tradeValue(s);
    var extra = [];
    set.reverse().forEach(function (i) {
      var c = s.hands[k].splice(i, 1)[0], t = cardTerr(c);
      if (s.discard) s.discard.push(c);
      if (t >= 0 && s.terr[t].o === k) { s.terr[t].a += TERR_BONUS; extra.push(T[t].s); }   // carta de um território que é seu: tropas a mais nele
    });
    s.pool += v; s.trades = (s.trades || 0) + 1;
    say(s, nm(s, k) + ' trocou 3 cartas por ' + v + ' tropas' + (extra.length ? ', mais ' + TERR_BONUS + ' em ' + extra.join(' e ').replace(/\.$/, '') : '') + '.');
    return true;
  }
  function trade(s) { return canTrade(s, s.turn) ? tradeNow(s, s.turn) : false; }

  /* ---------- reforço ---------- */
  /* hold = true é o jeito da tela: as tropas entram mas o reforço só vale depois de confirm(), então dá pra desfazer.
     Sem hold (robôs e simulações), colocar a última tropa já encerra o reforço. */
  function place(s, t, n, rng, hold) {
    var k = s.turn;
    if (s.phase !== 'play' || s.step !== 'reinforce' || !s.terr[t] || s.terr[t].o !== k || !s.pool) return false;
    n = Math.max(1, Math.min(n | 0, s.pool));
    s.terr[t].a += n; s.pool -= n;
    if (!hold) { s.placed = {}; if (s.pool === 0) afterReinforce(s, rng); return true; }
    if (!s.placed) s.placed = {};
    s.placed[t] = (s.placed[t] || 0) + n;   // guarda o que entrou nesta vez, pra poder desfazer até confirmar
    return true;
  }
  /* Tira de volta o que foi colocado nesta vez: de um território (t) ou de todos (t = -1). */
  function unplace(s, t, n) {
    if (s.phase !== 'play' || s.step !== 'reinforce' || !s.placed) return false;
    var ids = t < 0 ? Object.keys(s.placed) : [t], did = false;
    ids.forEach(function (i) {
      var p = s.placed[i] || 0, m = t < 0 ? p : Math.max(1, Math.min(n | 0, p)); if (!p) return;
      s.terr[i].a -= m; s.pool += m; s.placed[i] = p - m; did = true;
    });
    return did;
  }
  /* Só depois de confirmar é que o reforço vale e o ataque começa. */
  function confirm(s, rng) {
    if (s.phase !== 'play' || s.step !== 'reinforce' || s.pool > 0) return false;
    s.placed = {}; afterReinforce(s, rng);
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
    return s.phase === 'play' && s.step === 'attack' && !s.pending && !!A && !!D && A.o === k && A.a >= 2 && D.o !== k && ADJ[from].indexOf(to) >= 0 && openLeft(s) > 0;
  }
  var TAX = 0.10, TAXED = 'Victor';   // imposto do criador: quem senta com esse nome tem 1 chance em 10 de cada dado virar 6
  function taxed(s, k) { return !!s.seats[k] && s.seats[k].name === TAXED; }
  function rollDice(n, rng, lucky) {
    var d = [];
    for (var i = 0; i < n; i++) { var v = 1 + Math.floor(rng() * 6); if (lucky && v < 6 && rng() < TAX) v = 6; d.push(v); }
    return d.sort(function (a, b) { return b - a; });
  }

  /* Uma rodada de dados (ou várias seguidas, com all). O ataque joga até c.atk dados (tropas menos 1), a defesa até c.def.
     Compara maior com maior. Empate é da defesa. */
  function attack(s, from, to, rng, all) {
    if (!canAttack(s, from, to)) return false;
    var c = cfg(s), k = s.turn, A = s.terr[from], D = s.terr[to], d = D.o, la = 0, ld = 0, ad, dd, na, rounds = 0;
    do {
      na = Math.min(c.atk, A.a - 1);
      ad = rollDice(na, rng, taxed(s, k)); dd = rollDice(Math.min(c.def, D.a), rng, taxed(s, d));
      for (var i = 0; i < Math.min(ad.length, dd.length); i++) { if (ad[i] > dd[i]) { D.a--; ld++; } else { A.a--; la++; } }
      rounds++;
    } while (all && D.a > 0 && A.a > 1);
    s.bid++;
    s.battle = { id: s.bid, from: from, to: to, k: k, d: d, ad: ad, dd: dd, la: la, ld: ld, n: rounds, took: false };
    if (D.a > 0) {
      say(s, nm(s, k) + ' atacou ' + T[to].n + ': perdeu ' + la + ' e derrubou ' + ld + '.');
      return true;
    }
    D.o = k; D.a = 1; A.a -= 1;   // uma tropa entra na hora; dá pra levar mais
    s.battle.took = true; s.conquered = true; s.taken = (s.taken || 0) + 1;
    say(s, nm(s, k) + ' tomou ' + T[to].n + ' de ' + nm(s, d) + '!');
    var left = count(s, d);
    if (left === 0) {
      s.out.push({ k: d, by: k });
      while (s.hands[d].length && s.hands[k].length < HAND_MAX) s.hands[k].push(s.hands[d].shift());
      if (s.discard) s.hands[d].forEach(function (c) { s.discard.push(c); });   // o que não coube na mão vai pro descarte, pra voltar ao monte
      s.hands[d] = [];
      say(s, nm(s, d) + ' foi varrido do mapa por ' + nm(s, k) + '!');
    }
    /* Quem tinha o dono deste território como alvo. A carta de eliminar só olha quando o alvo some do mapa; a de derrubar, quando ele fica
       com leave territórios ou menos. Golpe do dono da carta: cumpriu. Golpe de outro jogador: o alvo passa pro próximo da cadeia
       (na carta de derrubar sem down, só quando o alvo é eliminado). Sem próximo, o alvo fica como está. */
    active(s).forEach(function (x) {
      var o = s.obj[x];
      if (!o || o.t !== 'kill' || o.done || o.k !== d || left > (o.leave || 0)) return;
      if (x === k) { o.done = true; return; }
      if (left > 0 && !o.down) return;
      var nx = nextTarget(s, x, o, false, k);   // k deu o golpe: o território que ele acabou de ganhar não conta
      if (nx === undefined && left === 0) nx = nextTarget(s, x, o, true);   // alvo eliminado e ninguém mais de pé: vale quem ainda está no mapa
      if (nx !== undefined) { o.k = nx; o.moved = true; }
    });
    if (finishIfDone(s, k)) return true;
    var extra = Math.min((c.adv || na) - 1, A.a - 1);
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
    if (!s.away) s.away = fill(0);
    s.away[k] = 1;   // marcado como ausente: na próxima vez dele a mesa espera bem menos
    if (s.step === 'pick') {   // na montagem o jogo escolhe no lugar: de preferência um vizinho do que o jogador já tem
      var free = [], near = [];
      s.terr.forEach(function (x, i) { if (x.o < 0) { free.push(i); if (ADJ[i].some(function (j) { return s.terr[j].o === k; })) near.push(i); } });
      var from = near.length ? near : free, t = from[Math.floor(rng() * from.length)];
      say(s, nm(s, k) + ' demorou e o jogo escolheu ' + T[t].n + ' no lugar.');
      return claim(s, t, rng);
    }
    say(s, nm(s, k) + ' dormiu no ponto. O jogo passou a vez.');
    if (s.step === 'reinforce') {
      if (s.pool > 0) {
        var mine = []; s.terr.forEach(function (x, i) { if (x.o === k) mine.push(i); });
        var border = mine.filter(function (i) { return ADJ[i].some(function (j) { return s.terr[j].o !== k; }); });
        var where = border.length ? border : mine;
        while (s.pool > 0) { s.terr[where[Math.floor(rng() * where.length)]].a++; s.pool--; }
      }
      // o que o jogador já colocou e não confirmou vale como confirmado: sem isso, objetivo cumprido no reforço passava batido
      s.placed = {};
      if (finishIfDone(s, k)) return true;
    }
    endTurn(s, rng);
    return true;
  }

  var api = {
    T: T, NT: NT, ADJ: ADJ, REGIONS: REGIONS, BRIDGES: BRIDGES, WORLD: WORLD, CARDS: CARDS, HAND_MAX: HAND_MAX, MODES: MODES,
    cfg: cfg, active: active, alive: alive, count: count, armies: armies, income: income, capitals: capitals, score: score, ownsRegion: ownsRegion, firstRound: firstRound, openLeft: openLeft,
    objText: objText, objProgress: objProgress, objDone: objDone, objLeft: objLeft,
    newRoom: newRoom, newGame: newGame, pickOrder: pickOrder, freeCount: freeCount, canClaim: canClaim, claim: claim,
    cardSym: cardSym, cardTerr: cardTerr, TERR_BONUS: TERR_BONUS, bestSet: bestSet, tradeValue: tradeValue, tradeTable: tradeTable, NS: NS, canTrade: canTrade, trade: trade,
    place: place, unplace: unplace, confirm: confirm, canAttack: canAttack, attack: attack, advance: advance, toMove: toMove, pass: pass,
    movable: movable, canFortify: canFortify, fortify: fortify, timeout: timeout
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DominioEngine = api;
})(typeof self !== 'undefined' ? self : this);
