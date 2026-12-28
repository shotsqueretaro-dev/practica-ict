// Prueba la app instalada en un emulador: ejercicio, captura, botón atrás y actualizaciones (buena, dañada y rota).
const {execFile}=require('child_process'),http=require('http'),fs=require('fs');const T=process.env.WORK+'/',P='com.ictbtc.practica';
const log=(...a)=>{const s=new Date().toISOString().slice(11,19)+' '+a.join(' ');console.log(s)};const sleep=m=>new Promise(r=>setTimeout(r,m));
const adb=(a,t=60000)=>new Promise(r=>execFile('adb',a,{timeout:t,killSignal:'SIGKILL',encoding:'buffer',maxBuffer:3e7},(e,o)=>r(e&&!o.length?null:o)));
const sh=async(...a)=>String(await adb(['shell',...a])??'').trim();
let dir=null;http.createServer((q,s)=>{const f=q.url.split('?')[0].slice(1);log('  servidor',q.url.slice(0,30));if(!dir||!/^(version\.json|index\.html)$/.test(f)){s.statusCode=404;return s.end()}s.end(fs.readFileSync(T+dir+'/'+f))}).listen(8099);
let ws=null,id=0;const pend=new Map;
async function conn(max=240){for(const t0=Date.now();Date.now()-t0<max*1e3;){const pid=await sh('pidof',P);if(pid){await adb(['forward','tcp:9333','localabstract:webview_devtools_remote_'+pid]);try{const l=await(await fetch('http://127.0.0.1:9333/json',{signal:AbortSignal.timeout(20000)})).json();const g=l.find(x=>x.type==='page');if(g){ws=new WebSocket(g.webSocketDebuggerUrl);ws.onmessage=m=>{const d=JSON.parse(m.data);if(pend.has(d.id)){pend.get(d.id)(d);pend.delete(d.id)}};await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});return true}}catch{}}await sleep(4000)}return false}
const ev=(e,t=60000)=>new Promise(r=>{const i=++id;pend.set(i,d=>r(d.result?.exceptionDetails?'EXC '+d.result.exceptionDetails.exception?.description:d.result?.result?.value));ws.send(JSON.stringify({id:i,method:'Runtime.evaluate',params:{expression:e,awaitPromise:true,returnByValue:true}}));setTimeout(()=>r('TIMEOUT'),t)});
const until=async(e,max=200)=>{let v;for(const t0=Date.now();Date.now()-t0<max*1e3;){v=await ev(e,30000);if(v&&v!=='TIMEOUT'&&!String(v).startsWith('EXC'))return v;await sleep(3000)}return 'NO: '+v};
const ver="typeof BUILD==='number'?BUILD:0";
const start=async()=>{await sh('am','force-stop',P);await sh('am','start','-n',P+'/.MainActivity');return conn()};
let bad=0;const chk=(n,c,...x)=>{log(c?'OK  ':'FALLA',n,...x);if(!c)bad++};
(async()=>{
 await sh('settings','put','global','hide_error_dialogs','1');

 log('instalar',String(await adb(['install','-r',T+'android/out/practica-ict.apk'],240000)).trim());
 const shot=async n=>{const b=await adb(['exec-out','screencap','-p'],50000);if(b)fs.writeFileSync(T+n,b)};let v;
 chk('abre',await start());v=await until(ver);chk('versión del APK',v===1,v,await ev('navigator.userAgent.match(/Chrome.[0-9]+/)[0]'));
 v=await until("info.includes('Todavía')&&info",40);chk('sin publicar no falla',!v.startsWith('NO'),v);await shot('e1.png');
 await ev("S.done.ob=true;save()");
 v=await ev("Native.saveImage(document.createElement('canvas').toDataURL().split(',')[1],'prueba.png')");chk('captura',v===true&&(await sh('ls','"/sdcard/Pictures/Practica ICT"')).includes('prueba.png'),v);
 chk('nombre de archivo malo rechazado',await ev("Native.saveImage('AAAA','../x.png')")===false);
 await ev("$('[data-a=start]').click()");v=await until("$('[data-a=ans]')&&('velas '+round.base.length+', sin conexión: '+!!round.offline)",60);chk('ejercicio',!v.startsWith('NO'),v);await sleep(1500);await shot('e2.png');
 await ev("$('[data-a=ans]').click()");v=await until("$('.verdict')&&$('.verdict').textContent",40);chk('resultado',!v.startsWith('NO'),v);await shot('e3.png');
 await sh('input','keyevent','KEYCODE_BACK');v=await until("location.hash==='#practicar'&&location.hash",20);chk('botón atrás',v==='#practicar',v);
 const data=()=>ev('S.done.ob+" "+S.log.length'),upd=()=>until("!$('#upd').hidden&&$('#upd').textContent",40);
 dir='srv2';await ev('Native.check()');v=await upd();chk('v2 lista',v.includes('prueba v2'),v);await ev("$('[data-a=restart]').click()");await sleep(3000);v=await until(ver,40);chk('v2 instalada',v===2,v);v=await data();chk('conserva datos',v==='true 1',v);
 dir='srv3';await sleep(3000);await ev('Native.check()');v=await until("info.includes('dañada')&&info",40);chk('v3 dañada rechazada',!v.startsWith('NO')&&await ev(ver)===2,v);
 dir='srv4';await ev('Native.check()');v=await upd();chk('v4 lista',v.includes('prueba v4'),v);await ev("$('[data-a=restart]').click()");await sleep(5000);v=await ev("BUILD===4&&document.querySelector('nav').children.length===0");chk('v4 está rota a propósito',v===true,v);
 await start();await sleep(4000);await start();v=await until(ver,40);chk('regresa a la del APK',v===1,v);v=await data();chk('conserva datos tras regresar',v==='true 1',v);
 await sleep(5000);chk('no vuelve a ofrecer v4',await ev("$('#upd').hidden")===true);
 log(bad?bad+' FALLAS':'TODO BIEN');process.exit(bad?1:0)})().catch(e=>{log('FALLA',e.stack);process.exit(1)});
