# El transcriptor de La Rabia

El texto de los podcasts, en castellano, inglés y euskera, en nuestro propio servidor. Lo llama el back-end (`back-end/controllers/podcast/podcast_transcriber.js`), que lleva la cola (tabla `podcast_audios`).

## Modelos

Whisper medium en formato CTranslate2, en revisiones fijas (`models.py`); se descargan al compilar la imagen y quedan dentro. Los dos, MIT:

| Idioma | Modelo | De |
|---|---|---|
| es, en | `Systran/faster-whisper-medium` | OpenAI (Whisper), convertido por SYSTRAN |
| eu | `itzune/faster-whisper-medium-eu-cv22.0-int8` | entrenado en euskera con Common Voice por Xabier de Zuazo, convertido por Itzune |

El euskera necesita el suyo: el general falla tres de cada cuatro palabras. Se entrenó con frases, así que recibe trozos de 14 s como mucho cortados en los silencios; con trozos más largos se salta partes.

**No subas `onnxruntime` de la 1.22.1** (`requirements.txt`; es quien busca los silencios): las versiones posteriores envían datos de uso a Microsoft.

## Medido (2026-12-29, dos hilos, int8)

| Audio | Palabras mal | Tiempo |
|---|---|---|
| Castellano, voz clara | 1,6 % | 0,8 × su duración |
| Inglés, voz clara | 1,4 % | 0,7 × |
| Euskera, voces claras | 13 % (3 % de las letras) | 1,3 × |
| Euskera, un debate con ruido | 28 % (16 % de las letras) | 1,3 × |

El modo por lotes de faster-whisper es más rápido, pero se saltaba frases (5 % de las palabras en castellano): no se usa.

## API (interna, puerto 8000)

- `GET /health` → `{ ok, busy }`
- `POST /jobs { id, lang }` → 202; 404 si ese audio no está; 409 si está ocupado con otro. Lee él mismo `AUDIO_DIR/<id>.m4a` (la carpeta del back-end, solo lectura).
- `GET /jobs/<id>` → `{ state: running | done | error, progress }` y, al acabar, `segments: [{ start, end, text }]` y `seconds`.
- `DELETE /jobs/<id>` → parado y olvidado.

Uno cada vez, y solo recuerda el último: tras un reinicio responde 404 y el back-end vuelve a pedirlo. Cada uno va en un proceso propio, así que al acabar la memoria vuelve al servidor.

No publica ningún puerto y solo cuelga de `larabia_sealed`, una red sin salida: escucha lo que aún no está publicado. No escribe textos en los registros.

## Recursos

`cpus: 2`, `cpu_shares: 256` (la revista va primero) y `mem_limit: 3000m` en `docker-compose.yml`. Unos 30 MB mientras espera y 1,3–1,5 GB mientras trabaja. `TRANSCRIBER_THREADS` (2). Imagen de ~2,9 GB.

## Compilarlo y probarlo solo

```bash
docker build -t larabia-transcriber transcriber/
docker run --rm -p 127.0.0.1:8002:8000 -v "$PWD/back-end/uploads/paisaje/audio:/audio:ro" larabia-transcriber
curl -s -X POST 127.0.0.1:8002/jobs -H 'Content-Type: application/json' -d '{"id":"<id del audio>","lang":"es"}'
curl -s 127.0.0.1:8002/jobs/<id del audio>
```

Para el back-end en local: `TRANSCRIBER_URL=http://127.0.0.1:8002`. Sin el servicio todo lo demás funciona; las transcripciones esperan en la cola.
