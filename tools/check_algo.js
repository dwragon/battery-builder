/* Регрессии алгоритмов раскладки: node -r ./tools/preload.js tools/check_algo.js */
const G = require('../geom.js');
const base = { d: 21.2, fit: .15, wall: 1, gap: 0, clear: 3, hx: 22.6, hy: 22.6, autoAngle: true };
const rect = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 200 }, { x: 0, y: 200 }];
const tri = [{ x: 0, y: 0 }, { x: 450, y: 0 }, { x: 380, y: 300 }];
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// 1. плитка + гамильтонов путь не зависает: 70S1P в треугольнике раньше уходил в экспоненциальный перебор
{
  const s = { ...base, pack: 'grid' }, L = G.layout(s, [{ x: 0, y: 0 }, { x: 380, y: 0 }, { x: 150, y: 250 }]);
  const S = Math.min(70, L.cells.length), t = Date.now();
  G.autoGroups(L.cells, L.m, 'grid', S, 1);
  ok(Date.now() - t < 3000, `autoGroups ${S}S1P в треугольнике за ${Date.now() - t} мс`);
}
// 2. уточнение сдвига решётки не теряет места и находит лишние на треугольнике
for (const [nm, poly] of [['rect', rect], ['tri', tri]]) for (const pack of ['hex', 'grid']) {
  const s = { ...base, pack }, a = G.layout({ ...s, noRefine: true }, poly).cells.length, b = G.layout(s, poly).cells.length;
  ok(b >= a, `layout ${nm} ${pack}: ${a} → ${b}`);
}
ok(G.layout({ ...base, pack: 'hex' }, tri).cells.length >= 126, 'layout tri hex: не меньше 126 мест');
// 3. заводская раскладка: группы связные и в сотах, и в сетке, и в треугольнике
for (const [nm, poly] of [['rect', rect], ['tri', tri]]) for (const pack of ['hex', 'grid']) for (const [S, P] of [[20, 4], [13, 5], [10, 3]]) {
  const L = G.layout({ ...base, pack }, poly); if (L.cells.length < S * P) continue;
  const nb = G.neighbours(L.cells, L.m, pack), e = G.evaluate(G.factoryGroups(L.cells, L.m, pack, S, P), S, P, nb);
  ok(e.broken.length <= 1 && !e.links.some(n => !n), `factory ${nm} ${pack} ${S}S${P}P: разорвано ${e.broken.length}, без контакта ${e.links.filter(n => !n).length}`);
}
process.exit(fails ? 1 : 0);
