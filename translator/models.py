# The translation models, at fixed revisions (Hugging Face), and the pairs
# they translate. All Marian NMT models, Apache-2.0:
#   Opus-MT (Language Technology Research Group, University of Helsinki)
#   HiTZ Center & IXA group (University of the Basque Country UPV/EHU)
MODELS = {
    ('es', 'en'): ('Helsinki-NLP/opus-mt-es-en', 'c96e2c5399ebfae4fc43d9669556b9afa74bb69d'),
    ('en', 'es'): ('Helsinki-NLP/opus-mt-en-es', '5bc4493d463cf000c1f0b50f8d56886a392ed4ab'),
    ('es', 'eu'): ('HiTZ/mt-hitz-es-eu', '87ea37bd573f5c268207d967b6357a057949c151'),
    ('eu', 'es'): ('HiTZ/mt-hitz-eu-es', '9a3819054a43d2b7c4b8a1f4ce62647722f622c7'),
}
MODELS_DIR = '/models'


def model_dir(pair):
    return f"{MODELS_DIR}/{pair[0]}-{pair[1]}"
