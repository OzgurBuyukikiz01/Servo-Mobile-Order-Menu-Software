# Asistan servisi (isteğe bağlı). Yalnız 127.0.0.1'de dinler; compose onu sunucunun ağına koyar.
FROM python:3.10.22-slim-bookworm
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY servis.py talimat.txt ./
USER nobody
CMD ["python", "servis.py"]
