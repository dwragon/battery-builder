/* Сравнение стартов отжига для сетки: змейка против плотной плитки. */
const G = require('../geom.js');
const poly = [{ x: 0, y: 0 }, { x: 450, y: 0 }, { x: 380, y: 300 }];
const S = 20, P = 4;
for (const pack of ['hex', 'grid']) {
  const s = { d: 21.2, fit: 0.15, wall: 1, gap: 0, clear: 3, pack, hx: 22.6, hy: 22.6, autoAngle: true };
  const L = G.layout(s, poly);
  const nb = G.neighbours(L.cells, L.m, pack);
  const used = L.cells.filter((_, i) => true).slice(0, 1);
  const cells = L.cells, mx = cells.reduce((t, c) => t + c.x, 0) / cells.length, my = cells.reduce((t, c) => t + c.y, 0) / cells.length;
  const cost = cells.map(c => 1 * Math.hypot(c.x - mx, c.y - my) / L.m.px);
  const ev = g => {
    const e = G.evaluate(g, S, P, nb);
    const deg = new Array(g.length).fill(0);
    g.forEach((v, i) => { if (v >= 0) for (const j of nb[i]) if (g[j] === v) deg[i]++; });
    let mn = 99, tot = 0;
    g.forEach((v, i) => { if (v >= 0) { mn = Math.min(mn, deg[i]); tot += deg[i]; } });
    return { sMin: Math.min(...e.links), sSum: e.links.reduce((x, y) => x + y, 0), par: +(100 * tot / (S * P * (P - 1))).toFixed(0), parMin: mn, broken: e.broken.length, wrong: e.wrong.length };
  };
  const starts = { авто: G.autoGroups(cells, L.m, pack, S, P), плитка: G.brickGroups(cells, nb, S, P) };
  for (const [name, st] of Object.entries(starts)) {
    let best = null;
    for (let seed = 1; seed <= 6; seed++) {
      const o = G.optimizer(nb, S, P, st, seed, cost);
      o.run(1200000, 100, 0.3);
      if (!best || o.score() > best.score()) best = o;
    }
    const o2 = G.optimizer(nb, S, P, best.best(), 777, cost);
    o2.run(500000, 5, 0.2);
    console.log(`${pack} старт ${name}:`, JSON.stringify(ev(o2.best())));
  }
}
