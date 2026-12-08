const G=require('./geom.js');
const base={d:21.2,fit:.15,wall:1,gap:0,clear:3,hx:22.6,hy:22.6,autoAngle:true};
const polys={rect:[{x:0,y:0},{x:300,y:0},{x:300,y:200},{x:0,y:200}],tri:[{x:0,y:0},{x:450,y:0},{x:380,y:300}]};
for(const [nm,poly] of Object.entries(polys))for(const pack of ['hex','grid'])for(const [S,P] of [[20,4],[13,5]]){
 const L=G.layout({...base,pack},poly),nb=G.neighbours(L.cells,L.m,pack),a=G.autoGroups(L.cells,L.m,pack,S,P);
 const t=Date.now();let best,bs=-1e9;
 for(let r=0;r<8;r++){const u=L.cells.filter((_,i)=>a[i]>=0),mx=u.reduce((t,c)=>t+c.x,0)/u.length,my=u.reduce((t,c)=>t+c.y,0)/u.length;const o=G.optimizer(nb,S,P,r%2&&best?best:a,r+1,L.cells.map(c=>1.2*Math.hypot(c.x-mx,c.y-my)/L.m.px));o.run(500000,12,.2);if(o.score()>bs){bs=o.score();best=o.best();}}
 const f=g=>{const e=G.evaluate(g,S,P,nb);return `broken ${e.broken.length} wrong ${e.wrong.length} weak ${e.links.filter(x=>x<P).length} min ${Math.min(...e.links)} sum ${e.links.reduce((x,y)=>x+y)} step ${e.maxStep}`};
 console.log(nm,pack,S,P,'|',f(a),'| opt',f(best),Date.now()-t+'ms');
}
const sq=[{x:0,y:0},{x:300,y:12},{x:290,y:200},{x:5,y:190}];
let r=G.solve(sq,[{t:'h',e:0},{t:'rel',e:1,f:0,val:90},{t:'rel',e:2,f:0,val:0},{t:'len',e:0,val:320},{t:'len',e:1,val:150}]);console.log(r.ok,r.pts.map(p=>[p.x.toFixed(2),p.y.toFixed(2)].join()));
console.log('conflict ok=',G.solve(sq,[{t:'h',e:0},{t:'v',e:0},{t:'len',e:0,val:100}]).ok);
