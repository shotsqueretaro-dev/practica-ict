const I=require('../src/engine.js'),S=require('../test/sample.json'),K=a=>a.map(k=>({t:k[0],o:k[1],h:k[2],l:k[3],c:k[4]}));
const T={},ans=[0,0,0,0];let ab=0,none=0;const R={};
for(const s of S){const c=K(s.base),a=I.analyze(c),seen=new Set;const d=I.directionCuts(c,a);
 for(const x of d){const k=x.zone.type;T[k]??=[0,0];T[k][0]++;if(x.res.dir===x.zone.dir)T[k][1]++;const p=I.plan(c,x.cut,x.zone.dir,a.atr[x.cut],x.zone);(R[k]??=[]).push(I.trade(c,x.cut,p,2).r)}
 const q=I.abcCuts(c,a);if(!q.length)none++;for(const x of q){const u=x.groups[0].zones[0].id+x.groups[2].zones[0].id;if(seen.has(u))continue;seen.add(u);ans[x.res.answer]++;ab++}}
for(const k in T)console.log(k,'n',T[k][0],'dir a favor',(100*T[k][1]/T[k][0]).toFixed(1)+'%','R medio a 2R',(R[k].reduce((a,b)=>a+b)/R[k].length).toFixed(3));
console.log('ABC únicos',ab,'A/B/C/ninguna',ans,'tramos sin ABC',none,'/',S.length);
