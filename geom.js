/* Геометрия: контур, раскладка, группы S/P, сетка холдера, STL */
(function (root) {
const C = root.ClipperLib || require('clipper-lib');
const earcut = root.earcut || require('earcut');
const SC = 10000;

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function inPoly(p, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
function edgeDist(p, poly) {
  let m = 1e9;
  for (let i = 0; i < poly.length; i++) m = Math.min(m, segDist(p, poly[i], poly[(i + 1) % poly.length]));
  return m;
}
const bbox = pts => {
  const b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
  for (const p of pts) { if (p.x < b.x0) b.x0 = p.x; if (p.x > b.x1) b.x1 = p.x; if (p.y < b.y0) b.y0 = p.y; if (p.y > b.y1) b.y1 = p.y; }
  return b;
};
function circleRectHit(p0, r, k) {
  // k.a — поворот прямоугольника вокруг центра, градусы
  const a = -(k.a || 0) * Math.PI / 180, cx = k.x + k.w / 2, cy = k.y + k.h / 2;
  const p = { x: cx + (p0.x - cx) * Math.cos(a) - (p0.y - cy) * Math.sin(a), y: cy + (p0.x - cx) * Math.sin(a) + (p0.y - cy) * Math.cos(a) };
  const x = Math.max(k.x, Math.min(p.x, k.x + k.w)), y = Math.max(k.y, Math.min(p.y, k.y + k.h));
  return Math.hypot(p.x - x, p.y - y) < r - 1e-6;
}

/* Параметры раскладки из настроек */
function metrics(s) {
  const ri = s.d / 2 + s.fit;
  if (s.pack === 'holder') {
    return { ri, ro: Math.min(ri + s.wall, Math.min(s.hx, s.hy) / 2), px: s.hx, py: s.hy };
  }
  const p = s.d + 2 * s.fit + s.wall + s.gap;
  return { ri, ro: ri + s.wall, px: p, py: p };
}

/* Помещается ли посадочное место с центром p */
function fits(p, s, m, poly, keep) {
  const cl = s.clear;
  if (s.pack === 'holder') {
    const hw = s.hx / 2, hh = s.hy / 2;
    for (const [dx, dy] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh], [0, -hh], [0, hh], [-hw, 0], [hw, 0]]) {
      const q = { x: p.x + dx, y: p.y + dy };
      if (!inPoly(q, poly) || edgeDist(q, poly) < cl - 1e-6) return false;
    }
    for (const v of poly) if (Math.abs(v.x - p.x) < hw + cl - 1e-6 && Math.abs(v.y - p.y) < hh + cl - 1e-6) return false;
    if (keep && circleRectHit(p, Math.min(hw, hh), keep)) return false;
    return true;
  }
  if (!inPoly(p, poly) || edgeDist(p, poly) < m.ro + cl - 1e-6) return false;
  if (keep && circleRectHit(p, m.ro, keep)) return false;
  return true;
}

/* Подбор угла и сдвига решётки для максимума мест */
function layout(s, poly, keep) {
  const m = metrics(s), bb = bbox(poly);
  const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
  const R = Math.hypot(bb.x1 - bb.x0, bb.y1 - bb.y0) / 2 + Math.max(m.px, m.py);
  const hex = s.pack === 'hex';
  let angles = [0];
  if (hex) angles = [0, 90];
  if (s.pack !== 'holder' && s.autoAngle) {
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const g = ((Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI) % 180 + 180) % 180;
      if (angles.length < 10 && !angles.some(x => Math.abs(x - g) < 1)) angles.push(g);
    });
  }
  const px = m.px, py = hex ? m.px * Math.sqrt(3) / 2 : m.py;
  if ((2 * R / px) * (2 * R / py) > 6000) return { cells: [], m, angle: 0, tooBig: true };
  const place = (ang, ox, oy) => {
    const a = ang * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const cells = [];
    const nr = Math.ceil(R / py) + 2, nc = Math.ceil(R / px) + 2;
    for (let r = -nr; r <= nr; r++) for (let c = -nc; c <= nc; c++) {
      const u = c * px + ox + (hex && (r & 1) ? px / 2 : 0), v = r * py + oy;
      const p = { x: cx + u * ca - v * sa, y: cy + u * sa + v * ca };
      if (fits(p, s, m, poly, keep)) cells.push({ x: p.x, y: p.y, u, v, r, c });
    }
    return cells;
  };
  // период решётки по сдвигу: по u — шаг, по v — строка (для сот две строки: чётность)
  const perU = px, perV = py * (hex ? 2 : 1);
  let best = null;
  const tops = []; // лучшие грубые кандидаты по каждому углу — их уточним мелкой сеткой
  for (const ang of angles) {
    // базовые сдвиги: равномерная сетка + прижим к углам габарита
    const offs = [];
    const n = 8;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) offs.push([i / n * perU, j / n * perV]);
    if (Math.abs(ang % 90) < .01) {
      const hw = s.pack === 'holder' ? s.hx / 2 : m.ro, hh = s.pack === 'holder' ? s.hy / 2 : m.ro;
      const swap = Math.abs(ang - 90) < .01;
      const X = bb.x0 + s.clear + hw - cx, Y = bb.y0 + s.clear + hh - cy;
      const X2 = bb.x1 - s.clear - hw - cx, Y2 = bb.y1 - s.clear - hh - cy;
      for (const x of [X, X2]) for (const y of [Y, Y2]) offs.push(swap ? [y, -x] : [x, y]);
    }
    const scored = [];
    for (const [ox, oy] of offs) {
      const cells = place(ang, ox, oy);
      scored.push({ n: cells.length, ang, ox, oy });
      if (!best || cells.length > best.cells.length) best = { cells, angle: ang, ox, oy };
    }
    scored.sort((p, q) => q.n - p.n);
    tops.push(...scored.slice(0, 3));
  }
  // грубая сетка 8×8 пропускает точные сдвиги, при которых к краю влезает ещё ряд:
  // у треугольников и произвольных контуров это даёт +1…2 места. Уточняем у лучших.
  if (!s.noRefine) {
    const around = (t, du, dv, K) => {
      for (let i = -K; i <= K; i++) for (let j = -K; j <= K; j++) {
        if (!i && !j) continue;
        const ox = t.ox + i * du / K, oy = t.oy + j * dv / K, cells = place(t.ang, ox, oy);
        if (cells.length > best.cells.length) best = { cells, angle: t.ang, ox, oy };
      }
    };
    const top = best.cells.length;
    for (const t of tops) if (t.n >= top - 4) around(t, perU / 8, perV / 8, 3);
    // дальше сужаем окно вокруг лучшего: точный сдвиг ищется в несколько уровней
    for (let lv = 1; lv <= 2; lv++) around({ ang: best.angle, ox: best.ox, oy: best.oy }, perU / 8 / Math.pow(3, lv), perV / 8 / Math.pow(3, lv), 3);
  }
  delete best.ox; delete best.oy;
  best.m = m;
  return best;
}

function neighbours(cells, m, pack) {
  const lim = (pack === 'hex' ? m.px : Math.max(m.px, m.py)) * 1.12;
  return cells.map((a, i) => cells.map((b, j) => j).filter(j => {
    if (j === i) return false;
    const b = cells[j];
    if (pack === 'holder') {
      const du = Math.abs(a.u - b.u), dv = Math.abs(a.v - b.v);
      return (du < m.px * 1.1 && dv < .1) || (dv < m.py * 1.1 && du < .1);
    }
    return dist(a, b) <= lim;
  }));
}
function connected(ids, nb) {
  if (!ids.length) return true;
  const set = new Set(ids), seen = new Set([ids[0]]), q = [ids[0]];
  while (q.length) for (const j of nb[q.pop()]) if (set.has(j) && !seen.has(j)) { seen.add(j); q.push(j); }
  return seen.size === set.size;
}

/* Оценка разбиения: group[i] = 0..S-1 или -1 */
function evaluate(group, S, P, nb) {
  const G = Array.from({ length: S }, () => []);
  group.forEach((g, i) => { if (g >= 0 && g < S) G[g].push(i); });
  const broken = [], wrong = [], links = [];
  G.forEach((ids, g) => {
    if (ids.length !== P) wrong.push(g);
    if (!connected(ids, nb)) broken.push(g);
  });
  for (let g = 0; g + 1 < S; g++) {
    let n = 0;
    for (const i of G[g]) for (const j of nb[i]) if (group[j] === g + 1) n++;
    links.push(n);
  }
  let maxStep = 0;
  group.forEach((g, i) => { if (g >= 0) for (const j of nb[i]) if (group[j] >= 0) maxStep = Math.max(maxStep, Math.abs(group[j] - g)); });
  // параллельные контакты внутри групп: сколько банок не касаются всех P-1 соседей
  const parDeg = new Array(group.length).fill(0);
  group.forEach((gg, i) => { if (gg >= 0) for (const j of nb[i]) if (group[j] === gg) parDeg[i]++; });
  let parMiss = 0, parMin = P - 1, parEdges = 0;
  G.forEach(ids => ids.forEach(i => { parMin = Math.min(parMin, parDeg[i]); if (parDeg[i] < P - 1) parMiss++; parEdges += parDeg[i]; }));
  parEdges /= 2;
  return { G, broken, wrong, links, maxStep, parMiss, parMin, parEdges };
}

/* Автоподключение: пробуем разные «змейки» и берём лучшую.
   Учитываем, чтобы выводы B− (группа 1) и B+ (группа S) оказались рядом —
   друг с другом или, если задан opts.bms, у платы BMS. */
function autoGroups(cells, m, pack, S, P, opts = {}) {
  const nb = neighbours(cells, m, pack);
  const need = S * P;
  const bms = opts.bms || null;                            // {x,y} — куда сводить выводы
  const WBB = opts.bbWeight != null ? opts.bbWeight : 0.5; // вес расстояния выводов, на мм
  const bbSpan = group => {
    let n1 = 0, x1 = 0, y1 = 0, n2 = 0, x2 = 0, y2 = 0;
    group.forEach((g, i) => {
      if (g === 0) { n1++; x1 += cells[i].x; y1 += cells[i].y; }
      if (g === S - 1) { n2++; x2 += cells[i].x; y2 += cells[i].y; }
    });
    if (!n1 || !n2) return 0;
    const a = { x: x1 / n1, y: y1 / n1 }, b = { x: x2 / n2, y: y2 / n2 };
    if (bms) {
      // плата уже стоит: концы цепочки должны оказаться у её площадок. Цепочку потом
      // читают с любого конца (orientGroups), поэтому берём лучший из двух порядков.
      const mn = bms.minus || bms, pl = bms.plus || bms;
      const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
      return Math.min(d(a, mn) + d(b, pl), d(b, mn) + d(a, pl));
    }
    // сводим концы цепочки (B− и B+) вместе: тогда плата встанет между ними
    // и оба вывода будут короткими
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  let best = null;
  const cands = opts.trace ? [] : null;
  const rowH = pack === 'hex' ? m.px * Math.sqrt(3) / 2 : m.py;
  for (const [major, minor, step] of [['u', 'v', m.px], ['v', 'u', rowH]]) {
    for (let band = 1; band <= Math.min(8, Math.max(P, 2) + 2); band++) {
      for (const dirA of [1, -1]) for (const dirB of [1, -1]) for (const shift of [0, 1, 2, 3]) {
        if (shift >= band) continue;
        const min = Math.min(...cells.map(c => c[major] * dirA));
        const bandOf = c => Math.floor((c[major] * dirA - min) / step / (pack === 'hex' && major === 'u' ? 1 : 1) + shift + 0.25) / band | 0;
        const order = cells.map((c, i) => i).sort((i, j) => {
          const a = cells[i], b = cells[j], ba = bandOf(a), bb = bandOf(b);
          if (ba !== bb) return ba - bb;
          const d = (a[minor] - b[minor]) * dirB * (ba & 1 ? -1 : 1);
          if (Math.abs(d) > .1) return d;
          return (a[major] - b[major]) * dirA;
        });
        const group = new Array(cells.length).fill(-1);
        order.slice(0, need).forEach((i, k) => { group[i] = Math.floor(k / P); });
        const e = evaluate(group, S, P, nb);
        // ниже 2 контактов переход слабый; выше — просто больше лучше
        const weak = e.links.reduce((t, n) => t + Math.max(0, 2 - n), 0);
        const noLink = e.links.filter(n => !n).length;
        const bb = S > 1 ? bbSpan(group) : 0;
        const score = -e.broken.length * 1000 - noLink * 1000 - weak * 10 - e.maxStep * 3
          + e.links.reduce((t, n) => t + Math.min(n, 2 * P), 0) * .1
          + e.parEdges * (opts.parWeight != null ? opts.parWeight : 1) - bb * WBB;
        if (!best || score > best.score) best = { score, group };
        if (cands) cands.push({ score, band, major, minor, dirA, dirB, shift, par: e.parEdges, weak, noLink, broken: e.broken.length, links: e.links.slice() });
      }
    }
  }
  { // плотная плитка — ещё один кандидат: в сетке она даёт ровные переходы
    const g2 = brickGroups(cells, nb, S, P);
    const e = evaluate(g2, S, P, nb);
    const weak2 = e.links.reduce((t, nn) => t + Math.max(0, 2 - nn), 0);
    const noLink2 = e.links.filter(nn => !nn).length;
    const bb2 = S > 1 ? bbSpan(g2) : 0;
    const score2 = -e.broken.length * 1000 - noLink2 * 1000 - weak2 * 10 - e.maxStep * 3
      + e.links.reduce((t, nn) => t + Math.min(nn, 2 * P), 0) * .1
      + e.parEdges * (opts.parWeight != null ? opts.parWeight : 1) - bb2 * WBB;
    if (cands) cands.push({ score: score2, band: 'brick', major: '-', minor: '-', dirA: 0, dirB: 0, shift: 0, par: e.parEdges, weak: weak2, noLink: noLink2, broken: e.broken.length, links: e.links.slice() });
    if (!best || score2 > best.score) best = { score: score2, group: g2 };
  }
  if (cands) globalThis.__cands = cands.sort((a, b) => b.score - a.score);
  return best ? best.group : [];
}

/* ---------- умная расстановка (имитация отжига) ---------- */
function optimizer(nb, S, P, start, seed = 1, cost = null, opts = {}) {
  const n = nb.length, g = start.slice(), T = 2 * P - 1;
  // xorshift32 с малым seed (1, 2, 3…) первые числа отдаёт почти нулевыми и коррелированными
  // между потоками — перемешиваем seed и прогреваем генератор
  let rnd = (Math.imul((seed >>> 0) ^ 0x9E3779B9, 0x85EBCA6B) >>> 0) || 1;
  const rand = () => { rnd ^= rnd << 13; rnd >>>= 0; rnd ^= rnd >>> 17; rnd ^= rnd << 5; rnd >>>= 0; return rnd / 4294967296; };
  for (let w = 0; w < 8; w++) rand();
  const members = Array.from({ length: S }, () => new Set());
  g.forEach((v, i) => { if (v >= 0) members[v].add(i); });
  const links = new Array(S).fill(0); // links[k]: контакты групп k и k+1
  const seen = new Int32Array(n); let mark = 0;
  function comps(k) {
    mark++; let c = 0;
    for (const s of members[k]) {
      if (seen[s] === mark) continue;
      c++; seen[s] = mark; const q = [s];
      while (q.length) for (const j of nb[q.pop()]) if (g[j] === k && seen[j] !== mark) { seen[j] = mark; q.push(j); }
    }
    return c;
  }
  // серия: награда за контакты до P, штраф за недобор до P (квадратичный), жёстко за ноль
  const LS = opts.linkGain != null ? opts.linkGain : 25;
  const LT = 3;
  const LQ = opts.linkPen != null ? opts.linkPen : 0;
  const linkScore = v => (LS * Math.min(v, P) - LQ * Math.pow(Math.max(0, LT - v), 2)) - (v === 0 ? 5000 : 0) - (v === 1 ? (opts.onePen != null ? opts.onePen : 250) : 0);
  const SIZE_W = 400; // группа обязана быть ровно из P банок
  // выводы B−/B+ у платы BMS (или рядом друг с другом)
  const pos = opts.pos || null, bms = opts.bms || null;
  const LEAD_W = opts.leadWeight != null ? opts.leadWeight : 2;
  const sx = new Float64Array(S), sy = new Float64Array(S), cn = new Int32Array(S);
  if (pos) g.forEach((v, i) => { if (v >= 0) { sx[v] += pos[i].x; sy[v] += pos[i].y; cn[v]++; } });
  const cenOf = k => cn[k] ? { x: sx[k] / cn[k], y: sy[k] / cn[k] } : null;
  function leadScore() {
    if (!pos || S < 2) return 0;
    const a = cenOf(0), b = cenOf(S - 1);
    if (!a || !b) return 0;
    if (!bms) return -LEAD_W * Math.hypot(a.x - b.x, a.y - b.y);
    const mn = bms.minus || bms, pl = bms.plus || bms;
    // оба вывода одинаково важны: плата должна стоять между концами цепочки
    return -LEAD_W * (Math.hypot(a.x - mn.x, a.y - mn.y) + Math.hypot(b.x - pl.x, b.y - pl.y));
  }
  function edge(a, b) { // вклад ребра между метками a и b (без связей соседних групп)
    if (a < 0 || b < 0) return 0;
    const d = Math.abs(a - b);
    return 1.5 + (d === 0 ? 4 : d === 1 ? 0 : -0.25 * Math.min(d - 1, 6));
  }
  // параллельная плотность: каждая банка группы должна касаться как минимум
  // min(P-1, 2) соседей — это максимум, достижимый для 4P (ромб или блок),
  // полный «каждая-с-каждой» при 4P в решётке невозможен. Хвост (0–1 сосед)
  // штрафуем сильнее, чтобы не оставалось одиночных банок.
  const PAR_T = Math.max(0, Math.min(P - 1, 2));
  const pen = (d, used) => used ? Math.max(0, PAR_T - d) : 0;
  const PAR_W = opts.parW != null ? opts.parW : 80; // вес нехватки параллельных контактов
  const deg = new Int16Array(n);    // число соседей с той же меткой
  let parPen = 0;
  for (let i = 0; i < n; i++) {
    deg[i] = nb[i].reduce((t, j) => t + (g[j] === g[i] && g[i] >= 0 ? 1 : 0), 0);
    parPen += pen(deg[i], g[i] >= 0);
  }
  let local = 0;
  for (let i = 0; i < n; i++) for (const j of nb[i]) if (j > i) {
    local += edge(g[i], g[j]);
    if (g[i] >= 0 && g[j] >= 0 && Math.abs(g[i] - g[j]) === 1) links[Math.min(g[i], g[j])]++;
  }
  const comp = members.map((_, k) => comps(k));
  let score = local - PAR_W * parPen;
  // чем дальше занятое место от центра сборки, тем хуже: без дыр и островов
  if (cost) g.forEach((v, i) => { if (v >= 0) score -= cost[i]; });
  for (let k = 0; k + 1 < S; k++) score += linkScore(links[k]);
  for (let k = 0; k < S; k++) score -= 2000 * Math.max(0, comp[k] - 1);
  for (let k = 0; k < S; k++) score -= SIZE_W * Math.abs(members[k].size - P);
  score += leadScore();
  let best = g.slice(), bestScore = score;

  const touched = new Map();
  function setLabel(i, v) {
    const old = g[i];
    // параллельная плотность: степень самой клетки и её соседей
    const bdi = deg[i];
    const adi = nb[i].reduce((t, j) => t + (g[j] === v ? 1 : 0), 0);
    parPen += pen(adi, v >= 0) - pen(bdi, old >= 0);
    deg[i] = adi;
    for (const j of nb[i]) {
      const o = g[j];
      if (o >= 0 && (o === old || o === v)) {
        const bdj = deg[j];
        const adj = bdj + (o === v ? 1 : 0) - (o === old ? 1 : 0);
        parPen += pen(adj, true) - pen(bdj, true);
        deg[j] = adj;
      }
      local += edge(v, o) - edge(old, o);
      for (const [x, s] of [[old, -1], [v, 1]]) if (x >= 0 && o >= 0 && Math.abs(x - o) === 1) {
        const k = Math.min(x, o); if (!touched.has(k)) touched.set(k, links[k]); links[k] += s;
      }
    }
    if (old >= 0) {
      members[old].delete(i);
      if (pos) { sx[old] -= pos[i].x; sy[old] -= pos[i].y; cn[old]--; }
    }
    if (v >= 0) {
      members[v].add(i);
      if (pos) { sx[v] += pos[i].x; sy[v] += pos[i].y; cn[v]++; }
    }
    g[i] = v;
  }
  function run(iters, temp0, temp1) {
    for (let it = 0; it < iters; it++) {
      const i = rand() * n | 0;
      let j;
      const r = rand();
      if (r < .55 && nb[i].length) j = nb[i][rand() * nb[i].length | 0];
      else if (r < .85 && nb[i].length) { const m = nb[i][rand() * nb[i].length | 0]; j = nb[m][rand() * nb[m].length | 0]; }
      else j = rand() * n | 0;
      const a = g[i], b = g[j];
      if (a === b) continue;
      const temp = temp0 * Math.pow(temp1 / temp0, it / iters);
      touched.clear();
      const local0 = local, par0 = parPen, lead0 = leadScore();
      const sa0 = a >= 0 ? members[a].size : P, sb0 = b >= 0 ? members[b].size : P;
      setLabel(i, b); setLabel(j, a);
      let delta = local - local0 - PAR_W * (parPen - par0) + (leadScore() - lead0);
      if (cost && (a < 0) !== (b < 0)) delta += a < 0 ? cost[j] - cost[i] : cost[i] - cost[j];
      for (const [k, v] of touched) delta += linkScore(links[k]) - linkScore(v);
      {
        const sa = a >= 0 ? members[a].size : P, sb = b >= 0 ? members[b].size : P;
        delta -= SIZE_W * ((Math.abs(sa - P) + Math.abs(sb - P)) - (Math.abs(sa0 - P) + Math.abs(sb0 - P)));
      }
      const ca = a >= 0 ? comps(a) : 0, cb = b >= 0 ? comps(b) : 0;
      if (a >= 0) delta -= 2000 * (Math.max(0, ca - 1) - Math.max(0, comp[a] - 1));
      if (b >= 0) delta -= 2000 * (Math.max(0, cb - 1) - Math.max(0, comp[b] - 1));
      if (delta >= 0 || rand() < Math.exp(delta / temp)) {
        score += delta;
        if (a >= 0) comp[a] = ca; if (b >= 0) comp[b] = cb;
        if (score > bestScore + 1e-9) { bestScore = score; best = g.slice(); }
      } else {
        const t = new Map(touched);
        setLabel(i, a); setLabel(j, b);
        for (const [k, v] of t) links[k] = v;
      }
    }
  }
  return { run, best: () => best, score: () => bestScore };
}

/* ленты на одной стороне: all — все соседние контакты, eco — последовательные все, параллельные по минимуму */
const plateOf = (g, bottom) => bottom ? Math.floor(g / 2) : Math.floor((g + 1) / 2);
function strips(cells, nb, group, bottom, mode) {
  const out = [], intra = [], root = cells.map((_, i) => i);
  const find = i => root[i] === i ? i : (root[i] = find(root[i]));
  cells.forEach((_, i) => nb[i].forEach(j => {
    if (j < i || group[i] < 0 || group[j] < 0 || plateOf(group[i], bottom) !== plateOf(group[j], bottom)) return;
    if (group[i] === group[j]) intra.push([i, j]); else { out.push([i, j]); root[find(i)] = find(j); }
  }));
  for (const [i, j] of intra) {
    if (mode !== 'eco') out.push([i, j]);
    else if (find(i) !== find(j)) { out.push([i, j]); root[find(i)] = find(j); }
  }
  return out;
}

/* ---------- размеры и привязки сторон, как в CAD ---------- */
function conResiduals(p, cons) {
  const n = p.length;
  const E = e => { const a = p[e % n], b = p[(e + 1) % n]; return { x: b.x - a.x, y: b.y - a.y }; };
  const wrap = d => ((d + Math.PI / 2) % Math.PI + Math.PI) % Math.PI - Math.PI / 2;
  return cons.map(c => {
    const d = E(c.e), L = Math.hypot(d.x, d.y) || 1e-6;
    if (c.t === 'h') return d.y;
    if (c.t === 'v') return d.x;
    if (c.t === 'len') return L - c.val;
    if (c.t === 'ang') return wrap(Math.atan2(d.y, d.x) - c.val * Math.PI / 180) * L;
    const f = E(c.f);
    return wrap(Math.atan2(d.y, d.x) - Math.atan2(f.y, f.x) - c.val * Math.PI / 180) * L;
  });
}
function gauss(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let m = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r;
    [A[i], A[m]] = [A[m], A[i]]; [b[i], b[m]] = [b[m], b[i]];
    if (Math.abs(A[i][i]) < 1e-12) continue;
    for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; if (!f) continue; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let t = b[i]; for (let c = i + 1; c < n; c++) t -= A[i][c] * x[c]; x[i] = Math.abs(A[i][i]) < 1e-12 ? 0 : t / A[i][i]; }
  return x;
}
/* pin — номер точки, которую тянут мышью: её стараемся оставить на месте */
function solve(pts, cons, pin = -1) {
  if (!cons.length) return { pts, ok: true };
  let x0 = [];
  for (const p of pts) { x0.push(p.x, p.y); }
  const N = x0.length;
  const unpack = x => pts.map((_, i) => ({ x: x[2 * i], y: x[2 * i + 1] }));
  let x = x0.slice();
  for (const w of [0.05, 0.005, 0.0002, 0.00001]) {
    const res = v => conResiduals(unpack(v), cons).concat(v.map((q, i) => (q - x0[i]) * w * ([].concat(pin).includes(i >> 1) ? 20 : i < 2 ? 2 : 1)));
    let r = res(x), cost = r.reduce((t, v) => t + v * v, 0), lam = 1e-3;
    for (let it = 0; it < 40; it++) {
      const J = [];
      for (let k = 0; k < N; k++) { const y = x.slice(); y[k] += 1e-5; J.push(res(y).map((v, i) => (v - r[i]) / 1e-5)); }
      const A = J.map((a, i) => J.map((b, j) => a.reduce((t, v, k) => t + v * b[k], 0) + (i === j ? lam : 0)));
      const g = J.map(a => -a.reduce((t, v, k) => t + v * r[k], 0));
      const dx = gauss(A, g), y = x.map((v, i) => v + dx[i]), ry = res(y), cy = ry.reduce((t, v) => t + v * v, 0);
      if (cy < cost) { x = y; r = ry; const done = cost - cy < 1e-10; cost = cy; lam /= 3; if (done) break; }
      else lam *= 10;
    }
  }
  const out = unpack(x);
  const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const n = out.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a = out[i], b = out[i + 1], c = out[j], d = out[(j + 1) % n];
    if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return { pts: out, ok: false };
  }
  const ok = conResiduals(out, cons).every(v => Math.abs(v) < 0.05) && out.every((p, i) => { const q = out[(i + 1) % out.length]; return Math.hypot(p.x - q.x, p.y - q.y) > 1; });
  return { pts: out, ok };
}

/* ---------- 2D булевы операции ---------- */
const IP = p => ({ X: Math.round(p.x * SC), Y: Math.round(p.y * SC) });
const circle = (c, r, n) => Array.from({ length: n }, (_, k) => IP({ x: c.x + r * Math.cos(2 * Math.PI * k / n), y: c.y + r * Math.sin(2 * Math.PI * k / n) }));
function bool(type, subj, clip, tree) {
  const c = new C.Clipper();
  c.StrictlySimple = true;
  c.AddPaths(subj, C.PolyType.ptSubject, true);
  if (clip && clip.length) c.AddPaths(clip, C.PolyType.ptClip, true);
  const out = tree ? new C.PolyTree() : new C.Paths();
  c.Execute(type, out, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return out;
}
function regions(tree) {
  return C.JS.PolyTreeToExPolygons(tree).map(e => ({ outer: e.outer, holes: e.holes }));
}
/* убрать вершины на прямой: earcut их выбрасывает, и в STL остаются щели */
function straighten(path) {
  const p = path.slice();
  for (let i = 0; p.length > 3 && i < p.length;) {
    const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length];
    const len = Math.hypot(c.X - a.X, c.Y - a.Y);
    if (Math.abs((b.X - a.X) * (c.Y - a.Y) - (b.Y - a.Y) * (c.X - a.X)) <= 2 * len) { p.splice(i, 1); i = Math.max(0, i - 1); }
    else i++;
  }
  return p;
}
function orient(path, ccw) {
  if (C.Clipper.Orientation(path) !== ccw) return path.slice().reverse();
  return path;
}

/* Многоугольник Вороного ячейки — для деления на части */
function voronoi(i, cells, m) {
  const c = cells[i], R = Math.max(m.px, m.py) * 3;
  let poly = [{ x: c.x - R, y: c.y - R }, { x: c.x + R, y: c.y - R }, { x: c.x + R, y: c.y + R }, { x: c.x - R, y: c.y + R }];
  cells.forEach((o, j) => {
    if (j === i || dist(c, o) > 2.9 * R) return;
    const mx = (c.x + o.x) / 2, my = (c.y + o.y) / 2, nx = o.x - c.x, ny = o.y - c.y;
    const f = p => (p.x - mx) * nx + (p.y - my) * ny;
    const out = [];
    poly.forEach((a, k) => {
      const b = poly[(k + 1) % poly.length], fa = f(a), fb = f(b);
      if (fa <= 0) out.push(a);
      if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const t = fa / (fa - fb); out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); }
    });
    poly = out;
  });
  return poly;
}

/* ---------- сетка холдера -> треугольники ---------- */
function holderMesh(cells, s, subset) {
  const m = metrics(s), N = 64;
  const nb = neighbours(cells, m, s.pack);
  const solids = [];
  if (s.pack === 'holder') {
    for (const c of cells) {
      const a = c.angle || 0, hw = s.hx / 2 + .004, hh = s.hy / 2 + .004;
      // тонкая рамка по размеру модуля холдера + кольцо
      const sq = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => IP({ x: c.x + x, y: c.y + y }));
      const iw = hw - s.wall, ih = hh - s.wall;
      solids.push(circle(c, Math.max(m.ro, m.ri + .4), N));
      if (iw > 0 && ih > 0) {
        const bar = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => IP({ x: c.x + x, y: c.y + y }));
        solids.push(bar(-hw, -hh, hw, -ih), bar(-hw, ih, hw, hh), bar(-hw, -hh, -iw, hh), bar(iw, -hh, hw, hh));
        const w = s.wall / 2;
        solids.push(bar(-hw, -w, hw, w), bar(-w, -hh, w, hh));
      } else solids.push(sq);
    }
  } else {
    cells.forEach((c, i) => {
      solids.push(circle(c, m.ro, N));
      for (const j of nb[i]) if (j > i) {
        const o = cells[j], d = dist(c, o);
        if (d > 2 * m.ro - 0.4) {
          const nx = -(o.y - c.y) / d * s.wall / 2, ny = (o.x - c.x) / d * s.wall / 2;
          solids.push(orient([{ x: c.x + nx, y: c.y + ny }, { x: o.x + nx, y: o.y + ny }, { x: o.x - nx, y: o.y - ny }, { x: c.x - nx, y: c.y - ny }].map(IP), true));
        }
      }
    });
  }
  let full = bool(C.ClipType.ctUnion, solids.map(p => orient(p, true)));
  const ids = subset || cells.map((_, i) => i);
  if (subset) {
    const vor = bool(C.ClipType.ctUnion, ids.map(i => orient(voronoi(i, cells, m).map(p => { const c = cells[i], d = dist(c, p) || 1; return IP({ x: p.x + (p.x - c.x) / d * .006, y: p.y + (p.y - c.y) / d * .006 }); }), true)));
    full = bool(C.ClipType.ctIntersection, full, vor);
  }
  full = C.Clipper.CleanPolygons(full, 40).filter(p => p.length > 2 && Math.abs(C.Clipper.Area(p)) > 0.05 * SC * SC);
  const lip = Math.min(s.lip, m.ri - 1), lipH = lip > 0 ? Math.min(s.lipH, s.h - .4) : 0;
  const big = ids.map(i => circle(cells[i], m.ri, N));
  const tri = [];
  const V = (p, z) => [p.X / SC, p.Y / SC, z];
  function cap(outer, holes, z, up) {
    const pts = [], flat = [], hi = [];
    for (const p of outer) pts.push(p);
    for (const h of holes) { hi.push(pts.length); for (const p of h) pts.push(p); }
    for (const p of pts) flat.push(p.X / SC, p.Y / SC);
    const idx = earcut(flat, hi, 2);
    // earcut может протянуть ребро мимо вершин на той же прямой — режем такие треугольники
    const B = 5 * SC, grid = new Map();
    for (const p of pts) { const k = Math.floor(p.X / B) + ',' + Math.floor(p.Y / B); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p); }
    const onEdge = (a, b) => {
      const dx = b.X - a.X, dy = b.Y - a.Y, l2 = dx * dx + dy * dy, tol = 1.5 * Math.sqrt(l2);
      for (let i = Math.floor((Math.min(a.X, b.X) - 2) / B); i <= Math.floor((Math.max(a.X, b.X) + 2) / B); i++)
        for (let j = Math.floor((Math.min(a.Y, b.Y) - 2) / B); j <= Math.floor((Math.max(a.Y, b.Y) + 2) / B); j++)
          for (const p of grid.get(i + ',' + j) || []) {
            const t = (p.X - a.X) * dx + (p.Y - a.Y) * dy;
            if (t > 0 && t < l2 && Math.abs(dx * (p.Y - a.Y) - dy * (p.X - a.X)) <= tol && (p.X !== a.X || p.Y !== a.Y) && (p.X !== b.X || p.Y !== b.Y)) return p;
          }
      return null;
    };
    const contour = new Set(), key = (a, b) => a.X < b.X || (a.X === b.X && a.Y < b.Y) ? a.X + ',' + a.Y + ',' + b.X + ',' + b.Y : b.X + ',' + b.Y + ',' + a.X + ',' + a.Y;
    for (const path of [outer, ...holes]) path.forEach((p, i) => contour.add(key(p, path[(i + 1) % path.length])));
    const stack = [];
    for (let k = 0; k < idx.length; k += 3) {
      let a = pts[idx[k]], b = pts[idx[k + 1]], c = pts[idx[k + 2]];
      const area = (b.X - a.X) * (c.Y - a.Y) - (b.Y - a.Y) * (c.X - a.X);
      if ((area > 0) !== up) [b, c] = [c, b];
      stack.push([a, b, c]);
    }
    let guard = stack.length * 20;
    while (stack.length) {
      const t = stack.pop();
      const [q, w, r] = t;
      const flatArea = Math.abs((w.X - q.X) * (r.Y - q.Y) - (w.Y - q.Y) * (r.X - q.X));
      if (flatArea <= 1.5 * Math.max(Math.hypot(w.X - q.X, w.Y - q.Y), Math.hypot(r.X - w.X, r.Y - w.Y), Math.hypot(q.X - r.X, q.Y - r.Y))) continue;
      let split = false;
      for (let e = 0; e < 3 && guard > 0; e++) {
        const a = t[e], b = t[(e + 1) % 3], c = t[(e + 2) % 3], p = contour.has(key(a, b)) ? null : onEdge(a, b);
        if (p && !(p.X === c.X && p.Y === c.Y)) { stack.push([a, p, c], [p, b, c]); split = true; guard--; break; }
      }
      if (!split) tri.push([V(t[0], z), V(t[1], z), V(t[2], z)]);
    }
  }
  // стенка вдоль контура: материал слева (outer CCW, hole CW)
  function wall(path, z0, z1) {
    for (let i = 0; i < path.length; i++) {
      const a = path[i], b = path[(i + 1) % path.length];
      tri.push([V(a, z0), V(b, z0), V(b, z1)], [V(a, z0), V(b, z1), V(a, z1)]);
    }
  }
  function layer(holeCircles, z0, z1, bottom, top) {
    const regs = regions(bool(C.ClipType.ctDifference, full, holeCircles, true));
    for (const r of regs) {
      const o = orient(straighten(r.outer), true), hs = r.holes.map(h => orient(straighten(h), false));
      if (bottom) cap(o, hs, z0, false);
      if (top) cap(o, hs, z1, true);
      wall(o, z0, z1); for (const h of hs) wall(h, z0, z1);
    }
    return regs.length;
  }
  let parts;
  if (lipH > 0) {
    const small = ids.map(i => circle(cells[i], m.ri - lip, N));
    parts = layer(small, 0, lipH, true, false);
    big.forEach((b, k) => cap(orient(b, true), [orient(small[k], false)], lipH, true));
    layer(big, lipH, s.h, false, true);
  } else parts = layer(big, 0, s.h, true, true);
  return { tri, parts };
}

function stl(tri, mirror) {
  const buf = new ArrayBuffer(84 + tri.length * 50), dv = new DataView(buf);
  dv.setUint32(80, tri.length, true);
  let o = 84;
  for (let t of tri) {
    if (mirror) t = [[t[0][0], -t[0][1], t[0][2]], [t[2][0], -t[2][1], t[2][2]], [t[1][0], -t[1][1], t[1][2]]];
    const [a, b, c] = t;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    for (const x of [n[0] / l, n[1] / l, n[2] / l, ...a, ...b, ...c]) { dv.setFloat32(o, x, true); o += 4; }
    o += 2;
  }
  return new Uint8Array(buf);
}

/* деление мест на части под стол принтера */
function tiles(cells, m, bx, by) {
  const bb = bbox(cells), px = m.px, py = m.py;
  const W = bb.x1 - bb.x0 + px + 2, H = bb.y1 - bb.y0 + py + 2;
  const nx = Math.max(1, Math.ceil((W - px) / Math.max(1, bx - px * 1.3))), ny = Math.max(1, Math.ceil((H - py) / Math.max(1, by - py * 1.3)));
  const fx = W <= bx ? 1 : nx, fy = H <= by ? 1 : ny;
  const map = new Map();
  cells.forEach((c, i) => {
    const kx = Math.min(fx - 1, Math.floor((c.x - bb.x0) / ((bb.x1 - bb.x0 + .01) / fx)));
    const ky = Math.min(fy - 1, Math.floor((c.y - bb.y0) / ((bb.y1 - bb.y0 + .01) / fy)));
    const k = kx + '_' + ky;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(i);
  });
  return [...map.values()];
}

/* Заводская раскладка: параллельная группа — целый столбец банок.
   Так силовая лента ложится крупными кусками (как в готовых АКБ), а не «забором».
   Столбцы берутся по осям самой решётки (c, r) и идут змейкой: конец одного столбца
   соседствует с началом следующего, поэтому группа, перешагнувшая границу столбцов,
   остаётся связной. В сотах столбец по x — это зигзаг, а не «банки с одинаковым x». */
function factoryGroups(cells, m, pack, S, P) {
  const need = S * P, n = cells.length;
  const group0 = () => new Array(n).fill(-1);
  const fill = order => { const g = group0(); order.slice(0, need).forEach((i, k) => { g[i] = Math.floor(k / P); }); return g; };
  const bb = bbox(cells);
  const alongX = (bb.x1 - bb.x0) >= (bb.y1 - bb.y0);
  const legacy = fill(cells.map((_, i) => i).sort((i, j) => alongX
    ? (cells[i].x - cells[j].x || cells[i].y - cells[j].y)
    : (cells[i].y - cells[j].y || cells[i].x - cells[j].x)));
  if (!n || cells[0].r === undefined) return legacy; // нет решётчатых координат (ручные места)
  const nb = neighbours(cells, m, pack);
  const rank = g => {
    const e = evaluate(g, S, P, nb);
    const noLink = e.links.filter(x => !x).length, weak = e.links.reduce((t, x) => t + Math.max(0, 2 - x), 0);
    return -e.broken.length * 1000 - noLink * 1000 - weak * 10 - e.maxStep * 3 + e.links.reduce((t, x) => t + Math.min(x, 2 * P), 0) * .1;
  };
  let best = legacy, bs = rank(legacy);
  for (const [major, minor] of [['c', 'r'], ['r', 'c']]) {
    const ks = [...new Set(cells.map(c => c[major]))].sort((a, b) => a - b);
    for (const flipMajor of [false, true]) for (const flipMinor of [false, true]) {
      const idx = new Map((flipMajor ? ks.slice().reverse() : ks).map((k, i) => [k, i]));
      const order = cells.map((_, i) => i).sort((i, j) => {
        const a = cells[i], b = cells[j], ia = idx.get(a[major]), ib = idx.get(b[major]);
        if (ia !== ib) return ia - ib;
        // чётные столбцы идут в одну сторону, нечётные — в обратную
        return (a[minor] - b[minor]) * ((ia & 1) !== (flipMinor ? 1 : 0) ? -1 : 1);
      });
      const g = fill(order), sc = rank(g);
      if (sc > bs + 1e-9) { bs = sc; best = g; }
    }
  }
  return best;
}

/* Ленты одной стороны, разбитые на отдельные куски (каждый кусок — цельная лента). */
function stripPieces(cells, nb, group, bottom, mode) {
  const edges = strips(cells, nb, group, bottom, mode);
  const par = new Map();
  const find = x => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
  for (const [i, j] of edges) { if (!par.has(i)) par.set(i, i); if (!par.has(j)) par.set(j, j); }
  for (const [i, j] of edges) { const a = find(i), b = find(j); if (a !== b) par.set(a, b); }
  const byRoot = new Map();
  for (const e of edges) { const r = find(e[0]); if (!byRoot.has(r)) byRoot.set(r, []); byRoot.get(r).push(e); }
  return [...byRoot.values()];
}

/* ---------- медные шины: островки для вырезания ----------
   По раскладке строим плоские контуры шин: полоса шириной w между банками
   плюс круглая площадка у каждой банки, по желанию отверстие под сварку.
   Возвращает обе стороны: [{ bottom, pieces: [ [пути в мм] ], groups: [ [номера групп] ] }] */
function stripShapes(cells, nb, group, opts = {}) {
  const w = Math.max(2, opts.width || 8);
  const padD = Math.max(w, opts.pad || w + 2);
  const holeD = Math.max(0, opts.hole || 0);
  const mode = opts.mode || 'all';
  const mm = path => path.map(p => ({ x: p.X / SC, y: p.Y / SC }));
  const out = [];
  for (const bottom of [false, true]) {
    const pieces = [], labels = [];
    for (const edges of stripPieces(cells, nb, group, bottom, mode)) {
      const subj = [], seen = new Set();
      for (const [i, j] of edges) {
        seen.add(i); seen.add(j);
        const a = cells[i], b = cells[j];
        const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
        const nx = -dy / L * w / 2, ny = dx / L * w / 2;
        subj.push(orient([[a.x + nx, a.y + ny], [b.x + nx, b.y + ny], [b.x - nx, b.y - ny], [a.x - nx, a.y - ny]].map(p => IP({ x: p[0], y: p[1] })), true));
      }
      for (const i of seen) subj.push(circle(cells[i], padD / 2, 36));
      let polys = bool(C.ClipType.ctUnion, subj);
      if (holeD > 0 && holeD < padD) {
        const holes = [...seen].map(i => circle(cells[i], holeD / 2, 36));
        polys = bool(C.ClipType.ctDifference, polys, holes);
      }
      polys = C.Clipper.CleanPolygons(polys, 25).filter(p => p.length > 2 && Math.abs(C.Clipper.Area(p)) > 0.3 * SC * SC);
      if (polys.length) {
        pieces.push(polys.map(mm));
        // какие группы (с 1) соединяет островок — для подписи в SVG/DXF/PDF
        labels.push([...new Set([...seen].map(i => group[i] + 1))].sort((a, b) => a - b));
      }
    }
    out.push({ bottom, pieces, groups: labels });
  }
  return out;
}

/* Плотная плитка: группы растут только по соседству, поэтому всегда связные.
   Затем группы выстраиваются в цепочку по соседству (минимум слабых переходов). */
function brickGroups(cells, nb, S, P) {
  const n = cells.length, group = new Array(n).fill(-1), used = new Uint8Array(n);
  const cen = g => { let x = 0, y = 0; for (const i of g) { x += cells[i].x; y += cells[i].y; } return { x: x / g.length, y: y / g.length }; };
  const order = cells.map((_, i) => i).sort((i, j) => (cells[i].y - cells[j].y) || (cells[i].x - cells[j].x));
  let k = 0;
  for (const seed of order) {
    if (k >= S) break;
    if (used[seed]) continue;
    const g = [seed]; used[seed] = 1;
    while (g.length < P) {
      let best = -1, bs = -Infinity;
      for (const i of g) for (const j of nb[i]) {
        if (used[j] || g.indexOf(j) >= 0) continue;
        let cnt = 0;
        for (const q of g) if (nb[j].indexOf(q) >= 0) cnt++;
        const c = cen(g), d = Math.hypot(cells[j].x - c.x, cells[j].y - c.y);
        const sc = cnt * 1000 - d; // сначала связность с группой, потом компактность
        if (sc > bs) { bs = sc; best = j; }
      }
      if (best < 0) break;
      g.push(best); used[best] = 1;
    }
    if (g.length === P) { g.forEach(i => { group[i] = k; }); k++; }
    else g.forEach(i => { used[i] = 0; });
  }
  // цепочка: гамильтонов путь по соседству групп (иначе переход без контактов)
  const members = Array.from({ length: S }, () => []);
  group.forEach((v, i) => { if (v >= 0) members[v].push(i); });
  const gs = [];
  for (let g = 0; g < S; g++) if (members[g].length) gs.push(g);
  if (!gs.length) return group;
  const cent = g => cen(members[g]);
  // число контактов между группами считаем один раз: dfs ниже зовёт их очень часто
  const shMat = new Map();
  for (const a of gs) for (const i of members[a]) for (const j of nb[i]) {
    const b = group[j];
    if (b >= 0 && b !== a) { const k = a * 1000 + b; shMat.set(k, (shMat.get(k) || 0) + 1); }
  }
  const shared = (a, b) => shMat.get(a * 1000 + b) || 0;
  const adjList = new Map(gs.map(a => [a, gs.filter(b => b !== a && shared(a, b) > 0)]));
  const adjOf = a => adjList.get(a);
  const path = [], seen = new Set();
  // перебор ограничен: в плотной плитке без гамильтонова пути он растёт экспоненциально
  // и вешает страницу (например, 70S1P в треугольнике) — тогда идём в запасной вариант
  let budget = 30000;
  const dfs = g => {
    if (--budget < 0) return false;
    path.push(g); seen.add(g);
    if (path.length === gs.length) return true;
    const free = x => adjOf(x).filter(y => !seen.has(y)).length;
    const cand = adjOf(g).filter(h => !seen.has(h))
      .sort((a, b) => (shared(g, a) >= 2 ? 0 : 1) - (shared(g, b) >= 2 ? 0 : 1) || free(a) - free(b));
    for (const h of cand) if (dfs(h)) return true;
    path.pop(); seen.delete(g);
    return false;
  };
  const starts = gs.slice().sort((a, b) => { const ca = cent(a), cb = cent(b); return (ca.y - cb.y) || (ca.x - cb.x); });
  let order2 = null;
  for (const st of starts) if (dfs(st)) { order2 = path.slice(); break; }
  if (!order2) { // пути нет — полосы по y, внутри змейкой
    let pitch = Infinity;
    cells.forEach((c, i) => nb[i].forEach(j => { pitch = Math.min(pitch, Math.hypot(c.x - cells[j].x, c.y - cells[j].y)); }));
    const tol = (isFinite(pitch) ? pitch : 20) * 0.6, bands = [];
    for (const g of gs) {
      const c = cent(g);
      let b = bands.find(q => Math.abs(q.y - c.y) < tol);
      if (!b) { b = { y: c.y, items: [] }; bands.push(b); }
      b.items.push(g);
    }
    bands.sort((a, b) => a.y - b.y);
    order2 = [];
    bands.forEach((b, bi) => { b.items.sort((g1, g2) => (cent(g1).x - cent(g2).x) * (bi % 2 ? -1 : 1)); order2.push(...b.items); });
  }
  const remap = new Map(); order2.forEach((g, i) => remap.set(g, i));
  return group.map(v => v < 0 ? -1 : remap.get(v));
}

/* Быстрая оценка запаса по качеству: короткий отжиг от стартовой раскладки и подсчёт
   «слабых переходов» (между соседними группами меньше min(2, P) контактов, то есть шейки,
   где вся серия держится на одной перемычке). Нужна «Минимизации», чтобы не оставлять
   корпус, в котором банки формально влезли, но цепочка идёт по одной линии. */
function quickWeak(cells, m, pack, S, P, start, iters = 250000) {
  if (S < 2) return 0;
  const nb = neighbours(cells, m, pack), pos = cells.map(c => ({ x: c.x, y: c.y }));
  const u = cells.filter((_, i) => start[i] >= 0);
  const mx = u.reduce((t, c) => t + c.x, 0) / u.length, my = u.reduce((t, c) => t + c.y, 0) / u.length;
  const cost = cells.map(c => Math.hypot(c.x - mx, c.y - my) / m.px);
  const need = Math.min(2, P);
  let best = Infinity;
  for (let seed = 1; seed <= 2; seed++) {
    const o = optimizer(nb, S, P, start, seed, cost, { pos });
    o.run(iters, 30, .3);
    const e = evaluate(o.best(), S, P, nb);
    best = Math.min(best, e.links.filter(x => x < need).length + e.broken.length * 5);
    if (!best) break;
  }
  return best;
}

const api = { optimizer, quickWeak, strips, stripPieces, stripShapes, solve, metrics, layout, neighbours, evaluate, autoGroups, factoryGroups, brickGroups, holderMesh, stl, tiles, bbox, inPoly };
root.Geom = api;
if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
