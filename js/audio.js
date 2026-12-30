// Sonido, reloj, micrófono y detección de notas
let ctx = null, master = null, man = null;
const bufs = {}, jobs = {}, base = new URL('..', import.meta.url).href;
export const baseUrl = base;

function build() {
  ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  master = ctx.createDynamicsCompressor(); master.threshold.value = -12; master.ratio.value = 8; master.connect(ctx.destination);
}
export function audio() {
  if (!ctx || ctx.state === 'closed') build();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}
// iOS puede dejar el audio "interrumpido" (pantalla apagada, llamada, mucha espera): si el reloj no avanza, arma otro
const moves = async ms => { const c = ctx, a = c.currentTime, end = performance.now() + ms; while (performance.now() < end) { await new Promise(r => setTimeout(r, 25)); if (c.state === 'running' && c.currentTime > a) return true; } return false; };
export async function wake() {
  audio(); quiet(); if (await moves(500)) return true;
  const old = ctx; build(); old.close().catch(() => {}); ctx.resume().catch(() => {}); return moves(1200);
}
// En iPhone sin audioSession, un audio mudo en bucle evita que la llave de silencio apague los sonidos
let mute = null;
function quiet() {
  if (navigator.audioSession || mute || !/iPhone|iPad/.test(navigator.userAgent)) return;
  const b = new Uint8Array(44 + 8000).fill(128), v = new DataView(b.buffer), w = (o, t) => [...t].forEach((c, i) => b[o + i] = c.charCodeAt(0));
  w(0, 'RIFF'); v.setUint32(4, 8036, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, 8000, true);
  mute = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))); mute.loop = true; mute.playsInline = true; mute.play().catch(() => { mute = null; });
}
export const decode = ab => new Promise((ok, no) => { const p = audio().decodeAudioData(ab.slice(0), ok, no); p?.catch?.(no); });
export const session = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) { /* solo Safari */ } };

export function loadSound(inst) {
  return jobs[inst] ||= (async () => {
    man ||= fetch(base + 'sounds/sounds.json').then(r => r.json());
    const m = (await man)[inst], ab = await (await fetch(`${base}sounds/${inst}.mp3`)).arrayBuffer();
    const buf = await new Promise((ok, no) => audio().decodeAudioData(ab, ok, no));
    const x = buf.getChannelData(0); let i = 0; while (i < x.length && Math.abs(x[i]) < .012) i++;
    const lag = Math.max(-.05, Math.min(.12, i / buf.sampleRate - m.start)); // retraso que agrega el MP3
    return bufs[inst] = { ...m, buf, lag };
  })().catch(e => { delete jobs[inst]; throw e; });
}
const live = new Set();
export function play(inst, p, when, dur, vel, vol = 1) {
  const s = bufs[inst === 'other' ? 'piano' : inst]; if (!s || !s.buf || vol <= 0) return;
  const k = Math.max(0, Math.min(s.count - 1, Math.round((p - s.first) / s.step))), src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = s.buf; src.playbackRate.value = 2 ** ((p - s.first - k * s.step) / 12);
  const t = Math.max(when, ctx.currentTime), len = Math.min(dur + .05, s.dur - .1), a = (.25 + vel * .75) * vol * 1.6;
  g.gain.setValueAtTime(a, t); g.gain.setValueAtTime(a, t + len); g.gain.exponentialRampToValueAtTime(.001, t + len + .18);
  src.connect(g).connect(master); src.start(t, s.start + s.lag + k * s.slot, len + .25);
  live.add(src); src.onended = () => live.delete(src);
}
export function hush() { for (const s of live) try { s.stop(); } catch (e) { /* ya terminó */ } live.clear(); }
export function click(when, strong, vol) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = strong ? 1760 : 1175;
  g.gain.setValueAtTime(.25 * vol, when); g.gain.exponentialRampToValueAtTime(.001, when + .05);
  o.connect(g).connect(master); o.start(when); o.stop(when + .06); live.add(o); o.onended = () => live.delete(o);
}

/* ---------- la canción original ---------- */
// Suena por el mismo reloj que las notas. A otra velocidad se arma con pedacitos superpuestos, para no cambiar el tono.
const LEN = .09, HOP = LEN / 2, BELL = Float32Array.from({ length: 65 }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / 64));
class Tape {
  constructor(buf) { this.buf = buf; this.set = new Set(); this.on = false; let e = 0, n = 0; const x = buf.getChannelData(0); for (let i = 0; i < x.length; i += 97, n++) e += x[i] * x[i]; this.k = Math.max(.4, Math.min(6, .1 / (Math.sqrt(e / n) + 1e-4))); } // nivela el volumen de cada grabación
  low() { if (this.lo) return; const x = this.buf.getChannelData(0), n = x.length >> 2, y = this.lo = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = x[i * 4] + x[i * 4 + 1] + x[i * 4 + 2] + x[i * 4 + 3]; this.sr = this.buf.sampleRate / 4; }
  start(t, when, rate, vol) {
    this.stop(); this.on = true; this.rate = rate; this.gain = ctx.createGain(); this.gain.gain.value = vol * this.k; this.gain.connect(master);
    if (rate !== 1) { this.low(); this.t = t; this.w = when; this.prev = null; return; }
    const s = ctx.createBufferSource(); s.buffer = this.buf; s.connect(this.gain); s.start(when, Math.max(0, t)); this.set.add(s);
  }
  feed(now) {
    if (!this.on || this.rate === 1) return;
    while (this.w < now + .3 && this.t < this.buf.duration) {
      const mid = this.t - LEN / 2 * (1 - this.rate); let at = mid; if (this.prev !== null) { // busca el empalme que mejor continúa la onda
        const y = this.lo, a = Math.round((this.prev + HOP) * this.sr), c = Math.round(mid * this.sr), R = Math.round(.012 * this.sr), M = Math.round(HOP * this.sr); let best = -Infinity;
        for (let d = -R; d <= R; d++) { let k = 0; const o = c + d; if (o < 0) continue; for (let i = 0; i < M; i += 2) k += (y[a + i] || 0) * (y[o + i] || 0); if (k > best) { best = k; at = o / this.sr; } }
      }
      const w = Math.max(this.w, now), s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = this.buf; g.gain.value = 0; g.gain.setValueCurveAtTime(BELL, w, LEN); s.connect(g).connect(this.gain); s.start(w, Math.max(0, at), LEN); this.set.add(s); s.onended = () => this.set.delete(s);
      this.prev = at; this.w += HOP; this.t += HOP * this.rate;
    }
  }
  vol(v) { if (this.gain) this.gain.gain.value = v * this.k; }
  stop() { this.on = false; for (const s of this.set) try { s.stop(); } catch (e) { /* ya terminó */ } this.set.clear(); this.gain?.disconnect(); this.gain = null; }
}

/* ---------- reproductor ---------- */
export class Player {
  constructor() {
    Object.assign(this, { t: 0, rate: 1, playing: false, mode: 'ver', hand: 'both', loop: null, vol: { song: .8, part: .7 }, metro: false, gi: 0, waiting: false, on: {}, hits: new Map() });
    this.tape = null; this.a0 = 0; this.t0 = 0;
  }
  load(song, part) {
    const same = this.song === song; this.stop(); this.song = song; this.setPart(part); if (same) return;
    this.loop = null; this.t = this.lead(); this.tape = null; const me = this.ready = !song.audio ? Promise.resolve() : decode(song.audio).then(b => { if (this.ready === me) this.tape = new Tape(b); });
    me.catch(() => {});
  }
  lead() { return this.song.audio ? 0 : -1.2; }
  setPart(part) {
    this.part = part;
    const mine = part.notes.filter(n => this.hand === 'both' || n.hand === undefined || n.hand === this.hand);
    this.other = part.notes.filter(n => !mine.includes(n)); this.mine = mine;
    const g = []; for (const n of mine) { const l = g[g.length - 1]; l && n.t - l.t < .05 ? l.notes.push(n) : g.push({ t: n.t, notes: [n] }); }
    this.gates = g; this.resetGates();
  }
  resetGates() { this.gi = this.gates.findIndex(g => g.t >= this.t - .03); if (this.gi < 0) this.gi = this.gates.length; this.waiting = false; this.gotT = null; this.got = new Set(); this.passT = performance.now(); }
  get useTape() { return !!this.tape && this.mode !== 'esperar'; }
  // Lo que se está oyendo ahora: el sonido sale un poco después de que se programa (mucho más por Bluetooth)
  get heard() { return !this.playing || this.mode === 'esperar' ? this.t : this.t - Math.min(.4, ctx.outputLatency || ctx.baseLatency || 0) * this.rate; }
  pin(when) { this.a0 = when ?? ctx.currentTime; this.t0 = this.t; } // ata el tiempo de la canción al reloj del audio
  roll() { // arranca todo junto desde this.t
    hush(); this.tape?.stop(); const w = ctx.currentTime + .08; this.pin(w); this.sched = this.t - .001;
    if (this.useTape) this.tape.start(this.t, w, this.rate, this.vol.song);
  }
  async start() {
    const id = this.run = {}, ok = await wake(); let bad = !ok; try { await this.ready; } catch (e) { bad = true; }
    if (this.run !== id) return; if (bad) { this.run = null; this.on.error?.(); return; }
    if (this.t >= this.song.duration - .05) this.t = this.loop ? this.loop[0] : this.lead();
    this.playing = true; this.resetGates(); this.clock = ctx; this.roll();
  }
  setVol() { this.tape?.vol(this.vol.song); }
  hush() { hush(); }
  stop() { this.run = null; this.playing = false; this.waiting = false; this.tape?.stop(); hush(); }
  seek(t) {
    this.t = Math.max(this.lead(), Math.min(this.song.duration, t)); this.resetGates();
    for (const [n] of this.hits) if (n.t >= this.t) this.hits.delete(n);
    if (this.playing) this.roll(); else { hush(); this.sched = this.t - .001; }
  }
  setRate(r) { this.rate = r; if (this.playing) this.roll(); }
  setMode(m) { const p = this.playing; this.stop(); this.mode = m; this.hits.clear(); this.resetGates(); if (p) return this.start(); }
  tick() {
    if (!this.playing) return;
    if (ctx !== this.clock || ctx.state !== 'running') { // un corte corto (abrir el micrófono) solo pausa el reloj
      const n = performance.now(); this.cut ??= n; ctx.resume().catch(() => {}); if (n - this.cut > 2000 || ctx !== this.clock) { this.cut = null; this.stop(); this.on.error?.(); } return;
    }
    this.cut = null;
    const now = ctx.currentTime; let t = Math.max(this.t0, this.t0 + (now - this.a0) * this.rate);
    if (this.mode === 'esperar') {
      const g = this.gates[this.gi];
      if (g && t >= g.t) { this.t = t = g.t; this.pin(now); if (!this.waiting) { this.waiting = true; this.waitT = performance.now(); } }
    }
    this.t = t;
    if (this.mode === 'tocar') { const h = this.heard; while (this.gates[this.gi] && h > this.gates[this.gi].t + .3 * Math.max(1, this.rate)) { this.gates[this.gi].notes.forEach(n => this.hits.has(n) || this.hits.set(n, false)); this.next(); } }
    this.tape?.feed(now); this.schedule(now);
    if (this.loop && t >= this.loop[1]) this.seek(this.loop[0]);
    else if (t >= this.song.duration) { this.stop(); this.on.end?.(); }
  }
  schedule(now) {
    let to = this.t + .25 * this.rate;
    const g = this.mode === 'esperar' ? this.gates[this.gi] : null;
    if (g) to = Math.min(to, g.t - .002);
    if (this.loop) to = Math.min(to, this.loop[1]);
    if (to <= this.sched) return;
    const each = (list, f) => {
      let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; list[m].t <= this.sched ? lo = m + 1 : hi = m; }
      for (; lo < list.length && list[lo].t <= to; lo++) f(list[lo], this.a0 + (list[lo].t - this.t0) / this.rate);
    };
    const inst = this.part.inst, v = this.vol, d = n => n.d / this.rate;
    if (this.mode === 'ver') each(this.mine, (n, w) => play(inst, n.p, w, d(n), n.v, v.part));
    each(this.other, (n, w) => play(inst, n.p, w, d(n), n.v, v.part));
    if (!this.song.audio) each(this.part.backing, (n, w) => play(n.inst, n.p, w, d(n), n.v, v.song * .6));
    if (this.metro) each(this.clicks || [], (c, w) => click(w, c.strong, 1));
    this.sched = to;
  }
  next() { this.gi++; this.gotT = null; this.waiting = false; this.got = new Set(); this.passT = performance.now(); }
  // Notas que tocó la persona. fresh: cuándo se oyó el último ataque
  input(ps, { touch = false, fresh = 0 } = {}) {
    if (this.mode === 'ver' || !this.playing) return;
    const g = this.gates[this.gi]; if (!g) return;
    const early = g.t - this.heard; if (early > (this.mode === 'esperar' ? .12 : .15 * Math.max(1, this.rate))) return;
    const prev = this.gates[this.gi - 1], now = performance.now();
    for (const n of g.notes) {
      if (!ps.includes(n.p)) continue;
      if (!touch && prev && prev.notes.some(x => x.p === n.p) && fresh < this.passT) continue; // la misma nota otra vez: exige un ataque nuevo
      this.got.add(n.p);
    }
    if (!this.got.size) return;
    this.gotT ??= now;
    const need = new Set(g.notes.map(n => n.p)).size;
    // En un acorde alcanza con la mayoría; si falta alguna, se acepta la mitad al ratito para no trabar
    const enough = touch ? Math.min(need, 2) : now - this.gotT > 450 ? Math.ceil(need / 2) : Math.ceil(need * .6);
    if (this.got.size >= enough) { g.notes.forEach(n => this.hits.set(n, true)); this.on.hit?.(g.notes); this.next(); }
  }
  skip() { if (this.waiting) { this.gates[this.gi].notes.forEach(n => this.hits.set(n, false)); this.next(); } }
}

/* ---------- micrófono ---------- */
export class Mic {
  async open() {
    if (this.stream) return;
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('nomic'), { name: 'NotFoundError' });
    session('play-and-record');
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch (e) { session('playback'); throw e; }
    this.wire();
  }
  wire() {
    const c = this.c = audio(); this.src = c.createMediaStreamSource(this.stream);
    this.an = c.createAnalyser(); this.an.fftSize = 16384; this.an.smoothingTimeConstant = 0; this.an.minDecibels = -120;
    this.fast = c.createAnalyser(); this.fast.fftSize = 2048;
    this.src.connect(this.an); this.src.connect(this.fast);
    this.spec = new Float32Array(this.an.frequencyBinCount); this.wave = new Float32Array(1024);
    this.slow = 0; this.level = 0; this.fresh = 0;
  }
  close() { this.stream?.getTracks().forEach(t => t.stop()); this.src?.disconnect(); this.stream = null; session('playback'); }
  // Devuelve los picos del espectro y actualiza nivel y ataques
  read() {
    if (!this.stream) return null; if (this.c !== ctx) this.wire();
    this.fast.getFloatTimeDomainData(this.wave); let s = 0; for (const x of this.wave) s += x * x;
    const r = Math.sqrt(s / this.wave.length), now = performance.now(); this.level = r;
    if (r > .004 && r > this.slow * 1.45 && now - this.fresh > 90) this.fresh = now;
    this.slow += (r - this.slow) * (r > this.slow ? .35 : .12);
    if (r < .0025) return [];
    this.an.getFloatFrequencyData(this.spec);
    return peaks(this.spec, ctx.sampleRate / this.an.fftSize);
  }
}
export function peaks(db, hz) {
  const a = Math.floor(35 / hz), b = Math.min(db.length - 2, Math.ceil(5200 / hz)); let top = -200;
  for (let i = a; i < b; i++) if (db[i] > top) top = db[i];
  const samp = []; for (let i = a; i < b; i += 7) samp.push(db[i]); samp.sort((x, y) => x - y);
  const floor = Math.max(top - 42, samp[samp.length >> 1] + 14), out = [];
  for (let i = a + 1; i < b; i++) {
    const y = db[i]; if (y < floor || y < db[i - 1] || y <= db[i + 1]) continue;
    const l = db[i - 1], r = db[i + 1], o = .5 * (l - r) / (l - 2 * y + r || 1);
    out.push({ f: (i + o) * hz, m: y - top });
  }
  out.hz = hz; return out;
}
const freq = p => 440 * 2 ** ((p - 69) / 12);
const near = (pk, f) => { const tol = Math.max(f * .024, pk.hz * .8); let b = null; for (const x of pk) if (Math.abs(x.f - f) < tol && (!b || x.m > b.m)) b = x; return b; };
// Cuánta evidencia hay de una nota: suma armónicos presentes y resta los que faltan
function weight(pk, p) {
  pk.w ||= new Map(); if (pk.w.has(p)) return pk.w.get(p);
  const f = freq(p); let s = 0, c = 0, w = 0;
  for (let k = 1; k <= 6; k++) { const x = near(pk, f * k); if (x) { const g = (45 + x.m) / Math.sqrt(k); s += g; if (x.f > 90) { c += 1200 * Math.log2(x.f / (f * k)) * g; w += g; } } else s -= (f * k < 90 ? 3 : 14) / Math.sqrt(k); }
  const r = { p, s, cents: w ? c / w : 0 }; pk.w.set(p, r); return r;
}
export function hears(pk, p, alone = true) {
  const f = freq(p), h = [1, 2, 3, 4, 5, 6].map(k => near(pk, f * k)), me = weight(pk, p), top = guess(pk);
  if (!top || Math.abs(me.cents) > 42) return false;
  if (p < 57) { // en los graves el micrófono casi no toma la fundamental: decide por los armónicos
    const c = h.filter(Boolean).length; if (c < 3 || !(h[0] || h[2] || h[4]) || !h.some(x => x && x.m > -22)) return false;
  } else if (!h[0] || h[0].m < -26) return false;
  for (const d of [-2, -1, 1, 2]) if (weight(pk, p + d).s > me.s) return false;
  return me.s >= top.s * (alone ? ALONE : CHORD);
}
const ALONE = .8, CHORD = .5;
// Nota sola más probable, para el afinador
export function guess(pk) {
  if (!pk || !pk.length) return null; if (pk.g !== undefined) return pk.g; let best = null;
  for (let p = 26; p <= 96; p++) { const x = weight(pk, p); if (!best || x.s > best.s) best = x; }
  return pk.g = best && best.s > 45 ? best : null;
}
