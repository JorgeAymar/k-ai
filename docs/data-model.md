# Modelo de datos

- **Fuente de verdad:** `packages/db/src/schema/*.ts` (Drizzle) y las migraciones SQL en `packages/db/migrations/` (aplicadas en el orden de `meta/_journal.json`).
- **Base de datos:** una base de datos Postgres, `kai`, con cinco esquemas, uno por componente.
- **Claves primarias:** UUIDv7, generadas en el código de la aplicación (`uuidv7()`), no por valores por defecto de Postgres.

| Esquema | Accedido por | Rol | RLS |
|---|---|---|---|
| `auth` | web | `svc_auth` | no |
| `profile` | profile-svc | `svc_profile` | sí, FORCE |
| `meal_log` | meal-log-svc | `svc_meal_log` | sí, FORCE |
| `vision` | vision-svc | `svc_vision` | sí, FORCE |
| `nutrition` | nutrition-svc | `svc_nutrition` | no (datos públicos) |

Todas las tablas con RLS comparten la política `owner_only`:

```sql
CREATE POLICY owner_only ON <table> AS PERMISSIVE FOR ALL TO public
  USING      (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);
```

**No hay claves foráneas entre esquemas**. Por ejemplo, `meal_log.meals.user_id` no referencia a `auth.users`. La consistencia entre esquemas (por ejemplo, al eliminar una cuenta) se maneja con web llamando a `DELETE /v1/me` de cada servicio.

## `auth` (web)

### `auth.users`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `email` | text, unique, not null | se guarda en minúsculas |
| `name` | text | de 1 a 40 caracteres cuando se define desde la interfaz |
| `role` | enum `auth.role` (`user`, `admin`) | por defecto `user` |
| `status` | enum `auth.user_status` (`active`, `blocked`) | por defecto `active` |
| `timezone` | text | por defecto `America/Mexico_City`. Se define al crear la cuenta desde el navegador (campo `tz`) y se valida contra `Intl.supportedValuesOf("timeZone")`. |
| `locale` | text | por defecto `es`. Uno de `es`, `en`, `pt`. |
| `consent_version`, `consent_at` | text, timestamptz | versión aceptada de la política de privacidad (actual: `1.2`, en `apps/web/src/lib/consent.ts`) |
| `photo_retention` | enum `auth.photo_retention` (`none`, `30d`, `forever`) | por defecto `30d` |
| `password_hash` | text | `scrypt$N$r$p$salt$hash`; `NULL` = sin contraseña |
| `password_updated_at` | timestamptz | |
| `must_change_password` | boolean | por defecto false. Lo activa `seed-admin.ts`; se desactiva con cualquier inicio de sesión por código o enlace mágico, y con `savePassword`. |
| `failed_logins` | integer | por defecto 0 |
| `locked_until` | timestamptz | bloqueo temporal tras intentos fallidos de contraseña |
| `daily_email` | boolean | por defecto true |
| `last_digest_on` | date | fecha local en que el correo diario se reclamó o envió por última vez |
| `avatar_updated_at` | timestamptz | `NULL` = sin avatar; también se usa para invalidar la caché |
| `last_login_at` | timestamptz | `NULL` = nunca ha iniciado sesión (esto activa el código del primer inicio de sesión) |
| `created_at` | timestamptz | por defecto now() |

### `auth.invites`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `code_hash` | text, unique | SHA-256 de `KAI-XXXX-XXXX`; el código en claro nunca se guarda |
| `email` | text | si está definido, solo este correo puede usar la invitación |
| `note` | text | etiqueta libre, hasta 60 caracteres |
| `revoked_at`, `created_at` | timestamptz | |
| `created_by` | uuid → `auth.users.id` | `ON DELETE SET NULL` |
| `expires_at` | timestamptz, not null | de 1 a 30 días después de su creación (por defecto 7) |
| `used_by` | uuid → `auth.users.id` | `ON DELETE SET NULL` |
| `used_at` | timestamptz | |

### `auth.login_tokens` (códigos y enlaces mágicos)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | también es la sal de `code_hash` |
| `token_hash` | text, unique | SHA-256 del token de 32 bytes del enlace mágico |
| `code_hash` | text | `sha256("<id>:<4-digit code>")` |
| `attempts` | integer | intentos con código incorrecto (máx. 5) |
| `email` | text, not null | |
| `invite_id` | uuid → `auth.invites.id` | `ON DELETE SET NULL` |
| `expires_at` | timestamptz | creación + 15 min |
| `used_at` | timestamptz | se define al canjearse, o cuando se emite un código más reciente para el mismo correo |

### `auth.sessions`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `token_hash` | text, unique | SHA-256 del valor de la cookie |
| `user_id` | uuid → `auth.users.id` | `ON DELETE CASCADE`; índice `sessions_user_idx` |
| `user_agent` | text | primeros 200 caracteres |
| `created_at`, `last_seen_at` | timestamptz | `last_seen_at` se actualiza como máximo cada 10 min |
| `expires_at` | timestamptz | creación + 30 días |

### `auth.audit_log`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `actor_id` | uuid | sin FK; `NULL` cuando el usuario elimina su propia cuenta |
| `action` | text | ver la lista más abajo |
| `target` | text | por ejemplo, un id de invitación, un id de usuario, una versión de consentimiento o los primeros 8 caracteres del id de un usuario eliminado |
| `ip_hash` | text | primeros 16 caracteres hexadecimales del SHA-256 de la primera dirección de `X-Forwarded-For` |
| `at` | timestamptz | índice `audit_actor_idx (actor_id, at)` |

Acciones que escribe el código: `login`, `login_code`, `login_password`, `login_code_sent`, `login_locked`, `password_set`,
`consent`, `welcome_email`, `export`, `delete_account`, `daily_email_on`, `daily_email_off`, `avatar_update`, `avatar_remove`,
`logout_all`, `logout_others`, `invite_create`, `invite_email`, `invite_resend`, `invite_revoke`, `user_block`, `user_unblock`, `user_delete`.

## `profile` (profile-svc)

| Tabla | Columnas | Restricciones |
|---|---|---|
| `profiles` | `user_id` uuid PK; `sex` enum (`female`, `male`); `birth_year` smallint; `height_cm` real; `activity` enum (`sedentary`, `light`, `moderate`, `active`, `very_active`); `goal` enum (`lose`, `maintain`, `gain`); `weekly_rate_kg` real, por defecto 0.5; `target_weight_kg` real; `updated_at` | RLS |
| `weights` | `id`; `user_id`; `date` date; `kg` real | unique `(user_id, date)`; RLS |
| `targets` | `id`; `user_id`; `kcal`, `protein_g`, `carbs_g`, `fat_g` smallint; `water_glasses` smallint, por defecto 8; `from_date` date | índice `(user_id, from_date)`; RLS. El `from_date` más reciente es el objetivo vigente. |

## `meal_log` (meal-log-svc)

| Tabla | Columnas | Restricciones |
|---|---|---|
| `meals` | `id`; `user_id`; `eaten_at` timestamptz; `local_date` date (el día en la zona horaria del usuario); `type` enum (`breakfast`, `lunch`, `dinner`, `snack`); `source` enum (`photo`, `barcode`, `search`, `text`, `manual`); `title` text; `photo_key` text; `created_at` | índice `meals_user_day (user_id, local_date)`; RLS |
| `meal_items` | `id`; `meal_id` → `meals.id` (`ON DELETE CASCADE`); `user_id`; `name`; `grams`, `kcal`, `protein_g`, `carbs_g`, `fat_g` real; `food_ref` text (`local:*`, `usda:*`, `ai-estimate` o null); `ai_confidence` real; `user_edited` boolean | índice `items_meal`; RLS |
| `water` | `user_id`; `local_date`; `glasses` smallint, por defecto 0 | unique `water_user_day (user_id, local_date)`; RLS |

Los valores de los elementos son absolutos (kcal y macros para los gramos indicados). No son valores por cada 100 g.

## `vision` (vision-svc)

| Tabla | Columnas | Restricciones |
|---|---|---|
| `jobs` | `id`; `user_id`; `status` enum (`queued`, `running`, `done`, `failed`; hoy solo se escriben `done` y `failed`); `image_key` text; `result` jsonb (el `VisionResult` del modelo); `model`; `latency_ms`; `error` (primeros 300 caracteres); `created_at` | índice `(user_id, created_at)`; RLS |

Se escribe una fila solo por cada análisis de foto, no de texto. Las filas se eliminan únicamente con `DELETE /v1/me`.

## `nutrition` (nutrition-svc)

| Tabla | Columnas | Restricciones |
|---|---|---|
| `foods_cache` | `id`; `source` enum (`usda`, `off`, `custom`; solo se escribe `usda`); `external_id` text (`q:<normalized query>`); `name` text (contiene el `fdcId` de USDA); `per100g` jsonb `{kcal, protein_g, carbs_g, fat_g}`; `fetched_at` | unique `(source, external_id)` |

No hay expiración: un resultado en caché se reutiliza para siempre.

## Migraciones

| # | Archivo | Cambio |
|---|---|---|
| 0000 | `0000_init.sql` | Esquemas, enums, todas las tablas base, índices, `ENABLE ROW LEVEL SECURITY` y políticas `owner_only` |
| 0001 | `0001_grants.sql` | Permisos DML por rol `svc_*` sobre su propio esquema, uso de secuencias, `REVOKE CREATE` |
| 0002 | `0002_sessions.sql` | `auth.login_tokens`, `auth.sessions` |
| 0003 | `0003_sessions_grants.sql` | Vuelve a otorgar permisos sobre `auth` a `svc_auth`, para cubrir las tablas nuevas |
| 0004 | `0004_admin.sql` | `invites.email`, `note`, `revoked_at`, `created_at`; `users.last_login_at` |
| 0005 | `0005_otp_daily_email.sql` | `login_tokens.code_hash`, `attempts`; `users.daily_email`, `last_digest_on` |
| 0006 | `0006_force_rls.sql` | `FORCE ROW LEVEL SECURITY` en las 7 tablas con RLS |
| 0007 | `0007_passwords.sql` | `users.password_hash`, `password_updated_at`, `failed_logins`, `locked_until` |
| 0008 | `0008_must_change_password.sql` | `users.must_change_password` |
| 0009 | `0009_avatar.sql` | `users.avatar_updated_at` |

Para ejecutar las migraciones:

- `packages/db/src/migrate.ts` usa el migrador de Drizzle con `DATABASE_ADMIN_URL`.
- Desarrollo: `scripts/db-setup.sh`.
- Producción: el contenedor `migrate`, ejecutado por `scripts/prod-setup.sh`.
- `pnpm --filter @kai/db db:generate` crea una nueva migración a partir de los cambios en el esquema (drizzle-kit).

Cuando agregues una tabla nueva a un esquema, asegúrate de que el rol `svc_*` correspondiente reciba permisos sobre ella, como hizo la migración 0003 para `auth`.
`GRANT ... ON ALL TABLES` solo cubre las tablas que existen en el momento en que se ejecuta.
