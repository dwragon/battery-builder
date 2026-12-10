/* Проверка генератора шин: сколько островков и какие габариты. */
const G = require('../geom.js');
const s = { d: 21.2, fit: 0.15, wall: 1, gap: 0, clear: 3, pack: 'hex', hx: 22.6, hy: 22.6, autoAngle: true };
const poly = [{ x: 0, y: 0 }, { x: 480, y: 0 }, { x: 480, y: 96 }, { x: 0, y: 96 }];
const S = 20, P = 4;
const L = G.layout(s, poly);
const nb = G.neighbours(L.cells, L.m, 'hex');
const group = G.factoryGroups(L.cells, L.m, 'hex', S, P);
const data = G.stripShapes(L.cells, nb, group, { width: 8, pad: 10, hole: 0, mode: 'all' });
let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
for (const d of data) for (const p of d.pieces) for (const pl of p) for (const q of pl) {
  x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y);
}
for (const d of data) {
  const polys = d.pieces.reduce((t, p) => t + p.length, 0);
  console.log((d.bottom ? 'низ  ' : 'верх '), 'островков', d.pieces.length, 'контуров', polys);
}
console.log('габарит шин, мм:', (x1 - x0).toFixed(1), '×', (y1 - y0).toFixed(1));
const withHole = G.stripShapes(L.cells, nb, group, { width: 8, pad: 10, hole: 6, mode: 'all' });
console.log('с отверстием Ø6: островков', withHole.reduce((t, d) => t + d.pieces.length, 0));
