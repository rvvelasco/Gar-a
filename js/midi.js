// Lee y escribe MIDI; escribe MusicXML
import { spell } from './theory.js';

export function readMidi(buf) {
  const d = new DataView(buf), u8 = new Uint8Array(buf);
  const tag = o => String.fromCharCode(...u8.subarray(o, o + 4));
  if (tag(0) !== 'MThd') throw new Error('midi');
  const div = d.getUint16(12), tempos = [], sigs = [], raw = [];
  if (div & 0x8000) throw new Error('midi');
  let o = 8 + d.getUint32(4);
  while (o + 8 <= buf.byteLength) {
    const len = d.getUint32(o + 4), end = Math.min(o + 8 + len, buf.byteLength), isT = tag(o) === 'MTrk';
    let p = o + 8, tick = 0, st = 0, name = ''; o = end;
    if (!isT) continue;
    const vl = () => { let v = 0, b; do { b = u8[p++]; v = v * 128 + (b & 127); } while (b & 128 && p < end); return v; };
    const chans = {}, prog = {};
    while (p < end) {
      tick += vl();
      let b = u8[p]; if (b & 128) { p++; if (b < 0xf0) st = b; } else b = st;
      if (b === 0xff) {
        const ty = u8[p++], l = vl();
        if (ty === 0x51) tempos.push([tick, (u8[p] << 16 | u8[p + 1] << 8 | u8[p + 2]) / 1e6]);
        if (ty === 0x58) sigs.push([tick, u8[p], 2 ** u8[p + 1]]);
        if (ty === 3 && !name) name = new TextDecoder().decode(u8.subarray(p, p + l)).trim();
        p += l; continue;
      }
      if (b === 0xf0 || b === 0xf7) { p += vl(); continue; }
      const k = b >> 4, ch = b & 15, a = u8[p++], v = k === 0xc || k === 0xd ? 0 : u8[p++];
      if (k === 0xc) prog[ch] = a;
      const c = chans[ch] ||= { on: {}, notes: [], ch };
      if (k === 9 && v) { (c.on[a] ||= []).push([tick, v]); c.prog ??= prog[ch] || 0; }
      else if (k === 8 || k === 9) { const s = c.on[a]?.shift(); if (s && tick > s[0]) c.notes.push([s[0], tick, a, s[1]]); }
    }
    for (const c of Object.values(chans)) if (c.notes.length) raw.push({ ...c, name });
  }
  tempos.sort((a, b) => a[0] - b[0]); if (!tempos.length || tempos[0][0] > 0) tempos.unshift([0, .5]);
  let acc = 0; const map = tempos.map((t, i) => { if (i) acc += (t[0] - tempos[i - 1][0]) / div * tempos[i - 1][1]; return [t[0], acc, t[1]]; });
  const sec = k => { let lo = 0, hi = map.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; map[m][0] <= k ? lo = m : hi = m - 1; } return map[lo][1] + (k - map[lo][0]) / div * map[lo][2]; };
  const inst = g => g >= 24 && g < 32 ? 'guitar' : g >= 32 && g < 40 ? 'bass' : g < 8 ? 'piano' : 'other';
  const NAMES = { piano: 'Piano', guitar: 'Guitarra', bass: 'Bajo', other: 'Otro' };
  let last = 0;
  const tracks = raw.filter(r => r.ch !== 9).map(r => {
    const i = inst(r.prog || 0);
    return { name: r.name || NAMES[i], inst: i, notes: r.notes.map(([a, b, p, v]) => { last = Math.max(last, b); return { t: sec(a), d: sec(b) - sec(a), p, v: v / 127 }; }).filter(n => n.p >= 21 && n.p <= 108).sort((x, y) => x.t - y.t || x.p - y.p) };
  }).filter(t => t.notes.length);
  if (!tracks.length) throw new Error('vacio');
  const beats = []; for (let k = 0; k <= last + div * 8; k += div) beats.push(sec(k));
  const [, n, m] = sigs.sort((a, b) => a[0] - b[0])[0] || [0, 4, 4];
  const bar = Math.round(16 * n / m) || 16;
  return { tracks, beats, bar, meter: [n, m], shift: 0, duration: sec(last) };
}

export function writeMidi(notes, beats, note = '') {
  // Cada negra dura lo que marca la grilla, así la partitura sigue alineada en otros programas
  const D = 480, ev = [], txt = [...note.slice(0, 120)].map(c => c.charCodeAt(0) & 127); if (txt.length) ev.push([0, -1, [255, 1, txt.length, ...txt]]);
  const tick = t => { let lo = 0, hi = beats.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; beats[m] <= t ? lo = m : hi = m - 1; } return Math.max(0, Math.round((lo + (t - beats[lo]) / (beats[lo + 1] - beats[lo])) * D)); };
  for (let i = 0; i < beats.length - 1; i++) { const u = Math.round((beats[i + 1] - beats[i]) * 1e6); ev.push([i * D, 0, [255, 81, 3, u >> 16 & 255, u >> 8 & 255, u & 255]]); }
  for (const n of notes) {
    const a = tick(n.t), v = Math.max(1, Math.min(127, Math.round((n.v || .7) * 127)));
    ev.push([a, 2, [0x90, n.p, v]], [Math.max(a + 1, tick(n.t + n.d)), 1, [0x80, n.p, 0]]);
  }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = []; let last = 0;
  for (const [t, , b] of ev) { let x = t - last; last = t; const v = [x & 127]; while (x >>= 7) v.unshift(x & 127 | 128); out.push(...v, ...b); }
  out.push(0, 255, 47, 0);
  const l = out.length;
  return new Uint8Array([77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, D >> 8, D & 255, 77, 84, 114, 107, l >>> 24, l >> 16 & 255, l >> 8 & 255, l & 255, ...out]);
}

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const TYPE = { 16: ['whole', 0], 12: ['half', 1], 8: ['half', 0], 6: ['quarter', 1], 4: ['quarter', 0], 3: ['eighth', 1], 2: ['eighth', 0], 1: ['16th', 0] };
// sheet viene de arrange.buildSheet
export function writeXml(title, sheet, inst, bpm) {
  const { bars, meter, key, staves } = sheet, up = inst === 'piano' ? 0 : 12;
  const one = (e, staff) => {
    const [ty, dot] = TYPE[e.l], tail = `<voice>${staff + 1}</voice><type>${ty}</type>${dot ? '<dot/>' : ''}`;
    if (!e.notes.length) return `<note><rest/><duration>${e.l}</duration>${tail}${staves > 1 ? `<staff>${staff + 1}</staff>` : ''}</note>`;
    return e.notes.map((n, i) => {
      const s = spell(n.p % 12, key), oct = Math.floor(n.p / 12) - 1, alt = s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0;
      return `<note>${i ? '<chord/>' : ''}<pitch><step>${s[0]}</step>${alt ? `<alter>${alt}</alter>` : ''}<octave>${oct}</octave></pitch><duration>${e.l}</duration>${e.from ? '<tie type="stop"/>' : ''}${e.to ? '<tie type="start"/>' : ''}${tail}${staves > 1 ? `<staff>${staff + 1}</staff>` : ''}${e.from || e.to ? `<notations>${e.from ? '<tied type="stop"/>' : ''}${e.to ? '<tied type="start"/>' : ''}</notations>` : ''}</note>`;
    }).join('');
  };
  const oct = up ? '<clef-octave-change>-1</clef-octave-change>' : '';
  const clefs = inst === 'piano' ? '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>'
    : inst === 'guitar' ? `<clef><sign>G</sign><line>2</line>${oct}</clef>` : `<clef><sign>F</sign><line>4</line>${oct}</clef>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n<score-partwise version="3.1"><work><work-title>${esc(title)}</work-title></work><part-list><score-part id="P1"><part-name>${{ piano: 'Piano', guitar: 'Guitarra', bass: 'Bajo' }[inst]}</part-name></score-part></part-list><part id="P1">`
    + bars.map((b, i) => `<measure number="${i + 1}">${i ? '' : `<attributes><divisions>4</divisions><key><fifths>${key.fifths}</fifths></key><time><beats>${meter[0]}</beats><beat-type>${meter[1]}</beat-type></time>${clefs}</attributes><direction><sound tempo="${Math.round(bpm)}"/></direction>`}`
      + b.staff.map((s, k) => (k ? `<backup><duration>${sheet.bar}</duration></backup>` : '') + s.map(e => one(e, k)).join('')).join('') + '</measure>').join('') + '</part></score-partwise>';
}
