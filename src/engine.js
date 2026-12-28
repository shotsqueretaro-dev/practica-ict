/* Motor ICT. Funciones puras: reciben velas {t,o,h,l,c} y solo usan datos ya cerrados.
   Cada zona guarda `born` (vela en que ya se podía conocer), nunca antes. */
const ICT = (() => {
  const DAY = 86400000, MIN = 60000;
  const TF = { '1m': MIN, '5m': 5 * MIN, '15m': 15 * MIN, '1h': 60 * MIN, '4h': 240 * MIN, '1d': DAY, '1w': 7 * DAY };
  const STACK = { '1m': ['5m', '15m'], '5m': ['15m', '1h'], '15m': ['1h', '4h'], '1h': ['4h', '1d'], '4h': ['1d', '1w'] };
  const R = { swing: 2, atr: 14, fvgMin: 0.25, dispLeg: 1.5, eq: 0.12, bprBars: 12, bigSwing: 5, wick: 0.6 };

  const bucket = (t, tf) => {
    const off = tf === '1w' ? 4 * DAY : 0; // la semana de Binance abre en lunes UTC
    return Math.floor((t - off) / TF[tf]) * TF[tf] + off;
  };

  function aggregate(c, tf) {
    const out = [];
    for (const k of c) {
      const b = bucket(k.t, tf), last = out[out.length - 1];
      if (last && last.t === b) {
        last.h = Math.max(last.h, k.h); last.l = Math.min(last.l, k.l); last.c = k.c;
      } else out.push({ t: b, o: k.o, h: k.h, l: k.l, c: k.c });
    }
    return out;
  }

  /* Temporalidad mayor vista en el instante `cut`: historial cerrado + vela en curso
     construida solo con las velas menores que ya pasaron. */
  function higher(hist, base, cut, tf) {
    let s = 0;
    while (s <= cut && bucket(base[s].t, tf) !== base[s].t) s++;
    const live = aggregate(base.slice(s, cut + 1), tf);
    const from = live.length ? live[0].t : Infinity;
    return (hist || []).filter(k => k.t < from && k.t + TF[tf] <= base[cut].t + 1).concat(live);
  }

  function atrs(c) {
    const a = []; let v = 0;
    for (let i = 0; i < c.length; i++) {
      const tr = i ? Math.max(c[i].h - c[i].l, Math.abs(c[i].h - c[i - 1].c), Math.abs(c[i].l - c[i - 1].c)) : c[i].h - c[i].l;
      v = i < R.atr ? (v * i + tr) / (i + 1) : (v * (R.atr - 1) + tr) / R.atr;
      a.push(v);
    }
    return a;
  }

  function swings(c, n = R.swing) {
    const s = [];
    for (let i = n; i < c.length - n; i++) {
      let H = true, L = true;
      for (let j = 1; j <= n; j++) {
        if (c[i].h <= c[i - j].h || c[i].h < c[i + j].h) H = false;
        if (c[i].l >= c[i - j].l || c[i].l > c[i + j].l) L = false;
      }
      if (H) s.push({ i, k: 'H', p: c[i].h, conf: i + n });
      if (L) s.push({ i, k: 'L', p: c[i].l, conf: i + n });
    }
    return s.sort((a, b) => a.conf - b.conf || a.i - b.i);
  }

  function analyze(c) {
    const n = c.length, atr = atrs(c), sw = swings(c), zones = [], events = [], sweeps = [], pools = [];
    const add = z => { if (z.top > z.bot) { z.id = z.type + z.dir + '_' + z.t0 + '_' + z.born; zones.push(z); } };
    const zone = (type, dir, top, bot, i0, born, extra) => add({ type, dir, top, bot, i0, t0: c[i0].t, born, dead: null, touch: null, ...extra });

    // 1) Fair value gaps
    const gaps = [];
    for (let i = 2; i < n; i++) {
      const a = c[i - 2], m = c[i - 1], b = c[i], min = R.fvgMin * atr[i];
      if (b.l - a.h >= min && m.c > m.o) gaps.push({ i, dir: 1, top: b.l, bot: a.h });
      else if (a.l - b.h >= min && m.c < m.o) gaps.push({ i, dir: -1, top: a.l, bot: b.h });
    }
    for (const g of gaps) {
      zone('FVG', g.dir, g.top, g.bot, g.i - 1, g.i);
      let inv = null; // cierre completo al otro lado: se invierte
      for (let j = g.i + 1; j < n; j++) if (g.dir > 0 ? c[j].c < g.bot : c[j].c > g.top) { inv = j; break; }
      if (inv !== null) zone('IFVG', -g.dir, g.top, g.bot, g.i - 1, inv);
    }
    for (let y = 1; y < gaps.length; y++) for (let x = y - 1; x >= 0; x--) {
      const a = gaps[x], b = gaps[y];
      if (b.i - a.i > R.bprBars) break;
      if (a.dir === b.dir) continue;
      const top = Math.min(a.top, b.top), bot = Math.max(a.bot, b.bot);
      if (top - bot >= 0.1 * atr[b.i]) { zone('BPR', b.dir, top, bot, a.i - 1, b.i); break; }
    }

    // 2) Estructura: cierre más allá del último swing ya confirmado
    let trend = 0, p = 0, H = null, L = null; const seenH = [], seenL = [];
    for (let k = 0; k < n; k++) {
      while (p < sw.length && sw[p].conf <= k) { const s = sw[p++]; if (s.k === 'H') { H = { ...s }; seenH.push(s); } else { L = { ...s }; seenL.push(s); } }
      for (const dir of [1, -1]) {
        const lv = dir > 0 ? H : L;
        if (!lv || lv.done || !(dir > 0 ? c[k].c > lv.p : c[k].c < lv.p)) continue;
        lv.done = true;
        const kind = trend === -dir ? 'MSS' : 'BOS'; trend = dir;
        // origen del tramo que rompió
        let o = lv.i;
        for (let j = lv.i; j <= k; j++) if (dir > 0 ? c[j].l <= c[o].l : c[j].h >= c[o].h) o = j;
        const ext = dir > 0 ? c[o].l : c[o].h;
        const leg = Math.abs(c[k].c - ext) >= R.dispLeg * atr[k];
        const gap = gaps.find(g => g.dir === dir && g.i > o && g.i <= k + 1);
        const born = gap ? Math.max(k, gap.i) : k, disp = !!(leg && gap);
        events.push({ i: k, born, kind, dir, p: lv.p, from: lv.i, origin: o, disp });
        if (disp) { // 3) Order block: última vela contraria antes del desplazamiento
          for (let j = o; j >= Math.max(0, o - 5); j--) if (dir > 0 ? c[j].c < c[j].o : c[j].c > c[j].o) {
            // toda la serie seguida de velas contrarias cuenta como un solo bloque
            let f = j; while (f > 0 && j - f < 4 && (dir > 0 ? c[f - 1].c < c[f - 1].o : c[f - 1].c > c[f - 1].o)) f--;
            const s = c.slice(f, j + 1);
            zone('OB', dir, Math.max(...s.map(q => q.h)), Math.min(...s.map(q => q.l)), f, born, { ev: k, open: c[f].o, mt: (c[f].o + c[j].c) / 2 }); break;
          }
        }
        if (kind === 'MSS' && leg) { // 4) Breaker / mitigation
          const prev = (dir > 0 ? seenL : seenH).filter(s => s.i < lv.i).pop();
          if (prev) {
            const raid = dir > 0 ? ext < prev.p : ext > prev.p;
            for (let j = lv.i; j >= prev.i; j--) if (dir > 0 ? c[j].c > c[j].o : c[j].c < c[j].o) {
              zone(raid ? 'BRK' : 'MIT', dir, c[j].h, c[j].l, j, k, { ev: k, raid: raid ? prev.p : null }); break;
            }
          }
        }
      }
    }

    // Rejection block: de los cuerpos a la punta de la mecha en un swing con mecha larga
    for (const s of sw) {
      const near = c.slice(s.i - 1, s.i + 2), up = s.k === 'H';
      const body = up ? Math.max(...near.map(q => Math.max(q.o, q.c))) : Math.min(...near.map(q => Math.min(q.o, q.c)));
      if (Math.abs(s.p - body) >= R.wick * atr[s.i]) zone('RB', up ? -1 : 1, up ? s.p : body, up ? body : s.p, s.i, s.conf);
    }

    // 5) Liquidez: máximos/mínimos, iguales y barridas
    for (const s of sw) {
      let end = null, swept = false;
      for (let j = s.i + 1; j < n; j++) if (s.k === 'H' ? c[j].h > s.p : c[j].l < s.p) {
        end = Math.max(j, s.conf); swept = s.k === 'H' ? c[j].c < s.p : c[j].c > s.p;
        if (swept && j >= s.conf) sweeps.push({ i: j, dir: s.k === 'H' ? -1 : 1, p: s.p, from: s.i });
        break;
      }
      const twin = pools.slice(-12).find(q => q.k === s.k && Math.abs(q.p - s.p) <= R.eq * atr[s.i] && (q.end === null || q.end >= s.i));
      pools.push({ ...s, end, eq: twin ? twin.i : null });
    }

    // 6) Vida de cada zona: primer toque e invalidación por cierre
    for (const z of zones) for (let j = z.born + 1; j < n; j++) {
      if (z.touch === null && (z.dir > 0 ? c[j].l <= z.top : c[j].h >= z.bot)) z.touch = j;
      if (z.dir > 0 ? c[j].c < z.bot : c[j].c > z.top) { z.dead = j; break; }
    }
    zones.sort((a, b) => a.born - b.born);
    return { atr, sw, zones, events, sweeps, pools };
  }

  /* Rango operativo: último máximo y mínimo importantes */
  function range(c) {
    const s = swings(c, R.bigSwing); let H = null, L = null;
    for (const x of s) if (x.k === 'H') H = x; else L = x;
    if (!H || !L) return null;
    let hi = H, lo = L;
    for (let j = Math.min(H.i, L.i); j < c.length; j++) { // extender si ya se superó
      if (c[j].h > hi.p) hi = { i: j, p: c[j].h };
      if (c[j].l < lo.p) lo = { i: j, p: c[j].l };
    }
    const d = hi.p - lo.p, dir = hi.i > lo.i ? 1 : -1;
    const at = f => dir > 0 ? hi.p - d * f : lo.p + d * f;
    return { hi, lo, dir, eq: lo.p + d / 2, ote: [at(.62), at(.705), at(.79)] };
  }

  const nyF = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
  function ny(t) { const p = nyF.formatToParts(t), g = k => +p.find(x => x.type === k).value; return g('hour') + g('minute') / 60; }
  const KZ = [['Asia', 20, 24], ['Londres', 2, 5], ['Nueva York AM', 7, 10], ['Cierre de Londres', 10, 12], ['Nueva York PM', 13.5, 16]];
  const session = t => { const h = ny(t), z = KZ.find(k => h >= k[1] && h < k[2]); return z ? z[0] : 'Fuera de killzone'; };

  /* ---------- Ejercicios ---------- */
  const DIR = { barrier: 2, horizon: 60 }, ABC = { react: 2, horizon: 150, maxW: 2.5, far: 7 };

  /* ¿Qué distancia recorrió primero: +2 ATR o −2 ATR? */
  function direction(c, cut, atr) {
    const e = c[cut].c, d = DIR.barrier * atr;
    for (let j = cut + 1; j < c.length && j <= cut + DIR.horizon; j++) {
      const u = c[j].h >= e + d, w = c[j].l <= e - d;
      if (u && w) return null;
      if (u || w) return { dir: u ? 1 : -1, i: j };
    }
    return null;
  }

  /* Plan simple: stop detrás de la zona (o del extremo reciente), objetivo en múltiplos de R */
  function plan(c, cut, dir, atr, z) {
    const e = c[cut].c, rec = c.slice(Math.max(0, cut - 5), cut + 1);
    let s = dir > 0 ? Math.min(...rec.map(k => k.l)) : Math.max(...rec.map(k => k.h));
    if (z && z.dir === dir) s = dir > 0 ? Math.min(s, z.bot) : Math.max(s, z.top);
    const risk = Math.min(3 * atr, Math.max(0.8 * atr, Math.abs(e - s) + 0.1 * atr));
    return { dir, entry: e, risk, stop: e - dir * risk };
  }
  function trade(c, cut, p, rr) {
    const tp = p.entry + p.dir * p.risk * rr, end = Math.min(c.length - 1, cut + ABC.horizon);
    for (let j = cut + 1; j <= end; j++) {
      if (p.dir > 0 ? c[j].l <= p.stop : c[j].h >= p.stop) return { r: -1, i: j, how: 'stop' }; // misma vela: se cuenta el stop
      if (p.dir > 0 ? c[j].h >= tp : c[j].l <= tp) return { r: rr, i: j, how: 'objetivo' };
    }
    return { r: p.dir * (c[end].c - p.entry) / p.risk, i: end, how: 'tiempo' };
  }

  /* Los cortes se eligen por algo visible en ese momento (primer toque de una zona),
     no por el resultado. Por eso salen también zonas que fallan. */
  function directionCuts(c, an, type) {
    const out = [];
    for (const z of an.zones) {
      const t = z.touch;
      if (t === null || t < 250 || t > c.length - 160 || t < z.born + 3 || z.dead === t) continue;
      if (type && z.type !== type) continue;
      if (z.top - z.bot > ABC.maxW * an.atr[t] || t - z.born > 150) continue;
      const res = direction(c, t, an.atr[t]);
      if (res) out.push({ cut: t, zone: z, res });
    }
    return out;
  }

  /* Grupos A/B/C de zonas vigentes y sin tocar, delante del precio */
  function clusters(c, an, cut, dir) {
    const px = c[cut].c, a = an.atr[cut];
    const zs = an.zones.filter(z => z.dir === dir && z.born <= cut && (z.dead === null || z.dead > cut) && (z.touch === null || z.touch > cut)
      && (dir > 0 ? z.top < px : z.bot > px) && z.top - z.bot <= ABC.maxW * a && z.top - z.bot >= 0.15 * a)
      .sort((x, y) => dir > 0 ? y.top - x.top : x.bot - y.bot);
    const g = [];
    for (const z of zs) {
      const l = g[g.length - 1];
      if (l && (dir > 0 ? z.top >= l.bot - 0.4 * a : z.bot <= l.top + 0.4 * a)) {
        const top = Math.max(l.top, z.top), bot = Math.min(l.bot, z.bot);
        if (top - bot <= 3 * a) { l.top = top; l.bot = bot; l.t0 = Math.min(l.t0, z.t0); l.zones.push(z); }
        continue; // si no cabe, se ignora para no dejar zonas encimadas
      }
      g.push({ dir, top: z.top, bot: z.bot, t0: z.t0, zones: [z] });
    }
    return g.slice(0, 3);
  }

  /* Reacciona = tras tocarla, el precio se aleja 2 ATR antes de cerrar al otro lado */
  function reaction(c, cut, g, atr) {
    const dir = g[0].dir, need = ABC.react * atr, log = g.map(() => ({ touch: null, dead: null, react: null, max: 0 }));
    let k = 0;
    for (let j = cut + 1; j < c.length && j <= cut + ABC.horizon; j++) {
      const away = z => dir > 0 ? c[j].h - z.top : z.bot - c[j].l;
      for (let q = k; q < g.length; q++) {
        const z = g[q], s = log[q];
        if (s.touch !== null && j > s.touch) {
          s.max = Math.max(s.max, away(z));
          if (s.max >= need) { s.react = j; return { answer: q, i: j, log }; }
        }
        if (s.touch === null && (dir > 0 ? c[j].l <= z.top : c[j].h >= z.bot)) s.touch = j;
        if (s.touch === null) break;
        if (dir > 0 ? c[j].c < z.bot : c[j].c > z.top) { s.dead = j; k = q + 1; continue; }
        break;
      }
      if (k >= g.length) return { answer: 3, i: j, log };
      if (k > 0 && log[k].touch === null && away(g[k - 1]) >= need) return { answer: 3, i: j, log }; // giró entre dos zonas
    }
    return null;
  }

  function abcCuts(c, an) {
    const out = [];
    for (let cut = 250; cut < c.length - 160; cut += 2) for (const dir of [1, -1]) {
      const a = an.atr[cut];
      if (dir * (c[cut].c - c[cut - 6].c) > -0.8 * a) continue; // el precio viene hacia las zonas
      const g = clusters(c, an, cut, dir);
      if (g.length < 3) continue;
      if (Math.abs(c[cut].c - (dir > 0 ? g[2].top : g[2].bot)) > ABC.far * a) continue;
      const res = reaction(c, cut, g, a);
      if (res) out.push({ cut, dir, groups: g, res });
    }
    return out;
  }

  /* Contexto conocido en el corte, para la explicación */
  function context(c, an, cut) {
    const past = c.slice(0, cut + 1), rg = range(past), ev = an.events.filter(e => e.i <= cut).pop();
    const sweep = an.sweeps.filter(s => s.i <= cut && s.i >= cut - 10).pop();
    return { range: rg, trend: ev ? ev.dir : 0, lastEvent: ev, sweep, session: session(c[cut].t), side: rg ? (c[cut].c > rg.eq ? 'premium' : 'discount') : null };
  }

  return { TF, STACK, R, DIR, ABC, KZ, bucket, aggregate, higher, atrs, swings, analyze, range, ny, session, direction, plan, trade, directionCuts, clusters, reaction, abcCuts, context };
})();
if (typeof module !== 'undefined') module.exports = ICT;
