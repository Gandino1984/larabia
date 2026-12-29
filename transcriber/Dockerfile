# La Rabia's own transcriber (see server.py). CPU only.
FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HF_HUB_DISABLE_TELEMETRY=1 HF_HOME=/tmp/hf
WORKDIR /app
# The models go into the image: no internet needed to transcribe. Before the
# rest, so that changing a version doesn't download their 2.3 GB again.
RUN pip install --no-cache-dir huggingface_hub==2.8.0
COPY models.py download_models.py ./
RUN python download_models.py && rm -rf /tmp/hf /models/*/.cache
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY worker.py server.py ./
ENV HF_HUB_OFFLINE=1
RUN useradd --system --no-create-home transcriber
USER transcriber
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4).status == 200 else 1)"
CMD ["python", "server.py"]
