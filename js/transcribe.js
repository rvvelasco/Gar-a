// Audio -> notas. Se usa dentro del worker y, si el navegador no deja crear uno, en la página.
// Modelo: Basic Pitch (Spotify, Apache 2.0). Necesita self.tfg (vendor/tf.js).
(function () {
  const SR = 22050, HOP = 256, WIN = SR * 2 - HOP, OVER = 30, HALF = OVER / 2;
  const STEP = WIN - OVER * HOP, KEEP = 172 - OVER, N = 88;
  let model = null;

  async function load(base) {
    if (model) return model;
    const tf = self.tfg;
    tf.setWasmPaths(base + 'vendor/');
    let ok = false;
    for (const b of ['wasm', 'webgl', 'cpu']) {
      try { ok = await tf.setBackend(b); if (ok) { await tf.ready(); break; } } catch (e) { ok = false; }
    }
    if (!ok) throw new Error('motor');
    model = await tf.loadGraphModel(base + 'model/model.json');
    return model;
  }

  // x: Float32Array mono a 22050 Hz
  async function run(x, base, onProgress) {
    const tf = self.tfg, m = await load(base);
    // Nivela canciones muy bajas
    let peak = 0;
    for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; }
    if (peak < 1e-4) return [];
    const g = 0.95 / peak, wins = Math.ceil((x.length + HALF * HOP) / STEP);
    const T = wins * KEEP, F = new Float32Array(T * N), O = new Float32Array(T * N);
    for (let w = 0; w < wins; w++) {
      const buf = new Float32Array(WIN), from = w * STEP - HALF * HOP;
      for (let i = 0; i < WIN; i++) { const s = from + i; if (s >= 0 && s < x.length) buf[i] = x[s] * g; }
      const inp = tf.tensor3d(buf, [1, WIN, 1]);
      const [f, o] = m.execute(inp, ['Identity_1', 'Identity_2']);
      const [fd, od] = await Promise.all([f.data(), o.data()]);
      F.set(fd.subarray(HALF * N, (HALF + KEEP) * N), w * KEEP * N);
      O.set(od.subarray(HALF * N, (HALF + KEEP) * N), w * KEEP * N);
      inp.dispose(); f.dispose(); o.dispose();
      onProgress && onProgress((w + 1) / wins);
      if (typeof document !== 'undefined') await new Promise(r => setTimeout(r));
    }
    return grade(clean(extract(F, O, T)));
  }

  const time = f => (Math.floor(f / KEEP) * STEP + (f % KEEP) * HOP) / SR;

  function extract(F, O, T, onT = 0.5, frT = 0.3, minLen = 6, tol = 11) {
    // Ataques deducidos de subidas bruscas de energía, como en el original
    let oMax = 0, dMax = 0;
    const D = new Float32Array(T * N);
    for (let i = 2 * N; i < T * N; i++) {
      const d = Math.min(F[i] - F[i - N], F[i] - F[i - 2 * N]);
      if (d > 0) { D[i] = d; if (d > dMax) dMax = d; }
    }
    for (let i = 0; i < T * N; i++) if (O[i] > oMax) oMax = O[i];
    const k = dMax ? oMax / dMax : 0, A = new Float32Array(T * N);
    for (let i = 0; i < T * N; i++) A[i] = Math.max(O[i], D[i] * k);
    const E = F.slice(), notes = [];
    const wipe = (t, p) => { const i = t * N + p; E[i] = 0; if (p < N - 1) E[i + 1] = 0; if (p) E[i - 1] = 0; };
    const amp = (a, b, p) => { let s = 0; for (let t = a; t < b; t++) s += F[t * N + p]; return s / (b - a); };
    for (let t = T - 2; t > 0; t--) for (let p = N - 1; p >= 0; p--) {
      const v = A[t * N + p];
      if (v <= onT || v <= A[(t - 1) * N + p] || v <= A[(t + 1) * N + p]) continue;
      let i = t + 1, q = 0;
      while (i < T - 1 && q < tol) { q = E[i * N + p] < frT ? q + 1 : 0; i++; }
      i -= q;
      if (i - t <= minLen) continue;
      for (let j = t; j < i; j++) wipe(j, p);
      notes.push({ t: time(t), d: time(i) - time(t), p: p + 21, v: amp(t, i, p), o: v });
    }
    // Notas largas sin ataque claro (cuerdas, voz)
    const rest = [];
    for (let i = 0; i < T * N; i++) if (E[i] > frT) rest.push(i);
    rest.sort((a, b) => E[b] - E[a]);
    for (const c of rest) {
      if (E[c] <= frT) continue;
      const mid = Math.floor(c / N), p = c % N;
      let i = mid + 1, q = 0;
      E[c] = 0;
      while (i < T - 1 && q < tol) { q = E[i * N + p] < frT ? q + 1 : 0; wipe(i, p); i++; }
      const end = i - 1 - q;
      i = mid - 1; q = 0;
      while (i > 0 && q < tol) { q = E[i * N + p] < frT ? q + 1 : 0; wipe(i, p); i--; }
      const st = i + 1 + q;
      if (end - st <= minLen * 2) continue;
      notes.push({ t: time(st), d: time(end) - time(st), p: p + 21, v: amp(st, end, p) * 0.9, o: 0 });
    }
    return notes.sort((a, b) => a.t - b.t || a.p - b.p);
  }

  // Saca armónicos fantasma: una nota aguda débil que nace junto con otra más grave y fuerte
  function clean(notes) {
    return notes.filter((n, i) => {
      for (let j = i - 1; j >= 0 && n.t - notes[j].t < 0.06; j--) if (ghost(n, notes[j])) return false;
      for (let j = i + 1; j < notes.length && notes[j].t - n.t < 0.06; j++) if (ghost(n, notes[j])) return false;
      return true;
    });
  }
  const ghost = (n, m) => [12, 19, 24, 28, 31].includes(n.p - m.p) && n.v < m.v * 0.62 && n.d < m.d * 1.1 && n.o < 0.75;

  // q = qué tan segura es cada nota comparada con el resto del tema. Las muy dudosas se descartan.
  function grade(notes) {
    const s = notes.map(n => n.v * n.o).sort((a, b) => a - b), m = s[Math.floor(s.length * .6)] || 1;
    return notes.map(n => ({ t: n.t, d: n.d, p: n.p, v: Math.min(1, n.v * 1.15), q: Math.min(2, n.v * n.o / m) })).filter(n => n.q >= .4);
  }

  self.Transcribe = { run, extract, clean, SR };
})();
