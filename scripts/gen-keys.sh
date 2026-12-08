#!/usr/bin/env bash
# Genera el par de claves ES256 para el JWT interno (web firma, servicios verifican).
set -euo pipefail
dir="$(cd "$(dirname "$0")/.." && pwd)/infra/keys"
mkdir -p "$dir"
openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -out "$dir/internal.key"
openssl ec -in "$dir/internal.key" -pubout -out "$dir/internal.pub" 2>/dev/null
chmod 600 "$dir/internal.key"
echo "Claves en $dir"

# Genera .env.services (solo clave PÚBLICA: los servicios no pueden firmar tokens).
root="$(cd "$(dirname "$0")/.." && pwd)"
set -a; source "$root/.env"; set +a
{
  echo "INTERNAL_JWT_PUBLIC_KEY=\"$(awk '{printf "%s\\n", $0}' "$dir/internal.pub")\""
  echo "REDIS_URL=redis://:${REDIS_PASSWORD}@127.0.0.1:${REDIS_DEV_PORT:-56379}"
  echo "OLLAMA_BASE_URL=${OLLAMA_BASE_URL:-${OLLAMA_URL:-}}"
  echo "VISION_MODEL=${VISION_MODEL:-${OLLAMA_MODEL:-}}"
} > "$root/.env.services"
chmod 600 "$root/.env.services"
echo ".env.services generado"

# Credenciales de SeaweedFS S3 (una sola identidad con acceso al bucket de fotos).
cat > "$root/infra/s3/s3.json" <<JSON
{ "identities": [ { "name": "kai", "credentials": [ { "accessKey": "${S3_ACCESS_KEY}", "secretKey": "${S3_SECRET_KEY}" } ], "actions": ["Admin", "Read", "Write", "List", "Tagging"] } ] }
JSON
chmod 600 "$root/infra/s3/s3.json"
{
  echo "S3_ENDPOINT=${S3_ENDPOINT}"; echo "S3_BUCKET=${S3_BUCKET}"
  echo "S3_ACCESS_KEY=${S3_ACCESS_KEY}"; echo "S3_SECRET_KEY=${S3_SECRET_KEY}"
} >> "$root/.env.services"
