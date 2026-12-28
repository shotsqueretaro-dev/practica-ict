const test=require('node:test'),A=require('node:assert'),I=require('../src/engine.js'),S=require('./sample.json');
const K=a=>a.map(k=>({t:k[0],o:k[1],h:k[2],l:k[3],c:k[4]}));
const mk=r=>r.map((k,i)=>({t:i*3e5,o:k[0],h:k[1],l:k[2],c:k[3]}));
const flat=(n,p)=>Array.from({length:n},(_,i)=>i%2?[p,p+1,p-1,p+.4]:[p+.4,p+1,p-1,p]);
test('sin mirar el futuro: analizar solo el pasado da las mismas zonas',()=>{
  for(const s of S.filter((_,i)=>i%5===0)){const c=K(s.base),full=I.analyze(c);
    for(const cut of [300,417,555,702]){const part=I.analyze(c.slice(0,cut+1));
      const f=z=>[z.id,z.top,z.bot,z.touch!==null&&z.touch<=cut?z.touch:null,z.dead!==null&&z.dead<=cut?z.dead:null].join('|');
      A.deepEqual(full.zones.filter(z=>z.born<=cut).map(f).sort(),part.zones.map(f).sort());
      const e=x=>[x.i,x.kind,x.dir,x.p].join('|');
      A.deepEqual(full.events.filter(x=>x.i<=cut).map(e),part.events.map(e));
      A.deepEqual(full.sweeps.filter(x=>x.i<=cut).map(x=>x.i+'|'+x.p).sort(),part.sweeps.map(x=>x.i+'|'+x.p).sort());
      for(const d of [1,-1])A.deepEqual(I.clusters(c,full,cut,d).map(g=>[g.top,g.bot,g.zones.length]),I.clusters(c.slice(0,cut+1),part,cut,d).map(g=>[g.top,g.bot,g.zones.length]));
    }}});
test('FVG alcista, IFVG al cerrar debajo',()=>{
  const c=mk([...flat(20,100),[100,101,99.5,101],[101,108,101,107.5],[107.5,110,104,109],[109,109,103,104],[104,104,98,99]]);
  const z=I.analyze(c).zones,f=z.find(x=>x.type==='FVG'&&x.dir===1&&x.bot===101);A.ok(f);A.equal(f.top,104);A.equal(f.born,22);
  const v=z.find(x=>x.type==='IFVG'&&x.dir===-1&&x.bot===101);A.equal(v.born,24)});
const brk=l2=>mk([...flat(20,100),[100,100.5,95,96],[96,99,95.8,98.5],[98.5,100.2,98,100],[100,100.3,98.5,99.8],[100,100.5,92,93],[93,93.5,90,91],[91,95,90.5,94.5],[94.5,99,94,98],[98,98.5,94,95],[95,95.5,l2+1,l2+2],[l2+2,l2+2.5,l2,l2+1.5],[l2+1.5,96,l2+1,95.5],[95.5,103,95,102.5],[102.5,106,101,105]]);
test('breaker si barrió el mínimo previo, mitigation si no',()=>{
  const a=I.analyze(brk(86)).zones,b=I.analyze(brk(91.5)).zones;
  const x=a.find(z=>z.type==='BRK'&&z.dir===1);A.ok(x);A.deepEqual([x.top,x.bot],[99,94]);A.ok(!a.some(z=>z.type==='MIT'&&z.dir===1));
  A.ok(b.some(z=>z.type==='MIT'&&z.dir===1));A.ok(!b.some(z=>z.type==='BRK'&&z.dir===1));
  const ob=a.find(z=>z.type==='OB'&&z.dir===1);A.ok(ob);A.equal(ob.bot,86);A.equal(ob.top,98.5)});
test('simetría: gráfica volteada da las zonas opuestas',()=>{
  const c=K(S[1].base),M=2e6,m=c.map(k=>({t:k.t,o:M-k.o,h:M-k.l,l:M-k.h,c:M-k.c}));
  const f=(z,s)=>[z.type,z.dir*s,z.i0,z.born,z.touch,z.dead].join();
  A.deepEqual(I.analyze(c).zones.map(z=>f(z,1)).sort(),I.analyze(m).zones.map(z=>f(z,-1)).sort())});
test('temporalidad mayor no filtra el futuro',()=>{
  const c=K(S[1].base),h=I.higher([],c,500,'4h'),l=h[h.length-1];
  A.equal(l.c,c[500].c);A.ok(h.every(k=>k.t<=c[500].t));A.equal(I.bucket(Date.parse('2024-01-03'),'1w'),Date.parse('2024-01-01'))});
test('stop tiene prioridad si stop y objetivo caen en la misma vela',()=>{
  const c=mk([...flat(5,100),[100,130,70,100]]);A.equal(I.trade(c,4,{dir:1,entry:100,risk:5,stop:95},2).r,-1)});
test('horario de Nueva York con y sin horario de verano',()=>{
  A.equal(I.session(Date.parse('2024-01-10T13:00Z')),'Nueva York AM');A.equal(I.session(Date.parse('2024-07-10T11:30Z')),'Nueva York AM');A.equal(I.session(Date.parse('2024-01-10T11:30Z')),'Fuera de killzone')});
