// El dibujo: notas que caen sobre el piano, o tablatura que corre sobre el diapasón
import { isBlack, noteName, chordName } from './theory.js';
import { TUNING } from './arrange.js';

export const HANDS = ['#ff7a5c', '#8fd8ee'];
export const STR = { guitar: ['#ff7a5c', '#ffc94d', '#8fd8ee', '#f59cc3', '#c3e07c', '#f7ecdb'], bass: ['#ff7a5c', '#ffc94d', '#8fd8ee', '#f59cc3'] };
const IVORY = '#f7ecdb', LAMP = '#ffd98a', FONT = 'Figtree, system-ui, sans-serif';
const mix = (a, b, k) => { const h = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)), A = h(a), B = h(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join()})`; };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Stage {
  constructor(canvas) {
    this.c = canvas; this.x = canvas.getContext('2d'); this.sparks = []; this.lit = new Map(); this.names = true; this.latin = true; this.touch = new Map();
    this.drops = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), l: .5 + Math.random(), v: .25 + Math.random() * .35 }));
    this.glow = document.createElement('canvas'); this.glow.width = this.glow.height = 64;
    const g = this.glow.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,226,170,.95)'); r.addColorStop(.35, 'rgba(255,150,90,.4)'); r.addColorStop(1, 'rgba(255,120,80,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    this.ro = new ResizeObserver(() => this.size()); this.ro.observe(canvas); this.size();
  }
  size() {
    const d = Math.min(2.5, devicePixelRatio || 1), w = this.c.clientWidth, h = this.c.clientHeight; if (!w || !h) return;
    this.w = w; this.h = h; this.c.width = w * d; this.c.height = h * d; this.x.setTransform(d, 0, 0, d, 0, 0); this.layout();
  }
  set({ part, chords, key, bars }) { this.part = part; this.chords = chords; this.key = key; this.bars = bars; this.maxD = part.notes.reduce((m, n) => Math.max(m, n.d), 0); this.view = null; this.sparks = []; this.layout(); }
  layout() {
    if (!this.part || !this.w) return;
    if (this.part.inst === 'piano') {
      let lo = 127, hi = 0; for (const n of this.part.notes) { lo = Math.min(lo, n.p); hi = Math.max(hi, n.p); }
      if (hi < lo) { lo = 60; hi = 72; }
      lo -= lo % 12; hi += 11 - hi % 12;
      const want = this.w > 700 ? 35 : 14; // teclas blancas mínimas
      while ((hi - lo + 1) / 12 * 7 < want) { if (60 - lo < hi - 60 && lo > 24 || hi >= 107) lo -= 12; else hi += 12; }
      lo = Math.max(21, lo); hi = Math.min(108, hi);
      const whites = []; for (let p = lo; p <= hi; p++) if (!isBlack(p)) whites.push(p);
      const ww = this.w / whites.length; this.keys = new Map();
      whites.forEach((p, i) => this.keys.set(p, { x: i * ww, w: ww }));
      for (let p = lo; p <= hi; p++) if (isBlack(p)) { const k = this.keys.get(p - 1); if (k) this.keys.set(p, { x: k.x + ww - ww * .31, w: ww * .62, b: true }); }
      this.kh = Math.min(this.h * .3, Math.max(84, Math.min(190, ww * 5.2))); this.ground = this.h - this.kh; this.secs = Math.max(2.2, Math.min(4.2, this.ground / 125));
    } else {
      const n = TUNING[this.part.inst].length;
      this.fh = Math.min(this.h * .42, 30 * n + 26); this.ground = this.h - this.fh; this.hit = Math.max(54, this.w * .2); this.secs = Math.max(2.6, Math.min(6, (this.w - this.hit) / 125));
    }
  }
  burst(notes) { if (calm.matches) return; for (const n of notes) { const o = this.spot(n); if (!o) continue; for (let i = 0; i < 16; i++) this.sparks.push({ x: o[0] + (Math.random() - .5) * 14, y: o[1], vx: (Math.random() - .5) * 110, vy: -50 - Math.random() * 190, a: 1, r: .8 + Math.random() * 1.5 }); } if (this.sparks.length > 420) this.sparks.splice(0, this.sparks.length - 420); }
  spot(n) { if (this.part.inst === 'piano') { const k = this.keys.get(n.p); return k && [k.x + k.w / 2, this.ground]; } return [this.hit, this.laneY(n.s)]; }
  laneY(s) { const n = TUNING[this.part.inst].length, top = 44, bot = this.ground - 26; return bot - s * (bot - top) / (n - 1); }
  // Qué nota hay bajo el dedo
  at(px, py) {
    if (!this.part || py < this.ground) return null;
    if (this.part.inst === 'piano') { let w = null; for (const [p, k] of this.keys) if (px >= k.x && px < k.x + k.w) { if (k.b) { if (py < this.ground + this.kh * .62) return { p }; } else w = p; } return w === null ? null : { p: w }; }
    const g = this.neck(), T = TUNING[this.part.inst], s = Math.round((g.y1 - py) / g.gap); if (s < 0 || s >= T.length) return null;
    const f = px < g.x0 ? 0 : Math.floor(this.view + (px - g.x0) / g.fw) + 1; return { p: T[s] + f, s, f };
  }
  neck() { const n = TUNING[this.part.inst].length, y0 = this.ground + 15, y1 = this.h - 24, x0 = 50, span = this.span || 7; return { y0, y1, x0, gap: (y1 - y0) / (n - 1), fw: (this.w - x0 - 6) / span, span }; }

  draw(t, dt, { hits = new Map(), mine = null, loop = null, playing = false, preview = false, wait = null } = {}) {
    if (!this.part || !this.w) return;
    const x = this.x, { w, ground } = this; x.clearRect(0, 0, w, this.h);
    this.rain(dt, playing || preview);
    // Notas visibles: búsqueda binaria, contando las largas que empezaron antes
    const N = this.part.notes, find = v => { let lo = 0, hi = N.length; while (lo < hi) { const m = (lo + hi) >> 1; N[m].t < v ? lo = m + 1 : hi = m; } return lo; };
    const vis = N.slice(find(t - Math.max(this.maxD, 1)), find(t + this.secs + .1));
    this.now = vis.filter(n => n.t <= t + .015 && n.t + n.d > t);
    if (this.part.inst === 'piano') this.piano(t, vis, hits, mine, loop, wait); else this.strings(t, vis, hits, loop, wait);
    x.globalCompositeOperation = 'lighter';
    if (!calm.matches && playing) for (const n of this.now) if (Math.random() < dt * 26) { const o = this.spot(n); if (o) this.sparks.push({ x: o[0] + (Math.random() - .5) * 12, y: o[1], vx: (Math.random() - .5) * 50, vy: -40 - Math.random() * 120, a: .9, r: .7 + Math.random() }); }
    x.fillStyle = LAMP; this.sparks = this.sparks.filter(s => (s.a -= dt * 1.1) > 0);
    for (const s of this.sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 60 * dt; x.globalAlpha = s.a; x.fillRect(s.x, s.y, s.r, s.r); }
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  }
  rain(dt, move) {
    const x = this.x; x.strokeStyle = 'rgba(247,236,219,.09)'; x.lineWidth = 1; x.beginPath();
    for (const d of this.drops) { if (move && !calm.matches) { d.y += d.v * dt; if (d.y > 1.05) { d.y = -.08; d.x = Math.random(); } } const px = d.x * this.w, py = d.y * this.ground; if (py < 0) continue; x.moveTo(px, py); x.lineTo(px - 1.5, Math.min(this.ground, py + 13 * d.l)); }
    x.stroke();
  }
  pill(a, b, w, h, col, r = 6) { const x = this.x; x.fillStyle = col; x.beginPath(); x.roundRect(a, b, w, h, Math.min(r, w / 2, h / 2)); x.fill(); }

  piano(t, vis, hits, mine, loop, wait) {
    const x = this.x, { w, ground, kh, keys } = this, pps = ground / this.secs, Y = v => ground - (v - t) * pps;
    x.fillStyle = 'rgba(247,236,219,.035)'; for (const [, k] of keys) if (k.b) x.fillRect(k.x, 0, k.w, ground);
    if (loop) { x.fillStyle = 'rgba(255,217,138,.1)'; const a = Math.min(ground, Y(loop[0])), b = Math.max(0, Y(loop[1])); if (a > b) x.fillRect(0, b, w, a - b); }
    x.font = `600 13px ${FONT}`; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    for (const b of this.bars || []) { const y = Y(b); if (y < -2 || y > ground) continue; x.fillStyle = 'rgba(247,236,219,.16)'; x.fillRect(0, y, w, 1); }
    for (const pass of [false, true]) for (const n of vis) {
      const k = keys.get(n.p); if (!k || !!k.b !== pass) continue;
      const y1 = Math.min(ground + 4, Y(n.t)), y0 = Y(n.t + n.d) + 2, h = Math.max(9, y1 - y0); if (y0 > ground || y1 < 0) continue;
      const on = n.t <= t + .015 && n.t + n.d > t, off = mine && !mine.has(n), base = HANDS[n.hand || 0], hit = hits.get(n);
      let col = k.b ? mix(base, '#24070f', .28) : base; if (hit === false) col = '#8a5a63'; if (on && hit !== false) col = mix(base, '#fff3d6', .5);
      x.globalAlpha = off ? .3 : 1; this.pill(k.x + 1, y1 - h, k.w - 2, h, col, 7);
      if (this.names && k.w > 15 && h > 15) { x.fillStyle = '#24070f'; x.font = `700 ${Math.min(13, k.w * .52)}px ${FONT}`; x.textAlign = 'center'; const s = noteName(n.p, this.key, this.latin); if (x.measureText(s).width < k.w) x.fillText(s, k.x + k.w / 2, y1 - 5); }
      x.globalAlpha = 1;
    }
    for (const c of this.chords || []) { const y = Y(c.t0); if (c.empty || y < 14 || y > ground || c.same) continue; x.font = `700 14px ${FONT}`; x.textAlign = 'left'; const s = chordName(c, this.key, this.latin), m = x.measureText(s).width; this.pill(6, y - 20, m + 12, 20, 'rgba(36,7,15,.78)', 5); x.fillStyle = LAMP; x.fillText(s, 12, y - 5); }
    // luz del borde
    const g = x.createLinearGradient(0, ground - 46, 0, ground); g.addColorStop(0, 'rgba(255,140,80,0)'); g.addColorStop(1, 'rgba(255,170,100,.34)'); x.fillStyle = g; x.fillRect(0, ground - 46, w, 46);
    x.globalCompositeOperation = 'lighter'; for (const n of this.now) { const k = keys.get(n.p); if (k) x.drawImage(this.glow, k.x + k.w / 2 - 34, ground - 40, 68, 68); } x.globalCompositeOperation = 'source-over';
    // teclado
    const act = new Map(); for (const n of this.now) if (!(mine && !mine.has(n))) act.set(n.p, HANDS[n.hand || 0]); if (wait) for (const n of wait) act.set(n.p, HANDS[n.hand || 0]);
    for (const p of this.touch.values()) act.set(p, LAMP);
    for (const pass of [false, true]) for (const [p, k] of keys) {
      if (!!k.b !== pass) continue; const a = act.get(p);
      if (!pass) {
        x.fillStyle = a || IVORY; x.beginPath(); x.roundRect(k.x + .5, ground, k.w - 1, kh, [0, 0, 5, 5]); x.fill();
        x.fillStyle = 'rgba(36,7,15,.16)'; x.fillRect(k.x + .5, this.h - 6, k.w - 1, 6);
        if (this.names && k.w >= 13 && (p % 12 === 0 || a)) { x.fillStyle = '#5b2333'; x.font = `600 ${Math.min(13, k.w * .52)}px ${FONT}`; x.textAlign = 'center'; x.fillText(noteName(p, this.key, this.latin), k.x + k.w / 2, this.h - 13); }
      } else { const h = kh * .62; this.pill(k.x, ground - 3, k.w, h, '#1a050b', 4); x.fillStyle = a || '#3b1520'; x.beginPath(); x.roundRect(k.x + 1.5, ground, k.w - 3, h - 9, [0, 0, 3, 3]); x.fill(); }
    }
    x.fillStyle = '#ffb27a'; x.fillRect(0, ground - 1.5, w, 2.5);
  }

  strings(t, vis, hits, loop, wait) {
    const x = this.x, { w, ground, hit } = this, inst = this.part.inst, T = TUNING[inst], C = STR[inst], pps = (w - hit) / this.secs, X = v => hit + (v - t) * pps;
    if (loop) { x.fillStyle = 'rgba(255,217,138,.1)'; const a = Math.max(0, X(loop[0])), b = Math.min(w, X(loop[1])); if (b > a) x.fillRect(a, 0, b - a, ground); }
    for (const b of this.bars || []) { const p = X(b); if (p > 0 && p < w) { x.fillStyle = 'rgba(247,236,219,.2)'; x.fillRect(p, this.laneY(T.length - 1), 1, this.laneY(0) - this.laneY(T.length - 1)); } }
    x.textBaseline = 'middle';
    T.forEach((p, s) => { const y = this.laneY(s); x.globalAlpha = .5; x.fillStyle = C[s]; const th = 1 + (T.length - 1 - s) * .35; x.fillRect(0, y - th / 2, w, th); x.globalAlpha = 1; });
    x.textAlign = 'left'; x.font = `700 15px ${FONT}`;
    let held = null; for (const c of this.chords || []) { if (c.empty || c.same) { if (c.empty && c.t0 <= t) held = null; continue; } const p = X(c.t0); if (p <= 14) { held = c; continue; } if (p < w && !(held && p < 78)) { x.fillStyle = LAMP; x.fillText(chordName(c, this.key, this.latin), p, 16); } }
    if (held) { const s = chordName(held, this.key, this.latin); this.pill(6, 4, x.measureText(s).width + 16, 24, '#24070f'); x.fillStyle = LAMP; x.fillText(s, 14, 17); }
    x.fillStyle = 'rgba(255,217,138,.75)'; x.fillRect(hit - 1, 32, 2, ground - 44);
    const R = Math.min(14, (this.laneY(0) - this.laneY(1)) * .46);
    x.textAlign = 'center';
    for (const n of vis) {
      const a = X(n.t), b = X(n.t + n.d), y = this.laneY(n.s); if (b < 0 || a > w + 20) continue;
      const on = n.t <= t + .015 && n.t + n.d > t, h = hits.get(n); let col = C[n.s]; if (h === false) col = '#8a5a63'; else if (on) col = mix(col, '#fff3d6', .5);
      x.globalAlpha = n.t + n.d < t ? .35 : .5; this.pill(a, y - R * .5, Math.max(4, b - a - 3), R, col, R / 2); x.globalAlpha = n.t + n.d < t ? .4 : 1;
      this.pill(a - R, y - R, R * 2, R * 2, '#24070f', R); this.pill(a - R + 1.5, y - R + 1.5, R * 2 - 3, R * 2 - 3, col, R); x.fillStyle = '#24070f'; x.font = `800 ${Math.round(R * 1.12)}px ${FONT}`; x.fillText(n.f, a, y + 1); x.globalAlpha = 1;
    }
    x.globalCompositeOperation = 'lighter'; for (const n of this.now) x.drawImage(this.glow, hit - 32, this.laneY(n.s) - 32, 64, 64); x.globalCompositeOperation = 'source-over';
    this.fretboard(t, wait);
  }
  fretboard(t, wait) {
    const x = this.x, inst = this.part.inst, T = TUNING[inst], C = STR[inst], N = this.part.notes;
    let lo = 0; { let a = 0, b = N.length; while (a < b) { const m = (a + b) >> 1; N[m].t < t - .02 ? a = m + 1 : b = m; } lo = a; }
    const soon = N.slice(lo, lo + 24).filter(n => n.t < t + 6), cur = wait || this.now, fr = [...cur, ...soon].map(n => n.f).filter(f => f > 0);
    this.span = this.w > 700 ? 12 : 7;
    let want = fr.length ? Math.min(...fr) - 1 : 0; if (fr.length && Math.max(...fr) <= this.span) want = 0; want = Math.max(0, Math.min(want, 21 - this.span));
    if (this.view === null || this.view === undefined) this.view = want; else if (Math.abs(this.view - want) < .02) this.view = want; else this.view += (want - this.view) * .07;
    const g = this.neck(), v = this.view, FX = f => g.x0 + (f - v) * g.fw;
    x.fillStyle = '#5a2a1c'; x.fillRect(0, this.ground, this.w, this.fh); x.fillStyle = '#6d3624'; x.fillRect(0, this.ground, this.w, 3);
    x.save(); x.beginPath(); x.rect(g.x0 - 2, this.ground, this.w, this.fh); x.clip();
    x.textAlign = 'center'; x.textBaseline = 'middle'; const my = (g.y0 + g.y1) / 2;
    for (let f = Math.floor(v); f <= v + g.span + 1; f++) {
      const a = FX(f); x.fillStyle = f === 0 ? IVORY : '#d9b98a'; x.fillRect(a - (f ? 1 : 3), this.ground + 6, f ? 2 : 5, g.y1 - this.ground + 2);
      if (f > 0) { const cx = a - g.fw / 2; if ([3, 5, 7, 9, 15, 17, 19].includes(f)) { x.fillStyle = 'rgba(247,236,219,.3)'; x.beginPath(); x.arc(cx, my, 5, 0, 7); x.fill(); } if (f === 12) for (const d of [-1, 1]) { x.fillStyle = 'rgba(247,236,219,.3)'; x.beginPath(); x.arc(cx, my + d * g.gap, 5, 0, 7); x.fill(); } x.fillStyle = '#f2d7b5'; x.font = `600 13px ${FONT}`; x.fillText(f, cx, this.h - 10); }
    }
    x.restore();
    T.forEach((p, s) => { const y = g.y1 - s * g.gap, th = 1.2 + (T.length - 1 - s) * .45; x.fillStyle = '#ead9c0'; x.fillRect(g.x0 - 4, y - th / 2, this.w, th); x.fillStyle = C[s]; x.font = `700 13px ${FONT}`; x.fillText(noteName(p, null, this.latin), 17, y); });
    const R = Math.min(g.gap * .47, 14), dot = (n, solid) => { const y = g.y1 - n.s * g.gap, cx = n.f ? FX(n.f) - g.fw / 2 : g.x0 - 3; if (cx < 0 || cx > this.w) return; if (solid) { this.pill(cx - R, y - R, R * 2, R * 2, C[n.s], R); x.fillStyle = '#24070f'; x.font = `800 ${R}px ${FONT}`; x.fillText(n.f, cx, y + 1); } else { x.strokeStyle = C[n.s]; x.lineWidth = 2; x.beginPath(); x.arc(cx, y, R - 1, 0, 7); x.stroke(); } };
    const nx = soon.find(n => !cur.includes(n) && n.t > t + .02); if (nx) for (const n of soon) if (Math.abs(n.t - nx.t) < .05) dot(n, false);
    for (const n of cur) dot(n, true);
  }
}
