import { init, look, read } from './ear.js';
onmessage = async ({ data: m }) => {
  try {
    if (m.init) { await init(m.init); postMessage({ ready: 1 }); }
    else if (m.seg) { await look(m.seg); postMessage({ seen: m.k }); }
    else postMessage({ items: await read(m.start), k: m.k });
  } catch (e) { postMessage({ error: String(e && e.message || e) }); }
};
