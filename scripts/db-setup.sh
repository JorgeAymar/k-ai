#!/usr/bin/env bash
# Pone contraseñas aleatorias a los roles de servicio, aplica migraciones y escribe las URLs.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
set -a; source .env; set +a
admin="postgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@127.0.0.1:${PG_DEV_PORT:-55432}/kai"
sed -i '' '/^DATABASE_/d' .env.services 2>/dev/null || true
for s in auth profile meal_log vision nutrition; do
  pw=$(openssl rand -hex 16)
  docker exec k-ai-postgres-1 psql -qtA -U "$POSTGRES_USER" -d kai -c "ALTER ROLE svc_$s PASSWORD '$pw'" >/dev/null
  echo "DATABASE_URL_$(echo $s | tr a-z A-Z)=postgres://svc_$s:$pw@127.0.0.1:${PG_DEV_PORT:-55432}/kai" >> .env.services
done
echo "DATABASE_ADMIN_URL=$admin" > packages/db/.env
(cd packages/db && DATABASE_ADMIN_URL="$admin" pnpm exec tsx src/migrate.ts)
echo "Base de datos lista."

# Variables de la app web (.env.local): BD de auth, clave PRIVADA para firmar el JWT interno y URLs de servicios.
{
  grep '^DATABASE_URL_AUTH=' .env.services
  echo "INTERNAL_JWT_PRIVATE_KEY=\"$(awk '{printf "%s\\n", $0}' infra/keys/internal.key)\""
  echo "SVC_PROFILE_URL=${SVC_PROFILE_URL:-http://127.0.0.1:4001}"
  echo "SVC_MEAL_LOG_URL=${SVC_MEAL_LOG_URL:-http://127.0.0.1:4002}"
  echo "SVC_VISION_URL=${SVC_VISION_URL:-http://127.0.0.1:4003}"
  echo "SVC_NUTRITION_URL=${SVC_NUTRITION_URL:-http://127.0.0.1:4004}"
  echo "ADMIN_EMAIL=${ADMIN_EMAIL:-}"
  echo "APP_ENV=${APP_ENV:-dev}"
  echo "APP_URL=${APP_URL:-http://localhost:3000}"
  echo "# Opcional: SMTP para enviar los enlaces de acceso por correo"
  echo "SMTP_HOST=${SMTP_HOST:-}"
  echo "SMTP_PORT=${SMTP_PORT:-}"
  echo "SMTP_USER=${SMTP_USER:-}"
  echo "SMTP_PASS=${SMTP_PASS:-}"
  echo "SMTP_FROM=\"${SMTP_FROM:-${MAIL_FROM:-K-AI <no-reply@localhost>}}\""
  # Alias heredado (solo si está definido): SMTP_URL
  if [ -n "${SMTP_URL:-}" ]; then echo "SMTP_URL=${SMTP_URL}"; fi
} > apps/web/.env.local
chmod 600 apps/web/.env.local
echo "apps/web/.env.local generado"
