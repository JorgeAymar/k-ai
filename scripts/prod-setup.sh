#!/usr/bin/env bash
# Instala/actualiza K-AI en el servidor. Idempotente: los secretos se generan una sola vez.
set -euo pipefail
cd "$(dirname "$0")/.."
C="docker compose -p k-ai -f infra/docker-compose.yml -f infra/docker-compose.prod.yml --env-file .env"
umask 077
rnd() { openssl rand -hex 24; }
# Contraseña de BD de un servicio: DB_PASSWORD_<S> (canónico), si no PW_<S> (heredado)
# Si falta, falla con un mensaje claro (nunca devuelve vacío: dejaría el rol de BD sin contraseña).
pw() {
  local n="DB_PASSWORD_$1" o="PW_$1" v
  v="${!n:-${!o:-}}"
  if [ -z "$v" ]; then echo "ERROR: falta $n (o $o) en .env; agrégala (openssl rand -hex 16) y vuelve a ejecutar." >&2; exit 1; fi
  printf '%s' "$v"
}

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
SMTP_HOST=${SMTP_HOST:-}
SMTP_PORT=${SMTP_PORT:-587}
SMTP_USER=${SMTP_USER:-}
SMTP_PASS=${SMTP_PASS:-}
SMTP_FROM="${SMTP_FROM:-${MAIL_FROM:-K-AI <no-reply@$(echo "$APP_URL" | sed -E 's#^https?://##; s#[:/].*##')>}}"
USDA_API_KEY=
ENV
  for s in AUTH PROFILE MEAL_LOG VISION NUTRITION; do echo "DB_PASSWORD_$s=$(openssl rand -hex 16)" >> .env; done
fi
grep -q '^APP_ENV=' .env || echo "APP_ENV=prod" >> .env   # dev | qa | prod
grep -q '^CRON_SECRET=' .env || echo "CRON_SECRET=$(openssl rand -hex 32)" >> .env
# Claves VAPID (notificaciones push): par P-256 en base64url, se generan una sola vez (si cambian, hay que reactivar las notificaciones).
if ! grep -q '^VAPID_PRIVATE_KEY=' .env; then
  vk=$(mktemp); openssl ecparam -name prime256v1 -genkey -noout -out "$vk" 2>/dev/null
  b64u() { base64 | tr '+/' '-_' | tr -d '=\n'; }
  {
    echo "VAPID_PUBLIC_KEY=$(openssl ec -in "$vk" -pubout -outform DER 2>/dev/null | tail -c 65 | b64u)"
    echo "VAPID_PRIVATE_KEY=$(openssl ec -in "$vk" -outform DER 2>/dev/null | tail -c +8 | head -c 32 | b64u)"
  } >> .env
  rm -f "$vk"
fi
# Secreto de SearXNG (búsqueda web del asistente): se genera una sola vez si la búsqueda está activa; nunca el valor por defecto.
if [ "${WEB_SEARCH_ENABLED:-}" = "true" ] || grep -q '^WEB_SEARCH_ENABLED=true' .env; then
  if ! grep -q '^SEARXNG_SECRET=' .env || grep -q '^SEARXNG_SECRET=\(change-me-searxng\)\?$' .env; then
    sed -i.bak '/^SEARXNG_SECRET=/d' .env && rm -f .env.bak
    echo "SEARXNG_SECRET=$(openssl rand -hex 32)" >> .env
  fi
fi
grep -q '^VAPID_SUBJECT=' .env || echo "VAPID_SUBJECT=mailto:${ADMIN_EMAIL:?define ADMIN_EMAIL}" >> .env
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

# Verifica antes de escribir nada que todas las contraseñas de BD existen (el exit dentro de $(...) no detendría el script).
for s in AUTH PROFILE MEAL_LOG VISION NUTRITION; do pw "$s" >/dev/null || exit 1; done

pem() { awk '{printf "%s\\n", $0}' "$1"; }
db() { echo "postgres://svc_$1:$2@postgres:5432/kai"; }
{
  echo "INTERNAL_JWT_PUBLIC_KEY=\"$(pem infra/keys/internal.pub)\""
  echo "REDIS_URL=redis://:${REDIS_PASSWORD}@redis:6379"
  echo "S3_ENDPOINT=http://s3:8333"; echo "S3_BUCKET=${S3_BUCKET}"
  echo "S3_ACCESS_KEY=${S3_ACCESS_KEY}"; echo "S3_SECRET_KEY=${S3_SECRET_KEY}"
  echo "OLLAMA_BASE_URL=${OLLAMA_BASE_URL:-${OLLAMA_URL:-http://ollama:11434}}"
  echo "OLLAMA_API_KEY=${OLLAMA_API_KEY:-}"
  echo "VISION_MODEL=${VISION_MODEL:-${OLLAMA_MODEL:-qwen2.5vl:7b}}"
  echo "OLLAMA_MODEL_FALLBACK=${OLLAMA_MODEL_FALLBACK:-}"
  echo "ALLOW_CLOUD_MODELS=${ALLOW_CLOUD_MODELS:-false}"
  echo "USDA_API_KEY=${USDA_API_KEY:-}"
  # Tope diario de fotos por usuario / administrador (por defecto 10 / 20).
  echo "MAX_PHOTOS_PER_DAY=${MAX_PHOTOS_PER_DAY:-10}"
  echo "MAX_PHOTOS_PER_DAY_ADMIN=${MAX_PHOTOS_PER_DAY_ADMIN:-20}"
  # Ajustes opcionales: solo se copian si están definidos en .env / .env.ollama (valores por defecto en .env.example).
  for v in USDA_API_URL USDA_TIMEOUT_MS OLLAMA_KEEP_ALIVE VISION_TIMEOUT_MS TEXT_TIMEOUT_MS TIPS_TIMEOUT_MS \
           MAX_IMAGE_MB MAX_ANALYSES_PER_USER MAX_BODY_MB DB_POOL_MAX S3_REGION TEXT_MODEL_LOCAL TIPS_MODEL CHAT_MODEL CHAT_TIMEOUT_MS CHAT_ENABLED CHAT_MODEL WEB_SEARCH_ENABLED WEB_SEARCH_URL WEB_SEARCH_TIMEOUT_MS WEB_SEARCH_MAX_PER_DAY WEB_SEARCH_MAX_PER_DAY_ADMIN SEARXNG_BASE_URL; do
    if [ -n "${!v:-}" ]; then echo "$v=${!v}"; fi
  done
  echo "DATABASE_URL_PROFILE=$(db profile "$(pw PROFILE)")"
  echo "DATABASE_URL_MEAL_LOG=$(db meal_log "$(pw MEAL_LOG)")"
  echo "DATABASE_URL_VISION=$(db vision "$(pw VISION)")"
  echo "DATABASE_URL_NUTRITION=$(db nutrition "$(pw NUTRITION)")"
} > .env.prod.svc
{
  echo "DATABASE_URL_AUTH=$(db auth "$(pw AUTH)")"
  echo "INTERNAL_JWT_PRIVATE_KEY=\"$(pem infra/keys/internal.key)\""
  echo "SVC_PROFILE_URL=http://profile-svc:4001"
  echo "SVC_MEAL_LOG_URL=http://meal-log-svc:4002"
  echo "SVC_VISION_URL=http://vision-svc:4003"
  echo "SVC_NUTRITION_URL=http://nutrition-svc:4004"
  echo "APP_ENV=${APP_ENV:-prod}"
  echo "ADMIN_EMAIL=${ADMIN_EMAIL}"; echo "APP_URL=${APP_URL}"
  echo "SMTP_HOST=${SMTP_HOST:-}"; echo "SMTP_PORT=${SMTP_PORT:-587}"; echo "SMTP_USER=${SMTP_USER:-}"; echo "SMTP_PASS=${SMTP_PASS:-}"
  # Alias heredados: se siguen pasando si existen (SMTP_URL funciona si no hay SMTP_HOST)
  echo "SMTP_URL=${SMTP_URL:-}"
  echo "SMTP_FROM=\"${SMTP_FROM:-${MAIL_FROM:-}}\""
  echo "CRON_SECRET=${CRON_SECRET}"
  echo "VAPID_PUBLIC_KEY=${VAPID_PUBLIC_KEY}"; echo "VAPID_PRIVATE_KEY=${VAPID_PRIVATE_KEY}"; echo "VAPID_SUBJECT=${VAPID_SUBJECT}"
  for v in DIGEST_HOUR EVENING_EMAIL_HOUR PUSH_MORNING_HOUR PUSH_EVENING_HOUR AUDIT_RETENTION_DAYS DB_POOL_MAX CHAT_ENABLED CHAT_HISTORY_ENABLED CHAT_HISTORY_RETENTION_DAYS CHAT_HISTORY_MAX_CONVERSATIONS MAX_CHAT_MESSAGES_PER_DAY MAX_CHAT_MESSAGES_PER_DAY_ADMIN; do
    if [ -n "${!v:-}" ]; then echo "$v=${!v}"; fi
  done
} > .env.prod.web
echo "DATABASE_ADMIN_URL=postgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/kai" > .env.prod.migrate

$C build migrate
$C up -d postgres redis s3
for i in $(seq 1 30); do $C exec -T postgres pg_isready -U "$POSTGRES_USER" -d kai >/dev/null 2>&1 && break; sleep 2; done
for s in auth profile meal_log vision nutrition; do
  v="$(pw $(echo $s | tr a-z A-Z))"
  $C exec -T postgres psql -qtA -U "$POSTGRES_USER" -d kai -c "ALTER ROLE svc_$s PASSWORD '$v'" >/dev/null
done
$C run --rm migrate
$C up -d --remove-orphans profile-svc meal-log-svc vision-svc nutrition-svc web cron
$C ps
