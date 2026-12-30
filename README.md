# Garúa
Convierte audio o MIDI en notas que caen, tablatura y partitura para piano, guitarra y bajo. Sin servidor ni compilación: es una carpeta estática que hay que servir por HTTPS para usar el micrófono.

- `js/transcribe.js` y `js/worker.js`: audio a notas (Basic Pitch)
- `js/arrange.js`: pulso, compás, manos, trastes, niveles, compases escritos
- `js/audio.js`: sonidos, reloj, micrófono y detector de notas
- `js/stage.js` y `js/score.js`: dibujo de notas y partitura
- `js/app.js`: pantallas y guardado

## Probarla en tu computadora
```bash
npx serve .
```

## Licencias de terceros
Basic Pitch (Spotify) y TensorFlow.js: Apache 2.0. VexFlow: MIT. Sonidos FluidR3 de Frank Wen: MIT. Los textos están en `licenses/`.
