const G = require('./geom.js');
const base = { d: 21.2, len: 70.5, fit: .15, wall: 1, gap: 0, clear: 2, pack: 'hex', hx: 22.6, hy: 22.6, h: 8, lip: 1.5, lipH: 1, autoAngle: true };
const rect = [{x:0,y:0},{x:300,y:0},{x:300,y:200},{x:0,y:200}];
const tria = [{x:0,y:0},{x:450,y:0},{x:380,y:300}];
const conc = [{x:0,y:0},{x:300,y:0},{x:300,y:100},{x:150,y:100},{x:150,y:250},{x:0,y:250}];
function check(tri) {
  const E = new Map(), k = p => p.map(x => Math.round(x * 10000)).join(',');
  let vol = 0;
  for (const t of tri) {
    const [a,b,c] = t;
    vol += (a[0]*(b[1]*c[2]-b[2]*c[1]) - a[1]*(b[0]*c[2]-b[2]*c[0]) + a[2]*(b[0]*c[1]-b[1]*c[0]))/6;
    for (let i = 0; i < 3; i++) {
      const u = k(t[i]), v = k(t[(i+1)%3]);
      const key = u < v ? u+'|'+v : v+'|'+u;
      E.set(key, (E.get(key)||0) + (u < v ? 1 : -1));
    }
  }
  return { open: [...E.values()].filter(x => x !== 0).length, vol: (vol/1000).toFixed(1) };
}
for (const [name, poly] of [['rect',rect],['tri',tria],['conc',conc]]) for (const pack of ['hex','grid','holder']) for (const v of [{}, {wall:.5,lip:0}, {wall:2,gap:3}]) {
  const s = { ...base, pack, ...v };
  let t = Date.now();
  const L = G.layout(s, poly);
  const g = G.autoGroups(L.cells, L.m, pack, 20, 4);
  const e = G.evaluate(g, 20, 4, G.neighbours(L.cells, L.m, pack));
  const t1 = Date.now() - t;
  const M = G.holderMesh(L.cells, s);
  const tl = G.tiles(L.cells, L.m, 220, 220);
  const tc = tl.map(ids => check(G.holderMesh(L.cells, s, ids).tri).open);
  console.log(name, pack, JSON.stringify(v), 'n', L.cells.length, 'broken', e.broken.length, 'weak', e.links.filter(x=>x<4).length, 'nolink', e.links.filter(x=>!x).length, 'step', e.maxStep, 'parts', M.parts, JSON.stringify(check(M.tri)), 'tiles', tc.join('/'), t1+'ms', Date.now()-t+'ms');
}
