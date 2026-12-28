// Descarga tramos reales de BTCUSDT: pack sin conexión (data/pack.json) y muestra de prueba (test/sample.json)
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const D=864e5, TF={'1m':6e4,'5m':3e5,'15m':9e5,'1h':36e5,'4h':144e5,'1d':D,'1w':7*D}, UP={'1m':['5m','15m'],'5m':['15m','1h'],'15m':['1h','4h'],'1h':['4h','1d'],'4h':['1d','1w']};
const get=(tf,q)=>JSON.parse(execFileSync('curl',['-sf','--retry','3','-m','30',`https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=${tf}&${q}`]))
  .map(k=>[k[0],+k[1],+k[2],+k[3],+k[4]]);
const starts=['2019-05-02','2020-03-02','2020-10-10','2021-04-20','2021-11-05','2022-06-01','2023-03-08','2023-10-15','2024-03-01','2024-11-04','2025-04-02','2026-02-03','2026-08-10'];
const mk=(tf,s,ctx)=>{const t=Date.parse(s+'T00:00:00Z');const b=get(tf,`startTime=${t}&limit=1000`);const r={tf,base:b,hist:{}};if(ctx)for(const h of UP[tf])r.hist[h]=get(h,`endTime=${t-1}&limit=120`);return r};
const pack=[],sample=[];
starts.forEach((s,i)=>{for(const tf of ['5m','15m','1h'])sample.push(mk(tf,s,false));pack.push(mk(['15m','1h','5m'][i%3],s,true))});
for(const s of ['2019-02-01','2020-06-01','2022-01-10','2023-06-01','2025-01-06']){sample.push(mk('4h',s,false));sample.push(mk('1m',s,false))}
fs.writeFileSync('data/pack.json',JSON.stringify(pack));fs.writeFileSync('test/sample.json',JSON.stringify(sample));
console.log(pack.map(p=>p.tf+':'+p.base.length).join(' '),sample.length);
