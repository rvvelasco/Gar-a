// Sonido, reloj, micrófono y detección de notas
let ctx = null, master = null, man = null;
const bufs = {}, jobs = {}, base = new URL('..', import.meta.url).href;
export const baseUrl = base;

export function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    master = ctx.createDynamicsCompressor(); master.threshold.value = -14; master.ratio.value = 4; master.connect(ctx.destination);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}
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
  const t = Math.max(when, ctx.currentTime), len = Math.min(dur + .05, s.dur - .1), a = (.25 + vel * .75) * vol * .9;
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

/* ---------- reproductor ---------- */
export class Player {
  constructor() {
    Object.assign(this, { t: 0, rate: 1, playing: false, mode: 'ver', hand: 'both', loop: null, vol: { song: .8, part: .7 }, metro: false, gi: 0, waiting: false, on: {}, hits: new Map() });
    this.el = new Audio(); this.el.preload = 'auto'; this.el.playsInline = true;
  }
  load(song, part) {
    const same = this.song === song; this.stop();
    this.song = song; this.setPart(part);
    if (!same) {
      this.loop = null; this.t = this.lead();
      if (this.url) URL.revokeObjectURL(this.url); this.url = null;
      if (song.audio) { this.url = URL.createObjectURL(new Blob([song.audio], { type: song.audioType || 'audio/mpeg' })); this.el.src = this.url; } else this.el.removeAttribute('src');
    }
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
  get useEl() { return !!this.song.audio && this.mode !== 'esperar'; }
  async start() {
    audio(); this.playing = true; this.hush();
    if (this.t >= this.song.duration - .05) this.seek(this.loop ? this.loop[0] : this.lead());
    this.last = ctx.currentTime; this.sched = this.t - .001; this.resetGates();
    if (this.useEl) {
      const e = this.el;
      if (!this.gain) { try { this.gain = ctx.createGain(); ctx.createMediaElementSource(e).connect(this.gain).connect(ctx.destination); } catch (x) { this.gain = null; } }
      e.preservesPitch = e.webkitPreservesPitch = true; e.playbackRate = this.rate; this.setVol(); e.currentTime = Math.max(0, this.t);
      try { await e.play(); } catch (x) { this.playing = false; this.on.error?.(); }
    }
  }
  setVol() { if (this.gain) this.gain.gain.value = this.vol.song; else this.el.volume = this.vol.song; }
  hush() { hush(); }
  stop() { this.playing = false; this.waiting = false; this.el.pause(); hush(); }
  seek(t) {
    this.t = Math.max(this.lead(), Math.min(this.song.duration, t)); hush(); this.sched = this.t - .001; this.resetGates();
    for (const [n] of this.hits) if (n.t >= this.t) this.hits.delete(n);
    if (this.useEl) this.el.currentTime = Math.max(0, this.t);
  }
  setRate(r) { this.rate = r; if (this.useEl) this.el.playbackRate = r; hush(); this.sched = this.t; }
  setMode(m) { const p = this.playing; this.stop(); this.mode = m; this.hits.clear(); this.resetGates(); if (p) this.start(); }
  tick() {
    if (!this.playing) return;
    const now = ctx.currentTime, dt = Math.min(.1, now - this.last); this.last = now;
    let t = this.t + dt * this.rate;
    if (this.useEl) {
      if (this.el.ended) { t = this.song.duration; }
      else { const d = this.el.currentTime - t; t = Math.abs(d) > .12 ? this.el.currentTime : t + d * .08; }
    }
    if (this.mode === 'esperar') {
      const g = this.gates[this.gi];
      if (g && t >= g.t) { t = g.t; if (!this.waiting) { this.waiting = true; this.waitT = performance.now(); } }
    } else if (this.mode === 'tocar') while (this.gates[this.gi] && t > this.gates[this.gi].t + .3 * Math.max(1, this.rate)) { this.gates[this.gi].notes.forEach(n => this.hits.has(n) || this.hits.set(n, false)); this.next(); }
    this.t = t; this.schedule(now);
    if (this.loop && t >= this.loop[1]) this.seek(this.loop[0]);
    else if (t >= this.song.duration) { this.stop(); this.on.end?.(); }
  }
  schedule(now) {
    let to = this.t + .14 * this.rate;
    const g = this.mode === 'esperar' ? this.gates[this.gi] : null;
    if (g) to = Math.min(to, g.t - .002);
    if (this.loop) to = Math.min(to, this.loop[1]);
    if (to <= this.sched) return;
    const each = (list, f) => {
      let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; list[m].t <= this.sched ? lo = m + 1 : hi = m; }
      for (; lo < list.length && list[lo].t <= to; lo++) f(list[lo], now + (list[lo].t - this.t) / this.rate);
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
    const early = g.t - this.t; if (early > (this.mode === 'esperar' ? .12 : .15 * Math.max(1, this.rate))) return;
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
    const c = audio(); this.src = c.createMediaStreamSource(this.stream);
    this.an = c.createAnalyser(); this.an.fftSize = 16384; this.an.smoothingTimeConstant = 0; this.an.minDecibels = -120;
    this.fast = c.createAnalyser(); this.fast.fftSize = 2048;
    this.src.connect(this.an); this.src.connect(this.fast);
    this.spec = new Float32Array(this.an.frequencyBinCount); this.wave = new Float32Array(1024);
    this.slow = 0; this.level = 0; this.fresh = 0;
  }
  close() { this.stream?.getTracks().forEach(t => t.stop()); this.src?.disconnect(); this.stream = null; session('playback'); }
  // Devuelve los picos del espectro y actualiza nivel y ataques
  read() {
    if (!this.stream) return null;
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
