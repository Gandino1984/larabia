# One transcription, in a process of its own (server.py starts it): when it
# ends — or is cancelled — the 1.6 GB of the model go back to the server.
import os
import time

RATE = 16000
THREADS = int(os.environ.get('TRANSCRIBER_THREADS', '2'))

# Basque: pieces cut at the silences, at most this long.
PIECE_SECONDS = 14
JOIN_GAP = 1.5
# Silences are looked for in stretches of ten minutes (memory).
STRETCH = 600 * RATE


def load_audio(path):
    """The whole audio, mono at 16 kHz, in 16 bits (115 MB an hour)."""
    import av
    import numpy as np
    chunks = []
    with av.open(path, metadata_errors='ignore') as container:
        resampler = av.AudioResampler(format='s16', layout='mono', rate=RATE)
        for frame in container.decode(audio=0):
            chunks += [f.to_ndarray().reshape(-1) for f in resampler.resample(frame)]
        chunks += [f.to_ndarray().reshape(-1) for f in resampler.resample(None)]
    return np.concatenate(chunks) if chunks else np.zeros(0, dtype=np.int16)


def floats(audio):
    import numpy as np
    return audio.astype(np.float32) / 32768.0


def pieces(audio):
    """Where someone speaks, in pieces of up to PIECE_SECONDS: [(from, to)]."""
    from faster_whisper.vad import VadOptions, get_speech_timestamps
    options = VadOptions(min_silence_duration_ms=250, max_speech_duration_s=PIECE_SECONDS, speech_pad_ms=200)
    out = []
    for offset in range(0, len(audio), STRETCH):
        for part in get_speech_timestamps(floats(audio[offset:offset + STRETCH]), options):
            start, end = part['start'] + offset, part['end'] + offset
            if out and end - out[-1][0] <= PIECE_SECONDS * RATE and start - out[-1][1] < JOIN_GAP * RATE:
                out[-1][1] = end
            else:
                out.append([start, end])
    return out


def transcribe(path, lang, tell):
    """tell('progress', %) and tell('segment', {start, end, text}) as it goes."""
    from faster_whisper import WhisperModel
    from models import LANGS, model_dir
    name, short = LANGS[lang]
    audio = load_audio(path)
    total = len(audio) / RATE
    if total < 0.5:
        return
    model = WhisperModel(model_dir(name), device='cpu', compute_type='int8', cpu_threads=THREADS, local_files_only=True)

    def say(start, end, text):
        text = text.strip()
        if text:
            tell('segment', {'start': round(start, 2), 'end': round(end, 2), 'text': text})
        tell('progress', min(99, 100 * end / total))

    if short:
        for start, end in pieces(audio):
            seconds = (end - start) / RATE
            found, _ = model.transcribe(
                floats(audio[start:end]), language=lang, beam_size=1, temperature=0,
                condition_on_previous_text=False, without_timestamps=True,
                # Nobody says more than this: a model that starts repeating
                # itself stops here.
                max_new_tokens=int(20 + 14 * seconds))
            say(start / RATE, end / RATE, ' '.join(s.text.strip() for s in found))
        return
    # The silences are skipped (Whisper invents words in them), and what it
    # said before isn't given back to it (it may go round and round).
    found, _ = model.transcribe(
        floats(audio), language=lang, beam_size=1, temperature=[0, 0.4],
        condition_on_previous_text=False, vad_filter=True,
        vad_parameters={'min_silence_duration_ms': 1000})
    for s in found:
        say(s.start, s.end, s.text)


def run(path, lang, pipe):
    """The process's entry: everything it tells goes through the pipe."""
    try:
        os.nice(10)  # the magazine goes first
    except OSError:
        pass
    t0 = time.time()
    try:
        transcribe(path, lang, lambda kind, value: pipe.send((kind, value)))
        pipe.send(('done', round(time.time() - t0)))
    except Exception as err:  # noqa: BLE001 — told, never lost
        pipe.send(('error', f'{err.__class__.__name__}: {err}'[:300]))
    finally:
        pipe.close()
