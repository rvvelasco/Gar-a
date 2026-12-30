// FFT compleja de tamaño fijo (potencia de 2), en el lugar
export function makeFFT(n) {
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n), bits = Math.log2(n);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = -Math.sin(2 * Math.PI * i / n); }
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= (i >> b & 1) << (bits - 1 - b); rev[i] = r; }
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let h = 1; h < n; h *= 2) for (let k = 0, st = n / (2 * h); k < h; k++) {
      const c = cos[k * st], s = sin[k * st];
      for (let i = k; i < n; i += 2 * h) { const j = i + h, a = re[j] * c - im[j] * s, b = re[j] * s + im[j] * c; re[j] = re[i] - a; im[j] = im[i] - b; re[i] += a; im[i] += b; }
    }
  };
}

// Cuántos centésimos de semitono está corrida la afinación respecto de La = 440 (de -50 a 50)
export function tuning(x, sr) {
  const n = 16384, fft = makeFFT(n), re = new Float64Array(n), im = new Float64Array(n), mag = new Float64Array(n / 2), turns = Math.min(160, Math.floor(x.length / n));
  let cx = 0, cy = 0, all = 0;
  for (let k = 0; k < turns; k++) {
    const at = Math.floor((x.length - n) * k / Math.max(1, turns - 1));
    for (let i = 0; i < n; i++) { re[i] = x[at + i] * (.5 - .5 * Math.cos(2 * Math.PI * i / n)); im[i] = 0; }
    fft(re, im); let top = 0; const a = Math.ceil(100 * n / sr), b = Math.floor(1800 * n / sr);
    for (let i = a - 1; i <= b + 1; i++) { mag[i] = Math.log(re[i] * re[i] + im[i] * im[i] + 1e-12); if (mag[i] > top || i < a) top = i < a ? -99 : mag[i]; }
    if (top < -4) continue;
    for (let i = a; i <= b; i++) {
      const m = mag[i]; if (m < top - 5 || m <= mag[i - 1] || m < mag[i + 1]) continue;
      const d = .5 * (mag[i - 1] - mag[i + 1]) / (mag[i - 1] - 2 * m + mag[i + 1]), s = 69 + 12 * Math.log2((i + d) * sr / n / 440), w = Math.exp((m - top) / 4);
      cx += w * Math.cos(2 * Math.PI * s); cy += w * Math.sin(2 * Math.PI * s); all += w;
    }
  }
  const sure = all ? Math.hypot(cx, cy) / all : 0; return { cents: sure > .15 ? Math.atan2(cy, cx) / (2 * Math.PI) * 100 : 0, sure };
}
