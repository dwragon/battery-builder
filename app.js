(() => {
const $ = id => document.getElementById(id);
const PRESETS = { '18650': [18.5, 65.2, 3, 15, 47], '21700': [21.2, 70.5, 5, 15, 70], '26650': [26.5, 65.5, 5, 20, 95], '32700': [32.3, 70.5, 6, 18, 145], '4680': [46.2, 80.5, 25, 50, 355] };
const DEF = { preset: '21700', d: 21.2, len: 70.5, S: 20, P: 4, ah: 5, imax: 15, mass: 70, vnom: 3.6, vmax: 4.2, load: 60,
  shape: 'rect', cw: 300, ch: 200, tb: 450, th: 300, ta: 380, pts: '0 0\n420 0\n420 120\n260 260\n0 180', depth: 95, clear: 3,
  pack: 'hex', layout: 'smart', allowSplit: false, hx: 22.6, hy: 22.6, wall: 1, gap: 0, autoAngle: true, fit: 0.15, h: 8, lip: 1.5, lipH: 1, bx: 220, by: 220,
  c_profile: 'hailong', c_taper: 1.4, c_tilt: 22, c_tiltAxis: 'x', c_cutFit: 0.3, c_marks: true,
  c_wall: 2.4, c_floorT: 2.4, c_lidT: 2.4, c_corner: 10, c_fillet: 2.4, c_inflate: 0, c_split: 0.82, c_joint: 'lap', c_lip: 6, c_jClr: 0.2, c_screws: true, c_screwD: 3, c_boss: 8, c_screwStep: 0, c_bedOn: true, c_jLap: 8, c_autoDepth: true, c_explode: false, c_section: false, c_cuts: '', c_ears: '',
  bmsPos: 'top', bl: 150, bw: 70, bt: 15, bang: 0, bmsX: null, bmsY: null, bmsNeg: 'left', leadMinus: null, leadCm: null, leadBal: null, balSlack: 25, balWires: true, bmsIns: 1.5, bmsStand: 5, c_bmsMount: true, contactsToBms: false, stripT: 0.3, strip: 'all',
  busW: 8, busPad: 10, busHole: 0, busShow: false,
  sim_I: 50, sim_mat: 'Ni', sim_t: 0.15, sim_tcu: 0.15, sim_rint: 15, sim_rw: 0.3, sim_hc: 15, sim_gcell: 0.15, sim_dtc: 0, sim_pitch: 1, sim_ov: 'none', sim_ct: '0.1 0.15 0.2 0.3', sim_cw: '6 8 10 12', cons: [] };
let s = { ...DEF }, manual = null;
try { const j = JSON.parse(localStorage.getItem('bpack')); if (j) { s = { ...DEF, ...j.s }; manual = j.manual || null; } } catch (e) {}
let view = 'top', tool = 'move', poly = [], keep = null, L = null, group = [], nb = [], ev = null, drawPts = [], mesh = null;
let sel = -1, hover = null, busy = 0, leadTool = null, bmsPlacedFor = null, bmsManual = false;
let skipPlace = false; // следующий recompute не переставляет плату к минусу
if (!Array.isArray(s.cons)) s.cons = [];
let cam = { z: 1, px: 0, py: 0 }, rot = { a: -0.6, b: 0.9 }, tf = null;
const cv = $('cv'), ctx = cv.getContext('2d');
const gl3d = window.GL3D($('gl'));
let scene = null, ruler = [], frame = 0;
const col = (g, l = 55) => g < 0 ? '#59626b' : `hsl(${(g * 137.5) % 360} 65% ${l}%)`;
const fmt = (x, n = 0) => { const v = x.toFixed(n); return I18N.lang === 'ru' ? v.replace('.', ',') : v; };
/* короткая запись в журнал: он же уходит в отчёт на GitHub */
const LOG = (tag, msg) => { try { if (window.DIAG) window.DIAG.log(tag, msg); } catch (e) {} };

/* Готовые типоразмеры вырезов: [название, форма, ширина, высота].
   Размеры типовые, по паспорту разъёма; зазор на посадку добавляет «Зазор в вырезах». */
const CUT_KINDS = {
  gland7: [t('кабель PG7, Ø12,5'), 'round', 12.5],
  gland9: [t('кабель PG9, Ø15,2'), 'round', 15.2],
  gland11: [t('кабель PG11, Ø18,6'), 'round', 18.6],
  xt60: ['XT60', 'rect', 16.4, 8.4],
  xt90: ['XT90', 'rect', 20.4, 10.4],
  anderson: ['Anderson 50A', 'rect', 36, 12.6],
  dc5521: ['DC 5,5×2,1', 'round', 8.2],
  dc4017: ['DC 4,0×1,7', 'round', 6.2],
  usba: ['USB-A', 'rect', 13.5, 6],
  usbc: ['USB-C', 'rect', 9.2, 3.6],
  switch12: [t('кнопка Ø12'), 'round', 12.2],
  switch16: [t('кнопка Ø16'), 'round', 16.2],
  switch19: [t('кнопка Ø19'), 'round', 19.2],
  lock16: [t('личинка замка Ø16'), 'round', 16.2],
  lock19: [t('личинка замка Ø19'), 'round', 19.2],
  keylock: [t('ключ-замок 12×16'), 'rect', 12, 16],
  xlr: ['XLR Ø24', 'round', 24.2],
  display: [t('дисплей 60×25'), 'rect', 60, 25],
};

/* ---------- состояние ---------- */
function parsePts(t) {
  return t.split('\n').map(l => l.trim().replace(/,/g, '.').split(/[\s;]+/).map(Number)).filter(a => a.length >= 2 && a.every(Number.isFinite)).map(a => ({ x: a[0], y: a[1] }));
}
const ptsText = p => p.map(q => `${Math.round(q.x * 100) / 100} ${Math.round(q.y * 100) / 100}`).join('\n');
const bmsOn = () => s.bmsPos !== 'none';
const onCells = () => s.bmsPos === 'top' || s.bmsPos === 'bottom';
const onSide = () => s.bmsPos === 'side';
const foot = () => [s.bl, onSide() ? s.bt : s.bw];
/* центр платы BMS в координатах контура */
function bmsCenter() {
  if (!bmsOn() || s.bmsX == null) return null;
  return { x: s.bmsX + s.bl / 2, y: s.bmsY + foot()[1] / 2 };
}
/* точка на краю платы: left/right/top/bottom в осях самой платы (до поворота bang) */
function bmsPad(edge) {
  if (!bmsOn() || s.bmsX == null) return null;
  const fl = s.bl, fw = foot()[1], a = s.bang * Math.PI / 180;
  const cx = s.bmsX + fl / 2, cy = s.bmsY + fw / 2;
  let lx = 0, ly = 0;
  if (edge === 'left') lx = -fl / 2;
  else if (edge === 'right') lx = fl / 2;
  else if (edge === 'top') ly = fw / 2;
  else ly = -fw / 2;
  return { x: cx + lx * Math.cos(a) - ly * Math.sin(a), y: cy + lx * Math.sin(a) + ly * Math.cos(a) };
}
const padOpposite = e => e === 'left' ? 'right' : e === 'right' ? 'left' : e === 'top' ? 'bottom' : 'top';
/* метки B−, C−, балансировка хранятся в осях платы и едут вместе с ней; без платы — в мировых */
function leadW(key) {
  const p = s[key]; if (!p) return null;
  if (p.lx == null) { if (!bmsCenter()) return p; setLead(key, p); return leadW(key); }
  const c = bmsCenter(); if (!c) return null;
  const a = s.bang * Math.PI / 180;
  return { x: c.x + p.lx * Math.cos(a) - p.ly * Math.sin(a), y: c.y + p.lx * Math.sin(a) + p.ly * Math.cos(a), z: p.z };
}
function setLead(key, w) {
  const c = bmsCenter(), z = w.z != null ? Math.max(-s.len / 2 - s.bt - 6, Math.min(s.len / 2 + s.bt + 6, w.z)) : undefined;
  if (!c) { s[key] = { x: w.x, y: w.y, z }; return; }
  const a = -s.bang * Math.PI / 180, dx = w.x - c.x, dy = w.y - c.y;
  s[key] = { lx: dx * Math.cos(a) - dy * Math.sin(a), ly: dx * Math.sin(a) + dy * Math.cos(a), z };
}
const LEAD_INFO = { leadMinus: ['B−', '#e0554b', '#c0392b'], leadCm: ['C−', '#e0a13a', '#b9770e'], leadBal: [t('БАЛ'), '#4caf6d', '#2c7a4b'] };
/* где у платы B−/C− (минус) и B+/C+ (плюс); клик по 3D важнее выбора стороны */
function bmsPads() {
  const neg = bmsPad(s.bmsNeg || 'left'), pl = bmsPad(padOpposite(s.bmsNeg || 'left'));
  const minus = leadW('leadMinus') || neg, plus = pl || minus;
  if (!minus && !plus) return null;
  return { minus: minus || plus, plus: plus || minus };
}
/* выводы к BMS включены и есть куда их вести */
function leadToBms() { return (s.contactsToBms || !!s.leadMinus) && !!bmsPads(); }
/* Поставить плату так, чтобы её минусовые площадки были у минуса сборки
   (группа 1), а плюсовые — у плюса (группа S). Перебираем поворот и положение. */
function placeBmsToMinus() {
  if (!bmsOn() || !L || !group.length) return false;
  const cen = g => {
    let n = 0, x = 0, y = 0;
    group.forEach((v, i) => { if (v === g) { n++; x += L.cells[i].x; y += L.cells[i].y; } });
    return n ? { x: x / n, y: y / n } : null;
  };
  const pm = cen(0), pp = cen(s.S - 1);
  if (!pm || !pp) return false;
  const bb = Geom.bbox(outline());
  const fl = s.bl, fw = foot()[1];
  const ox = s.bmsX, oy = s.bmsY, oa = s.bang;
  let best = null;
  for (const ang of [0, 90, 180, 270]) {
    s.bang = ang;
    for (let y = bb.y0 + s.clear; y + fw <= bb.y1; y += 10) {
      for (let x = bb.x0 + s.clear; x + fl <= bb.x1; x += 10) {
        if (!bmsInside(x, y)) continue;
        s.bmsX = x; s.bmsY = y;
        // плата «в плоскости» и «сбоку» стоит рядом с банками, а не на них
        if ((s.bmsPos === 'plane' || onSide()) && group.some((v, i) => v >= 0 && underBms(L.cells[i]))) continue;
        const mn = leadW('leadMinus') || bmsPad(s.bmsNeg), pl = bmsPad(padOpposite(s.bmsNeg));
        // минус чуть важнее, но плюс тоже должен быть рядом: плата садится между концами цепочки
        const d = 1.5 * Math.hypot(mn.x - pm.x, mn.y - pm.y) + Math.hypot(pl.x - pp.x, pl.y - pp.y);
        if (!best || d < best.d) best = { d, x, y, ang };
      }
    }
  }
  s.bmsX = ox; s.bmsY = oy; s.bang = oa;
  if (!best) return false;
  s.bmsX = best.x; s.bmsY = best.y; s.bang = best.ang;
  return true;
}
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
  $('bmsOnCells').hidden = !onCells();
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
/* начальная раскладка групп для набора мест Lx (то же, что делает recompute) */
function groupsFor(Lx) {
  return s.layout === 'factory' ? Geom.factoryGroups(Lx.cells, Lx.m, s.pack, s.S, s.P)
    : Geom.autoGroups(Lx.cells, Lx.m, s.pack, s.S, s.P, { bms: leadToBms() ? bmsPads() : null });
}
function recompute() {
  busy++; stopPool(); $('smart').disabled = false; $('smart').textContent = t('Умная расстановка');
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
  const baseGroups = () => groupsFor(L);
  LOG(t('раскладка'), t`${s.S}S${s.P}P · ${s.shape} ${s.pack} · ячеек ${L.cells.length} · ${s.layout}`);
  if (onSide()) {
    const assigned = () => manual && manual.group.length === L.cells.length ? manual.group : baseGroups();
    group = assigned();
    if (snapNeeded) { const u = usedCells(), b = Geom.bbox(u.length ? u : poly); snapSide((b.x0 + b.x1) / 2, b.y0 - L.m.ro - s.bt); }
    if (L.cells.some((c, i) => group[i] >= 0 && underBms(c))) {
      keep = { x: s.bmsX, y: s.bmsY, w: s.bl, h: s.bt, a: s.bang };
      L = Geom.layout(s, poly, keep);
    }
  }
  nb = Geom.neighbours(L.cells, L.m, s.pack);
  const sig = L.cells.map(c => c.x.toFixed(0) + ':' + c.y.toFixed(0)).join('|') + '/' + s.S + '/' + s.P + '/' + s.layout;
  if (manual && manual.sig === sig) group = manual.group.slice();
  else { manual = null; group = orientGroups(baseGroups()); }
  L.sig = sig;
  // плата к минусу сборки: переставляем при смене раскладки (если не таскали руками)
  if (s.contactsToBms && bmsOn() && !bmsManual && bmsPlacedFor !== sig) {
    if (skipPlace) skipPlace = false; // второй проход после переноса платы: сама плата уже стоит
    else {
      const was = [s.bmsX, s.bmsY, s.bang].join();
      if (placeBmsToMinus()) {
        // плата «в плоскости» и «сбоку» вырезает место в решётке — при переносе
        // раскладку надо построить заново, иначе под платой останутся банки
        if ((s.bmsPos === 'plane' || onSide()) && [s.bmsX, s.bmsY, s.bang].join() !== was) { skipPlace = true; recompute(); return; }
        nb = Geom.neighbours(L.cells, L.m, s.pack);
      }
    }
    bmsPlacedFor = sig;
  }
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
  // банка + бортики холдера + лента с двух торцов
  let t = s.len + 2 * lipAdd + 2 * (s.stripT || 0);
  if (onCells()) {
    // плата над лентой: изоляция + стойки (если стоек нет, изоляция лежит прямо под платой)
    const gap = s.bmsStand > 0 ? s.bmsStand : (s.bmsIns || 0);
    t += gap + s.bt;
  } else if (onSide()) t = Math.max(t, s.bw + (s.bmsIns || 0));
  else if (s.bmsPos === 'plane') t = Math.max(t, s.bt);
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
  if (L.tooBig) add(t('Слишком большой корпус для такой мелкой решётки.'), 'e');
  if (caseRes) caseRes.warnings.forEach(w => add(t('Корпус: ') + w));
  if (have < need) add(t`Не помещается: нужно ${need}, мест ${have}. Не хватает ${need - have}.`, 'e');
  else add(t`Помещается: ${need} банок, свободных мест ${have - need}.`, 'ok');
  if (s.bmsPos !== 'none' && !bmsInside(s.bmsX, s.bmsY)) add(t('BMS выходит за контур корпуса: передвиньте или поверните её.'), 'e');
  if (onCells()) {
    const gap = s.bmsStand > 0 ? s.bmsStand : (s.bmsIns || 0);
    add(t`BMS лежит на торцах банок: под платой изоляционный лист ${fmt(s.bmsIns, 1)} мм, между ним и платой ${fmt(gap, 1)} мм. ` +
      (s.c_bmsMount ? t('Стойки М3 напечатаются в корпусе.') : t('Стойки в корпусе выключены — плату крепите отдельно.')));
    if ((s.bmsIns || 0) > gap + 0.01) add(t`Изоляция ${fmt(s.bmsIns, 1)} мм толще зазора под платой ${fmt(gap, 1)} мм: плата ляжет на изоляцию с натягом.`, 'e');
  }
  if (onSide()) {
    add(t('BMS прижата к боковинам банок: проложите сплошной электрокартон или тонкий текстолит. Ножки на плате могут проткнуть термоусадку, а под ней минус банки.'));
    if (s.bw > s.len) add(t`Плата шириной ${s.bw} мм выступает за длину банки ${s.len} мм.`);
    if (L.cells.some((c, i) => group[i] >= 0 && underBms(c))) add(t('BMS пересекается с банками: передвиньте плату.'), 'e');
  }
  const d = dims();
  if (d && d.t > s.depth) add(t`Не хватает глубины: сборке нужно ≈${fmt(d.t, 1)} мм, есть ${s.depth}.`, 'e');
  if (have >= need) {
    const list = a => a.map(g => g + 1).join(', ');
    if (ev.wrong.length) add(t`В группах не ${s.P} банок: ${list(ev.wrong)}.`, 'e');
    if (ev.broken.length) add(s.allowSplit
      ? t`Группы разорваны (банки не соседние): ${list(ev.broken)}. Разрывы разрешены галочкой.`
      : t`Группы разорваны (банки не соседние): ${list(ev.broken)}. Включите «Разрывать группы» в «Компоновке» или нажмите «Умная расстановка».`, 'e');
    const no = ev.links.map((n, i) => n ? -1 : i).filter(i => i >= 0);
    if (no.length) add(t`Нет прямого контакта между группами: ${no.map(i => (i + 1) + '→' + (i + 2)).join(', ')}. Нужна перемычка проводом.`, 'e');
    const weak = ev.links.map((n, i) => n && n < Math.ceil(s.P / 2) ? i : -1).filter(i => i >= 0);
    if (weak.length) add(t`Слабый переход (контактов меньше ${Math.ceil(s.P / 2)}), усильте ленту: ${weak.map(i => (i + 1) + '→' + (i + 2)).join(', ')}.`, 'e');
    if (!weak.length && !no.length) add(t`Серия: каждый переход ${Math.min(...ev.links)}–${Math.max(...ev.links)} контактов из ${s.P} возможных.`, 'ok');
    {
      const parMax = Math.floor(need * (s.P - 1) / 2);
      const note = s.pack === 'hex'
        ? (s.P >= 4 ? t(' «Каждая с каждой» при 4P+ в сотах невозможна геометрически — банки уложены максимально плотно.') : '')
        : (s.P >= 3 ? t(' В сетке «каждая с каждой» при 3P+ невозможна — банки уложены в плотный блок.') : '');
      add(t`Параллельные контакты: ${ev.parEdges} из ${parMax}, минимум ${ev.parMin} из ${s.P - 1} соседей у банки.${note}`);
    }
    if (ev.maxStep > 1) add(t`Между соседними банками до ${fmt((ev.maxStep + 1) * s.vmax)} В. Обязательны изоляционные прокладки под лентой и между рядами.`);
  }
  const ic = s.load / s.P;
  if (ic > s.imax) add(t`Ток на банку ${fmt(ic, 1)} А выше допустимых ${s.imax} А.`, 'e');
  if (s.pack === 'holder' && Math.min(s.hx, s.hy) < s.d + 2 * s.fit + s.wall) add(t('Модуль холдера мал для такой банки и стенки: кольца пересекают соседние места.'), 'e');
  if (s.wall < 0.8) add(t('Стенка тоньше 0,8 мм: при сопле 0,4 мм это один проход, деталь будет хрупкой.'));
  if (L.m.px - s.d < 1) add(t`Между банками всего ${fmt(L.m.px - s.d, 2)} мм. При повреждении термоусадки корпуса банок (это минус) могут замкнуться.`);
  // выводы: либо B− и B+ рядом, либо оба у платы BMS
  const bbD = bbDistance();
  const leads = leadToBms() ? leadLengths() : null;
  if (have >= need && leads) {
    if (leads.minus > L.m.px * 2.5) add(t`Минус сборки далеко от B−/C− (${fmt(leads.minus)} мм): нажмите «Поставить плату к минусу» или смените сторону B−/C−.`);
    else if (leads.plus > L.m.px * 6) add(t`Минус у платы (${fmt(leads.minus)} мм), зато плюс идёт через сборку (${fmt(leads.plus)} мм).`);
    else add(t`Выводы короткие: B− ${fmt(leads.minus)} мм, B+ ${fmt(leads.plus)} мм.`, 'ok');
  } else if (bbD != null && have >= need) {
    if (bbD > L.m.px * 2.5) add(t`B− и B+ разнесены на ≈${fmt(bbD)} мм — силовой провод пойдёт через всю сборку. Развёрните раскладку или переставьте группы вручную.`);
    else add(t`B− и B+ рядом (≈${fmt(bbD)} мм) — силовой провод короткий.`, 'ok');
  }
  if (have >= need && s.leadBal) { const ws = wireSummary(); if (ws) add(t`Балансировочные провода: самый длинный B${ws.max.i} — ${fmt(ws.max.total)} мм (с запасом ${fmt(+s.balSlack || 0)}), всего ${fmt(ws.sum / 1000, 2)} м на ${ws.w.length} жил.`, 'ok'); }
  $('warn').innerHTML = W.join('');
  const pieces = stripPiecesCount();
  const rows = [
    [t('Конфигурация'), t`${s.S}S${s.P}P, ${need} шт.`],
    [t('Напряжение ном. / макс.'), t`${fmt(s.S * s.vnom, 1)} / ${fmt(s.S * s.vmax, 1)} В`],
    [t('Ёмкость'), t`${fmt(s.P * s.ah, 1)} Ач`],
    [t('Энергия'), t`${fmt(s.S * s.vnom * s.P * s.ah)} Вт·ч`],
    [t('Ток на банку'), t`${fmt(ic, 1)} А`],
    [t('Масса банок'), t`${fmt(need * s.mass / 1000, 1)} кг`],
    [t('Габарит сборки'), d ? t`${fmt(d.w)} × ${fmt(d.h)} мм` : '—'],
    [t('Толщина сборки'), d ? t`≈${fmt(d.t, 1)} мм` : '—'],
    [t('Шаг банок'), s.pack === 'holder' ? t`${s.hx} × ${s.hy} мм` : t`${fmt(L.m.px, 2)} мм`],
    [t('Лента (обе стороны)'), t`≈${fmt(stripLength() / 1000, 2)} м, ${pieces} кусков`],
    ['B− / B+', t`гр. 1 сверху / гр. ${s.S} ${s.S % 2 ? t('снизу') : t('сверху')}` + (bbD != null ? t`, ≈${fmt(bbD)} мм` : '')],
    ...(leads ? [[t('Выводы до BMS'), t`B− ${fmt(leads.minus)} мм · B+ ${fmt(leads.plus)} мм`]] : []),
  ];
  $('stats').innerHTML = rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('');
}

/* расстояние между центрами B− (группа 1) и B+ (группа S) */
function bbDistance() {
  const cen = g => {
    let n = 0, x = 0, y = 0;
    group.forEach((v, i) => { if (v === g) { n++; x += L.cells[i].x; y += L.cells[i].y; } });
    return n ? { x: x / n, y: y / n } : null;
  };
  const a = cen(0), b = cen(s.S - 1);
  return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null;
}
/* сколько отдельных кусков ленты (по обеим сторонам) */
function stripPiecesCount() {
  let n = 0;
  for (const bottom of [false, true]) n += Geom.stripPieces(L.cells, nb, group, bottom, s.strip).length;
  return n;
}
/* длины выводов от крайних групп до площадок B− и B+ на плате */
function leadLengths() {
  const pads = bmsPads();
  if (!pads) return null;
  const cen = g => {
    let n = 0, x = 0, y = 0;
    group.forEach((v, i) => { if (v === g) { n++; x += L.cells[i].x; y += L.cells[i].y; } });
    return n ? { x: x / n, y: y / n } : null;
  };
  const a = cen(0), b = cen(s.S - 1);
  return a && b ? { minus: Math.hypot(a.x - pads.minus.x, a.y - pads.minus.y), plus: Math.hypot(b.x - pads.plus.x, b.y - pads.plus.y) } : null;
}

/* Балансировочные провода: от отвода B0…BS до разъёма. Координаты — в системе сборки (z от −len/2 до +len/2). */
const caseOff = () => caseRes && caseRes.info ? caseRes.info.tb + (caseRes.depth || s.depth) / 2 : 0;
function leadZ(p) { return p && p.z != null ? p.z : s.len / 2 + 5; }
function nearestOnOutline(x, y) {
  let best = null, acc = 0;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, el = Math.sqrt(l2);
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)), px = a.x + t * dx, py = a.y + t * dy, d = Math.hypot(x - px, y - py);
    if (!best || d < best.d) best = { d, x: px, y: py, s: acc + t * el };
    acc += el;
  });
  best.P = acc;
  return best;
}
/* точки контура от s0 до s1 в направлении dir (+1/−1), с вершинами многоугольника */
function arcPoints(s0, s1, dir) {
  const n = poly.length, cum = [0];
  for (let i = 0; i < n; i++) cum.push(cum[i] + Math.hypot(poly[(i + 1) % n].x - poly[i].x, poly[(i + 1) % n].y - poly[i].y));
  const P = cum[n], at = q => { q = ((q % P) + P) % P; let k = 0; while (k < n - 1 && cum[k + 1] <= q) k++; const l = cum[k + 1] - cum[k] || 1, t = (q - cum[k]) / l, a = poly[k], b = poly[(k + 1) % n]; return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t]; };
  const span = dir > 0 ? (((s1 - s0) % P) + P) % P : (((s0 - s1) % P) + P) % P, pts = [at(s0)];
  for (let k = 0; k < n; k++) {
    const rel = dir > 0 ? (((cum[k] - s0) % P) + P) % P : (((s0 - cum[k]) % P) + P) % P;
    if (rel > 1e-6 && rel < span - 1e-6) pts.push({ rel, p: [poly[k].x, poly[k].y] });
  }
  const mid = pts.slice(1).sort((u, v) => u.rel - v.rel).map(o => o.p);
  return [pts[0], ...mid, at(s1)];
}
function tapPoint(i) {
  const S = s.S, H = s.len / 2 + s.stripT / 2;
  const gi = i === 0 ? 0 : i - 1, gj = i === 0 ? 0 : i === S ? S - 1 : i;      // группы по обе стороны отвода (0-based)
  const ids = [], seen = new Set();
  const take = k => { if (!seen.has(k)) { seen.add(k); ids.push(k); } };
  if (i === 0 || i === S) { group.forEach((v, k) => { if (v === gi) take(k); }); }
  else group.forEach((v, k) => { if (v === gi && nb[k].some(j => group[j] === gj)) take(k); else if (v === gj && nb[k].some(j => group[j] === gi)) take(k); });
  if (!ids.length) group.forEach((v, k) => { if (v === gi || v === gj) take(k); });
  if (!ids.length) return null;
  const x = ids.reduce((t, k) => t + L.cells[k].x, 0) / ids.length, y = ids.reduce((t, k) => t + L.cells[k].y, 0) / ids.length;
  const bottom = i === 0 ? false : i === S ? !!(S % 2) : !!(i % 2);
  return [x, y, bottom ? -H : H];
}
/* шлейф: от разъёма две магистрали огибают сборку в разные стороны; каждая жила идёт по магистрали
   до своего отвода и уходит от контура под 90° к контакту. Контакт берёт ближайшую по контуру сторону. */
function balanceWires() {
  const c = leadW('leadBal');
  if (!c || !L || !group.length) return null;
  const C = [c.x, c.y, leadZ(c)], Ec = nearestOnOutline(C[0], C[1]), P = Ec.P, out = [];
  for (let i = 0; i <= s.S; i++) {
    const T = tapPoint(i); if (!T) continue;
    const Et = nearestOnOutline(T[0], T[1]);
    const fwd = (((Et.s - Ec.s) % P) + P) % P, dir = fwd <= P - fwd ? 1 : -1;
    const arc = arcPoints(Ec.s, Et.s, dir).map(p => [p[0], p[1], C[2]]);
    const path = [C, ...arc, [Et.x, Et.y, T[2]], T].filter((p, k, ar) => !k || Math.hypot(p[0] - ar[k - 1][0], p[1] - ar[k - 1][1], p[2] - ar[k - 1][2]) > 1e-6);
    let len = 0; for (let k = 1; k < path.length; k++) len += Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1], path[k][2] - path[k - 1][2]);
    out.push({ i, path, len, total: len + (+s.balSlack || 0), dir, branch: Et.d });
  }
  return out;
}
function wireSummary() {
  const w = balanceWires(); if (!w || !w.length) return null;
  const mx = w.reduce((m, x) => x.total > m.total ? x : m, w[0]);
  return { w, max: mx, sum: w.reduce((t, x) => t + x.total, 0) };
}

/* медные островки на 2D: те же контуры, что пойдут в PDF/SVG/DXF */
let busCacheKey = '', busCacheVal = null;
function busData() {
  const key = [s.busW, s.busPad, s.busHole, s.strip, L.sig, group.join('')].join('|');
  if (key !== busCacheKey) {
    busCacheVal = Geom.stripShapes(L.cells, nb, group, { width: s.busW, pad: s.busPad, hole: s.busHole, mode: s.strip });
    busCacheKey = key;
  }
  return busCacheVal;
}
function drawBuses(c, X, Y, bottom, opt) {
  const d = busData().find(x => x.bottom === bottom);
  if (!d) return;
  for (const p of d.pieces) for (const poly of p) {
    c.beginPath();
    poly.forEach((q, i) => i ? c.lineTo(X(q.x), Y(q.y)) : c.moveTo(X(q.x), Y(q.y)));
    c.closePath();
    c.fillStyle = opt.light ? 'rgba(184,115,51,.30)' : 'rgba(214,138,74,.34)';
    c.fill();
    c.strokeStyle = '#8a4a1f'; c.lineWidth = 1.2; c.stroke();
  }
}
/* ---------- 2D ---------- */
/* метка контакта на виде: точка + подпись */
function contactBadge(X, Y, p, text, bg) {
  ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 6, 0, 7); ctx.fillStyle = bg; ctx.fill();
  ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke();
  label(text, X(p.x), Y(p.y) - 16);
}
/* проводники B− и B+ от крайних групп к площадкам */
function drawLeads(c, X, Y) {
  const pads = bmsPads();
  if (!pads) return;
  const centroid = g => {
    let n = 0, x = 0, y = 0;
    group.forEach((v, i) => { if (v === g) { n++; x += L.cells[i].x; y += L.cells[i].y; } });
    return n ? { x: x / n, y: y / n } : null;
  };
  const one = (from, to, text, color) => {
    if (!from || !to) return;
    c.setLineDash([7, 5]); c.lineWidth = 3; c.strokeStyle = color;
    c.beginPath(); c.moveTo(X(from.x), Y(from.y)); c.lineTo(X(to.x), Y(to.y)); c.stroke();
    c.setLineDash([]);
    // точка на площадке платы
    c.beginPath(); c.arc(X(to.x), Y(to.y), 4, 0, 7); c.fillStyle = color; c.fill();
    const d = Math.hypot(from.x - to.x, from.y - to.y);
    label(t`${text} ${fmt(d)} мм`, (X(from.x) + X(to.x)) / 2, (Y(from.y) + Y(to.y)) / 2 - 14);
  };
  one(centroid(0), pads.minus, 'B−', '#c0392b');
  one(centroid(s.S - 1), pads.plus, 'B+', '#2c3e9b');
}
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
    // каждый кусок ленты — отдельным цветом, чтобы видеть цельные ленты, а не «забор»
    const PAL = ['#cfd5db', '#e0b98d', '#9ec9a6', '#a8b8dd', '#e2cf8b', '#c8a6cf', '#93cdc9', '#dcb0b0'];
    Geom.stripPieces(L.cells, nb, group, bottom, s.strip).forEach((edges, pi) => {
      const fill = opt.light ? PAL[pi % PAL.length] : PAL[pi % PAL.length];
      for (const [i, j] of edges) {
        const p = L.cells[i], q = L.cells[j];
        c.strokeStyle = '#4a5158'; c.lineWidth = s.d * k * .24 + 1.5;
        c.beginPath(); c.moveTo(X(p.x), Y(p.y)); c.lineTo(X(q.x), Y(q.y)); c.stroke();
        c.strokeStyle = fill; c.lineWidth = s.d * k * .24; c.stroke();
      }
    });
    if (s.busShow) drawBuses(c, X, Y, bottom, opt);
    if (!opt.light) drawSimOverlay(c, X, Y, bottom);
    if (leadToBms()) drawLeads(c, X, Y);
    for (const k in LEAD_INFO) { const w = leadW(k); if (w) contactBadge(X, Y, w, LEAD_INFO[k][0], LEAD_INFO[k][2]); }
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
/* камера 3D: та же математика, что в шейдере — по ней же считаем клики и метки */
function cam3d(w, h, center, size) {
  const k = Math.min(w, h) / size * cam.z, ca = Math.cos(rot.a), sa = Math.sin(rot.a), cb = Math.cos(rot.b), sb = Math.sin(rot.b);
  const pr = p => {
    const x = p[0] - center[0], y = p[1] - center[1], z = p[2] - center[2];
    const x1 = x * ca - y * sa, y1 = x * sa + y * ca;
    const y2 = y1 * cb + z * sb, z2 = -y1 * sb + z * cb;
    return [w / 2 + cam.px + x1 * k, h / 2 + cam.py - y2 * k, z2];
  };
  const inv = q => {                 // из камеры в мир
    const y1 = q[1] * cb - q[2] * sb, z1 = q[1] * sb + q[2] * cb;
    return [center[0] + q[0] * ca + y1 * sa, center[1] - q[0] * sa + y1 * ca, center[2] + z1];
  };
  return { k, pr, inv, dir: [sb * sa, sb * ca, -cb] };  // dir — от глаза в сцену
}
function render3d(w, h, F, W, center, size) {
  const C = cam3d(w, h, center, size), pr = C.pr, k = C.k;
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
  if (r.width < 40 || r.height < 40) return;
  if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, r.width, r.height);
  const solid = view === '3d' || view === 'stl' || view === 'case' || view === 'case';
  $('gl').hidden = !(solid && gl3d);
  const bb = Geom.bbox(poly), size = Math.hypot(bb.x1 - bb.x0, bb.y1 - bb.y0, s.depth) * 1.05;
  if (solid) {
    if (!scene || scene.view !== view) {
      if (view === 'case') scene = caseScene(bb);
      else if (view === '3d') { const { F, W } = faces3d(); scene = { view, F, W, center: [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2, 0], size }; }
      else {
        const cells = holderCells(); if (!cells.length) { if (gl3d) gl3d.setScene([], []); return; }
        const u = Geom.bbox(cells);
        scene = { view, F: getMesh().tri.map(t => ({ p: t, h: 32, sat: 75 })), W: [], center: [(u.x0 + u.x1) / 2, (u.y0 + u.y1) / 2, s.h / 2], size: Math.hypot(u.x1 - u.x0, u.y1 - u.y0) * 1.15 + 30 };
      }
      if (gl3d) gl3d.setScene(scene.F, scene.W);
    }
    if (gl3d) gl3d.draw(r.width, r.height, cam, rot, scene.center, scene.size);
    else render3d(r.width, r.height, scene.F, scene.W, scene.center, scene.size);
    if (view === 'case') overlay3d(r.width, r.height);
    if (view === '3d') overlayLeads3d(r.width, r.height);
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
        label(t`${fmt(Math.hypot(hover.x - p.x, hover.y - p.y), 0)} мм · ${fmt(Math.atan2(hover.y - p.y, hover.x - p.x) * 180 / Math.PI, 0)}°`, tf.X(hover.x), tf.Y(hover.y) - 16);
      }
    }
  }
  $('hint').textContent = view === 'case'
    ? (caseTool === 'view' ? t('Тяните мышью для вращения, колесо — масштаб, Shift+тянуть — сдвиг. Клик по метке В…/У… показывает её строку в списке.')
      : caseTool === 'bms' ? t('Клик по корпусу — поставить B−, C− или разъём балансировки (метки едут вместе с платой BMS); провода и длины считаются сразу.')
      : caseTool === 'cut' ? t('Клик по стенке или крышке — вырез из списка. Вращение — Shift+тянуть.')
      : t('Клик по стенке — ушко крепления. Вращение — Shift+тянуть.'))
    : view === '3d' || view === 'stl' ? t('Тяните мышью для вращения, колесо — масштаб, Shift+тянуть — сдвиг.')
    : tool === 'edit' ? t('Тяните стороны или точки. Клик по стороне выбирает её, Shift+клик — вторую (опорную); привязки сохраняются. Двойной клик по стороне добавляет точку, по точке — удаляет.')
    : tool === 'draw' ? t('Кликайте точки (углы 0/45/90° прилипают) или задайте длину и угол сверху. Клик по первой точке замыкает, Esc отменяет.')
    : tool === 'ruler' ? t('Кликните две точки. Прилипает к углам, центрам банок, сторонам и перпендикуляру. Esc сбрасывает.')
    : tool === 'paint' ? t('Клик по банке назначает ей номер группы из поля. 0 убирает банку из сборки.')
    : tool === 'bms' ? t('Кликните, где должен быть центр BMS, и при необходимости перетащите. Поворот и сторона — в разделе BMS слева.') : t('BMS можно перетаскивать. Пустое место — сдвиг вида, колесо — масштаб.') + (view === 'bot' ? t(' Вид снизу зеркальный, как если перевернуть сборку.') : '');
}

/* ---------- размеры и привязки ---------- */
function label(t, x, y) {
  ctx.font = '12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(t).width + 8; ctx.fillStyle = 'rgba(0,0,0,.8)'; ctx.fillRect(x - w / 2, y - 9, w, 18); ctx.fillStyle = '#fff'; ctx.fillText(t, x, y);
}
const edgeAngle = i => { const a = poly[i], b = poly[(i + 1) % poly.length]; return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI; };
const wrap90 = d => ((d + 90) % 180 + 180) % 180 - 90;
const conName = c => c.t === 'h' ? t`Сторона ${c.e + 1}: горизонтально` : c.t === 'v' ? t`Сторона ${c.e + 1}: вертикально`
  : c.t === 'len' ? t`Сторона ${c.e + 1}: длина ${c.val} мм` : c.t === 'ang' ? t`Сторона ${c.e + 1}: угол ${fmt(c.val, 1)}°`
  : Math.abs(c.val) < .01 ? `${c.e + 1} ∥ ${c.f + 1}` : Math.abs(Math.abs(c.val) - 90) < .01 ? `${c.e + 1} ⟂ ${c.f + 1}` : t`${c.e + 1} к ${c.f + 1}: ${fmt(Math.abs(c.val), 1)}°`;
function dimPanel() {
  $('dim').hidden = tool !== 'edit' || view === '3d' || view === 'stl' || view === 'case';
  if (sel >= poly.length) sel = -1;
  $('dimBody').hidden = sel < 0;
  $('dimTitle').textContent = sel < 0 ? t('Щёлкните по стороне') : t`Сторона ${sel + 1}`;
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
  $('dimMsg').textContent = ok ? '' : t('Противоречит другим привязкам — не применено. Удалите лишнюю из списка.');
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
  $('dimMsg').textContent = n ? t`Выровнено сторон: ${n}.` : t('Почти ровных сторон без привязки нет.');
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
    '\nonmessage=e=>{const m=e.data,o=self.Geom.optimizer(m.nb,m.S,m.P,m.start,m.seed,m.cost,{pos:m.pos,bms:m.bms});o.run(m.iters,m.t0,m.t1);postMessage({best:o.best(),score:o.score()})};';
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  return Array.from({ length: Math.max(1, Math.min(16, (navigator.hardwareConcurrency || 4) - 1)) }, () => new Worker(url));
}
const ask = (w, msg) => new Promise((ok, fail) => { w.onmessage = e => ok(e.data); w.onerror = fail; w.postMessage(msg); });
function stopPool() { if (pool) pool.forEach(w => w.terminate()); pool = null; }
async function optimizeParallel(job) {
  pool = makePool();
  let best = { best: job.start, score: -Infinity };
  // первый проход: горячие независимые попытки (ищут плотные параллельные группы),
  // второй: холодная доводка лучшей (подтягивает серию)
  for (const [pass, t0, t1, iters] of [[0, 100, .3, 1500000], [1, 5, .2, 600000]]) {
    const start = pass ? best.best : job.start;
    // первый проход — не меньше 8 независимых попыток, половина стартует с альтернативной раскладки
    const count = pass ? Math.min(4, Math.max(1, pool.length)) : Math.max(8, pool.length), res = [];
    let next = 0;
    await Promise.all(pool.map(async w => {
      while (next < count) {
        // альтернативный старт нужен только горячему проходу; доводку ведём от лучшего
        const i = next++, st = (!pass && job.alt && (i & 1)) ? job.alt : start;
        res.push(await ask(w, { ...job, start: st, seed: 1 + i + pass * 100, iters, t0, t1 }));
      }
    }));
    for (const r of res) if (r.score > best.score) best = r;
  }
  stopPool();
  return best.best;
}
async function optimizeHere(job, run) {
  let best = job.start, score = -Infinity;
  for (let r = 0; r < 4 && run === busy; r++) {
    const o = Geom.optimizer(job.nb, job.S, job.P, r % 2 ? best : job.start, r + 1, job.cost, { pos: job.pos, bms: job.bms });
    for (let c = 0; c < 20; c++) { o.run(30000, 100 * Math.pow(.2 / 100, c / 20), 100 * Math.pow(.2 / 100, (c + 1) / 20)); await new Promise(f => setTimeout(f)); }
    if (o.score() > score) { score = o.score(); best = o.best(); }
  }
  return best;
}
$('smart').onclick = async () => {
  if (!L || L.cells.length < s.S * s.P) { say(t('Сначала добейтесь, чтобы все банки помещались.')); return; }
  const run = ++busy, t0 = performance.now();
  const startAuto = Geom.autoGroups(L.cells, L.m, s.pack, s.S, s.P, { bms: leadToBms() ? bmsPads() : null });
  const startFactory = Geom.factoryGroups(L.cells, L.m, s.pack, s.S, s.P);
  const start = s.layout === 'factory' ? startFactory : startAuto;
  const alt = s.layout === 'factory' ? startAuto : startFactory;
  const used = L.cells.filter((_, i) => start[i] >= 0), mx = used.reduce((v, c) => v + c.x, 0) / used.length, my = used.reduce((v, c) => v + c.y, 0) / used.length;
  const job = { nb, S: s.S, P: s.P, start, alt, pos: L.cells.map(c => ({ x: c.x, y: c.y })), bms: leadToBms() ? bmsPads() : null, cost: L.cells.map(c => 1 * Math.hypot(c.x - mx, c.y - my) / L.m.px + (onSide() && underBms(c) ? 5000 : 0)) };
  $('smart').disabled = true; $('smart').textContent = t('Считаю…');
  LOG(t('отжиг'), t`старт ${s.S}S${s.P}P, потоков ${navigator.hardwareConcurrency || '?'}`);
  let best, threads = 1;
  try { const p = optimizeParallel(job); threads = pool.length; best = await p; }
  catch (e) {
    LOG(t('отжиг'), t('воркеры недоступны: ') + (e && (e.message || e)) + t(' — считаю в один поток'));
    stopPool(); if (run !== busy) return; threads = 1; best = await optimizeHere(job, run);
  }
  if (run !== busy) return;
  const prev = group.slice();
  let cand = orientGroups(best.slice());
  let ev2 = Geom.evaluate(cand, s.S, s.P, nb);
  if (!s.allowSplit && ev2.broken.length) {
    cand = prev; ev2 = Geom.evaluate(cand, s.S, s.P, nb);
    say(t('Умная расстановка не нашла связной раскладки — включите «Разрывать группы» или смените форму.'));
  }
  group = cand; manual = { sig: L.sig, group: group.slice() };
  ev = ev2; mesh = null;
  $('smart').disabled = false; $('smart').textContent = t('Умная расстановка');
  stats(); draw(); persist();
  const seriesMin = ev.links.length ? Math.min(...ev.links) : 0, seriesSum = ev.links.reduce((v, n) => v + n, 0);
  const parMax = s.S * s.P * (s.P - 1) / 2;
  say(t`Параллельные контакты: ${ev.parEdges}/${parMax} — в среднем ${fmt(2 * ev.parEdges / (s.S * s.P), 1)} из ${s.P - 1} соседей у банки. Серия: минимум ${seriesMin}, всего ${seriesSum}. Потоков: ${threads}, ${fmt((performance.now() - t0) / 1000, 1)} с.`);
  LOG(t('отжиг'), t`готово за ${fmt((performance.now() - t) / 1000, 1)} с, потоков ${threads}, параллель ${ev.parEdges}/${parMax}, серия ${seriesMin}/${seriesSum}`);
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
  const edges = [].concat.apply([], [poly, bmsOn() ? bmsCorners() : []].map(c => c.map((p, i) => [p, c[(i + 1) % c.length]])));
  const foot = (q, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy))); return { x: a.x + t * dx, y: a.y + t * dy }; };
  const cursor = { x: tf.ix(mx), y: tf.iy(my) };
  // сначала перпендикуляр из первой точки, потом просто точка на стороне
  if (ruler.length === 1) {
    const perp = edges.map((e, i) => foot(ruler[0], e[0], e[1])).filter((q, i) => {
      const f = foot(cursor, edges[i][0], edges[i][1]);
      return Math.hypot(f.x - cursor.x, f.y - cursor.y) * tf.k < 12;
    });
    const p = near(perp);
    if (p) return { ...p, kind: 'перпендикуляр' };
  }
  const on = near(edges.map(([a, b]) => foot(cursor, a, b)));
  if (on) return { ...on, kind: 'сторона' };
  return { ...cursor, kind: '' };
}
function drawRuler() {
  const a = ruler[0], b = ruler[1] || hover;
  const dot = p => { ctx.beginPath(); ctx.arc(tf.X(p.x), tf.Y(p.y), 4, 0, 7); ctx.fillStyle = '#4ae0ff'; ctx.fill(); };
  if (!a) { if (hover) { dot(hover); if (hover.kind) label(t(hover.kind), tf.X(hover.x), tf.Y(hover.y) - 16); } return; }
  dot(a); if (!b) return; dot(b);
  ctx.strokeStyle = '#4ae0ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(tf.X(a.x), tf.Y(a.y)); ctx.lineTo(tf.X(b.x), tf.Y(b.y)); ctx.stroke();
  const d = Math.hypot(b.x - a.x, b.y - a.y), mxp = tf.X((a.x + b.x) / 2), myp = tf.Y((a.y + b.y) / 2);
  label(t`${fmt(d, 2)} мм`, mxp, myp - 20);
  label(`ΔX ${fmt(Math.abs(b.x - a.x), 1)} · ΔY ${fmt(Math.abs(b.y - a.y), 1)} · ${fmt(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI, 1)}°`, mxp, myp);
  if (a.kind === 'банка' && b.kind === 'банка' && d > 0) label(t`между корпусами банок ${fmt(d - s.d, 2)} мм`, mxp, myp + 20);
}

/* ---------- мышь ---------- */
let drag = null;
const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function toCustom() { if (s.shape !== 'custom') { s.pts = ptsText(poly); s.shape = 'custom'; } }
cv.addEventListener('pointerdown', e => {
  const [mx, my] = pos(e); cv.setPointerCapture(e.pointerId);
  drag = { mx, my, type: 'pan', shift: e.shiftKey || e.button === 1 };
  if (view === '3d' || view === 'stl' || view === 'case') {
    if ($('pick').hidden === false) { closePick(); if (!e.shiftKey) { drag = null; return; } }
    // клик по 3D-сборке ставит метку контактов B−/C− или балансировки
    if (leadTool && !e.shiftKey && e.button === 0 && view === '3d') {
      const p = pickPack3d(mx, my);
      drag = null;
      if (!p) { say(t('Мимо сборки: кликните по банкам или плате.')); return; }
      placeContact(p); return;
    }
    if (view === 'case' && !e.shiftKey && e.button === 0) {
      if (caseTool === 'view') {
        const m = hitMark(mx, my);
        if (m) { selectLine(m.kind, m.line); drag = null; return; }
      } else {
        const hit = pick3d(mx, my);
        drag = null;
        if (!hit) { say(t('Мимо корпуса: кликните по самой детали.')); return; }
        if (caseTool === 'ear') { addEar(hit); return; }
        pickHit = hit; hoverHit = null; openPick(hit, mx, my);
        return;
      }
    }
    drag.type = drag.shift ? 'pan' : 'rot'; return;
  }
  const x = tf.ix(mx), y = tf.iy(my);
  if (leadTool) { drag = null; placeContact({ x, y }); return; }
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
      const before = new Set(ev ? ev.broken : []);
      const old = group[i];
      group[i] = g;
      const e2 = Geom.evaluate(group, s.S, s.P, nb);
      if (!s.allowSplit && e2.broken.some(k => !before.has(k))) {
        group[i] = old;
        say(t('Группа разорвётся на несвязанные куски. Включите «Разрывать группы», если так нужно.'));
        drag = null; return;
      }
      manual = { sig: L.sig, group: group.slice() };
      ev = e2; mesh = null; stats(); draw(); persist(); drag = null;
    }
  } else if (bmsOn() && bmsHit(x, y)) {
    drag = { type: 'bms', dx: x - s.bmsX, dy: y - s.bmsY };
  }
});
cv.addEventListener('pointermove', e => {
  if (!drag) {
    if (view === 'case' && caseTool !== 'view' && caseRes && $('pick').hidden) {
      const [mx, my] = pos(e);
      if (Math.hypot(mx - hoverAt.x, my - hoverAt.y) > 3) {
        hoverAt = { x: mx, y: my };
        const hit = pick3d(mx, my);
        const key = hit ? `${hit.face}|${hit.edge || 0}|${Math.round(hit.u || 0)}|${Math.round(hit.v || 0)}` : '';
        if (key !== hoverKey) { hoverKey = key; hoverHit = hit; draw(); }
      }
      return;
    }
    if (tool === 'ruler' && tf && view !== '3d' && view !== 'stl' && view !== 'case') { hover = measureSnap(...pos(e)); draw(); }
    if (tool === 'draw' && tf) { const [hx, hy] = pos(e); hover = snapped(tf.ix(hx), tf.iy(hy)); draw(); }
    return;
  }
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
  if (drag && drag.type === 'bms') { bmsManual = true; bmsPlacedFor = L ? L.sig : null; if (s.bmsPos === 'plane' || onSide()) recompute(); else { stats(); persist(); } }
  if (drag && (drag.type === 'vertex' || drag.type === 'edge') && drag.moved) recompute();
  else if (drag && drag.type === 'edge') {
    if (drag.shiftKey && sel >= 0 && drag.e !== sel) $('eRef').value = drag.e; else sel = drag.e;
    $('dimMsg').textContent = ''; dimPanel(); draw();
  }
  drag = null;
});
cv.addEventListener('dblclick', e => {
  if (tool !== 'edit' || view === '3d' || view === 'stl' || view === 'case') return;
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
  $('tools').hidden = v === '3d' || v === 'stl' || v === 'case';
  $('packTools').hidden = v === '3d' || v === 'stl' || v === 'case';
  $('caseTools').hidden = v !== 'case';
  $('leadTools').hidden = !(v === '3d' || v === 'top' || v === 'bot');
  if ($('leadTools').hidden && leadTool) setLeadTool(null);
  if (v !== 'case') closePick(); else setCaseTool('view');
  if (v === 'case' && !caseRes) buildCase();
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
    if (k === 'contactsToBms' || k === 'bmsNeg') { bmsManual = false; bmsPlacedFor = null; }
    if (k === 'c_profile') { Object.assign(s, PROFILES[s.c_profile] || {}); syncInputs(); }
    if (k.startsWith('c_')) {
      if (k === 'c_explode' || k === 'c_section') scene = null;
      if (k === 'c_cuts' || k === 'c_ears') renderCuts();
      else if (caseRes && view === 'case') say(t('Параметры изменились — нажмите «Построить корпус».'));
      persist(); draw(); return;
    }
    if (k.startsWith('sim_')) { if (k === 'sim_ov') simRender(); persist(); draw(); return; }
    if (k === 'strip') { stats(); draw(); persist(); return; }
    later();
  });
}

/* ---------- нагрузочный тест ---------- */
const SIMMATS = ['Cu', 'Ni', 'NPS', 'SS', 'Ni+Cu', 'SS+Cu', 'NPS+Cu'];
const simName = m => ({ Cu: t('медь'), Ni: t('никель'), NPS: t('никелир. сталь'), SS: t('нержавейка'), 'Ni+Cu': t('никель + медь'), 'SS+Cu': t('нерж. + медь'), 'NPS+Cu': t('никелир. сталь + медь') })[m] || m;
let simRes = null, simCmp = null, simWk = [], simStopped = false, simRunning = false;
const simGeoKey = () => L ? [s.busW, s.busPad, s.busHole, s.strip, L.sig, group.join('')].join('|') : '';
const simStop = () => { simStopped = true; simWk.forEach(w => w.terminate()); simWk = []; };
const simWorkerCode = () => 'var window=self;\n' + $('s-sim').textContent + `
onmessage=function(e){var m=e.data;try{var mod=Sim.build(m.data,m.cells,m.group,m.S,m.o);
if(!mod){postMessage({id:m.id,err:'empty'});return}
m.runs.forEach(function(r){var res=Sim.solve(mod,r.par);var o={id:m.id,key:r.key,sum:Sim.summary(mod,res)};
if(m.full)o.fields=Sim.fields(mod,res);postMessage(o)});postMessage({id:m.id,done:1})}catch(x){postMessage({id:m.id,err:String(x&&x.message||x)})}};`;
/* задания выполняются пулом воркеров; onRes вызывается на каждый готовый расчёт */
function simJobs(jobs, onRes) {
  const url = URL.createObjectURL(new Blob([simWorkerCode()], { type: 'text/javascript' }));
  const nw = Math.max(1, Math.min(4, jobs.length, (navigator.hardwareConcurrency || 4) - 1));
  simStopped = false;
  return new Promise((ok, fail) => {
    let next = 0, left = jobs.length, failed = false;
    const feed = w => {
      if (simStopped || failed) return;
      if (next >= jobs.length) { w.terminate(); return; }
      const id = next++; w.postMessage({ id, ...jobs[id] });
    };
    const fin = () => { URL.revokeObjectURL(url); simWk.forEach(w => w.terminate()); simWk = []; };
    simWk = Array.from({ length: nw }, () => {
      const w = new Worker(url);
      w.onmessage = e => {
        const r = e.data;
        if (r.err) { failed = true; fin(); fail(new Error(r.err)); return; }
        if (r.done) { if (--left === 0) { fin(); ok(); } else feed(w); return; }
        onRes(r, jobs[r.id]);
      };
      w.onerror = e => { failed = true; fin(); fail(new Error(e.message || 'worker')); };
      return w;
    });
    simWk.forEach(feed);
  });
}
const simPar = (mat, tt, tcu) => ({ I: s.sim_I, sheet: Sim.sheet(mat, tt, tcu), Rint: s.sim_rint * 1e-3, Rw: s.sim_rw * 1e-3, hc: s.sim_hc, gcell: s.sim_gcell, dTcell: s.sim_dtc });
function simBase(pitch) {
  const pads = leadToBms() ? bmsPads() : null;
  const o = { pitch, cellD: s.d };
  if (pads) { o.termMinus = pads.minus; o.termPlus = pads.plus; }
  return { cells: L.cells.map(c => ({ x: c.x, y: c.y })), group: group.slice(), S: s.S, o };
}
const simList = str => String(str).split(/[\s,;]+/).map(Number).filter(v => v > 0 && isFinite(v)).slice(0, 8);
function simBegin(on) {
  simRunning = on;
  ['simRun', 'simCmpT', 'simCmpW'].forEach(i => $(i).disabled = on); $('simStop').hidden = !on;
}
async function simRun() {
  if (simRunning || !L || !group.length) return;
  simBegin(true); $('simProg').textContent = t('Считаю…');
  const t0 = performance.now();
  try {
    const job = { ...simBase(s.sim_pitch), data: busData(), full: true, runs: [{ key: 'main', par: simPar(s.sim_mat, s.sim_t, s.sim_tcu) }] };
    let got = null;
    await simJobs([job], r => { got = r; });
    if (got) {
      simRes = { key: simGeoKey(), sum: got.sum, fields: got.fields, mat: s.sim_mat, t: s.sim_t, tcu: s.sim_tcu, w: s.busW, img: {} };
      $('simProg').textContent = t`Готово за ${fmt((performance.now() - t0) / 1000, 1)} с`;
      if (s.sim_ov === 'none') { s.sim_ov = 'loss'; syncInputs(); persist(); }
    }
  } catch (e) { if (!simStopped) $('simProg').textContent = t('Ошибка расчёта: ') + e.message; }
  simBegin(false); simRender(); draw();
}
async function simCompare(kind) {
  if (simRunning || !L || !group.length) return;
  const vals = simList(kind === 't' ? s.sim_ct : s.sim_cw);
  if (!vals.length) { $('simProg').textContent = t('Введите значения через пробел.'); return; }
  simBegin(true);
  const pitch = Math.max(1.2, s.sim_pitch), base = simBase(pitch);
  const jobs = [];
  if (kind === 't') {
    const runs = [];
    for (const m of SIMMATS) for (const v of vals) runs.push({ key: m + '|' + v, par: simPar(m, v, s.sim_tcu) });
    const data = busData(), per = Math.ceil(runs.length / 4);
    for (let i = 0; i < runs.length; i += per) jobs.push({ ...base, data, runs: runs.slice(i, i + per) });
  } else {
    for (const w of vals) {
      const data = w === s.busW ? busData() : Geom.stripShapes(L.cells, nb, group, { width: w, pad: s.busPad, hole: s.busHole, mode: s.strip });
      jobs.push({ ...base, data, runs: SIMMATS.map(m => ({ key: m + '|' + w, par: simPar(m, s.sim_t, s.sim_tcu) })) });
    }
  }
  const total = jobs.reduce((a, j) => a + j.runs.length, 0);
  const cmp = { kind, vals, cells: {}, I: s.sim_I, t: s.sim_t, tcu: s.sim_tcu, w: s.busW, pitch }; let n = 0;
  const t0 = performance.now();
  try {
    await simJobs(jobs, r => { cmp.cells[r.key] = r.sum; n++; $('simProg').textContent = t`Расчёт: ${n} из ${total}`; });
    simCmp = cmp;
    $('simProg').textContent = t`Готово за ${fmt((performance.now() - t0) / 1000, 1)} с`;
  } catch (e) { if (!simStopped) $('simProg').textContent = t('Ошибка расчёта: ') + e.message; }
  simBegin(false); simRender();
}
function simRender() {
  const box = $('simOut'); let h = '';
  if (simRes) {
    const r = simRes.sum, stale = simRes.key !== simGeoKey();
    const ptot = r.Pplate + r.Pweld;
    h += `<h4>${t('Нагрузочный тест')}: ${simName(simRes.mat)}, ${fmt(simRes.t, 2)} ${t('мм')}${simRes.mat.includes('+') ? ' + ' + fmt(simRes.tcu, 2) + ' ' + t('мм Cu') : ''}, ${fmt(r.I, 0)} ${t('А')}</h4>`;
    if (stale) h += `<div style="color:#ff9a5c">${t('Раскладка или шины изменились — результат устарел, запустите тест снова.')}</div>`;
    const row = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
    h += '<table>' + row(t('Потери в ленте'), fmt(r.Pplate, 2) + ' ' + t('Вт')) + row(t('Потери в сварке'), fmt(r.Pweld, 2) + ' ' + t('Вт')) +
      row(t('Нагрев самих банок (I²R)'), fmt(r.Pcell, 1) + ' ' + t('Вт')) +
      row(t('Падение на ленте и сварке'), fmt(ptot / r.I * 1000, 0) + ' ' + t('мВ')) +
      row(t('Сопротивление сборки'), fmt(r.Rtot * 1000, 1) + ' ' + t('мОм')) +
      row(t('Ток банки: мин / средний / макс'), fmt(r.curMin, 1) + ' / ' + fmt(r.curAvg, 1) + ' / ' + fmt(r.curMax, 1) + ' ' + t('А')) +
      row(t('Макс. нагрев ленты над средой'), fmt(r.Tmax, 1) + ' °C') + '</table>';
    if (!stale && simRes.fields && s.sim_ov !== 'none') {
      h += `<div id="simLegend" style="background:linear-gradient(90deg,${SIMCOL.map((c, i) => `rgb(${c}) ${i * 25}%`).join(',')})"></div><div id="simLegT"><span>0</span><span>${s.sim_ov === 'loss' ? fmt(simMax('loss') * 1e3, 1) + ' ' + t('мВт/мм²') : fmt(simMax('temp'), 1) + ' °C'}</span></div>`;
    }
    h += `<h4>${t('Соединения')}</h4><div class="sc"><table><tr><th>${t('Пара')}</th><th>${t('Вт')}</th><th>${t('мВ')}</th><th>${t('мОм')}</th><th>ΔT</th></tr>` +
      r.pairs.map(p => `<tr><td>${p.name}</td><td>${fmt(p.P, 3)}</td><td>${fmt(p.dV * 1000, 1)}</td><td>${fmt(p.dV / r.I * 1000, 2)}</td><td${p.T > 30 ? ' class="hot"' : ''}>${fmt(p.T, 1)}</td></tr>`).join('') + '</table></div>';
  }
  if (simCmp) {
    const c = simCmp, mats = SIMMATS;
    let best = 1e9; mats.forEach(m => c.vals.forEach(v => { const x = c.cells[m + '|' + v]; if (x) best = Math.min(best, x.Pplate + x.Pweld); }));
    h += `<h4>${c.kind === 't' ? t('Сравнение: материал × толщина, мм') : t('Сравнение: материал × ширина, мм')}</h4>`;
    h += `<div style="color:var(--dim);font-size:12px">${t`${fmt(c.I, 0)} А, потери в ленте + сварке, Вт / нагрев ленты, °C. Зелёным — минимум.`}</div>`;
    h += '<div class="sc"><table><tr><th></th>' + c.vals.map(v => `<th>${fmt(v, 2)}</th>`).join('') + '</tr>' + mats.map(m => '<tr><td>' + simName(m) + '</td>' + c.vals.map(v => {
      const x = c.cells[m + '|' + v]; if (!x) return '<td>–</td>';
      const P = x.Pplate + x.Pweld;
      return `<td class="${P <= best * 1.0001 ? 'best' : ''}">${fmt(P, 1)} / <span${x.Tmax > 30 ? ' class="hot"' : ''}>${fmt(x.Tmax, 0)}</span></td>`;
    }).join('') + '</tr>').join('') + '</table></div>';
  }
  box.innerHTML = h;
}
/* ---- наложение на 2D ---- */
const SIMCOL = ['0,0,4', '87,16,110', '188,55,84', '249,142,9', '252,255,164'];
function simMax(kind) {
  if (!simRes) return 1;
  if (simRes['max_' + kind] == null) {
    let mx = 0;
    for (const f of simRes.fields) {
      const a = f[kind], n = a.length, v = [];
      for (let i = 0; i < n; i += 7) if (f.mask[i]) v.push(a[i]);
      v.sort((p, q) => p - q);
      if (v.length) mx = Math.max(mx, v[Math.floor(v.length * 0.995)]);
    }
    simRes['max_' + kind] = mx || 1;
  }
  return simRes['max_' + kind];
}
function simImage(f, kind) {
  const key = (f.bottom ? 'b' : 't') + kind;
  if (simRes.img[key]) return simRes.img[key];
  const cv2 = document.createElement('canvas'); cv2.width = f.nx; cv2.height = f.ny;
  const g = cv2.getContext('2d'), im = g.createImageData(f.nx, f.ny), a = f[kind], mx = simMax(kind);
  const pal = SIMCOL.map(c => c.split(',').map(Number));
  for (let i = 0; i < a.length; i++) {
    if (!f.mask[i]) continue;
    const v = Math.pow(Math.min(1, Math.max(0, a[i] / mx)), kind === 'loss' ? 0.6 : 1) * 4, k = Math.min(3, Math.floor(v)), u = v - k;
    for (let q = 0; q < 3; q++) im.data[i * 4 + q] = pal[k][q] + (pal[k + 1][q] - pal[k][q]) * u;
    im.data[i * 4 + 3] = 235;
  }
  g.putImageData(im, 0, 0);
  return simRes.img[key] = cv2;
}
function drawSimOverlay(c, X, Y, bottom) {
  if (!simRes || !simRes.fields || s.sim_ov === 'none' || simRes.key !== simGeoKey()) return;
  const f = simRes.fields.find(q => q.bottom === bottom); if (!f) return;
  const img = simImage(f, s.sim_ov), ox = X(0), oy = Y(0), ax = X(1) - ox, ay = Y(1) - oy;
  c.save(); c.transform(ax, 0, 0, ay, ox, oy); c.imageSmoothingEnabled = true;
  c.drawImage(img, f.x0, f.y0, f.nx * f.h, f.ny * f.h);
  c.restore();
}
$('simRun').onclick = () => simRun();
$('simCmpT').onclick = () => simCompare('t');
$('simCmpW').onclick = () => simCompare('w');
$('simStop').onclick = () => { simStop(); simBegin(false); $('simProg').textContent = t('Остановлено.'); };
simRender();

/* ---------- корпус ---------- */
let MF = null, MFp = null, caseRes = null, caseBusy = false, caseTool = 'view', pickHit = null, hoverHit = null, hoverKey = '', hoverAt = { x: -99, y: -99 };
function mfInit() {
  if (MF) return Promise.resolve(MF);
  return MFp || (MFp = (async () => {
    (0, eval)($('s-mani').textContent);
    const bin = Uint8Array.from(atob($('s-wasm').textContent.trim()), c => c.charCodeAt(0));
    const m = await window.ManifoldModule({ wasmBinary: bin }); m.setup(); MF = m; return m;
  })());
}
const nums = l => l.trim().replace(/,/g, '.').split(/[\s;]+/);
/* готовый разъём по имени: XT60, xt90, usbc… */
function cutKind(tok) {
  const k = CUT_KINDS[String(tok || '').toLowerCase()];
  return k ? { shape: k[1], w: k[2], h: k[3] || k[2] } : null;
}
function parseCuts(t) {
  const out = [];
  t.split('\n').forEach((l, line) => {
    const a = nums(l); if (!a[0]) return;
    const n = i => (a[i] === undefined || a[i] === '' || a[i] === '-' || !Number.isFinite(+a[i])) ? null : +a[i];
    if (a[0] === 'side') {
      const k = cutKind(a[4]);
      out.push({ line, face: 'side', edge: n(1), u: n(2), v: n(3), kind: k ? a[4].toLowerCase() : null,
        shape: k ? k.shape : (a[4] === 'round' ? 'round' : 'rect'), w: k ? k.w : (n(5) || 10), h: k ? k.h : (n(6) || n(5) || 10) });
    } else if (a[0] === 'top' || a[0] === 'bottom') {
      const k = cutKind(a[3]);
      out.push({ line, face: a[0], x: n(1) || 0, y: n(2) || 0, kind: k ? a[3].toLowerCase() : null,
        shape: k ? k.shape : (a[3] === 'round' ? 'round' : 'rect'), w: k ? k.w : (n(4) || 10), h: k ? k.h : (n(5) || n(4) || 10) });
    }
  });
  return out;
}
function parseEars(t) {
  const out = [];
  t.split('\n').forEach((l, line) => {
    const a = nums(l);
    if (a[0] && Number.isFinite(+a[0])) out.push({ line, edge: +a[0], u: a[1] !== undefined && Number.isFinite(+a[1]) ? +a[1] : null });
  });
  return out;
}
function caseBms() {
  if (!onCells() || !s.c_bmsMount || s.bmsX == null) return null;
  return { on: true, face: s.bmsPos === 'bottom' ? 'bottom' : 'top', cx: s.bmsX + s.bl / 2, cy: s.bmsY + s.bw / 2,
    w: s.bl, h: s.bw, ang: s.bang, stand: s.bmsStand, screwD: s.c_screwD };
}
/* Развернуть нумерацию групп, если так минус окажется ближе к B−/C− платы.
   Серия от этого не меняется: цепочку просто читают с другого конца. */
function orientGroups(g) {
  if (!g.length || s.S < 2) return g;
  const pads = bmsPads();
  if (!pads || !pads.minus) return g;
  const cen = t => {
    let n = 0, x = 0, y = 0;
    g.forEach((v, i) => { if (v === t) { n++; x += L.cells[i].x; y += L.cells[i].y; } });
    return n ? { x: x / n, y: y / n } : null;
  };
  const a = cen(0), b = cen(s.S - 1);
  if (!a || !b) return g;
  const d1 = Math.hypot(a.x - pads.minus.x, a.y - pads.minus.y) + Math.hypot(b.x - pads.plus.x, b.y - pads.plus.y);
  const d2 = Math.hypot(b.x - pads.minus.x, b.y - pads.minus.y) + Math.hypot(a.x - pads.plus.x, a.y - pads.plus.y);
  return d2 < d1 - 1 ? g.map(v => (v < 0 ? -1 : s.S - 1 - v)) : g;
}
/* Минимизировать корпус: подгоняем контур под занятые банки + BMS,
   сохраняя форму (равномерный масштаб относительно центра контура). */
function fitCase() {
  if (!L || !group.length) { say(t('Сначала поставьте банки.')); return; }
  const need = s.S * s.P;
  const base = outline();
  const bb = Geom.bbox(base);
  const w0 = bb.x1 - bb.x0, h0 = bb.y1 - bb.y0;
  if (w0 < 1 || h0 < 1) return;
  const old = { cw: s.cw, ch: s.ch, tb: s.tb, th: s.th, ta: s.ta, pts: s.pts, bmsX: s.bmsX, bmsY: s.bmsY };
  const applyK = (kx, ky) => {
    if (s.shape === 'rect') { s.cw = Math.max(20, Math.round(old.cw * kx)); s.ch = Math.max(20, Math.round(old.ch * ky)); }
    else if (s.shape === 'tri') { s.tb = Math.max(30, Math.round(old.tb * kx)); s.th = Math.max(30, Math.round(old.th * ky)); s.ta = Math.max(30, Math.round(old.ta * kx)); }
    else s.pts = ptsText(base.map(p => ({ x: p.x * kx, y: p.y * ky })));
    if (old.bmsX != null) {
      if (s.shape === 'rect') {
        // плата держится за ближайшую стенку: у левой/нижней стоит на месте, у правой/верхней едет вместе со стенкой
        const fw = foot()[1];
        s.bmsX = Math.round(old.bmsX + (old.bmsX + s.bl / 2 < old.cw / 2 ? 0 : s.cw - old.cw));
        s.bmsY = Math.round(old.bmsY + (old.bmsY + fw / 2 < old.ch / 2 ? 0 : s.ch - old.ch));
      } else { s.bmsX = Math.round(old.bmsX * kx); s.bmsY = Math.round(old.bmsY * ky); } // контур масштабируется от начала координат — плата тоже
    }
  };
  const bmsIn = P => {
    if (!bmsOn() || s.bmsX == null) return true;
    const c = bmsCorners();
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
      const u = .002 + .996 * i / 6, v = .002 + .996 * j / 6;
      const p = { x: c[0].x + (c[1].x - c[0].x) * u + (c[3].x - c[0].x) * v, y: c[0].y + (c[1].y - c[0].y) * u + (c[3].y - c[0].y) * v };
      if (!Geom.inPoly(p, P)) return false;
    }
    return true;
  };
  // минимальный равномерный масштаб, при котором ещё влезают S·P банок и BMS:
  // контур уменьшается, пока раскладка не перестанет вмещать нужное число банок;
  // плату при этом подталкиваем внутрь, чтобы она не вылезала за край
  const clampBms = P => {
    if (!bmsOn() || s.bmsX == null) return true;
    if (bmsIn(P)) return true;
    const ox = s.bmsX, oy = s.bmsY;
    for (let r = 5; r <= 160; r += 5) {
      for (let a = 0; a < 16; a++) {
        const t = a / 16 * Math.PI * 2;
        s.bmsX = Math.round(ox + r * Math.cos(t)); s.bmsY = Math.round(oy + r * Math.sin(t));
        if (bmsIn(P)) return true;
      }
    }
    s.bmsX = ox; s.bmsY = oy;
    return false;
  };
  // масштаб годится, если влезают все банки и плата, а стартовая раскладка групп
  // рабочая: группы связны и между соседними группами есть контакт. Иначе на
  // плотном краю «минимум» даёт корпус, в котором группы не собираются.
  const probe = (kx, ky = kx) => {
    applyK(kx, ky);
    const P = outline();
    if (!clampBms(P)) return null;
    // считаем так же, как в recompute: плата «в плоскости» и «сбоку» вырезает место
    let keep2 = s.bmsPos === 'plane' ? { x: s.bmsX, y: s.bmsY, w: s.bl, h: s.bw, a: s.bang } : null;
    let L2 = Geom.layout(s, P, keep2);
    if (onSide() && L2.cells.some(c => underBms(c))) {
      L2 = Geom.layout(s, P, { x: s.bmsX, y: s.bmsY, w: s.bl, h: s.bt, a: s.bang });
    }
    if (L2.cells.length < need) return null;
    const g = groupsFor(L2), e = Geom.evaluate(g, s.S, s.P, Geom.neighbours(L2.cells, L2.m, s.pack));
    if (e.wrong.length || (!s.allowSplit && e.broken.length) || e.links.some(n => !n)) return null;
    return { L2, g };
  };
  const okK = (kx, ky = kx) => !!probe(kx, ky);
  let lo = 0.1, hi = 1;
  if (!okK(hi)) { // даже текущий не годится (например, BMS снаружи) — растим шагом 5%
    do { lo = hi; hi *= 1.05; } while (hi < 3 && !okK(hi));
  }
  // уточняем между «не годится» и «годится»; после роста lo тоже известен
  for (let i = 0; i < 24 && hi - lo > 0.0004; i++) { const m = (lo + hi) / 2; if (okK(m)) hi = m; else lo = m; }
  if (!okK(hi)) { applyK(1, 1); recompute(); say(t('Не удалось подогнать: BMS не помещается в контур, банок слишком много для этой формы или группы не собираются.')); return; }
  // прямоугольник: после равномерного масштаба ужимаем ширину и высоту по отдельности.
  // Иначе тесная сторона (например, ровно 4 ряда банок по высоте) не даёт уменьшить
  // длину, хотя по ней остаются свободные места.
  let kx = hi, ky = hi;
  if (s.shape === 'rect') {
    const shrink = (fx, fy, axis) => {
      let a = 0.2, b = axis === 'x' ? fx : fy;
      for (let i = 0; i < 24 && b - a > 0.0008; i++) {
        const m = (a + b) / 2;
        if (axis === 'x' ? okK(m, fy) : okK(fx, m)) b = m; else a = m;
      }
      return axis === 'x' ? [b, fy] : [fx, b];
    };
    let best = [hi, hi];
    for (const order of [['x', 'y'], ['y', 'x']]) {
      let k = [hi, hi];
      for (const ax of order) k = shrink(k[0], k[1], ax);
      if (k[0] * k[1] < best[0] * best[1] - 1e-6) best = k;
    }
    [kx, ky] = best;
  }
  // Минимальный по числу мест корпус бывает «с шейками»: у острого угла треугольника цепочка
  // идёт в одну линию и держится на одной перемычке. Если после короткого отжига остаются
  // слабые переходы, понемногу (до +20%) увеличиваем корпус, пока они не исчезнут.
  if (s.S > 1) {
    const weakAt = (ax, ay) => { const r = probe(ax, ay); return r ? Geom.quickWeak(r.L2.cells, r.L2.m, s.pack, s.S, s.P, r.g) : Infinity; };
    let w = weakAt(kx, ky), bk = [kx, ky];
    for (let i = 1; i <= 13 && w > 0; i++) {
      const f = Math.pow(1.015, i), w2 = weakAt(kx * f, ky * f);
      if (w2 < w) { w = w2; bk = [kx * f, ky * f]; }
    }
    [kx, ky] = bk;
  }
  applyK(kx, ky); clampBms(outline());
  manual = null;
  recompute();
  const nb2 = Geom.bbox(outline());
  LOG(t('корпус'), t`подогнан до ${fmt(nb2.x1 - nb2.x0)}×${fmt(nb2.y1 - nb2.y0)} мм (${Math.round(kx * 100)}% × ${Math.round(ky * 100)}%)`);
  say(t`Корпус подогнан: ${fmt(nb2.x1 - nb2.x0)} × ${fmt(nb2.y1 - nb2.y0)} мм.`);
}
async function buildCase() {
  if (caseBusy || !L) return;
  // раскладка могла ждать пересчёта по таймеру: строим по свежей
  if (timer) { clearTimeout(timer); timer = 0; recompute(); }
  caseBusy = true; say(t('Строю корпус…'));
  LOG(t('корпус'), t('старт построения'));
  try {
    const M = await mfInit();
    await new Promise(r => setTimeout(r, 20));
    const dd = dims(), depth = s.c_autoDepth && dd ? Math.max(s.depth, Math.ceil(dd.t + 1)) : s.depth;
    const cells = usedCells().map(c => ({ x: c.x, y: c.y, r: s.d / 2 }));
    const t0 = performance.now();
    caseRes = window.Enclosure.build(M, {
      poly: outline(), depth, wall: s.c_wall, floorT: s.c_floorT, lidT: s.c_lidT, corner: s.c_corner, fillet: s.c_fillet, inflate: s.c_inflate,
      split: s.c_split, joint: s.c_joint, lip: s.c_lip, jClr: s.c_jClr, screws: s.c_screws, screwD: s.c_screwD, boss: s.c_boss, screwStep: s.c_screwStep, jLap: s.c_jLap,
      bed: { on: s.c_bedOn, x: s.bx, y: s.by }, cuts: parseCuts(s.c_cuts), ears: parseEars(s.c_ears), cells,
      taper: s.c_taper, tilt: s.c_tilt, tiltAxis: s.c_tiltAxis, cutFit: s.c_cutFit, bms: caseBms(),
    });
    if (depth > s.depth) caseRes.warnings.unshift(t`Глубина корпуса автоматически увеличена с ${s.depth} до ${depth} мм: банки, бортики и BMS не помещались.`);
    else if (dd && depth < dd.t) caseRes.warnings.unshift(t`Глубина ${depth} мм меньше нужной ${Math.ceil(dd.t)} мм (банка + бортики + BMS): BMS торчит из корпуса.`);
    caseRes.depth = depth;
    caseRes.ms = Math.round(performance.now() - t0);
    say(t`Корпус готов за ${caseRes.ms} мс. Частей для печати: ${caseRes.print.length}. Вырезов: ${parseCuts(s.c_cuts).length}, ушек: ${parseEars(s.c_ears).length}.`);
    LOG(t('корпус'), t`готов за ${caseRes.ms} мс, частей ${caseRes.print.length}`);
  } catch (e) {
    caseRes = null;
    LOG(t('корпус'), t('ОШИБКА: ') + (e && (e.stack || e.message || e)));
    say(t('Ошибка построения корпуса: ') + (e.message || e));
  }
  caseBusy = false; scene = null; hoverHit = null; stats(); draw();
}
function caseScene(bb) {
  if (!caseRes) return { view: 'case', F: [], W: [], center: [0, 0, 0], size: 100 };
  const { F: pf } = faces3d(), H = caseRes.info.H, off = caseRes.info.tb + (caseRes.depth || s.depth) / 2, F = [], housing = [];
  for (const f of pf) F.push({ ...f, p: f.p.map(q => [q[0], q[1], q[2] + off]) });
  const cy = (bb.y0 + bb.y1) / 2;
  for (const part of caseRes.preview) {
    const { pos, tri } = part.mesh, lift = s.c_explode && part.kind === 'lid' ? H * .9 : 0;
    for (let i = 0; i < tri.length; i += 3) {
      const p = [0, 1, 2].map(k => [pos[3 * tri[i + k]], pos[3 * tri[i + k] + 1], pos[3 * tri[i + k] + 2] + lift]);
      if (s.c_section && (p[0][1] + p[1][1] + p[2][1]) / 3 > cy) continue;
      F.push({ p, h: part.kind === 'lid' ? 205 : 28, sat: part.kind === 'lid' ? 45 : 70 });
      housing.push(p[0][0], p[0][1], p[0][2], p[1][0], p[1][1], p[1][2], p[2][0], p[2][1], p[2][2]);
    }
  }
  return { view: 'case', F, W: [], housing, center: [(bb.x0 + bb.x1) / 2, cy, H / 2], size: Math.hypot(bb.x1 - bb.x0, bb.y1 - bb.y0, H) * 1.1 };
}

/* луч из пикселя в мир: камера ортогональная, поэтому это просто прямая вдоль взгляда */
function rayTri(o, d, T, i) {
  const e1x = T[i + 3] - T[i], e1y = T[i + 4] - T[i + 1], e1z = T[i + 5] - T[i + 2];
  const e2x = T[i + 6] - T[i], e2y = T[i + 7] - T[i + 1], e2z = T[i + 8] - T[i + 2];
  const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-9) return null;
  const inv = 1 / det, tx = o[0] - T[i], ty = o[1] - T[i + 1], tz = o[2] - T[i + 2];
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < -1e-6 || u > 1 + 1e-6) return null;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
  if (v < -1e-6 || u + v > 1 + 1e-6) return null;
  return (e2x * qx + e2y * qy + e2z * qz) * inv;
}
/* куда пришёлся клик: сторона контура или дно/крышка */
function locate3d(p, nrm) {
  const info = caseRes.info;
  if (Math.abs(nrm[2]) > 0.85) return { face: nrm[2] > 0 ? 'top' : 'bottom', x: p[0], y: p[1], z: p[2], p, n: nrm };
  let best = null;
  for (const e of info.sides) {
    const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - e.a[0]) * dx + (p[1] - e.a[1]) * dy) / l2));
    const d = Math.hypot(p[0] - e.a[0] - t * dx, p[1] - e.a[1] - t * dy);
    if (!best || d < best.d) best = { d, e, u: t * e.L };
  }
  return { face: 'side', edge: best.e.i, u: best.u, v: p[2], z: p[2], p, n: nrm };
}
function pick3d(mx, my) {
  if (!scene || !scene.housing || !caseRes) return null;
  const w = $('wrap').clientWidth, h = $('wrap').clientHeight;
  const C = cam3d(w, h, scene.center, scene.size);
  const qx = (mx - w / 2 - cam.px) / C.k, qy = (h / 2 - my + cam.py) / C.k;
  const o = C.inv([qx, qy, 0]), d = [-C.dir[0], -C.dir[1], -C.dir[2]];
  const T = scene.housing;
  let bt = -Infinity, bi = -1;
  for (let i = 0; i < T.length; i += 9) {
    const t = rayTri(o, d, T, i);
    if (t !== null && t > bt) { bt = t; bi = i; }
  }
  if (bi < 0) return null;
  const p = [o[0] + d[0] * bt, o[1] + d[1] * bt, o[2] + d[2] * bt];
  const ux = T[bi + 3] - T[bi], uy = T[bi + 4] - T[bi + 1], uz = T[bi + 5] - T[bi + 2];
  const vx = T[bi + 6] - T[bi], vy = T[bi + 7] - T[bi + 1], vz = T[bi + 8] - T[bi + 2];
  let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const l = Math.hypot(...n) || 1;
  return locate3d(p, n.map(v => v / l));
}
function roundRectPath(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
/* метки на корпусе: номера сторон, вырезы и ушки */
/* бейдж в 3D-виде: проекция точки + плашка с текстом */
function badge3d(C, p, text, bg, dy) {
  const q = C.pr(p);
  ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const wd = ctx.measureText(text).width + 10;
  ctx.fillStyle = bg; ctx.globalAlpha = .94;
  roundRectPath(q[0] - wd / 2, q[1] - 8 + (dy || 0), wd, 16, 5); ctx.fill();
  ctx.globalAlpha = 1; ctx.fillStyle = '#14171a'; ctx.fillText(text, q[0], q[1] + (dy || 0) + .5);
}
function overlay3d(w, h) {
  if (!caseRes || !caseRes.info || !scene) return;
  const C = cam3d(w, h, scene.center, scene.size);
  const front = n => !n || (n[0] * C.dir[0] + n[1] * C.dir[1] + n[2] * C.dir[2]) < 0.04;
  const hit = hoverHit || pickHit;
  if (hit) {
    const q = C.pr(hit.p);
    ctx.strokeStyle = '#f2a33a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(q[0], q[1], 9, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(q[0] - 15, q[1]); ctx.lineTo(q[0] - 4, q[1]); ctx.moveTo(q[0] + 4, q[1]); ctx.lineTo(q[0] + 15, q[1]); ctx.stroke();
  }
  { const off = caseOff();
    drawWires3d(C, off);
    for (const k in LEAD_INFO) { const w = leadW(k); if (w && w.z != null) badge3d(C, [w.x, w.y, w.z + off], LEAD_INFO[k][0], LEAD_INFO[k][1], 0); } }
  if (!s.c_marks) return;
  for (const e of caseRes.info.sides) if (front(e.ln)) badge3d(C, e.lp, String(e.i), '#f2a33a', 0);
  for (const m of caseRes.info.marks) if (front(m.n)) badge3d(C, m.p, m.label, m.kind === 'ear' ? '#7ec8ff' : '#ffe08a', -15);
}
/* метки контактов B−/C− и балансировки на 3D-виде сборки */
function drawWires3d(C, off) {
  if (!s.balWires || !s.leadBal) return;
  const ws = wireSummary(); if (!ws) return;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(220,220,220,.55)'; ctx.lineWidth = 4;
  for (const d of [1, -1]) { const far = ws.w.filter(x => x.dir === d).reduce((m, x) => !m || x.path.length > 0 && x.len - x.branch > m.len - m.branch ? x : m, null); if (!far) continue;
    ctx.beginPath(); far.path.slice(0, -2).forEach((p, k) => { const q = C.pr([p[0], p[1], p[2] + off]); k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.stroke(); }
  ctx.lineWidth = 1.6;
  for (const wr of ws.w) {
    ctx.strokeStyle = wr.i === ws.max.i ? '#ffd24a' : 'rgba(95,214,130,.9)';
    ctx.beginPath(); wr.path.forEach((p, k) => { const q = C.pr([p[0], p[1], p[2] + off]); k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.stroke();
    const tp = C.pr([wr.path[0][0], wr.path[0][1], wr.path[0][2] + off]);
    ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(tp[0], tp[1], 2.4, 0, 7); ctx.fill();
  }
  const m = ws.max;
  badge3d(C, [m.path[0][0], m.path[0][1], m.path[0][2] + off], t`B${m.i}: ${Math.round(m.total)} мм`, '#ffd24a', -14);
}
function overlayLeads3d(w, h) {
  if (!scene) return;
  const C = cam3d(w, h, scene.center, scene.size);
  for (const k in LEAD_INFO) { const w = leadW(k); if (w) badge3d(C, [w.x, w.y, leadZ(w)], LEAD_INFO[k][0], LEAD_INFO[k][1], 0); }
  drawWires3d(C, 0);
}
/* клик по 3D-сборке: точка на банках или плате */
function pickPack3d(mx, my) {
  if (!scene || !scene.F) return null;
  const w = $('wrap').clientWidth, h = $('wrap').clientHeight;
  const C = cam3d(w, h, scene.center, scene.size);
  const qx = (mx - w / 2 - cam.px) / C.k, qy = (h / 2 - my + cam.py) / C.k;
  const o = C.inv([qx, qy, 0]), d = [-C.dir[0], -C.dir[1], -C.dir[2]];
  const T = new Float32Array(9);
  let bt = -Infinity, hit = null;
  for (const f of scene.F) {
    const p = f.p;
    for (let i = 1; i + 1 < p.length; i++) {
      T[0] = p[0][0]; T[1] = p[0][1]; T[2] = p[0][2];
      T[3] = p[i][0]; T[4] = p[i][1]; T[5] = p[i][2];
      T[6] = p[i + 1][0]; T[7] = p[i + 1][1]; T[8] = p[i + 1][2];
      const t = rayTri(o, d, T, 0);
      if (t !== null && t > bt) { bt = t; hit = { x: o[0] + d[0] * t, y: o[1] + d[1] * t, z: o[2] + d[2] * t }; }
    }
  }
  return hit;
}
function setLeadTool(t) {
  leadTool = t;
  document.querySelectorAll('[data-lead]').forEach(b => b.classList.toggle('on', b.dataset.lead === t));
  cv.style.cursor = t ? 'crosshair' : (tool === 'ruler' ? 'crosshair' : '');
  draw();
}
document.querySelectorAll('[data-lead]').forEach(b => b.onclick = () => setLeadTool(leadTool === b.dataset.lead ? null : b.dataset.lead));
/* поставить метку контакта в точку сборки (x,y) */
const LEAD_KEY = { minus: 'leadMinus', cm: 'leadCm', bal: 'leadBal' };
function placeContact(p) {
  const what = leadTool;
  if (!what) return;
  const key = LEAD_KEY[what], name = LEAD_INFO[key][0];
  const inside = Geom.inPoly({ x: p.x, y: p.y }, poly);
  setLead(key, p);
  LOG(t('контакты'), name + ' · ' + Math.round(p.x) + '×' + Math.round(p.y) + (inside ? '' : t(' (вне контура)')));
  leadTool = null;
  document.querySelectorAll('[data-lead]').forEach(b => b.classList.remove('on'));
  cv.style.cursor = '';
  persist(); recompute();
  say(name + t(' отмечен') + (s.bmsX != null ? t(' и закреплён за платой BMS.') : '.'));
}
$('leadClear').onclick = () => {
  s.leadMinus = null; s.leadCm = null; s.leadBal = null; setLeadTool(null); persist(); recompute();
  LOG(t('контакты'), t('метки B−, C− и балансировки сняты')); say(t('Метки контактов сняты.'));
};
function closePick() { pickHit = null; hoverHit = null; $('pick').hidden = true; draw(); }
function openPick(hit, mx, my) {
  pickHit = hit;
  $('pickTitle').textContent = hit.face === 'side'
    ? t`Сторона ${hit.edge} · ${Math.round(hit.u)} мм · h ${Math.round(hit.v)} мм`
    : `${hit.face === 'top' ? t('Крышка') : t('Дно')} · ${Math.round(hit.x)} × ${Math.round(hit.y)}`;
  const body = $('pickBody'); body.innerHTML = '';
  const btn = (text, fn) => { const b = document.createElement('button'); b.textContent = text; b.onclick = fn; body.appendChild(b); return b; };
  if (caseTool === 'cut') {
    for (const [id, k] of Object.entries(CUT_KINDS))
      btn(k[0] + (k[1] === 'round' ? '' : ` · ${fmt(k[2])}×${fmt(k[3] || k[2])}`), () => addCut(hit, id));
  } else if (caseTool === 'bms') {
    btn(t('B− здесь (минус сборки)'), () => placeLead3d('leadMinus', hit));
    btn(t('C− здесь'), () => placeLead3d('leadCm', hit));
    btn(t('Балансировочный разъём здесь'), () => placeLead3d('leadBal', hit));
    if (s.leadMinus || s.leadCm || s.leadBal) btn(t('Снять все метки'), () => { s.leadMinus = null; s.leadCm = null; s.leadBal = null; closePick(); persist(); recompute(); say(t('Метки BMS сняты.')); });
  } else btn(t('Ушко крепления здесь'), () => addEar(hit));
  btn(t('Отмена'), closePick);
  $('pick').hidden = false;
  const r = $('wrap').getBoundingClientRect(), pw = $('pick').offsetWidth, ph = $('pick').offsetHeight;
  $('pick').style.left = Math.min(Math.max(6, mx + 8), Math.max(6, r.width - pw - 6)) + 'px';
  $('pick').style.top = Math.min(Math.max(6, my - 16), Math.max(6, r.height - ph - 6)) + 'px';
  draw();
}
/* метка BMS по клику на корпусе: в системе сборки (вычитаем сдвиг сборки в корпусе) */
function placeLead3d(key, hit) {
  setLead(key, { x: hit.p[0], y: hit.p[1], z: hit.p[2] - caseOff() });
  closePick(); persist(); recompute();
  const name = LEAD_INFO[key][0];
  LOG(t('контакты'), name + t(' на корпусе · ') + hit.face + (hit.edge ? ' ' + hit.edge : '') + ' · ' + Math.round(hit.p[0]) + '×' + Math.round(hit.p[1]));
  const ws = key === 'leadBal' ? wireSummary() : null;
  say(name + t(' отмечен') + (s.bmsX != null ? t(' и едет вместе с платой.') : '.') + (ws ? t` Самый длинный провод B${ws.max.i}: ${fmt(ws.max.total)} мм.` : ''));
}
function addCut(hit, kind) {
  const line = hit.face === 'side' ? `side ${hit.edge} ${Math.round(hit.u)} ${Math.round(hit.v)} ${kind}`
    : `${hit.face} ${Math.round(hit.x)} ${Math.round(hit.y)} ${kind}`;
  s.c_cuts = (s.c_cuts ? s.c_cuts.replace(/\s+$/, '') + '\n' : '') + line;
  $('c_cuts').value = s.c_cuts;
  closePick(); persist(); renderCuts(); buildCase();
}
function addEar(hit) {
  if (hit.face !== 'side') { say(t('Ушко ставится на стенку, а не на крышку.')); closePick(); return; }
  s.c_ears = (s.c_ears ? s.c_ears.replace(/\s+$/, '') + '\n' : '') + `${hit.edge} ${Math.round(hit.u)}`;
  $('c_ears').value = s.c_ears;
  closePick(); persist(); renderCuts(); buildCase();
}
/* список вырезов и ушек: номера совпадают с метками на корпусе */
function renderCuts() {
  const cuts = parseCuts(s.c_cuts), ears = parseEars(s.c_ears);
  const rows = [];
  cuts.forEach((c, i) => {
    const name = c.kind ? CUT_KINDS[c.kind][0] : `${c.shape === 'round' ? 'Ø' : ''}${fmt(c.w)}${c.shape === 'round' ? '' : '×' + fmt(c.h)}`;
    const where = c.face === 'side' ? t`С${c.edge} · ${fmt(c.u == null ? 0 : c.u)} мм · h ${fmt(c.v == null ? 0 : c.v)}`
      : `${c.face === 'top' ? t('крышка') : t('дно')} · ${fmt(c.x)}×${fmt(c.y)}`;
    rows.push(t`<div><span>В${i + 1} ${name} — ${where}</span><button data-delcut="${c.line}">×</button></div>`);
  });
  ears.forEach((e, i) => rows.push(t`<div><span>У${i + 1} — сторона ${e.edge}${e.u != null ? ', ' + fmt(e.u) + t(' мм') : ''}</span><button data-delear="${e.line}">×</button></div>`));
  $('cutList').innerHTML = rows.join('') || t('<div style="color:var(--dim)">Вырезов и ушек нет</div>');
  $('cutList').querySelectorAll('[data-delcut]').forEach(b => b.onclick = () => {
    const ls = s.c_cuts.split('\n'); ls.splice(+b.dataset.delcut, 1); s.c_cuts = ls.join('\n'); $('c_cuts').value = s.c_cuts;
    persist(); renderCuts(); if (caseRes) buildCase();
  });
  $('cutList').querySelectorAll('[data-delear]').forEach(b => b.onclick = () => {
    const ls = s.c_ears.split('\n'); ls.splice(+b.dataset.delear, 1); s.c_ears = ls.join('\n'); $('c_ears').value = s.c_ears;
    persist(); renderCuts(); if (caseRes) buildCase();
  });
}
function selectLine(kind, line) {
  if (line == null) return;
  const ta = kind === 'ear' ? $('c_ears') : $('c_cuts'), ls = ta.value.split('\n');
  let start = 0;
  for (let i = 0; i < line && i < ls.length; i++) start += ls[i].length + 1;
  ta.focus(); ta.setSelectionRange(start, start + (ls[line] || '').length);
  say(t`Строка ${line + 1} в списке вырезов.`);
}
/* попали ли в метку на корпусе */
function hitMark(mx, my) {
  if (!caseRes || !caseRes.info || !scene || !s.c_marks) return null;
  const C = cam3d($('wrap').clientWidth, $('wrap').clientHeight, scene.center, scene.size);
  let best = null;
  for (const m of caseRes.info.marks) {
    const q = C.pr(m.p), d = Math.hypot(q[0] - mx, q[1] - my - 15);
    if (d < 14 && (!best || d < best.d)) best = { d, m };
  }
  return best ? best.m : null;
}
const PROFILES = {
  straight: { c_taper: 0, c_tilt: 0, c_fillet: 2.4, c_split: 0.5, c_wall: 2.4, c_corner: 8 },
  hailong: { c_taper: 1.4, c_tilt: 22, c_fillet: 2.4, c_split: 0.82, c_wall: 2.4, c_corner: 10 },
  frame: { c_taper: 0.6, c_tilt: 0, c_fillet: 2.4, c_split: 0.5, c_wall: 2.6, c_corner: 6 },
};
function setCaseTool(t) {
  caseTool = t;
  document.querySelectorAll('[data-casetool]').forEach(b => b.classList.toggle('on', b.dataset.casetool === t));
  if (t === 'view') hoverHit = null;
  cv.style.cursor = t === 'view' ? '' : 'crosshair';
  $('pick').hidden = true; pickHit = null;
  draw();
}
document.querySelectorAll('[data-casetool]').forEach(b => b.onclick = () => setCaseTool(b.dataset.casetool));
/* сворачиваемые панели: левая, правая и окно размеров стороны; состояние помним */
(function () {
  const sel = $('lang'); sel.value = I18N.pref;
  sel.onchange = () => { persist(); I18N.set(sel.value); location.reload(); };
})();
(function () {
  let ui = {}; try { ui = JSON.parse(localStorage.getItem('bbui') || '{}'); } catch (e) { }
  const save = () => { try { localStorage.setItem('bbui', JSON.stringify(ui)); } catch (e) { } };
  const apply = () => {
    document.body.classList.toggle('noL', !!ui.noL); document.body.classList.toggle('noR', !!ui.noR);
    $('tgL').classList.toggle('off', !!ui.noL); $('tgR').classList.toggle('off', !!ui.noR);
    $('dim').classList.toggle('min', !!ui.dimMin);
    setTimeout(() => draw(), 0);
  };
  $('tgL').onclick = () => { ui.noL = !ui.noL; save(); apply(); };
  $('tgR').onclick = () => { ui.noR = !ui.noR; save(); apply(); };
  $('dimTitle').onclick = () => { ui.dimMin = !ui.dimMin; save(); apply(); };
  apply();
})();
$('cBuild').onclick = async () => { await buildCase(); if (view !== 'case') setView('case'); };
$('cFit').onclick = () => fitCase();
$('cutKind').innerHTML = Object.entries(CUT_KINDS).map(([id, k]) => `<option value="${id}">${k[0]}</option>`).join('');
$('cutAdd').onclick = () => {
  const hit = pickHit || { face: 'side', edge: 1, u: caseRes && caseRes.info.sides[0] ? caseRes.info.sides[0].L / 2 : 100, v: 40 };
  addCut(hit, $('cutKind').value);
};
async function caseExport(ext) {
  if (!caseRes) await buildCase();
  if (!caseRes) return;
  const enc = new TextEncoder(), files = [];
  say(t('Готовлю файлы…')); await new Promise(r => setTimeout(r, 20));
  for (const p of caseRes.print) files.push([`${p.name}.${ext}`, ext === 'stl' ? window.Enclosure.stl(p.mesh) : enc.encode(window.Enclosure.step(p.mesh, p.name))]);
  download(base() + `_case_${ext}.zip`, zip(files));
  say(t`Файлов: ${files.length}. Крышка уже перевёрнута для печати (потолком вниз).` + (ext === 'step' ? t(' STEP — плоские грани, замкнутое тело (мм).') : ''));
}
$('cxs').onclick = () => caseExport('stl');
$('cxp').onclick = () => caseExport('step');

/* ---------- медные шины: островки для вырезания ---------- */
function busBox(data) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, any = false;
  for (const d of data) for (const p of d.pieces) for (const poly of p) for (const q of poly) {
    any = true; x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y);
  }
  return any ? { x0, y0, x1, y1 } : null;
}
function busSVG() {
  const data = busData(), bb = busBox(data);
  if (!bb) { say(t('Шин нет: в группах нет соседних банок.')); return; }
  const pad = 12, gap = 45, w = bb.x1 - bb.x0, h = bb.y1 - bb.y0;
  const W = w + 2 * pad, H = 2 * (h + 2 * pad) + gap, f = v => v.toFixed(2);
  const out = ['<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(W)}mm" height="${f(H)}mm" viewBox="0 0 ${f(W)} ${f(H)}">`];
  data.forEach((d, k) => {
    if (!d.pieces.length) return;
    const oy = pad + (k ? h + 2 * pad + gap : 0), paths = [];
    const tags = [];
    d.pieces.forEach((p, n) => {
      let top = 1e9, left = 1e9;
      for (const poly of p) {
        paths.push('M' + poly.map(q => `${f(pad + q.x - bb.x0)} ${f(oy + (bb.y1 - q.y))}`).join(' L') + ' Z');
        for (const q of poly) { top = Math.min(top, oy + (bb.y1 - q.y)); left = Math.min(left, pad + q.x - bb.x0); }
      }
      // подпись отдельным слоем и цветом: при вырезании её легко отключить
      tags.push(`<text x="${f(left)}" y="${f(top - 1.5)}" font-family="sans-serif" font-size="3.5">${busLabel(d, n)}</text>`);
    });
    out.push(`<g fill="none" stroke="#000000" stroke-width="0.2" stroke-linejoin="round"><path d="${paths.join(' ')}" fill-rule="evenodd"/></g>`);
    out.push(`<g id="labels" fill="#1a5fb4" stroke="none">${tags.join('')}</g>`);
    out.push(t`<text x="${pad}" y="${f(oy - 4)}" font-family="sans-serif" font-size="4">${d.bottom ? t('Нижняя сторона') : t('Верхняя сторона')}, ширина шины ${s.busW} мм</text>`);
  });
  out.push('</svg>');
  download(base() + '_shiny.svg', out.join('\n'), 'image/svg+xml');
  say(t`SVG шин: ${data.reduce((t, d) => t + d.pieces.length, 0)} островков. Масштаб 1:1, мм.`);
}
function busDXF() {
  const data = busData(), bb = busBox(data);
  if (!bb) { say(t('Шин нет: в группах нет соседних банок.')); return; }
  const pad = 12, gap = 45, w = bb.x1 - bb.x0, h = bb.y1 - bb.y0;
  const out = ['0', 'SECTION', '2', 'ENTITIES'];
  data.forEach((d, k) => {
    const oy = pad + (k ? h + 2 * pad + gap : 0);
    d.pieces.forEach((p, n) => {
      let top = -1e9, left = 1e9;
      for (const poly of p) {
        out.push('0', 'LWPOLYLINE', '8', d.bottom ? 'BOTTOM' : 'TOP', '90', String(poly.length), '70', '1');
        for (const q of poly) {
          out.push('10', (pad + q.x - bb.x0).toFixed(3), '20', (oy + (q.y - bb.y0)).toFixed(3));
          top = Math.max(top, oy + (q.y - bb.y0)); left = Math.min(left, pad + q.x - bb.x0);
        }
      }
      // подпись на отдельном слое LABELS (в DXF только латиница: G = группа)
      out.push('0', 'TEXT', '8', 'LABELS', '10', left.toFixed(3), '20', (top + 1.5).toFixed(3), '40', '3', '1', 'G' + d.groups[n].join('+'));
    });
  });
  out.push('0', 'ENDSEC', '0', 'EOF');
  download(base() + '_shiny.dxf', out.join('\n'), 'application/dxf');
  say(t`DXF шин: ${data.reduce((t, d) => t + d.pieces.length, 0)} островков. Слои TOP и BOTTOM, мм.`);
}
const busLabel = (d, n) => t`Гр. ${d.groups[n].join('+')}`;
/* PDF шин: островки раскладываются на листы A4 целиком, а не режутся по границам листов.
   Каждый островок поворачивается так, чтобы описанный прямоугольник был минимальным, затем
   прямоугольники плотно укладываются на листы (MaxRects, ещё и с поворотом на 90°); верх и
   низ могут делить лист — сторона указана в подписи. Островок крупнее листа режется по листам. */
function busPDF() {
  const data = busData();
  const FX = 10, FY = 18, PW = 190, PH = 265, GAP = 3, LH = 6; // поле листа, зазор, высота под подпись, мм
  const items = [];
  for (const d of data) d.pieces.forEach((p, n) => {
    // угол, при котором прямоугольник вокруг островка наименьшей площади
    let best = null;
    for (let deg = 0; deg < 90; deg += 3) {
      const c = Math.cos(deg * Math.PI / 180), sn = Math.sin(deg * Math.PI / 180);
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const poly of p) for (const q of poly) {
        const X = q.x * c - q.y * sn, Y = q.x * sn + q.y * c;
        x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y);
      }
      const area = (x1 - x0) * (y1 - y0);
      if (!best || area < best.area - 1e-6) best = { deg, c, sn, x0, y0, x1, y1, area };
    }
    items.push({ bottom: d.bottom, p, label: `${busLabel(d, n)} (${d.bottom ? t('низ') : t('верх')})`, r: best, w: best.x1 - best.x0, h: best.y1 - best.y0 });
  });
  if (!items.length) { say(t('Шин нет: в группах нет соседних банок.')); return; }

  // MaxRects: свободные прямоугольники, выбор по наименьшему остатку по короткой стороне
  const pack = order => {
    const bins = [], big = [];
    const newBin = () => { const b = { free: [{ x: 0, y: 0, w: PW + GAP, h: PH + GAP }], placed: [] }; bins.push(b); return b; };
    for (const it of order) {
      const tryBin = b => {
        let hit = null;
        for (const f of b.free) for (const rot of [false, true]) {
          const w = (rot ? it.h : it.w) + GAP, h = (rot ? it.w : it.h) + LH + GAP;
          if (w > f.w + 1e-9 || h > f.h + 1e-9) continue;
          const sc = Math.min(f.w - w, f.h - h), sc2 = Math.max(f.w - w, f.h - h);
          if (!hit || sc < hit.sc || (sc === hit.sc && sc2 < hit.sc2)) hit = { f, rot, w, h, sc, sc2 };
        }
        return hit;
      };
      let b = null, hit = null;
      for (const cand of bins) { const h = tryBin(cand); if (h && (!hit || h.sc < hit.sc)) { hit = h; b = cand; } }
      if (!hit) { b = newBin(); hit = tryBin(b); }
      if (!hit) { bins.pop(); big.push(it); continue; } // не влезает даже на пустой лист
      const r = { x: hit.f.x, y: hit.f.y, w: hit.w, h: hit.h };
      b.placed.push({ it, x: r.x, y: r.y, rot: hit.rot });
      const next = [];
      for (const f of b.free) {
        if (r.x >= f.x + f.w || r.x + r.w <= f.x || r.y >= f.y + f.h || r.y + r.h <= f.y) { next.push(f); continue; }
        if (r.x > f.x) next.push({ x: f.x, y: f.y, w: r.x - f.x, h: f.h });
        if (r.x + r.w < f.x + f.w) next.push({ x: r.x + r.w, y: f.y, w: f.x + f.w - r.x - r.w, h: f.h });
        if (r.y > f.y) next.push({ x: f.x, y: f.y, w: f.w, h: r.y - f.y });
        if (r.y + r.h < f.y + f.h) next.push({ x: f.x, y: r.y + r.h, w: f.w, h: f.y + f.h - r.y - r.h });
      }
      b.free = next.filter((f, k) => f.w > 1 && f.h > 1 && !next.some((g, m) => m !== k && g.x <= f.x && g.y <= f.y && g.x + g.w >= f.x + f.w && g.y + g.h >= f.y + f.h && (g.x !== f.x || g.y !== f.y || g.w !== f.w || g.h !== f.h || m < k)));
    }
    return { bins, big };
  };
  // несколько порядков подачи — берём тот, что даёт меньше листов (потом — меньше занятой высоты)
  const orders = [it => it.w * it.h, it => Math.max(it.w, it.h), it => it.h, it => it.w].map(k => items.slice().sort((p, q) => k(q) - k(p)));
  let res = null;
  for (const o of orders) {
    const r = pack(o), used = r.bins.reduce((t, b) => t + b.placed.reduce((u, pl) => u + pl.it.w * pl.it.h, 0), 0);
    if (!res || r.bins.length < res.r.bins.length) res = { r, used };
  }
  const sheets = res.r.bins.map(b => ({ placed: b.placed }));
  for (const it of res.r.big) { // крупные: режем по листам, как раньше
    const nx = Math.ceil(it.w / PW), ny = Math.ceil((it.h + LH) / PH);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) sheets.push({ big: it, i, j, nx, ny });
  }
  const pages = [];
  sheets.forEach((sh, n) => {
    const q = page(), K = q.K;
    q.g.save(); q.g.beginPath(); q.g.rect(FX * K, FY * K, PW * K, PH * K); q.g.clip();
    const drawIt = (it, ox, oy, rot) => {
      const r = it.r, W = it.w;
      const map = pt => {
        const X = pt.x * r.c - pt.y * r.sn, Y = pt.x * r.sn + pt.y * r.c;
        const u = X - r.x0, v = r.y1 - Y;
        return rot ? [ox + v, oy + W - u] : [ox + u, oy + v];
      };
      for (const poly of it.p) {
        q.g.beginPath();
        poly.forEach((pt, idx) => { const [px, py] = map(pt); idx ? q.g.lineTo(px * K, py * K) : q.g.moveTo(px * K, py * K); });
        q.g.closePath(); q.g.fillStyle = 'rgba(200,113,55,.25)'; q.g.fill();
        q.g.strokeStyle = '#7a3f18'; q.g.lineWidth = 1; q.g.stroke();
      }
      q.text(it.label, ox, oy - 1.5, 3.4, true);
    };
    if (sh.big) drawIt(sh.big, FX - sh.i * PW, FY + LH - sh.j * PH, false);
    else for (const pl of sh.placed) drawIt(pl.it, FX + pl.x, FY + pl.y + LH, pl.rot);
    q.g.restore();
    q.g.strokeStyle = '#999'; q.g.setLineDash([8, 8]); q.g.strokeRect(FX * K, FY * K, PW * K, PH * K); q.g.setLineDash([]);
    q.text(t`Медные шины 1:1, лист ${n + 1} из ${sheets.length}. Ширина ${s.busW} мм. Островки повёрнуты для экономии места.` + (sh.big ? t` Крупный островок: часть ${sh.i + 1}×${sh.j + 1} из ${sh.nx}×${sh.ny}.` : ''), 10, 8, 3.2);
    q.g.fillStyle = '#000'; q.g.fillRect(10 * K, 12 * K, 100 * K, .5 * K); q.g.fillRect(10 * K, 10 * K, .5 * K, 4 * K); q.g.fillRect(110 * K, 10 * K, .5 * K, 4 * K);
    q.text(t('контрольный отрезок 100 мм'), 114, 13.5, 3);
    pages.push(q.c);
  });
  download(base() + '_shiny.pdf', pdf(pages));
  say(t`PDF шин готов, листов: ${pages.length}, островков: ${items.length}. Каждый островок целиком на листе и подписан группами. Печатать в масштабе 100%.`);
}
$('busSvg').onclick = busSVG;
$('busDxf').onclick = busDXF;
$('busPdf').onclick = busPDF;

/* ---------- файлы ---------- */
function download(name, data, type = 'application/octet-stream') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  LOG(t('файл'), t`скачивается ${name} (${data && data.size != null ? data.size : data && data.length} б)`);
}
const base = () => `${s.S}S${s.P}P_${s.preset === 'custom' ? s.d : s.preset}`;
const say = t => $('msg').textContent = t;
function ready() { if (!holderCells().length) { say(t('Нет ни одной банки в сборке.')); return false; } return true; }
$('xb').onclick = () => { if (!ready()) return; const M = getMesh(); download(base() + '_holder_bottom.stl', Geom.stl(M.tri)); say(M.parts > 1 ? t`Внимание: холдер состоит из ${M.parts} несвязанных кусков.` : t('STL готов.')); };
$('xt').onclick = () => { if (!ready()) return; download(base() + '_holder_top.stl', Geom.stl(getMesh().tri, true)); say(t('STL готов. Печатайте бортиком вниз, при сборке переверните.')); };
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
    const M = Geom.holderMesh(cells, s, ids), b = Geom.bbox([].concat.apply([], M.tri).map(p => ({ x: p[0], y: p[1] })));
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    if (!((w <= s.bx && h <= s.by) || (w <= s.by && h <= s.bx))) over = true;
    files.push([`bottom_part${i + 1}.stl`, Geom.stl(M.tri)], [`top_part${i + 1}.stl`, Geom.stl(M.tri, true)]);
  });
  download(base() + '_holder_parts.zip', zip(files));
  say(t`Частей: ${parts.length}.` + (over ? t(' Некоторые всё ещё больше стола — проверьте в слайсере.') : t(' Стыки склеиваются: общая стенка поделена пополам.')));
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
  p.text(t`Батарея ${s.S}S${s.P}P`, 10, 15, 7, true);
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
  p.text(t('Верхняя сторона: лента и полярность'), 10, 12, 5, true); drawBox(p, 15, 130, 'top');
  p.text(t('Нижняя сторона (вид снизу)'), 10, 155, 5, true); drawBox(p, 158, 130, 'bot');
  pages.push(p.c);
  p = page();
  p.text(t('Порядок соединения и балансировочные провода'), 10, 15, 5, true);
  const wsum = wireSummary(), wl = {}; if (wsum) wsum.w.forEach(x => wl[x.i] = x.total);
  if (wsum) p.text(t`Длины с запасом ${fmt(+s.balSlack || 0)} мм; самый длинный B${wsum.max.i} — ${fmt(wsum.max.total)} мм, всего ${fmt(wsum.sum / 1000, 2)} м`, 10, 21, 3.4, true);
  for (let i = 0; i <= s.S && i < 80; i++) {
    const where = i === 0 ? t('B0 (B−): минус группы 1, сверху') : i === s.S ? t`B${i} (B+): плюс группы ${i}, ${i % 2 ? t('снизу') : t('сверху')}`
      : t`B${i}: стык групп ${i} и ${i + 1}, ${i % 2 ? t('снизу') : t('сверху')}, ≈${fmt(i * s.vnom, 1)} В от B0`;
    p.text(where + (wl[i] != null ? t` — провод ${fmt(wl[i])} мм` : ''), 10 + (i > 40 ? 100 : 0), 27 + (i % 41) * 6, 3.4);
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
    q.text(t`Шаблон 1:1, лист ${i + 1}×${j + 1} из ${nx}×${ny}. Печатать в масштабе 100%.`, 10, 8, 3.5);
    q.g.fillStyle = '#000'; q.g.fillRect(10 * K, 12 * K, 100 * K, .5 * K); q.g.fillRect(10 * K, 10 * K, .5 * K, 4 * K); q.g.fillRect(110 * K, 10 * K, .5 * K, 4 * K);
    q.text(t('контрольный отрезок 100 мм'), 114, 13.5, 3);
    pages.push(q.c);
  }
  download(base() + '.pdf', pdf(pages));
  say(t`PDF готов, страниц: ${pages.length}.`);
};
$('save').onclick = () => download(base() + '.json', JSON.stringify({ s, manual }, null, 1), 'application/json');
$('open').onclick = () => $('file').click();
$('file').onchange = async e => {
  try { const j = JSON.parse(await e.target.files[0].text()); const n = { ...DEF }; for (const k in DEF) if (k in j.s && (DEF[k] === null || typeof j.s[k] === typeof DEF[k])) n[k] = j.s[k]; if (!Array.isArray(n.cons)) n.cons = []; n.cons = n.cons.filter(c => c && ['h', 'v', 'len', 'ang', 'rel'].includes(c.t) && Number.isInteger(c.e)).map(c => ({ t: c.t, e: c.e, ...(c.f !== undefined ? { f: +c.f } : {}), ...(c.val !== undefined ? { val: +c.val } : {}) })); Object.assign(s, n); manual = j.manual || null; recompute(); say(t('Проект открыт.')); }
  catch (err) { say(t('Не удалось прочитать файл проекта.')); }
  e.target.value = '';
};
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => draw()).observe($('wrap'));
else addEventListener('resize', () => draw());
/* крюк для отладки из консоли и автотестов */
window.__bb = { leadW, setLead, s, rot, cam, setView, setCaseTool, rebuild: buildCase, pick: pick3d, render: paint, get tf() { return tf; }, get L() { return L; }, get group() { return group; }, get nb() { return nb; }, get case() { return caseRes; }, get scene() { return scene; } };
$('diag').onclick = () => { LOG(t('журнал'), t('открыт вручную')); window.DIAG ? window.DIAG.show(t('Журнал приложения')) : say(t('Журнал недоступен.')); };
$('bmsToMinus').onclick = () => {
  if (!bmsOn()) { say(t('BMS не учитывается.')); return; }
  bmsManual = false; bmsPlacedFor = null; recompute();
  const l = leadToBms() ? leadLengths() : null;
  say(l ? t`Плата поставлена к минусу: B− ${fmt(l.minus)} мм, B+ ${fmt(l.plus)} мм.` : t('Не нашёл, где поставить плату внутри контура.'));
};
try {
  renderCuts();
  recompute();
  window.APP_READY = true;
  LOG(t('старт'), t('интерфейс готов'));
} catch (e) {
  LOG(t('старт'), t('ОШИБКА: ') + (e && (e.stack || e.message || e)));
  if (window.DIAG) window.DIAG.fail(t('Ошибка запуска: ') + (e && e.message));
}
})();
