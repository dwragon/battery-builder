/* Сетка на треугольнике: контакты серии и параллели для авто и умной раскладки. */
const G = require('../geom.js');
const poly = [{ x: 0, y: 0 }, { x: 450, y: 0 }, { x: 380, y: 300 }];
const S = 20, P = 4;
for (const pack of ['hex', 'grid']) {
  const s = { d: 21.2, fit: 0.15, wall: 1, gap: 0, clear: 3, pack, hx: 22.6, hy: 22.6, autoAngle: true };
  const L = G.layout(s, poly);
  const nb = G.neighbours(L.cells, L.m, pack);
  const auto = G.autoGroups(L.cells, L.m, pack, S, P);
  const used = L.cells.filter((_, i) => auto[i] >= 0);
  const mx = used.reduce((t, c) => t + c.x, 0) / used.length, my = used.reduce((t, c) => t + c.y, 0) / used.length;
  const cost = L.cells.map(c => 1 * Math.hypot(c.x - mx, c.y - my) / L.m.px);
  let best = { score: -Infinity, g: auto };
  for (let seed = 1; seed <= 8; seed++) {
    const o = G.optimizer(nb, S, P, auto, seed, cost);
    o.run(1200000, 100, 0.3);
    if (o.score() > best.score) best = { score: o.score(), g: o.best() };
  }
  const o2 = G.optimizer(nb, S, P, best.g, 777, cost);
  o2.run(500000, 5, 0.2);
  const ev = g => {
    const e = G.evaluate(g, S, P, nb);
    const deg = new Array(g.length).fill(0);
    g.forEach((v, i) => { if (v >= 0) for (const j of nb[i]) if (g[j] === v) deg[i]++; });
    let mn = 99, tot = 0;
    g.forEach((v, i) => { if (v >= 0) { mn = Math.min(mn, deg[i]); tot += deg[i]; } });
    const cen = k => { const ids = g.map((v, i) => v === k ? i : -1).filter(i => i >= 0); return ids.length ? { x: ids.reduce((t, i) => t + L.cells[i].x, 0) / ids.length, y: ids.reduce((t, i) => t + L.cells[i].y, 0) / ids.length } : null; };
    const a = cen(0), b = cen(S - 1);
    return { sMin: Math.min(...e.links), sSum: e.links.reduce((x, y) => x + y, 0), par: +(100 * tot / (S * P * (P - 1))).toFixed(0), parMin: mn,
      bb: a && b ? +Math.hypot(a.x - b.x, a.y - b.y).toFixed(0) : null, broken: e.broken.length, wrong: e.wrong.length };
  };
  console.log(`${pack} авто :`, JSON.stringify(ev(auto)));
  console.log(`${pack} умная:`, JSON.stringify(ev(o2.best())));
}
