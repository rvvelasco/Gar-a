// El oído para piano: red Transkun (Yujia Yan y Zhiyao Duan, MIT) corriendo en el navegador.
// Cada ventana de 16 segundos pasa por: espectro -> red -> camino óptimo por tecla -> ajuste fino de cada nota.
import * as ort from '../vendor/ort.mjs';
import { makeFFT } from './fft.js';

export const SR = 44100, HOP = 1024, WIN = 4096, FRAMES = 691, STEP = 640, PAD = FRAMES - STEP, KEYS = 90;
export const SEG = (FRAMES - 1) * HOP + WIN; // muestras que necesita cada ventana
export const pitchOf = k => k < 2 ? 0 : k + 19; // las dos primeras son los pedales
const MELS = 229, W = 6, DIM = 256;

/* ---------- espectro ---------- */
const windows = (() => {
  const s = [.23673050105571747, .30765897035598755, .6513311266899109, .336031436920166, .22925055027008057], c = [.3427625298500061, .4463801681995392, .49210235476493835, .5828545093536377, .720033586025238];
  return Array.from({ length: W }, (_, k) => Float64Array.from({ length: WIN }, (_, i) => k ? Math.exp(-.5 * ((i - WIN * c[k - 1]) / (s[k - 1] * WIN / 2)) ** 2) : .5 - .5 * Math.cos(2 * Math.PI * i / WIN)));
})();
const bank = (() => { // triángulos mel, de 30 a 8000 Hz
  const mel = f => 2595 * Math.log10(1 + f / 700), hz = m => 700 * (10 ** (m / 2595) - 1), a = mel(30), b = mel(8000), pt = Array.from({ length: MELS + 2 }, (_, i) => hz(a + (b - a) * i / (MELS + 1))), out = [];
  for (let m = 0; m < MELS; m++) { const e = []; for (let i = 0; i <= WIN / 2; i++) { const f = i * SR / WIN, v = Math.min((f - pt[m]) / (pt[m + 1] - pt[m]), (pt[m + 2] - f) / (pt[m + 2] - pt[m + 1])); if (v > 0) e.push(i, v); } out.push(e); }
  return out;
})();
const fft = makeFFT(WIN);
export function features(x) { // x: SEG muestras, con media ventana de más en cada punta
  const out = new Float32Array(FRAMES * MELS * W), re = new Float64Array(WIN), im = new Float64Array(WIN), pa = new Float64Array(WIN / 2 + 1), pb = new Float64Array(WIN / 2 + 1);
  let s = 0, q = 0; const n0 = WIN / 2, n1 = SEG - WIN / 2; for (let i = n0; i < n1; i++) { s += x[i]; q += x[i] * x[i]; }
  const mean = s / (n1 - n0), sd = Math.sqrt(Math.max(0, q / (n1 - n0) - mean * mean)) + 1e-5, L = Math.log(1e-5);
  for (let f = 0; f < FRAMES; f++) for (let w = 0; w < W; w += 2) { // dos ventanas reales por cada FFT compleja
    const wa = windows[w], wb = windows[w + 1], o = f * HOP;
    for (let i = 0; i < WIN; i++) { const v = (x[o + i] - mean) / sd; re[i] = v * wa[i]; im[i] = v * wb[i]; }
    fft(re, im);
    for (let i = 0; i <= WIN / 2; i++) { const j = (WIN - i) % WIN, ar = re[i] + re[j], ai = im[i] - im[j], br = im[i] + im[j], bi = re[j] - re[i]; pa[i] = (ar * ar + ai * ai) / 4 / WIN; pb[i] = (br * br + bi * bi) / 4 / WIN; }
    for (let m = 0; m < MELS; m++) { const e = bank[m]; let a = 0, b = 0; for (let i = 0; i < e.length; i += 2) { a += pa[e[i]] * e[i + 1]; b += pb[e[i]] * e[i + 1]; } const k = (f * MELS + m) * W + w; out[k] = 1 - Math.log(a + 1e-5) / L; out[k + 1] = 1 - Math.log(b + 1e-5) / L; }
  }
  return out;
}

/* ---------- red ---------- */
let main, score, attr, held = null;
export async function init({ wasm, nets }) {
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = wasm; ort.env.logLevel = 'error';
  const mk = b => ort.InferenceSession.create(new Uint8Array(b), { executionProviders: ['wasm'], enableCpuMemArena: false, enableMemPattern: false });
  main = await mk(nets[0]); score = await mk(nets[1]); attr = await mk(nets[2]);
}
export async function look(x) { // lo pesado; no depende de la ventana anterior
  held = null; const T = FRAMES, input = new ort.Tensor('float32', features(x), [1, T, MELS, W]), h = (await main.run({ x: input })).h.data, one = h.length / KEYS;
  if (!Number.isFinite(h[1234])) throw new Error('nan');
  const ptr = new Int16Array(KEYS * T).fill(-1), dot = new Uint8Array(KEYS * T);
  for (let k = 0; k < KEYS; k += 10) {
    const { S, d } = await score.run({ h: new ort.Tensor('float32', h.subarray(k * one, (k + 10) * one), [10, one / DIM, DIM]) }), s = S.data, dg = d.data, q = new Float64Array(T);
    for (let p = 0; p < 10; p++) { // la mejor cadena de notas posible, de atrás para adelante
      const o = p * T * T, K = (k + p) * T;
      for (let b = T - 1; b >= 0; b--) {
        let best = b < T - 1 ? q[b + 1] : 0, j = -1; for (let e = b + 1, i = o + e * T + b; e < T; e++, i += T) { const v = q[e] + s[i]; if (v > best) { best = v; j = e; } }
        const g = dg[p * T + b]; if (g > 0) { best += g; dot[K + b] = 1; } q[b] = best; ptr[K + b] = j;
      }
    }
  }
  held = { h, one, ptr, dot };
}
const mid = l => Math.abs(l) < 1e-3 ? .5 + l / 12 : 1 / (1 - Math.exp(-l)) - 1 / l; // corrimiento dentro del cuadro
export async function read(start) { // start: desde qué cuadro sigue cada tecla
  const { h, one, ptr, dot } = held, T = FRAMES, it = []; held = null;
  for (let p = 0; p < KEYS; p++) { let j = start[p]; const K = p * T; while (j < T - 1) { if (dot[K + j]) it.push([p, j, j]); const e = ptr[K + j]; if (e < 0) j++; else { it.push([p, j, e]); j = e; } } if (dot[K + T - 1]) it.push([p, T - 1, T - 1]); }
  const n = it.length; if (!n) return [];
  const pick = q => { const a = new Float32Array(n * DIM), i = new BigInt64Array(n); it.forEach((x, r) => { const o = x[0] * one + (x[q] >> 3) * DIM; a.set(h.subarray(o, o + DIM), r * DIM); i[r] = BigInt(x[q] & 7); }); return [new ort.Tensor('float32', a, [n, DIM]), new ort.Tensor('int64', i, [n])]; };
  const [ha, ia] = pick(1), [hb, ib] = pick(2), r = await attr.run({ ha, ia, hb, ib }), v = r.v.data, o = r.o.data, cl = x => Math.max(-.5, Math.min(.5, (mid(x) - .5) / .99));
  return it.map(([p, i, j], k) => ({ p, i, j, a: cl(o[k * 4]), b: cl(o[k * 4 + 1]), on: i > 0 || o[k * 4 + 2] > 0, off: j < T - 1 || o[k * 4 + 3] > 0, v: v[k] }));
}

// Atiende pedidos de a uno, igual dentro de un hilo o en la página
export const serve = post => async ({ data: m }) => {
  try {
    if (m.init) { const o = m.init; m.init = null; await init(o); post({ ready: 1 }); }
    else if (m.seg) { await look(m.seg); post({ seen: m.k }); }
    else post({ items: await read(m.start), k: m.k });
  } catch (e) { post({ error: String(e && e.message || e) }); }
};

/* ---------- unir ventanas ---------- */
export class Join {
  constructor() { this.ev = Array.from({ length: KEYS }, () => []); this.start = new Int32Array(KEYS).fill(PAD); this.k = 0; }
  add(items) {
    const from = this.k++ * STEP - PAD, last = new Int32Array(KEYS), le = new Float64Array(KEYS);
    for (const x of items) {
      let s = Math.max(x.i + x.a, le[x.p]), e = Math.max(x.j + x.b, s + 1e-6); le[x.p] = e; if (x.off) last[x.p] = x.j;
      s = Math.max(0, (s + from) * HOP / SR); e = Math.max(0, (e + from) * HOP / SR); const Q = this.ev[x.p], l = Q[Q.length - 1], n = { s, e, v: x.v, on: x.on, off: x.off };
      if (l && s < l.e) { if (x.on) Q[Q.length - 1] = n; else { l.off = x.off; l.e = Math.max(l.e, e); } } else if (x.on) Q.push(n);
    }
    this.start = last.map(j => Math.max(0, j - STEP));
  }
  notes() {
    const out = []; this.ev.forEach((Q, k) => { if (k < 2) return; if (Q.length) Q[Q.length - 1].off = true; for (const n of Q) if (n.off) out.push({ t: n.s, d: Math.max(.03, n.e - n.s), p: pitchOf(k), v: Math.max(.05, n.v / 127), q: 1 }); });
    return out.sort((a, b) => a.t - b.t || a.p - b.p);
  }
}
