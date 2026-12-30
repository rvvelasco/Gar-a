// Nombres, tonalidades, acordes y posiciones de guitarra
const LAT = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
// Tonalidad mayor -> armadura (positivo = sostenidos)
const FIFTHS = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];
const KEYNAME = { '-7': 'Cb', '-6': 'Gb', '-5': 'Db', '-4': 'Ab', '-3': 'Eb', '-2': 'Bb', '-1': 'F', 0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F#', 7: 'C#' };

export const isBlack = p => [1, 3, 6, 8, 10].includes(p % 12);
export const spell = (pc, key) => {
  if (key && key.minor && pc === (key.tonic + 11) % 12) { // sensible de la menor: siempre alterada hacia arriba
    const s = SHARP[pc]; if (key.fifths >= -2) return s;
  }
  return (key && key.fifths < 0 ? FLAT : SHARP)[pc];
};
export const pretty = (name, latin) => {
  const n = latin ? LAT[name[0]] : name[0];
  return n + name.slice(1).replace('#', '♯').replace('b', '♭');
};
export const noteName = (p, key, latin) => pretty(spell(p % 12, key), latin);
export const keyLabel = (k, latin) => pretty(k.minor ? spell(k.tonic, k) : KEYNAME[k.fifths], latin) + (k.minor ? ' menor' : ' mayor');
export const keySignature = k => KEYNAME[k.fifths];

const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const corr = (a, b, r) => {
  const ma = a.reduce((x, y) => x + y) / 12, mb = b.reduce((x, y) => x + y) / 12;
  let s = 0, sa = 0, sb = 0;
  for (let i = 0; i < 12; i++) { const x = a[(i + r) % 12] - ma, y = b[i] - mb; s += x * y; sa += x * x; sb += y * y; }
  return s / Math.sqrt(sa * sb || 1);
};
export function findKey(notes) {
  const c = new Array(12).fill(0);
  for (const n of notes) c[n.p % 12] += Math.min(n.d, 1.5) * (n.v || .7);
  let best = { s: -9 };
  for (let r = 0; r < 12; r++) for (const minor of [false, true]) {
    const s = corr(c, minor ? MIN : MAJ, r);
    if (s > best.s) best = { s, tonic: r, minor, fifths: FIFTHS[minor ? (r + 3) % 12 : r] };
  }
  return best;
}

const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11] };
// ventanas: [{t0,t1}] -> [{t0,t1,root,q}]
export function findChords(notes, wins) {
  const opts = [];
  for (let r = 0; r < 12; r++) for (const q in QUAL) opts.push({ root: r, q, set: QUAL[q].map(x => (x + r) % 12) });
  let from = 0, prev = null;
  const costs = [], back = [], lows = [];
  for (const w of wins) {
    const c = new Array(12).fill(0); let low = null, tot = 0;
    while (from < notes.length && notes[from].t < w.t0 - 8) from++;
    for (let i = from; i < notes.length && notes[i].t < w.t1; i++) {
      const n = notes[i], o = Math.min(n.t + n.d, w.t1) - Math.max(n.t, w.t0);
      if (o <= 0.03) continue;
      const x = o * (n.v || .7); c[n.p % 12] += x; tot += x;
      if (o > .1 && (low === null || n.p < low)) low = n.p;
    }
    const s = opts.map(o => {
      if (!tot || low >= 60) return 0; // sin graves no hay acorde: sigue el anterior
      let inn = 0; for (const p of o.set) inn += c[p];
      let v = inn / tot - (o.set.length > 3 ? .1 : 0);
      const third = c[o.set[1]] / tot;
      if (third < .03) v -= .12;
      if (o.set.length > 3 && c[o.set[3]] / tot < .08) v -= .2;
      if (c[o.root] / tot < .05) v -= .15;
      if (o.q === 'maj7') v -= .1;
      if (o.q === 'm7') v -= low % 12 === o.root ? .06 : .16; // La6 y Fa♯m7 tienen las mismas notas
      if (low !== null && low % 12 === o.root) v += .16;
      return v;
    });
    const row = [], bk = [];
    if (!prev) { s.forEach(v => { row.push(v); bk.push(-1); }); }
    else {
      let bi = 0; prev.forEach((v, i) => { if (v > prev[bi]) bi = i; });
      s.forEach((v, i) => { const stay = prev[i] + .28; if (stay >= prev[bi]) { row.push(v + stay); bk.push(i); } else { row.push(v + prev[bi]); bk.push(bi); } });
    }
    costs.push(tot); lows.push(low); back.push(bk); prev = row;
  }
  if (!prev) return [];
  let i = prev.indexOf(Math.max(...prev)); const out = [];
  for (let w = wins.length - 1; w >= 0; w--) { out.unshift({ ...wins[w], root: opts[i].root, q: opts[i].q, empty: !costs[w], low: lows[w] }); i = back[w][i] < 0 ? i : back[w][i]; }
  for (const c of out) { if (!c.empty && c.low < 60) break; c.empty = true; }
  return out;
}
export const chordName = (c, key, latin) => pretty(spell(c.root, key), latin) + c.q;

const OPEN = {
  'C': 'x32010', 'D': 'xx0232', 'E': '022100', 'G': '320003', 'A': 'x02220', 'Am': 'x02210', 'Dm': 'xx0231', 'Em': '022000',
  'A7': 'x02020', 'D7': 'xx0212', 'E7': '020100', 'G7': '320001', 'C7': 'x32310', 'B7': 'x21202', 'Cmaj7': 'x32000', 'Am7': 'x02010',
  'Em7': '020000', 'Dm7': 'xx0211', 'Fmaj7': 'xx3210', 'Gmaj7': '320002', 'Dmaj7': 'xx0222', 'Amaj7': 'x02120', 'Emaj7': '021100'
};
const BE = { '': [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], 7: [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0], maj7: [0, null, 1, 1, 0, null] };
const BA = { '': [null, 0, 2, 2, 2, 0], m: [null, 0, 2, 2, 1, 0], 7: [null, 0, 2, 0, 2, 0], m7: [null, 0, 2, 0, 1, 0], maj7: [null, 0, 2, 1, 2, 0] };
// Trastes de la 6ª a la 1ª cuerda; -1 = no se toca
export function chordShape(c) {
  const o = OPEN[SHARP[c.root] + c.q];
  if (o) return [...o].map(x => x === 'x' ? -1 : +x);
  const fe = (c.root - 4 + 12) % 12 || 12, fa = (c.root - 9 + 12) % 12 || 12;
  const [f, s] = fe <= fa ? [fe, BE] : [fa, BA];
  return s[c.q].map(x => x === null ? -1 : x + f);
}
