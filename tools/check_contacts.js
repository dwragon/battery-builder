/* Проверяем «умную расстановку»: как приложение (горячие попытки + доводка).
   Цель — максимум параллельных контактов внутри групп при целой серии. */
const G = require('../geom.js');

function intraStats(group, S, P, nb) {
  const Gg = Array.from({ length: S }, () => []);
  group.forEach((g, i) => { if (g >= 0 && g < S) Gg[g].push(i); });
  let totalEdges = 0, minDeg = 1e9, badCells = 0;
  for (let g = 0; g < S; g++) {
    const ids = Gg[g];
    if (ids.length !== P) continue;
    let edges = 0;
    const deg = new Map(ids.map(i => [i, 0]));
    for (const i of ids) for (const j of nb[i]) if (j > i && deg.has(j)) { edges++; deg.set(i, deg.get(i) + 1); deg.set(j, deg.get(j) + 1); }
    totalEdges += edges;
    for (const i of ids) { const d = deg.get(i); minDeg = Math.min(minDeg, d); if (d < P - 1) badCells++; }
  }
  return { totalEdges, minDeg, badCells };
}

const polys = {
  rect: [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 200 }, { x: 0, y: 200 }],
  tri: [{ x: 0, y: 0 }, { x: 450, y: 0 }, { x: 380, y: 300 }],
};

for (const [nm, poly] of Object.entries(polys)) {
  for (const pack of ['hex', 'grid']) {
    for (const [S, P] of [[20, 4], [13, 5]]) {
      const s = { d: 21.2, fit: 0.15, wall: 1, gap: 0, clear: 3, pack, hx: 22.6, hy: 22.6, autoAngle: true };
      const L = G.layout(s, poly);
      const nb = G.neighbours(L.cells, L.m, pack);
      const start = G.autoGroups(L.cells, L.m, pack, S, P);
      const used = L.cells.filter((_, i) => start[i] >= 0);
      const mx = used.reduce((t, c) => t + c.x, 0) / used.length, my = used.reduce((t, c) => t + c.y, 0) / used.length;
      const cost = L.cells.map(c => 4 * Math.hypot(c.x - mx, c.y - my) / L.m.px);

      // протокол приложения: 8 горячих попыток + холодная доводка
      let best = { score: -Infinity, g: start };
      for (let seed = 1; seed <= 8; seed++) {
        const o = G.optimizer(nb, S, P, start, seed, cost);
        o.run(1500000, 100, 0.3);
        if (o.score() > best.score) best = { score: o.score(), g: o.best() };
      }
      const o2 = G.optimizer(nb, S, P, best.g, 777, cost);
      o2.run(600000, 5, 0.2);
      const g = o2.best();

      const a = intraStats(start, S, P, nb);
      const b = intraStats(g, S, P, nb);
      const e = G.evaluate(g, S, P, nb);
      const parMax = S * P * (P - 1) / 2;
      const aPct = 100 * a.totalEdges / parMax, bPct = 100 * b.totalEdges / parMax;
      console.log(`${nm} ${pack} ${S}S${P}P: авто ${aPct.toFixed(0)}% (мин.степень ${a.minDeg}) → умная ${bPct.toFixed(0)}% ` +
        `(мин.степень ${b.minDeg}, не касаются всех ${b.badCells}), серия min=${Math.min(...e.links)} sum=${e.links.reduce((x, y) => x + y, 0)} broken=${e.broken.length}`);
    }
  }
}
