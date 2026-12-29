# La Rabia's own transcriber (2026-12-29): the text of the podcasts, in
# Spanish, English and Basque, on our own server — no outside service. Internal
# only (no port published): the back-end asks it
# (back-end/controllers/podcast/podcast_transcriber.js).
#
#   GET    /health     → { ok, busy }
#   POST   /jobs       { id, lang }  → 202, or 409 if it's busy with another
#   GET    /jobs/<id>  → { state: running | done | error, progress, … }
#                        done: { segments: [{ start, end, text }], seconds }
#   DELETE /jobs/<id>  → stopped and forgotten
#
# The audio is read from the back-end's folder (AUDIO_DIR, read-only) by its
# id. One at a time; the queue is the back-end's. Only the last job is
# remembered: after a restart it answers 404 and the back-end asks again.
import json
import multiprocessing
import os
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from models import LANGS
import worker

AUDIO_DIR = os.environ.get('AUDIO_DIR', '/audio')
ID = re.compile(r'^[A-Za-z0-9_-]{8,32}$')
spawn = multiprocessing.get_context('spawn')


class Job:
    def __init__(self, id, lang, path):
        self.id, self.lang = id, lang
        self.state, self.progress, self.segments = 'running', 0, []
        self.error = self.seconds = None
        self.pipe, theirs = spawn.Pipe(duplex=False)
        self.process = spawn.Process(target=worker.run, args=(path, lang, theirs), daemon=True)
        self.process.start()
        theirs.close()
        threading.Thread(target=self.listen, daemon=True).start()

    def listen(self):
        try:
            while True:
                kind, value = self.pipe.recv()
                if kind == 'segment':
                    self.segments.append(value)
                elif kind == 'progress':
                    self.progress = round(value, 1)
                elif kind == 'error':
                    self.error, self.state = value, 'error'
                elif kind == 'done':
                    self.seconds, self.progress, self.state = value, 100, 'done'
        except EOFError:
            pass
        self.process.join()
        if self.state == 'running':  # killed (out of memory, cancelled)
            self.error, self.state = f'stopped ({self.process.exitcode})', 'error'
        print(f'{self.id} {self.lang}: {self.state} {self.error or ""} {self.seconds or ""}', flush=True)

    def stop(self):
        if self.process.is_alive():
            self.process.kill()

    def describe(self):
        out = {'state': self.state, 'lang': self.lang, 'progress': self.progress}
        if self.state == 'done':
            out |= {'segments': self.segments, 'seconds': self.seconds}
        if self.state == 'error':
            out['error'] = self.error
        return out


current = None
lock = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    server_version = 'LaRabiaTranscriber/1'

    def _send(self, status, body):
        data = json.dumps(body, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, fmt, *args):  # quiet: no texts in the logs
        pass

    def _job(self):
        id = self.path.removeprefix('/jobs/')
        return current if current and current.id == id else None

    def do_GET(self):
        if self.path == '/health':
            return self._send(200, {'ok': True, 'busy': bool(current and current.state == 'running')})
        with lock:
            job = self._job()
            return self._send(200, job.describe()) if job else self._send(404, {'error': 'not found'})

    def do_DELETE(self):
        global current
        with lock:
            job = self._job()
            if not job:
                return self._send(404, {'error': 'not found'})
            job.stop()
            current = None
        self._send(200, {'ok': True})

    def do_POST(self):
        global current
        if self.path != '/jobs':
            return self._send(404, {'error': 'not found'})
        try:
            length = int(self.headers.get('Content-Length') or 0)
            body = json.loads(self.rfile.read(length).decode('utf-8')) if 0 < length < 10_000 else {}
        except (ValueError, UnicodeDecodeError):
            return self._send(400, {'error': 'bad_json'})
        id, lang = body.get('id'), body.get('lang')
        if not isinstance(id, str) or not ID.match(id) or lang not in LANGS:
            return self._send(400, {'error': 'bad_request'})
        path = os.path.join(AUDIO_DIR, f'{id}.m4a')
        if not os.path.isfile(path):
            return self._send(404, {'error': 'no_audio'})
        with lock:
            if current and current.state == 'running':
                if current.id == id and current.lang == lang:
                    return self._send(202, current.describe())
                if current.id != id:
                    return self._send(409, {'error': 'busy'})
                current.stop()  # the same audio, in another language
            current = Job(id, lang, path)
            self._send(202, current.describe())


if __name__ == '__main__':
    port = int(os.environ.get('PORT', '8000'))
    print(f'transcriber listening on {port}', flush=True)
    ThreadingHTTPServer(('0.0.0.0', port), Handler).serve_forever()
