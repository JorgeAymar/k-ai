# Contenido sugerido para `.env.example` (solo nombres, sin valores)

Pegar tal cual en `.env.example` (los comentarios son opcionales). No incluir `TEXT_MODEL`, `AUTH_SECRET`, `INTERNAL_JWT_PRIVATE_KEY_PATH`, `INTERNAL_JWT_PUBLIC_KEY_PATH` ni `ADMIN_INITIAL_PASSWORD`: ningún código las lee.

```
# Entorno: dev | qa | prod
APP_ENV=
ADMIN_EMAIL=
# Código de respaldo por persona (opcionales): BACKUP_CODE_ENABLED=true, BACKUP_CODE_TTL_MINUTES=15
BACKUP_CODE_ENABLED=
BACKUP_CODE_TTL_MINUTES=
APP_URL=
WEB_PORT=

# Postgres, Redis y S3
POSTGRES_USER=
POSTGRES_PASSWORD=
REDIS_PASSWORD=
DB_PASSWORD_AUTH=
DB_PASSWORD_PROFILE=
DB_PASSWORD_MEAL_LOG=
DB_PASSWORD_VISION=
DB_PASSWORD_NUTRITION=
S3_ENDPOINT=
S3_BUCKET=
S3_ACCESS_KEY=
S3_SECRET_KEY=
S3_REGION=

# Correo
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASS=
SMTP_FROM=

# Cron, correo diario y notificaciones push
CRON_SECRET=
DIGEST_HOUR=
EVENING_EMAIL_HOUR=
PUSH_MORNING_HOUR=
PUSH_EVENING_HOUR=
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=

# IA (Ollama)
OLLAMA_BASE_URL=
OLLAMA_API_KEY=
VISION_MODEL=
TEXT_MODEL_LOCAL=
TIPS_MODEL=
OLLAMA_MODEL_FALLBACK=
ALLOW_CLOUD_MODELS=
OLLAMA_KEEP_ALIVE=
VISION_TIMEOUT_MS=
TEXT_TIMEOUT_MS=
TIPS_TIMEOUT_MS=
MAX_IMAGE_MB=
MAX_ANALYSES_PER_USER=
# Tope diario de análisis de foto por usuario / administrador (día local; texto y voz sin tope). Por defecto 10 / 20
MAX_PHOTOS_PER_DAY=
MAX_PHOTOS_PER_DAY_ADMIN=
# Asistente nutricionista (APAGADO por defecto): CHAT_ENABLED=true lo enciende (web y vision-svc); WEB_SEARCH_ENABLED=true activa la búsqueda en internet (tope WEB_SEARCH_MAX_PER_DAY / _ADMIN, 10 / 30); tope diario de mensajes por usuario / administrador (por defecto 20 / 50); CHAT_TIMEOUT_MS en vision-svc (120000)
CHAT_ENABLED=
# Historial guardado del chat: HISTORY_ENABLED (true por defecto), RETENTION_DAYS (180; 0 = nunca borrar), MAX_CONVERSATIONS (100 por usuario)
CHAT_HISTORY_ENABLED=
CHAT_HISTORY_RETENTION_DAYS=
CHAT_HISTORY_MAX_CONVERSATIONS=
# Modelo del chat (vision-svc), texto y fotos; por defecto gemma4:31b-cloud (requiere ALLOW_CLOUD_MODELS=true); sin respaldo
# Se usa vía /v1/messages de OLLAMA_BASE_URL con el SDK de Anthropic (no se necesita ninguna variable ANTHROPIC_*).
CHAT_MODEL=
MAX_CHAT_MESSAGES_PER_DAY=
MAX_CHAT_MESSAGES_PER_DAY_ADMIN=
CHAT_TIMEOUT_MS=
WEB_SEARCH_ENABLED=
WEB_SEARCH_MAX_PER_DAY=
WEB_SEARCH_MAX_PER_DAY_ADMIN=

# Otros
USDA_API_KEY=
USDA_API_URL=
USDA_TIMEOUT_MS=
MAX_BODY_MB=
DB_POOL_MAX=
AUDIT_RETENTION_DAYS=
```

Las claves `INTERNAL_JWT_PRIVATE_KEY` e `INTERNAL_JWT_PUBLIC_KEY` las generan los scripts (`gen-keys.sh`, `prod-setup.sh`); no van en `.env`.
