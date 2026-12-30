// Temas de ejemplo. Beethoven es dominio público; el blues es propio.
const N = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const P = s => { const m = /^([a-g])(#|b)?(\d)$/.exec(s); return N[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1); };
// "e5:1 -:2 c4+e4:4" en semicorcheas
const seq = (txt, at = 0, v = .75, hand) => {
  const out = []; let u = at;
  for (const w of txt.trim().split(/\s+/)) {
    if (w === '|') continue;
    const [ns, d = '1'] = w.split(':');
    if (ns !== '-') for (const n of ns.split('+')) out.push({ u, l: +d, p: P(n), v, hand });
    u += +d;
  }
  out.end = u; return out;
};
const build = (o) => {
  const s = 60 / o.bpm / 4;
  let end = 0;
  const tracks = o.tracks.map(t => ({ name: t.name, inst: t.inst, notes: t.notes.map(n => { end = Math.max(end, n.u + n.l); return { t: n.u * s, d: n.l * s * .95, p: n.p, v: n.v, ...(n.hand === undefined ? {} : { hand: n.hand }) }; }).sort((a, b) => a.t - b.t || a.p - b.p) }));
  const beats = []; for (let i = 0; i <= end / 4 + 8; i++) beats.push(i * s * 4);
  return { id: o.id, title: o.title, by: o.by, kind: 'demo', tracks, beats, bar: o.bar, shift: 0, meter: o.meter, duration: end * s };
};

function elisa() {
  const a = 'e5 d#5 e5 b4 d5 c5 | a4:2 - c4 e4 a4 | b4:2 - e4 g#4 b4', r1 = `${a} | c5:2 - e4 e5 d#5 | ${a.replace('b4:2 - e4 g#4 b4', 'b4:2 - e4 c5 b4')}`;
  const l1 = '-:6 | a2 e3 a3 -:3 | e2 e3 g#3 -:3 | a2 e3 a3 -:3 | -:6 | a2 e3 a3 -:3 | e2 e3 g#3 -:3';
  const R = `-:4 e5 d#5 | ${r1} | a4:4 e5 d#5 | ${r1} | a4:2 - b4 c5 d5 | e5:3 g4 f5 e5 | d5:3 f4 e5 d5 | c5:3 e4 d5 c5 | b4:2 - e4 e5 - | - e5 e6 - - d#5 | e5 - - d#5 e5 d#5 | ${r1} | a4:6`;
  const L = `-:6 | ${l1} | a2 e3 a3 -:3 | ${l1} | a2 e3 a3 -:3 | c3 g3 c4 -:3 | g2 g3 b3 -:3 | a2 e3 a3 -:3 | e2 e3 -:4 | -:6 | -:6 | ${l1} | a2 e3 a3:4`;
  return build({ id: 'demo-elisa', title: 'Para Elisa', by: 'Beethoven', bpm: 63, bar: 6, meter: [3, 8], tracks: [{ name: 'Piano', inst: 'piano', notes: [...seq(R, 0, .78, 0), ...seq(L, 0, .6, 1)] }] });
}
function himno() {
  const A = e => `f#4:4 f#4:4 g4:4 a4:4 | a4:4 g4:4 f#4:4 e4:4 | d4:4 d4:4 e4:4 f#4:4 | ${e}`;
  const e1 = 'f#4:6 e4:2 e4:8', e2 = 'e4:6 d4:2 d4:8';
  const B = 'e4:4 e4:4 f#4:4 d4:4 | e4:4 f#4:2 g4:2 f#4:4 d4:4 | e4:4 f#4:2 g4:2 f#4:4 e4:4 | d4:4 e4:4 a3:8';
  const R = [A(e1), A(e2), B, A(e2)].join(' | ');
  const h = { D: ['d3', 'f#3+a3'], A: ['a2', 'e3+g3'], G: ['g2', 'b2+d3'] };
  const bars = ['DD', 'AA', 'DD', 'DA', 'DD', 'AA', 'DD', 'AD', 'AD', 'AD', 'AD', 'DA', 'DD', 'AA', 'DD', 'AD'];
  const L = [...bars.join('')].map(c => `${h[c][0]}:4 ${h[c][1]}:4`).join(' ');
  const g = { D: 'd3:2 a3:2 d4:2 a3:2', A: 'a2:2 e3:2 g3:2 e3:2' }, b = { D: 'd2:4 a2:4', A: 'a1:4 e2:4' };
  return build({ id: 'demo-himno', title: 'Himno a la alegría', by: 'Beethoven', bpm: 96, bar: 16, meter: [4, 4], tracks: [
    { name: 'Piano', inst: 'piano', notes: [...seq(R, 0, .8, 0), ...seq(L, 0, .5, 1)] },
    { name: 'Guitarra', inst: 'guitar', notes: seq([...bars.join('')].map(c => g[c]).join(' '), 0, .6) },
    { name: 'Bajo', inst: 'bass', notes: seq([...bars.join('')].map(c => b[c]).join(' '), 0, .7) }] });
}
function blues() {
  const form = 'A D A A D D A A E D A E'.split(' ');
  const W = { A: ['a1:4 c#2:4 e2:4 f#2:4', 'g2:4 f#2:4 e2:4 c#2:4'], D: ['d2:4 f#2:4 a2:4 b2:4', 'c3:4 b2:4 a2:4 f#2:4'], E: ['e2:4 g#2:4 b2:4 d3:4', 'e2:4 d2:4 b1:4 g#1:4'] };
  const G = { A: 'a2+e3:2 a2+e3:2 a2+f#3:2 a2+f#3:2 a2+g3:2 a2+g3:2 a2+f#3:2 a2+f#3:2', D: 'd3+a3:2 d3+a3:2 d3+b3:2 d3+b3:2 d3+c4:2 d3+c4:2 d3+b3:2 d3+b3:2', E: 'e2+b2:2 e2+b2:2 e2+c#3:2 e2+c#3:2 e2+d3:2 e2+d3:2 e2+c#3:2 e2+c#3:2' };
  const M = ['a4:2 c5:2 d5:2 d#5:2 e5:6 -:2', '-:4 e5:2 g5:2 e5:2 d5:2 c5:4', 'a4:2 c5:2 a4:2 g4:2 a4:6 -:2', '-:16', 'a4:2 c5:2 d5:2 d#5:2 d5:6 -:2', '-:4 a5:2 g5:2 e5:2 d5:2 c5:4', 'a4:2 c5:2 a4:2 g4:2 a4:6 -:2', '-:16', 'b4:2 d5:2 e5:4 g5:2 e5:2 d5:4', 'c5:2 d5:2 c5:2 a4:2 g4:4 a4:4', 'c5:2 c#5:2 e5:4 c5:2 a4:2 g4:4', 'e4:2 g4:2 g#4:2 b4:2 d5:4 e5:4'];
  const C = { A: 'g3+c#4:6 g3+c#4:2 -:4 g3+c#4:4', D: 'f#3+c4:6 f#3+c4:2 -:4 f#3+c4:4', E: 'g#3+d4:6 g#3+d4:2 -:4 g#3+d4:4' };
  const twice = [...form, ...form];
  return build({ id: 'demo-blues', title: 'Blues del 60', by: 'Tema original de Garúa', bpm: 104, bar: 16, meter: [4, 4], tracks: [
    { name: 'Bajo', inst: 'bass', notes: seq(twice.map((c, i) => W[c][i % 2]).join(' ') + ' a1:16', 0, .8) },
    { name: 'Guitarra', inst: 'guitar', notes: seq(twice.map(c => G[c]).join(' ') + ' a2+e3+a3+c#4+e4:16', 0, .6) },
    { name: 'Piano', inst: 'piano', notes: [...seq([...M, ...M].join(' ') + ' a4+c#5+e5:16', 0, .75, 0), ...seq(twice.map(c => C[c]).join(' ') + ' a2+g3:16', 0, .5, 1)] }] });
}
export const demos = () => [elisa(), himno(), blues()];
