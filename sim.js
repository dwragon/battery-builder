/* Нагрузочный и тепловой расчёт ленты / медных шин.
   Модель: каждый островок шины — тонкий лист, разбитый квадратной сеткой (шаг pitch мм). Ребро между соседними узлами
   имеет проводимость σ = Σ t_i/ρ_i (проводимость «квадрата» листа, См), поэтому смена материала или толщины не требует
   пересборки сетки — меняется один множитель. Банка — ветвь «сварка + внутреннее сопротивление + сварка» между пятнами
   контакта на верхней и нижней шине. Концевые группы (B− и B+) подключены к идеальным клеммам.
   Все банки считаются одинаково заряженными, поэтому ЭДС сокращаются и решается чисто резистивная сеть с током нагрузки.
   Тепло: стационарное уравнение на той же сетке — теплопроводность листа, конвекция с обеих сторон и отвод в банку
   через пятна сварки. Расчёт приближённый (стационарный, без нагрева банок и излучения в корпусе), для сравнения
   вариантов, а не для сертификации. */
(function (root) {
'use strict';

/* свойства: ρ — удельное сопротивление, Ом·м; k — теплопроводность, Вт/(м·К) (типовые справочные значения) */
const MATS = {
  Cu: { name: 'Cu', rho: 1.72e-8, k: 390 },
  Ni: { name: 'Ni', rho: 8.5e-8, k: 80 },
  NPS: { name: 'NPS', rho: 1.45e-7, k: 50 },
  SS: { name: 'SS', rho: 7.2e-7, k: 15 },
};
/* готовые сборки: основной слой (толщина t) и, если есть, медный слой сверху (толщина tCu) */
const PRESETS = {
  Cu: ['Cu'], Ni: ['Ni'], NPS: ['NPS'], SS: ['SS'],
  'Ni+Cu': ['Ni', 'Cu'], 'SS+Cu': ['SS', 'Cu'], 'NPS+Cu': ['NPS', 'Cu'],
};
function sheet(preset, t, tCu) {
  const ls = PRESETS[preset] || PRESETS.Cu;
  let G = 0, K = 0;
  ls.forEach((m, i) => { const th = (i === 0 ? t : tCu) * 1e-3; G += th / MATS[m].rho; K += th * MATS[m].k; });
  return { G, K, R: 1 / G };            // G — См на квадрат, K — Вт/К на квадрат, R — Ом на квадрат
}

/* data — результат Geom.stripShapes; cells [{x,y}], group[i] — 0-based, -1 если банки нет */
function build(data, cells, group, S, o) {
  const h = o.pitch || 0.6, cr = (o.cellD || 21.2) / 2, patchR = (o.patch || 0.6) * cr;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const d of data) for (const pc of d.pieces) for (const ring of pc) for (const p of ring) {
    if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
  }
  if (!isFinite(x0)) return null;
  x0 -= h; y0 -= h;
  const nx = Math.ceil((x1 - x0) / h) + 2, ny = Math.ceil((y1 - y0) / h) + 2;
  const sides = [], X = [], Y = [], PC = [], pieces = [];
  let n = 0;
  data.forEach((d, di) => {
    const id = new Int32Array(nx * ny).fill(-1);
    sides.push({ bottom: d.bottom, id });
    d.pieces.forEach((rings, pi) => {
      const P = { side: di, labels: d.groups[pi] || [], nodes: [], idx: pieces.length };
      pieces.push(P);
      const cross = [];
      for (let j = 0; j < ny; j++) {
        const y = y0 + j * h; cross.length = 0;
        for (const r of rings) for (let k = 0; k < r.length; k++) {
          const a = r[k], b = r[(k + 1) % r.length];
          if ((a.y <= y) !== (b.y <= y)) cross.push(a.x + (y - a.y) / (b.y - a.y) * (b.x - a.x));
        }
        cross.sort((u, v) => u - v);
        for (let c = 0; c + 1 < cross.length; c += 2) {
          const i0 = Math.max(0, Math.ceil((cross[c] - x0) / h)), i1 = Math.min(nx - 1, Math.floor((cross[c + 1] - x0) / h));
          for (let i = i0; i <= i1; i++) {
            if (id[j * nx + i] >= 0) continue;
            id[j * nx + i] = n; X.push(x0 + i * h); Y.push(y); PC.push(P.idx); P.nodes.push(n); n++;
          }
        }
      }
    });
  });
  // рёбра листа
  const ea = [], eb = [];
  for (const sd of sides) {
    const id = sd.id;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = id[j * nx + i]; if (a < 0) continue;
      if (i + 1 < nx) { const b = id[j * nx + i + 1]; if (b >= 0 && PC[a] === PC[b]) { ea.push(a); eb.push(b); } }
      if (j + 1 < ny) { const b = id[(j + 1) * nx + i]; if (b >= 0 && PC[a] === PC[b]) { ea.push(a); eb.push(b); } }
    }
  }
  // банки: пятно контакта на каждой стороне, концевые стороны — на клеммы
  const cellInfo = [], extra = []; // extra: [a, b, g-коэффициент] где коэффициент заполняется при решении
  let nn = n;
  const NP = -2, GND = -1;           // служебные индексы: клемма «+» и «земля» (B−)
  cells.forEach((c, k) => {
    const g = group[k]; if (g == null || g < 0) { cellInfo.push(null); return; }
    const ci = { k, g, side: [null, null] };
    sides.forEach((sd, si) => {
      const ix = Math.round((c.x - x0) / h), iy = Math.round((c.y - y0) / h), R = Math.ceil(patchR / h) + 1;
      const nodes = []; let pc = -1, best = 1e9;
      for (let j = iy - R; j <= iy + R; j++) for (let i = ix - R; i <= ix + R; i++) {
        if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
        const a = sd.id[j * nx + i]; if (a < 0) continue;
        const dd = Math.hypot(X[a] - c.x, Y[a] - c.y);
        if (dd <= patchR) { nodes.push(a); if (dd < best) { best = dd; pc = PC[a]; } }
      }
      if (!nodes.length) {            // пятно мимо меди — берём ближайшие узлы
        let q = -1, bd = 1e9;
        for (let j = iy - 2 * R; j <= iy + 2 * R; j++) for (let i = ix - 2 * R; i <= ix + 2 * R; i++) {
          if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
          const a = sd.id[j * nx + i]; if (a < 0) continue;
          const dd = Math.hypot(X[a] - c.x, Y[a] - c.y); if (dd < bd) { bd = dd; q = a; }
        }
        if (q >= 0 && bd < Math.max(2 * h, 2.5)) { nodes.push(q); pc = PC[q]; }
      }
      const use = nodes.filter(a => PC[a] === pc);
      if (use.length) ci.side[si] = { nodes: use, piece: pc, cs: nn++ };
    });
    cellInfo.push(ci);
  });
  const S1 = S - 1;
  for (const ci of cellInfo) {
    if (!ci) continue;
    const have = ci.side.map(Boolean);
    // сторона без шины у концевой группы — клемма
    if (have[0] !== have[1]) {
      const miss = have[0] ? 1 : 0;
      if (ci.g === 0) ci.side[miss] = { term: GND, cs: nn++ };
      else if (ci.g === S1) ci.side[miss] = { term: NP, cs: nn++ };
    }
    if (!ci.side[0] || !ci.side[1]) ci.dead = true;
  }
  // клеммы B− и B+: площадка на внешней шине крайней группы (островок, подписанный только «1» или «S»)
  const term = { minus: [], plus: [] }, rT = o.termR || 6;
  const endNodes = (label, at) => {
    const out = [];
    pieces.forEach(P => {
      if (P.labels.length !== 1 || P.labels[0] !== label || !P.nodes.length) return;
      let px, py;
      if (at) { px = at.x; py = at.y; } else { px = py = 0; P.nodes.forEach(a => { px += X[a]; py += Y[a]; }); px /= P.nodes.length; py /= P.nodes.length; }
      let bi = P.nodes[0], bd = 1e18;
      for (const a of P.nodes) { const d = (X[a] - px) ** 2 + (Y[a] - py) ** 2; if (d < bd) { bd = d; bi = a; } }
      for (const a of P.nodes) if (Math.hypot(X[a] - X[bi], Y[a] - Y[bi]) <= rT) out.push(a);
    });
    return out;
  };
  term.minus = endNodes(1, o.termMinus); term.plus = endNodes(S, o.termPlus);
  const N = nn + 1, np = nn;           // последний неизвестный — клемма «+»
  return { h, nx, ny, x0, y0, n, N, np, X, Y, PC, sides, pieces, ea: Int32Array.from(ea), eb: Int32Array.from(eb), cellInfo, cells, S, GND, term };
}

/* метод сопряжённых градиентов с диагональным предобуславливателем; mv(x, y) считает y = A x */
function cg(N, mv, diag, b, x, tol, maxIt) {
  const r = new Float64Array(N), z = new Float64Array(N), p = new Float64Array(N), q = new Float64Array(N);
  mv(x, q);
  let bn = 0;
  for (let i = 0; i < N; i++) { r[i] = b[i] - q[i]; bn += b[i] * b[i]; }
  bn = Math.sqrt(bn) || 1;
  let rz = 0;
  for (let i = 0; i < N; i++) { z[i] = r[i] / diag[i]; p[i] = z[i]; rz += r[i] * z[i]; }
  let it = 0;
  for (; it < maxIt; it++) {
    let rn = 0; for (let i = 0; i < N; i++) rn += r[i] * r[i];
    if (Math.sqrt(rn) / bn < tol) break;
    mv(p, q);
    let pq = 0; for (let i = 0; i < N; i++) pq += p[i] * q[i];
    const al = rz / pq;
    let rz2 = 0;
    for (let i = 0; i < N; i++) { x[i] += al * p[i]; r[i] -= al * q[i]; z[i] = r[i] / diag[i]; rz2 += r[i] * z[i]; }
    const be = rz2 / rz; rz = rz2;
    for (let i = 0; i < N; i++) p[i] = z[i] + be * p[i];
  }
  return it;
}

/* par: I, A; sheet {G,K}; Rint, Rw, Ом; hc Вт/(м²К) (обе стороны листа); gcell Вт/К на банку; dTcell К; tol */
function solve(m, par) {
  const { n, N, np, ea, eb, cellInfo, h } = m;
  const G = par.sheet.G, Rint = par.Rint, Rw = par.Rw, I = par.I;
  // ветви банок: [a, b, g]; b = -1 — земля
  const ba = [], bb = [], bg = [], btype = [];   // type: 1 — сварка, 2 — внутреннее сопротивление
  const cellBr = [];
  for (const ci of cellInfo) {
    if (!ci || ci.dead) { cellBr.push(null); continue; }
    ci.side.forEach(sd => {
      if (sd.term != null) { ba.push(sd.cs); bb.push(sd.term === -1 ? -1 : np); bg.push(1 / Rw); btype.push(1); }
      else sd.nodes.forEach(a => { ba.push(a); bb.push(sd.cs); bg.push(1 / (Rw * sd.nodes.length)); btype.push(1); });
    });
    ba.push(ci.side[0].cs); bb.push(ci.side[1].cs); bg.push(1 / Rint); btype.push(2);
    cellBr.push(ba.length - 1);
  }
  const Rt = par.Rterm || 5e-5;
  m.term.minus.forEach(a => { ba.push(a); bb.push(-1); bg.push(1 / (Rt * m.term.minus.length)); btype.push(3); });
  m.term.plus.forEach(a => { ba.push(a); bb.push(np); bg.push(1 / (Rt * m.term.plus.length)); btype.push(3); });
  const M = ba.length, diag = new Float64Array(N);
  for (let e = 0; e < ea.length; e++) { diag[ea[e]] += G; diag[eb[e]] += G; }
  for (let e = 0; e < M; e++) { diag[ba[e]] += bg[e]; if (bb[e] >= 0) diag[bb[e]] += bg[e]; }
  for (let i = 0; i < N; i++) if (diag[i] === 0) diag[i] = 1;
  const mv = (x, y) => {
    y.fill(0);
    for (let e = 0; e < ea.length; e++) { const a = ea[e], b = eb[e], d = G * (x[a] - x[b]); y[a] += d; y[b] -= d; }
    for (let e = 0; e < M; e++) { const a = ba[e], b = bb[e]; if (b < 0) y[a] += bg[e] * x[a]; else { const d = bg[e] * (x[a] - x[b]); y[a] += d; y[b] -= d; } }
  };
  const b = new Float64Array(N); b[np] = I;
  const V = new Float64Array(N);
  const it = cg(N, mv, diag, b, V, par.tol || 1e-7, 6000);
  // потери
  const q = new Float64Array(n);        // Вт на узел листа
  let Pplate = 0;
  const pieceP = new Float64Array(m.pieces.length);
  for (let e = 0; e < ea.length; e++) {
    const a = ea[e], c = eb[e], d = V[a] - V[c], p = G * d * d;
    q[a] += p / 2; q[c] += p / 2; Pplate += p; pieceP[m.PC[a]] += p;
  }
  let Pweld = 0, Pcell = 0;
  for (let e = 0; e < M; e++) {
    const a = ba[e], c = bb[e], d = V[a] - (c < 0 ? 0 : V[c]), p = bg[e] * d * d;
    if (btype[e] === 3) Pweld += p; else if (btype[e] === 1) { Pweld += p; if (a < n) q[a] += p; else if (c >= 0 && c < n) q[c] += p; } else Pcell += p;
  }
  // токи банок
  const cur = cells0(m, cellBr, ba, bb, bg, V);
  // напряжения по парам групп
  const pairs = m.pieces.map((P, pi) => {
    const byG = new Map();
    cellInfo.forEach(ci => {
      if (!ci || ci.dead) return;
      ci.side.forEach(sd => {
        if (sd.piece !== pi) return;
        let v = 0; sd.nodes.forEach(a => { v += V[a]; });
        const r = byG.get(ci.g) || { v: 0, c: 0 }; r.v += v / sd.nodes.length; r.c++; byG.set(ci.g, r);
      });
    });
    const gs = [...byG.keys()].sort((u, w) => u - w);
    const vs = gs.map(g => byG.get(g).v / byG.get(g).c);
    const dV = vs.length > 1 ? Math.max(...vs) - Math.min(...vs) : 0;
    return { piece: pi, side: P.side, labels: P.labels, P: pieceP[pi], dV };
  });
  // температура (К над окружающей средой)
  const T = thermal(m, q, par);
  pairs.forEach(p => { let mx = 0; m.pieces[p.piece].nodes.forEach(a => { if (T.T[a] > mx) mx = T.T[a]; }); p.T = mx; });
  return { V, it, I, Rtot: V[np] / I, Pplate, Pweld, Pcell, pieceP, pairs, cur, q, T: T.T, Tmax: T.max, Tit: T.it };
}

function cells0(m, cellBr, ba, bb, bg, V) {
  return cellBr.map(e => e == null ? 0 : bg[e] * (V[ba[e]] - V[bb[e]]));
}

function thermal(m, q, par) {
  const { n, ea, eb, cellInfo, h } = m;
  const K = par.sheet.K, gA = par.hc * (h * 1e-3) * (h * 1e-3), gcell = par.gcell || 0, Tc = par.dTcell || 0;
  const diag = new Float64Array(n), b = new Float64Array(n);
  for (let e = 0; e < ea.length; e++) { diag[ea[e]] += K; diag[eb[e]] += K; }
  for (let i = 0; i < n; i++) { diag[i] += gA; b[i] = q[i]; }
  if (gcell > 0) for (const ci of cellInfo) {
    if (!ci || ci.dead) continue;
    ci.side.forEach(sd => { if (!sd.nodes) return; const g = gcell / sd.nodes.length; sd.nodes.forEach(a => { diag[a] += g; b[a] += g * Tc; }); });
  }
  const mv = (x, y) => {
    for (let i = 0; i < n; i++) y[i] = diag[i] * x[i];
    for (let e = 0; e < ea.length; e++) { const a = ea[e], c = eb[e]; y[a] -= K * x[c]; y[c] -= K * x[a]; }
  };
  // диагональ уже включает K по числу рёбер, поэтому матрица: diag*x - K*сумма соседей
  const x = new Float64Array(n);
  const it = cg(n, mv, diag, b, x, par.tolT || 1e-7, 4000);
  let max = 0; for (let i = 0; i < n; i++) if (x[i] > max) max = x[i];
  return { T: x, max, it };
}

/* картинки для наложения на 2D: Float32Array nx*ny на сторону, потери в Вт/мм² и ΔT */
function fields(m, res) {
  const out = [];
  m.sides.forEach(sd => {
    const loss = new Float32Array(m.nx * m.ny), temp = new Float32Array(m.nx * m.ny);
    for (let k = 0; k < sd.id.length; k++) {
      const a = sd.id[k]; if (a < 0) continue;
      loss[k] = res.q[a] / (m.h * m.h); temp[k] = res.T[a];
    }
    const mask = new Uint8Array(sd.id.length); for (let k = 0; k < sd.id.length; k++) mask[k] = sd.id[k] >= 0 ? 1 : 0;
    out.push({ bottom: sd.bottom, nx: m.nx, ny: m.ny, x0: m.x0, y0: m.y0, h: m.h, loss, temp, mask });
  });
  return out;
}

/* краткие итоги для интерфейса (всё сериализуется и пересылается из воркера) */
function summary(m, res) {
  const cur = [];
  m.cellInfo.forEach((ci, i) => { if (ci && !ci.dead) cur.push(Math.abs(res.cur[i])); });
  const avg = cur.reduce((a, b) => a + b, 0) / (cur.length || 1);
  const byName = new Map();
  res.pairs.forEach(p => {
    const lb = p.labels, name = lb.length === 1 ? (lb[0] === 1 ? 'B−' : lb[0] === m.S ? 'B+' : String(lb[0])) : lb.join('–');
    const r = byName.get(name) || { name, first: lb[0] || 0, P: 0, dV: 0, T: 0, n: 0 };
    r.P += p.P; r.dV = Math.max(r.dV, p.dV); r.T = Math.max(r.T, p.T); r.n++;
    byName.set(name, r);
  });
  const pairs = [...byName.values()].sort((a, b) => a.first - b.first);
  return { I: res.I, Rtot: res.Rtot, Pplate: res.Pplate, Pweld: res.Pweld, Pcell: res.Pcell, Tmax: res.Tmax, n: m.n,
    cells: cur.length, curMin: cur.length ? Math.min(...cur) : 0, curMax: cur.length ? Math.max(...cur) : 0, curAvg: avg, pairs, it: res.it };
}
const api = { MATS, PRESETS, sheet, build, solve, fields, summary };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sim = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
