// Partitura y tablatura con VexFlow, dibujada renglón por renglón cuando hace falta
import { spell, keySignature, chordName } from './theory.js';
import { TUNING } from './arrange.js';
const VAL = { 16: ['w', 0], 12: ['h', 1], 8: ['h', 0], 6: ['q', 1], 4: ['q', 0], 3: ['8', 1], 2: ['8', 0], 1: ['16', 0] };

export class Score {
  constructor(box, onSeek) { this.box = box; this.onSeek = onSeek; }
  set(sheet, inst, latin) { this.sheet = sheet; this.inst = inst; this.latin = latin; this.width = 0; this.cur = -1; if (this.box.offsetParent) this.lay(); }
  lay() {
    const W = Math.min(this.box.clientWidth, 1100) - 24; if (W < 100 || W === this.width || !this.sheet) return; this.width = W;
    const F = this.big = W < 560 ? .82 : 1, w = W / F, { bars } = this.sheet, rows = []; let row = [], used = 0;
    const need = b => 34 + Math.max(...b.staff.map(s => s.reduce((a, e) => a + (e.notes.some(n => [1, 3, 6, 8, 10].includes(n.p % 12)) ? 32 : 24), 0)));
    bars.forEach((b, i) => { const n = Math.max(90, need(b)), head = row.length ? 0 : 58 + Math.abs(this.sheet.key.fifths) * 10 + (i ? 0 : 24); if (row.length && used + n > w) { rows.push(row); row = []; used = 58 + Math.abs(this.sheet.key.fifths) * 10; } else used += head; row.push({ i, n }); used += n; });
    if (row.length) rows.push(row);
    this.h = this.inst === 'piano' ? 262 : this.inst === 'guitar' ? 276 : 246; this.io?.disconnect(); this.box.textContent = '';
    this.io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !e.target.firstChild) this.paint(e.target, rows[+e.target.dataset.r], w); }), { root: this.box, rootMargin: '500px' });
    this.map = [];
    rows.forEach((r, k) => { const d = document.createElement('div'); d.className = 'row'; d.dataset.r = k; d.style.height = this.h * F + 'px'; d.style.width = W + 'px'; this.box.append(d); r.forEach(b => this.map[b.i] = { d }); this.io.observe(d); });
  }
  paint(d, row, w) {
    const V = window.Vex.Flow, { sheet, inst } = this, { bars, key } = sheet, first = row[0].i === 0, sig = keySignature(key);
    const r = new V.Renderer(d, V.Renderer.Backends.SVG); r.resize(w * this.big, this.h * this.big); const c = r.getContext(); c.scale(this.big, this.big);
    d.style.position = 'relative';
    const head = 58 + Math.abs(key.fifths) * 10 + (first ? 24 : 0), sum = row.reduce((a, b) => a + b.n, 0), last = row[row.length - 1].i === bars.length - 1, k = last ? Math.min(1.4, (w - head - 2) / sum) : (w - head - 2) / sum;
    let x = 1; const ties = [{}, {}], y0 = 40, y1 = inst === 'piano' ? 142 : 138;
    row.forEach((b, j) => {
      const bar = bars[b.i], bw = b.n * k + (j ? 0 : head), mk = (y, clef) => { const s = clef === 'tab' ? new V.TabStave(x, y, bw, { num_lines: TUNING[inst].length }) : new V.Stave(x, y, bw); if (!j) { if (clef === 'tab') s.addTabGlyph(); else { s.addClef(clef, 'default', inst === 'piano' ? undefined : '8vb').addKeySignature(sig); if (first) s.addTimeSignature(sheet.meter.join('/')); } } if (last && b === row[row.length - 1]) s.setEndBarType(V.Barline.type.END); return s; };
      const clefs = inst === 'piano' ? ['treble', 'bass'] : [inst === 'guitar' ? 'treble' : 'bass', 'tab'], st = clefs.map((q, i) => mk(i ? y1 : y0, q));
      if (!j || inst === 'piano') { const nx = Math.max(...st.map(s => s.getNoteStartX())); st.forEach(s => s.setNoteStartX(nx)); }
      if (!j && inst === 'piano') { new V.StaveConnector(st[0], st[1]).setType('brace').setContext(c).draw(); new V.StaveConnector(st[0], st[1]).setType('singleLeft').setContext(c).draw(); }
      st.forEach(s => s.setContext(c).draw());
      const voices = [], beams = [];
      const voice = notes => new V.Voice({ num_beats: sheet.bar, beat_value: 16 }).setMode(V.Voice.Mode.SOFT).addTickables(notes);
      bar.staff.forEach((evs, s) => {
        const clef = clefs[s], up = inst === 'piano' ? 0 : 12;
        const ns = evs.map(e => {
          const [du, dot] = VAL[e.l] || VAL[16];
          if (!e.notes.length) { const n = new V.StaveNote({ clef, keys: [clef === 'bass' ? 'd/3' : 'b/4'], duration: (e.whole ? 'w' : du) + 'r', align_center: e.whole }); if (dot && !e.whole) V.Dot.buildAndAttach([n], { all: true }); return n; }
          const keys = e.notes.map(n => spell(n.p % 12, key).toLowerCase() + '/' + (Math.floor((n.p + up) / 12) - 1)), n = new V.StaveNote({ clef, keys, duration: du, auto_stem: true }); if (dot) V.Dot.buildAndAttach([n], { all: true }); return n;
        });
        V.Accidental.applyAccidentals([voice(ns)], sig);
        const grp = sheet.bar % 12 === 6 || sheet.meter[1] === 8 ? [new V.Fraction(3, 8)] : [new V.Fraction(1, 4)];
        beams.push(...V.Beam.generateBeams(ns.filter((n, i) => evs[i].notes.length || !evs[i].whole), { groups: grp }));
        voices.push([voice(ns), st[s]]);
        evs.forEach((e, i) => { if (!e.notes.length) return; const idx = e.notes.map((_, q) => q); if (e.from) { const p = ties[s].n; ties[s].list ||= []; ties[s].list.push(new V.StaveTie({ first_note: p, last_note: ns[i], first_indices: idx, last_indices: idx })); } ties[s].n = e.to ? ns[i] : undefined; ties[s].idx = idx; });
      });
      if (inst !== 'piano') {
        const n = TUNING[inst].length, tn = bar.staff[0].map(e => {
          const [du, dot] = VAL[e.l] || VAL[16]; if (!e.notes.length || e.from) return new V.GhostNote({ duration: du, dots: dot });
          const t = new V.TabNote({ positions: e.notes.map(q => ({ str: n - q.s, fret: q.f })), duration: du }); if (dot) V.Dot.buildAndAttach([t], { all: true }); return t;
        }); voices.push([voice(tn), st[1]]);
      }
      const vs = voices.map(v => v[0]), fm = new V.Formatter(); if (inst === 'piano') vs.forEach(v => fm.joinVoices([v])); else { fm.joinVoices([vs[0]]); fm.joinVoices([vs[1]]); }
      fm.format(vs, Math.max(40, bw - (st[0].getNoteStartX() - x) - 14)); voices.forEach(([v, s]) => v.draw(c, s)); beams.forEach(q => q.setContext(c).draw());
      c.save(); c.setFont('Figtree, sans-serif', 13, 'bold'); const nx0 = st[0].getNoteStartX(), nw = x + bw - nx0; let lastC = b.i ? bars[b.i - 1].chords.at(-1) : null;
      bar.chords.forEach(q => { if (lastC && lastC.root === q.root && lastC.q === q.q && !(j === 0 && q.pos === 0)) return; lastC = q; c.fillText(chordName(q, key, this.latin), nx0 + nw * q.pos / sheet.bar, y0 + 16); }); c.restore();
      const hit = document.createElement('button'); hit.className = 'bar'; hit.setAttribute('aria-label', 'Compás ' + (b.i + 1)); hit.style.cssText = `left:${x * this.big}px;width:${bw * this.big}px`; hit.onclick = () => this.onSeek(bar.t); d.append(hit);
      Object.assign(this.map[b.i], { hit, nx0: (nx0 - x) * this.big, bw: bw * this.big }); x += bw;
    });
    ties.forEach(t => { if (t.n) (t.list ||= []).push(new V.StaveTie({ first_note: t.n, last_note: undefined, first_indices: t.idx, last_indices: t.idx })); t.list?.forEach(q => q.setContext(c).draw()); });
    if (this.cur >= 0) this.map[this.cur]?.hit?.classList.add('on');
  }
  follow(t, playing) {
    if (!this.sheet || !this.map) return; const B = this.sheet.bars; let i = this.cur < 0 ? 0 : this.cur; if (B[i] && t < B[i].t) i = 0; while (i < B.length - 1 && t >= B[i + 1].t - .001) i++;
    const m = this.map[i]; if (!m) return;
    if (i !== this.cur) { this.map[this.cur]?.hit?.classList.remove('on'); this.cur = i; m.hit?.classList.add('on'); const top = m.d.offsetTop - this.box.clientHeight * .22; if (playing && Math.abs(this.box.scrollTop - top) > 6 && this.lastRow !== m.d) this.box.scrollTo({ top, behavior: 'smooth' }); this.lastRow = m.d; }
    if (m.hit) { const k = Math.max(0, Math.min(1, (t - B[i].t) / (B[i].end - B[i].t || 1))); m.hit.style.setProperty('--x', m.nx0 + (m.bw - m.nx0) * k + 'px'); }
  }
}
