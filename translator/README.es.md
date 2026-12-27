# El traductor de La Rabia

Castellano ↔ inglés y castellano ↔ euskera (inglés ↔ euskera pasando por el castellano), en nuestro propio servidor. Lo llama el back-end (`back-end/controllers/translate/translate_api_controller.js`, `POST /translate`); lo usan los botones «Traducir…» del creador (`front-end/src/utils/machineTranslate.js`).

## Modelos

Modelos Marian NMT, Apache-2.0, en revisiones fijas (`models.py`), que se descargan al construir la imagen y quedan dentro de ella:

| Par | Modelo | De |
|---|---|---|
| es → en, en → es | `Helsinki-NLP/opus-mt-es-en`, `opus-mt-en-es` | Language Technology Research Group, Universidad de Helsinki (Opus-MT) |
| es → eu, eu → es | `HiTZ/mt-hitz-es-eu`, `mt-hitz-eu-es` | Centro HiTZ y grupo IXA, Universidad del País Vasco UPV/EHU |

**Mantén `transformers` en la 4.26.1** (`requirements.txt`): con versiones más nuevas no se carga el vocabulario compartido de HiTZ y los modelos repiten una palabra sin parar (parece que se cuelga). torch es la versión para CPU (2.0.1+cpu).

## API (interna, puerto 8000)

- `GET /health` → `{ ok, pairs, loaded }`
- `POST /translate { source, target, segments: ["un párrafo", …] }` → `{ translations, ms }` — como mucho 80 segmentos y 12.000 caracteres (el back-end admite 3.000 por petición). Cada segmento se divide en frases; búsqueda en haz de 4; cada salida mide como mucho el doble de su frase (un modelo que empieza a repetirse se para ahí). Una traducción cada vez.

No publica ningún puerto y el contenedor no está en la red del proxy. No escribe textos en los registros.

## Nombres que nunca se traducen

`TRANSLATOR_PROTECT` (por defecto `La Rabia|LA RABIA`): cada uno se cambia por un marcador que los modelos copian (`XQZ0`, `XQZ1`…) y se restaura al terminar; «La Rabia» salía como «Rabies». Un sufijo en euskera queda pegado (`La Rabia-k`). Solo el nombre con mayúsculas: «la rabia», la palabra, se traduce.

## Recursos

Dos hilos (`TRANSLATOR_THREADS`), `cpus: 2` y `mem_limit: 2500m` en `docker-compose.yml`. Unos 0,9 GB con los dos modelos precargados (es → en, es → eu), 1,6 GB con los cuatro. Un bloque de 436 palabras tarda ~19 s al inglés con dos núcleos. Imagen de ~2,2 GB.

## Construirlo y probarlo solo

```bash
docker build -t larabia-translator translator/
docker run --rm -p 127.0.0.1:8001:8000 larabia-translator
curl -s -X POST 127.0.0.1:8001/translate -H 'Content-Type: application/json' \
  -d '{"source":"es","target":"eu","segments":["Ayer murió la vecina del tercero."]}'
```
