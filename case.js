/* Корпус АКБ: оболочка по контуру, профиль (Hailong, рамный), скошенная крышка,
   сужение к низу, разрез на две половины, замок, винты, вырезы, ушки, стойки BMS,
   деление под стол принтера. Геометрия считается движком manifold (булевы операции
   над 3D-сетками), экспорт: STL и STEP. */
if (typeof t !== 'function' && typeof require === 'function') require('./i18n.js'); /* в браузере t задаёт i18n.js */
(function (root) {
const earcut = root.earcut;
const hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const unit = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
function area(poly) { let s = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; s += p[0] * q[1] - q[0] * p[1]; }); return s / 2; }
function inPoly(p, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function meshOf(m) {
  const g = m.getMesh(), np = g.numProp, n = g.vertProperties.length / np, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[3 * i] = g.vertProperties[np * i]; pos[3 * i + 1] = g.vertProperties[np * i + 1]; pos[3 * i + 2] = g.vertProperties[np * i + 2]; }
  return { pos, tri: new Uint32Array(g.triVerts) };
}

/* ---------- контур: внутренние нормали со сдвигом на скос ----------
   Для каждой вершины считаем единичное направление внутрь и множитель «митра»,
   чтобы сдвиг на d уменьшал отступ каждой стороны ровно на d. */
function contourInfo(poly) {
  const n = poly.length, pts = poly.map(p => ({ x: p[0], y: p[1], nx: 0, ny: 0, k: 1 }));
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
    const e1 = unit([b.x - a.x, b.y - a.y]), e2 = unit([c.x - b.x, c.y - b.y]);
    const o1 = [e1[1], -e1[0]], o2 = [e2[1], -e2[0]]; // внешние нормали сторон при обходе CCW
    let ix = -(o1[0] + o2[0]), iy = -(o1[1] + o2[1]);
    const l = Math.hypot(ix, iy);
    if (l < 1e-9) { b.nx = -o1[0]; b.ny = -o1[1]; b.k = 1; continue; } // разворот на 180°
    ix /= l; iy /= l;
    const cosHalf = Math.max(0.2, ix * -o1[0] + iy * -o1[1]);
    b.nx = ix; b.ny = iy; b.k = Math.min(5, 1 / cosHalf);
  }
  return pts;
}

/* убрать точки на прямой и слишком близкие: иначе earcut теряет вершины,
   и крышка оболочки перестаёт сходиться со стенками */
function cleanRing(pp) {
  let p = pp.slice();
  for (let guard = 0; guard < 50; guard++) {
    let changed = false;
    const out = [];
    for (let i = 0; i < p.length; i++) {
      const a = out.length ? out[out.length - 1] : p[p.length - 1], b = p[i], c = p[(i + 1) % p.length];
      const l1 = hyp(a, b);
      if (l1 < 0.05) { changed = true; continue; }
      const l2 = hyp(b, c);
      const cr = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
      if (cr < 0.02 * (l1 + l2)) { changed = true; continue; }
      out.push(b);
    }
    p = out;
    if (!changed || p.length < 4) break;
  }
  return p;
}

/* оболочка как набор колец: сдвиг внутрь d(z) даёт и сужение, и скругление рёбер */
function loft(M, ring, levels) {
  const n = ring.length, V = [], T = [];
  const add = (x, y, z) => { V.push(x, y, z); return V.length / 3 - 1; };
  const idx = levels.map(lv => ring.map(p => add(p.x + p.nx * lv.d * p.k, p.y + p.ny * lv.d * p.k, lv.z)));
  const flat = (ids) => { const out = []; for (const i of ids) { out.push(V[3 * i], V[3 * i + 1]); } return out; };
  for (let k = 0; k + 1 < levels.length; k++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = idx[k][i], b = idx[k][j], c = idx[k + 1][j], d = idx[k + 1][i];
      T.push(a, b, c, a, c, d);
    }
  }
  const lo = idx[0], hi = idx[idx.length - 1];
  const t1 = earcut(flat(lo), [], 2), t2 = earcut(flat(hi), [], 2);
  if (t1.length / 3 !== n - 2 || t2.length / 3 !== n - 2) throw new Error(t('крышка оболочки не триангулировалась'));
  for (let t = 0; t < t1.length; t += 3) T.push(lo[t1[t + 2]], lo[t1[t + 1]], lo[t1[t]]);
  for (let t = 0; t < t2.length; t += 3) T.push(hi[t2[t]], hi[t2[t + 1]], hi[t2[t + 2]]);
  // объём со знаком: если обход не тот, разворачиваем все треугольники
  let vol = 0;
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
    vol += V[a] * (V[b + 1] * V[c + 2] - V[b + 2] * V[c + 1])
      - V[a + 1] * (V[b] * V[c + 2] - V[b + 2] * V[c])
      + V[a + 2] * (V[b] * V[c + 1] - V[b + 1] * V[c]);
  }
  if (vol < 0) for (let t = 0; t < T.length; t += 3) { const x = T[t + 1]; T[t + 1] = T[t + 2]; T[t + 2] = x; }
  return new M.Manifold({ numProp: 3, vertProperties: new Float32Array(V), triVerts: new Uint32Array(T) });
}

/* ---------- построение ---------- */
function build(M, P) {
  const { Manifold, CrossSection } = M;
  const warn = [], seg = Math.max(8, P.segs || 48);
  const raw = P.poly.map(p => [p.x, p.y]);
  const sgn = Math.sign(area(raw)) || 1;
  const poly = sgn > 0 ? raw : raw.slice().reverse();
  const w = P.wall, tb = P.floorT, tl = P.lidT, D = P.depth;
  const H = tb + D + tl;                       // высота у низкого края
  let rise = Math.max(0, Math.min(P.tilt || 0, 120));
  const axis = P.tiltAxis === 'y' ? 1 : 0;      // вдоль какой оси поднимается крышка
  const R = Math.max(P.corner, w + 0.5);
  const clr = P.jClr;
  const inflate = P.inflate || 0;

  const base2 = new CrossSection([poly]);
  // запас внутрь: на столько корпус меньше нарисованного контура
  const pre = inflate ? base2.offset(-inflate, 'Miter', 10) : base2;
  // наружная стенка идёт по контуру, скруглены только углы радиусом R
  const outer2 = pre.offset(-R, 'Miter', 10).offset(R, 'Round', 2, seg);
  if (outer2.isEmpty()) throw new Error(t('Контур слишком мал для такого радиуса углов.'));
  const cavity = outer2.offset(-w, 'Round', 2, seg);
  if (cavity.isEmpty()) throw new Error(t('Контур слишком мал для такой стенки.'));
  const cavPoly = cavity.toPolygons().sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0];
  const lost = pre.subtract(outer2).area();
  const sect = Math.abs(base2.area());

  /* наклон: все три плоскости (верх, потолок полости, разрез) параллельны */
  const bb0 = raw.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [1e9, 1e9, -1e9, -1e9]);
  const span = Math.max(1, axis ? bb0[3] - bb0[1] : bb0[2] - bb0[0]);
  const zsNom = tb + D * Math.min(0.95, Math.max(0.05, P.split));
  let Hmax = H + rise, n, cTop, cCeil, cSplit;
  const setPlanes = () => {
    const slope = rise / span;
    const u = [-slope * (axis ? 0 : 1), -slope * (axis ? 1 : 0), 1];
    const nl = Math.hypot(u[0], u[1], u[2]);
    n = [u[0] / nl, u[1] / nl, u[2] / nl];        // нормаль плоскостей, смотрит вверх
    const base = axis ? bb0[1] : bb0[0];
    cTop = (H - slope * base) / nl;                // верх на низком краю = H
    cCeil = cTop - tl * n[2];                      // потолок полости: на tl ниже верха
    cSplit = cTop - (H - zsNom) * n[2];            // стык крышки
  };
  setPlanes();
  const zOn = (c, x, y) => (c - n[0] * x - n[1] * y) / n[2];

  // скругление рёбер: по низу всегда, по верху только при плоской крышке
  let fTop = Math.max(0, Math.min(P.fillet || 0, tb, tl, R - 0.2));
  const fBot = Math.min(fTop, tb);
  if (rise > 0.05 && fTop > 0.1) { warn.push(t`Наклонная крышка: верхнее ребро без скругления, низ скруглён на ${fBot.toFixed(1)} мм.`); fTop = 0; }
  if (fTop < (P.fillet || 0) - 1e-6 && P.fillet > 0 && rise <= 0.05 && fTop < (P.fillet || 0) - 0.05)
    warn.push(t`Скругление рёбер уменьшено до ${fTop.toFixed(1)} мм: оно не может быть больше дна и крышки.`);

  /* сужение к низу: проверяем, что контур не схлопнется и стенка не исчезнет */
  let taper = Math.max(0, Math.min(P.taper || 0, 12));
  const taperMax = Math.max(0, w - 0.8);
  if (taper > taperMax) {
    warn.push(t`Сужение уменьшено с ${taper.toFixed(1)} до ${taperMax.toFixed(1)} мм: у дна стенка ${w} мм стала бы тоньше 0,8 мм.`);
    taper = taperMax;
  }
  if (taper > 0) {
    const ok = d => {
      const c = base2.offset(-d, 'Miter', 4);
      return !c.isEmpty() && Math.abs(c.area()) > 1;
    };
    if (!ok(taper)) {
      let lo = 0, hi = taper;
      for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; }
      taper = Math.max(0, lo * 0.95);
      warn.push(t`Сужение уменьшено до ${taper.toFixed(1)} мм: при большем контур складывается.`);
    }
    if (w - taper < 0.9) warn.push(t`Сужение ${taper.toFixed(1)} мм при стенке ${w} мм оставит у дна ${(w - taper).toFixed(1)} мм — это тонко.`);
  }

  const outerPoly = outer2.toPolygons().sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0];
  const ring = contourInfo(cleanRing(area(outerPoly) > 0 ? outerPoly : outerPoly.slice().reverse()));
  const levels = [];
  const push2 = (z, d) => { z = Math.max(0, Math.round(z * 1000) / 1000); d = Math.max(0, d); const last = levels[levels.length - 1]; if (last && Math.abs(last.z - z) < 1e-3) { last.d = Math.max(last.d, d); return; } levels.push({ z, d }); };
  const draft = z => taper * Math.max(0, 1 - z / H);
  const nf = Math.max(2, Math.min(10, P.filletSegs || 6));
  // низ: от отступа f у пола до нуля на высоте f (дуга четверти круга)
  for (let k = 0; k <= nf; k++) {
    const a = k / nf * Math.PI / 2;
    push2(fBot * (1 - Math.cos(a)), fBot * (1 - Math.sin(a)) + draft(fBot * (1 - Math.cos(a))));
  }
  push2(H * 0.5, draft(H * 0.5));
  // верх: только при плоской крышке, иначе ребро срезается наклоном
  if (fTop > 0.05) for (let k = 1; k <= nf; k++) {
    const a = k / nf * Math.PI / 2;
    push2(H - fTop + fTop * Math.sin(a), fTop * (1 - Math.cos(a)));
  }
  if (rise > 0.05) { push2(H, 0); push2(Hmax + 2, 0); }
  levels.sort((a, b) => a.z - b.z);

  let outer;
  try {
    outer = loft(M, ring, levels);
    if (rise > 0.05) {
      const below = (m, c) => m.trimByPlane([-n[0], -n[1], -n[2]], -c);
      outer = below(outer, cTop);
      if (outer.isEmpty()) throw new Error(t('наклон срезал корпус на нет'));
    }
  } catch (e) {
    // запасной путь: обычная призма без сужения и наклона
    warn.push(t`Профиль со сужением не построился (${e.message || e}), корпус прямой.`);
    taper = 0; rise = 0; Hmax = H; setPlanes();
    outer = Manifold.extrude(outer2, H);
  }

  const cavSolid = Manifold.extrude(cavity, D + (rise > 0.05 ? rise + 2 : 0)).translate([0, 0, tb]);
  const cavTrim = rise > 0.05 ? cavSolid.trimByPlane([-n[0], -n[1], -n[2]], -cCeil) : cavSolid;
  const shell = outer.subtract(cavTrim);

  if (lost > 1 && lost / sect > 0.01) warn.push(t`Скругление углов срезает ${lost.toFixed(0)} мм² контура сборки: уменьшите радиус или увеличьте запас.`);
  let out = 0;
  for (const c of P.cells || []) {
    let bad = false;
    for (let k = 0; k < 12 && !bad; k++) bad = !inPoly([c.x + c.r * Math.cos(k / 12 * 6.2832), c.y + c.r * Math.sin(k / 12 * 6.2832)], cavPoly);
    if (bad) out++;
  }
  if (out) warn.push(t`${out} банок выходят за внутреннюю полость: увеличьте зазор до стенок или уменьшите скругление.`);
  if (w < 1.2) warn.push(t('Стенка тоньше 1,2 мм: корпус будет хрупким.'));
  if (P.joint === 'lap' && w < 1.6) warn.push(t('Для замка «шип-паз» нужна стенка не менее 1,6 мм.'));
  if (rise > 0.05 && rise > H * 0.8) warn.push(t`Наклон ${rise} мм при высоте ${H} мм: крышка получится сильно скошенной.`);

  const zs0 = zOn(cSplit, (bb0[0] + bb0[2]) / 2, (bb0[1] + bb0[3]) / 2);
  const zsMin = Math.min(...[[bb0[0], bb0[1]], [bb0[2], bb0[1]], [bb0[2], bb0[3]], [bb0[0], bb0[3]]].map(p => zOn(cSplit, p[0], p[1])));
  const below = (m, c) => m.trimByPlane([-n[0], -n[1], -n[2]], -c);
  const above = (m, c) => m.trimByPlane(n, c);
  let baseP = below(shell, cSplit);
  let lidP = above(shell, cSplit);

  /* замок шип-паз: пластина вдоль плоскости разреза */
  let lip = 0;
  if (P.joint === 'lap' && w >= 1.6) {
    const room = Math.min(zs0 - tb, H - zs0);
    lip = Math.max(2, Math.min(P.lip, room - 1));
    const mid = w / 2 - clr / 2;
    if (mid > 0.2) {
      const ringT = cavity.offset(mid, 'Round', 2, seg).subtract(cavity);
      const tall = Manifold.extrude(ringT, lip + rise + 4).translate([0, 0, zsMin - 2]);
      const tongue = above(below(tall, cSplit + lip * n[2]), cSplit);
      baseP = baseP.add(tongue);
      const ringR = cavity.offset(w / 2 + clr / 2, 'Round', 2, seg);
      const tall2 = Manifold.extrude(ringR, lip + rise + 4).translate([0, 0, zsMin - 2]);
      const recess = above(below(tall2, cSplit + (lip + 0.2) * n[2]), cSplit - 0.05);
      lidP = lidP.subtract(recess);
    }
  }

  /* винтовые бобышки: высоты считаем по местной плоскости разреза */
  const bosses = [];
  if (P.screws) {
    const rb = P.boss / 2;
    // стойки винтов ставим от настоящей наружной стенки, иначе в скруглённом углу они повисают
    const ins = outer2.offset(-(rb + 0.3), 'Miter', 10).toPolygons();
    const pts = [];
    for (const pl of ins) {
      pl.forEach((p, i) => {
        pts.push(p);
        const q = pl[(i + 1) % pl.length], L = hyp(p, q);
        if (P.screwStep > 0 && L > P.screwStep) {
          const k = Math.ceil(L / P.screwStep);
          for (let j = 1; j < k; j++) pts.push([p[0] + (q[0] - p[0]) * j / k, p[1] + (q[1] - p[1]) * j / k]);
        }
      });
    }
    for (const p of pts) if (!bosses.some(b => hyp(b, p) < rb * 1.6)) bosses.push(p);
    if (!bosses.length) warn.push(t('Не удалось разместить винтовые бобышки: контур слишком мал.'));
    const hd = P.screwD, pilot = hd * 0.85, thru = hd + 0.4, headD = hd * 2 + 0.6;
    const cyl = (r, h, z) => Manifold.cylinder(h, r, r, 32).translate([0, 0, z]);
    const at = (m, p) => m.translate([p[0], p[1], 0]);
    for (const p of bosses) {
      const zsB = zOn(cSplit, p[0], p[1]);
      const zRoof = zOn(cTop, p[0], p[1]) - tl;
      if (zsB - tb > 3) {
        const hB = zsB - (tb - 0.1);
        baseP = baseP.add(at(cyl(rb, hB + 0.1, tb - 0.1), p));
        const depth = Math.min(14, zsB - tb - 0.8);
        if (depth > 2) baseP = baseP.subtract(at(cyl(pilot / 2, depth + 0.2, zsB - depth), p));
      }
      if (zRoof - zsB > 2) {
        lidP = lidP.add(at(cyl(rb, zRoof - zsB + 0.2, zsB), p));
        lidP = lidP.subtract(at(cyl(thru / 2, zRoof - zsB + 1, zsB - 0.1), p));
        const rec = Math.min(2.2, zRoof - zsB - 1);
        if (rec > 0.5) lidP = lidP.subtract(at(cyl(headD / 2, rec + 0.1, zRoof - rec), p));
      }
    }
    for (const c of P.cells || []) for (const b of bosses) if (hyp([c.x, c.y], b) < c.r + rb - 0.3) { warn.push(t('Винтовая бобышка пересекается с банкой: уменьшите диаметр бобышки или поменяйте раскладку.')); break; }
  }

  /* стороны контура: всё, что ставится на стенку, считается в этих координатах */
  const edge = i => {
    const a = raw[i % raw.length], b = raw[(i + 1) % raw.length], L = hyp(a, b), d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    return { i: i + 1, a, b, L, d, n: [sgn * d[1], -sgn * d[0]], ang: Math.atan2(d[1], d[0]) * 180 / Math.PI };
  };
  const sides = raw.map((_, i) => edge(i));
  const place = (m, e, uu, z, off) => m.rotate([0, 0, e.ang]).translate([e.a[0] + e.d[0] * uu + e.n[0] * off, e.a[1] + e.d[1] * uu + e.n[1] * off, z]);
  const wallOff = zz => inflate + w - taper * Math.max(0, 1 - zz / H); // внешняя плоскость стенки
  // подпись стороны: середина стенки, чуть снаружи — чтобы номер был виден в 3D
  for (const e of sides) {
    const mx = e.a[0] + e.d[0] * e.L / 2, my = e.a[1] + e.d[1] * e.L / 2;
    e.lp = [mx + e.n[0] * (wallOff(0) + 1.5), my + e.n[1] * (wallOff(0) + 1.5), zOn(cTop, mx, my) / 2];
    e.ln = [e.n[0], e.n[1], 0];
  }

  /* ушки крепления на нижней половине */
  const marks = [];
  for (const E of P.ears || []) {
    if (!(E.edge >= 1 && E.edge <= raw.length)) { warn.push(t`Ушко: нет стороны ${E.edge}.`); continue; }
    const e = sides[E.edge - 1], uu = E.u == null || E.u === '' ? e.L / 2 : +E.u, et = E.t || 3.5, ln = E.len || 14, wd = E.w || 22;
    if (!(uu >= 0 && uu <= e.L)) { warn.push(t`Ушко на стороне ${E.edge} вне стороны (${uu.toFixed(0)} из ${e.L.toFixed(0)} мм).`); continue; }
    const off = wallOff(0) + ln / 2 - 2;
    let ear = Manifold.cube([wd, ln + 4, et], true).translate([0, 0, et / 2]);
    ear = place(ear, e, uu, 0, off);
    const hole = place(Manifold.cylinder(et + 2, (E.d || 5.5) / 2, (E.d || 5.5) / 2, 32, true).translate([0, 0, et / 2]), e, uu, 0, wallOff(0) + ln / 2 + 1);
    baseP = baseP.add(ear).subtract(hole);
    marks.push({ kind: 'ear', label: t('У') + (marks.filter(m => m.kind === 'ear').length + 1), p: [e.a[0] + e.d[0] * uu + e.n[0] * off, e.a[1] + e.d[1] * uu + e.n[1] * off, et], n: [e.n[0], e.n[1], 0], side: E.edge, line: E.line });
  }

  /* вырезы */
  const fit = Math.max(0, P.cutFit || 0);
  for (const C of P.cuts || []) {
    const wc = (C.w || 10) + fit, hc = (C.h || C.w || 10) + fit, rnd = C.shape === 'round';
    let cut, mark;
    if (C.face === 'side') {
      if (!(C.edge >= 1 && C.edge <= raw.length)) { warn.push(t`Вырез: нет стороны ${C.edge}.`); continue; }
      const e = sides[C.edge - 1], uu = C.u == null || C.u === '' ? e.L / 2 : +C.u, z = C.v == null || C.v === '' ? H / 2 : +C.v, th = w + 12 + taper;
      if (!(uu >= 0 && uu <= e.L)) { warn.push(t`Вырез на стороне ${C.edge} вне стороны (${uu.toFixed(0)} из ${e.L.toFixed(0)} мм).`); continue; }
      if (rnd && (uu - wc / 2 < 0 || uu + wc / 2 > e.L)) warn.push(t`Круглый вырез Ø${wc.toFixed(0)} на стороне ${C.edge} выходит за её длину ${e.L.toFixed(0)} мм.`);
      if (!rnd && (uu - wc / 2 < -0.01 || uu + wc / 2 > e.L + 0.01)) warn.push(t`Вырез на стороне ${C.edge} выходит за её длину ${e.L.toFixed(0)} мм.`);
      const zTop = zOn(cTop, e.a[0] + e.d[0] * uu, e.a[1] + e.d[1] * uu);
      if (z - hc / 2 < 0 || z + hc / 2 > zTop) warn.push(t`Вырез на стороне ${C.edge} по высоте выходит за стенку (${(z - hc / 2).toFixed(0)}…${(z + hc / 2).toFixed(0)} при 0…${zTop.toFixed(0)} мм).`);
      const b = rnd ? Manifold.cylinder(th, wc / 2, wc / 2, 40, true).rotate([90, 0, 0]) : Manifold.cube([wc, th, hc], true);
      cut = place(b, e, uu, z, inflate + w / 2);
      mark = [e.a[0] + e.d[0] * uu + e.n[0] * wallOff(z), e.a[1] + e.d[1] * uu + e.n[1] * wallOff(z), z];
    } else {
      const top = C.face === 'top';
      const px = +C.x || 0, py = +C.y || 0;
      const zTop = zOn(cTop, px, py);
      const z1 = top ? zTop - tl - 2 : -1, hh = top ? tl + 4 : tb + 2;
      const b = rnd ? Manifold.cylinder(hh, wc / 2, wc / 2, 40) : Manifold.cube([wc, hc, hh]);
      cut = b.translate([(rnd ? 0 : -wc / 2) + px, (rnd ? 0 : -hc / 2) + py, z1]);
      if (top && (!inPoly([px, py], poly) || !inPoly([px + wc / 2, py], poly) || !inPoly([px, py + hc / 2], poly)))
        warn.push(t`Вырез сверху в точке ${px.toFixed(0)}×${py.toFixed(0)} заходит за контур.`);
      mark = [px, py, top ? zTop : 0];
    }
    baseP = baseP.subtract(cut); lidP = lidP.subtract(cut);
    const mn = C.face === 'side' ? [sides[C.edge - 1].n[0], sides[C.edge - 1].n[1], 0] : [0, 0, C.face === 'top' ? 1 : -1];
    marks.push({ kind: 'cut', label: t('В') + (marks.filter(m => m.kind === 'cut').length + 1), p: mark, n: mn, side: C.edge || 0, face: C.face, line: C.line });
  }

  /* стойки BMS: плата на банках крепится к потолку (сверху) или к дну (снизу) */
  let stand = 0;
  if (P.bms && P.bms.on && P.bms.w > 4 && P.bms.h > 4 && P.bms.stand > 0.5) {
    stand = Math.min(P.bms.stand, D - 2);
    const a = (P.bms.ang || 0) * Math.PI / 180, cx = P.bms.cx, cy = P.bms.cy;
    const hw = P.bms.w / 2 - 4, hh = P.bms.h / 2 - 4, rp = Math.max(2.6, (P.bms.screwD || 3) * 1.1);
    const holes = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)]);
    const top = P.bms.face !== 'bottom';
    let lostStands = 0;
    for (const [x, y] of holes) {
      // стойка должна стоять внутри полости, иначе она висит в воздухе
      if (!inPoly([x, y], cavPoly)) { lostStands++; continue; }
      const zc = zOn(cCeil, x, y);                       // потолок полости в этой точке
      if (top) {
        if (zc - tb < stand + 2) { warn.push(t('Стойки BMS не помещаются: полость ниже, чем нужно.')); break; }
        lidP = lidP.add(Manifold.cylinder(stand + 0.4, rp, rp, 24).translate([x, y, zc - stand]));
        lidP = lidP.subtract(Manifold.cylinder(6, rp * 0.4, rp * 0.4, 16).translate([x, y, zc - stand - 0.2]));
      } else {
        baseP = baseP.add(Manifold.cylinder(stand + 0.4, rp, rp, 24).translate([x, y, tb - 0.2 + 0.4]));
        baseP = baseP.subtract(Manifold.cylinder(6, rp * 0.4, rp * 0.4, 16).translate([x, y, tb + stand - 6]));
        // стойки от дна стоят на пути банок, от потолка — над ними
        for (const c of P.cells || []) if (Math.hypot(c.x - x, c.y - y) < c.r + rp - 0.3) { warn.push(t('Стойка BMS от дна попадает на банку: сдвиньте плату.')); break; }
      }
    }
    if (lostStands) warn.push(t`Стойки BMS вне полости (${lostStands} шт.): плата выходит за контур, стойки не построены.`);
  }

  const preview = [{ name: 'base', kind: 'base', mesh: meshOf(baseP) }, { name: 'lid', kind: 'lid', mesh: meshOf(lidP) }];
  const info = { H: Hmax, Hlow: H, rise, zs: zs0, zsplit: P.split, tb, D, tl, lip, bosses, volume: baseP.volume() + lidP.volume(), taper, stand, marks, sides, plane: { n, cTop, cSplit, cCeil } };

  // деление на печатные части: крышка в экспорте уже перевёрнута
  const flipped = lidP.rotate([180, 0, 0]).translate([0, 0, Hmax]);
  const out2 = [];
  let tiny = 1;
  for (const [kind, solid] of [['base', baseP], ['lid', flipped]]) {
    const parts = splitForBed(M, solid, P.bed, clr, P.jLap || 8, warn);
    if (parts.length > 1) {
      const vols = parts.map(m => m.volume());
      const big = Math.max(...vols), small = Math.min(...vols);
      tiny = Math.min(tiny, small / Math.max(1e-9, big));
      parts.forEach((m, i) => out2.push({ name: `${kind === 'base' ? 'nizh' : 'kryshka'}${'_' + (i + 1) + 'of' + parts.length}`, kind, mesh: meshOf(m) }));
      warn.push(t`${kind === 'base' ? t('Нижняя часть') : t('Крышка')} не помещается на стол: ${parts.length} частей со ступенчатым стыком под клей, самая мелкая — ${(small / big * 100).toFixed(0)} % от крупной.`);
    } else parts.forEach(m => out2.push({ name: kind === 'base' ? 'nizh' : 'kryshka', kind, mesh: meshOf(m) }));
  }
  info.tinyPart = tiny;
  return { warnings: warn, info, preview, print: out2 };
}

/* ступенчатый стык: кусок слева оставляет выступ, справа — паз */
function splitForBed(M, solid, bed, clr, lap, warn) {
  const { Manifold } = M;
  if (!bed || !bed.on) return [solid];
  const bx = bed.x, by = bed.y;
  if (!(bx > 20) || !(by > 20)) { warn.push(t('Стол принтера меньше 20 мм: деление пропущено.')); return [solid]; }
  const BIG = 1e4, out = [];
  const box = (x0, x1, y0, y1, z0, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
  const fits = (ex, ey) => (ex <= bx && ey <= by) || (ex <= by && ey <= bx);

  function piece(m, depth) {
    const b = m.boundingBox(), ex = b.max[0] - b.min[0], ey = b.max[1] - b.min[1];
    if (fits(ex, ey) || depth > 7 || out.length > 40) { out.push(m); return; }
    // ориентация стола, при которой нужно меньше резов
    const need = (lx, ly) => Math.ceil((ex - 0.5) / Math.max(10, lx - 6)) * Math.ceil((ey - 0.5) / Math.max(10, ly - 6));
    const swap = need(by, bx) < need(bx, by);
    const limX = swap ? by : bx, limY = swap ? bx : by;
    const axis = ex / limX >= ey / limY ? 0 : 1;
    const lo = axis ? b.min[1] : b.min[0], hi = axis ? b.max[1] : b.max[0];
    const lim = axis ? limY : limX, ext = hi - lo;
    // режем посередине, если обе половины влезают, иначе отдаём столу целый кусок
    const c0 = ext <= 2 * Math.max(10, lim - 6) ? (lo + hi) / 2 : lo + Math.max(10, lim - 6);
    const zm = (b.min[2] + b.max[2]) / 2;
    const reg = (a0, a1, z0, z1) => axis ? box(-BIG, BIG, a0, a1, z0, z1) : box(a0, a1, -BIG, BIG, z0, z1);

    function cutAt(c) {
      const lp = Math.min(lap, Math.max(2, Math.min(c - lo, hi - c) * 0.45));
      const left = m.intersect(reg(lo - 1, c, -BIG, BIG)).add(m.intersect(reg(c, c + lp, -BIG, zm)));
      const right = m.intersect(reg(c, hi + 1, -BIG, BIG)).subtract(reg(c, c + lp + clr, -BIG, zm + clr));
      return [left, right];
    }
    const kids0 = cutAt(c0);
    // угол треугольника даёт крошечный обломок: ищем рез, при котором объёмы ближе
    const vol = k => (k.isEmpty() ? 0 : k.volume());
    const v0 = kids0.map(vol);
    let best = { c: c0, k: kids0, v: v0 };
    if (depth < 4 && v0[0] > 0 && v0[1] > 0 && Math.min(v0) < 0.18 * Math.max(v0)) {
      let a = lo + ext * 0.2, z = hi - ext * 0.2;
      for (let i = 0; i < 5; i++) {
        const c = (a + z) / 2; if (c - a < 1) break;
        const k2 = cutAt(c), v2 = k2.map(vol);
        if (!v2[0] || !v2[1]) { a = c; continue; }
        if (Math.min(v2) > Math.min(best.v)) best = { c, k: k2, v: v2 };
        if (v2[0] < v2[1]) a = c; else z = c;
      }
    }
    best.k.forEach(k => { if (!k.isEmpty()) piece(k, depth + 1); });
  }
  piece(solid, 0);
  for (const m of out) {
    const b = m.boundingBox();
    if (!fits(b.max[0] - b.min[0], b.max[1] - b.min[1]) && warn)
      warn.push(t`Кусок ${(b.max[0] - b.min[0]).toFixed(0)}×${(b.max[1] - b.min[1]).toFixed(0)} мм не влез на стол ${bx}×${by} — уменьшите нахлёст или добавьте резку.`);
  }
  return out;
}

/* ---------- STL ---------- */
function stl(mesh) {
  const { pos, tri } = mesh, n = tri.length / 3, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  dv.setUint32(80, n, true);
  let o = 84;
  for (let t = 0; t < n; t++) {
    const a = tri[3 * t] * 3, b = tri[3 * t + 1] * 3, c = tri[3 * t + 2] * 3;
    const u = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], v = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...nn) || 1;
    for (const x of [nn[0] / l, nn[1] / l, nn[2] / l, pos[a], pos[a + 1], pos[a + 2], pos[b], pos[b + 1], pos[b + 2], pos[c], pos[c + 1], pos[c + 2]]) { dv.setFloat32(o, x, true); o += 4; }
    o += 2;
  }
  return new Uint8Array(buf);
}

/* ---------- STEP: плоские грани (копланарные треугольники склеены), замкнутое тело ---------- */
function step(mesh, name = 'part') {
  const { pos, tri } = mesh, nT = tri.length / 3;
  const V = i => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
  const nrm = new Float64Array(nT * 3), dd = new Float64Array(nT), bad = new Uint8Array(nT);
  for (let t = 0; t < nT; t++) {
    const a = V(tri[3 * t]), b = V(tri[3 * t + 1]), c = V(tri[3 * t + 2]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n);
    if (l < 1e-7) { bad[t] = 1; continue; }
    n = [n[0] / l, n[1] / l, n[2] / l];
    nrm.set(n, 3 * t); dd[t] = n[0] * a[0] + n[1] * a[1] + n[2] * a[2];
  }
  const par = Int32Array.from({ length: nT }, (_, i) => i);
  const find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  const em = new Map(), key = (a, b) => a < b ? a * 4294967296 + b : b * 4294967296 + a;
  for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) {
    const kk = key(tri[3 * t + k], tri[3 * t + (k + 1) % 3]), o = em.get(kk);
    if (o === undefined) em.set(kk, t);
    else {
      if (!bad[t] && !bad[o] && Math.abs(nrm[3 * t] - nrm[3 * o]) + Math.abs(nrm[3 * t + 1] - nrm[3 * o + 1]) + Math.abs(nrm[3 * t + 2] - nrm[3 * o + 2]) < 2e-3 && Math.abs(dd[t] - dd[o]) < 6e-4) par[find(t)] = find(o);
      else if (bad[t] !== bad[o]) par[find(bad[t] ? t : o)] = find(bad[t] ? o : t);
    }
  }
  const clusters = new Map();
  for (let t = 0; t < nT; t++) { const r = find(t); if (!clusters.has(r)) clusters.set(r, []); clusters.get(r).push(t); }

  const lines = [];
  let id = 0;
  const add = s => { lines.push(`#${++id}=${s};`); return id; };
  const F = x => { const s = (Math.round(x * 1e6) / 1e6).toFixed(6); return s === '-0.000000' ? '0.000000' : s; };
  const pt = p => add(`CARTESIAN_POINT('',(${F(p[0])},${F(p[1])},${F(p[2])}))`);
  const dir = p => add(`DIRECTION('',(${F(p[0])},${F(p[1])},${F(p[2])}))`);
  const vid = new Map(), eid = new Map();
  const vert = i => { let v = vid.get(i); if (!v) { v = add(`VERTEX_POINT('',#${pt(V(i))})`); vid.set(i, v); } return v; };
  const edgeCurve = (a, b) => {
    const k = key(a, b); let e = eid.get(k);
    if (!e) {
      const lo = Math.min(a, b), hi = Math.max(a, b), p = V(lo), q = V(hi), d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], L = Math.hypot(...d) || 1;
      const line = add(`LINE('',#${pt(p)},#${add(`VECTOR('',#${dir([d[0] / L, d[1] / L, d[2] / L])},${F(L)})`)})`);
      e = add(`EDGE_CURVE('',#${vert(lo)},#${vert(hi)},#${line},.T.)`); eid.set(k, e);
    }
    return e;
  };
  const loopOf = vs => add(`EDGE_LOOP('',(${vs.map((v, i) => { const w = vs[(i + 1) % vs.length]; return '#' + add(`ORIENTED_EDGE('',*,*,#${edgeCurve(v, w)},${v < w ? '.T.' : '.F.'})`); }).join(',')}))`);
  const newell = vs => { let n = [0, 0, 0]; vs.forEach((v, i) => { const a = V(v), b = V(vs[(i + 1) % vs.length]); n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); }); return n; };
  const faces = [];
  const planeOf = (v0, n) => {
    let r = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const dt = r[0] * n[0] + r[1] * n[1] + r[2] * n[2]; r = [r[0] - dt * n[0], r[1] - dt * n[1], r[2] - dt * n[2]];
    const l = Math.hypot(...r); r = r.map(x => x / l);
    return add(`PLANE('',#${add(`AXIS2_PLACEMENT_3D('',#${pt(V(v0))},#${dir(n)},#${dir(r)})`)})`);
  };
  const emitTriangles = ts => { for (const t of ts) { const vs = [tri[3 * t], tri[3 * t + 1], tri[3 * t + 2]]; let n = [nrm[3 * t], nrm[3 * t + 1], nrm[3 * t + 2]]; if (bad[t]) continue; faces.push(add(`ADVANCED_FACE('',(#${add(`FACE_OUTER_BOUND('',#${loopOf(vs)},.T.)`)}),#${planeOf(vs[0], n)},.T.)`)); } };
  for (const ts of clusters.values()) {
    const good = ts.filter(t => !bad[t]);
    if (!good.length) continue;
    // граничные рёбра кластера
    const dirE = new Map();
    for (const t of ts) for (let k = 0; k < 3; k++) { const a = tri[3 * t + k], b = tri[3 * t + (k + 1) % 3]; dirE.set(a * 4294967296 + b, [a, b]); }
    const outs = new Map();
    for (const [, [a, b]] of dirE) if (!dirE.has(b * 4294967296 + a)) { if (!outs.has(a)) outs.set(a, []); outs.get(a).push(b); }
    const loops = []; let ok = true;
    const used = new Set();
    for (const [a0, l0] of outs) for (const b0 of l0) {
      if (used.has(a0 * 4294967296 + b0)) continue;
      const loop = [a0]; let a = a0, b = b0, guard = 0;
      while (guard++ < 200000) {
        used.add(a * 4294967296 + b);
        if (b === a0) break;
        loop.push(b);
        const cand = (outs.get(b) || []).filter(x => !used.has(b * 4294967296 + x));
        if (!cand.length) { ok = false; break; }
        a = b; b = cand[0];
      }
      if (b !== a0) ok = false;
      loops.push(loop);
    }
    let n = [0, 0, 0];
    for (const t of good) { n[0] += nrm[3 * t]; n[1] += nrm[3 * t + 1]; n[2] += nrm[3 * t + 2]; }
    const nl = Math.hypot(...n); n = n.map(x => x / nl);
    const sa = loops.map(l => newell(l)[0] * n[0] + newell(l)[1] * n[1] + newell(l)[2] * n[2]);
    const outer = sa.filter(x => x > 0).length;
    if (!ok || !loops.length || outer !== 1 || loops.some(l => l.length < 3)) { emitTriangles(ts); continue; }
    const oi = sa.findIndex(x => x > 0);
    const bounds = [add(`FACE_OUTER_BOUND('',#${loopOf(loops[oi])},.T.)`)];
    loops.forEach((l, i) => { if (i !== oi) bounds.push(add(`FACE_BOUND('',#${loopOf(l)},.T.)`)); });
    faces.push(add(`ADVANCED_FACE('',(${bounds.map(b => '#' + b).join(',')}),#${planeOf(loops[oi][0], n)},.T.)`));
  }
  const shell = add(`CLOSED_SHELL('',(${faces.map(f => '#' + f).join(',')}))`);
  const solid = add(`MANIFOLD_SOLID_BREP('${name}',#${shell})`);
  const app = add(`APPLICATION_CONTEXT('automotive design')`);
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#${app})`);
  const mech = add(`MECHANICAL_CONTEXT('none',#${app},'mechanical')`);
  const prod = add(`PRODUCT('${name}','${name}','',(#${mech}))`);
  add(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(#${prod}))`);
  const pdf = add(`PRODUCT_DEFINITION_FORMATION_WITH_SPECIFIED_SOURCE('','',#${prod},.NOT_KNOWN.)`);
  const dc = add(`DESIGN_CONTEXT('',#${app},'design')`);
  const pd = add(`PRODUCT_DEFINITION('design','',#${pdf},#${dc})`);
  const pds = add(`PRODUCT_DEFINITION_SHAPE('','',#${pd})`);
  const u1 = add(`(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))`), u2 = add(`(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))`), u3 = add(`(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())`);
  const unc = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-05),#${u1},'distance_accuracy_value','confusion accuracy')`);
  const ctx = add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${unc}))GLOBAL_UNIT_ASSIGNED_CONTEXT((#${u1},#${u2},#${u3}))REPRESENTATION_CONTEXT('Context3D','3D Context with UNIT and UNCERTAINTY'))`);
  const ax = add(`AXIS2_PLACEMENT_3D('',#${pt([0, 0, 0])},#${dir([0, 0, 1])},#${dir([1, 0, 0])})`);
  const rep = add(`ADVANCED_BREP_SHAPE_REPRESENTATION('${name}',(#${ax},#${solid}),#${ctx})`);
  add(`SHAPE_DEFINITION_REPRESENTATION(#${pds},#${rep})`);
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('${name}'),'2;1');\nFILE_NAME('${name}.step','2026-01-01T00:00:00',(''),(''),'battery-builder','battery-builder','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));\nENDSEC;\nDATA;\n${lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

root.Enclosure = { build, stl, step, meshOf };
if (typeof module !== 'undefined') module.exports = root.Enclosure;
})(typeof window !== 'undefined' ? window : globalThis);
