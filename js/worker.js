importScripts('../vendor/tf.js', './transcribe.js');
onmessage = async ({ data }) => {
  try {
    const notes = await Transcribe.run(data.audio, data.base, p => postMessage({ progress: p }));
    postMessage({ notes });
  } catch (e) { postMessage({ error: String(e && e.message || e) }); }
};
