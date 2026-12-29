# Run once while the image is built: the models are baked into it, so the
# service never needs the internet (nor Hugging Face) to transcribe.
from huggingface_hub import snapshot_download
from models import MODELS, model_dir

for name, (repo, revision) in MODELS.items():
    print(f'{name}: {repo}@{revision[:8]}', flush=True)
    snapshot_download(repo, revision=revision, local_dir=model_dir(name),
                      allow_patterns=['config.json', 'model.bin', 'tokenizer.json', 'vocabulary.*', 'preprocessor_config.json'])
