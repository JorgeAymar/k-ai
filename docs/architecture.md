# Arquitectura

## Componentes

| Componente | Código | Puerto (dev) | Función |
|---|---|---|---|
| **web** | `apps/web` | 3000 | Next.js 16 App Router. Sirve la interfaz (PWA), gestiona el inicio de sesión y las sesiones, envía correos y actúa como BFF (backend for frontend). Es el único componente que se comunica con el navegador. |
| **profile-svc** | `apps/profile-svc` | 4001 | Perfil corporal, objetivos diarios (calculados), historial de peso (registrar un peso recalcula el objetivo, ver [api.md](api.md)) |
| **meal-log-svc** | `apps/meal-log-svc` | 4002 | Comidas, elementos de comida, agua, resúmenes del día, estadísticas, historial |
| **vision-svc** | `apps/vision-svc` | 4003 | Foto/texto a alimentos (Ollama), consejos diarios (Ollama), almacenamiento de fotos y avatares (S3) |
| **nutrition-svc** | `apps/nutrition-svc` | 4004 | Macros por gramo: tabla de alimentos integrada más USDA FoodData Central (en caché en Postgres) |
| **PostgreSQL 17** | `infra/`, `packages/db` | 55432 (dev, 127.0.0.1) | Un esquema y un rol de inicio de sesión por componente |
| **Redis 7** | `infra/docker-compose.yml` | 56379 (dev, 127.0.0.1) | Aprovisionado, pero **ningún código lo usa todavía** (ver más abajo) |
| **SeaweedFS (S3)** | `infra/docker-compose.yml` | 8333 (dev, 127.0.0.1) | Bucket privado para fotos de comidas y avatares |
| **Ollama** | externo | — | Modelo de visión/texto, local o remoto. Producción apunta a un Ollama remoto que ejecuta modelos `:cloud`. |
| **cron** | `infra/docker-compose.prod.yml` | — | Llama al endpoint del correo diario cada 5 minutos y al de retención de fotos y limpieza cada 6 horas |
| **migrate** | `infra/docker-compose.prod.yml` | — | Contenedor de ejecución única que corre las migraciones de Drizzle |

Paquetes compartidos:

- `packages/contracts`: esquemas Zod compartidos por web y los servicios (`InternalClaims`, `MealCreate`, `ProfileUpsert`, `VisionResult`, `ResolvedItem`, `DaySummary`, `DailyTips`, ...) y `computeTargets()` (Mifflin-St Jeor).
- `packages/db`: esquemas de Drizzle, migraciones SQL, `createDb()`, `withUser()`, `migrate.ts`.
- `packages/service-kit`: `createService()` (Hono con cabeceras seguras, un límite de cuerpo de 12 MB, `/healthz` y errores en JSON), `requireUser` (middleware de JWT interno) y el logger pino `log` con redacción de datos sensibles.

## Diagrama

```mermaid
flowchart LR
  B[Navegador / PWA] -- HTTPS --> N[nginx]
  N -- 127.0.0.1:3311 --> W[web<br/>Next.js 16]
  W -- "Bearer JWT interno (ES256, 60 s, sub = userId)" --> P[profile-svc :4001]
  W --> M[meal-log-svc :4002]
  W --> V[vision-svc :4003]
  W --> NU[nutrition-svc :4004]
  W -- svc_auth --> PG[(PostgreSQL 17)]
  P -- svc_profile + RLS --> PG
  M -- svc_meal_log + RLS --> PG
  V -- svc_vision + RLS --> PG
  NU -- svc_nutrition --> PG
  V -- API S3 --> S3[(SeaweedFS<br/>bucket kai-photos)]
  V -- /api/chat --> O["Ollama<br/>modelos remotos / en la nube"]
  NU -- "solo el nombre del alimento" --> U[USDA FoodData Central]
  W -- SMTP --> MAIL[Servidor de correo]
  C[contenedor cron] -- "POST /api/cron/daily-digest y /api/cron/photo-retention<br/>Bearer CRON_SECRET" --> W
  R[(Redis)]:::unused
  classDef unused stroke-dasharray: 5 5
```

Versión ASCII (del README principal):

```
browser (PWA) ──HTTPS──> nginx ──> web (Next.js 16: UI, auth, BFF)
                                      │  internal ES256 JWT (60 s)
            ┌───────────────┬─────────┼──────────────┐
       profile-svc    meal-log-svc   vision-svc    nutrition-svc
            └──── PostgreSQL 17 (schema + role + RLS per service) ────┘
                 Redis · SeaweedFS (S3-compatible photo storage)   Ollama · USDA FDC
cron ──every 5 min──> web /api/cron/daily-digest (daily email)
cron ──every 6 h───> web /api/cron/photo-retention (30-day photos, expired rows)
```

## Flujo de una petición

1. El navegador envía una petición con la cookie `kai_session`. `apps/web/src/proxy.ts` (el "proxy" de Next 16, antes middleware) hace tres cosas: asigna el id de correlación (`x-request-id`), fija la `Content-Security-Policy` con un **nonce nuevo por petición** (ver [privacy-security.md](privacy-security.md#endurecimiento-http)) y rechaza con 403 las peticiones `/api` que cambian datos y no vienen del mismo origen (`Sec-Fetch-Site`). Además comprueba que la cookie **exista**. Sin ella, las páginas redirigen a `/login` y `/api/*` devuelve 401. Algunas rutas son públicas: `/login`, `/auth/verify`, `/baja`, `/api/cron`, `/privacidad`, `/offline` y los recursos estáticos.
2. La página, el route handler o la server action llama a `getUser()` (`apps/web/src/lib/session.ts`). Esta función busca `sha256(cookie)` en `auth.sessions`, unida con `auth.users`, y exige una sesión no expirada y `status = 'active'`.
3. Para llegar a un servicio, web llama a `svc(user, name, path)` (`apps/web/src/lib/svc.ts`). Firma un **JWT interno** nuevo en cada llamada:
   - algoritmo ES256, clave privada `INTERNAL_JWT_PRIVATE_KEY` (que solo tiene web);
   - `iss = kai-web`, `aud = kai-services`, `sub = user.id`, claim `role` (`user` | `admin`), `exp = 60 s`.
4. El servicio ejecuta `requireUser` (`packages/service-kit/src/auth.ts`) en `/v1/*`. Verifica la firma con `INTERNAL_JWT_PUBLIC_KEY`, el emisor, la audiencia, `maxTokenAge = 120s` y la forma de los claims (`sub` debe ser un UUID). Ante cualquier fallo responde `401` sin detalles. **El id de usuario proviene únicamente de `sub`**: nunca del cuerpo, de la query ni de la ruta (esto está cubierto por pruebas en `auth.test.ts`).
5. El servicio ejecuta sus consultas dentro de `withUser(db, userId, fn)` (`packages/db/src/index.ts`). Esto abre una transacción y ejecuta `set_config('app.user_id', userId, true)` (local a la transacción), y las políticas RLS filtran por ese valor.
6. Las URL de los servicios provienen de `SVC_PROFILE_URL`, `SVC_MEAL_LOG_URL`, `SVC_VISION_URL` y `SVC_NUTRITION_URL`. En producción son nombres de host internos de Docker.

Los servicios no se llaman entre sí. web orquesta: por ejemplo, `/api/analyze` llama a vision-svc, luego a nutrition-svc y después a meal-log-svc.

## Aislamiento de la base de datos

`infra/postgres/init.sql` se ejecuta en el primer arranque de Postgres:

- Crea los esquemas `auth`, `profile`, `meal_log`, `nutrition` y `vision`.
- Crea un rol de inicio de sesión por esquema, `svc_<schema>`, con **`NOBYPASSRLS`**. Cada rol recibe `USAGE, CREATE` sobre su propio esquema, y su `search_path` se fija en ese esquema.
- Revoca `ALL` sobre el esquema `public` a `PUBLIC`.

Las contraseñas de los roles en `init.sql` son marcadores de posición para desarrollo. `scripts/db-setup.sh` (dev) y `scripts/prod-setup.sh` (prod) las reemplazan por contraseñas aleatorias mediante `ALTER ROLE`.

Las migraciones se ejecutan con el rol de administrador (`DATABASE_ADMIN_URL`), por lo que el rol de administrador es dueño de las tablas. La migración `0001_grants.sql` otorga a cada rol `svc_*` permisos DML **solo sobre su propio esquema** y vuelve a revocar `CREATE`.

Row Level Security:

- Toda tabla con datos de usuario en `profile`, `meal_log` y `vision` tiene una columna `user_id` y una política `owner_only`, `FOR ALL`, con `USING` y `WITH CHECK` definidos como `user_id = nullif(current_setting('app.user_id', true), '')::uuid`.
- `0006_force_rls.sql` agrega `FORCE ROW LEVEL SECURITY`, de modo que la política se aplica incluso si el dueño de una tabla cambia más adelante.
- Si `app.user_id` no está definido, la comparación es contra `NULL` y **no se ve ninguna fila**.
- Las tablas de `auth` (usadas solo por web a través de `svc_auth`) y `nutrition.foods_cache` (datos públicos de alimentos) **no tienen RLS**. Su aislamiento depende únicamente de los permisos de los roles.

web usa solo `DATABASE_URL_AUTH` (`svc_auth`) y nunca accede directamente a los demás esquemas.

## Redis

Redis se ejecuta en ambas configuraciones de compose con contraseña, y `REDIS_URL` se escribe en los archivos env de los servicios. Sin embargo, **hoy ningún código en `apps/` ni en `packages/` se conecta a Redis**. En su lugar, dos cosas se guardan en la memoria del proceso:

- los límites de frecuencia del inicio de sesión, en `apps/web/src/app/login/actions.ts` (mapa `hits`; un comentario ahí dice "in production goes in Redis");
- el límite de vision-svc de 2 análisis simultáneos por usuario, en el mapa `running`.

Estos contadores se reinician al reiniciar el proceso y no se comparten entre réplicas.

## Almacenamiento de fotos (SeaweedFS / S3)

- Código: `apps/vision-svc/src/storage.ts`. Usa el cliente del AWS SDK v3 en modo path-style contra `S3_ENDPOINT`, bucket `S3_BUCKET` (por defecto `kai-photos`). El bucket se crea al arrancar si no existe.
- Toda clave de objeto empieza con `u/{userId}/`:
  - fotos de comidas: `u/{userId}/{uuidv7}.webp` (si el análisis falla, la foto se borra de inmediato);
  - avatar: `u/{userId}/avatar.webp`.
- `ownsKey(userId, key)` exige ese prefijo y rechaza cualquier clave que contenga `..`. La lectura y el borrado en `/v1/photo` devuelven 404 para claves fuera del prefijo de quien llama.
- Al eliminar una cuenta se lista y se borra todo lo que está bajo `u/{userId}/`.
- `POST /v1/photos/expire` borra las fotos del usuario anteriores a una fecha (excepto el avatar). Lo usa la retención de 30 días (ver más abajo).
- `infra/s3/s3.json` define una única identidad S3 (generada por `gen-keys.sh` / `prod-setup.sh`). El acceso anónimo no está configurado.
- Las imágenes se vuelven a codificar con `sharp` (se eliminan EXIF, GPS y todos los demás metadatos). Las fotos de comidas se escalan a un máximo de 1024×1024 (WebP calidad 82). Los avatares son de 256×256 recortados en modo cover (WebP calidad 85).

## Ollama

- Código: `apps/vision-svc/src/ollama.ts` (foto y texto) y `apps/vision-svc/src/tips.ts` (consejos diarios). Ambos llaman a `POST {OLLAMA}/api/chat` con `stream: false` y un `format` de JSON Schema derivado del contrato Zod. Como los modelos en la nube pueden ignorar `format` y contestar con texto, Markdown o el JSON entre ```` ``` ````, el prompt de los consejos repite el esquema (`jsonInstruction`) y `apps/vision-svc/src/model-json.ts` (`parseModelJson`) extrae el objeto JSON de la respuesta antes de validarla con Zod. Si `OLLAMA_API_KEY` está definido, se envía como token Bearer.
- URL: `OLLAMA_BASE_URL` (canónica), luego `OLLAMA_URL` (heredada), luego `http://127.0.0.1:11434` (todo en `apps/vision-svc/src/config.ts`, junto con `OLLAMA_KEEP_ALIVE`).
- Modelos:
  - foto y texto: `VISION_MODEL`, luego `OLLAMA_MODEL`, luego `qwen2.5vl:7b`;
  - solo texto: `TEXT_MODEL_LOCAL`, que por defecto es el modelo de visión;
  - consejos: `TIPS_MODEL`, luego `VISION_MODEL`, luego `OLLAMA_MODEL`, luego el valor por defecto.
- **Respaldo:** si `OLLAMA_MODEL_FALLBACK` está definido y el modelo principal falla (error HTTP, tiempo de espera agotado o una respuesta que no valida), la misma petición se reintenta una vez con el modelo de respaldo.
- **Protección de modelos en la nube:** un modelo cuyo nombre termina en `:cloud` o contiene `-cloud` es un modelo en la nube. Salvo que `ALLOW_CLOUD_MODELS=true`, vision-svc se niega a arrancar si el modelo de visión, de texto o de respaldo es un modelo en la nube. (`TIPS_MODEL` no está cubierto por esta comprobación.) Los modelos en la nube se llaman con `think: false`.
- Tiempos de espera: foto 180 s, texto 120 s, consejos 90 s. Temperatura: 0 para foto y texto, 0.4 para consejos.
- `infra/docker-compose.yml` también define un contenedor `ollama` opcional (perfil `gpu`, NVIDIA). En producción, vision-svc se conecta en cambio a un Ollama remoto a través de la red `edge`.

## Contenedor cron

Definido en `infra/docker-compose.prod.yml`. Este proceso de Node de una sola línea llama, con `Authorization: Bearer $CRON_SECRET`, a:

| Endpoint | Frecuencia | Qué hace |
|---|---|---|
| `POST http://web:3000/api/cron/daily-digest` | primera llamada a los 60 s del arranque, luego cada `CRON_DIGEST_EVERY_MIN` minutos (por defecto 5) | correo diario (resultado `{candidates, sent, skipped, failed}`); el endpoint decide por usuario si es momento de enviar (ver [emails.md](emails.md)) |
| `POST http://web:3000/api/cron/photo-retention` | primera llamada a los 120 s, luego cada `CRON_RETENTION_EVERY_H` horas (por defecto 6) | retención de fotos y limpieza (abajo) |

Cada respuesta se registra en stdout con una marca de tiempo.

**Retención y limpieza** (`apps/web/src/lib/retention.ts`):

- Para cada usuario cuya retención no es `forever`, `meal-log-svc` (`POST /v1/photos/expire`) quita el `photo_key` de las comidas creadas hace más de 30 días y `vision-svc` (`POST /v1/photos/expire`) borra sus fotos de esa antigüedad, salvo el avatar. Cada llamada va firmada con el JWT interno del propio usuario.
- Se borran las sesiones vencidas, los códigos de acceso de hace más de 2 días y las filas de actividad más antiguas que `AUDIT_RETENTION_DAYS`.
- Se registra `cron_retention` con los conteos.

## Redes de Docker (producción)

`infra/docker-compose.yml` declara dos redes:

- `internal`, con `internal: true` (sin salida a internet);
- `edge`.

| Contenedor | Redes | Motivo |
|---|---|---|
| postgres, redis, s3, profile-svc, meal-log-svc, cron, migrate | internal | no necesitan internet |
| vision-svc | internal, edge | Ollama remoto |
| nutrition-svc | internal, edge | USDA FoodData Central |
| web | internal, edge | SMTP. Publica solo `127.0.0.1:${WEB_PORT:-3311}:3000`. |

Todos los contenedores de la aplicación usan la misma imagen (`Dockerfile`, Node 22, usuario no root `kai`) con comandos distintos. Los servicios ejecutan TypeScript directamente con `tsx`. web ejecuta `next start`.

Nota: los comentarios en `infra/docker-compose.yml` mencionan "Caddy" y "USDA/OFF", pero el proxy inverso en uso es nginx (configurado fuera de este repositorio) y Open Food Facts no está implementado.
