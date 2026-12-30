# Garúa
Convierte audio o MIDI en notas que caen, tablatura y partitura para piano, guitarra y bajo. Sin servidor ni compilación: es una carpeta estática que hay que servir por HTTPS para usar el micrófono.

- `js/listen.js`, `js/ear.js`, `js/ear-worker.js`, `js/fft.js`: canciones con piano, solo o con banda, a notas (red Transkun en ONNX, con corrección de afinación)
- `js/transcribe.js` y `js/worker.js`: otros instrumentos a notas (Basic Pitch), y plan B del piano
- `js/arrange.js`: pulso, compás, manos, trastes, niveles, compases escritos
- `js/audio.js`: sonidos, reloj, micrófono y detector de notas
- `js/stage.js` y `js/score.js`: dibujo de notas y partitura
- `js/app.js`: pantallas y guardado

## Probarla en tu computadora
```bash
npx serve .
```

## Licencias de terceros
Transkun (Yujia Yan): MIT; los pesos en `model/piano/` son los de la versión 2.0.1 convertidos a ONNX en media precisión y divididos en tres partes. ONNX Runtime Web (Microsoft): MIT. Basic Pitch (Spotify) y TensorFlow.js: Apache 2.0. VexFlow: MIT. Sonidos FluidR3 de Frank Wen: MIT. Los textos están en `licenses/`.
