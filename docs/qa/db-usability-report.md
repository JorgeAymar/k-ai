# Fases de QA 4–5: base de datos, corrección de errores, usabilidad, valores fijos en el código, responsive

Fecha: 2026-12-05 · Alcance: `packages/db`, `apps/*-svc`, `apps/web` · Verificaciones: `apps/web: npx tsc --noEmit -p .` OK, `pnpm typecheck` OK (7/7), `pnpm test` OK (5/5 tareas), `apps/web: npx jest` 277/277 OK.

## Parte A — Auditoría de la base de datos

### Índices encontrados (ya correctos)
| Tabla | Patrón de consulta | Índice |
|---|---|---|
| meal_log.meals | `user_id` (RLS) + `local_date` (=, BETWEEN, <=) | `meals_user_day (user_id, local_date)` |
| meal_log.meal_items | `meal_id IN (…)` / `= ?` | `items_meal (meal_id)` |
| meal_log.water | `user_id + local_date` | único `water_user_day` |
| profile.weights | `user_id + date` (ORDER BY date DESC, rango) | único `weights_user_date` |
| profile.targets | `user_id`, ORDER BY `from_date` DESC | `targets_user_from` |
| vision.jobs | `user_id`, `created_at` | `jobs_user_created` |
| auth.sessions | `token_hash` / `user_id` | único `token_hash`, `sessions_user_idx` |
| auth.audit_log | `actor_id, at` | `audit_actor_idx` |
| auth.invites | `code_hash` | único `code_hash` (la tabla tiene unas pocas docenas de filas; `ORDER BY created_at LIMIT 50` no necesita índice) |
| auth.users | `email` | único |

### Agregados
- **`auth.login_tokens.created_at`** (`timestamptz NOT NULL DEFAULT now()`) e índice **`login_tokens_email_created_idx (email, created_at)`**.
  Por qué: `login_tokens` se filtra por `email` en cada flujo de código (invalidación en `issueCode`, búsqueda en `verifyCode`), y ahora es el almacenamiento persistente de los límites de frecuencia por correo (códigos emitidos en 15 min, códigos fallidos en 24 h; ver H-01/H-02). Sin el índice, eran escaneos secuenciales sobre una tabla que solo crece. `EXPLAIN` confirma un Index Scan con ambas condiciones.
  Migración: `packages/db/migrations/0010_login_tokens_rate_limit.sql`, generada con `drizzle-kit generate --name login_tokens_rate_limit` y aplicada localmente con `src/migrate.ts`. El diff contiene solo la columna y el índice, y no cambió ninguna política RLS.
- **Limpieza de filas vencidas**: `purgeExpiredAuthRows()` en `apps/web/src/lib/retention.ts` elimina las `sessions` vencidas y los `login_tokens` con más de 2 días. Se ejecuta desde la ruta cron de retención de fotos. Antes de esto, ambas tablas crecían sin límite.

### Otros hallazgos (no requieren cambio o no se cambiaron a propósito)
- **Claves foráneas**: en `auth` existen FKs (`invites.created_by/used_by`, `sessions.user_id` en cascada, `login_tokens.invite_id`). No hay FKs desde los esquemas de los servicios hacia `auth.users`, a propósito: cada servicio tiene su propio esquema y rol, y al eliminar una cuenta cada servicio recibe un `DELETE /v1/me`. `audit_log.actor_id` no tiene FK para que el registro sobreviva a la eliminación. Es intencional.
- **Consultas N+1**: ninguna en los servicios. `/v1/days/:date` obtiene los elementos con un solo `IN (…)`, y `/v1/history` usa un JOIN agrupado. Los ciclos por usuario en `runDailyDigest` y `runPhotoRetention` llaman a los servicios una vez por usuario. Eso es necesario por diseño (cada llamada usa el JWT interno de ese usuario y RLS), así que no es una consulta N+1.
- **Consultas sin límite** (se dejan como están y se documentan): lista de usuarios del administrador (`admin/page.tsx`, app familiar pequeña); `/v1/export` (los datos completos del propio usuario, por definición); `/v1/stats` no tiene rango máximo (quienes lo llaman piden ≤ 7–30 días; un límite de unos 400 días es un posible refuerzo futuro); `runDailyDigest` carga a todos los usuarios candidatos cada 15 min (adecuado para decenas de usuarios).
- **Normalización**: `meals` no guarda totales; los totales se calculan a partir de `meal_items`. `water` es una fila por usuario por día. No se encontraron problemas.

## Parte B — Errores reportados

| # | Estado | Causa raíz | Corrección |
|---|---|---|---|
| 1 La retención de fotos de 30d nunca se aplicaba | **Corregido** | `photo_retention='30d'` se guardaba pero nada actuaba sobre ese valor. | Nuevo `POST /v1/photos/expire` en **meal-log-svc** (`apps/meal-log-svc/src/index.ts:200`, limpia `photo_key` en las comidas de ese usuario con `created_at < before`, bajo RLS) y en **vision-svc** (`apps/vision-svc/src/index.ts:148` más `deleteUserPhotosBefore` en `storage.ts`: elimina los objetos bajo `u/{userId}/` anteriores a `before`, nunca el avatar, y rechaza valores de `before` de menos de 24 h como medida de seguridad). Lo orquesta `apps/web/src/lib/retention.ts` (`runPhotoRetention`): para cada usuario cuya retención no es `forever`, llama a ambos servicios **con el propio JWT interno de ese usuario**, de modo que los servicios siguen tomando el userId solo del token. Los usuarios con `none` se incluyen para barrer fotos huérfanas. Se expone en `apps/web/src/app/api/cron/photo-retention/route.ts` (bearer CRON_SECRET; verificación compartida en `src/lib/cron-auth.ts`, usada también por `daily-digest`). El contenedor cron (`infra/docker-compose.prod.yml:59-65`) ahora también lo llama cada 6 h. Verificado localmente: 200 con `{users:12,…,failed:0}`; un secreto incorrecto recibe 401. |
| 2 La alerta de presupuesto contaba dos veces la comida autoguardada | **Corregido** | La comida se autoguarda antes de la revisión, así que `dayConsumed` y `weekConsumed` ya la incluyen, y `BudgetCheck` volvía a sumar `meal`. | `getBudget(user, date, excludeMealId)` resta las kcal de esa comida de su día (`apps/web/src/lib/budget.ts:29-42`). `/api/budget?exclude=<uuid>` (`api/budget/route.ts:10-13`). La página de revisión envía `draft.meal_id` (`revisar/page.tsx`, `useEffect` del presupuesto). |
| 3 Textos de privacidad inexactos con modelos en la nube / estimaciones de IA | **Corregido** | Los textos decían "procesado en tu servidor / no se envía a terceros", pero producción usa Ollama en la nube (`ALLOW_CLOUD_MODELS=true`). La política también decía que la IA nunca inventa calorías, pero ahora se usan estimaciones de la IA, marcadas como "estimado". | es/en/pt `log.ts:4,58` (`privateBadge`, `privacyNote`), `profile.ts:35` (`bannerText`), sección `ai` de privacidad en `auth.ts` y `aiBody` del consentimiento (mencionan las estimaciones de IA marcadas como "estimado"), texto de versión de la política cambiado a 1.3. **`CONSENT_VERSION` subió de 1.2 a 1.3** (`apps/web/src/lib/consent.ts`), así que **todos los usuarios verán `/consentimiento` y deberán aceptar de nuevo**. |
| 4 verify.sh llama a `/v1/whoami` | **Corregido** | El endpoint se eliminó. | `scripts/verify.sh:22-33` ahora usa `/v1/profile`: sin token da 401; un token válido de un usuario sin datos da 200 con `profile:null` (`?userId=otro` se ignora); un token alterado da 401. |
| 5 `.env.example` desactualizado | **Corregido** | `TEXT_MODEL`, `AUTH_SECRET`, `INTERNAL_JWT_*_PATH` sin uso; faltaban variables de web. | `.env.example` reescrito solo con nombres y valores de ejemplo. `APP_ENV` se mantiene al inicio. Se agregaron `APP_URL`, `SMTP_URL`, `MAIL_FROM`, `CRON_SECRET`, `DIGEST_HOUR`, `ALLOW_CLOUD_MODELS`, `S3_*`. Las opcionales `TEXT_MODEL_LOCAL`, `TIPS_MODEL`, `OLLAMA_MODEL_FALLBACK` y `OLLAMA_API_KEY` están **comentadas**, porque un valor vacío anularía el respaldo `??` en `ollama.ts`/`tips.ts`. |
| 6 El inicio de sesión con código ignoraba el bloqueo por contraseña | **Corregido** | `requestLink`, `verifyCode` e `issueCode` nunca leían `users.locked_until`. | `apps/web/src/app/login/actions.ts`: `requestLink` no emite código mientras la cuenta está bloqueada (respuesta genérica, ver H-03); `verifyCode` devuelve el mensaje de bloqueo mientras dure (≈línea 114). Brecha restante: un enlace mágico emitido **antes** del bloqueo todavía se puede canjear en `auth/verify/actions.ts` (TTL de 15 min). Se deja así. |
| 7 error.tsx siempre decía "la app se actualizó" | **Corregido** | Una sola pantalla genérica para todos los errores. | `apps/web/src/app/error.tsx`: "actualizada / recargar" solo para `UnrecognizedActionError`, `ChunkLoadError` o un mensaje "Server Action … was not found". En otro caso muestra un error genérico localizado con un botón **Reintentar** y una referencia digest. Usa la prop `retry()` de Next 16.5, el sucesor documentado de `reset()` (ver `node_modules/next/dist/docs/.../error.md`). Claves nuevas `common.failed.{title,body,ref}` en es/en/pt. |
| 8 Comentarios desactualizados | **Corregido** | Los comentarios afirmaban un cambio de contraseña forzado y limitación de frecuencia con Redis. | `packages/db/src/seed-admin.ts:1-5`, `scripts/prod-setup.sh:78`, `apps/web/src/app/(app)/layout.tsx:10`, `packages/db/src/schema/auth.ts` (comentario de `mustChangePassword`), comentario de límite de frecuencia en `login/actions.ts`. El inalcanzable `redirect(u.mustChangePassword ? "/crear-clave" : "/")` pasó a ser `redirect("/")`. |
| 9 Los análisis fallidos dejaban la foto en el almacenamiento | **Corregido** | La rama `catch` de `/v1/analyze` solo registraba en el log. | `apps/vision-svc/src/index.ts:56`: `deletePhoto(photoKey)` en caso de fallo (mejor esfuerzo, registrado). El barrido de retención también elimina cualquier resto. |

### Alcance adicional (coordinador): seguridad del login y autoguardado
| ID | Estado | Corrección |
|---|---|---|
| H-01 fuerza bruta sobre el código de 4 dígitos a través de varios tokens | **Corregido** | `codeFailures24h(email)` = `SUM(attempts)` sobre los `login_tokens` de ese correo en las últimas 24 h (persistente, indexado). Después de un código incorrecto, si el total es ≥ 10: se invalidan todos los tokens abiertos, `users.locked_until = now + 60 min` (`CODE_LOCK_MINUTES`), y se escribe `audit(…, "login_code_locked")`. Mientras el total sea ≥ 10, `requestLink`, `verifyCode` y la ruta de código del primer inicio de sesión rechazan (`login/actions.ts` ≈ líneas 67, 117, 128, 190). |
| H-02 limitador en memoria | **Corregido** | Los límites por correo ahora viven en la BD: como máximo 5 códigos emitidos por correo cada 15 min (`codesIssuedRecently`, cuenta `login_tokens.created_at`). Las solicitudes rechazadas no crean filas, así que el bloqueo siempre termina 15 min después del 5.º código. Los límites por IP siguen en memoria, pero `limited()` ya no registra los intentos rechazados, así que los reintentos no pueden extender un bloqueo indefinidamente (`login/actions.ts:27`). Se eliminaron los límites separados en memoria por correo `first:` y `pw:`: los cubren los límites en la BD y el bloqueo persistente por contraseña (10 fallos → 15 min). |
| H-03 enumeración de cuentas | **Corregido** | `requestLink` devuelve el mismo `{ok:true}` ("Si el correo tiene acceso a K-AI, enviamos un código de 4 dígitos a …", nuevo `codeSentPrefix` en es/en/pt) para correos desconocidos, bloqueados o con bloqueo temporal, para correos con límite de frecuencia y cuando no se dio invitación. Los errores específicos solo se mantienen cuando se proporcionó un código de invitación. En `loginWithPassword`, una cuenta sin contraseña devuelve el mismo `badCredentials` que una contraseña incorrecta. Todas las respuestas de credenciales incorrectas tienen la misma forma, y el texto ahora sugiere entrar con un código. scrypt sigue ejecutándose en cada intento, así que el tiempo de respuesta se mantiene constante. **Residual**: después de 10 contraseñas incorrectas, una cuenta existente muestra el mensaje de bloqueo y una inexistente no. Este oráculo tiene límite de frecuencia por IP; no se cambió. |
| H-04 respaldo del autoguardado | **Corregido** | `revisar/actions.ts:50-63`: PUT → POST solo ante **404**; cualquier otro error devuelve `saveFailed` (sin comidas duplicadas). `discardMeal` (`:73-83`) solo redirige cuando el DELETE tiene éxito o devuelve 404; en otro caso devuelve el nuevo `log.review.discardFailed` (es/en/pt), que la página de revisión muestra. |

## Parte C — Usabilidad, valores fijos en el código, responsive

### Corregido
- El zoom con pellizco estaba deshabilitado (`maximumScale: 1`), lo que incumple WCAG 1.4.4. Se eliminó (`app/layout.tsx`). Los inputs tienen 16px, así que iOS sigue sin hacer zoom automático al enfocar.
- Áreas táctiles: los botones de idioma del login pasaron de 36px a 44px de alto (`login/page.tsx:22`). El enlace a la política de privacidad medía 15px de alto y ahora tiene un área táctil de ≥ 39px (`:45`). El botón de cerrar del banner PWA pasó de 32px a 44px (`components/pwa.tsx:41`).
- Pantalla de error: `role="alert"`, íconos decorativos con `aria-hidden` y reintento real (punto 7).
- Paso de código del login: la redacción es precisa para la anti-enumeración (H-03). Los descartes fallidos ahora muestran un aviso en lugar de fallar en silencio (H-04).

### Valores fijos en el código
- El color de tema `#F2F3EF` estaba duplicado en `layout.tsx` y `manifest.ts`. Ahora es `THEME_BG` en `src/lib/theme.ts`, documentado como reflejo de `--color-bg` (los metadatos no pueden usar variables CSS).
- Las unidades literales `kcal` y `g` ahora son `t.common.kcal` / `t.common.grams` (`comida/[id]/editor.tsx:65,71,74`, `components/meal-card.tsx:37`).
- La verificación de autenticación del CRON estaba duplicada y ahora es compartida (`lib/cron-auth.ts`).
- Revisados y dejados como están: la URL de la API de USDA (constante pública), el valor por defecto de Ollama `127.0.0.1:11434` (existe sobrescritura por variable de entorno), la zona horaria por defecto `America/Mexico_City` (valor por defecto en la BD más `lib/login.ts`) y el placeholder de invitación `KAI-XXXX-XXXX` (formato, no idioma).
- **Pendiente**: el nombre y la descripción de `manifest.ts` están fijos en español (podrían venir de `getDictFor(DEFAULT_LOCALE)`). `password-form.tsx` duplica `MIN_PASSWORD = 8` porque `lib/password.ts` es `server-only` (un pequeño módulo compartido de constantes lo resolvería). Los mensajes de error de los servicios (textos de `HTTPException` en vision-svc) están en español, pero web los asigna a textos de i18n.

### Pendiente (más grande, no se hizo aquí)
- Los botones de regresar de varias pantallas miden 40×40 (`size-10`, 9 lugares). Eso cumple WCAG 2.5.8 (24px) pero no el objetivo de 44px de Apple HIG / WCAG AAA.
- Los enlaces mágicos emitidos antes de un bloqueo de cuenta todavía se pueden canjear (residual del punto 6).
- El oráculo de enumeración por el mensaje de bloqueo en el login con contraseña (residual de H-03).
- `/v1/stats` podría limitar el rango de fechas.

### Responsive (Playwright, Chromium, `/login`)
| Viewport | Resultado |
|---|---|
| 390×844 | Diseño móvil a todo lo ancho, sin desbordamiento horizontal. |
| 820×1180 (tablet) | Marco de teléfono `.app-shell` de 430px de ancho, centrado (x = 195), con bordes redondeados y sombra; el contenido cabe; pie de página en la parte inferior del marco. |
| 1440×900 (escritorio) | Marco de 430×852, centrado (x = 505); el contenido se desplaza dentro del marco como está diseñado; sin desbordamiento. |

Verificación funcional: solicitar un código para `nobody-qa@example.com` muestra la pantalla genérica de código "Si el correo tiene acceso a K-AI…", y no se envía ningún correo.
