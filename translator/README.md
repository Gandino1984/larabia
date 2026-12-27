# La Rabia's translator

Spanish ↔ English and Spanish ↔ Basque (English ↔ Basque through Spanish), on our own server. Called by the back-end (`back-end/controllers/translate/translate_api_controller.js`, `POST /translate`); the creator's «Traducir…» buttons use it (`front-end/src/utils/machineTranslate.js`).

## Models

Marian NMT models, Apache-2.0, at fixed revisions (`models.py`), downloaded while the image is built and baked into it:

| Pair | Model | By |
|---|---|---|
| es → en, en → es | `Helsinki-NLP/opus-mt-es-en`, `opus-mt-en-es` | Language Technology Research Group, University of Helsinki (Opus-MT) |
| es → eu, eu → es | `HiTZ/mt-hitz-es-eu`, `mt-hitz-eu-es` | HiTZ Center & IXA group, University of the Basque Country UPV/EHU |

**Keep `transformers` at 4.26.1** (`requirements.txt`): with newer versions HiTZ's shared vocabulary isn't loaded and the models repeat one word forever (it looks like a hang). torch is the CPU build (2.0.1+cpu).

## API (internal, port 8000)

- `GET /health` → `{ ok, pairs, loaded }`
- `POST /translate { source, target, segments: ["a paragraph", …] }` → `{ translations, ms }` — at most 80 segments, 12,000 characters (the back-end allows 3,000 a request). Each segment is split into sentences; beam search 4; each output at most about twice its sentence (a model that starts repeating stops there). One translation at a time.

No port is published and the container isn't on the proxy network. No text is logged.

## Names never translated

`TRANSLATOR_PROTECT` (default `La Rabia|LA RABIA`): each is swapped for a token the models copy (`XQZ0`, `XQZ1`…) and put back after translating — «La Rabia» used to come out as «Rabies». A Basque suffix stays attached (`La Rabia-k`). Only the capitalised name: «la rabia», the word, is translated.

## Resources

Two threads (`TRANSLATOR_THREADS`), `cpus: 2` and `mem_limit: 2500m` in `docker-compose.yml`. About 0.9 GB with the two models preloaded (es → en, es → eu), 1.6 GB with all four. A 436-word paragraph block takes ~19 s to English on two cores. Image ~2.2 GB.

## Build and try it alone

```bash
docker build -t larabia-translator translator/
docker run --rm -p 127.0.0.1:8001:8000 larabia-translator
curl -s -X POST 127.0.0.1:8001/translate -H 'Content-Type: application/json' \
  -d '{"source":"es","target":"eu","segments":["Ayer murió la vecina del tercero."]}'
```
