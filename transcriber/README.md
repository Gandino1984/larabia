# La Rabia's transcriber

The text of the podcasts, in Spanish, English and Basque, on our own server. Called by the back-end (`back-end/controllers/podcast/podcast_transcriber.js`), which keeps the queue (table `podcast_audios`).

## Models

Whisper medium in CTranslate2 format, at fixed revisions (`models.py`), downloaded while the image is built and baked into it. Both MIT:

| Language | Model | By |
|---|---|---|
| es, en | `Systran/faster-whisper-medium` | OpenAI (Whisper), converted by SYSTRAN |
| eu | `itzune/faster-whisper-medium-eu-cv22.0-int8` | taught Basque with Common Voice by Xabier de Zuazo, converted by Itzune |

Basque needs its own: the general one gets three of every four words wrong. It was taught with sentences, so it's given pieces of up to 14 s cut at the silences — with longer ones it skips parts.

**Keep `onnxruntime` at 1.22.1** (`requirements.txt`; it finds the silences): later versions send usage data to Microsoft.

## Measured (2026-12-29, two threads, int8)

| Audio | Words wrong | Time |
|---|---|---|
| Spanish, clear voice | 1.6 % | 0.8 × its length |
| English, clear voice | 1.4 % | 0.7 × |
| Basque, clear voices | 13 % (3 % of letters) | 1.3 × |
| Basque, a noisy debate | 28 % (16 % of letters) | 1.3 × |

faster-whisper's batched mode is quicker but skipped sentences (5 % of words in Spanish): it isn't used.

## API (internal, port 8000)

- `GET /health` → `{ ok, busy }`
- `POST /jobs { id, lang }` → 202; 404 if that audio isn't there; 409 if it's busy with another. It reads `AUDIO_DIR/<id>.m4a` itself (the back-end's folder, read-only).
- `GET /jobs/<id>` → `{ state: running | done | error, progress }`, and once done `segments: [{ start, end, text }]` and `seconds`.
- `DELETE /jobs/<id>` → stopped and forgotten.

One at a time, and only the last one is remembered: after a restart it answers 404 and the back-end asks again. Each one runs in a process of its own, so the memory goes back to the server when it ends.

No port is published and it hangs only from `larabia_sealed`, a network with no way out: it hears what isn't published yet. No text is logged.

## Resources

`cpus: 2`, `cpu_shares: 256` (the magazine goes first) and `mem_limit: 3000m` in `docker-compose.yml`. About 30 MB while it waits, 1.3–1.5 GB while it works. `TRANSCRIBER_THREADS` (2). Image ~2.9 GB.

## Build and try it alone

```bash
docker build -t larabia-transcriber transcriber/
docker run --rm -p 127.0.0.1:8002:8000 -v "$PWD/back-end/uploads/paisaje/audio:/audio:ro" larabia-transcriber
curl -s -X POST 127.0.0.1:8002/jobs -H 'Content-Type: application/json' -d '{"id":"<audio id>","lang":"es"}'
curl -s 127.0.0.1:8002/jobs/<audio id>
```

For the back-end in local: `TRANSCRIBER_URL=http://127.0.0.1:8002`. Without the service everything else works; the transcripts wait in the queue.
