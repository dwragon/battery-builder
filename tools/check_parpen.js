/* РџСЂРѕРІРµСЂРєР°: РёРЅРєСЂРµРјРµРЅС‚Р°Р»СЊРЅС‹Р№ РїРѕРґСЃС‡С‘С‚ РїР°СЂР°Р»Р»РµР»СЊРЅРѕР№ РїР»РѕС‚РЅРѕСЃС‚Рё РґРѕР»Р¶РµРЅ СЃРѕРІРїР°РґР°С‚СЊ СЃ РїСЂСЏРјС‹Рј РїРµСЂРµСЃС‡С‘С‚РѕРј. */
const G = require('../geom.js');
const s = { d: 21.2, fit: 0.15, wall: 1, gap: 0, clear: 3, pack: 'hex', hx: 22.6, hy: 22.6, autoAngle: true };
const poly = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 200 }, { x: 0, y: 200 }];
const L = G.layout(s, poly);
const nb = G.neighbours(L.cells, L.m, 'hex');
const S = 20, P = 4;
const group = G.autoGroups(L.cells, L.m, 'hex', S, P);
const n = group.length;

function naivePen() {
  const deg = new Int16Array(n);
  for (let i = 0; i < n; i++) deg[i] = nb[i].reduce((t, j) => t + (group[j] === group[i] && group[i] >= 0 ? 1 : 0), 0);
  let pen = 0;
  for (let i = 0; i < n; i++) pen += group[i] >= 0 ? Math.max(0, Math.min(P - 1, 2) - deg[i]) : 0;
  return pen;
}

// РїРѕРІС‚РѕСЂСЏРµРј РёРЅРєСЂРµРјРµРЅС‚Р°Р»СЊРЅСѓСЋ Р»РѕРіРёРєСѓ
const pen = (d, used) => used ? Math.max(0, Math.min(P - 1, 2) - d) : 0;
const deg = new Int16Array(n);
let parPen = 0;
for (let i = 0; i < n; i++) { deg[i] = nb[i].reduce((t, j) => t + (group[j] === group[i] && group[i] >= 0 ? 1 : 0), 0); parPen += pen(deg[i], group[i] >= 0); }

function setLabel(i, v) {
  const old = group[i];
  const bdi = deg[i];
  const adi = nb[i].reduce((t, j) => t + (group[j] === v ? 1 : 0), 0);
  parPen += pen(adi, v >= 0) - pen(bdi, old >= 0);
  deg[i] = adi;
  for (const j of nb[i]) {
    const o = group[j];
    if (o >= 0 && (o === old || o === v)) {
      const bdj = deg[j];
      const adj = bdj + (o === v ? 1 : 0) - (o === old ? 1 : 0);
      parPen += pen(adj, true) - pen(bdj, true);
      deg[j] = adj;
    }
  }
  group[i] = v;
}

let rnd = 1; const rand = () => { rnd ^= rnd << 13; rnd >>>= 0; rnd ^= rnd >>> 17; rnd ^= rnd << 5; rnd >>>= 0; return rnd / 4294967296; };
let mismatch = 0;
for (let k = 0; k < 5000; k++) {
  const i = rand() * n | 0;
  let j = rand() * n | 0;
  if (group[i] === group[j]) continue;
  const a = group[i], b = group[j];
  setLabel(i, b); setLabel(j, a);
  const np = naivePen();
  if (np !== parPen) { mismatch++; if (mismatch < 4) console.log(`СЂР°СЃСЃРёРЅС…СЂРѕРЅ РЅР° С€Р°РіРµ ${k}: РёРЅРєСЂ=${parPen} РїСЂСЏРј=${np}`); }
}
console.log(mismatch ? `Р РђРЎРЎРРќРҐР РћРќ: ${mismatch}` : 'РёРЅРєСЂРµРјРµРЅС‚Р°Р»СЊРЅС‹Р№ РїРѕРґСЃС‡С‘С‚ РІРµСЂРµРЅ');

