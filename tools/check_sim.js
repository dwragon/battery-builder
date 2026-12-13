/* Проверки расчёта ленты: node -r ./tools/preload.js tools/check_sim.js */
const G = require('../geom.js'), Sim = require('../sim.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.abs(b);

// 1. полоса между двумя банками: сопротивление листа ≈ ρL/(w·t)
{
  const w = 10, Lx = 40, mk = (t) => {
    const cells = [{ x: 0, y: 0 }, { x: Lx, y: 0 }], group = [0, 1];
    const data = G.stripShapes(cells, [[1], [0]], group, { width: w, pad: w, hole: 0, mode: 'all' });
    const m = Sim.build(data, cells, group, 2, { pitch: 0.5, cellD: 10, patch: 0.4 });
    const sh = Sim.sheet('Cu', t, 0);
    const r = Sim.solve(m, { I: 10, sheet: sh, Rint: 1e-9, Rw: 1e-9, hc: 10, gcell: 0 });
    return { r, sh, m };
  };
  const { r, sh, m } = mk(0.15);
  const Rexp = sh.R * (Lx / w);                 // между центрами площадок
  ok(near(r.Rtot, Rexp, 0.18), `полоса Cu 0.15 мм: R = ${(r.Rtot * 1e3).toFixed(3)} мОм, ожидалось ≈ ${(Rexp * 1e3).toFixed(3)} (CG ${r.it} ит.)`);
  const r2 = Sim.solve(m, { I: 10, sheet: Sim.sheet('Cu', 0.3, 0), Rint: 1e-9, Rw: 1e-9, hc: 10, gcell: 0 });
  ok(near(r2.Rtot, r.Rtot / 2, 0.02), 'двойная толщина — вдвое меньше сопротивление');
  ok(near(r.Pplate, 100 * r.Rtot, 0.02), `P = I²R: ${r.Pplate.toFixed(4)} Вт`);
  const ni = Sim.solve(m, { I: 10, sheet: Sim.sheet('Ni', 0.15, 0), Rint: 1e-9, Rw: 1e-9, hc: 10, gcell: 0 });
  ok(ni.Rtot > r.Rtot * 3.5 && ni.Rtot < r.Rtot * 6, 'никель в 4–5 раз хуже меди');
  ok(r.Tmax > 0 && r.Tmax < 200, `нагрев ${r.Tmax.toFixed(1)} К (только конвекция)`);
}
// 2. реальная раскладка 20S4P: ток поровну по банкам, потери растут как I², медь+никель лучше никеля
{
  const base = { d: 21.2, fit: .15, wall: 1, gap: 0, clear: 3, hx: 22.6, hy: 22.6, autoAngle: true, pack: 'hex' };
  const rect = [{ x: 0, y: 0 }, { x: 340, y: 0 }, { x: 340, y: 160 }, { x: 0, y: 160 }];
  const L = G.layout(base, rect), nb = G.neighbours(L.cells, L.m, 'hex');
  const S = 20, P = 4, group = G.autoGroups(L.cells, L.m, 'hex', S, P, {});
  const data = G.stripShapes(L.cells, nb, group, { width: 8, pad: 10, hole: 0, mode: 'all' });
  const t0 = Date.now(), m = Sim.build(data, L.cells, group, S, { pitch: 1.0, cellD: 21.2 });
  console.log('     узлов', m.n, 'построено за', Date.now() - t0, 'мс');
  const run = (pre, t, tc, I) => Sim.solve(m, { I, sheet: Sim.sheet(pre, t, tc), Rint: 0.015, Rw: 0.0003, hc: 15, gcell: 0.15 });
  const t1 = Date.now(), a = run('Ni', 0.15, 0, 50);
  console.log('     решение', Date.now() - t1, 'мс, CG', a.it, '/', a.Tit);
  const used = a.cur.filter(x => x !== 0);
  ok(used.length === 80, `токи считаются у ${used.length} банок из 80`);
  const avg = used.reduce((q, v) => q + Math.abs(v), 0) / used.length;
  ok(near(avg, 50 / 4, 0.02), `средний ток банки ${avg.toFixed(2)} А (ожидалось 12.5)`);
  const b = run('Ni', 0.15, 0, 100);
  ok(near(b.Pplate, a.Pplate * 4, 0.01), 'потери ленты растут как I²');
  const c = run('Cu', 0.15, 0, 50), d = run('Ni+Cu', 0.15, 0.1, 50), e = run('SS', 0.15, 0, 50);
  ok(c.Pplate < d.Pplate && d.Pplate < a.Pplate && a.Pplate < e.Pplate, `Cu ${c.Pplate.toFixed(2)} < Ni+Cu ${d.Pplate.toFixed(2)} < Ni ${a.Pplate.toFixed(2)} < SS ${e.Pplate.toFixed(2)} Вт`);
  const sm = Sim.summary(m, a);
  ok(sm.pairs.length >= 20 && sm.pairs[0].name === 'B−', `переходов ${sm.pairs.length}, первый ${sm.pairs[0].name}`);
  const F = Sim.fields(m, a); ok(F.length === 2 && F[0].loss.some(v => v > 0), 'поля потерь построены');
  console.log('     нагрев Ni:', a.Tmax.toFixed(1), 'K, Cu:', c.Tmax.toFixed(1), 'K; ΣP ленты Ni', a.Pplate.toFixed(2), 'Вт, сварка', a.Pweld.toFixed(2), ', банки', a.Pcell.toFixed(1));
}
console.log(fails ? fails + ' ошибок' : 'всё в порядке');
process.exit(fails ? 1 : 0);
