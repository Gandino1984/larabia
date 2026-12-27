# La Rabia's own translator (see server.py). CPU only.
FROM python:3.10.16-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HF_HUB_DISABLE_TELEMETRY=1 HF_HOME=/tmp/hf
WORKDIR /app
COPY requirements.txt .
# torch: the CPU build (+cpu — never the huge CUDA one); its own dependencies
# come from PyPI.
RUN pip install --no-cache-dir torch==2.0.1+cpu --index-url https://download.pytorch.org/whl/cpu --extra-index-url https://pypi.org/simple \
 && pip install --no-cache-dir -r requirements.txt
COPY models.py download_models.py ./
# The models go into the image: no internet needed to translate.
RUN python download_models.py && rm -rf /root/.cache/huggingface
COPY server.py .
ENV HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1
RUN useradd --system --no-create-home translator
USER translator
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4).status == 200 else 1)"
CMD ["python", "server.py"]
