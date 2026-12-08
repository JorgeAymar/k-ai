# Operación

## Desarrollo local

Requisitos: Node 22, pnpm 10 (`packageManager: pnpm@10.13.1`), Docker y Ollama (local o una URL remota).

```bash
cp .env.example .env          # completa todos los valores (ver abajo)
./scripts/gen-keys.sh         # par de claves ES256, .env.services, infra/s3/s3.json
pnpm install
pnpm infra:up                 # Postgres 127.0.0.1:55432, Redis 127.0.0.1:56379, S3 127.0.0.1:8333
./scripts/db-setup.sh         # contraseñas aleatorias de roles de servicio, migraciones, apps/web/.env.local
ollama pull qwen2.5vl:7b      # o apunta OLLAMA_BASE_URL a un Ollama remoto
pnpm dev                      # turbo: web :3000 (next dev -H 0.0.0.0), servicios :4001-4004 (tsx watch)
```

Qué hacen los scripts:

- **`scripts/gen-keys.sh`**:
  - escribe `infra/keys/internal.key` (privada, PKCS#8, modo 600) e `internal.pub`;
  - escribe `.env.services` con `INTERNAL_JWT_PUBLIC_KEY`, `REDIS_URL`, `OLLAMA_URL`, `VISION_MODEL` y los valores `S3_*`;
  - escribe `infra/s3/s3.json`, la única identidad de SeaweedFS.
- **`scripts/db-setup.sh`**:
  - asigna una contraseña aleatoria a cada rol `svc_*` (`docker exec k-ai-postgres-1 psql ...`) y agrega `DATABASE_URL_*` a `.env.services`;
  - escribe `packages/db/.env` (`DATABASE_ADMIN_URL`) y ejecuta las migraciones;
  - escribe `apps/web/.env.local`: `DATABASE_URL_AUTH`, `INTERNAL_JWT_PRIVATE_KEY`, `SVC_*_URL`, `ADMIN_EMAIL`, `APP_URL=http://localhost:3000`, `SMTP_URL`, `MAIL_FROM`.
  - Usa `sed -i ''`, que es la forma de macOS.
- **Los servicios** cargan `../../.env.services` mediante `tsx --env-file`.

### Inicio de sesión del administrador en desarrollo

Inicia sesión con la dirección `ADMIN_EMAIL`. El administrador no necesita estar en la lista de personas autorizadas. Sin SMTP y con `APP_ENV=dev`, el código aparece en pantalla.

### Verificaciones

```bash
pnpm typecheck                         # todos los paquetes (turbo)
cd apps/web && npx tsc --noEmit -p .   # app web
pnpm test                              # vitest (auth de service-kit, alimentos de nutrition, parseo de ollama en vision)
./scripts/verify.sh                    # infra en marcha, typecheck, tests, token interno, prueba de RLS, sin secretos en git, puertos solo en localhost
```

El paso 3 de `scripts/verify.sh` llama a `GET /v1/profile` en profile-svc: sin token espera 401, con token válido espera 200 con `profile: null` (ignora `?userId=otro`) y con un token alterado espera 401.

### Benchmark

`pnpm --filter @kai/vision-svc bench -- photo1.jpg [photo2.jpg ...]` ejecuta `apps/vision-svc/scripts/bench.ts`. Compara los modelos listados en `BENCH_MODELS` (separados por comas) con las mismas fotos y tres textos de ejemplo.

## Variables de entorno

Solo los nombres. Nunca hagas commit de los valores.

### `.env.example` (raíz)

El contenido recomendado (solo nombres, sin valores) está en [env-example-sugerido.md](env-example-sugerido.md). Resumen de lo que debe y no debe tener:

- **Sí:** `APP_ENV`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `DB_PASSWORD_<SERVICIO>` (`AUTH`, `PROFILE`, `MEAL_LOG`, `VISION`, `NUTRITION`; heredado `PW_<SERVICIO>`), `S3_*`, `OLLAMA_BASE_URL` (heredado `OLLAMA_URL`), `VISION_MODEL` (heredado `OLLAMA_MODEL`), `TEXT_MODEL_LOCAL`, `TIPS_MODEL`, `OLLAMA_MODEL_FALLBACK`, `ALLOW_CLOUD_MODELS`, `ADMIN_EMAIL`, `APP_URL`, `SMTP_*`, `CRON_SECRET`, `DIGEST_HOUR`, `EVENING_EMAIL_HOUR`, `PUSH_MORNING_HOUR`, `PUSH_EVENING_HOUR`, `USDA_API_KEY`.
- **No:** `TEXT_MODEL` (el código lee `TEXT_MODEL_LOCAL`), `AUTH_SECRET`, `INTERNAL_JWT_PRIVATE_KEY_PATH`, `INTERNAL_JWT_PUBLIC_KEY_PATH` y `ADMIN_INITIAL_PASSWORD`: **ningún código las lee** (el acceso es por código de correo, sin contraseña de admin). El código lee `INTERNAL_JWT_PRIVATE_KEY` e `INTERNAL_JWT_PUBLIC_KEY` (contenido PEM, generado por `gen-keys.sh`/`prod-setup.sh`; no van en `.env`).
- `scripts/prod-setup.sh` falla con un error claro si falta `DB_PASSWORD_<S>` (o `PW_<S>`); ya no deja un rol de BD sin contraseña.
- `public/sw.js`: la versión de caché (`VERSION`) se sube a mano cuando cambia `PRECACHE` o la lógica de caché; los textos de las notificaciones ya no llevan hora fija (las horas reales son `PUSH_MORNING_HOUR`/`PUSH_EVENING_HOUR`).

### Variables que lee el código

| Variable | Leída por | Propósito |
|---|---|---|
| `DATABASE_URL_AUTH` | web | conexión `svc_auth` |
| `DATABASE_URL_PROFILE` / `_MEAL_LOG` / `_VISION` / `_NUTRITION` | servicios | conexión con el rol de cada servicio |
| `DATABASE_ADMIN_URL` | `migrate.ts` | conexión de administrador |
| `INTERNAL_JWT_PRIVATE_KEY` | web | firma los JWT internos y los tokens para darse de baja (PEM, con `\n` escapados) |
| `INTERNAL_JWT_PUBLIC_KEY` | servicios | verifica los JWT internos |
| `SVC_PROFILE_URL`, `SVC_MEAL_LOG_URL`, `SVC_VISION_URL`, `SVC_NUTRITION_URL` | web | URL base de los servicios |
| `APP_ENV` | web, scripts | entorno: `dev` (localhost; muestra los códigos de acceso si falta SMTP), `qa` o `prod`. Fuera de `prod` la interfaz muestra una insignia `DEV` / `QA`. `prod-setup.sh` lo escribe en `.env` (`prod` por defecto) y `db-setup.sh` en `apps/web/.env.local` (`dev` por defecto) |
| `APP_URL` | web | enlaces en los correos (enlace con código, aviso de acceso, darse de baja, bienvenida) |
| `ADMIN_EMAIL` | web | dirección del administrador |
| `BACKUP_CODE_ENABLED` | web | opcional, por defecto `true`; `false` desactiva el código de acceso de respaldo por persona (`/admin`) |
| `BACKUP_CODE_TTL_MINUTES` | web | opcional, por defecto `15`; vida del código de respaldo |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | web | correo saliente (ver la tabla de nombres canónicos más abajo) |
| `CRON_SECRET` | web, cron | autenticación del endpoint del correo diario (al menos 32 caracteres) |
| `DIGEST_HOUR` | web | hora local en la que se envía el correo diario (por defecto 8; solo se envía durante esa hora) |
| `EVENING_EMAIL_HOUR` | web | hora local del correo de la noche (por defecto 20; solo se envía durante esa hora) |
| `CRON_DIGEST_EVERY_MIN` | compose (cron) | cada cuántos minutos llama el cron al correo diario (por defecto 5) |
| `CRON_RETENTION_EVERY_H` | compose (cron) | cada cuántas horas corre la retención de fotos y la limpieza (por defecto 6) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | web | claves VAPID de las notificaciones push (par P-256 en base64url y `mailto:` de contacto). `prod-setup.sh` las genera una sola vez en `.env`; en desarrollo: `npx web-push generate-vapid-keys`. Solo por entorno, nunca en el código ni en los registros. Si falta alguna, las notificaciones quedan desactivadas. Si cambian, hay que reactivarlas en cada dispositivo |
| `PUSH_MORNING_HOUR`, `PUSH_EVENING_HOUR` | web | hora local de cada notificación push (por defecto 8 y 20) |
| `AUDIT_RETENTION_DAYS` | web | días que se conserva el registro de actividad (por defecto 365, mínimo 30); ver [traceability.md](traceability.md) |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | vision-svc | almacenamiento de fotos |
| `OLLAMA_BASE_URL`, `OLLAMA_API_KEY` | vision-svc | servidor de modelos |
| `VISION_MODEL`, `TEXT_MODEL_LOCAL`, `TIPS_MODEL`, `OLLAMA_MODEL_FALLBACK` | vision-svc | modelos (ver [architecture.md](architecture.md#ollama)) |
| `MAX_PHOTOS_PER_DAY`, `MAX_PHOTOS_PER_DAY_ADMIN` | vision-svc | máximo de análisis de foto por día local (intentos `done` + `failed`): usuarios (por defecto 10) y administradores (por defecto 20). Entero positivo; si no es válido usa el defecto y avisa en el log. Texto y voz no tienen tope. `prod-setup.sh` los copia a `.env.prod.svc` |
| `CHAT_MODEL` | vision-svc | modelo único del asistente (texto, fotos y herramientas); por defecto `gemma4:31b-cloud` (cloud: exige `ALLOW_CLOUD_MODELS=true`). Se llama con `@anthropic-ai/sdk` contra `/v1/messages` de Ollama (`OLLAMA_BASE_URL`/`OLLAMA_API_KEY`); no usa `ANTHROPIC_*` ni sale a Anthropic. Las consultas a los registros las ejecuta web con la persona de la sesión (máx. 4 rondas; auditoría `chat_tool` solo con el nombre). Sin respaldo: si falla, error amable |
| `CHAT_ENABLED`, `MAX_CHAT_MESSAGES_PER_DAY`, `MAX_CHAT_MESSAGES_PER_DAY_ADMIN` | web | asistente nutricionista (/chat): `CHAT_ENABLED=true` lo enciende (por defecto APAGADO; debe ir también en vision-svc, `prod-setup.sh` lo copia a ambos); mensajes por usuario y día local, contados desde el registro de actividad (`chat_message`): usuarios 10 y administradores 20 por defecto. Una foto adjunta cuenta además para `MAX_PHOTOS_PER_DAY`. `prod-setup.sh` los copia a `.env.prod.web` |
| `CHAT_HISTORY_ENABLED`, `CHAT_HISTORY_RETENTION_DAYS`, `CHAT_HISTORY_MAX_CONVERSATIONS` | web | historial guardado del chat (tablas `auth.chat_*`): activo por defecto (`false` lo apaga); días sin actividad tras los que el cron borra una conversación (por defecto 180, `0` = nunca; mensajes caen en cascada; el log del cron lleva `chat_conversations`); máximo de conversaciones por usuario (por defecto 100). `prod-setup.sh` los copia a `.env.prod.web` |
| `CHAT_TIMEOUT_MS` | vision-svc | tiempo máximo de una respuesta del asistente (por defecto 120000) |
| `WEB_SEARCH_ENABLED`, `WEB_SEARCH_MAX_PER_DAY`, `WEB_SEARCH_MAX_PER_DAY_ADMIN`, `WEB_SEARCH_TIMEOUT_MS`, `WEB_SEARCH_URL` | vision-svc | búsqueda en internet del asistente (API web_search de Ollama con `OLLAMA_API_KEY`): por defecto APAGADA; tope por día local 10 / 30; tiempo 8000 ms; URL por defecto `https://ollama.com/api/web_search`. Solo sale una consulta de alimento/tema sin datos personales |
| `ALLOW_CLOUD_MODELS` | vision-svc | debe ser `true` para usar modelos `:cloud` |
| `USDA_API_KEY` | nutrition-svc | USDA FDC (si falta, usa `DEMO_KEY`) |
| `PORT`, `HOST` | servicios | dirección de escucha (por defecto: 4001–4004, `127.0.0.1`) |
| `REDIS_URL`, `REDIS_PASSWORD` | compose, archivos env | Redis (todavía ningún código lo lee) |
| `POSTGRES_USER`, `POSTGRES_PASSWORD` | compose | superusuario de Postgres |
| `WEB_PORT` | compose (prod) | puerto del host enlazado en 127.0.0.1 (por defecto 3311) |

## Despliegue en producción (VPS)

La app vive en `/opt/k-ai` en el servidor y se ejecuta con Docker Compose (nombre de proyecto `k-ai`, archivos `infra/docker-compose.yml` + `infra/docker-compose.prod.yml`) detrás de nginx con TLS. La configuración de nginx no está en este repositorio.

### Desplegar o actualizar

Ejecuta desde tu máquina, con `VPS_HOST` y `SSH_PORT` definidos en tu shell:

```bash
rsync -az -e "ssh -p $SSH_PORT" --exclude node_modules --exclude .next --exclude '.env*' \
  --exclude infra/keys --exclude infra/s3/s3.json --exclude design --exclude /tests --exclude graphify-out ./ root@$VPS_HOST:/opt/k-ai/
ssh -p $SSH_PORT root@$VPS_HOST 'cd /opt/k-ai && ./scripts/prod-setup.sh'
```

`scripts/prod-setup.sh` es idempotente y se ejecuta con `umask 077`. Realiza estos pasos:

1. **Solo la primera vez:** crea `.env` con valores aleatorios para `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `S3_*` y `DB_PASSWORD_<SERVICE>`. Requiere `ADMIN_EMAIL` y `APP_URL` en el entorno, y define `WEB_PORT`, `MAIL_FROM` y `SMTP_URL` / `USDA_API_KEY` vacíos. Agrega `CRON_SECRET` si falta. Después, edita `.env` para definir `SMTP_URL` y `MAIL_FROM` (no hay contraseñas de usuario ni de administrador). Sin `SMTP_URL`, nadie puede iniciar sesión en `qa` ni en `prod`.
2. Carga `.env` y, si existe, `.env.ollama` (`OLLAMA_BASE_URL`, `OLLAMA_API_KEY`, `OLLAMA_MODEL`, `OLLAMA_MODEL_FALLBACK`, `ALLOW_CLOUD_MODELS`).
3. Genera las claves ES256 si faltan y reescribe `infra/s3/s3.json` (modo 644, para que el contenedor de SeaweedFS pueda leerlo).
4. Escribe los archivos env generados (no los edites a mano):
   - `.env.prod.svc`: servicios. `OLLAMA_MODEL` se asigna a `VISION_MODEL`, y `OLLAMA_BASE_URL` a `OLLAMA_URL`.
   - `.env.prod.web`: web.
   - `.env.prod.migrate`: el contenedor migrate.
5. Construye la imagen (`k-ai-app:latest`) e inicia postgres, redis y s3.
6. Espera a Postgres y luego asigna la contraseña de cada rol `svc_*`.
7. Ejecuta las migraciones (`run --rm migrate`).
8. Inicia `profile-svc`, `meal-log-svc`, `vision-svc`, `nutrition-svc`, `web` y `cron` (`--remove-orphans`), y luego ejecuta `ps`.

### Comandos útiles (en el servidor)

```bash
cd /opt/k-ai
C="docker compose -p k-ai -f infra/docker-compose.yml -f infra/docker-compose.prod.yml --env-file .env"
$C ps
$C logs -f web                    # o: docker logs -f k-ai-web-1
$C logs -f cron                   # una línea por cada ejecución del correo diario y de la retención de fotos
$C logs -f vision-svc             # fallos de analyze/parse-text/tips ("analyze failed", "tips failed")
$C restart web
$C exec postgres psql -U "$POSTGRES_USER" -d kai   # shell SQL de administrador (requiere .env cargado en tu shell)
```

Cada servicio expone `GET /healthz` en la red interna.

## Registros

- **Los servicios** escriben líneas JSON (pino) con los campos sensibles ocultos (ver [privacy-security.md](privacy-security.md#registros-logs)).
- **web** usa `console.*`. Ejemplos: `[K-AI] correo diario falló: ...`, `[K-AI] No se pudo enviar el aviso de acceso: ...`.
- **cron** escribe una marca de tiempo ISO, el nombre de la tarea y el resultado JSON.
- **Trazabilidad:** cada petición lleva un `x-request-id` y las acciones relevantes quedan en el registro de actividad (`/admin/actividad`); ver [traceability.md](traceability.md).
- El driver de registros por defecto de Docker conserva los registros sin rotación salvo que lo configures. Considera definir `max-size` y `max-file` en la configuración del daemon de Docker.

## Respaldos (sugerido)

Los datos viven en volúmenes de Docker: `k-ai_pg_data`, `k-ai_s3_data` y `k-ai_redis_data`. Hoy Redis no guarda datos de la aplicación. El repositorio no incluye herramientas de respaldo. Un enfoque mínimo:

```bash
# Postgres: un volcado lógico consistente
$C exec -T postgres pg_dump -U "$POSTGRES_USER" -d kai -Fc > /var/backups/k-ai/kai-$(date +%F).dump

# Fotos: archiva el volumen de SeaweedFS (detén s3 brevemente para una copia consistente, o usa una herramienta de sincronización S3)
docker run --rm -v k-ai_s3_data:/data -v /var/backups/k-ai:/backup alpine \
  tar czf /backup/s3-$(date +%F).tgz -C /data .
```

Guarda también copias cifradas, fuera del servidor, de `.env`, `.env.ollama` e `infra/keys/`. Sin el par de claves ES256, los enlaces existentes para darse de baja dejan de funcionar, pero los usuarios pueden seguir iniciando sesión. Prueba las restauraciones con regularidad. Recuerda que las fotos de las cuentas eliminadas ya no están en S3, pero pueden seguir en respaldos antiguos.

## Solución de problemas

| Síntoma | Causa probable y solución |
|---|---|
| En local, el código de acceso nunca llega por correo | Muchas redes locales y proveedores de internet bloquean los puertos SMTP salientes **587/465**. Deja `SMTP_URL` vacío en `apps/web/.env.local` (con `APP_ENV=dev`): el código y el enlace se imprimen en la consola de web y se muestran en pantalla en el recuadro "Modo desarrollo". Si `SMTP_URL` está definido pero el puerto está bloqueado, `sendLoginLink` lanza un error y el inicio de sesión con código falla. |
| En QA o producción, el inicio de sesión con código falla de inmediato | `SMTP_URL` está vacío: con `APP_ENV` distinto de `dev`, `sendLoginLink` lanza `SMTP_URL no configurado`. Defínelo en `.env` y vuelve a ejecutar `prod-setup.sh` (regenera `.env.prod.web`). |
| vision-svc termina al arrancar con "... es un modelo cloud" | Hay un modelo `:cloud` configurado sin `ALLOW_CLOUD_MODELS=true` (en `.env.ollama` en producción). |
| "No pudimos analizar la foto" (502) | Ollama no es accesible, superó el tiempo de espera (180 s foto, 120 s texto) o devolvió algo de lo que no se pudo extraer un JSON válido (`parseModelJson` tolera texto o Markdown alrededor del JSON). Revisa los registros de `vision-svc`. Configura `OLLAMA_MODEL_FALLBACK`. |
| "Espera a que terminen tus análisis" / ocupado (429) | El usuario ya tiene 2 análisis en curso en ese proceso de vision-svc. |
| Todas las llamadas a servicios devuelven 401 | Las claves no coinciden: la `INTERNAL_JWT_PRIVATE_KEY` de web debe formar par con la `INTERNAL_JWT_PUBLIC_KEY` de los servicios. Regenera ambas con los scripts. Verifica también que los relojes estén sincronizados (los tokens valen 60 s y tienen como máximo 120 s de antigüedad). |
| Un servicio devuelve datos vacíos o 404 para filas existentes | La consulta se ejecutó fuera de `withUser()`, o el rol no tiene permisos (grants) sobre una tabla recién agregada (ver [data-model.md](data-model.md#migraciones)). |
| No llegan los correos diarios | Revisa `docker logs k-ai-cron-1`: `{candidates, sent, skipped, failed}`. Un usuario necesita `daily_email`, consentimiento, un perfil y un objetivo, y su hora local debe estar dentro de la hora `DIGEST_HOUR` (si ese día no salió en esa hora, no se envía). Cada usuario recibe como máximo un correo de la mañana y uno de la noche (`EVENING_EMAIL_HOUR`; contadores `eveningSent`, `eveningFailed`) por día local. Un 401 significa que `CRON_SECRET` falta, es demasiado corto o difiere entre web y cron. |
| "Cuenta bloqueada temporalmente" | 40 códigos incorrectos en 24 horas: espera (hasta 24 h) o el administrador usa "Desbloquear acceso" en Admin. Alternativa en SQL: `UPDATE auth.users SET locked_until = NULL WHERE email = 'user@example.com';` (el límite de 24 horas por correo sigue contando mientras existan sus filas en `auth.login_tokens`). |
| Tras un despliegue se ve una interfaz antigua, o aparece la pantalla "La app se actualizó" | `/sw.js` se sirve con `no-cache` y el HTML nunca se guarda en caché. Si una página quedó abierta durante un despliegue, sus server actions ya no existen en el servidor. Entonces `app/error.tsx` muestra la pantalla de "actualizada" con un botón para recargar, y recargar lo soluciona. Ten en cuenta que `error.tsx` muestra esta **misma pantalla para cualquier error de renderizado**, incluso cuando un servicio está caído. Si recargar no ayuda, revisa `docker logs k-ai-web-1` y los registros de los servicios. |

## Nombres canónicos de variables y alias heredados

El código lee primero el nombre canónico y, si no está definido, el alias heredado; así un `.env` antiguo sigue funcionando. Las credenciales nunca se registran.

| Canónico | Alias heredado | Uso |
|---|---|---|
| `SMTP_HOST`, `SMTP_PORT` (587 STARTTLS por defecto; 465 TLS implícito), `SMTP_USER`, `SMTP_PASS` | `SMTP_URL` (URL de nodemailer; se usa solo si no hay `SMTP_HOST`) | servidor de correo saliente (web) |
| `SMTP_FROM` | `MAIL_FROM` | remitente de los correos |
| `OLLAMA_BASE_URL` | `OLLAMA_URL` | servidor Ollama (vision-svc) |
| `VISION_MODEL` | `OLLAMA_MODEL` | modelo de foto/texto/consejos (`TEXT_MODEL_LOCAL`, `TIPS_MODEL` y `OLLAMA_MODEL_FALLBACK` no cambian) |
| `DB_PASSWORD_AUTH`, `DB_PASSWORD_MEAL_LOG`, `DB_PASSWORD_NUTRITION`, `DB_PASSWORD_PROFILE`, `DB_PASSWORD_VISION` | `PW_AUTH`, `PW_MEAL_LOG`, `PW_NUTRITION`, `PW_PROFILE`, `PW_VISION` | contraseñas de los roles `svc_*` (solo `scripts/prod-setup.sh`) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_MORNING_HOUR`, `PUSH_EVENING_HOUR` | (ninguno) | notificaciones push (web) |
