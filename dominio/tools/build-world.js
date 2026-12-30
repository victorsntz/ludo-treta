/* Gera dominio/world.js: o mapa-múndi do Domínio Treta.
   Fonte: Natural Earth 1:110m (domínio público), pelo pacote world-atlas.
   O que este script faz: agrupa países reais em territórios, parte os países gigantes por meridiano,
   projeta em Mercator, descobre quem faz fronteira com quem e escolhe onde vai o número de tropas.
   Uso: npm install world-atlas topojson-client && node build-world.js <saida.js> */
const topo = require('world-atlas/countries-110m.json');
const tj = require('topojson-client');
const fs = require('fs');

const W = 1000, LON0 = -169, LAT_TOP = 79, LAT_BOT = -56;
const SMOOTH = +(process.env.SMOOTH || 1), MIN_AREA = 14;   // passadas de suavização do contorno; ilha menor que isso não é desenhada
const merc = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
const K = W / (2 * Math.PI), YTOP = merc(LAT_TOP), H = Math.round((YTOP - merc(LAT_BOT)) * K);
const proj = ([lon, lat]) => [(lon - LON0) / 360 * W, (YTOP - merc(Math.max(-70, Math.min(84.5, lat)))) * K];

/* território: [chave, nome, continente, países inteiros] */
const GROUPS = [
  // América do Norte
  ['alasca', 'Alasca', 'N', []],
  ['canada', 'Canadá', 'N', ['Canada']],
  ['groenlandia', 'Groenlândia', 'N', ['Greenland']],
  ['eua_o', 'Costa Oeste', 'N', []],
  ['eua_l', 'Costa Leste', 'N', []],
  ['mexico', 'México', 'N', ['Mexico']],
  ['america_central', 'América Central', 'N', ['Guatemala', 'Belize', 'Honduras', 'El Salvador', 'Nicaragua', 'Costa Rica', 'Panama', 'Cuba', 'Haiti', 'Dominican Rep.', 'Jamaica', 'Bahamas', 'Puerto Rico', 'Trinidad and Tobago']],
  // América do Sul
  ['venezuela', 'Venezuela e Guianas', 'S', ['Venezuela', 'Guyana', 'Suriname']],
  ['colombia', 'Colômbia e Equador', 'S', ['Colombia', 'Ecuador']],
  ['peru', 'Peru', 'S', ['Peru']],
  ['bolivia', 'Bolívia e Paraguai', 'S', ['Bolivia', 'Paraguay']],
  ['brasil', 'Brasil', 'S', ['Brazil']],
  ['chile', 'Chile', 'S', ['Chile']],
  ['argentina', 'Argentina e Uruguai', 'S', ['Argentina', 'Uruguay', 'Falkland Is.']],
  // Europa
  ['nordicos', 'Países Nórdicos', 'E', ['Norway', 'Sweden', 'Finland', 'Denmark', 'Iceland']],
  ['britanicas', 'Ilhas Britânicas', 'E', ['United Kingdom', 'Ireland']],
  ['ocidental', 'Europa Ocidental', 'E', ['Portugal', 'Spain', 'Belgium', 'Netherlands', 'Luxembourg']],
  ['central', 'Europa Central', 'E', ['Germany', 'Switzerland', 'Austria', 'Czechia', 'Poland', 'Slovakia', 'Hungary']],
  ['balcas', 'Itália e Bálcãs', 'E', ['Italy', 'Slovenia', 'Croatia', 'Bosnia and Herz.', 'Serbia', 'Montenegro', 'Kosovo', 'Albania', 'Macedonia', 'Greece', 'Bulgaria', 'Romania']],
  ['leste', 'Leste Europeu', 'E', ['Ukraine', 'Belarus', 'Moldova', 'Estonia', 'Latvia', 'Lithuania']],
  ['russia', 'Rússia', 'E', []],
  // África
  ['magrebe', 'Magrebe', 'F', ['Morocco', 'W. Sahara', 'Algeria', 'Tunisia', 'Libya']],
  ['egito', 'Egito e Sudão', 'F', ['Egypt', 'Sudan']],
  ['afr_ocidental', 'África Ocidental', 'F', ['Mauritania', 'Mali', 'Niger', 'Senegal', 'Gambia', 'Guinea-Bissau', 'Guinea', 'Sierra Leone', 'Liberia', "Côte d'Ivoire", 'Burkina Faso', 'Ghana', 'Togo', 'Benin', 'Nigeria']],
  ['afr_central', 'África Central', 'F', ['Chad', 'Central African Rep.', 'Cameroon', 'Eq. Guinea', 'Gabon', 'Congo', 'Dem. Rep. Congo', 'S. Sudan']],
  ['afr_oriental', 'África Oriental', 'F', ['Ethiopia', 'Eritrea', 'Djibouti', 'Somalia', 'Somaliland', 'Kenya', 'Uganda', 'Tanzania', 'Rwanda', 'Burundi']],
  ['afr_austral', 'África Austral', 'F', ['Angola', 'Zambia', 'Malawi', 'Mozambique', 'Zimbabwe', 'Namibia', 'Botswana', 'South Africa', 'Lesotho', 'eSwatini']],
  ['madagascar', 'Madagascar', 'F', ['Madagascar']],
  // Ásia
  ['turquia', 'Turquia e Cáucaso', 'A', ['Turkey', 'Cyprus', 'N. Cyprus', 'Georgia', 'Armenia', 'Azerbaijan']],
  ['oriente_medio', 'Oriente Médio', 'A', ['Syria', 'Lebanon', 'Israel', 'Palestine', 'Jordan', 'Iraq', 'Kuwait', 'Saudi Arabia', 'Yemen', 'Oman', 'United Arab Emirates', 'Qatar']],
  ['ira', 'Irã', 'A', ['Iran']],
  ['paquistao', 'Paquistão e Afeganistão', 'A', ['Pakistan', 'Afghanistan']],
  ['asia_central', 'Ásia Central', 'A', ['Kazakhstan', 'Uzbekistan', 'Turkmenistan', 'Kyrgyzstan', 'Tajikistan']],
  ['siberia', 'Sibéria', 'A', []],
  ['extremo', 'Extremo Oriente', 'A', []],
  ['mongolia', 'Mongólia', 'A', ['Mongolia']],
  ['china_o', 'Tibete e Xinjiang', 'A', []],
  ['china_l', 'China', 'A', ['Taiwan']],
  ['india', 'Índia', 'A', ['India', 'Nepal', 'Bhutan', 'Bangladesh', 'Sri Lanka']],
  ['sudeste', 'Sudeste Asiático', 'A', ['Myanmar', 'Thailand', 'Laos', 'Vietnam', 'Cambodia']],
  ['japao', 'Coreia e Japão', 'A', ['Japan', 'South Korea', 'North Korea']],
  // Oceania
  ['indonesia', 'Indonésia e Filipinas', 'O', ['Indonesia', 'Brunei', 'Timor-Leste', 'Philippines']],
  ['nova_guine', 'Nova Guiné', 'O', ['Papua New Guinea', 'Solomon Is.']],
  ['australia_o', 'Austrália Ocidental', 'O', []],
  ['australia_l', 'Austrália Oriental', 'O', []],
  ['nz', 'Nova Zelândia', 'O', ['New Zealand', 'New Caledonia', 'Vanuatu']]
];
/* Rotas pelo mar. "wrap" liga pelas bordas do mapa (o estreito de Bering). */
const LINKS = [
  ['alasca', 'extremo', true], ['groenlandia', 'canada'], ['groenlandia', 'nordicos'], ['eua_l', 'america_central'],
  ['brasil', 'afr_ocidental'], ['ocidental', 'magrebe'], ['balcas', 'magrebe'], ['britanicas', 'ocidental'], ['britanicas', 'nordicos'],
  ['oriente_medio', 'afr_oriental'], ['afr_austral', 'madagascar'], ['afr_oriental', 'madagascar'],
  ['sudeste', 'indonesia'], ['china_l', 'indonesia'], ['indonesia', 'australia_o'], ['nova_guine', 'australia_l'], ['australia_l', 'nz']
];
const IGNORED = ['Antarctica', 'Fr. S. Antarctic Lands', 'Fiji'];

const geoms = topo.objects.countries.geometries, byName = {};
geoms.forEach(g => { byName[g.properties.name] = g; });
const polysOf = name => { const f = tj.feature(topo, byName[name]).geometry; return f.type === 'Polygon' ? [f.coordinates] : f.coordinates; };
const lonRange = poly => { let a = 1e9, b = -1e9; poly[0].forEach(p => { a = Math.min(a, p[0]); b = Math.max(b, p[0]); }); return [a, b]; };
const latMean = poly => poly[0].reduce((s, p) => s + p[1], 0) / poly[0].length;

/* Corta um anel por um meridiano e devolve a parte de um dos lados. */
function clipRing(ring, L, keepWest) {
  const inside = p => keepWest ? p[0] <= L : p[0] >= L, out = [];
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i], b = ring[i + 1], ia = inside(a), ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) {   // sempre do ponto mais a oeste pro mais a leste: os dois lados do corte recebem a mesma coordenada
      const p = a[0] < b[0] ? a : b, q = a[0] < b[0] ? b : a, t = (L - p[0]) / (q[0] - p[0]);
      out.push([L, +(p[1] + t * (q[1] - p[1])).toFixed(4)]);
    }
  }
  if (out.length < 3) return null;
  out.push(out[0]);
  return out;
}
function split(polys, L) {
  const west = [], east = [];
  polys.forEach(poly => {
    const [a, b] = lonRange(poly);
    if (b <= L) west.push(poly); else if (a >= L) east.push(poly);
    else { const w = clipRing(poly[0], L, true), e = clipRing(poly[0], L, false); if (w) west.push([w]); if (e) east.push([e]); }
  });
  return [west, east];
}

const shapes = {}, used = new Set();
GROUPS.forEach(([key, , , names]) => {
  names.forEach(n => { if (!byName[n]) throw new Error('país não existe: ' + n); used.add(n); });
  shapes[key] = names.length ? (m => m.type === 'Polygon' ? [m.coordinates] : m.coordinates)(tj.merge(topo, names.map(n => byName[n]))) : [];
});
// países partidos
used.add('United States of America'); used.add('Russia'); used.add('China'); used.add('Australia'); used.add('France'); used.add('Malaysia');
const usa = polysOf('United States of America');
shapes.alasca = usa.filter(p => latMean(p) > 50 && lonRange(p)[1] < -125);
const mainland = usa.filter(p => latMean(p) > 24 && latMean(p) <= 50 && lonRange(p)[0] > -130);
[shapes.eua_o, shapes.eua_l] = split(mainland, -98);
const russia = polysOf('Russia').map(poly => poly.map(r => r.map(p => p[0] < -100 ? [p[0] + 360, p[1]] : p)));   // a ponta que passa do meridiano 180 continua do lado direito do mapa
const [ruW, ruRest] = split(russia, 60), [ruMid, ruEast] = split(ruRest, 105);
shapes.russia = ruW; shapes.siberia = ruMid; shapes.extremo = ruEast;
const [cnW, cnE] = split(polysOf('China'), 100);
shapes.china_o = cnW; shapes.china_l = shapes.china_l.concat(cnE);
const [auW, auE] = split(polysOf('Australia'), 134);
shapes.australia_o = auW; shapes.australia_l = auE;
polysOf('France').forEach(p => { if (lonRange(p)[1] < -40) shapes.venezuela.push(p); else shapes.ocidental.push(p); });   // Guiana Francesa fica na América do Sul
polysOf('Malaysia').forEach(p => { if (lonRange(p)[0] > 108) shapes.indonesia.push(p); else shapes.sudeste.push(p); });    // Bornéu com a Indonésia, península com o Sudeste Asiático
const left = geoms.map(g => g.properties.name).filter(n => !used.has(n) && !IGNORED.includes(n));
if (left.length) throw new Error('país sem território: ' + left.join(', '));

/* ---------- projeção, rótulo e vizinhança ---------- */
const r1 = v => Math.round(v * 10) / 10;
const area = ring => { let s = 0; for (let i = 0; i < ring.length - 1; i++) s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]; return Math.abs(s) / 2; };
const insideRing = (x, y, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const distSeg = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0; return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); };
/* Ponto mais "pra dentro" do polígono: onde o número de tropas cabe melhor. */
function labelPoint(ring) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  ring.forEach(p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
  let best = [(x0 + x1) / 2, (y0 + y1) / 2], bd = -1; const N = 36;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const x = x0 + (x1 - x0) * i / N, y = y0 + (y1 - y0) * j / N;
    if (!insideRing(x, y, ring)) continue;
    let d = 1e9; for (let k = 0; k < ring.length - 1; k++) d = Math.min(d, distSeg(x, y, ring[k], ring[k + 1]));
    if (d > bd) { bd = d; best = [x, y]; }
  }
  return best;
}

const NUDGE = { japao: [2, 3], america_central: [-6, -1], britanicas: [-5, -3], ocidental: [-7, 10], peru: [-4, 0], bolivia: [3, 2] };   // fichas que ficariam coladas
const key = p => p[0] + '_' + p[1];
/* 1) projeta, descarta o que não aparece e guarda os vértices originais (é por eles que se sabe quem é vizinho) */
const raw = GROUPS.map(([k, name, reg]) => {
  let polys = shapes[k].map(poly => poly.map(ring => ring.map(p => proj(p).map(r1))));
  polys = polys.filter(p => p[0].some(q => q[1] > 0 && q[1] < H));                    // fora do quadro não entra
  const big = Math.max.apply(null, polys.map(p => area(p[0])));
  polys = polys.filter(p => area(p[0]) >= Math.min(MIN_AREA, big));                   // ilhota some
  if (!polys.length) throw new Error('território vazio: ' + k);
  const verts = new Set(); polys.forEach(poly => poly.forEach(ring => ring.forEach(p => verts.add(key(p)))));
  return { key: k, n: name, r: reg, polys, verts };
});
/* 2) suaviza o contorno cortando os cantos (Chaikin). Para dois vizinhos continuarem encaixados sem fresta,
      os pontos de cada trecho saem sempre da mesma conta, e os vértices onde a vizinhança muda ficam parados. */
function smooth(all) {
  const count = {};
  all.forEach(t => { const seen = new Set(); t.polys.forEach(poly => poly.forEach(ring => ring.forEach(p => seen.add(key(p))))); seen.forEach(k => { count[k] = (count[k] || 0) + 1; }); });
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const cut = (u, v) => { const fwd = key(u) < key(v), a = fwd ? u : v, b = fwd ? v : u, p = lerp(a, b, 0.25).map(r2), q = lerp(a, b, 0.75).map(r2); return fwd ? [p, q] : [q, p]; };
  return all.map(t => Object.assign({}, t, { polys: t.polys.map(poly => poly.map(ring => {
    const pts = ring.slice(0, -1), n = pts.length;
    if (n < 4) return ring;
    const fixed = pts.map((p, i) => { const c = count[key(p)], a = count[key(pts[(i + n - 1) % n])], b = count[key(pts[(i + 1) % n])]; return c >= 3 || c !== a || c !== b; });
    // cada trecho vira dois pontos (a 1/4 e a 3/4 do caminho). Vértice solto some; vértice parado continua no lugar.
    const res = [];
    for (let i = 0; i < n; i++) {
      const u = pts[i], v = pts[(i + 1) % n], [p, q] = cut(u, v);
      if (fixed[i]) res.push(u);
      res.push(p, q);
    }
    res.push(res[0]);
    return res;
  })) }));
}
const r2 = v => Math.round(v * 100) / 100;
let work = raw;
for (let it = 0; it < SMOOTH; it++) work = smooth(work);

const terr = work.map((t, ti) => {
  const polys = t.polys, k = t.key;
  const main = raw[ti].polys.reduce((a, b) => area(a[0]) > area(b[0]) ? a : b);
  let [lx, ly] = labelPoint(main[0]); if (NUDGE[k]) { lx += NUDGE[k][0]; ly += NUDGE[k][1]; }
  ly = Math.max(14, Math.min(H - 14, ly));
  const f = v => String(Math.round(v * 10) / 10);
  const d = polys.map(poly => poly.map(ring => 'M' + ring.slice(0, -1).map(p => f(p[0]) + ' ' + f(p[1])).join('L') + 'Z').join('')).join('');
  return { key: k, n: t.n, r: t.r, x: r1(lx), y: r1(ly), d, verts: raw[ti].verts, pts: polys.reduce((s, p) => s + p[0].length, 0) };
});
const idx = {}; terr.forEach((t, i) => { idx[t.key] = i; });
const adj = terr.map(() => []);
const link = (a, b) => { if (a !== b && !adj[a].includes(b)) { adj[a].push(b); adj[b].push(a); } };
for (let a = 0; a < terr.length; a++) for (let b = a + 1; b < terr.length; b++) {   // fronteira de terra: dois ou mais vértices em comum
  let n = 0; for (const v of terr[a].verts) if (terr[b].verts.has(v) && ++n >= 2) break;
  if (n >= 2) link(a, b);
}
const links = LINKS.map(([a, b, wrap]) => { if (idx[a] === undefined || idx[b] === undefined) throw new Error('rota torta: ' + a + '-' + b); const land = adj[idx[a]].includes(idx[b]); link(idx[a], idx[b]); return land ? null : [idx[a], idx[b], wrap ? 1 : 0]; }).filter(Boolean);
adj.forEach(a => a.sort((x, y) => x - y));

// relatório
const seen = new Set([0]), q = [0]; while (q.length) for (const j of adj[q.shift()]) if (!seen.has(j)) { seen.add(j); q.push(j); }
console.log('territórios:', terr.length, '| tamanho do mapa:', W + 'x' + H, '| todos ligados:', seen.size === terr.length, '| pontos:', terr.reduce((s, t) => s + t.pts, 0));
const byReg = {}; terr.forEach(t => { (byReg[t.r] = byReg[t.r] || []).push(t.n); });
Object.keys(byReg).forEach(r => console.log(' ', r, byReg[r].length, byReg[r].join(', ')));
terr.forEach((t, i) => console.log(String(i).padStart(2), t.n.padEnd(24), '->', adj[i].map(j => terr[j].n).join(', ')));

const data = { w: W, h: H, terr: terr.map(t => ({ n: t.n, r: t.r, x: t.x, y: t.y, d: t.d })), adj, links };
const js = '/* Mapa-múndi do Domínio Treta. Arquivo gerado por tools/build-world.js a partir do Natural Earth 1:110m (domínio público).\n' +
  '   Cada território: nome, continente, onde vai o número de tropas (x, y) e o contorno (d). Não edite na mão. */\n' +
  '(function (root) {\n  var W = ' + JSON.stringify(data) + ';\n' +
  "  if (typeof module !== 'undefined' && module.exports) module.exports = W; else root.DominioWorld = W;\n})(typeof self !== 'undefined' ? self : this);\n";
fs.writeFileSync(process.argv[2], js);
console.log('gravado:', process.argv[2], Math.round(js.length / 1024) + ' KB');
