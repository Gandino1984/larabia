# The transcription models (CTranslate2 format), at fixed revisions of Hugging
# Face, and how each language is read. Both MIT:
#   Systran/faster-whisper-medium — OpenAI's Whisper medium. Spanish, English.
#   itzune/faster-whisper-medium-eu-cv22.0-int8 — the same model taught Basque
#     with Common Voice (Xabier de Zuazo; converted by Itzune). The general
#     one is useless in Basque (3 of every 4 words wrong).
MODELS = {
    'general': ('Systran/faster-whisper-medium', '08e178d48790749d25932bbc082711ddcfdfbc4f'),
    'basque': ('itzune/faster-whisper-medium-eu-cv22.0-int8', '22bd42ddb10dd38c8a196a21e0d3beb8a187fa3d'),
}
MODELS_DIR = '/models'

# language → (its model, in short pieces?). The Basque one was taught with
# sentences: given half a minute at once it skips parts of it.
LANGS = {
    'es': ('general', False),
    'en': ('general', False),
    'eu': ('basque', True),
}


def model_dir(name):
    return f'{MODELS_DIR}/{name}'
