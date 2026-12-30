// De una lista de notas a algo que se puede tocar: pulso, manos, cuerdas, niveles y compases
import { findKey, findChords, chordShape } from './theory.js';

export const TUNING = { guitar: [40, 45, 50, 55, 59, 64], bass: [28, 33, 38, 43] };
const FRETS = { guitar: 19, bass: 20 };

/* ---------- pulso ---------- */
export function findBeats(notes, duration, hint) {
  const FPS = 100, n = Math.ceil((duration + 2) * FPS), env = new Float32Array(n);
  for (const x of notes) {
    const c = x.t * FPS, w = (x.v || .6) * (x.p < 52 ? 1.5 : 1) * Math.min(1, .4 + x.d * 2);
    for (let i = Math.max(0, Math.floor(c - 6)); i < Math.min(n, c + 7); i++) env[i] += w * Math.exp(-((i - c) ** 2) / 8);
  }
  for (let i = 0; i < n; i++) env[i] = Math.sqrt(env[i]);
  let period = hint ? 60 / hint * FPS : 0;
  if (!period) {
    let mean = 0; for (const v of env) mean += v; mean /= n;
    const ac = [0]; for (let l = 1; l <= 420; l++) { let s = 0; for (let i = l; i < n; i++) s += (env[i] - mean) * (env[i - l] - mean); ac[l] = s / (n - l); }
    let best = -1e9;
    for (let l = 30; l <= 105; l++) {
      const at = x => Math.max(ac[x - 1] || 0, ac[x] || 0, ac[x + 1] || 0);
      const s = (at(l) + .6 * at(l * 2) + .3 * at(l * 4) + .25 * at(Math.round(l / 2))) * Math.exp(-.5 * (Math.log2(l / 55) / .55) ** 2);
      if (s > best) { best = s; period = l; }
    }
    // Afina el período con 8 pulsos de distancia
    let bv = -1e9, bp = period;
    for (let k = -8; k <= 8; k++) { const l = period * 4 + k; let s = 0; for (let i = l; i < n; i++) s += env[i] * env[i - l]; s /= n - l; if (s > bv) { bv = s; bp = l / 4; } }
    period = bp;
  }
  const sc = new Float32Array(n), bk = new Int32Array(n).fill(-1), lo = Math.round(period * .6), hi = Math.round(period * 1.6);
  for (let i = 0; i < n; i++) {
    let b = 0, j = -1;
    for (let l = lo; l <= hi && l <= i; l++) { const s = sc[i - l] - 6 * Math.log2(l / period) ** 2 * 4; if (s > b) { b = s; j = i - l; } }
    sc[i] = env[i] + b; bk[i] = j;
  }
  let e = n - 1; for (let i = Math.max(0, n - Math.round(period * 1.5)); i < n; i++) if (sc[i] > sc[e]) e = i;
  const beats = []; for (let i = e; i >= 0; i = bk[i]) beats.unshift(i / FPS);
  // Suaviza el temblor cuadro a cuadro y completa las puntas
  const P = period / FPS, sm = beats.map((b, i) => { let s = 0, c = 0; for (let k = -3; k <= 3; k++) if (beats[i + k] !== undefined && beats[i - k] !== undefined) { s += beats[i + k]; c++; } return s / c; });
  while (sm[0] > .02) sm.unshift(sm[0] - P);
  while (sm[sm.length - 1] < duration + P * 5) sm.push(sm[sm.length - 1] + P);
  return sm;
}
export function findShift(notes, beats, bar) {
  const per = Math.max(1, Math.round(bar / 4)), s = new Array(per).fill(0), nov = new Array(per).fill(0), ch = beats.map(() => new Float32Array(12));
  for (const n of notes) {
    const u = units(beats, n.t) / 4, k = Math.round(u), w = Math.min(n.d, 1.5) * (n.v || .6);
    if (k < 0 || k >= beats.length) continue;
    ch[k][n.p % 12] += w * (n.p < 60 ? 1.5 : 1); if (Math.abs(u - k) < .2) s[k % per] += (n.p < 52 ? 2 : .5) * w;
  }
  // El compás suele arrancar donde cambia la armonía
  const sum = (a, b) => { const r = new Float32Array(12); for (let i = a; i < b; i++) if (ch[i]) ch[i].forEach((v, q) => r[q] += v); return r; }, dot = (a, b) => a.reduce((x, v, i) => x + v * b[i], 0);
  for (let k = per; k + per < beats.length; k++) { const a = sum(k - per, k), b = sum(k, k + per), m = Math.sqrt(dot(a, a) * dot(b, b)); if (m) nov[k % per] += 1 - dot(a, b) / m; }
  const tot = a => a.reduce((x, y) => x + y) || 1, S = tot(s), M = tot(nov), r = s.map((v, i) => v / S + 2 * nov[i] / M);
  return r.indexOf(Math.max(...r)) * 4;
}
// ¿De a tres o de a cuatro? Mira cada cuántos pulsos se repite el peso de los graves
export function findBar(notes, beats) {
  const e = new Float32Array(beats.length);
  for (const n of notes) { const u = units(beats, n.t) / 4, k = Math.round(u); if (k >= 0 && k < e.length && Math.abs(u - k) < .2) e[k] += (n.p < 52 ? 2 : .4) * Math.min(n.d, 1.5) * (n.v || .6); }
  const m = e.reduce((a, b) => a + b, 0) / e.length, at = l => { let s = 0; for (let i = l; i < e.length; i++) s += (e[i] - m) * (e[i - l] - m); return s / (e.length - l); }, v = at(0) || 1;
  const three = (at(3) + at(6) + at(9)) / 3 / v, four = (at(4) + at(8) + at(12)) / 3 / v, two = (at(2) + at(6) + at(10)) / 3 / v;
  return three > .12 && three > Math.max(four, two) * 1.25 ? 12 : 16;
}
export function units(beats, t) {
  let lo = 0, hi = beats.length - 2;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; beats[m] <= t ? lo = m : hi = m - 1; }
  return (lo + (t - beats[lo]) / (beats[lo + 1] - beats[lo])) * 4;
}
export function unitTime(beats, u) {
  const i = Math.max(0, Math.min(beats.length - 2, Math.floor(u / 4)));
  return beats[i] + (u / 4 - i) * (beats[i + 1] - beats[i]);
}
export const bpmOf = beats => { const d = beats.slice(1).map((b, i) => b - beats[i]).sort((a, b) => a - b); return 60 / d[d.length >> 1]; };
export function retempo(beats, f) {
  if (f === 2) return beats.flatMap((b, i) => i < beats.length - 1 ? [b, (b + beats[i + 1]) / 2] : [b]);
  return beats.filter((_, i) => i % 2 === 0);
}

/* ---------- análisis de la canción ---------- */
export const allNotes = s => s.tracks.flatMap(t => t.notes).sort((a, b) => a.t - b.t || a.p - b.p);
export const barOffset = s => { const o = ((s.shift % s.bar) + s.bar) % s.bar; return o ? o - s.bar : 0; };
export function analyze(song) {
  const all = allNotes(song).filter(n => !(n.q < .55)), key = findKey(all), wins = [];
  const step = song.bar % 8 ? song.bar : 8, off = barOffset(song), end = units(song.beats, song.duration);
  for (let u = off; u < end; u += step) wins.push({ u, l: step, t0: Math.max(0, unitTime(song.beats, u)), t1: unitTime(song.beats, u + step) });
  const chords = findChords(all, wins.filter(w => w.t1 > w.t0));
  return { key, chords, bpm: bpmOf(song.beats) };
}

/* ---------- partes ---------- */
export function group(notes, gap = .045) {
  const g = [];
  for (const n of notes) { const l = g[g.length - 1]; l && n.t - l.t < gap ? l.notes.push(n) : g.push({ t: n.t, notes: [n] }); }
  return g;
}
export function sources(song, inst) {
  const own = song.tracks.map((t, i) => i).filter(i => song.tracks[i].inst === inst);
  if (!own.length) return null;
  if (inst === 'piano' && own.length === 2) return own;
  return [own.reduce((a, b) => song.tracks[b].notes.length > song.tracks[a].notes.length ? b : a)];
}

export function makePart(song, info, inst, { level = 2, style = 'punteo', src = null } = {}) {
  const use = src === null ? sources(song, inst) : [src];
  const own = use !== null, raw = (own ? use.flatMap(i => song.tracks[i].notes) : allNotes(song)).slice().sort((a, b) => a.t - b.t || a.p - b.p);
  if (song.kind === 'audio') { const min = level === 3 ? .5 : .6; raw.splice(0, raw.length, ...raw.filter(n => n.q >= min)); }
  let notes;
  if (inst === 'piano') notes = piano(raw.map(n => ({ ...n })), level, song, own && use.length === 2 ? use : null);
  else if (inst === 'guitar' && style === 'acordes') notes = strum(info.chords, song, level);
  else notes = strings(inst, raw, level, song, info, own);
  notes.sort((a, b) => a.t - b.t || a.p - b.p);
  notes.forEach((n, i) => n.i = i);
  const taken = own && !(inst === 'guitar' && style === 'acordes') ? new Set(use) : new Set();
  return { inst, notes, groups: group(notes), backing: song.tracks.flatMap((t, i) => taken.has(i) ? [] : t.notes.map(n => ({ ...n, inst: t.inst }))).sort((a, b) => a.t - b.t), own };
}

function piano(notes, level, song, pair) {
  if (notes.some(n => n.hand === undefined)) {
    if (pair) {
      const av = i => song.tracks[i].notes.reduce((s, n) => s + n.p, 0) / song.tracks[i].notes.length;
      const left = av(pair[0]) < av(pair[1]) ? pair[0] : pair[1], set = new Set(song.tracks[left].notes.map(n => n.t + '/' + n.p));
      notes.forEach(n => n.hand = set.has(n.t + '/' + n.p) ? 1 : 0);
    } else hands(notes);
  }
  if (level === 3) return notes;
  const out = [], beat = 60 / bpmOf(song.beats);
  for (const h of [0, 1]) {
    let last = -9;
    for (const g of group(notes.filter(n => n.hand === h))) {
      const s = g.notes.slice().sort((a, b) => h ? a.p - b.p : b.p - a.p);
      if (level === 1) {
        if (g.t - last < (h ? beat * .95 : beat * .22)) continue;
        out.push(s[0]); last = g.t;
      } else out.push(...(h ? s.slice(0, 2) : s.slice(0, 3)));
    }
  }
  return out;
}
// Busca el punto de corte entre manos que menos obliga a saltar o a estirarse
function hands(notes) {
  const G = group(notes), lo = 48, hi = 72, K = hi - lo + 1;
  let prev = new Float32Array(K), backs = [];
  for (const g of G) {
    const cur = new Float32Array(K), bk = new Int16Array(K);
    let m = Infinity, mi = 0; for (let k = 0; k < K; k++) if (prev[k] < m) { m = prev[k]; mi = k; }
    for (let k = 0; k < K; k++) {
      const sp = lo + k; let l0 = 999, l1 = 0, r0 = 999, r1 = 0, near = 99;
      for (const { p } of g.notes) { p < sp ? (l0 = Math.min(l0, p), l1 = Math.max(l1, p)) : (r0 = Math.min(r0, p), r1 = Math.max(r1, p)); near = Math.min(near, Math.abs(p + .5 - sp)); }
      let c = Math.abs(sp - 60) * .03 + (near < 2 ? .25 : 0);
      if (l1 && l1 - l0 > 12) c += (l1 - l0 - 12) * .8;
      if (r1 && r1 - r0 > 12) c += (r1 - r0 - 12) * .8;
      let b = m + 1.2, bi = mi;
      for (let d = -3; d <= 3; d++) { const j = k + d; if (j >= 0 && j < K && prev[j] + Math.abs(d) * .15 < b) { b = prev[j] + Math.abs(d) * .15; bi = j; } }
      cur[k] = b + c; bk[k] = bi;
    }
    backs.push(bk); prev = cur;
  }
  let k = prev.indexOf(Math.min(...prev));
  for (let i = G.length - 1; i >= 0; i--) { for (const n of G[i].notes) n.hand = n.p < lo + k ? 1 : 0; k = backs[i][k]; }
}

const fold = (p, lo, hi) => { while (p < lo) p += 12; while (p > hi) p -= 12; return p; };
function strings(inst, raw, level, song, info, own) {
  const T = TUNING[inst], lo = T[0], hi = T[T.length - 1] + (inst === 'bass' ? 14 : 15), beat = 60 / bpmOf(song.beats);
  let picks = [];
  if (inst === 'bass') {
    if (level === 1) { // La fundamental de cada acorde, un golpe por ventana
      for (const c of info.chords) if (!c.empty) picks.push({ t: c.t0, d: (c.t1 - c.t0) * .9, p: fold(24 + c.root, 28, 39), v: .8 });
    } else {
      const cand = own ? raw : raw.filter(n => n.p < 57);
      const low = cand.map(n => n.p).sort((a, b) => a - b), cap = own ? 127 : (low[Math.floor(low.length * .5)] || 45) + 9;
      let end = -1, lp = 0;
      for (const g of group(cand.filter(n => n.p <= cap), .06)) {
        const n = g.notes[0]; // la más grave
        if (!own && g.t < end - .12 && n.p > lp + 5) continue; // agudo suelto mientras el bajo sigue sonando
        if (level === 2 && g.t - (picks[picks.length - 1]?.t ?? -9) < beat * .22) continue;
        picks.push({ ...n }); end = n.t + n.d; lp = n.p;
      }
    }
  } else {
    const src = own ? raw : raw.filter(n => n.p >= 40);
    let last = -9;
    for (const g of group(src)) {
      const s = g.notes.slice().sort((a, b) => b.p - a.p);
      if (level === 1) { if (g.t - last < beat * .22) continue; picks.push({ ...s[0] }); last = g.t; }
      else {
        const max = level === 2 ? 3 : 6, keep = s.length <= max ? s : [...s.slice(0, max - 1), s[s.length - 1]];
        keep.forEach(n => picks.push({ ...n }));
      }
    }
  }
  picks.forEach(n => { n.p = fold(n.p, lo, inst === 'bass' && !own ? 50 : hi); delete n.hand; });
  if (inst === 'bass') for (let i = 0; i < picks.length - 1; i++) picks[i].d = Math.min(picks[i].d, Math.max(.05, picks[i + 1].t - picks[i].t - .01));
  return fret(picks.sort((a, b) => a.t - b.t || a.p - b.p), inst);
}

// Elige cuerda y traste para que la mano se mueva lo menos posible
function fret(notes, inst) {
  const T = TUNING[inst], F = FRETS[inst], G = group(notes), out = [];
  const layouts = ps => {
    const res = [];
    const go = (i, used, acc) => {
      if (res.length > 160) return;
      if (i === ps.length) { res.push(acc); return; }
      for (let s = 0; s < T.length; s++) {
        const f = ps[i].p - T[s];
        if (used >> s & 1 || f < 0 || f > F) continue;
        const fs = [...acc.map(x => x.f), f].filter(x => x > 0);
        if (fs.length > 1 && Math.max(...fs) - Math.min(...fs) > 4) continue;
        go(i + 1, used | 1 << s, [...acc, { n: ps[i], s, f }]);
      }
    };
    go(0, 0, []); return res;
  };
  const steps = [];
  for (const g of G) {
    let ps = [...new Map(g.notes.map(n => [n.p, n])).values()].sort((a, b) => a.p - b.p), L = layouts(ps);
    while (!L.length && ps.length > 1) { ps.splice(ps.length > 2 ? 1 : 0, 1); L = layouts(ps); }
    if (!L.length) continue;
    const opts = L.map(a => {
      const fs = a.map(x => x.f).filter(x => x), pos = fs.length ? Math.min(...fs) : null, mx = fs.length ? Math.max(...fs) : 0;
      return { a, pos, c: (pos === null ? 0 : (mx - pos) * .5 + pos * .12 + (mx > 12 ? 1.5 : 0)) };
    }).sort((x, y) => x.c - y.c).slice(0, 14);
    steps.push({ t: g.t, opts });
  }
  let prev = null;
  steps.forEach((s, i) => {
    const gap = i ? s.t - steps[i - 1].t : 9, ease = Math.min(1, .25 / Math.max(gap, .08) + .25);
    s.opts.forEach(o => {
      if (!prev) { o.tot = o.c; o.hand = o.pos ?? 1; return; }
      o.tot = Infinity;
      for (const q of prev) { const h = o.pos ?? q.hand, m = Math.max(0, Math.abs(h - q.hand) - 1), t = q.tot + o.c + m * ease * 1.3; if (t < o.tot) { o.tot = t; o.back = q; o.hand = m || !i ? h : q.hand; } }
    });
    prev = s.opts;
  });
  if (!prev) return out;
  let o = prev.reduce((a, b) => b.tot < a.tot ? b : a);
  for (let i = steps.length - 1; i >= 0; i--) { for (const x of o.a) out.push({ ...x.n, s: x.s, f: x.f }); o = o.back; }
  return out;
}

function strum(chords, song, level) {
  const out = []; let last = null;
  for (const c of chords) {
    if (c.empty) { last = null; continue; }
    const same = last && last.root === c.root && last.q === c.q;
    if (level === 1 && same) { out.filter(n => n.t === last.t0).forEach(n => n.d = c.t1 - n.t); continue; }
    const at = level === 3 && c.l === 8 ? [0, 2, 3] : [0], n = c.l / 2;
    for (const k of at) {
      const t = unitTime(song.beats, c.u + k * 2), e = unitTime(song.beats, c.u + (at[at.indexOf(k) + 1] ?? n) * 2);
      if (t < 0) continue;
      chordShape(c).forEach((f, s) => { if (f >= 0) out.push({ t, d: (e - t) * .95, p: TUNING.guitar[s] + f, v: .7, s, f, chord: c }); });
    }
    last = { ...c };
  }
  return out;
}

/* ---------- compases ---------- */
const VALS = [16, 12, 8, 6, 4, 3, 2, 1];
function split(at, len, bar) { // parte una duración en figuras escribibles sin tapar el pulso
  const out = [], comp = bar % 8 !== 0 && bar % 4 !== 0 || bar === 6 ? 6 : 4;
  while (len > 0) {
    let max = len;
    if (at % comp) max = Math.min(max, comp - at % comp);
    else if (comp === 4 && at % 8 && bar % 8 === 0) max = Math.min(max, 8 - at % 8);
    const v = VALS.find(x => x <= max); out.push(v); at += v; len -= v;
  }
  return out;
}
// Escribe cada pulso con la figura más simple que respete lo que se tocó: negra, corchea o semicorchea
function tidy(beats, off, notes) {
  const by = new Map(), at = new Map();
  for (const n of notes) { const x = (units(beats, n.t) - off) / 4, b = Math.floor(x + .125); (by.get(b) || by.set(b, []).get(b)).push([n, x - b]); }
  for (const [b, l] of by) {
    const go = l.map(x => x[1]).sort((a, c) => a - c), heads = go.filter((f, i) => !i || f - go[i - 1] > .11);
    const d = [1, 2].find(d => go.every(f => Math.abs(f - Math.round(f * d) / d) < .165) && new Set(heads.map(f => Math.round(f * d))).size === heads.length) || 4;
    for (const [n, f] of l) at.set(n, Math.max(0, Math.round((b + Math.round(f * d) / d) * 4)));
  }
  return at;
}
export function buildSheet(song, info, part) {
  const { beats, bar } = song, off = barOffset(song), staves = part.inst === 'piano' ? 2 : 1;
  const total = Math.max(1, Math.ceil((units(beats, part.notes.reduce((m, n) => Math.max(m, n.t + Math.min(n.d, .3)), 0)) - off) / bar));
  const bars = Array.from({ length: total }, (_, i) => ({ t: unitTime(beats, off + i * bar), staff: Array.from({ length: staves }, () => []) }));
  const at0 = song.kind === 'audio' ? tidy(beats, off, part.notes) : new Map(part.notes.map(n => [n, Math.max(0, Math.round(units(beats, n.t) - off))]));
  for (let k = 0; k < staves; k++) {
    const slots = new Map();
    for (const n of part.notes) {
      if (staves === 2 && n.hand !== k) continue;
      const u = at0.get(n), l = Math.max(1, Math.round(units(beats, n.t + n.d) - off) - u);
      const s = slots.get(u) || { u, l: 0, notes: [] };
      if (!s.notes.some(x => x.p === n.p)) s.notes.push(n);
      s.l = Math.max(s.l, l); slots.set(u, s);
    }
    const S = [...slots.values()].sort((a, b) => a.u - b.u), ev = []; let at = 0;
    S.forEach((s, i) => {
      if (s.u > at) ev.push({ u: at, l: s.u - at, notes: [] });
      const gap = (S[i + 1]?.u ?? total * bar) - s.u;
      let l = Math.min(s.l, gap);
      if (l >= gap * .6 || gap <= 2) l = gap; else if (l === 5 || l === 7) l++;
      ev.push({ u: s.u, l, notes: s.notes.sort((a, b) => a.p - b.p) }); at = s.u + l;
    });
    if (at < total * bar) ev.push({ u: at, l: total * bar - at, notes: [] });
    for (const e of ev) {
      let u = e.u, left = e.l, first = true;
      while (left > 0 && u < total * bar) {
        const b = Math.floor(u / bar), pos = u % bar, here = Math.min(left, bar - pos);
        const whole = !e.notes.length && pos === 0 && here === bar;
        const parts = whole ? [bar] : split(pos, here, bar);
        parts.forEach((l, i) => {
          const lastP = left === here && i === parts.length - 1;
          bars[b].staff[k].push({ u: pos + parts.slice(0, i).reduce((a, x) => a + x, 0), l, whole, notes: e.notes, from: !!e.notes.length && !first, to: !!e.notes.length && !lastP });
          first = false;
        });
        u += here; left -= here;
      }
    }
  }
  const at = info.chords.filter(c => !c.empty);
  bars.forEach((b, i) => { const u0 = off + i * bar; b.chords = at.filter(c => c.u >= u0 && c.u < u0 + bar).map(c => ({ ...c, pos: c.u - u0 })); b.end = bars[i + 1]?.t ?? unitTime(beats, off + total * bar); });
  return { bars, bar, meter: song.meter, key: info.key, staves };
}
