// Reparte la canción entre varios oídos que trabajan a la vez y junta las notas en orden
import { SR, HOP, WIN, STEP, PAD, SEG, Join, serve } from './ear.js';

const FILES = [['vendor/ort.wasm', 14.85], ['model/piano/main.bin', 32.29], ['model/piano/score.bin', 2.28], ['model/piano/attr.bin', 2.79]], ALL = FILES.reduce((s, f) => s + f[1], 0), BOX = 'garua-oido-1';
async function files(base, prog, me) { // se bajan una sola vez y quedan guardados
  let got = 0; const box = await (async () => { try { return await caches.open(BOX); } catch (e) { return null; } })(), out = [];
  for (const [f, mb] of FILES) {
    const url = base + f, had = box && await box.match(url).catch(() => null); if (had) { out.push(await had.arrayBuffer()); got += mb; continue; }
    const r = await fetch(url).catch(() => ({})); if (!r.ok) throw new Error('red'); const parts = []; let n = 0;
    if (r.body?.getReader) { const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; if (me.off) throw new Error('off'); parts.push(value); n += value.length; prog((got + Math.min(mb, n / 1e6)) / ALL); } } else parts.push(await r.arrayBuffer());
    const b = await new Blob(parts).arrayBuffer(); if (Math.abs(b.byteLength / 1e6 - mb) > .1) throw new Error('red'); got += mb; out.push(b);
    if (box) box.put(url, new Response(b.slice(0))).catch(() => {});
  }
  return out;
}
export const windowsIn = len => Math.ceil((Math.ceil(len / HOP) + 1 + PAD) / STEP);

// Tres maneras de ponerlo a trabajar, de la mejor a la más compatible
const HANDS = {
  hilo: () => new Worker(new URL('./ear-worker.js', import.meta.url), { type: 'module' }),
  blob: () => new Worker(URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL('./ear-worker.js', import.meta.url).href)};`], { type: 'text/javascript' })), { type: 'module' }),
  pagina: () => { const w = { terminate() { w.onmessage = () => {}; }, postMessage(m) { setTimeout(() => go({ data: m }), 60); } }, go = serve(m => w.onmessage({ data: m })); return w; } // traba la pantalla de a ratos, pero anda
};
// x: audio mono a 44100. on: { load(0..1), ready(), step(0..1) }. Si todo falla, el error cuenta qué pasó en cada intento.
export async function hearPiano(x, base, me, crew, on) {
  const log = [];
  for (const [how, n] of [['hilo', crew], ...(crew > 1 ? [['hilo', 1]] : []), ['blob', 1], ['pagina', 1]]) {
    try { return { notes: await attempt(x, base, me, n, on, HANDS[how]), how: [...log, `${how} x${n}`].join(' / ') }; }
    catch (e) { if (me.off || e.message === 'red') throw e; log.push(`${how} x${n}: ${String(e.message).slice(0, 140)}`); }
  }
  throw new Error(log.join(' / '));
}
async function attempt(x, base, me, crew, on, make) {
  const [wasm, ...nets] = await files(base, on.load, me); if (me.off) throw new Error('off'); on.ready();
  const N = windowsIn(x.length), join = new Join(), team = Array.from({ length: Math.min(crew, N) }, make);
  try {
    return await new Promise((ok, no) => {
      me.stop = () => no(new Error('off')); let next = 0, turn = 0, seen = 0, clock = null; const wait = new Map();
      const alive = () => { clearTimeout(clock); clock = setTimeout(() => no(new Error('colgado')), 150e3); }; alive();
      const slice = k => { const a = (k * STEP - PAD) * HOP - WIN / 2, s = new Float32Array(SEG), i = Math.max(0, a), j = Math.min(x.length, a + SEG); if (j > i) s.set(x.subarray(i, j), i - a); return s; };
      const give = w => { if (next < N) { const s = slice(next); w.postMessage({ k: next++, seg: s }, [s.buffer]); } };
      const pass = () => { const w = wait.get(turn); if (w) { wait.delete(turn); w.postMessage({ k: turn, start: join.start }); } };
      team.forEach((w, i) => {
        w.onerror = e => { e.preventDefault?.(); no(new Error(e.message || 'no arranca')); };
        w.onmessage = ({ data: m }) => {
          alive(); if (m.error) return no(new Error(m.error)); if (m.ready) return give(w);
          if (m.seen !== undefined) { wait.set(m.seen, w); on.step(++seen / N); return pass(); }
          join.add(m.items); turn++; if (turn === N) { clearTimeout(clock); ok(join.notes()); } else { give(w); pass(); }
        };
        w.postMessage({ init: { wasm, nets } }, i === team.length - 1 ? [wasm, ...nets] : []); // el último se lleva la memoria, sin copiarla
      });
    });
  } finally { me.stop = null; team.forEach(w => w.terminate()); }
}
