// Kural motoru testi: bilinen perft sayıları + birkaç SAN/durum kontrolü
require('../web/kurallar.js');
const { Oyun } = globalThis.Satranc;
const T = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 4, 197281],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 5, 674624],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 4, 422333],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379],
  ['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', 3, 89890],
];
let ok = true;
for (const [fen, d, beklenen] of T) {
  const t0 = Date.now(), n = new Oyun(fen).perft(d);
  console.log(n === beklenen ? 'OK ' : 'HATA', d, n, beklenen, (Date.now() - t0) + 'ms');
  if (n !== beklenen) ok = false;
}
const g = new Oyun();
for (const u of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) g.oyna(u);
console.log(g.kayit.map(k => k.san).join(' '), JSON.stringify(g.durum()));
if (g.kayit[3].san !== 'Qh4#' || g.durum().neden !== 'mat') ok = false;
const h = new Oyun('7k/8/8/8/8/8/1R6/K5R1 w - - 0 1'); h.oyna('b2b7');
console.log('pat:', JSON.stringify(h.durum())); if (h.durum().neden !== 'pat') ok = false;
const r = new Oyun();
for (const u of ['g1f3','g8f6','f3g1','f6g8','g1f3','g8f6','f3g1','f6g8']) r.oyna(u);
console.log('tekrar:', JSON.stringify(r.durum())); if (r.durum()?.neden !== 'tekrar') ok = false;
const a = new Oyun('k7/8/8/8/8/8/8/R3K2R w KQ - 0 1');
console.log(a.san(a.bul('e1g1')), a.san(a.bul('e1c1')), new Oyun('k7/8/8/8/8/8/8/R6R w - - 0 1').san(new Oyun('k7/8/8/8/8/8/8/R6R w - - 0 1').bul('a1d1')));
const p = new Oyun('k7/4P3/8/8/8/8/8/K7 w - - 0 1'); console.log(p.san(p.bul('e7e8q')), p.fen());
process.exit(ok ? 0 : 1);
