(() => {
const $ = id => document.getElementById(id);
const PRESETS = { '18650': [18.5, 65.2, 3, 15, 47], '21700': [21.2, 70.5, 5, 15, 70], '26650': [26.5, 65.5, 5, 20, 95], '32700': [32.3, 70.5, 6, 18, 145], '4680': [46.2, 80.5, 25, 50, 355] };
const DEF = { preset: '21700', d: 21.2, len: 70.5, S: 20, P: 4, ah: 5, imax: 15, mass: 70, vnom: 3.6, vmax: 4.2, load: 60,
  shape: 'rect', cw: 300, ch: 200, tb: 450, th: 300, ta: 380, pts: '0 0\n420 0\n420 120\n260 260\n0 180', depth: 95, clear: 3,
  pack: 'hex', hx: 22.6, hy: 22.6, wall: 1, gap: 0, autoAngle: true, fit: 0.15, h: 8, lip: 1.5, lipH: 1, bx: 220, by: 220,
  bmsPos: 'top', bl: 150, bw: 70, bt: 15, bang: 0, bmsX: null, bmsY: null, strip: 'all', cons: [] };
let s = { ...DEF }, manual = null;
try { const j = JSON.parse(localStorage.getItem('bpack')); if (j) { s = { ...DEF, ...j.s }; manual = j.manual || null; } } catch (e) {}
let view = 'top', tool = 'move', poly = [], keep = null, L = null, group = [], nb = [], ev = null, drawPts = [], mesh = null;
let sel = -1, hover = null, busy = 0;
if (!Array.isArray(s.cons)) s.cons = [];
let cam = { z: 1, px: 0, py: 0 }, rot = { a: -0.6, b: 0.9 }, tf = null;
const cv = $('cv'), ctx = cv.getContext('2d');
const gl3d = window.GL3D($('gl'));
let scene = null, ruler = [], frame = 0;
const col = (g, l = 55) => g < 0 ? '#59626b' : `hsl(${(g * 137.5) % 360} 65% ${l}%)`;
const fmt = (x, n = 0) => x.toFixed(n).replace('.', ',');

/* ---------- состояние ---------- */
function parsePts(t) {
  return t.split('\n').map(l => l.trim().replace(/,/g, '.').split(/[\s;]+/).map(Number)).filter(a => a.length >= 2 && a.every(Number.isFinite)).map(a => ({ x: a[0], y: a[1] }));
}
const ptsText = p => p.map(q => `${Math.round(q.x * 100) / 100} ${Math.round(q.y * 100) / 100}`).join('\n');
const bmsOn = () => s.bmsPos !== 'none';
const onCells = () => s.bmsPos === 'top' || s.bmsPos === 'bottom';
const onSide = () => s.bmsPos === 'side';
const foot = () => [s.bl, onSide() ? s.bt : s.bw];
function bmsCorners() {
  const [fl, fw] = foot(), a = s.bang * Math.PI / 180, cx = s.bmsX + fl / 2, cy = s.bmsY + fw / 2;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({ x: cx + i * fl / 2 * Math.cos(a) - j * fw / 2 * Math.sin(a), y: cy + i * fl / 2 * Math.sin(a) + j * fw / 2 * Math.cos(a) }));
}
const bmsHit = (x, y) => Geom.inPoly({ x, y }, bmsCorners());
function outline() {
  if (s.shape === 'rect') return [{ x: 0, y: 0 }, { x: s.cw, y: 0 }, { x: s.cw, y: s.ch }, { x: 0, y: s.ch }];
  if (s.shape === 'tri') return [{ x: 0, y: 0 }, { x: s.tb, y: 0 }, { x: s.ta, y: s.th }];
  const p = parsePts(s.pts); return p.length >= 3 ? p : parsePts(DEF.pts);
}
function syncInputs() {
  $('sideNote').hidden = s.bmsPos !== 'side';
  for (const k in s) { const el = $(k); if (!el || k === 'cons' || document.activeElement === el) continue; if (el.type === 'checkbox') el.checked = s[k]; else el.value = s[k]; }
  document.querySelectorAll('[data-show]').forEach(e => e.hidden = e.dataset.show !== s.shape);
  document.querySelectorAll('[data-pack]').forEach(e => e.hidden = (e.dataset.pack === 'holder') !== (s.pack === 'holder'));
}
function persist() { try { localStorage.setItem('bpack', JSON.stringify({ s, manual })); } catch (e) {} }

function bmsInside(x, y) {
  const ox = s.bmsX, oy = s.bmsY; s.bmsX = x; s.bmsY = y;
  const c = bmsCorners(); s.bmsX = ox; s.bmsY = oy;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
    const u = .001 + .998 * i / 8, v = .001 + .998 * j / 8;
    if (!Geom.inPoly({ x: c[0].x + (c[1].x - c[0].x) * u + (c[3].x - c[0].x) * v, y: c[0].y + (c[1].y - c[0].y) * u + (c[3].y - c[0].y) * v }, poly)) return false;
  }
  return true;
}
const cellRadius = () => s.pack === 'holder' ? Math.min(s.hx, s.hy) / 2 : L.m.ro;
/* залезает ли банка под плату */
function underBms(c, r = cellRadius()) {
  const [fl, fw] = foot(), a = -s.bang * Math.PI / 180, dx = c.x - s.bmsX - fl / 2, dy = c.y - s.bmsY - fw / 2;
  const u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a);
  return Math.hypot(u - Math.max(-fl / 2, Math.min(fl / 2, u)), v - Math.max(-fw / 2, Math.min(fw / 2, v))) < r - .05;
}
/* прижать плату к ближайшей к точке (x, y) боковой грани сборки */
function snapSide(x, y) {
  const cells = usedCells().length ? usedCells() : L.cells;
  if (!cells.length) return;
  const normals = [];
  const add = (a, wallSide) => { if (!normals.some(n => Math.abs(Math.atan2(Math.sin(n.a - a), Math.cos(n.a - a))) < .02)) normals.push({ a, wallSide }); };
  let area = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; area += p.x * q.y - q.x * p.y; });
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; add(Math.atan2(q.y - p.y, q.x - p.x) + (area > 0 ? -Math.PI / 2 : Math.PI / 2), true); });
  const step = s.pack === 'hex' ? 60 : 90, first = s.pack === 'hex' ? 90 : 0;
  for (let k = 0; k < 360; k += step) add((L.angle + first + k) * Math.PI / 180, false);
  const gap = cellRadius() + s.bt / 2 + .5;
  let best = null;
  for (const n of normals) {
    const nx = Math.cos(n.a), ny = Math.sin(n.a), tx = -ny, ty = nx;
    const sup = Math.max(...cells.map(c => c.x * nx + c.y * ny));
    const edge = cells.filter(c => c.x * nx + c.y * ny > sup - L.m.px * .9).map(c => c.x * tx + c.y * ty);
    const lo = Math.min(...edge), hi = Math.max(...edge), t = x * tx + y * ty, d = x * nx + y * ny;
    const miss = Math.hypot(d - sup - gap, Math.max(0, lo - t, t - hi)) - (n.wallSide ? 3 : 0);
    if (!best || miss < best.miss) {
      // вдоль грани плата не выезжает за ряд банок
      const h = s.bl / 2 - cellRadius(), tc = hi - lo > 2 * h ? Math.max(lo + h, Math.min(hi - h, t)) : t;
      best = { miss, nx, ny, tx, ty, t: tc, d: sup + gap, a: n.a };
    }
  }
  s.bang = Math.round((((best.a * 180 / Math.PI + 90) % 360 + 360) % 360) * 10) / 10;
  // если за гранью нет места, прижимаем к стенке — банки потом подвинутся
  for (let in_ = 0; in_ <= 200; in_ += 1) {
    const d = best.d - in_, cx = best.nx * d + best.tx * best.t, cy = best.ny * d + best.ty * best.t;
    s.bmsX = cx - s.bl / 2; s.bmsY = cy - s.bt / 2;
    if (bmsInside(s.bmsX, s.bmsY)) return;
  }
  s.bmsX = best.nx * best.d + best.tx * best.t - s.bl / 2; s.bmsY = best.ny * best.d + best.ty * best.t - s.bt / 2;
}
/* ставим BMS внутрь контура: как можно ниже и правее */
function placeBms(bb) {
  for (let y = bb.y0 + s.clear; y + foot()[1] <= bb.y1; y += 5)
    for (let x = bb.x1 - s.bl - s.clear; x >= bb.x0; x -= 5)
      if (bmsInside(x, y)) { s.bmsX = Math.round(x); s.bmsY = Math.round(y); return; }
  s.bmsX = bb.x0; s.bmsY = bb.y0;
}
function recompute() {
  busy++; stopPool(); $('smart').disabled = false; $('smart').textContent = 'Умная расстановка';
  syncInputs();
  const bad = ['d', 'len', 'S', 'P', 'h', 'wall'].filter(k => !(s[k] > 0));
  if (bad.length || s.d < 5 || s.wall < 0.3 || s.S > 100 || s.P > 60) return;
  poly = outline();
  keep = null;
  const bb = Geom.bbox(poly);
  let snapNeeded = false;
  if (bmsOn()) {
    if (s.bmsX == null) { if (onSide()) snapNeeded = true; else placeBms(bb); }
    if (s.bmsPos === 'plane') keep = { x: s.bmsX, y: s.bmsY, w: s.bl, h: s.bw, a: s.bang };
  }
  L = Geom.layout(s, poly, keep);
  if (onSide()) {
    const assigned = () => manual && manual.group.length === L.cells.length ? manual.group : Geom.autoGroups(L.cells, L.m, s.pack, s.S, s.P);
    group = assigned();
    if (snapNeeded) { const u = usedCells(), b = Geom.bbox(u.length ? u : poly); snapSide((b.x0 + b.x1) / 2, b.y0 - L.m.ro - s.bt); }
    if (L.cells.some((c, i) => group[i] >= 0 && underBms(c))) {
      keep = { x: s.bmsX, y: s.bmsY, w: s.bl, h: s.bt, a: s.bang };
      L = Geom.layout(s, poly, keep);
    }
  }
  nb = Geom.neighbours(L.cells, L.m, s.pack);
  const sig = L.cells.map(c => c.x.toFixed(0) + ':' + c.y.toFixed(0)).join('|') + '/' + s.S + '/' + s.P;
  if (manual && manual.sig === sig) group = manual.group.slice();
  else { manual = null; group = Geom.autoGroups(L.cells, L.m, s.pack, s.S, s.P); }
  L.sig = sig;
  ev = Geom.evaluate(group, s.S, s.P, nb);
  mesh = null;
  stats(); dimPanel(); draw(); persist();
}
let timer;
const later = () => { clearTimeout(timer); timer = setTimeout(recompute, 250); };

/* ---------- статистика ---------- */
function usedCells() { return L.cells.filter((c, i) => group[i] >= 0); }
function dims() {
  const u = usedCells(); if (!u.length) return null;
  const bb = Geom.bbox(u), ex = s.pack === 'holder' ? s.hx / 2 : L.m.ro, ey = s.pack === 'holder' ? s.hy / 2 : L.m.ro;
  const lipAdd = s.lip > 0 ? s.lipH : 0;
  const t = Math.max(s.len + 2 * lipAdd + 2 * 0.8 + (onCells() ? s.bt + 2 : 0), onSide() ? s.bw : 0);
  return { w: bb.x1 - bb.x0 + 2 * ex, h: bb.y1 - bb.y0 + 2 * ey, t };
}
function stripLength() {
  let t = 0;
  for (const bottom of [false, true]) for (const [i, j] of Geom.strips(L.cells, nb, group, bottom, s.strip)) t += Math.hypot(L.cells[i].x - L.cells[j].x, L.cells[i].y - L.cells[j].y);
  return t;
}
function stats() {
  scene = null;
  const need = s.S * s.P, have = L.cells.length, W = [];
  const add = (t, c = '') => W.push(`<div class="w ${c}">${t}</div>`);
  if (L.tooBig) add('Слишком большой корпус для такой мелкой решётки.', 'e');
  if (have < need) add(`Не помещается: нужно ${need}, мест ${have}. Не хватает ${need - have}.`, 'e');
  else add(`Помещается: ${need} банок, свободных мест ${have - need}.`, 'ok');
  if (s.bmsPos !== 'none' && !bmsInside(s.bmsX, s.bmsY)) add('BMS выходит за контур корпуса: передвиньте или поверните её.', 'e');
  if (onCells()) add('BMS лежит на торцах банок: под ней нужен сплошной слой изоляции (электрокартон, EVA) поверх ленты.');
  if (onSide()) {
    add('BMS прижата к боковинам банок: проложите сплошной электрокартон или тонкий текстолит. Ножки на плате могут проткнуть термоусадку, а под ней минус банки.');
    if (s.bw > s.len) add(`Плата шириной ${s.bw} мм выступает за длину банки ${s.len} мм.`);
    if (L.cells.some((c, i) => group[i] >= 0 && underBms(c))) add('BMS пересекается с банками: передвиньте плату.', 'e');
  }
  const d = dims();
  if (d && d.t > s.depth) add(`Не хватает глубины: сборке нужно ≈${fmt(d.t, 1)} мм, есть ${s.depth}.`, 'e');
  if (have >= need) {
    const list = a => a.map(g => g + 1).join(', ');
    if (ev.wrong.length) add(`В группах не ${s.P} банок: ${list(ev.wrong)}.`, 'e');
    if (ev.broken.length) add(`Группы разорваны (банки не соседние): ${list(ev.broken)}.`, 'e');
    const no = ev.links.map((n, i) => n ? -1 : i).filter(i => i >= 0);
    if (no.length) add(`Нет прямого контакта между группами: ${no.map(i => (i + 1) + '→' + (i + 2)).join(', ')}. Нужна перемычка проводом.`, 'e');
    const weak = ev.links.map((n, i) => n && n < s.P ? i : -1).filter(i => i >= 0);
    if (weak.length) add(`Узкое место (контактов меньше ${s.P}), усильте ленту: ${weak.map(i => (i + 1) + '→' + (i + 2)).join(', ')}.`);
    if (ev.maxStep > 1) add(`Между соседними банками до ${fmt((ev.maxStep + 1) * s.vmax)} В. Обязательны изоляционные прокладки под лентой и между рядами.`);
  }
  const ic = s.load / s.P;
  if (ic > s.imax) add(`Ток на банку ${fmt(ic, 1)} А выше допустимых ${s.imax} А.`, 'e');
  if (s.pack === 'holder' && Math.min(s.hx, s.hy) < s.d + 2 * s.fit + s.wall) add('Модуль холдера мал для такой банки и стенки: кольца пересекают соседние места.', 'e');
  if (s.wall < 0.8) add('Стенка тоньше 0,8 мм: при сопле 0,4 мм это один проход, деталь будет хрупкой.');
  if (L.m.px - s.d < 1) add(`Между банками всего ${fmt(L.m.px - s.d, 2)} мм. При повреждении термоусадки корпуса банок (это минус) могут замкнуться.`);
  $('warn').innerHTML = W.join('');
  const rows = [
    ['Конфигурация', `${s.S}S${s.P}P, ${need} шт.`],
    ['Напряжение ном. / макс.', `${fmt(s.S * s.vnom, 1)} / ${fmt(s.S * s.vmax, 1)} В`],
    ['Ёмкость', `${fmt(s.P * s.ah, 1)} Ач`],
    ['Энергия', `${fmt(s.S * s.vnom * s.P * s.ah)} Вт·ч`],
    ['Ток на банку', `${fmt(ic, 1)} А`],
    ['Масса банок', `${fmt(need * s.mass / 1000, 1)} кг`],
    ['Габарит сборки', d ? `${fmt(d.w)} × ${fmt(d.h)} мм` : '—'],
    ['Толщина сборки', d ? `≈${fmt(d.t, 1)} мм` : '—'],
    ['Шаг банок', s.pack === 'holder' ? `${s.hx} × ${s.hy} мм` : `${fmt(L.m.px, 2)} мм`],
    ['Лента (обе стороны)', `≈${fmt(stripLength() / 1000, 2)} м`],
    ['B− / B+', `гр. 1 сверху / гр. ${s.S} ${s.S % 2 ? 'снизу' : 'сверху'}`],
  ];
  $('stats').innerHTML = rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('');
}

/* ---------- 2D ---------- */
function drawBms(c, T, face) {
  const here = s.bmsPos === 'plane' || onSide() || (s.bmsPos === 'top') === (face !== 'bot');
  c.beginPath(); bmsCorners().forEach((p, i) => i ? c.lineTo(T.X(p.x), T.Y(p.y)) : c.moveTo(T.X(p.x), T.Y(p.y))); c.closePath();
  c.strokeStyle = '#2fd06f'; c.lineWidth = 2;
  if (here) { c.fillStyle = 'rgba(40,150,80,.55)'; c.fill(); } else c.setLineDash([7, 5]);
  c.stroke(); c.setLineDash([]);
  if (here) { c.fillStyle = '#fff'; c.font = 'bold 14px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('BMS', T.X(s.bmsX + s.bl / 2), T.Y(s.bmsY + foot()[1] / 2)); }
}
function drawPack(c, T, face, opt = {}) {
  const { X, Y, k } = T, ink = opt.light ? '#111' : '#e6e9ec';
  const path = pts => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(X(p.x), Y(p.y)) : c.moveTo(X(p.x), Y(p.y))); c.closePath(); };
  path(poly); c.fillStyle = opt.light ? '#fff' : '#1a1f24'; c.fill(); c.strokeStyle = ink; c.lineWidth = 2; c.stroke();
  const bottom = face === 'bot';
  L.cells.forEach((cell, i) => {
    const g = group[i], x = X(cell.x), y = Y(cell.y);
    if (s.pack === 'holder') { c.strokeStyle = '#7b848d'; c.lineWidth = 1; c.strokeRect(x - s.hx * k / 2, y - s.hy * k / 2, s.hx * k, s.hy * k); }
    c.beginPath(); c.arc(x, y, s.d / 2 * k, 0, 7);
    if (opt.template) { c.strokeStyle = '#111'; c.lineWidth = 1; c.stroke(); }
    else if (g >= 0) { c.fillStyle = col(g, opt.light ? 75 : 52); c.fill(); }
    else { c.setLineDash([3, 3]); c.strokeStyle = '#6b747d'; c.lineWidth = 1; c.stroke(); c.setLineDash([]); }
  });
  if (!opt.template) {
    c.lineCap = 'round';
    for (const [i, j] of Geom.strips(L.cells, nb, group, bottom, s.strip)) {
      const p = L.cells[i], q = L.cells[j];
      c.strokeStyle = '#555'; c.lineWidth = s.d * k * .24 + 1.5;
      c.beginPath(); c.moveTo(X(p.x), Y(p.y)); c.lineTo(X(q.x), Y(q.y)); c.stroke();
      c.strokeStyle = '#dde1e5'; c.lineWidth = s.d * k * .24; c.stroke();
    }
  }
  c.textAlign = 'center'; c.textBaseline = 'middle';
  L.cells.forEach((cell, i) => {
    const g = group[i]; if (g < 0 || s.d * k < 14) return;
    c.fillStyle = '#000';
    if (opt.template) { c.font = `${s.d * k * .3}px sans-serif`; c.fillText(g + 1, X(cell.x), Y(cell.y)); return; }
    const plus = (g % 2 === 1) !== bottom;
    c.font = `bold ${s.d * k * .34}px sans-serif`; c.fillText(g + 1, X(cell.x), Y(cell.y) - s.d * k * .13);
    c.fillStyle = plus ? '#a00' : '#003a8c'; c.font = `bold ${s.d * k * .4}px sans-serif`; c.fillText(plus ? '+' : '−', X(cell.x), Y(cell.y) + s.d * k * .22);
  });
  if (bmsOn() && !opt.template && !opt.noBms) drawBms(c, T, face);
}
function fitTransform(w, h, pad, mirror, z = 1, px = 0, py = 0) {
  const bb = Geom.bbox(poly), k = Math.min((w - 2 * pad) / (bb.x1 - bb.x0), (h - 2 * pad) / (bb.y1 - bb.y0)) * z;
  const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2, sg = mirror ? -1 : 1;
  return { k, X: x => w / 2 + px + sg * (x - cx) * k, Y: y => h / 2 + py - (y - cy) * k,
    ix: X => cx + sg * (X - w / 2 - px) / k, iy: Y => cy - (Y - h / 2 - py) / k };
}

/* ---------- 3D ---------- */
function faces3d() {
  const F = [], T = (x, y, z) => [x, y, z];
  const ring = (c, r, n = 16) => Array.from({ length: n }, (_, i) => [c.x + r * Math.cos(i / n * 2 * Math.PI), c.y + r * Math.sin(i / n * 2 * Math.PI)]);
  const H = s.len / 2, m = L.m;
  L.cells.forEach((c, i) => {
    const g = group[i]; if (g < 0) return;
    const a = ring(c, s.d / 2);
    a.forEach((p, j) => { const q = a[(j + 1) % a.length]; F.push({ p: [T(p[0], p[1], -H), T(q[0], q[1], -H), T(q[0], q[1], H), T(p[0], p[1], H)], h: (g * 137.5) % 360, sat: 60 }); });
    F.push({ p: a.map(p => T(p[0], p[1], H)), h: (g * 137.5) % 360, sat: 60 });
    F.push({ p: a.slice().reverse().map(p => T(p[0], p[1], -H)), h: (g * 137.5) % 360, sat: 60 });
    for (const [z0, z1] of [[H - s.h + .5, H + .5], [-H - .5, -H + s.h - .5]]) {
      const o = ring(c, m.ro);
      o.forEach((p, j) => { const q = o[(j + 1) % o.length]; F.push({ p: [T(p[0], p[1], z0), T(q[0], q[1], z0), T(q[0], q[1], z1), T(p[0], p[1], z1)], h: 30, sat: 8 }); });
    }
  });
  if (bmsOn()) {
    const z0 = s.bmsPos === 'top' ? H + 2 : s.bmsPos === 'bottom' ? -H - 2 - s.bt : onSide() ? -s.bw / 2 : -s.bt / 2, z1 = z0 + (onSide() ? s.bw : s.bt);
    const v = bmsCorners(), at = (u, w, z) => T(v[0].x + (v[1].x - v[0].x) * u + (v[3].x - v[0].x) * w, v[0].y + (v[1].y - v[0].y) * u + (v[3].y - v[0].y) * w, z);
    const n = 8; // дробим на квадраты, чтобы банки не рисовались поверх платы
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) for (const z of [z0, z1]) F.push({ p: [at(i / n, j / n, z), at((i + 1) / n, j / n, z), at((i + 1) / n, (j + 1) / n, z), at(i / n, (j + 1) / n, z)], h: 135, sat: 50 });
      for (const [p, q] of [[[i / n, 0], [(i + 1) / n, 0]], [[i / n, 1], [(i + 1) / n, 1]], [[0, i / n], [0, (i + 1) / n]], [[1, i / n], [1, (i + 1) / n]]]) F.push({ p: [at(...p, z0), at(...q, z0), at(...q, z1), at(...p, z1)], h: 135, sat: 50 });
    }
  }
  const D = s.depth / 2, W = [];
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; W.push([[p.x, p.y, -D], [q.x, q.y, -D]], [[p.x, p.y, D], [q.x, q.y, D]], [[p.x, p.y, -D], [p.x, p.y, D]]); });
  return { F, W };
}
function render3d(w, h, F, W, center, size) {
  const k = Math.min(w, h) / size * cam.z, ca = Math.cos(rot.a), sa = Math.sin(rot.a), cb = Math.cos(rot.b), sb = Math.sin(rot.b);
  const pr = p => {
    const x = p[0] - center[0], y = p[1] - center[1], z = p[2] - center[2];
    const x1 = x * ca - y * sa, y1 = x * sa + y * ca;
    const y2 = y1 * cb + z * sb, z2 = -y1 * sb + z * cb;
    return [w / 2 + cam.px + x1 * k, h / 2 + cam.py - y2 * k, z2];
  };
  const P = F.map(f => { const q = f.p.map(pr); return { f, q, z: q.reduce((t, v) => t + v[2], 0) / q.length }; }).sort((a, b) => a.z - b.z);
  ctx.lineWidth = .4;
  for (const { f, q } of P) {
    const ux = q[1][0] - q[0][0], uy = q[1][1] - q[0][1], uz = (q[1][2] - q[0][2]) * k;
    const vx = q[2][0] - q[0][0], vy = q[2][1] - q[0][1], vz = (q[2][2] - q[0][2]) * k;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    const light = 25 + 40 * Math.abs((nx * .3 - ny * .4 + nz * .86) / l);
    ctx.fillStyle = ctx.strokeStyle = `hsl(${f.h} ${f.sat}% ${light}%)`;
    ctx.beginPath(); q.forEach((v, i) => i ? ctx.lineTo(v[0], v[1]) : ctx.moveTo(v[0], v[1])); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(242,163,58,.7)'; ctx.lineWidth = 1;
  for (const [a, b] of W) { const p = pr(a), q = pr(b); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
}
const usedIds = () => L.cells.map((_, i) => i).filter(i => group[i] >= 0);
const holderCells = () => usedIds().map(i => L.cells[i]);
function getMesh() { if (!mesh) mesh = Geom.holderMesh(holderCells(), s); return mesh; }

// не чаще одной отрисовки на кадр
function draw() { if (!frame) frame = requestAnimationFrame(paint); }
function paint() {
  frame = 0;
  if (!L) return;
  const r = $('wrap').getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, r.width, r.height);
  const solid = view === '3d' || view === 'stl';
  $('gl').hidden = !(solid && gl3d);
  const bb = Geom.bbox(poly), size = Math.hypot(bb.x1 - bb.x0, bb.y1 - bb.y0, s.depth) * 1.05;
  if (solid) {
    if (!scene || scene.view !== view) {
      if (view === '3d') { const { F, W } = faces3d(); scene = { view, F, W, center: [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2, 0], size }; }
      else {
        const cells = holderCells(); if (!cells.length) { if (gl3d) gl3d.setScene([], []); return; }
        const u = Geom.bbox(cells);
        scene = { view, F: getMesh().tri.map(t => ({ p: t, h: 32, sat: 75 })), W: [], center: [(u.x0 + u.x1) / 2, (u.y0 + u.y1) / 2, s.h / 2], size: Math.hypot(u.x1 - u.x0, u.y1 - u.y0) * 1.15 + 30 };
      }
      if (gl3d) gl3d.setScene(scene.F, scene.W);
    }
    if (gl3d) gl3d.draw(r.width, r.height, cam, rot, scene.center, scene.size);
    else render3d(r.width, r.height, scene.F, scene.W, scene.center, scene.size);
  } else {
    tf = fitTransform(r.width, r.height, 30, view === 'bot', cam.z, cam.px, cam.py);
    drawPack(ctx, tf, view);
    if (tool === 'ruler') drawRuler();
    if (tool === 'edit') {
      poly.forEach((p, i) => {
        const q = poly[(i + 1) % poly.length], ref = i === +$('eRef').value && sel >= 0;
        if (i === sel || ref) { ctx.strokeStyle = i === sel ? '#f2a33a' : '#4aa8ff'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(tf.X(p.x), tf.Y(p.y)); ctx.lineTo(tf.X(q.x), tf.Y(q.y)); ctx.stroke(); }
        label(`${i + 1}: ${fmt(Math.hypot(q.x - p.x, q.y - p.y), 1)} · ${fmt(edgeAngle(i), 1)}°`, tf.X((p.x + q.x) / 2), tf.Y((p.y + q.y) / 2));
      });
      poly.forEach(p => { ctx.fillStyle = '#f2a33a'; ctx.fillRect(tf.X(p.x) - 6, tf.Y(p.y) - 6, 12, 12); });
    }
    if (tool === 'draw') {
      ctx.strokeStyle = ctx.fillStyle = '#f2a33a'; ctx.lineWidth = 2; ctx.beginPath();
      drawPts.forEach((p, i) => i ? ctx.lineTo(tf.X(p.x), tf.Y(p.y)) : ctx.moveTo(tf.X(p.x), tf.Y(p.y))); ctx.stroke();
      drawPts.forEach(p => ctx.fillRect(tf.X(p.x) - 4, tf.Y(p.y) - 4, 8, 8));
      if (hover && drawPts.length) {
        const p = drawPts[drawPts.length - 1];
        ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(tf.X(p.x), tf.Y(p.y)); ctx.lineTo(tf.X(hover.x), tf.Y(hover.y)); ctx.stroke(); ctx.setLineDash([]);
        label(`${fmt(Math.hypot(hover.x - p.x, hover.y - p.y), 0)} мм · ${fmt(Math.atan2(hover.y - p.y, hover.x - p.x) * 180 / Math.PI, 0)}°`, tf.X(hover.x), tf.Y(hover.y) - 16);
      }
    }
  }
  $('hint').textContent = view === '3d' || view === 'stl' ? 'Тяните мышью для вращения, колесо — масштаб, Shift+тянуть — сдвиг.'
    : tool === 'edit' ? 'Тяните стороны или точки. Клик по стороне выбирает её, Shift+клик — вторую (опорную); привязки сохраняются. Двойной клик по стороне добавляет точку, по точке — удаляет.'
    : tool === 'draw' ? 'Кликайте точки (углы 0/45/90° прилипают) или задайте длину и угол сверху. Клик по первой точке замыкает, Esc отменяет.'
    : tool === 'ruler' ? 'Кликните две точки. Прилипает к углам, центрам банок, сторонам и перпендикуляру. Esc сбрасывает.'
    : tool === 'paint' ? 'Клик по банке назначает ей номер группы из поля. 0 убирает банку из сборки.'
    : tool === 'bms' ? 'Кликните, где должен быть центр BMS, и при необходимости перетащите. Поворот и сторона — в разделе BMS слева.' : 'BMS можно перетаскивать. Пустое место — сдвиг вида, колесо — масштаб.' + (view === 'bot' ? ' Вид снизу зеркальный, как если перевернуть сборку.' : '');
}

/* ---------- размеры и привязки ---------- */
function label(t, x, y) {
  ctx.font = '12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(t).width + 8; ctx.fillStyle = 'rgba(0,0,0,.8)'; ctx.fillRect(x - w / 2, y - 9, w, 18); ctx.fillStyle = '#fff'; ctx.fillText(t, x, y);
}
const edgeAngle = i => { const a = poly[i], b = poly[(i + 1) % poly.length]; return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI; };
const wrap90 = d => ((d + 90) % 180 + 180) % 180 - 90;
const conName = c => c.t === 'h' ? `Сторона ${c.e + 1}: горизонтально` : c.t === 'v' ? `Сторона ${c.e + 1}: вертикально`
  : c.t === 'len' ? `Сторона ${c.e + 1}: длина ${c.val} мм` : c.t === 'ang' ? `Сторона ${c.e + 1}: угол ${fmt(c.val, 1)}°`
  : Math.abs(c.val) < .01 ? `${c.e + 1} ∥ ${c.f + 1}` : Math.abs(Math.abs(c.val) - 90) < .01 ? `${c.e + 1} ⟂ ${c.f + 1}` : `${c.e + 1} к ${c.f + 1}: ${fmt(Math.abs(c.val), 1)}°`;
function dimPanel() {
  $('dim').hidden = tool !== 'edit' || view === '3d' || view === 'stl';
  if (sel >= poly.length) sel = -1;
  $('dimBody').hidden = sel < 0;
  $('dimTitle').textContent = sel < 0 ? 'Щёлкните по стороне' : `Сторона ${sel + 1}`;
  if (sel >= 0) {
    const a = poly[sel], b = poly[(sel + 1) % poly.length], prev = $('eRef').value;
    if (document.activeElement !== $('eLen')) $('eLen').value = Math.round(Math.hypot(b.x - a.x, b.y - a.y) * 10) / 10;
    if (document.activeElement !== $('eAng')) $('eAng').value = Math.round(edgeAngle(sel) * 10) / 10;
    const opts = poly.map((_, i) => i).filter(i => i !== sel);
    $('eRef').innerHTML = opts.map(i => `<option value="${i}">${i + 1}</option>`).join('');
    $('eRef').value = opts.includes(+prev) && prev !== '' ? prev : (sel + poly.length - 1) % poly.length;
  }
  $('conList').innerHTML = s.cons.map((c, i) => `<div><span>${conName(c)}</span><button data-del="${i}">×</button></div>`).join('');
  $('conList').querySelectorAll('button').forEach(b => b.onclick = () => { s.cons.splice(+b.dataset.del, 1); $('dimMsg').textContent = ''; dimPanel(); persist(); });
}
function applyCons(list, pin = -1) {
  const r = Geom.solve(poly, list, pin);
  if (!r.ok) return false;
  remember(); toCustom(); s.cons = list; poly = r.pts; s.pts = ptsText(poly); return true;
}
const history = [];
function remember() { history.push(JSON.stringify({ shape: s.shape, pts: s.pts, cons: s.cons })); if (history.length > 50) history.shift(); }
function undo() { const h = history.pop(); if (!h) return; Object.assign(s, JSON.parse(h)); sel = -1; recompute(); }
$('eUndo').onclick = undo;
addEventListener('keydown', e => { if (tool === 'edit' && (e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); undo(); } });
/* новая привязка заменяет старую того же рода на этой стороне */
function addCon(c) {
  const dir = t => ['h', 'v', 'ang', 'rel'].includes(t);
  const list = s.cons.filter(o => !(o.e === c.e && (c.t === 'len' ? o.t === 'len' : dir(o.t) && (c.t !== 'rel' || o.t !== 'rel' || o.f === c.f))));
  const ok = applyCons([...list, c]);
  $('dimMsg').textContent = ok ? '' : 'Противоречит другим привязкам — не применено. Удалите лишнюю из списка.';
  if (ok) recompute(); else dimPanel();
}
const signed = v => { const f = +$('eRef').value, cur = wrap90(edgeAngle(sel) - edgeAngle(f)); return Math.abs(wrap90(cur - v)) <= Math.abs(wrap90(cur + v)) ? v : -v; };
$('eLenB').onclick = () => { const v = +$('eLen').value; if (v > 1) addCon({ t: 'len', e: sel, val: v }); };
$('eAngB').onclick = () => { if ($('eAng').value !== '') addCon({ t: 'ang', e: sel, val: +$('eAng').value }); };
$('eH').onclick = () => addCon({ t: 'h', e: sel });
$('eV').onclick = () => addCon({ t: 'v', e: sel });
$('ePar').onclick = () => addCon({ t: 'rel', e: sel, f: +$('eRef').value, val: 0 });
$('ePerp').onclick = () => addCon({ t: 'rel', e: sel, f: +$('eRef').value, val: signed(90) });
$('eRelB').onclick = () => addCon({ t: 'rel', e: sel, f: +$('eRef').value, val: signed(+$('eRel').value) });
$('eRef').onchange = () => draw();
$('eClear').onclick = () => { s.cons = []; $('dimMsg').textContent = ''; dimPanel(); persist(); };
$('eStraight').onclick = () => {
  let list = s.cons.slice(), n = 0;
  poly.forEach((_, i) => {
    if (list.some(c => c.e === i && c.t !== 'len')) return;
    const a = edgeAngle(i), t = Math.abs(wrap90(a)) < 5 ? 'h' : Math.abs(wrap90(a - 90)) < 5 ? 'v' : null;
    if (t && Geom.solve(poly, [...list, { t, e: i }]).ok) { list.push({ t, e: i }); n++; }
  });
  if (n && applyCons(list)) recompute();
  $('dimMsg').textContent = n ? `Выровнено сторон: ${n}.` : 'Почти ровных сторон без привязки нет.';
};
/* при добавлении/удалении точки перенумеровываем привязки */
function insertPoint(j, p) {
  remember(); toCustom(); poly.splice(j + 1, 0, p);
  s.cons = s.cons.filter(c => c.e !== j && c.f !== j).map(c => ({ ...c, e: c.e > j ? c.e + 1 : c.e, ...(c.f !== undefined ? { f: c.f > j ? c.f + 1 : c.f } : {}) }));
  s.pts = ptsText(poly); sel = -1; recompute();
}
function removePoint(i) {
  remember(); toCustom(); const n = poly.length, gone = [i, (i + n - 1) % n];
  const idx = e => e > i ? e - 1 : i === 0 && e === n - 1 ? n - 2 : e;
  s.cons = s.cons.filter(c => !gone.includes(c.e) && !gone.includes(c.f)).map(c => ({ ...c, e: idx(c.e), ...(c.f !== undefined ? { f: idx(c.f) } : {}) }));
  poly.splice(i, 1); s.pts = ptsText(poly); sel = -1; recompute();
}
function edgeAt(mx, my) {
  for (let j = 0; j < poly.length; j++) {
    const a = poly[j], b = poly[(j + 1) % poly.length], ax = tf.X(a.x), ay = tf.Y(a.y), dx = tf.X(b.x) - ax, dy = tf.Y(b.y) - ay;
    const t = Math.max(0, Math.min(1, ((mx - ax) * dx + (my - ay) * dy) / (dx * dx + dy * dy)));
    if (Math.hypot(mx - ax - t * dx, my - ay - t * dy) < 9) return j;
  }
  return -1;
}
function snapped(x, y) {
  const p = drawPts[drawPts.length - 1];
  if (p) {
    const L2 = Math.hypot(x - p.x, y - p.y), a = Math.atan2(y - p.y, x - p.x) * 180 / Math.PI, a45 = Math.round(a / 45) * 45;
    if (Math.abs(a - a45) < 4) { const l = Math.round(L2 / 5) * 5, r = a45 * Math.PI / 180; return { x: p.x + l * Math.cos(r), y: p.y + l * Math.sin(r) }; }
  }
  return { x: Math.round(x / 5) * 5, y: Math.round(y / 5) * 5 };
}
$('dadd').onclick = () => {
  const l = +$('dl').value, a = +$('da').value * Math.PI / 180;
  if (!(l > 0)) return;
  if (!drawPts.length) drawPts.push({ x: 0, y: 0 });
  const p = drawPts[drawPts.length - 1];
  drawPts.push({ x: p.x + l * Math.cos(a), y: p.y + l * Math.sin(a) });
  // подогнать вид под нарисованное
  poly = drawPts.length > 2 ? drawPts.slice() : [...drawPts, { x: drawPts[0].x + l, y: drawPts[0].y + l }];
  draw(); $('dl').select();
};
$('dl').onkeydown = $('da').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); $('dadd').onclick(); } };
$('dend').onclick = () => finishDraw();

/* ---------- умная расстановка ---------- */
let pool = null;
function makePool() {
  const code = 'var window=self;\n' + $('s-libs').textContent + '\n;\n' + $('s-geom').textContent +
    '\nonmessage=e=>{const m=e.data,o=self.Geom.optimizer(m.nb,m.S,m.P,m.start,m.seed,m.cost);o.run(m.iters,m.t0,m.t1);postMessage({best:o.best(),score:o.score()})};';
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  return Array.from({ length: Math.max(1, Math.min(16, (navigator.hardwareConcurrency || 4) - 1)) }, () => new Worker(url));
}
const ask = (w, msg) => new Promise((ok, fail) => { w.onmessage = e => ok(e.data); w.onerror = fail; w.postMessage(msg); });
function stopPool() { if (pool) pool.forEach(w => w.terminate()); pool = null; }
async function optimizeParallel(job) {
  pool = makePool();
  let best = { best: job.start, score: -Infinity };
  // первый проход: независимые попытки, второй: доводка лучшей
  for (const [pass, t0] of [[0, 12], [1, 5]]) {
    const start = pass ? best.best : job.start;
    // не меньше 8 попыток, даже если ядер мало
    const count = Math.max(8, pool.length), res = [];
    let next = 0;
    await Promise.all(pool.map(async w => { while (next < count) { const i = next++; res.push(await ask(w, { ...job, start, seed: 1 + i + pass * 100, iters: 600000, t0, t1: .2 })); } }));
    for (const r of res) if (r.score > best.score) best = r;
  }
  stopPool();
  return best.best;
}
async function optimizeHere(job, run) {
  let best = job.start, score = -Infinity;
  for (let r = 0; r < 4 && run === busy; r++) {
    const o = Geom.optimizer(job.nb, job.S, job.P, r % 2 ? best : job.start, r + 1, job.cost);
    for (let c = 0; c < 20; c++) { o.run(30000, 12 * Math.pow(.2 / 12, c / 20), 12 * Math.pow(.2 / 12, (c + 1) / 20)); await new Promise(f => setTimeout(f)); }
    if (o.score() > score) { score = o.score(); best = o.best(); }
  }
  return best;
}
$('smart').onclick = async () => {
  if (!L || L.cells.length < s.S * s.P) { say('Сначала добейтесь, чтобы все банки помещались.'); return; }
  const run = ++busy, start = Geom.autoGroups(L.cells, L.m, s.pack, s.S, s.P), t = performance.now();
  const used = L.cells.filter((_, i) => start[i] >= 0), mx = used.reduce((v, c) => v + c.x, 0) / used.length, my = used.reduce((v, c) => v + c.y, 0) / used.length;
  const job = { nb, S: s.S, P: s.P, start, cost: L.cells.map(c => 4 * Math.hypot(c.x - mx, c.y - my) / L.m.px + (onSide() && underBms(c) ? 5000 : 0)) };
  $('smart').disabled = true; $('smart').textContent = 'Считаю…';
  let best, threads = 1;
  try { const p = optimizeParallel(job); threads = pool.length; best = await p; }
  catch (e) { stopPool(); if (run !== busy) return; threads = 1; best = await optimizeHere(job, run); }
  if (run !== busy) return;
  group = best.slice(); manual = { sig: L.sig, group: group.slice() };
  ev = Geom.evaluate(group, s.S, s.P, nb); mesh = null;
  $('smart').disabled = false; $('smart').textContent = 'Умная расстановка';
  stats(); draw(); persist();
  say(`Контактов между соседними группами: минимум ${ev.links.length ? Math.min(...ev.links) : 0}, всего ${ev.links.reduce((v, n) => v + n, 0)}. Потоков: ${threads}, ${fmt((performance.now() - t) / 1000, 1)} с.`);
};

/* ---------- рулетка ---------- */
function measureSnap(mx, my) {
  const near = list => {
    let best = null, bd = 12;
    for (const p of list) { const d = Math.hypot(tf.X(p.x) - mx, tf.Y(p.y) - my); if (d < bd) { bd = d; best = p; } }
    return best;
  };
  const corner = near(poly.concat(bmsOn() ? bmsCorners() : []));
  if (corner) return { x: corner.x, y: corner.y, kind: 'угол' };
  const cell = near(L.cells);
  if (cell) return { x: cell.x, y: cell.y, kind: 'банка' };
  const edges = [poly, bmsOn() ? bmsCorners() : []].flatMap(c => c.map((p, i) => [p, c[(i + 1) % c.length]]));
  const foot = (q, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy))); return { x: a.x + t * dx, y: a.y + t * dy }; };
  const cursor = { x: tf.ix(mx), y: tf.iy(my) };
  // сначала перпендикуляр из первой точки, потом просто точка на стороне
  if (ruler.length === 1) { const p = near(edges.map(([a, b]) => foot(ruler[0], a, b)).filter((p, i) => Math.hypot(...[foot(cursor, ...edges[i])].flatMap(f => [f.x - cursor.x, f.y - cursor.y])) * tf.k < 12)); if (p) return { ...p, kind: 'перпендикуляр' }; }
  const on = near(edges.map(([a, b]) => foot(cursor, a, b)));
  if (on) return { ...on, kind: 'сторона' };
  return { ...cursor, kind: '' };
}
function drawRuler() {
  const a = ruler[0], b = ruler[1] || hover;
  const dot = p => { ctx.beginPath(); ctx.arc(tf.X(p.x), tf.Y(p.y), 4, 0, 7); ctx.fillStyle = '#4ae0ff'; ctx.fill(); };
  if (!a) { if (hover) { dot(hover); if (hover.kind) label(hover.kind, tf.X(hover.x), tf.Y(hover.y) - 16); } return; }
  dot(a); if (!b) return; dot(b);
  ctx.strokeStyle = '#4ae0ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(tf.X(a.x), tf.Y(a.y)); ctx.lineTo(tf.X(b.x), tf.Y(b.y)); ctx.stroke();
  const d = Math.hypot(b.x - a.x, b.y - a.y), mxp = tf.X((a.x + b.x) / 2), myp = tf.Y((a.y + b.y) / 2);
  label(`${fmt(d, 2)} мм`, mxp, myp - 20);
  label(`ΔX ${fmt(Math.abs(b.x - a.x), 1)} · ΔY ${fmt(Math.abs(b.y - a.y), 1)} · ${fmt(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI, 1)}°`, mxp, myp);
  if (a.kind === 'банка' && b.kind === 'банка' && d > 0) label(`между корпусами банок ${fmt(d - s.d, 2)} мм`, mxp, myp + 20);
}

/* ---------- мышь ---------- */
let drag = null;
const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function toCustom() { if (s.shape !== 'custom') { s.pts = ptsText(poly); s.shape = 'custom'; } }
cv.addEventListener('pointerdown', e => {
  const [mx, my] = pos(e); cv.setPointerCapture(e.pointerId);
  drag = { mx, my, type: 'pan', shift: e.shiftKey || e.button === 1 };
  if (view === '3d' || view === 'stl') { drag.type = drag.shift ? 'pan' : 'rot'; return; }
  const x = tf.ix(mx), y = tf.iy(my);
  if (tool === 'edit') {
    const i = poly.findIndex(p => Math.hypot(tf.X(p.x) - mx, tf.Y(p.y) - my) < 11);
    if (i >= 0) { remember(); toCustom(); drag = { type: 'vertex', i, tf, moved: false, mx, my }; return; }
    const e2 = edgeAt(mx, my);
    if (e2 >= 0) drag = { type: 'edge', e: e2, shiftKey: e.shiftKey, tf, x0: mx, y0: my, mx, my, from: poly.map(p => ({ ...p })), moved: false };
  } else if (tool === 'draw') {
    const q = snapped(x, y);
    if (drawPts.length > 2 && Math.hypot(tf.X(drawPts[0].x) - mx, tf.Y(drawPts[0].y) - my) < 12) finishDraw();
    else drawPts.push(q);
    drag = null; draw();
  } else if (tool === 'ruler') {
    const p = measureSnap(mx, my);
    if (ruler.length !== 1) ruler = [p]; else ruler.push(p);
    hover = p; drag = null; draw();
  } else if (tool === 'bms') {
    if (!bmsOn()) { s.bmsPos = 'top'; syncInputs(); }
    if (onSide() && !e.altKey) snapSide(x, y);
    else if (!bmsHit(x, y)) { s.bmsX = Math.round(x - s.bl / 2); s.bmsY = Math.round(y - foot()[1] / 2); }
    drag = { type: 'bms', dx: x - s.bmsX, dy: y - s.bmsY };
    draw();
  } else if (tool === 'paint') {
    const i = L.cells.findIndex(c => Math.hypot(c.x - x, c.y - y) < s.d / 2);
    if (i >= 0) {
      const g = Math.max(0, Math.min(s.S, +$('pg').value || 0)) - 1;
      group[i] = g; manual = { sig: L.sig, group: group.slice() };
      ev = Geom.evaluate(group, s.S, s.P, nb); mesh = null; stats(); draw(); persist(); drag = null;
    }
  } else if (bmsOn() && bmsHit(x, y)) {
    drag = { type: 'bms', dx: x - s.bmsX, dy: y - s.bmsY };
  }
});
cv.addEventListener('pointermove', e => {
  if (!drag) { if (tool === 'ruler' && tf && view !== '3d' && view !== 'stl') { hover = measureSnap(...pos(e)); draw(); } if (tool === 'draw' && tf) { const [hx, hy] = pos(e); hover = snapped(tf.ix(hx), tf.iy(hy)); draw(); } return; }
  const [mx, my] = pos(e), dx = mx - drag.mx, dy = my - drag.my;
  if (drag.type === 'rot') { rot.a += dx * .01; rot.b = Math.max(-Math.PI, Math.min(Math.PI, rot.b + dy * .01)); }
  if (drag.type === 'pan') { cam.px += dx; cam.py += dy; }
  if (drag.type === 'vertex' && (drag.moved || Math.hypot(dx, dy) > 2)) {
    drag.moved = true;
    const next = poly.slice(); next[drag.i] = { x: Math.round(drag.tf.ix(mx)), y: Math.round(drag.tf.iy(my)) };
    const r = Geom.solve(next, s.cons, drag.i);
    if (r.ok) { poly = r.pts; s.pts = ptsText(poly); dimPanel(); }
  }
  if (drag.type === 'bms') {
    if (onSide() && !e.altKey) snapSide(tf.ix(mx), tf.iy(my));
    else { s.bmsX = Math.round(tf.ix(mx) - drag.dx); s.bmsY = Math.round(tf.iy(my) - drag.dy); }
    syncInputs();
  }
  if (drag.type === 'edge' && (drag.moved || Math.hypot(mx - drag.x0, my - drag.y0) > 3)) {
    if (!drag.moved) { remember(); toCustom(); drag.moved = true; }
    // сторона едет по своей нормали, как в CAD
    const n = drag.from.length, i = drag.e, j = (i + 1) % n, p = drag.from[i], q = drag.from[j];
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1, nx = -(q.y - p.y) / len, ny = (q.x - p.x) / len;
    const shift = Math.round((drag.tf.ix(mx) - drag.tf.ix(drag.x0)) * nx + (drag.tf.iy(my) - drag.tf.iy(drag.y0)) * ny);
    const next = drag.from.map((v, k) => k === i || k === j ? { x: v.x + nx * shift, y: v.y + ny * shift } : { ...v });
    const r = Geom.solve(next, s.cons, [i, j]);
    if (r.ok) { poly = r.pts; s.pts = ptsText(poly); sel = i; dimPanel(); }
  }
  drag.mx = mx; drag.my = my; draw();
});
cv.addEventListener('pointerup', () => {
  if (drag && drag.type === 'bms') { if (s.bmsPos === 'plane' || onSide()) recompute(); else { stats(); persist(); } }
  if (drag && (drag.type === 'vertex' || drag.type === 'edge') && drag.moved) recompute();
  else if (drag && drag.type === 'edge') {
    if (drag.shiftKey && sel >= 0 && drag.e !== sel) $('eRef').value = drag.e; else sel = drag.e;
    $('dimMsg').textContent = ''; dimPanel(); draw();
  }
  drag = null;
});
cv.addEventListener('dblclick', e => {
  if (tool !== 'edit' || view === '3d' || view === 'stl') return;
  const [mx, my] = pos(e), i = poly.findIndex(p => Math.hypot(tf.X(p.x) - mx, tf.Y(p.y) - my) < 11);
  if (i >= 0) { if (poly.length > 3) removePoint(i); return; }
  const j = edgeAt(mx, my);
  if (j >= 0) insertPoint(j, { x: Math.round(tf.ix(mx)), y: Math.round(tf.iy(my)) });
});
cv.addEventListener('wheel', e => { e.preventDefault(); cam.z = Math.max(.2, Math.min(12, cam.z * Math.exp(-e.deltaY * .001))); draw(); }, { passive: false });
function finishDraw() {
  if (drawPts.length >= 3) { remember(); const b = Geom.bbox(drawPts); s.pts = ptsText(drawPts.map(p => ({ x: p.x - b.x0, y: p.y - b.y0 }))); s.shape = 'custom'; s.bmsX = null; s.cons = []; }
  drawPts = []; setTool('move'); cam = { z: 1, px: 0, py: 0 }; recompute();
}
addEventListener('gl-restored', () => { scene = null; draw(); });
addEventListener('keydown', e => { if (tool === 'ruler' && e.key === 'Escape') { ruler = []; draw(); } if (tool !== 'draw') return; if (e.key === 'Enter') finishDraw(); if (e.key === 'Escape') { drawPts = []; setTool('move'); } });

function setTool(t) {
  tool = t; drawPts = []; ruler = [];
  document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  $('paintBox').hidden = t !== 'paint';
  $('drawBox').hidden = t !== 'draw';
  sel = -1; hover = null; if (L) { poly = outline(); dimPanel(); }
  // при рисовании с нуля показываем поле с запасом
  if (t === 'draw') { cam = { z: .75, px: 0, py: 0 }; if (view !== 'top') setView('top'); }
  if (t === 'ruler') cv.style.cursor = 'crosshair'; else cv.style.cursor = '';
  draw();
}
function setView(v) {
  view = v; cam = { z: 1, px: 0, py: 0 };
  document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  $('tools').hidden = v === '3d' || v === 'stl';
  dimPanel();
  draw();
}
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => setView(b.dataset.view));
document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
$('auto').onclick = () => { manual = null; recompute(); };
$('brot').onclick = () => { s.bang = (s.bang + 90) % 360; recompute(); };
for (const k in s) {
  const el = $(k); if (!el || k === 'cons') continue;
  el.addEventListener('input', () => {
    if (el.type === 'checkbox') s[k] = el.checked;
    else if (el.type === 'number') { if (el.value === '') return; s[k] = +el.value; }
    else s[k] = el.value;
    if (k === 'preset' && PRESETS[s.preset]) [s.d, s.len, s.ah, s.imax, s.mass] = PRESETS[s.preset];
    if (k === 'preset' && PRESETS[s.preset]) { s.hx = s.hy = Math.round((s.d + 1.4) * 10) / 10; }
    if (k === 'd' || k === 'len') s.preset = 'custom';
    if (['shape', 'cw', 'ch', 'tb', 'th', 'ta'].includes(k)) s.bmsX = null;
    if (['shape', 'pts'].includes(k)) { s.cons = []; sel = -1; }
    if (k === 'bmsPos') { s.bmsX = null; s.bang = 0; }
    if (k === 'strip') { stats(); draw(); persist(); return; }
    later();
  });
}

/* ---------- файлы ---------- */
function download(name, data, type = 'application/octet-stream') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const base = () => `${s.S}S${s.P}P_${s.preset === 'custom' ? s.d : s.preset}`;
const say = t => $('msg').textContent = t;
function ready() { if (!holderCells().length) { say('Нет ни одной банки в сборке.'); return false; } return true; }
$('xb').onclick = () => { if (!ready()) return; const M = getMesh(); download(base() + '_holder_bottom.stl', Geom.stl(M.tri)); say(M.parts > 1 ? `Внимание: холдер состоит из ${M.parts} несвязанных кусков.` : 'STL готов.'); };
$('xt').onclick = () => { if (!ready()) return; download(base() + '_holder_top.stl', Geom.stl(getMesh().tri, true)); say('STL готов. Печатайте бортиком вниз, при сборке переверните.'); };
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function zip(files) {
  const enc = new TextEncoder(), out = [], dir = []; let off = 0;
  const u16 = v => [v & 255, v >> 8 & 255], u32 = v => [...u16(v & 65535), ...u16(v >>> 16)];
  for (const [name, data] of files) {
    let c = ~0; for (let i = 0; i < data.length; i++) c = CRC[(c ^ data[i]) & 255] ^ (c >>> 8); c = ~c >>> 0;
    const n = enc.encode(name), meta = [...u16(0), ...u16(0), ...u32(0), ...u32(c), ...u32(data.length), ...u32(data.length), ...u16(n.length), ...u16(0)];
    out.push(new Uint8Array([80, 75, 3, 4, 20, 0, ...meta]), n, data);
    dir.push(new Uint8Array([80, 75, 1, 2, 20, 0, 20, 0, ...meta, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(off)]), n);
    off += 30 + n.length + data.length;
  }
  const size = dir.reduce((t, a) => t + a.length, 0);
  return new Blob([...out, ...dir, new Uint8Array([80, 75, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(size), ...u32(off), 0, 0])]);
}
$('xz').onclick = () => {
  if (!ready()) return;
  const cells = holderCells(), parts = Geom.tiles(cells, L.m, s.bx, s.by), files = [];
  let over = false;
  parts.forEach((ids, i) => {
    const M = Geom.holderMesh(cells, s, ids), b = Geom.bbox(M.tri.flat().map(p => ({ x: p[0], y: p[1] })));
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    if (!((w <= s.bx && h <= s.by) || (w <= s.by && h <= s.bx))) over = true;
    files.push([`bottom_part${i + 1}.stl`, Geom.stl(M.tri)], [`top_part${i + 1}.stl`, Geom.stl(M.tri, true)]);
  });
  download(base() + '_holder_parts.zip', zip(files));
  say(`Частей: ${parts.length}.` + (over ? ' Некоторые всё ещё больше стола — проверьте в слайсере.' : ' Стыки склеиваются: общая стенка поделена пополам.'));
};

/* PDF из картинок страниц A4 (так без проблем с кириллицей) */
function pdf(pages) {
  const enc = new TextEncoder(), chunks = [], offs = []; let len = 0;
  const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); len += b.length; };
  const obj = (n, dict, stream) => { offs[n] = len; put(`${n} 0 obj\n${dict}\n`); if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); } put('endobj\n'); };
  put('%PDF-1.4\n');
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
  pages.forEach((cnv, i) => {
    const n = 3 + i * 3, jpg = Uint8Array.from(atob(cnv.toDataURL('image/jpeg', .92).split(',')[1]), c => c.charCodeAt(0));
    const body = enc.encode('q 595.276 0 0 841.89 0 0 cm /I Do Q');
    obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.276 841.89]/Resources<</XObject<</I ${n + 2} 0 R>>>>/Contents ${n + 1} 0 R>>`);
    obj(n + 1, `<</Length ${body.length}>>`, body);
    obj(n + 2, `<</Type/XObject/Subtype/Image/Width ${cnv.width}/Height ${cnv.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>`, jpg);
  });
  const xref = len, count = 3 + pages.length * 3;
  put(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let i = 1; i < count; i++) put(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
  put(`trailer\n<</Size ${count}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks, { type: 'application/pdf' });
}
function page() {
  const c = document.createElement('canvas'), K = 8; // пикселей на мм
  c.width = 210 * K; c.height = 297 * K;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  const text = (t, x, y, sz = 4, bold) => { g.fillStyle = '#111'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = `${bold ? 'bold ' : ''}${sz * K}px sans-serif`; g.fillText(t, x * K, y * K); };
  return { c, g, K, text };
}
function drawBox(p, y, h, face) {
  const t = fitTransform(190 * p.K, h * p.K, 4 * p.K, face === 'bot');
  p.g.save(); p.g.translate(10 * p.K, y * p.K); drawPack(p.g, t, face, { light: true }); p.g.restore();
}
$('xp').onclick = () => {
  if (!ready()) return;
  const pages = [];
  let p = page();
  p.text(`Батарея ${s.S}S${s.P}P`, 10, 15, 7, true);
  const rows = [...$('stats').rows].map(r => r.cells[0].textContent + ': ' + r.cells[1].textContent);
  rows.forEach((t, i) => p.text(t, 10, 25 + i * 6));
  let y = 25 + rows.length * 6 + 3;
  for (const w of $('warn').children) {
    let line = '';
    for (const word of w.textContent.split(' ')) { if ((line + word).length > 95) { p.text(line, 10, y, 3.4); y += 4.5; line = ''; } line += word + ' '; }
    p.text(line, 10, y, 3.4); y += 5.5;
  }
  if (y < 190) drawBox(p, y, 285 - y, 'top');
  pages.push(p.c);
  p = page();
  p.text('Верхняя сторона: лента и полярность', 10, 12, 5, true); drawBox(p, 15, 130, 'top');
  p.text('Нижняя сторона (вид снизу)', 10, 155, 5, true); drawBox(p, 158, 130, 'bot');
  pages.push(p.c);
  p = page();
  p.text('Порядок соединения и балансировочные провода', 10, 15, 5, true);
  for (let i = 0; i <= s.S && i < 80; i++) {
    const where = i === 0 ? 'B0 (B−): минус группы 1, сверху' : i === s.S ? `B${i} (B+): плюс группы ${i}, ${i % 2 ? 'снизу' : 'сверху'}`
      : `B${i}: стык групп ${i} и ${i + 1}, ${i % 2 ? 'снизу' : 'сверху'}, ≈${fmt(i * s.vnom, 1)} В от B0`;
    p.text(where, 10 + (i > 40 ? 100 : 0), 25 + (i % 41) * 6, 3.4);
  }
  pages.push(p.c);
  // шаблон 1:1
  const bb = Geom.bbox(poly), W = 190, H = 265;
  const nx = Math.ceil((bb.x1 - bb.x0 + 2) / W), ny = Math.ceil((bb.y1 - bb.y0 + 2) / H);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = page(), K = q.K;
    const T = { k: K, X: x => (10 + 1 + x - bb.x0 - i * W) * K, Y: y => (18 + 1 + bb.y1 - y - j * H) * K };
    q.g.save(); q.g.beginPath(); q.g.rect(10 * K, 18 * K, W * K, H * K); q.g.clip(); drawPack(q.g, T, 'top', { light: true, template: true }); q.g.restore();
    q.g.strokeStyle = '#999'; q.g.setLineDash([8, 8]); q.g.strokeRect(10 * K, 18 * K, W * K, H * K); q.g.setLineDash([]);
    q.text(`Шаблон 1:1, лист ${i + 1}×${j + 1} из ${nx}×${ny}. Печатать в масштабе 100%.`, 10, 8, 3.5);
    q.g.fillStyle = '#000'; q.g.fillRect(10 * K, 12 * K, 100 * K, .5 * K); q.g.fillRect(10 * K, 10 * K, .5 * K, 4 * K); q.g.fillRect(110 * K, 10 * K, .5 * K, 4 * K);
    q.text('контрольный отрезок 100 мм', 114, 13.5, 3);
    pages.push(q.c);
  }
  download(base() + '.pdf', pdf(pages));
  say(`PDF готов, страниц: ${pages.length}.`);
};
$('save').onclick = () => download(base() + '.json', JSON.stringify({ s, manual }, null, 1), 'application/json');
$('open').onclick = () => $('file').click();
$('file').onchange = async e => {
  try { const j = JSON.parse(await e.target.files[0].text()); const n = { ...DEF }; for (const k in DEF) if (k in j.s && (DEF[k] === null || typeof j.s[k] === typeof DEF[k])) n[k] = j.s[k]; if (!Array.isArray(n.cons)) n.cons = []; n.cons = n.cons.filter(c => c && ['h', 'v', 'len', 'ang', 'rel'].includes(c.t) && Number.isInteger(c.e)).map(c => ({ t: c.t, e: c.e, ...(c.f !== undefined ? { f: +c.f } : {}), ...(c.val !== undefined ? { val: +c.val } : {}) })); Object.assign(s, n); manual = j.manual || null; recompute(); say('Проект открыт.'); }
  catch (err) { say('Не удалось прочитать файл проекта.'); }
  e.target.value = '';
};
new ResizeObserver(() => draw()).observe($('wrap'));
recompute();
})();
