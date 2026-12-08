# Campos y tablas de BD sin uso (Fase 4b, 2026-12-08)

Auditoría de solo lectura. Método: búsqueda de cada columna (camelCase y snake_case) en `apps/*` y `packages/*` (excluidos tests, `node_modules`) y revisión de las migraciones. No se eliminó nada ni se tocó ninguna base de datos.

Leyenda de uso: **sin uso** = ninguna referencia en código (solo esquema y migraciones); **solo escritura** = se inserta o actualiza, nunca se lee; **solo lectura** = se lee pero nada la escribe (salvo el valor por defecto).

## 1. Sin uso en código (candidatas claras)

| tabla.campo | uso | recomendación | riesgo de eliminar |
|---|---|---|---|
| auth.users.password_hash | sin uso. Solo `0007_passwords.sql` y el esquema. Login por contraseña eliminado. | Eliminar (migración nueva `DROP COLUMN`) | Bajo. Hay datos antiguos de hash scrypt en la columna: se pierden de forma irreversible (es lo deseado). |
| auth.users.password_updated_at | sin uso (igual que la anterior) | Eliminar junto con password_hash | Bajo |
| auth.users.must_change_password | sin uso. Solo `0008` y el esquema. | Eliminar | Bajo |
| auth.users.failed_logins | sin uso. El bloqueo actual usa `locked_until` y `login_tokens.attempts`. | Eliminar | Bajo |
| auth.login_tokens.invite_id | sin uso. Solo FK en `0002_sessions.sql` y esquema. | Eliminar (primero la FK) | Bajo |
| auth.invites (tabla completa: id, code_hash, email, note, revoked_at, created_at, created_by, expires_at, used_by, used_at) | sin uso. Ningún `select/insert/update` en apps. Solo hay un comentario en `admin/actions.ts` ("invitaciones históricas") y claves de i18n/audit_log (`invite_create`, etc.) para filas históricas de auditoría. | Eliminar la tabla tras quitar `login_tokens.invite_id`. Conservar las claves i18n de `audit_log` mientras existan filas antiguas. | Medio-bajo. Pierde el historial de invitaciones (si importa, exportar antes). Revisar `0001_grants.sql`/`0006_force_rls.sql`, que pueden tener GRANT sobre la tabla. |
| nutrition.foods_cache.fetched_at | solo valor por defecto (`now()`). Nunca se lee: no hay TTL ni caducidad de la caché. | Conectar (usar para caducar entradas USDA) o documentar como auditoría de origen | Bajo |

## 2. Solo escritura (se guarda, nunca se muestra ni exporta ni se consulta)

| tabla.campo | uso | recomendación | riesgo de eliminar |
|---|---|---|---|
| vision.jobs.status | se inserta ("done"/"failed") en `vision-svc/src/index.ts`; solo se lee en el borrado de cuenta (por user_id) | Documentar: la tabla es un registro técnico de análisis | Bajo |
| vision.jobs.image_key, result, model, latency_ms, error | solo `INSERT` (index.ts líneas ~52-61) y `DELETE` por user_id al borrar la cuenta. No hay `SELECT` en ninguna parte. | Decidir: (a) documentar como telemetría/depuración de IA (útil para el benchmark) o (b) eliminar la tabla. Si se conserva, añadir purga por antigüedad. `result` guarda contenido derivado de fotos del usuario: tratarlo como dato personal en export y borrado. | Medio. Es la única traza de fallos de visión; `error` y `latency_ms` sirven para depurar. No exporta el usuario (revisar si el derecho de acceso lo exige). |
| vision.jobs.created_at | solo valor por defecto | Igual que arriba | Bajo |
| profile.profiles.updated_at | se escribe al actualizar el perfil (`profile-svc`); no se lee | Documentar (marca de auditoría) | Bajo |
| auth.users.last_login_at | se escribe en 3 sitios; se lee en admin (lista de usuarios) y en `login.ts` (primera zona horaria). Con uso. | Ninguna | n/a |

## 3. Con uso parcial (leídos solo por exportación, admin o limpieza; no es un hueco)

| tabla.campo | uso | recomendación | riesgo |
|---|---|---|---|
| auth.audit_log.ip_hash | escrito en `lib/audit.ts` (hash truncado); leído solo en `api/export` y anonimizado en la función SQL de `0011_audit_trace.sql`. La UI de admin no lo muestra. | Mantener y documentar (finalidad: antiabuso). Valorar un tope de retención. | Alto si se elimina: la función SQL de borrado/anonimización de la cuenta lo referencia, rompería la migración 0011 al reaplicarse. |
| auth.audit_log.request_id | escrito, mostrado en admin/actividad y exportado | Ninguna | n/a |
| auth.sessions.user_agent, last_seen_at | escritos en `lib/session.ts`; mostrados en Privacidad (dispositivos) | Ninguna | n/a |
| auth.push_subscriptions.user_agent | escrito en push-actions; mostrado en Privacidad y exportado | Ninguna | n/a |
| auth.users.last_digest_on, last_push_morning_on, last_push_evening_on | leídos y escritos en `digest.ts` y `push-core.ts` (control de un envío por día). Son internos, no hay UI. | Mantener | n/a |
| auth.users.avatar_updated_at, consent_version, consent_at, photo_retention, daily_email | con uso completo (formularios, exportación, cron de retención) | Ninguna | n/a |
| auth.login_tokens.used_at, attempts, code_hash | con uso (verificación de código y límites por correo) | Ninguna | n/a |
| meal_log.meals.source, photo_key; meal_items.food_ref, ai_confidence, user_edited | escritos y leídos (meal-log-svc, editor, revisar, exportación). No se encontró uso indebido. | Ninguna | n/a |
| profile.profiles.weekly_rate_kg, target_weight_kg; targets.water_glasses; water.*; weights.* | con uso (onboarding, progreso, digest, push) | Ninguna | n/a |

## Conteos

- Columnas sin uso en código: 6 (`password_hash`, `password_updated_at`, `must_change_password`, `failed_logins`, `login_tokens.invite_id`, `foods_cache.fetched_at`).
- Tablas sin uso: 1 (`auth.invites`, 10 columnas).
- Solo escritura: 7 (`vision.jobs` con 7 columnas útiles: status, image_key, result, model, latency_ms, error, created_at; y `profiles.updated_at`).
- Revisadas con uso: el resto (más de 60 columnas).

## Notas

- Antes de eliminar, grep en migraciones: la migración `0011_audit_trace.sql` (anonimización) referencia `ip_hash`; las columnas de contraseña solo aparecen en `0007`/`0008`. Ninguna función SQL de purga lee las columnas de la sección 1.
- Orden sugerido de eliminación: `login_tokens.invite_id` (y su FK), tabla `invites`, columnas de contraseña de `users`. Hacerlo en una migración numerada nueva y verificar en local; no desplegar hasta que se indique.
- Los tests (`apps/web/tests`) mencionan invitaciones solo para comprobar que se ignoran.
