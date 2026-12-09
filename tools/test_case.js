/* Проверка корпуса без браузера: те же библиотеки, что вклеены в страницу.
   Запуск: node --no-warnings tools/test_case.js */
const { loadAll } = require('./harness');

/* сетка: каждое ребро встречается ровно дважды, объём положительный,
   и деталь не распадается на висящие куски */
function checkMesh(mesh) {
  const { pos, tri } = mesh;
  const key = i => `${Math.round(pos[3 * i] * 1e4)},${Math.round(pos[3 * i + 1] * 1e4)},${Math.round(pos[3 * i + 2] * 1e4)}`;
  const E = new Map();
  let vol = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t], b = tri[t + 1], c = tri[t + 2];
    const A = [pos[3 * a], pos[3 * a + 1], pos[3 * a + 2]];
    const B = [pos[3 * b], pos[3 * b + 1], pos[3 * b + 2]];
    const C = [pos[3 * c], pos[3 * c + 1], pos[3 * c + 2]];
    vol += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const ku = key(u), kv = key(v), k = ku < kv ? ku + '|' + kv : kv + '|' + ku;
      E.set(k, (E.get(k) || 0) + (ku < kv ? 1 : -1));
    }
  }
  let open = 0;
  for (const v of E.values()) if (v !== 0) open++;
  // связность по общим вершинам
  const n = pos.length / 3, par = new Int32Array(n);
  for (let i = 0; i < n; i++) par[i] = i;
  const find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  const weld = new Map();
  for (let i = 0; i < n; i++) { const k = key(i); if (weld.has(k)) par[find(i)] = find(weld.get(k)); else weld.set(k, i); }
  for (let t = 0; t < tri.length; t += 3) { par[find(tri[t + 1])] = find(tri[t]); par[find(tri[t + 2])] = find(tri[t]); }
  const roots = new Set();
  for (let t = 0; t < tri.length; t += 3) roots.add(find(tri[t]));
  return { open, vol: vol / 1000, tris: tri.length / 3, pieces: roots.size };
}

function bboxOf(mesh) {
  const { pos } = mesh, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) {
    b[k] = Math.min(b[k], pos[i + k]); b[3 + k] = Math.max(b[3 + k], pos[i + k]);
  }
  return { min: b.slice(0, 3), max: b.slice(3), size: [b[3] - b[0], b[4] - b[1], b[5] - b[2]] };
}

const RECT = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 200 }, { x: 0, y: 200 }];
const TRI = [{ x: 0, y: 0 }, { x: 450, y: 0 }, { x: 380, y: 300 }];
const FRAME = [{ x: 0, y: 0 }, { x: 420, y: 0 }, { x: 420, y: 120 }, { x: 260, y: 260 }, { x: 0, y: 180 }];

function params(poly, extra = {}) {
  return {
    poly, depth: 95, wall: 2, floorT: 2.4, lidT: 2.4, corner: 8, fillet: 2.4, inflate: 0,
    split: 0.5, joint: 'lap', lip: 6, jClr: 0.2, screws: true, screwD: 3, boss: 8, screwStep: 0,
    bed: { on: false, x: 220, y: 220 }, jLap: 8, cuts: [], ears: [], cells: [],
    taper: 0, tilt: 0, cutFit: 0.3, profile: 'straight',
    ...extra,
  };
}

let fails = 0;
function ok(cond, msg) { if (!cond) { fails++; console.log('  FAIL: ' + msg); } }

function report(name, res, expect = {}) {
  console.log(`\n== ${name}`);
  console.log(`  H=${res.info.H.toFixed(1)} (низ ${res.info.Hlow.toFixed(1)}, наклон ${res.info.rise.toFixed(1)}) ` +
    `разрез=${res.info.zs.toFixed(1)} сужение=${res.info.taper.toFixed(1)} объём=${res.info.volume.toFixed(0)} мм³`);
  if (res.info.marks.length) console.log('  метки: ' + res.info.marks.map(m => `${m.label}@${m.p.map(v => v.toFixed(0)).join(',')}`).join(' '));
  for (const p of res.preview) {
    const c = checkMesh(p.mesh), b = bboxOf(p.mesh);
    console.log(`  ${p.kind.padEnd(4)} открытых=${c.open} объём=${c.vol.toFixed(1)} см³ кусков=${c.pieces} габарит=${b.size.map(v => v.toFixed(1)).join(' × ')}`);
    ok(c.open === 0, `${name}/${p.kind}: сетка не замкнута (${c.open} рёбер)`);
    ok(c.vol > 0.5, `${name}/${p.kind}: объём ${c.vol}`);
    ok(c.pieces === 1, `${name}/${p.kind}: распадается на ${c.pieces} куска`);
  }
  const vols = res.print.map(p => checkMesh(p.mesh).vol);
  res.print.forEach((p, i) => {
    const c = checkMesh(p.mesh), b = bboxOf(p.mesh);
    ok(c.open === 0, `${name}/печать ${p.name}: не замкнут (${c.open})`);
    ok(c.pieces === 1, `${name}/печать ${p.name}: распадается на ${c.pieces} куска`);
    if (expect.bed) {
      const { x, y } = expect.bed;
      const fits = (b.size[0] <= x + 1e-6 && b.size[1] <= y + 1e-6) || (b.size[0] <= y + 1e-6 && b.size[1] <= x + 1e-6);
      ok(fits, `${name}/${p.name}: ${b.size[0].toFixed(1)}×${b.size[1].toFixed(1)} больше стола ${x}×${y}`);
    }
  });
  if (res.print.length > 1) {
    console.log(`  частей: ${res.print.length}, объёмы: ${vols.map(v => v.toFixed(1)).join(' / ')}`);
    if (expect.minRatio) {
      const r = Math.min(...vols) / Math.max(...vols);
      ok(r >= expect.minRatio, `${name}: мелкая часть ${(r * 100).toFixed(0)} % от крупной`);
    }
  } else console.log('  частей: 1');
  for (const w of res.warnings) console.log('  ! ' + w);
  for (const w of res.warnings) ok(!/не построился|не замкнут|складывается/.test(w), `${name}: предупреждение «${w}»`);
}

(async () => {
  const { M, Enclosure: E } = await loadAll();

  const cube = M.Manifold.cube([10, 10, 10]);
  const lo = cube.trimByPlane([0, 0, 1], 3);
  console.log('trimByPlane([0,0,1],3): z до', lo.boundingBox().max[2].toFixed(2), '(ожидаем 10 → оставляет z>=3)');

  report('прямоугольник, прямой', E.build(M, params(RECT)));
  report('треугольник, прямой', E.build(M, params(TRI)));
  report('прямоугольник, Hailong', E.build(M, params(RECT, { profile: 'hailong', taper: 1.5, tilt: 18, fillet: 2.4, split: 0.82 })));
  report('треугольник, Hailong', E.build(M, params(TRI, { taper: 2, tilt: 25, split: 0.8, cells: [{ x: 100, y: 40, r: 10.6 }] })));
  report('рамный с ушками и вырезами', E.build(M, params(FRAME, {
    taper: 1, cutFit: 0.3,
    cuts: [
      { face: 'side', edge: 1, u: 100, v: 40, shape: 'rect', w: 16.4, h: 8.4 },
      { face: 'side', edge: 3, u: 60, v: 30, shape: 'round', w: 16, h: 16 },
      { face: 'top', x: 150, y: 60, shape: 'rect', w: 60, h: 24 },
      { face: 'bottom', x: 80, y: 40, shape: 'round', w: 9, h: 9 },
    ],
    ears: [{ edge: 2, u: 60 }, { edge: 4, u: 90 }],
  }), { minRatio: 0.05 }));
  report('стойки BMS сверху', E.build(M, params(RECT, {
    taper: 1.5, tilt: 12, split: 0.8,
    bms: { on: true, face: 'top', cx: 150, cy: 100, w: 150, h: 70, ang: 0, stand: 5, screwD: 3 },
    cells: [{ x: 120, y: 100, r: 10.6 }, { x: 145, y: 100, r: 10.6 }],
  })));
  report('деление под стол 220, треугольник', E.build(M, params(TRI, { taper: 1.5, tilt: 20, bed: { on: true, x: 220, y: 220 } })), { bed: { x: 220, y: 220 }, minRatio: 0.12 });
  report('деление под стол 150, рамный', E.build(M, params(FRAME, { bed: { on: true, x: 150, y: 150 } })), { bed: { x: 150, y: 150 }, minRatio: 0.1 });
  report('кривое сужение', E.build(M, params(TRI, { taper: 9, tilt: 0 })));

  // экспорт: STL и STEP собираются из тех же сеток
  const ex = E.build(M, params(TRI, { taper: 1.4, tilt: 20, cuts: [{ face: 'side', edge: 1, u: 90, v: 40, shape: 'rect', w: 16.4, h: 8.4 }] }));
  for (const part of ex.print) {
    const s = E.stl(part.mesh);
    const n = new DataView(s.buffer).getUint32(80, true);
    console.log(`  STL ${part.name}: ${n} треугольников, ${(s.length / 1024).toFixed(0)} КБ`);
    ok(n > 100 && s.length === 84 + n * 50, `STL ${part.name}: ${n} треугольников, размер сходится`);
    const t = E.step(part.mesh, part.name);
    const faces = (t.match(/ADVANCED_FACE/g) || []).length;
    console.log(`  STEP ${part.name}: ${faces} граней, ${(t.length / 1024).toFixed(0)} КБ`);
    ok(t.startsWith('ISO-10303-21;') && t.includes('MANIFOLD_SOLID_BREP') && t.includes('CLOSED_SHELL') && faces > 50,
      `STEP ${part.name}: ${faces} граней, тело на месте`);
  }

  console.log(fails ? `\nПРОВАЛОВ: ${fails}` : '\nвсё в порядке');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
