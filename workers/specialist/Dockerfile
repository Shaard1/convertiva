FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    libreoffice-impress calibre python3-fonttools python3-brotli python3-ezdxf \
    inkscape ghostscript ocrmypdf tesseract-ocr-eng fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
COPY convert.py /convert.py
USER 65534:65534
ENV HOME=/tmp QT_QPA_PLATFORM=offscreen
WORKDIR /tmp
ENTRYPOINT ["timeout", "120", "python3", "/convert.py"]
