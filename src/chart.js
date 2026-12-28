/* Gráfica de velas en canvas: arrastrar, pellizcar, tocar zonas. */
const COL = { bg: '#11161c', grid: '#1d252e', text: '#8d9aa8', ink: '#e8edf2', up: '#35b597', dn: '#e4685d', amber: '#e3a83b', line: '#5f7387' };
const rgba = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
const fmtP = p => p >= 1000 ? p.toLocaleString('en-US', { maximumFractionDigits: 0 }) : p.toFixed(1);

class Chart {
  constructor(cv, o = {}) {
    this.cv = cv; this.o = o; this.c = []; this.ov = {}; this.n = o.bars || 80; this.off = 0; this.ptr = new Map();
    this.ro = new ResizeObserver(() => this.draw()); this.ro.observe(cv);
    if (o.fixed) return;
    cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', e => { try { cv.setPointerCapture(e.pointerId); } catch {} this.ptr.set(e.pointerId, e.offsetX); this.moved = 0; this.start = [e.offsetX, e.offsetY]; });
    cv.addEventListener('pointermove', e => {
      if (!this.ptr.has(e.pointerId)) return;
      const old = this.ptr.get(e.pointerId), xs = [...this.ptr.values()];
      this.ptr.set(e.pointerId, e.offsetX); const now = [...this.ptr.values()];
      if (now.length === 1) { const d = e.offsetX - old; this.moved += Math.abs(d); this.off += d / this.bw; }
      else { this.moved = 99; const a = Math.abs(xs[0] - xs[1]), b = Math.abs(now[0] - now[1]); if (a > 10 && b > 10) this.n *= a / b; }
      this.draw();
    });
    const up = e => { if (this.ptr.delete(e.pointerId) && e.type === 'pointerup' && this.moved < 6) this.tap(...this.start); };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); this.n *= e.deltaY > 0 ? 1.12 : .89; this.draw(); }, { passive: false });
  }
  set(c, ov, keep) { this.c = c; this.ov = ov || {}; if (!keep) { this.off = 0; this.n = this.o.bars || 80; } this.draw(); }
  tap(x, y) {
    const hit = (this.boxes || []).filter(b => x >= b.x0 - 6 && x <= b.x1 + 6 && y >= b.y0 - 8 && y <= b.y1 + 8).sort((a, b) => (a.y1 - a.y0) - (b.y1 - b.y0))[0];
    if (this.o.onTap) this.o.onTap(hit ? hit.z : null);
  }
  idx(t) { let a = 0, b = this.c.length; while (a < b) { const m = (a + b) >> 1; if (this.c[m].t <= t) a = m + 1; else b = m; } return a - 1; }
  draw(g0, W0, H0) {
    const cv = this.cv, dpr = g0 ? 1 : window.devicePixelRatio || 1, W = W0 || cv.clientWidth, H = H0 || cv.clientHeight; if (!W || !H) return;
    let g = g0;
    if (!g) { const w = Math.round(W * dpr), h = Math.round(H * dpr); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); }
    g.fillStyle = COL.bg; g.fillRect(0, 0, W, H);
    const c = this.c, ov = this.ov, fixed = this.o.fixed; if (!c.length) return;
    const AX = fixed ? 0 : 54, AY = fixed ? 0 : 20, pw = W - AX, ph = H - AY;
    if (fixed) this.n = c.length + (this.o.pad ?? 3); else this.n = Math.min(320, Math.max(18, this.n));
    const bw = this.bw = pw / this.n, gap = fixed ? (this.o.pad ?? 3) - .5 : Math.max(3, this.n * .14);
    if (!fixed) this.off = Math.min(Math.max(this.off, -this.n * .5), Math.max(0, c.length - this.n * .5));
    const last = c.length - 1 - this.off, X = i => pw - (last - i + gap) * bw, i0 = Math.max(0, Math.floor(last + gap - this.n)), i1 = Math.min(c.length - 1, Math.ceil(last + gap));
    let hi = -Infinity, lo = Infinity;
    for (let i = i0; i <= i1; i++) { hi = Math.max(hi, c[i].h); lo = Math.min(lo, c[i].l); }
    if (!isFinite(hi)) return;
    const sp0 = hi - lo;
    for (const p of ov.focus || []) if (p < hi + sp0 * 1.5 && p > lo - sp0 * 1.5) { hi = Math.max(hi, p); lo = Math.min(lo, p); }
    const m = (hi - lo || 1) * .09; hi += m; lo -= m;
    const Y = p => (hi - p) / (hi - lo) * ph, font = (s, b) => g.font = `${b ? 600 : 400} ${s}px system-ui,sans-serif`;
    this.boxes = []; const labels = [];
    const free = (y, h = 13) => labels.every(q => Math.abs(q - y) > h) && (labels.push(y), true);

    // sesiones
    for (const s of ov.sessions || []) { const a = X(this.idx(s.t0)) - bw / 2, b = X(this.idx(s.t1 - 1)) + bw / 2; if (b < 0 || a > pw) continue; g.fillStyle = rgba('#7f93a8', .08); g.fillRect(a, 0, b - a, ph); if (b - a > 26) { font(10); g.fillStyle = COL.text; g.textAlign = 'left'; g.fillText(s.name, Math.max(2, a + 3), 11); } }
    // cuadrícula y eje
    if (!fixed) {
      const raw = (hi - lo) / 6, e = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 5, 10].map(k => k * e).find(k => k >= raw);
      font(10.5); g.textAlign = 'left'; g.textBaseline = 'middle';
      for (let p = Math.ceil(lo / st) * st; p < hi; p += st) { g.strokeStyle = COL.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(0, Y(p)); g.lineTo(pw, Y(p)); g.stroke(); g.fillStyle = COL.text; g.fillText(fmtP(p), pw + 5, Y(p)); }
    }
    g.save(); g.beginPath(); g.rect(0, 0, pw, ph); g.clip();
    // premium / discount
    if (ov.pd) { const r = ov.pd, h = Y(r.hi.p), l = Y(r.lo.p), q = Y(r.eq), a = Math.max(0, X(this.idx(Math.min(r.hi.t, r.lo.t))));
      g.fillStyle = rgba(COL.dn, .06); g.fillRect(a, h, pw - a, q - h); g.fillStyle = rgba(COL.up, .06); g.fillRect(a, q, pw - a, l - q);
      const y1 = Y(r.ote[0]), y2 = Y(r.ote[2]); g.fillStyle = rgba(COL.amber, .13); g.fillRect(a, Math.min(y1, y2), pw - a, Math.abs(y2 - y1));
      font(10); g.fillStyle = COL.text; g.textAlign = 'left'; g.textBaseline = 'middle';
      for (const [t, y] of [['Premium', h + 8], ['50%', q], ['OTE', (y1 + y2) / 2], ['Discount', l - 8]]) g.fillText(t, a + 4, y); }
    // zonas
    for (const z of ov.zones || []) {
      const col = z.col || (z.dir > 0 ? COL.up : COL.dn), a = Math.max(-4, X(z.i0 ?? this.idx(z.t0)) - bw / 2), b = z.t1 ? Math.min(pw + 4, X(this.idx(z.t1)) + bw / 2) : pw + 4, y0 = Y(z.top), y1 = Y(z.bot);
      if (b < a || y1 < 0 || y0 > ph) continue;
      g.fillStyle = rgba(col, z.dim ? .08 : .2); g.fillRect(a, y0, b - a, Math.max(2, y1 - y0));
      g.strokeStyle = rgba(col, z.dim ? .35 : .8); g.lineWidth = 1; g.strokeRect(a + .5, y0 + .5, b - a - 1, Math.max(1, y1 - y0 - 1));
      if (z.mid) { g.setLineDash([3, 3]); g.beginPath(); g.moveTo(a, (y0 + y1) / 2); g.lineTo(b, (y0 + y1) / 2); g.stroke(); g.setLineDash([]); }
      this.boxes.push({ x0: a, x1: b, y0, y1, z });
    }
    // velas
    const w = Math.max(1, bw * .68);
    for (let i = i0; i <= i1; i++) { const k = c[i], x = X(i), u = k.c >= k.o; g.fillStyle = g.strokeStyle = u ? COL.up : COL.dn; g.lineWidth = Math.max(1, Math.min(1.6, bw * .14)); g.beginPath(); g.moveTo(x, Y(k.h)); g.lineTo(x, Y(k.l)); g.stroke(); const y = Y(Math.max(k.o, k.c)); g.fillRect(x - w / 2, y, w, Math.max(1, Y(Math.min(k.o, k.c)) - y)); }
    // líneas
    for (const l of ov.lines || []) { const a = l.t0 === undefined && l.i0 === undefined ? 0 : X(l.i0 ?? this.idx(l.t0)), b = l.t1 === undefined && l.i1 === undefined ? pw : X(l.i1 ?? this.idx(l.t1)), y = Y(l.p); if (b < 0 || a > pw || y < -5 || y > ph + 5) continue; g.strokeStyle = l.col || COL.line; g.lineWidth = l.w || 1; g.setLineDash(l.solid ? [] : [4, 3]); g.beginPath(); g.moveTo(a, y); g.lineTo(b, y); g.stroke(); g.setLineDash([]);
      if (l.label) { font(10.5, 1); g.fillStyle = l.col || COL.text; g.textBaseline = l.below ? 'top' : 'bottom'; g.textAlign = l.right ? 'right' : 'center'; const x = l.right ? Math.min(b, pw) - 4 : (Math.max(0, a) + Math.min(pw, b)) / 2; if (fixed || l.right || b - a > g.measureText(l.label).width * .7) g.fillText(l.label, x, y + (l.below ? 3 : -2)); } }
    // marcas sobre velas
    for (const k of ov.marks || []) { const i = k.i ?? this.idx(k.t); if (i < i0 || i > i1) continue; const top = k.at === 'H', y = Y(top ? c[i].h : c[i].l); font(fixed ? 11.5 : 10.5, 1); g.fillStyle = k.col || COL.ink; g.textAlign = 'center'; g.textBaseline = top ? 'bottom' : 'top'; g.fillText(k.label, X(i), y + (top ? -4 : 4)); }
    // nombres de zona
    g.textBaseline = 'middle';
    for (const b of this.boxes) { const z = b.z; if (!z.label) continue; const y = (Math.max(0, b.y0) + Math.min(ph, b.y1)) / 2; const x1 = Math.min(b.x1, pw);
      if (z.badge) { g.fillStyle = z.col || COL.amber; g.beginPath(); g.arc(x1 - 16, y, 11, 0, 7); g.fill(); font(13, 1); g.fillStyle = '#14181d'; g.textAlign = 'center'; g.fillText(z.badge, x1 - 16, y + .5); if (z.label !== z.badge) { font(10.5, 1); g.fillStyle = COL.ink; g.textAlign = 'right'; g.fillText(z.label, x1 - 32, y); } }
      else if (fixed || free(y)) { font(fixed ? 11.5 : 10.5, 1); g.fillStyle = z.col || (z.dir > 0 ? '#8fe0cc' : '#f6aaa2'); g.textAlign = z.left ? 'left' : 'right'; g.fillText(z.label, z.left ? b.x0 + 5 : x1 - 5, y); } }
    // corte
    if (ov.cut !== undefined) { const x = X(this.idx(ov.cut)) + bw / 2; g.strokeStyle = COL.amber; g.lineWidth = 1.5; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, ph); g.stroke(); g.setLineDash([]); }
    g.restore();
    if (!fixed) {
      const p = c[c.length - 1].c, y = Y(p); if (y > 0 && y < ph) { g.fillStyle = COL.ink; g.fillRect(pw, y - 8, AX, 16); g.fillStyle = COL.bg; font(10.5, 1); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(fmtP(p), pw + 5, y); }
      font(10); g.fillStyle = COL.text; g.textAlign = 'center'; g.textBaseline = 'middle'; const step = Math.max(1, Math.round(76 / bw));
      for (let i = Math.ceil(i0 / step) * step; i <= i1; i += step) { const x = X(i); if (x > 24 && x < pw - 24 && this.o.time) g.fillText(this.o.time(c[i].t), x, ph + AY / 2); }
    }
  }
  image(title, sub) {
    const s = 2, W = this.cv.clientWidth, H = this.cv.clientHeight, cv = document.createElement('canvas'); cv.width = W * s; cv.height = (H + 50) * s;
    const g = cv.getContext('2d'); g.scale(s, s); g.fillStyle = COL.bg; g.fillRect(0, 0, W, H + 50);
    g.fillStyle = COL.ink; g.font = '600 14px system-ui'; g.textBaseline = 'middle'; g.fillText(title, 10, 16); g.fillStyle = COL.text; g.font = '12px system-ui'; g.fillText(sub, 10, 35);
    g.save(); g.translate(0, 50); this.draw(g, W, H); g.restore(); this.draw(); return cv.toDataURL('image/png');
  }
}
