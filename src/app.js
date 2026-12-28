const $ = (s, e = document) => e.querySelector(s), M = $('#m'), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const NAME = { OB: 'Order block', BRK: 'Breaker', MIT: 'Mitigation block', FVG: 'Fair value gap', IFVG: 'FVG invertido', BPR: 'BPR', RB: 'Rejection block' };
const SHORT = { ...NAME, FVG: 'FVG', IFVG: 'IFVG', MIT: 'Mitigation', RB: 'Rejection' }, TFS = ['1m', '5m', '15m', '1h', '4h'];
const LES = Object.fromEntries(LESSONS.map(l => [l.id, l])), LTYPE = Object.fromEntries(LESSONS.filter(l => l.type).map(l => [l.type, l.id]));
const side = d => d > 0 ? 'alcista' : 'bajista';

/* ---------- guardado ---------- */
const KEY = 'ict1', DEF = { v: 1, log: [], done: {}, set: { kind: 'dir', tf: '15m', multi: true, hard: false, type: '', rr: 2 }, lay: { zonas: true, estructura: true, liquidez: false, premium: false, sesiones: false } };
let S = structuredClone(DEF);
function clean(x) { // también filtra respaldos pegados a mano
  const o = structuredClone(DEF); if (!x || typeof x !== 'object') return o;
  const num = v => typeof v === 'number' && isFinite(v);
  for (const e of Array.isArray(x.log) ? x.log.slice(-3000) : []) {
    if (!e || !['dir', 'abc'].includes(e.kind) || !TFS.includes(e.tf) || !num(e.t0) || !num(e.cut) || !num(e.ts) || !Array.isArray(e.z) || !e.z.length) continue;
    const z = e.z.slice(0, 3).filter(q => q && num(q.top) && num(q.bot) && num(q.t0) && (q.dir === 1 || q.dir === -1) && Array.isArray(q.types)).map(q => ({ top: q.top, bot: q.bot, t0: q.t0, dir: q.dir, types: q.types.filter(t => NAME[t]).slice(0, 8) }));
    if (!z.length || (e.kind === 'abc' && z.length < 3)) continue;
    o.log.push({ kind: e.kind, tf: e.tf, t0: e.t0, cut: Math.round(e.cut), ts: e.ts, z, ans: num(e.ans) ? e.ans : null, ok: e.ok === true ? true : e.ok === false ? false : null, r: num(e.r) ? e.r : null, rr: [1, 2, 3].includes(e.rr) ? e.rr : 2, sess: [...ICT.KZ.map(k => k[0]), 'Fuera de killzone'].includes(e.sess) ? e.sess : 'Fuera de killzone', hard: !!e.hard });
  }
  for (const l of LESSONS) if (x.done && x.done[l.id] === true) o.done[l.id] = true;
  const s = x.set || {}; if (['dir', 'abc'].includes(s.kind)) o.set.kind = s.kind; if (TFS.includes(s.tf)) o.set.tf = s.tf; for (const k of ['multi', 'hard']) if (typeof s[k] === 'boolean') o.set[k] = s[k]; if (NAME[s.type]) o.set.type = s.type; if ([1, 2, 3].includes(s.rr)) o.set.rr = s.rr;
  for (const k in o.lay) if (x.lay && typeof x.lay[k] === 'boolean') o.lay[k] = x.lay[k];
  return o;
}
try { S = clean(JSON.parse(localStorage.getItem(KEY))); } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('No se pudo guardar: falta espacio'); } };
let tt; const toast = s => { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); };

/* ---------- datos ---------- */
const PACK = JSON.parse($('#pack').textContent), K = a => a.map(k => ({ t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4] }));
let host = 'https://data-api.binance.vision';
async function klines(tf, q) {
  for (const h of [host, host.includes('vision') ? 'https://api.binance.com' : 'https://data-api.binance.vision']) {
    const ac = new AbortController(), id = setTimeout(() => ac.abort(), 9000);
    try { const r = await fetch(`${h}/api/v3/klines?symbol=BTCUSDT&interval=${tf}&${q}`, { signal: ac.signal }); if (r.ok) { host = h; return K(await r.json()); } } catch {} finally { clearTimeout(id); }
  }
  return null;
}
const fromPack = p => ({ tf: p.tf, base: K(p.base), hist: Object.fromEntries(Object.entries(p.hist).map(([k, v]) => [k, K(v)])), offline: true });
async function chunk(tf, t0) {
  const len = 1000 * ICT.TF[tf], min = Date.UTC(2019, 0, 1), start = t0 ?? Math.floor((min + Math.random() * (Date.now() - len - min)) / ICT.TF[tf]) * ICT.TF[tf];
  const [base, ...h] = await Promise.all([klines(tf, `startTime=${start}&limit=1000`), ...ICT.STACK[tf].map(u => klines(u, `endTime=${start - 1}&limit=150`))]);
  if (base && base.length > 600 && h.every(Boolean)) return { tf, base, hist: Object.fromEntries(ICT.STACK[tf].map((u, i) => [u, h[i]])) };
  if (t0) { const p = PACK.find(p => p.tf === tf && p.base[0][0] === t0); return p ? fromPack(p) : null; }
  const same = PACK.filter(p => p.tf === tf), l = same.length ? same : PACK; return fromPack(l[Math.floor(Math.random() * l.length)]);
}

/* ---------- capas de la gráfica ---------- */
const actives = (an, i) => an.zones.filter(z => z.born <= i && (z.dead === null || z.dead > i));
function layers(c, an, tf, L) {
  const ov = { zones: [], lines: [], marks: [], focus: [] }, i = c.length - 1, a = an.atr[i], px = c[i].c;
  if (L.zonas) {
    const d = z => Math.max(z.bot - px, px - z.top, 0);
    for (const z of actives(an, i).filter(z => d(z) < 9 * a && z.top - z.bot < 4 * a && z.top - z.bot > .2 * a).sort((x, y) => d(x) - d(y)).slice(0, 8)) ov.zones.push({ ...z, i0: undefined, label: SHORT[z.type], dim: z.touch !== null });
  }
  if (L.estructura) for (const e of an.events.slice(-12)) ov.lines.push({ i0: e.from, i1: e.i, p: e.p, label: e.kind, col: e.dir > 0 ? COL.up : COL.dn, below: e.dir < 0 });
  if (L.liquidez) {
    const op = an.pools.filter(p => p.end === null && Math.abs(p.p - px) < 14 * a);
    for (const k of ['H', 'L']) for (const p of op.filter(p => p.k === k).sort((x, y) => Math.abs(x.p - px) - Math.abs(y.p - px)).slice(0, 4)) ov.lines.push({ i0: p.eq ?? p.i, p: p.p, label: p.eq !== null ? (k === 'H' ? 'EQH' : 'EQL') : k === 'H' ? 'BSL' : 'SSL', right: true, below: k === 'L', col: '#9db4cb' });
    for (const s of an.sweeps.slice(-8)) ov.marks.push({ i: s.i, at: s.dir > 0 ? 'L' : 'H', label: 'Barrida', col: COL.amber });
  }
  if (L.premium) { const r = ICT.range(c); if (r) ov.pd = { ...r, hi: { p: r.hi.p, t: c[r.hi.i].t }, lo: { p: r.lo.p, t: c[r.lo.i].t } }; }
  if (L.sesiones && ICT.TF[tf] <= 36e5) { ov.sessions = []; let cur = null; for (const k of c.slice(-400)) { const n = ICT.session(k.t); if (cur && cur.name === n) cur.t1 = k.t + 1; else { cur = n === 'Fuera de killzone' ? null : { name: n, t0: k.t, t1: k.t + 1 }; if (cur) ov.sessions.push(cur); } } }
  return ov;
}
const LAY = { zonas: 'Zonas', estructura: 'BOS / MSS', liquidez: 'Liquidez', premium: 'Premium / OTE', sesiones: 'Killzones' };
const chipHTML = () => Object.entries(LAY).map(([k, v]) => `<button data-a="lay" data-v="${k}" aria-pressed="${S.lay[k]}">${v}</button>`).join('');
const dNY = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), dDay = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/New_York', day: 'numeric', month: 'short', year: '2-digit' });
const timeF = (tf, hide) => t => ICT.TF[tf] <= 36e5 ? (hide ? '' : dDay.format(t).split(' ').slice(0, 2).join(' ') + ' ') + dNY.format(t) : hide ? '' : dDay.format(t);

const WHY = {
  OB: d => `Son las últimas velas ${d > 0 ? 'bajistas' : 'alcistas'} antes de un desplazamiento ${side(d)} que rompió estructura y dejó un FVG.`,
  BRK: d => `El precio barrió el ${d > 0 ? 'mínimo' : 'máximo'} anterior y después rompió el ${d > 0 ? 'máximo' : 'mínimo'} intermedio. La zona es la vela de ese punto.`,
  MIT: d => `El precio no logró un ${d > 0 ? 'mínimo más bajo' : 'máximo más alto'} y rompió el ${d > 0 ? 'máximo' : 'mínimo'} intermedio. No hubo barrida; por eso no es breaker.`,
  FVG: d => `Hueco de tres velas en un movimiento ${side(d)}: solo la vela de en medio pasó por ahí.`,
  IFVG: d => `Era un FVG ${side(-d)}. Una vela cerró del otro lado y ahora se lee como ${side(d)}.`,
  BPR: d => `Aquí se enciman dos FVG contrarios. Se lee a favor del segundo, que fue ${side(d)}.`,
  RB: d => `Mechas largas en un ${d > 0 ? 'mínimo' : 'máximo'}: el precio entró y lo rechazaron.` };
const fmtR = r => (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(Math.abs(r % 1) < .005 ? 0 : 2) + 'R';

/* ---------- navegación ---------- */
const ICON = { practicar: '<path d="M7 4v3m0 8v5M5 7h4v8H5zM17 3v5m0 7v5M15 8h4v7h-4z"/>', estudiar: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', aprender: '<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zm0 0v13"/>', progreso: '<path d="M4 20V11m5.500 9V5M15 20v-7m5 7V8"/>' };
let chart = null, timer = null, round = null, study = null, seq = 0;
const setNav = on => { $('nav').hidden = !on; };
$('nav').innerHTML = Object.entries(ICON).map(([k, v]) => `<button data-a="go" data-v="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${v}</svg>${k[0].toUpperCase() + k.slice(1)}</button>`).join('');
function view(html, full) { clearInterval(timer); if (chart) { chart.ro.disconnect(); chart = null; } M.className = full ? 'full' : ''; M.innerHTML = html; M.scrollTop = 0; }
const go = h => { if (location.hash === '#' + h) route(); else location.hash = h; };
function route() {
  const [a, b] = (location.hash.slice(1) || 'practicar').split('/'); seq++;
  setNav(a !== 'ejercicio');
  for (const x of document.querySelectorAll('nav button')) x.dataset.v === a ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current');
  if (a === 'ejercicio') return round ? exercise() : go('practicar');
  if (a === 'estudiar') return studyView(b);
  if (a === 'aprender') return b && LES[b] ? lesson(LES[b]) : learn();
  if (a === 'progreso') return progress();
  practice();
}
window.addEventListener('hashchange', route);
window.appBack = () => { const h = location.hash.slice(1) || 'practicar'; if (h === 'practicar') return false; if (h === 'ejercicio') { const f = round && round.review; go(f ? 'progreso' : 'practicar'); } else go(h.startsWith('aprender/') ? 'aprender' : 'practicar'); return true; };

/* ---------- Practicar ---------- */
const seg = (a, list, cur) => `<div class="seg">${list.map(([v, t]) => `<button data-a="${a}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${t}</button>`).join('')}</div>`;
const sw = (k, t, s) => `<button class="sw" role="switch" aria-checked="${S.set[k]}" data-a="tog" data-v="${k}"><span>${t}<small>${s}</small></span><i></i></button>`;
function practice() {
  const s = S.set, up = ICT.STACK[s.tf];
  view(`<h1>Practica con BTC real</h1><p class="mut">La gráfica se corta y tú decides antes de ver qué pasó.</p>
  <button class="pick ${s.kind === 'dir' ? 'sel' : ''}" data-a="kind" data-v="dir" aria-pressed="${s.kind === 'dir'}"><strong>¿Sube o baja?</strong><span>El precio acaba de tocar una zona. Elige la dirección.</span></button>
  <button class="pick ${s.kind === 'abc' ? 'sel' : ''}" data-a="kind" data-v="abc" aria-pressed="${s.kind === 'abc'}"><strong>¿Reacciona en A, B o C?</strong><span>El precio va hacia tres zonas. Elige dónde gira.</span></button>
  <h2>Temporalidad</h2>${seg('tf', TFS.map(t => [t, t]), s.tf)}
  ${sw('multi', 'Combinar temporalidades', `Ves también ${up[0]} y ${up[1]}, cortadas en el mismo instante.`)}
  ${sw('hard', 'Modo difícil', 'Sin nombres ni capas: tú identificas todo.')}
  ${s.kind === 'dir' ? `<h2><label for="ty">Concepto</label></h2><select id="ty"><option value="">Todos mezclados</option>${Object.entries(NAME).map(([k, v]) => `<option value="${k}" ${s.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select><h2>Objetivo de tu operación</h2>${seg('rr', [[1, '1R'], [2, '2R'], [3, '3R']], s.rr)}<p class="mut" style="margin-top:6px">El stop lo pone la app detrás de la zona o del último extremo.</p>` : ''}
  <button class="btn main wide" style="margin-top:20px" data-a="start">Empezar</button>`);
}
async function start() {
  const id = ++seq, s = { ...S.set }; round = null; setNav(false);
  view('<div class="stage"><div class="load">Buscando un momento del historial…</div></div>', true);
  let r = null;
  for (let k = 0; k < 6 && !r; k++) {
    const d = await chunk(s.tf); if (id !== seq) return;
    const an = ICT.analyze(d.base); let list = s.kind === 'dir' ? ICT.directionCuts(d.base, an, s.type) : ICT.abcCuts(d.base, an);
    if (!list.length) continue;
    if (s.kind === 'dir' && !s.type) { const ty = [...new Set(list.map(x => x.zone.type))], t = ty[Math.floor(Math.random() * ty.length)]; list = list.filter(x => x.zone.type === t); }
    const x = list[Math.floor(Math.random() * list.length)];
    r = { ...d, kind: s.kind, cut: x.cut, res: x.res, hard: s.hard, multi: s.multi, rr: s.rr, wanted: s.tf, z: s.kind === 'dir' ? [{ top: x.zone.top, bot: x.zone.bot, t0: x.zone.t0, dir: x.zone.dir, types: [x.zone.type] }] : x.groups.map(g => ({ top: g.top, bot: g.bot, t0: g.t0, dir: g.dir, types: [...new Set(g.zones.map(z => z.type))] })) };
  }
  if (!r) { view('<p>No encontré un ejercicio con esos ajustes. Prueba con “Todos mezclados” u otra temporalidad.</p><button class="btn main wide" style="margin-top:16px" data-a="go" data-v="practicar">Volver</button>'); setNav(true); return; }
  round = r; if (location.hash === '#ejercicio') { seq++; exercise(); } else go('ejercicio');
}

function exercise() {
  const r = round; r.view ??= r.tf; r.shown ??= r.cut; r.an ??= ICT.analyze(r.base); r.ctx ??= ICT.context(r.base, r.an, r.cut); r.end ??= Math.min(r.base.length - 1, (r.res ? r.res.i : r.cut + 40) + 12);
  setNav(false);
  view(`<div class="bar"><button class="icon" data-a="back" aria-label="Salir">✕</button><div class="grow">${r.multi ? seg('vtf', [r.tf, ...ICT.STACK[r.tf]].map(t => [t, t]), r.view) : `<b>BTC · ${r.tf}</b>`}</div><button class="icon" data-a="shot" aria-label="Guardar captura"><svg viewBox="0 0 24 24" width="22" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/></svg></button></div><div class="stage"><canvas aria-label="Gráfica de velas de BTC"></canvas></div><div class="chips" id="ch"></div><div class="sheet" id="sh"></div>`, true);
  chart = new Chart($('canvas', M), { bars: 85, onTap: z => z && z.type && toast(`${NAME[z.type]} ${side(z.dir)}`) });
  paint(); sheet();
}
function paint(keep) {
  const r = round, open = r.answered, tf = r.view, c = tf === r.tf ? r.base.slice(0, r.shown + 1) : ICT.higher(r.hist[tf], r.base, r.shown, tf);
  const lay = r.hard && !open; $('#ch').hidden = lay; $('#ch').innerHTML = lay ? '' : chipHTML();
  const ov = lay ? { zones: [], focus: [] } : layers(c, ICT.analyze(c), tf, S.lay);
  const near = z => !r.z.some(q => z.top >= q.bot && z.bot <= q.top); if (tf === r.tf) ov.zones = ov.zones.filter(near);
  ov.zones.forEach(z => { z.dim = true; });
  if (r.kind === 'abc') r.z.forEach((z, i) => ov.zones.push({ ...z, col: COL.amber, badge: 'ABC'[i], label: r.hard && !open ? 'ABC'[i] : z.types.slice(0, 2).map(t => SHORT[t]).join(' + ') + (z.types.length > 2 ? ' +' : '') }));
  else if (!lay) ov.zones.push({ ...r.z[0], col: COL.amber, label: `${SHORT[r.z[0].types[0]]} ${side(r.z[0].dir)}` });
  if (r.kind === 'abc') ov.focus = r.z.flatMap(z => [z.top, z.bot]);
  if (open && r.plan) { ov.lines = [...(ov.lines || []), { t0: r.base[r.cut].t, p: r.plan.entry, label: 'Entrada', right: true, solid: true, col: COL.ink }, { t0: r.base[r.cut].t, p: r.plan.stop, label: 'Stop', right: true, solid: true, col: COL.dn, below: r.plan.dir > 0 }, { t0: r.base[r.cut].t, p: r.plan.entry + r.plan.dir * r.plan.risk * r.rr, label: 'Objetivo', right: true, solid: true, col: COL.up, below: r.plan.dir < 0 }]; ov.focus = [r.plan.stop, r.plan.entry + r.plan.dir * r.plan.risk * r.rr]; }
  if (open) ov.cut = r.base[r.cut].t;
  chart.o.time = timeF(tf, !open); chart.set(c, ov, keep);
}
function sheet() {
  const r = round, el = $('#sh'), note = r.offline ? `<p class="mut">Sin conexión: uso un tramo guardado de ${r.tf}.</p>` : '';
  if (!r.answered) {
    el.innerHTML = (r.kind === 'dir' ? `<p><b>¿Hacia dónde recorre primero 2 ATR?</b> <span class="mut">Unos ${Math.round(2 * r.an.atr[r.cut]).toLocaleString('en-US')} dólares. Sesión: ${r.ctx.session}.</span></p><div class="row" style="margin-top:10px"><button class="btn up grow" data-a="ans" data-v="1">▲ Sube</button><button class="btn dn grow" data-a="ans" data-v="-1">▼ Baja</button></div><button class="btn ghost wide" style="margin-top:8px" data-a="ans" data-v="0">No operaría aquí</button>`
      : `<p><b>¿En cuál zona gira?</b> <span class="mut">Gira si, tras tocarla, se aleja 2 ATR antes de cerrar al otro lado.</span></p><div class="ans">${['A', 'B', 'C', 'Ninguna'].map((t, i) => `<button class="btn" style="padding:10px 4px" data-a="ans" data-v="${i}">${t}</button>`).join('')}</div>`) + note; return;
  }
  if (r.playing) { el.innerHTML = '<p class="mut">Avanzando velas…</p><button class="btn ghost wide" style="margin-top:8px" data-a="skip">Ver resultado</button>'; return; }
  const f = [], z = r.z, x = r.ctx, up = z[0].dir > 0;
  let head, cls;
  if (r.kind === 'dir') {
    const d = r.res.dir, n = r.res.i - r.cut, held = d === z[0].dir;
    head = r.ans === 0 ? `No operaste. El precio ${d > 0 ? 'subió' : 'bajó'}.` : r.ok ? `Acertaste: ${d > 0 ? 'subió' : 'bajó'}` : `Esta vez no: ${d > 0 ? 'subió' : 'bajó'}`; cls = r.ans === 0 ? 'neu' : r.ok ? 'ok' : 'bad';
    f.push(`<b>Qué pasó:</b> recorrió 2 ATR hacia ${d > 0 ? 'arriba' : 'abajo'} en ${n} ${n === 1 ? 'vela' : 'velas'}. ${held ? 'La zona funcionó.' : 'La zona falló.'}`);
    if (r.tr) f.push(`<b>Tu operación a ${r.rr}R:</b> ${fmtR(r.tr.r)}, ${r.tr.how === 'stop' ? 'saltó el stop' : r.tr.how === 'objetivo' ? 'llegó al objetivo' : 'se cerró por tiempo'}. ${r.ok && r.tr.r < 0 ? 'Tenías la dirección, pero el stop saltó antes. Por eso no basta con acertar.' : ''}${!r.ok && r.tr.r > 0 ? 'Primero fue en tu contra y luego llegó. Fue un resultado con suerte.' : ''}`);
    f.push(`<b>${NAME[z[0].types[0]]} ${side(z[0].dir)}:</b> ${WHY[z[0].types[0]](z[0].dir)}`);
  } else {
    const a = r.res.answer, L = ['A', 'B', 'C'];
    head = a === 3 ? 'No giró en ninguna' : `Giró en ${L[a]}`; head = (r.ok ? 'Acertaste. ' : `Elegiste ${['A', 'B', 'C', 'Ninguna'][r.ans]}. `) + head; cls = r.ok ? 'ok' : 'bad';
    z.forEach((q, i) => { const g = r.res.log[i]; const w = i === a ? 'reaccionó y se alejó 2 ATR' : g.touch === null ? 'el precio no llegó' : g.dead !== null ? `falló: una vela cerró ${up ? 'debajo' : 'arriba'}${g.max > 0 ? ` después de alejarse ${(g.max / r.an.atr[r.cut]).toFixed(1)} ATR` : ''}` : 'la tocó sin definir';
      f.push(`<b>${L[i]}, ${q.types.map(t => NAME[t]).join(' + ')}:</b> ${w}. ${WHY[q.types[0]](q.dir)}`); });
  }
  const c = []; if (x.trend) c.push(`estructura ${side(x.trend)}`); if (x.side) c.push(`precio en ${x.side}`); if (x.sweep) c.push(`barrida ${side(x.sweep.dir)} reciente`); c.push(`sesión: ${x.session}`);
  f.push(`<b>Contexto en el corte:</b> ${c.join(', ')}. <span class="mut">Son pistas, no la causa comprobada del movimiento.</span>`);
  f.push(`<span class="mut">${dDay.format(r.base[r.cut].t)}, ${dNY.format(r.base[r.cut].t)} de Nueva York</span>`);
  const les = [...new Set(z.flatMap(q => q.types))].slice(0, 3);
  el.innerHTML = `<div class="verdict ${cls}">${head}</div><div class="row" style="margin-top:10px">${r.review ? '<button class="btn main grow" data-a="back">Volver al historial</button>' : '<button class="btn main grow" data-a="start">Siguiente</button>'}</div><ul class="facts">${f.map(t => `<li>${t}</li>`).join('')}</ul><div class="row" style="margin-top:10px">${les.map(t => `<button class="btn ghost" data-a="go" data-v="aprender/${LTYPE[t]}">Repasar ${SHORT[t]}</button>`).join('')}</div>${note}`; el.scrollTop = 0;
}
function answer(v) {
  const r = round; if (r.answered) return; r.answered = true; r.ans = v;
  if (r.kind === 'dir') { r.ok = v === 0 ? null : v === r.res.dir; if (v) { r.plan = ICT.plan(r.base, r.cut, v, r.an.atr[r.cut], r.z[0]); r.tr = ICT.trade(r.base, r.cut, r.plan, r.rr); r.end = Math.min(r.base.length - 1, Math.max(r.end, Math.min(r.tr.i, r.cut + 90) + 5)); } }
  else r.ok = v === r.res.answer;
  S.log.push({ kind: r.kind, tf: r.tf, t0: r.base[0].t, cut: r.cut, ts: Date.now(), z: r.z, ans: v, ok: r.ok, r: r.tr ? +r.tr.r.toFixed(3) : null, rr: r.rr, sess: r.ctx.session, hard: r.hard }); if (S.log.length > 3000) S.log.shift(); save();
  r.view = r.tf; for (const b of M.querySelectorAll('[data-a=vtf]')) b.setAttribute('aria-pressed', b.dataset.v === r.tf);
  r.playing = true; paint(); sheet();
  const step = Math.max(1, Math.ceil((r.end - r.cut) / 45)); timer = setInterval(() => { r.shown = Math.min(r.end, r.shown + step); if (r.shown >= r.end) finish(); else paint(true); }, matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : 85);
}
function finish() { clearInterval(timer); round.shown = round.end; round.playing = false; paint(true); sheet(); }
async function review(i) {
  const e = S.log[i], id = ++seq; toast('Cargando ejercicio…'); const d = await chunk(e.tf, e.t0); if (id !== seq) return;
  if (!d || !d.base[e.cut]) return toast('Necesitas internet para abrir este ejercicio.');
  const at = ICT.atrs(d.base)[e.cut], res = e.kind === 'dir' ? ICT.direction(d.base, e.cut, at) : ICT.reaction(d.base, e.cut, e.z, at); if (!res) return toast('Ya no se puede reconstruir este ejercicio.');
  round = { ...d, kind: e.kind, cut: e.cut, res, hard: e.hard, multi: true, rr: e.rr, z: e.z, ans: e.ans, ok: e.ok, answered: true, review: true };
  if (e.kind === 'dir' && e.ans) { round.plan = ICT.plan(d.base, e.cut, e.ans, at, e.z[0]); round.tr = ICT.trade(d.base, e.cut, round.plan, e.rr); }
  round.end = Math.min(d.base.length - 1, Math.max(res.i, round.tr ? Math.min(round.tr.i, e.cut + 90) : 0) + 12); round.shown = round.end; go('ejercicio');
}

/* ---------- Estudiar ---------- */
async function studyView(ex) {
  const id = seq; study ??= { tf: '15m', mode: 'now' };
  if (ex && NAME[ex]) study = { tf: study.tf, mode: 'ex', type: ex };
  view(`<div class="bar"><div class="grow">${seg('stf', TFS.map(t => [t, t]), study.tf)}</div></div><div class="stage"><canvas aria-label="Gráfica de velas de BTC"></canvas><div class="load">Cargando velas…</div></div><div class="chips">${chipHTML()}</div><div class="sheet" id="sh"></div>`, true);
  chart = new Chart($('canvas', M), { bars: 90, onTap: z => studySheet(z) });
  let c = study.c, n = study.n;
  if (!c || study.ctf !== study.tf || study.cm !== study.mode + (study.type || '')) {
    study.sel = null; study.off = false; c = null;
    if (study.mode === 'now') { c = await klines(study.tf, 'limit=1000'); n = c ? c.length - 1 : 0; }
    if (id !== seq) return;
    for (let k = 0; !c && k < 5; k++) {
      const d = await chunk(study.tf); if (id !== seq) return; study.off = !!d.offline; study.rtf = d.tf;
      if (study.type && study.mode === 'ex') { const l = ICT.directionCuts(d.base, ICT.analyze(d.base), study.type).filter(x => x.res.dir === x.zone.dir); if (!l.length && k < 4) continue; const x = l[Math.floor(Math.random() * l.length)]; c = d.base; n = x ? Math.min(c.length - 1, x.res.i + 6) : 600; study.sel = x && x.zone; }
      else { c = d.base; n = 400 + Math.floor(Math.random() * 300); }
    }
    Object.assign(study, { c, n, ctf: study.tf, cm: study.mode + (study.type || '') });
  }
  $('.load', M).remove(); studyPaint(); studySheet(study.sel);
}
function studyPaint(keep) {
  const tf = study.off ? study.rtf : study.tf, c = study.c.slice(0, study.n + 1), ov = layers(c, ICT.analyze(c), tf, S.lay), z = study.sel;
  if (z) { ov.zones = ov.zones.filter(q => q.top < z.bot || q.bot > z.top); ov.zones.push({ ...z, i0: undefined, col: COL.amber, label: `${SHORT[z.type]} ${side(z.dir)}` }); ov.focus = [z.top, z.bot]; }
  chart.o.time = timeF(tf); chart.set(c, ov, keep);
}
function studySheet(z) {
  const past = study.mode !== 'now', ex = study.mode === 'ex' && z && study.sel && z.id === study.sel.id;
  $('#sh').innerHTML = `${z && z.type ? `<p><b>${NAME[z.type]} ${side(z.dir)}</b>, de ${fmtP(z.bot)} a ${fmtP(z.top)}. ${WHY[z.type](z.dir)}${z.touch !== null && !ex ? ' Ya fue tocada.' : ''}</p>${ex ? '<p class="mut">Escogí uno que sí funcionó para que veas la forma. En Practicar salen también los que fallan.</p>' : ''}<button class="btn ghost" style="margin:8px 0" data-a="go" data-v="aprender/${LTYPE[z.type]}">Ver lección</button>` : '<p class="mut">Toca una zona para saber qué es y por qué se marcó.</p>'}${study.off ? `<p class="mut">Sin conexión: tramo guardado de ${study.rtf}.</p>` : ''}
  <div class="row" style="margin-top:10px"><button class="btn grow" data-a="smode" data-v="now">Ahora</button><button class="btn grow" data-a="smode" data-v="rnd">Al azar</button>${past ? '<button class="btn" data-a="step" data-v="1">+1</button><button class="btn" data-a="step" data-v="10">+10</button>' : ''}</div>`;
}

/* ---------- Aprender ---------- */
function learn() {
  const n = Object.keys(S.done).length; let g = '';
  view(`<h1>Aprende ICT</h1><p class="mut">${n} de ${LESSONS.length} lecciones aprobadas. Van en orden, de lo básico a operar.</p>` + LESSONS.map(l => (l.g !== g ? `<div class="g">${g = l.g}</div>` : '') + `<button class="les" data-a="go" data-v="aprender/${l.id}"><span>${l.t}<small>${l.s}</small></span>${S.done[l.id] ? '<em>Aprobada</em>' : ''}</button>`).join(''));
}
let flip = false, quiz = [];
function lesson(l) {
  flip = false; quiz = l.q.map(() => null); const next = LESSONS[LESSONS.indexOf(l) + 1];
  view(`<button class="mut" style="padding:8px 0;min-height:40px" data-a="go" data-v="aprender">‹ Lecciones</button><article><h1>${l.t}</h1><p class="mut" style="margin:0">${l.s}</p>
  ${l.d ? `<div class="dia"><canvas role="img" aria-label="Dibujo de ${l.t}"></canvas></div>${seg('flip', [[0, 'Alcista'], [1, 'Bajista']], 0)}` : ''}${l.p.map(t => `<p>${t}</p>`).join('')}
  <h2>Cómo reconocerlo</h2><ul>${l.r.map(t => `<li>${t}</li>`).join('')}</ul><h2>Errores comunes</h2><ul>${l.e.map(t => `<li>${t}</li>`).join('')}</ul>
  ${l.a ? `<div class="note"><b>Qué es de ICT y qué es de la app.</b> ${l.a}</div>` : ''}
  ${l.type ? `<div class="row" style="margin-top:16px"><button class="btn grow" data-a="go" data-v="estudiar/${l.type}">Ver uno real</button><button class="btn grow" data-a="prac" data-v="${l.type}">Practicarlo</button></div>` : ''}
  <h2>Comprueba que quedó</h2>${l.q.map((q, i) => `<div data-q="${i}" style="margin-bottom:18px"><p><b>${q[0]}</b></p>${q[1].map((o, j) => `<button class="opt" data-a="quiz" data-v="${i},${j}">${o}</button>`).join('')}<p class="mut" hidden></p></div>`).join('')}
  ${next ? `<button class="btn main wide" data-a="go" data-v="aprender/${next.id}">Siguiente: ${next.t}</button>` : ''}</article>`);
  if (l.d) { chart = new Chart($('canvas', M), { fixed: true, pad: 3 }); const b = buildDiagram(l.d, false); chart.set(b.c, b.ov); }
}
function answerQuiz(v) {
  const l = LES[location.hash.split('/')[1]], [i, j] = v.split(',').map(Number), q = l.q[i], box = $(`[data-q="${i}"]`); if (quiz[i] !== null) return;
  quiz[i] = j === q[2]; [...box.querySelectorAll('.opt')].forEach((b, k) => { if (k === q[2]) b.classList.add('y'); else if (k === j) b.classList.add('n'); });
  const p = $('p[hidden]', box); p.hidden = false; p.textContent = (quiz[i] ? 'Correcto. ' : 'No. ') + q[3];
  if (quiz.every(x => x === true)) { S.done[l.id] = true; save(); toast('Lección aprobada'); }
}

/* ---------- Progreso ---------- */
function wilson(k, n) { const z = 1.96, p = k / n, d = 1 + z * z / n, m = (p + z * z / 2 / n) / d, e = z * Math.sqrt(p * (1 - p) / n + z * z / 4 / n / n) / d; return [m - e, m + e].map(x => Math.round(x * 100)); }
const pct = (k, n) => n ? Math.round(100 * k / n) + '%' : '–';
function table(title, rows) { rows = rows.filter(r => r[1].length); return rows.length ? `<h2>${title}</h2><div class="tw"><table><tr><th>&nbsp;</th><th>Intentos</th><th>Acierto</th><th>Rango probable</th></tr>${rows.map(([n, l]) => { const k = l.filter(e => e.ok).length, w = wilson(k, l.length); return `<tr><td>${n}</td><td>${l.length}</td><td>${pct(k, l.length)}</td><td>${w[0]}–${w[1]}%</td></tr>`; }).join('')}</table></div>` : ''; }
let info = 'Versión ' + BUILD + '.';
function progress() {
  const L = S.log.filter(e => e.ok !== null), D = L.filter(e => e.kind === 'dir'), A = L.filter(e => e.kind === 'abc'), R = D.filter(e => e.r !== null), sum = R.reduce((a, e) => a + e.r, 0);
  let body = '<p style="margin-top:12px">Todavía no hay resultados. Haz tu primer ejercicio y aquí verás en qué aciertas y en qué fallas.</p>';
  if (L.length) {
    const kd = D.filter(e => e.ok).length, w = D.length ? wilson(kd, D.length) : null;
    const msg = D.length < 30 ? `Llevas ${D.length} de dirección. Con menos de 30, el porcentaje casi no dice nada.` : w[0] > 50 ? 'Tu acierto de dirección supera al azar (50%) hasta en el extremo bajo del rango. Buena señal; síguelo comprobando.' : w[1] < 50 ? 'Tu acierto de dirección está por debajo del azar. Revisa el historial antes de seguir.' : 'Tu acierto de dirección todavía no se distingue del azar (50%).';
    let cum = 0; const pts = [0, ...R.map(e => cum += e.r)], hi = Math.max(...pts), lo = Math.min(...pts), y = v => 74 - (v - lo) / (hi - lo || 1) * 68;
    body = `<div class="big"><div><b>${L.length}</b>ejercicios</div><div><b>${pct(L.filter(e => e.ok).length, L.length)}</b>acierto</div>${R.length ? `<div><b>${fmtR(+sum.toFixed(1))}</b>acumulado</div>` : ''}</div><p>${msg}</p>
    ${R.length > 1 ? `<h2>R acumulado</h2><svg viewBox="0 0 300 80" width="100%" role="img" aria-label="R acumulado: ${fmtR(+sum.toFixed(1))}" style="background:var(--deep);border-radius:10px"><path d="M0 ${y(0)}H300" stroke="#3a4653" stroke-dasharray="3 3"/><polyline fill="none" stroke="#e3a83b" stroke-width="1.8" points="${pts.map((v, i) => `${(i / (pts.length - 1) * 300).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/></svg><p class="mut">Promedio: ${fmtR(+(sum / R.length).toFixed(2))} por operación, sin contar comisiones.</p>` : ''}
    ${table('Por ejercicio', [['Sube o baja', D], ['A, B o C', A]])}${A.length ? '<p class="mut">En A, B o C, contestar siempre A acertó 46% en mis pruebas. Compárate con ese número, no con 25%.</p>' : ''}
    ${table('Dirección por concepto', Object.entries(NAME).map(([k, v]) => [v, D.filter(e => e.z[0].types.includes(k))]))}
    ${table('Por temporalidad', TFS.map(t => [t, L.filter(e => e.tf === t)]))}${table('Por sesión', [...ICT.KZ.map(k => k[0]), 'Fuera de killzone'].map(t => [t, L.filter(e => e.sess === t)]))}
    <h2>Historial</h2>${S.log.map((e, i) => [e, i]).slice(-40).reverse().map(([e, i]) => `<button class="les" data-a="rev" data-v="${i}"><span>${e.kind === 'dir' ? NAME[e.z[0].types[0]] || 'Zona' : 'A, B o C'}<small>${e.tf}, ${dDay.format(e.ts)}</small></span><em class="${e.ok === null ? 'neu' : e.ok ? 'ok' : 'bad'}">${e.ok === null ? 'No operé' : e.ok ? 'Acierto' : 'Fallo'}${e.r !== null ? ' ' + fmtR(+e.r.toFixed(1)) : ''}</em></button>`).join('')}`;
  }
  view(`<h1>Tu progreso</h1>${body}
  <h2>Respaldo</h2><p class="mut">Tus resultados viven solo en este teléfono. Copia el texto y guárdalo; para recuperarlo, pégalo aquí.</p><textarea id="bk" aria-label="Texto del respaldo" spellcheck="false"></textarea><div class="row"><button class="btn grow" data-a="exp">Copiar respaldo</button><button class="btn ghost grow" data-a="imp">Recuperar</button></div>
  <h2>Actualizaciones</h2><p class="mut" id="ver">${esc(info)}</p>${window.Native ? '<button class="btn wide" style="margin-top:8px" data-a="check">Buscar actualización</button>' : ''}
  <p class="mut" style="margin-top:22px">App para estudiar. No es asesoría financiera ni ejecuta operaciones. Velas de BTC/USDT de Binance. No está afiliada a ICT.</p>`);
}

/* ---------- puente con Android ---------- */
window.onUpdate = (st, msg) => { const t = { none: `Versión ${BUILD}. Ya tienes la más reciente.`, ready: 'Hay una actualización lista.', offline: `Versión ${BUILD}. No se pudo buscar: revisa tu conexión.`, missing: `Versión ${BUILD}. Todavía no hay actualizaciones publicadas.`, bad: `Versión ${BUILD}. La descarga llegó dañada y no se instaló.`, apk: 'La próxima versión necesita instalar un APK nuevo.' }[st]; if (!t) return; info = t; const v = $('#ver'); if (v) v.textContent = t; if (st === 'ready') { $('#upd').hidden = false; $('#upd span').textContent = msg ? 'Actualización lista: ' + msg : 'Actualización lista'; } };

/* ---------- acciones ---------- */
M.addEventListener('change', e => { if (e.target.id === 'ty') { S.set.type = e.target.value; save(); } });
document.body.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, v = b.dataset.v, s = S.set;
  const press = () => { for (const x of b.parentNode.children) x.setAttribute('aria-pressed', x === b); };
  if (a === 'go') go(v); else if (a === 'back') appBack();
  else if (a === 'kind') { s.kind = v; save(); const y = M.scrollTop; practice(); M.scrollTop = y; } else if (a === 'tf' || a === 'rr') { s[a] = a === 'rr' ? +v : v; save(); const y = M.scrollTop; practice(); M.scrollTop = y; }
  else if (a === 'tog') { s[v] = !s[v]; b.setAttribute('aria-checked', s[v]); save(); }
  else if (a === 'start') start(); else if (a === 'ans') answer(+v); else if (a === 'skip') finish();
  else if (a === 'vtf') { round.view = v; press(); paint(); }
  else if (a === 'lay') { S.lay[v] = !S.lay[v]; save(); if (round && location.hash === '#ejercicio') paint(true); else { b.setAttribute('aria-pressed', S.lay[v]); studyPaint(true); } }
  else if (a === 'shot') { const r = round, url = chart.image(`BTC/USDT ${r.view}`, r.answered && !r.playing ? `${dDay.format(r.base[r.cut].t)}  ${$('.verdict') ? $('.verdict').textContent : ''}` : 'Gráfica cortada: ¿qué sigue?'), n = `ict-btc-${Date.now()}.png`; if (window.Native) toast(Native.saveImage(url.split(',')[1], n) ? 'Captura guardada en tu galería' : 'No se pudo guardar la captura'); else { const l = document.createElement('a'); l.href = url; l.download = n; l.click(); } }
  else if (a === 'stf') { study.tf = v; study.c = null; seq++; studyView(); } else if (a === 'smode') { study = { tf: study.tf, mode: v }; seq++; if (location.hash !== '#estudiar') go('estudiar'); else studyView(); }
  else if (a === 'step') { study.n = Math.min(study.c.length - 1, study.n + +v); studyPaint(true); }
  else if (a === 'flip') { flip = v === '1'; press(); const d = buildDiagram(LES[location.hash.split('/')[1]].d, flip); chart.set(d.c, d.ov); }
  else if (a === 'quiz') answerQuiz(v); else if (a === 'prac') { s.kind = 'dir'; s.type = v; save(); start(); }
  else if (a === 'rev') review(+v);
  else if (a === 'exp') { const t = $('#bk'); t.value = JSON.stringify(S); t.select(); try { await navigator.clipboard.writeText(t.value); toast('Respaldo copiado'); } catch { toast(document.execCommand('copy') ? 'Respaldo copiado' : 'Selecciona el texto y cópialo'); } }
  else if (a === 'imp') { let x; try { x = JSON.parse($('#bk').value); } catch {} if (!x || !Array.isArray(x.log)) return toast('Ese texto no es un respaldo válido'); const n = clean(x), had = new Set(S.log.map(q => q.ts)); S.log = [...S.log, ...n.log.filter(q => !had.has(q.ts))].sort((p, q) => p.ts - q.ts); Object.assign(S.done, n.done); save(); progress(); toast('Respaldo recuperado'); }
  else if (a === 'check') { $('#ver').textContent = 'Buscando…'; Native.check(); } else if (a === 'restart') Native.restart();
});
route();
if (window.Native) Native.ready();
