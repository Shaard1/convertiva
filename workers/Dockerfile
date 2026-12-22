FROM golang:1.25-trixie AS compiler
WORKDIR /src
COPY media-go/ .
RUN go test ./... && CGO_ENABLED=0 go build -o /worker ./cmd/worker

FROM node:24-trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libreoffice-writer fonts-dejavu-core ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=compiler /worker /usr/local/bin/media-worker
COPY office.mjs images.mjs check-runtime.mjs /opt/
USER node
WORKDIR /opt
ENV HOME=/tmp
CMD ["media-worker"]
