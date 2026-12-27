# La Rabia's own translator (2026-12-27): Spanish ↔ English and Spanish ↔
# Basque on our own server — no outside service. English ↔ Basque goes
# through Spanish. Internal only (no port published): the back-end calls it
# (back-end/controllers/translate/translate_api_controller.js).
#
#   GET  /health     → { ok, pairs, loaded }
#   POST /translate  { source, target, segments: ["a paragraph", …] }
#                    → { translations: [...], ms }
#
# Each segment is a paragraph of plain text: it's split into sentences, and
# those are translated in small batches. One translation at a time (a lock):
# the server has other work to do.
#
# Names that must never be translated (the magazine's: «La Rabia» came out as
# «Rabies») are swapped for a token the models copy as it is (XQZ0, XQZ1…)
# and put back afterwards — a Basque suffix stays attached (XQZ0k → La
# Rabiak). Only the capitalised name: «la rabia», the word, is translated.
import json
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import torch
from transformers import MarianMTModel, MarianTokenizer

from models import MODELS, model_dir

torch.set_num_threads(int(os.environ.get('TRANSLATOR_THREADS', '2')))
LANGS = {'es', 'en', 'eu'}
MAX_SEGMENTS = 80
MAX_CHARS = 12000          # per request
MAX_SEGMENT_CHARS = 5000
BATCH = 8

PROTECTED = [t.strip() for t in os.environ.get('TRANSLATOR_PROTECT', 'La Rabia|LA RABIA').split('|') if t.strip()]
_PROTECT_RE = re.compile('|'.join(re.escape(t) for t in sorted(PROTECTED, key=len, reverse=True))) if PROTECTED else None


def protect(text):
    """→ (text with tokens, [the names in order])."""
    if not _PROTECT_RE:
        return text, []
    found = []

    def swap(m):
        found.append(m.group(0))
        return f'XQZ{len(found) - 1}'
    return _PROTECT_RE.sub(swap, text), found


def restore(text, found):
    for i, name in enumerate(found):
        text = re.sub(rf'XQZ{i}(?!\d)', name, text)
    return text


_models = {}
_load_lock = threading.Lock()
_work_lock = threading.Lock()


def model(pair):
    with _load_lock:
        if pair not in _models:
            path = model_dir(pair)
            _models[pair] = (MarianTokenizer.from_pretrained(path), MarianMTModel.from_pretrained(path).eval())
        return _models[pair]


# Sentence ends: . ! ? … and closing quotes, then a capital or an opening mark.
_SENT = re.compile(r'(?<=[.!?…»"”])\s+(?=[¿¡«"“(A-ZÁÉÍÓÚÑÜ0-9])')


def sentences(text):
    return [s.strip() for s in _SENT.split(text) if s.strip()]


def _direct(texts, pair):
    tok, m = model(pair)
    out = []
    for i in range(0, len(texts), BATCH):
        batch = texts[i:i + BATCH]
        enc = tok(batch, return_tensors='pt', padding=True, truncation=True, max_length=512)
        # Never longer than about twice the sentence: a model that starts
        # repeating itself stops there instead of running on.
        limit = min(512, int(enc['input_ids'].shape[1] * 2) + 16)
        with torch.no_grad():
            gen = m.generate(**enc, num_beams=4, max_length=limit)
        out += tok.batch_decode(gen, skip_special_tokens=True)
    return out


def translate_sentences(texts, source, target):
    if (source, target) in MODELS:
        return _direct(texts, (source, target))
    # English ↔ Basque: through Spanish.
    return _direct(_direct(texts, (source, 'es')), ('es', target))


def translate_segments(segments, source, target):
    if source == target:
        return list(segments)
    pieces, owners, names = [], [], []
    for n, seg in enumerate(segments):
        for s in sentences(seg):
            text, found = protect(s)
            pieces.append(text)
            owners.append(n)
            names.append(found)
    done = translate_sentences(pieces, source, target) if pieces else []
    out = [[] for _ in segments]
    for n, t, found in zip(owners, done, names):
        out[n].append(restore(t.strip(), found))
    return [' '.join(parts) for parts in out]


class Handler(BaseHTTPRequestHandler):
    server_version = 'LaRabiaTranslator/1'

    def _send(self, status, body):
        data = json.dumps(body, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, fmt, *args):  # quiet: no texts in the logs
        pass

    def do_GET(self):
        if self.path == '/health':
            return self._send(200, {'ok': True, 'pairs': [f'{a}-{b}' for a, b in MODELS], 'loaded': [f'{a}-{b}' for a, b in _models]})
        self._send(404, {'error': 'not found'})

    def do_POST(self):
        if self.path != '/translate':
            return self._send(404, {'error': 'not found'})
        try:
            length = int(self.headers.get('Content-Length') or 0)
            if length <= 0 or length > 200_000:
                return self._send(413, {'error': 'too_large'})
            body = json.loads(self.rfile.read(length).decode('utf-8'))
            source, target, segments = body.get('source'), body.get('target'), body.get('segments')
            if source not in LANGS or target not in LANGS:
                return self._send(400, {'error': 'bad_language'})
            if not isinstance(segments, list) or not segments or len(segments) > MAX_SEGMENTS \
                    or not all(isinstance(s, str) and len(s) <= MAX_SEGMENT_CHARS for s in segments) \
                    or sum(len(s) for s in segments) > MAX_CHARS:
                return self._send(400, {'error': 'bad_segments'})
            t0 = time.time()
            with _work_lock:
                result = translate_segments(segments, source, target)
            self._send(200, {'translations': result, 'ms': int((time.time() - t0) * 1000)})
        except json.JSONDecodeError:
            self._send(400, {'error': 'bad_json'})
        except Exception as err:  # noqa: BLE001 — the back-end gets a clean error
            print(f'translate error: {err.__class__.__name__}: {err}', flush=True)
            self._send(500, {'error': 'translate_failed'})


def preload():
    # The two the creator uses most (from the Spanish original), ready at once.
    for pair in (('es', 'en'), ('es', 'eu')):
        model(pair)
    print('models ready: ' + ', '.join(f'{a}-{b}' for a, b in _models), flush=True)


if __name__ == '__main__':
    threading.Thread(target=preload, daemon=True).start()
    port = int(os.environ.get('PORT', '8000'))
    print(f'translator listening on {port}', flush=True)
    ThreadingHTTPServer(('0.0.0.0', port), Handler).serve_forever()
