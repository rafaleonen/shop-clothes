# tern não publica imagem oficial: compila o binário e copia para uma imagem mínima.
FROM golang:alpine AS build
ENV CGO_ENABLED=0
RUN go install github.com/jackc/tern/v2@latest

FROM alpine:3
COPY --from=build /go/bin/tern /usr/local/bin/tern
ENTRYPOINT ["tern"]
