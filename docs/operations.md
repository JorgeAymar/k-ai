# Operación

## Desarrollo local

Requisitos: Node 22, pnpm 10 (`packageManager: pnpm@10.13.1`), Docker y Ollama (local o una URL remota).

```bash
cp .env.example .env          # completa todos los valores (ver abajo)
./scripts/gen-keys.sh         # par de claves ES256, .env.services, infra/s3/s3.json
pnpm install
pnpm infra:up                 # Postgres 127.0.0.1:55432, Redis 127.0.0.1:56379, S3 127.0.0.1:8333
./scripts/db-setup.sh         # contraseñas aleatorias de roles de servicio, migraciones, apps/web/.env.local
ollama pull qwen2.5vl:7b      # o apunta OLLAMA_URL a un Ollama remoto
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

`db-setup.sh` **no** ejecuta el seed del administrador. Hay dos opciones:

- Inicia sesión con **"Entrar con un código"** usando la dirección `ADMIN_EMAIL`. El administrador no necesita invitación. Sin SMTP, el código aparece en pantalla.
- O carga la contraseña inicial a mano:

  ```bash
  cd packages/db
  set -a; source .env; set +a                       # DATABASE_ADMIN_URL
  ADMIN_EMAIL=admin@example.com ADMIN_INITIAL_PASSWORD='<choose one>' pnpm exec tsx src/seed-admin.ts
  ```

### Verificaciones

```bash
pnpm typecheck                         # todos los paquetes (turbo)
cd apps/web && npx tsc --noEmit -p .   # app web
pnpm test                              # vitest (auth de service-kit, alimentos de nutrition, parseo de ollama en vision)
./scripts/verify.sh                    # infra en marcha, typecheck, tests, token interno, prueba de RLS, sin secretos en git, puertos solo en localhost
```

El paso 3 de `scripts/verify.sh` llama a `GET /v1/whoami` en profile-svc. Ese endpoint ya no existe, así que la verificación "with token" falla con un 404 aunque todo lo demás esté bien.

### Benchmark

`pnpm --filter @kai/vision-svc bench -- photo1.jpg [photo2.jpg ...]` ejecuta `apps/vision-svc/scripts/bench.ts`. Compara los modelos listados en `BENCH_MODELS` (separados por comas) con las mismas fotos y tres textos de ejemplo.

## Variables de entorno

Solo los nombres. Nunca hagas commit de los valores.

### `.env.example` (raíz)

`POSTGRES_USER`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `OLLAMA_URL`, `VISION_MODEL`,
`TEXT_MODEL`, `AUTH_SECRET`, `INTERNAL_JWT_PRIVATE_KEY_PATH`, `INTERNAL_JWT_PUBLIC_KEY_PATH`, `USDA_API_KEY`, `S3_ENDPOINT`,
`S3_BUCKET`, `ADMIN_EMAIL`, `ADMIN_INITIAL_PASSWORD`.

El archivo de ejemplo está parcialmente desactualizado:

- `TEXT_MODEL`, `AUTH_SECRET` e `INTERNAL_JWT_*_PATH` **no los lee ningún código**. El código lee `TEXT_MODEL_LOCAL`, `INTERNAL_JWT_PRIVATE_KEY` e `INTERNAL_JWT_PUBLIC_KEY` (contenido PEM, generado por los scripts).
- `APP_URL`, `SMTP_URL`, `MAIL_FROM` y `CRON_SECRET` se usan, pero faltan en el ejemplo.

### Variables que lee el código

| Variable | Leída por | Propósito |
|---|---|---|
| `DATABASE_URL_AUTH` | web | conexión `svc_auth` |
| `DATABASE_URL_PROFILE` / `_MEAL_LOG` / `_VISION` / `_NUTRITION` | servicios | conexión con el rol de cada servicio |
| `DATABASE_ADMIN_URL` | `migrate.ts`, `seed-admin.ts` | conexión de administrador |
| `INTERNAL_JWT_PRIVATE_KEY` | web | firma los JWT internos y los tokens para darse de baja (PEM, con `\n` escapados) |
| `INTERNAL_JWT_PUBLIC_KEY` | servicios | verifica los JWT internos |
| `SVC_PROFILE_URL`, `SVC_MEAL_LOG_URL`, `SVC_VISION_URL`, `SVC_NUTRITION_URL` | web | URL base de los servicios |
| `APP_URL` | web | enlaces en los correos (enlace con código, invitaciones, darse de baja, bienvenida) |
| `ADMIN_EMAIL` | web, seed | dirección del administrador |
| `ADMIN_INITIAL_PASSWORD` | seed | contraseña inicial del administrador (solo se aplica si el administrador no tiene una) |
| `SMTP_URL`, `MAIL_FROM` | web | correo saliente |
| `CRON_SECRET` | web, cron | autenticación del endpoint del correo diario (al menos 32 caracteres) |
| `DIGEST_HOUR` | web | hora local a partir de la cual se envía el correo diario (por defecto 8) |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | vision-svc | almacenamiento de fotos |
| `OLLAMA_URL` / `OLLAMA_BASE_URL`, `OLLAMA_API_KEY` | vision-svc | servidor de modelos |
| `VISION_MODEL` / `OLLAMA_MODEL`, `TEXT_MODEL_LOCAL`, `TIPS_MODEL`, `OLLAMA_MODEL_FALLBACK` | vision-svc | modelos (ver [architecture.md](architecture.md#ollama)) |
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
  --exclude infra/keys --exclude infra/s3/s3.json --exclude design ./ root@$VPS_HOST:/opt/k-ai/
ssh -p $SSH_PORT root@$VPS_HOST 'cd /opt/k-ai && ./scripts/prod-setup.sh'
```

`scripts/prod-setup.sh` es idempotente y se ejecuta con `umask 077`. Realiza estos pasos:

1. **Solo la primera vez:** crea `.env` con valores aleatorios para `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `S3_*` y `PW_<SERVICE>`. Requiere `ADMIN_EMAIL` y `APP_URL` en el entorno, y define `WEB_PORT`, `MAIL_FROM` y `SMTP_URL` / `USDA_API_KEY` vacíos. Agrega `CRON_SECRET` si falta. Después, edita `.env` para definir `SMTP_URL`, `MAIL_FROM` y `ADMIN_INITIAL_PASSWORD`.
2. Carga `.env` y, si existe, `.env.ollama` (`OLLAMA_BASE_URL`, `OLLAMA_API_KEY`, `OLLAMA_MODEL`, `OLLAMA_MODEL_FALLBACK`, `ALLOW_CLOUD_MODELS`).
3. Genera las claves ES256 si faltan y reescribe `infra/s3/s3.json` (modo 644, para que el contenedor de SeaweedFS pueda leerlo).
4. Escribe los archivos env generados (no los edites a mano):
   - `.env.prod.svc`: servicios. `OLLAMA_MODEL` se asigna a `VISION_MODEL`, y `OLLAMA_BASE_URL` a `OLLAMA_URL`.
   - `.env.prod.web`: web.
   - `.env.prod.migrate`: el contenedor migrate.
5. Construye la imagen (`k-ai-app:latest`) e inicia postgres, redis y s3.
6. Espera a Postgres y luego asigna la contraseña de cada rol `svc_*`.
7. Ejecuta las migraciones (`run --rm migrate`) y luego `seed-admin.ts`.
8. Inicia `profile-svc`, `meal-log-svc`, `vision-svc`, `nutrition-svc`, `web` y `cron` (`--remove-orphans`), y luego ejecuta `ps`.

### Comandos útiles (en el servidor)

```bash
cd /opt/k-ai
C="docker compose -p k-ai -f infra/docker-compose.yml -f infra/docker-compose.prod.yml --env-file .env"
$C ps
$C logs -f web                    # o: docker logs -f k-ai-web-1
$C logs -f cron                   # una línea JSON por cada ejecución del correo diario
$C logs -f vision-svc             # fallos de analyze/parse-text/tips ("analyze failed", "tips failed")
$C restart web
$C exec postgres psql -U "$POSTGRES_USER" -d kai   # shell SQL de administrador (requiere .env cargado en tu shell)
```

Cada servicio expone `GET /healthz` en la red interna.

## Registros

- **Los servicios** escriben líneas JSON (pino) con los campos sensibles ocultos (ver [privacy-security.md](privacy-security.md#registros-logs)).
- **web** usa `console.*`. Ejemplos: `[K-AI] correo diario falló: ...`, `[K-AI] No se pudo enviar la invitación: ...`.
- **cron** escribe una marca de tiempo ISO seguida del resultado JSON.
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
| En local, el código de acceso nunca llega por correo | Muchas redes locales y proveedores de internet bloquean los puertos SMTP salientes **587/465**. Deja `SMTP_URL` vacío en `apps/web/.env.local`: fuera de producción, el código y el enlace se imprimen en la consola de web y se muestran en pantalla en el recuadro "Modo desarrollo". Si `SMTP_URL` está definido pero el puerto está bloqueado, `sendLoginLink` lanza un error y el inicio de sesión con código falla. |
| En producción, el inicio de sesión con código falla de inmediato | `SMTP_URL` está vacío: en producción `sendLoginLink` lanza `SMTP_URL no configurado`. Defínelo en `.env` y vuelve a ejecutar `prod-setup.sh` (regenera `.env.prod.web`). |
| vision-svc termina al arrancar con "... es un modelo cloud" | Hay un modelo `:cloud` configurado sin `ALLOW_CLOUD_MODELS=true` (en `.env.ollama` en producción). |
| "No pudimos analizar la foto" (502) | Ollama no es accesible, superó el tiempo de espera (180 s foto, 120 s texto) o devolvió JSON inválido. Revisa los registros de `vision-svc`. Configura `OLLAMA_MODEL_FALLBACK`. |
| "Espera a que terminen tus análisis" / ocupado (429) | El usuario ya tiene 2 análisis en curso en ese proceso de vision-svc. |
| Todas las llamadas a servicios devuelven 401 | Las claves no coinciden: la `INTERNAL_JWT_PRIVATE_KEY` de web debe formar par con la `INTERNAL_JWT_PUBLIC_KEY` de los servicios. Regenera ambas con los scripts. Verifica también que los relojes estén sincronizados (los tokens valen 60 s y tienen como máximo 120 s de antigüedad). |
| Un servicio devuelve datos vacíos o 404 para filas existentes | La consulta se ejecutó fuera de `withUser()`, o el rol no tiene permisos (grants) sobre una tabla recién agregada (ver [data-model.md](data-model.md#migraciones)). |
| No llegan los correos diarios | Revisa `docker logs k-ai-cron-1`: `{candidates, sent, skipped, failed}`. Un usuario necesita `daily_email`, consentimiento, un perfil y un objetivo, y su hora local debe estar entre `DIGEST_HOUR` y las 21:00. Cada usuario recibe un correo por día local. Un 401 significa que `CRON_SECRET` falta, es demasiado corto o difiere entre web y cron. |
| "Cuenta bloqueada temporalmente" | 10 contraseñas incorrectas consecutivas: espera 15 minutos o inicia sesión con "Entrar con un código". Un administrador puede desbloquearla en SQL: `UPDATE auth.users SET locked_until = NULL, failed_logins = 0 WHERE email = 'user@example.com';` |
| El administrador no puede iniciar sesión con contraseña | `seed-admin.ts` solo define una contraseña si el administrador no tiene ninguna, así que una contraseña cambiada nunca se restablece. Usa "Entrar con un código" y luego Perfil → Contraseña. |
| Tras un despliegue se ve una interfaz antigua, o aparece la pantalla "La app se actualizó" | `/sw.js` se sirve con `no-cache` y el HTML nunca se guarda en caché. Si una página quedó abierta durante un despliegue, sus server actions ya no existen en el servidor. Entonces `app/error.tsx` muestra la pantalla de "actualizada" con un botón para recargar, y recargar lo soluciona. Ten en cuenta que `error.tsx` muestra esta **misma pantalla para cualquier error de renderizado**, incluso cuando un servicio está caído. Si recargar no ayuda, revisa `docker logs k-ai-web-1` y los registros de los servicios. |
