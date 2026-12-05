#!/usr/bin/env bash
# Instala/actualiza K-AI en el servidor. Idempotente: los secretos se generan una sola vez.
set -euo pipefail
cd "$(dirname "$0")/.."
C="docker compose -p k-ai -f infra/docker-compose.yml -f infra/docker-compose.prod.yml --env-file .env"
umask 077
rnd() { openssl rand -hex 24; }

if [ ! -f .env ]; then
  cat > .env <<ENV
APP_ENV=${APP_ENV:-prod}
POSTGRES_USER=kai_admin
POSTGRES_PASSWORD=$(rnd)
REDIS_PASSWORD=$(rnd)
S3_ACCESS_KEY=kai_$(openssl rand -hex 6)
S3_SECRET_KEY=$(rnd)
S3_BUCKET=kai-photos
ADMIN_EMAIL=${ADMIN_EMAIL:?define ADMIN_EMAIL}
APP_URL=${APP_URL:?define APP_URL}
WEB_PORT=${WEB_PORT:-3311}
SMTP_URL=
MAIL_FROM="K-AI <no-reply@labshub.cc>"
USDA_API_KEY=
ENV
  for s in AUTH PROFILE MEAL_LOG VISION NUTRITION; do echo "PW_$s=$(openssl rand -hex 16)" >> .env; done
fi
grep -q '^APP_ENV=' .env || echo "APP_ENV=prod" >> .env   # dev | qa | prod
grep -q '^CRON_SECRET=' .env || echo "CRON_SECRET=$(openssl rand -hex 32)" >> .env
set -a; source .env; [ -f .env.ollama ] && source .env.ollama; set +a

# Claves ES256 del JWT interno y credenciales S3
mkdir -p infra/keys infra/s3
[ -f infra/keys/internal.key ] || {
  openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -out infra/keys/internal.key
  openssl ec -in infra/keys/internal.key -pubout -out infra/keys/internal.pub 2>/dev/null; }
cat > infra/s3/s3.json <<JSON
{ "identities": [ { "name": "kai", "credentials": [ { "accessKey": "${S3_ACCESS_KEY}", "secretKey": "${S3_SECRET_KEY}" } ], "actions": ["Admin", "Read", "Write", "List", "Tagging"] } ] }
JSON
chmod 644 infra/s3/s3.json   # lo lee el contenedor de SeaweedFS

pem() { awk '{printf "%s\\n", $0}' "$1"; }
db() { echo "postgres://svc_$1:$2@postgres:5432/kai"; }
{
  echo "INTERNAL_JWT_PUBLIC_KEY=\"$(pem infra/keys/internal.pub)\""
  echo "REDIS_URL=redis://:${REDIS_PASSWORD}@redis:6379"
  echo "S3_ENDPOINT=http://s3:8333"; echo "S3_BUCKET=${S3_BUCKET}"
  echo "S3_ACCESS_KEY=${S3_ACCESS_KEY}"; echo "S3_SECRET_KEY=${S3_SECRET_KEY}"
  echo "OLLAMA_URL=${OLLAMA_BASE_URL:-http://ollama:11434}"
  echo "OLLAMA_API_KEY=${OLLAMA_API_KEY:-}"
  echo "VISION_MODEL=${OLLAMA_MODEL:-qwen2.5vl:7b}"
  echo "OLLAMA_MODEL_FALLBACK=${OLLAMA_MODEL_FALLBACK:-}"
  echo "ALLOW_CLOUD_MODELS=${ALLOW_CLOUD_MODELS:-false}"
  echo "USDA_API_KEY=${USDA_API_KEY:-}"
  echo "DATABASE_URL_PROFILE=$(db profile "$PW_PROFILE")"
  echo "DATABASE_URL_MEAL_LOG=$(db meal_log "$PW_MEAL_LOG")"
  echo "DATABASE_URL_VISION=$(db vision "$PW_VISION")"
  echo "DATABASE_URL_NUTRITION=$(db nutrition "$PW_NUTRITION")"
} > .env.prod.svc
{
  echo "DATABASE_URL_AUTH=$(db auth "$PW_AUTH")"
  echo "INTERNAL_JWT_PRIVATE_KEY=\"$(pem infra/keys/internal.key)\""
  echo "SVC_PROFILE_URL=http://profile-svc:4001"
  echo "SVC_MEAL_LOG_URL=http://meal-log-svc:4002"
  echo "SVC_VISION_URL=http://vision-svc:4003"
  echo "SVC_NUTRITION_URL=http://nutrition-svc:4004"
  echo "APP_ENV=${APP_ENV:-prod}"
  echo "ADMIN_EMAIL=${ADMIN_EMAIL}"; echo "APP_URL=${APP_URL}"
  echo "SMTP_URL=${SMTP_URL}"; echo "MAIL_FROM=\"${MAIL_FROM}\""
  echo "CRON_SECRET=${CRON_SECRET}"
} > .env.prod.web
echo "DATABASE_ADMIN_URL=postgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/kai" > .env.prod.migrate

$C build migrate
$C up -d postgres redis s3
for i in $(seq 1 30); do $C exec -T postgres pg_isready -U "$POSTGRES_USER" -d kai >/dev/null 2>&1 && break; sleep 2; done
for s in auth profile meal_log vision nutrition; do
  v="PW_$(echo $s | tr a-z A-Z)"
  $C exec -T postgres psql -qtA -U "$POSTGRES_USER" -d kai -c "ALTER ROLE svc_$s PASSWORD '${!v}'" >/dev/null
done
$C run --rm migrate
# Contraseña inicial del admin (solo si aún no tiene una). La primera entrada pide además un código de 4 dígitos por correo.
$C run --rm -e ADMIN_EMAIL="$ADMIN_EMAIL" -e ADMIN_INITIAL_PASSWORD="${ADMIN_INITIAL_PASSWORD:-}" migrate ./node_modules/.bin/tsx src/seed-admin.ts
$C up -d --remove-orphans profile-svc meal-log-svc vision-svc nutrition-svc web cron
$C ps
