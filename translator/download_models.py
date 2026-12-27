# Run once while the image is built: the models are baked into it, so the
# service never needs the internet (nor Hugging Face) to translate.
from transformers import MarianMTModel, MarianTokenizer
from models import MODELS, model_dir

for pair, (name, revision) in MODELS.items():
    print(f"{pair[0]}→{pair[1]}: {name}@{revision[:8]}", flush=True)
    MarianTokenizer.from_pretrained(name, revision=revision).save_pretrained(model_dir(pair))
    MarianMTModel.from_pretrained(name, revision=revision).save_pretrained(model_dir(pair))
