import { demos } from './demos.js';
import * as A from './arrange.js';
import { keyLabel, noteName } from './theory.js';
import { readMidi, writeMidi, writeXml } from './midi.js';
import { audio, decode, baseUrl, loadSound, play as ping, session, Player, Mic, hears, guess } from './audio.js';
import { Stage } from './stage.js';
import { Score } from './score.js';
import { hearPiano } from './listen.js';
import { tuning } from './fft.js';

const $ = i => document.getElementById(i), fmt = s => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const INST = { piano: 'Piano', guitar: 'Guitarra', bass: 'Bajo' };

/* ---------- lo guardado ---------- */
const prefs = Object.assign({ inst: 'piano', level: 3, what: 'piano', style: 'punteo', names: 'lat', mode: 'ver', view: 'notas', vs: 55, vp: 90 }, (() => { try { return JSON.parse(localStorage.getItem('garua')) || {}; } catch (e) { return {}; } })());
if (!prefs.v) { prefs.v = 2; prefs.level = 3; }
if (prefs.v < 3) { prefs.v = 3; prefs.vs = 55; prefs.vp = 90; } // antes arrancaba en Media, que esconde notas
if (prefs.v < 4) { prefs.v = 4; prefs.what = 'piano'; } // el oído nuevo también gana cuando hay banda
const savePrefs = () => { try { localStorage.setItem('garua', JSON.stringify(prefs)); } catch (e) { /* sin almacenamiento */ } };
const mem = new Map();
const idb = new Promise(ok => { try { const r = indexedDB.open('garua', 1); r.onupgradeneeded = () => r.result.createObjectStore('songs', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null); } catch (e) { ok(null); } });
const op = async (mode, f) => { const d = await idb; if (!d) throw new Error('db'); return new Promise((ok, no) => { const t = d.transaction('songs', mode), r = f(t.objectStore('songs')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); };
async function saveSong(s) { mem.set(s.id, s); try { await op('readwrite', o => o.put(s)); return true; } catch (e) { return false; } }
async function songs() { let l = []; try { l = await op('readonly', o => o.getAll()); } catch (e) { /* memoria */ } for (const s of l) if (!mem.has(s.id)) mem.set(s.id, s); return [...mem.values()].sort((a, b) => b.added - a.added); }

/* ---------- estado ---------- */
const DEMOS = demos(), player = new Player(), mic = new Mic(), stage = new Stage($('cv')), rain = new Stage($('rain'));
const score = new Score($('score'), t => { player.seek(t); });
let song = null, info = null, part = null, sheet = null, job = null, loopA = null, downloads = null, mineSet = null, micBad = false;
const seg = (id, get, set) => { const upd = () => $(id).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(get()) === b.dataset.v)); $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { set(b.dataset.v); upd(); } }); upd(); return upd; };
let toastT; const toast = (m, ms = 4200) => { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, ms); };
const say = m => $('msg').textContent = m;

/* ---------- inicio ---------- */
async function list() {
  const own = await songs(), ul = $('list'); ul.textContent = '';
  for (const s of [...own, ...DEMOS]) {
    const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), d = document.createElement('span'), t = document.createElement('em');
    n.textContent = s.title; d.textContent = s.kind === 'demo' ? `${s.by} · ejemplo` : s.kind === 'midi' ? 'MIDI' : 'Desde audio'; t.textContent = fmt(s.duration);
    b.append(n, d, t); b.onclick = () => open(s); li.append(b); ul.append(li);
  }
}
{ // la lluvia de la portada toca Para Elisa en silencio
  const s = DEMOS[0], i = A.analyze(s), p = A.makePart(s, i, 'piano', { level: 3 }); rain.set({ part: p, chords: [], key: i.key, bars: [] }); rain.names = false; rain.dur = s.duration; rain.t = 1;
}

/* ---------- abrir y preparar ---------- */
function open(s) {
  audio(); song = s; loopA = null; $('home').hidden = true; $('play').hidden = false;
  player.loop = null; player.rate = 1; $('speed').textContent = '100%'; loopUI();
  if (!song.opt) song.opt = {};
  $('title').textContent = s.title; $('t1').textContent = fmt(s.duration);
  rebuild(true); stage.size(); view();
  if (player.mode !== 'ver') listen();
}
function rebuild(load) {
  $('fix').hidden = !song.audio || song.engine === 'piano' || song.what === 'mix'; $('fixt').textContent = song.weak ? 'El oído preciso no pudo con esta canción. El motivo está en Ajustes.' : 'Estas notas son del oído simple, poco preciso.'; $('fixb').textContent = song.weak ? 'Reintentar' : 'Mejorar';
  info = A.analyze(song); let last = null; for (const c of info.chords) { c.same = !!last && !c.empty && last.root === c.root && last.q === c.q; last = c.empty ? null : c; }
  loadSound(prefs.inst).catch(() => toast('No pude cargar los sonidos. Revisá la conexión.'));
  if (!song.audio) for (const i of new Set(song.tracks.map(t => t.inst === 'other' ? 'piano' : t.inst))) loadSound(i).catch(() => {});
  part = A.makePart(song, info, prefs.inst, { level: +prefs.level, style: prefs.style, src: song.opt?.src?.[prefs.inst] ?? null });
  const off = A.barOffset(song), end = A.units(song.beats, song.duration), bars = [], clicks = [], beat = song.meter[1] === 8 ? 2 : 4;
  for (let u = off; u < end; u += song.bar) { bars.push(A.unitTime(song.beats, u)); for (let k = 0; k < song.bar; k += beat) clicks.push({ t: A.unitTime(song.beats, u + k), strong: !k }); }
  player.clicks = clicks; if (load) player.load(song, part); else { player.hits.clear(); player.setPart(part); }
  mineSet = player.hand === 'both' || part.inst !== 'piano' ? null : new Set(player.mine);
  if (player.playing) player.roll(); else player.sched = player.t; stage.set({ part, chords: info.chords, key: info.key, bars });
  $('sub').textContent = `${keyLabel(info.key, prefs.names !== 'abc')} · ${Math.round(info.bpm)} pulsos por minuto`;
  sheet = null; if (prefs.view === 'partitura') drawSheet();
  if (!part.notes.length) toast('No encontré notas para este instrumento. Probá con otra dificultad.');
}
function drawSheet() { if (!sheet) { sheet = A.buildSheet(song, info, part); score.set(sheet, part.inst, prefs.names !== 'abc'); } else score.lay(); }
function view() { const p = prefs.view === 'partitura'; $('score').hidden = !p; $('cv').style.visibility = p ? 'hidden' : ''; if (p) drawSheet(); }
new ResizeObserver(() => { if (prefs.view === 'partitura' && song) score.lay(); }).observe($('score'));

/* ---------- controles ---------- */
const uInst = seg('inst', () => prefs.inst, v => { const p = player.playing; if (p) pause(); prefs.inst = v; savePrefs(); if (song) rebuild(); });
seg('view', () => prefs.view, v => { prefs.view = v; savePrefs(); view(); });
player.mode = prefs.mode;
const uMode = seg('mode', () => player.mode, v => {
  Promise.resolve(player.setMode(v)).then(icon); prefs.mode = v; savePrefs(); icon();
  if (v !== 'ver') listen(); else if (mic.stream) { mic.close(); micUI(); } // con el micrófono abierto el iPhone baja el volumen
  if (v === 'tocar' && song?.audio) toast('Conviene usar auriculares, así el micrófono escucha tu instrumento y no la canción.');
});
const uLevel = seg('level', () => prefs.level, v => { prefs.level = +v; savePrefs(); rebuild(); });
seg('style', () => prefs.style, v => { prefs.style = v; savePrefs(); rebuild(); });
const uHand = seg('hand', () => player.hand, v => { player.hand = v === 'both' ? v : +v; rebuild(); });
const setNames = () => { stage.names = prefs.names !== 'no'; stage.latin = rain.latin = prefs.names !== 'abc'; };
seg('names', () => prefs.names, v => { prefs.names = v; savePrefs(); setNames(); rebuild(); }); setNames();
const uMeter = seg('meter', () => song ? song.meter.join('/') : '', v => { const [n, d] = v.split('/').map(Number); song.meter = [n, d]; song.bar = 16 * n / d; keep(); rebuild(); });
const keep = () => { if (song.kind !== 'demo') saveSong(song); };

const icon = () => { $('gop').setAttribute('d', player.playing ? 'M7 4h3.5v16H7zM13.5 4H17v16h-3.5z' : 'M7 4l13 8-13 8z'); $('go').setAttribute('aria-label', player.playing ? 'Pausar' : 'Reproducir'); };
const pause = () => { player.stop(); icon(); };
async function go() { if (!song) return; if (player.playing) return pause(); if (player.t <= player.lead() + .05) player.hits.clear(); $('go').classList.add('load'); const p = player.start(); await p; $('go').classList.remove('load'); icon(); }
$('go').onclick = go;
player.on.error = () => { icon(); toast('El teléfono frenó el audio. Tocá reproducir otra vez.'); };
player.on.hit = n => { stage.burst(n); navigator.vibrate?.(8); };
player.on.end = () => {
  icon(); if (player.mode === 'ver') return; const v = [...player.hits.values()], ok = v.filter(Boolean).length; if (!v.length) return;
  const pc = Math.round(ok / v.length * 100); $('eh').textContent = `${pc}% de las notas`; $('ep').textContent = `Acertaste ${ok} de ${v.length}. ${pc >= 85 ? 'Ya podés subir la velocidad o la dificultad.' : pc >= 50 ? 'Repetí por partes lo que más te cuesta y volvé a probar.' : 'Bajá la velocidad o usá “Que me espere” para ir nota por nota.'}`; $('end').showModal();
};
$('ex').onclick = () => $('end').close(); $('er').onclick = () => { $('end').close(); player.seek(player.lead()); player.hits.clear(); go(); };
$('speed').onclick = () => { const S = [1, .75, .5, .35, 1.25], i = (S.indexOf(player.rate) + 1) % S.length; player.setRate(S[i]); $('speed').textContent = Math.round(S[i] * 100) + '%'; };
function loopUI() {
  const l = player.loop; $('loop').textContent = l ? 'Quitar repetición' : loopA !== null ? 'Marcar el final' : 'Repetir'; $('loop').setAttribute('aria-pressed', !!l || loopA !== null); $('loopb').hidden = !l;
  if (l) { $('loopb').style.left = l[0] / song.duration * 100 + '%'; $('loopb').style.width = (l[1] - l[0]) / song.duration * 100 + '%'; }
}
$('loop').onclick = () => { // engancha al compás más cercano
  const snap = t => stage.bars.concat(song.duration).reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a, 0);
  if (player.loop) { player.loop = null; loopA = null; } else if (loopA === null) { loopA = Math.max(0, snap(player.t)); toast('Marqué el principio. Andá hasta donde termina la parte y tocá “Marcar el final”.'); }
  else { const b = snap(player.t); if (b <= loopA) return toast('El final tiene que estar después del principio.'); player.loop = [loopA, b]; loopA = null; player.seek(player.loop[0]); }
  loopUI();
};
let drag = false; $('pos').oninput = e => { drag = true; player.seek(e.target.value / 1000 * song.duration); }; $('pos').onchange = () => drag = false;
$('skip').onclick = () => player.skip();
$('back').onclick = () => { pause(); mic.close(); micUI(); $('play').hidden = true; $('home').hidden = false; song = null; list(); rain.size(); };
addEventListener('keydown', e => { if (!song || document.querySelector('dialog[open]') || e.target.matches('input,select')) return; if (e.code === 'Space') { e.preventDefault(); if (document.activeElement !== document.body) document.activeElement.blur(); go(); } if (e.key === 'ArrowLeft') player.seek(player.t - 3); if (e.key === 'ArrowRight') player.seek(player.t + 3); });
document.addEventListener('visibilitychange', () => { if (document.hidden && player.playing) pause(); });

/* ---------- tocar en pantalla y arrastrar ---------- */
const cv = $('cv'), pts = new Map(), xy = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const press = (e, k) => { stage.touch.set(e.pointerId, k.p); audio(); ping(part.inst, k.p, 0, .9, .8, .9); player.input([k.p], { touch: true }); };
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); const [x, y] = xy(e), k = stage.at(x, y); if (k) { press(e, k); pts.set(e.pointerId, { k }); } else if (y < stage.ground) pts.set(e.pointerId, { x, y, t: player.t, moved: false }); };
cv.onpointermove = e => {
  const s = pts.get(e.pointerId); if (!s) return; const [x, y] = xy(e);
  if (s.k) { const k = stage.at(x, y); if (k && k.p !== s.k.p) { s.k = k; press(e, k); } return; }
  const d = part.inst === 'piano' ? (y - s.y) / stage.ground : (s.x - x) / (stage.w - stage.hit); if (Math.abs(d) > .02) s.moved = true; if (s.moved) player.seek(s.t + d * stage.secs);
};
cv.onpointerup = cv.onpointercancel = e => { const s = pts.get(e.pointerId); pts.delete(e.pointerId); stage.touch.delete(e.pointerId); if (s && !s.k && !s.moved && e.type === 'pointerup') go(); };

/* ---------- micrófono ---------- */
const micUI = () => { const on = !!mic.stream; $('tune').setAttribute('aria-pressed', on); $('ear').hidden = !on; };
async function listen(ask) {
  if (mic.stream || micBad && !ask) return; try { await mic.open(); if (!song) mic.close(); }
  catch (e) { micBad = true; toast('No tengo acceso al micrófono. Tocá las notas en la pantalla, o abrí esta página en Safari y permití el micrófono.', 7000); } micUI();
}
$('tune').onclick = () => { if (mic.stream) { mic.close(); micUI(); } else listen(true); };
let ear = null, earT = 0;
function hear(now) {
  if (!mic.stream || !song) return; const pk = mic.read(); if (!pk) return;
  const g = player.playing && player.mode !== 'ver' ? player.gates[player.gi] : null;
  if (g && pk.length) { const ps = [...new Set(g.notes.map(n => n.p))], got = ps.filter(p => hears(pk, p, ps.length === 1)); if (got.length) player.input(got, { fresh: mic.fresh }); }
  if (now - earT < 90) return; earT = now; const n = guess(pk); if (n) { ear = n; $('earn').textContent = noteName(n.p, null, prefs.names !== 'abc'); $('needle').style.left = 50 + Math.max(-50, Math.min(50, n.cents)) + '%'; $('needle').classList.toggle('ok', Math.abs(n.cents) < 7); $('ear').setAttribute('aria-label', Math.abs(n.cents) < 7 ? 'Afinado' : n.cents < 0 ? 'Bajo de tono' : 'Alto de tono'); }
}

/* ---------- cuadro a cuadro ---------- */
let was = 0; const calm = matchMedia('(prefers-reduced-motion: reduce)');
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.05, (now - was) / 1000); was = now;
  if (!song) { if ($('home').scrollTop < 700) { if (!calm.matches) rain.t = (rain.t + dt * .8) % rain.dur; rain.draw(rain.t, dt, { preview: true, playing: !calm.matches }); } return; }
  hear(now); player.tick();
  const w = player.waiting ? player.gates[player.gi]?.notes : null;
  if (prefs.view === 'notas') stage.draw(player.heard, dt, { hits: player.hits, mine: mineSet, loop: player.loop, playing: player.playing && !player.waiting, wait: w }); else score.follow(player.heard, player.playing);
  if (w) { const k = w[0].t + '/' + w.length; if ($('wait').dataset.k !== k) { $('wait').dataset.k = k; $('waitn').textContent = 'Tocá ' + (w[0].chord && w.length > 3 ? 'el acorde' : [...new Set(w.map(n => noteName(n.p, info.key, prefs.names !== 'abc')))].join(' + ')); } }
  $('wait').hidden = !w; if (!drag) $('pos').value = Math.max(0, player.t / song.duration * 1000); $('t0').textContent = fmt(player.t);
}
requestAnimationFrame(frame);

/* ---------- traer canciones ---------- */
$('up').onclick = () => { audio(); $('file').click(); };
$('file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) bring(await f.arrayBuffer(), f.name, f.type); };
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', async e => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f && !job) bring(await f.arrayBuffer(), f.name, f.type); });
const busy = (p, d) => { $('bp').style.width = p * 100 + '%'; $('bd').textContent = d; };
const title = n => n.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Sin nombre';

seg('what', () => prefs.what, v => { prefs.what = v; savePrefs(); });
async function bring(ab, name, type) {
  say(''); const id = 's' + Date.now().toString(36);
  if (new DataView(ab).byteLength > 14 && String.fromCharCode(...new Uint8Array(ab, 0, 4)) === 'MThd') {
    try { const s = { id, title: title(name), kind: 'midi', added: Date.now(), ...readMidi(ab) }; await done(s); } catch (e) { say('No pude leer ese archivo MIDI.'); } return;
  }
  const s = await study(ab, prefs.what, say); if (s) await done({ id, title: title(name), kind: 'audio', added: Date.now(), audio: ab, audioType: type || 'audio/mpeg', ...s });
}
const FAIL = { formato: 'No pude abrir ese archivo. Probá con MP3, M4A o WAV.', larga: 'Esa pista dura más de 12 minutos. Recortala y probá de nuevo.', corta: 'Ese audio es demasiado corto.', silencio: 'No encontré notas en ese audio. ¿Se escucha bien la música?' };
async function render(buf, rate, sr) { const o = new OfflineAudioContext(1, Math.ceil(buf.duration / rate * sr), sr), n = o.createBufferSource(); n.buffer = buf; n.playbackRate.value = rate; n.connect(o.destination); n.start(); return (await o.startRendering()).getChannelData(0); }
// De un audio a notas con pulso y compás. Devuelve null si se canceló o falló.
async function study(ab, what, fail) {
  const me = job = { stop: null, off: false }; let wake = null; const tired = fell() >= 2; $('bt').textContent = 'Escuchando la canción'; busy(0, 'Abriendo el audio…'); $('busy').showModal(); navigator.wakeLock?.request('screen').then(w => job === me ? wake = w : w.release()).catch(() => {});
  try {
    let buf = await decode(ab).catch(() => { throw new Error('formato'); });
    if (me.off) return null; const dur = buf.duration; if (dur > 720) throw new Error('larga'); if (dur < 1) throw new Error('corta');
    const sr = what === 'piano' ? 44100 : 22050; let x = await render(buf, 1, sr), rate = 1; busy(0, 'Afinando el oído…'); await new Promise(r => setTimeout(r, 30));
    const { cents } = tuning(x, sr); if (Math.abs(cents) > 7) { rate = 2 ** (-cents / 1200); x = await render(buf, rate, sr); } // lleva la grabación a La = 440
    buf = null; if (me.off) return null; let t0 = performance.now(), notes = null, engine = 'simple', why = what !== 'piano' ? 'elegiste sin piano' : tired ? 'la página se cerró dos veces por falta de memoria' : '';
    const step = p => { const s = (performance.now() - t0) / 1000, left = s / p - s, u = left > 90 ? `${Math.round(left / 60)} minutos` : `${Math.ceil(left / 5) * 5} segundos`; busy(p, p < .03 ? 'Buscando notas…' : `Buscando notas: ${Math.round(p * 100)}%${left > 3 ? `, faltan unos ${u}` : ''}`); };
    if (what === 'piano' && !tired) {
      const phone = /iPhone|iPad|Android/.test(navigator.userAgent) || navigator.maxTouchPoints > 1, crew = phone ? 1 : Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) >> 1));
      try {
        fell(fell() + 1);
        const r = await hearPiano(x, baseUrl, me, crew, { load: p => { $('bt').textContent = 'Bajando el oído para piano'; busy(p, `Es una sola vez: ${Math.round(p * 52)} de 52 MB`); }, ready: () => { t0 = performance.now(); $('bt').textContent = 'Escuchando la canción'; busy(0, 'Buscando notas. Dejá esta página abierta…'); }, step });
        notes = r.notes; why = r.how; engine = 'piano';
      } catch (e) { if (me.off) return null; if (e.message === 'red') throw e; why = e.message; }
    }
    if (!notes) { $('bt').textContent = 'Escuchando la canción'; if (sr !== 22050) { const y = new Float32Array(x.length >> 1); for (let i = 0; i < y.length; i++) { const j = i * 2; y[i] = .5 * x[j] + .25 * ((x[j - 1] || 0) + (x[j + 1] || 0)); } x = y; } t0 = performance.now(); busy(0, 'Buscando notas…'); notes = await transcribe(x, me, step); }
    if (me.off) return null; if (rate !== 1) for (const n of notes) { n.t *= rate; n.d *= rate; } if (notes.length < 4) throw new Error('silencio');
    const sure = notes.filter(n => n.q >= .6), beats = A.findBeats(sure, dur), bar = A.findBar(sure, beats), shift = A.findShift(sure, beats, bar);
    return { tracks: [{ name: 'Audio', inst: engine === 'piano' ? 'piano' : 'mix', notes }], beats, bar, meter: [bar / 4, 4], shift, duration: dur, engine, why, what, took: Math.round((performance.now() - t0) / 1000), weak: what === 'piano' && engine !== 'piano' };
  } catch (e) {
    if (!me.off) fail(e.message === 'red' ? 'No pude bajar el oído para piano. Revisá la conexión y probá de nuevo.' : FAIL[e.message] || 'Algo falló al buscar las notas. Cerrá otras pestañas y probá de nuevo.'); return null;
  } finally { fell(tired ? 1 : 0); wake?.release().catch(() => {}); if (job === me) { job = null; $('busy').close(); } }
}
// Si el navegador cerró la página dos veces seguidas a mitad de camino (poca memoria), la próxima usa el oído liviano
function fell(n) { try { if (n === undefined) return +localStorage.getItem('garua-cayo') || 0; localStorage.setItem('garua-cayo', n); } catch (e) { return 0; } }
addEventListener('pagehide', () => { if (job) fell(0); });
async function again(what) { // vuelve a buscar las notas de una canción ya guardada
  $('set').close(); pause(); const old = song, s = await study(old.audio, what, toast); if (!s) return;
  Object.assign(old, s, { opt: {} }); await done(old);
}
$('rep').onclick = $('fixb').onclick = () => again('piano'); $('reb').onclick = () => again('mix');
async function done(s) { const ok = await saveSong(s); await list(); open(s); if (!ok) toast('Este navegador no me deja guardar: la canción va a estar solo hasta que cierres la página.', 7000); else if (s.engine === 'piano') toast('Listo: están todas las notas que encontré. Si es mucho para tocar, bajá la dificultad en Ajustes.', 6000); }
$('bx').onclick = () => { if (job) { job.off = true; job.stop?.(); job = null; } $('busy').close(); };
$('busy').oncancel = $('recd').oncancel = e => e.preventDefault();

async function transcribe(x, me, prog) {
  try {
    return await new Promise((ok, no) => { // primero en un hilo aparte, para que la pantalla no se trabe
      const w = new Worker(new URL('./worker.js', import.meta.url)); me.stop = () => { w.terminate(); no(new Error('off')); };
      w.onerror = e => { w.terminate(); no(new Error('worker')); };
      w.onmessage = ({ data }) => { if (data.progress) return prog(data.progress); w.terminate(); data.notes ? ok(data.notes) : no(new Error(data.error)); };
      w.postMessage({ audio: x, base: baseUrl });
    });
  } catch (e) {
    if (me.off) throw e; me.stop = null;
    for (const s of ['vendor/tf.js', 'js/transcribe.js']) if (!document.querySelector(`script[data-s="${s}"]`)) await new Promise((ok, no) => { const t = document.createElement('script'); t.src = baseUrl + s; t.dataset.s = s; t.onload = ok; t.onerror = no; document.head.append(t); });
    return self.Transcribe.run(x, baseUrl, p => { if (me.off) throw new Error('off'); prog(p); });
  }
}

/* ---------- grabar ---------- */
let rec = null;
$('rec').onclick = async () => {
  audio(); say(''); try { await mic.open(); } catch (e) { return say('No tengo acceso al micrófono. Abrí esta página en Safari (no dentro de otra app) y permitilo, o subí un archivo.'); }
  if (!window.MediaRecorder) { mic.close(); return say('Este navegador no permite grabar. Subí un archivo de audio.'); }
  const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t)), r = new MediaRecorder(mic.stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 160000 }), chunks = [], t0 = Date.now();
  rec = { r, keep: false }; r.ondataavailable = e => e.data.size && chunks.push(e.data);
  const iv = setInterval(() => { mic.read(); $('rl').style.width = Math.min(100, Math.sqrt(mic.level) * 180) + '%'; const s = (Date.now() - t0) / 1000; $('rt').textContent = fmt(s); if (s > 600) stopRec(true); }, 80);
  r.onstop = async () => { clearInterval(iv); mic.close(); $('recd').close(); const k = rec.keep; rec = null; if (k) { const b = new Blob(chunks, { type: r.mimeType }), d = new Date(); bring(await b.arrayBuffer(), `Grabación ${d.getDate()}-${d.getMonth() + 1} ${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`, r.mimeType); } };
  r.start(1000); $('rt').textContent = '0:00'; $('recd').showModal();
};
const stopRec = k => { if (rec && rec.r.state !== 'inactive') { rec.keep = k; rec.r.stop(); } };
$('rs').onclick = () => stopRec(true); $('rx').onclick = () => stopRec(false);

/* ---------- ajustes ---------- */
$('vs').value = prefs.vs; $('vp').value = prefs.vp; const vols = () => { player.vol = { song: $('vs').value / 100, part: $('vp').value / 100 }; prefs.vs = +$('vs').value; prefs.vp = +$('vp').value; player.setVol(); savePrefs(); }; $('vs').oninput = $('vp').oninput = vols; vols();
$('metro').onchange = e => player.metro = e.target.checked;
function pulse() { $('pulse').textContent = `Detecté ${Math.round(info.bpm)} pulsos por minuto. Si la partitura sale muy apretada o muy vacía, corregilo acá.`; }
$('opt').onclick = () => {
  $('fhand').hidden = prefs.inst !== 'piano'; $('fstyle').hidden = prefs.inst !== 'guitar'; $('own').hidden = song.kind === 'demo'; $('redo').hidden = !song.audio; $('which').textContent = `${song.engine === 'piano' ? 'Escuchada con el oído preciso.' : 'Escuchada con el oído simple, que se equivoca bastante.'}${song.why ? ` Detalle: ${song.why}${song.took ? `, ${song.took} s` : ''}.` : ''}`; $('exp').parentElement; $('nm').value = song.title; $('vsl').textContent = song.audio ? 'Volumen de la canción' : 'Volumen del acompañamiento';
  $('fsrc').hidden = song.tracks.length < 2; $('src').textContent = ''; $('src').append(new Option('Automática', '')); song.tracks.forEach((t, i) => $('src').append(new Option(`${t.name || 'Pista ' + (i + 1)} (${t.notes.length} notas)`, i))); $('src').value = song.opt?.src?.[prefs.inst] ?? '';
  uMeter(); uHand(); uLevel(); pulse(); $('set').showModal();
};
$('src').onchange = e => { (song.opt ||= {}).src = { ...song.opt.src, [prefs.inst]: e.target.value === '' ? null : +e.target.value }; keep(); rebuild(); };
const beat = f => { song.beats = A.retempo(song.beats, f); song.shift = f === 2 ? song.shift * 2 : Math.round(song.shift / 8) * 4; keep(); rebuild(); pulse(); };
$('half').onclick = () => info.bpm > 40 && beat(.5); $('dbl').onclick = () => info.bpm < 260 && beat(2);
$('shift').onclick = () => { song.shift = (song.shift + 4) % song.bar; keep(); rebuild(); };
$('nm').onchange = e => { const v = e.target.value.trim(); if (v) { song.title = v; $('title').textContent = v; keep(); } };
let sure = 0; $('del').onclick = async () => { if (!sure) { sure = setTimeout(() => { sure = 0; $('del').textContent = 'Borrar canción'; }, 3500); $('del').textContent = 'Tocá de nuevo para borrar'; return; } clearTimeout(sure); sure = 0; $('del').textContent = 'Borrar canción'; const id = song.id; mem.delete(id); try { await op('readwrite', o => o.delete(id)); } catch (e) { /* solo en memoria */ } $('set').close(); $('back').click(); };
async function give(ext, data) {
  const filename = `${song.title.replace(/[\\/:*?"<>|]+/g, ' ')} - ${INST[part.inst]}.${ext}`;
  try { if (downloads) await downloads.save({ filename, data: new Blob([data]) }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5e3); } } catch (e) { $('set').close(); toast('No se guardó el archivo.'); }
}
$('xmid').onclick = () => give('mid', writeMidi(part.notes, song.beats, `Garua v4 oido=${song.engine || 'primera version'} ${song.why || ''} ${song.took || 0}s nivel=${prefs.level}`));
$('xxml').onclick = () => give('musicxml', writeXml(song.title, A.buildSheet(song, info, part), part.inst, info.bpm));
if (window.claude?.use) window.claude.use('downloads').then(d => downloads = d).catch(() => {});

session('playback'); list();
if (new URLSearchParams(location.search).has('test')) window.G = { player, mic, stage, open, DEMOS, bring, get song() { return song; }, get part() { return part; }, get info() { return info; } };
