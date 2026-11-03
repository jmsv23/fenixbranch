#!/usr/bin/env bash
set -euo pipefail
DOMAIN="${NEON_BASE_DOMAIN:-jmfenix.localhost}"
OUT="traefik/tls"
mkdir -p "$OUT"
if [[ -f "$OUT/cert.pem" ]]; then echo "cert exists"; exit 0; fi
openssl req -x509 -nodes -newkey rsa:2048 -days 3650 \
  -keyout "$OUT/key.pem" -out "$OUT/cert.pem" \
  -subj "/CN=*.$DOMAIN" -addext "subjectAltName=DNS:*.$DOMAIN,DNS:$DOMAIN"
echo "generated cert for *.$DOMAIN"
