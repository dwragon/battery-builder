/* Почему сетка выбирает именно такую раскладку: топ кандидатов авто. */
const G = require('../geom.js');
const poly = [{ x: 0, y: 0 }, { x: 450, y: 0 }, { x: 380, y: 300 }];
const S = 20, P = 4;
for (const pack of ['hex', 'grid']) {
  const s = { d: 21.2, fit: 0.15, wall: 1, gap: 0, clear: 3, pack, hx: 22.6, hy: 22.6, autoAngle: true };
  const L = G.layout(s, poly);
  const nb = G.neighbours(L.cells, L.m, pack);
  G.autoGroups(L.cells, L.m, pack, S, P, { trace: true });
  console.log('===', pack, 'кандидаты:');
  const all = globalThis.__cands;
  const show = all.slice(0, 4).concat(all.filter(c => c.band === 'brick'));
  for (const c of show) {
    const hist = {};
    c.links.forEach(n => hist[n] = (hist[n] || 0) + 1);
    console.log(`  ${c.score.toFixed(1)} | band ${c.band} ${c.major}/${c.minor} dir ${c.dirA},${c.dirB} sh ${c.shift} | par ${c.par} | серия ${JSON.stringify(hist)} | weak ${c.weak} broken ${c.broken}`);
  }
}
