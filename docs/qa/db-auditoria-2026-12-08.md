# Auditoria de base de datos - 2026-12-08

Alcance: esquemas en `packages/db/src/schema/*`, migraciones, consultas de `apps/*-svc` y `apps/web/src/lib`. Solo lectura de codigo; no se ejecuto nada contra ninguna BD.

## Hallazgos

| # | Hallazgo | Impacto | Estado |
|---|----------|---------|--------|
| 1 | `profile.targets` sin unicidad en `(user_id, from_date)`; `PUT /v1/profile` y `POST /v1/weights` hacian delete+insert (revision de codigo, item 5). | Dos peticiones simultaneas insertan dos metas el mismo dia; `findLast` y `limit 1` leen una u otra segun el orden. | Corregido (0014): se deduplica, el indice `targets_user_from` pasa a unico y ambos endpoints usan upsert (`ON CONFLICT (user_id, from_date)`). |
| 2 | `auth.sessions` sin indice por `expires_at`; la purga del cron hace `DELETE ... WHERE expires_at < now()`. | Seq scan en cada ejecucion; crece con las sesiones. | Corregido (0014): `sessions_expires_idx`. |
| 3 | `auth.login_tokens`: la purga filtra solo por `created_at`; el indice existente es `(email, created_at)` y no sirve. | Seq scan en la purga. | Corregido (0014): `login_tokens_created_idx`. |

## Revisado y correcto (sin cambios)

- Indices de acceso: `meals(user_id, local_date)`, `meal_items(meal_id)`, `water` y `weights` con unique `(user_id, fecha)` (cubren filtro y orden), `jobs(user_id, created_at)`, `audit_log` por `(actor_id, at)`, `at desc`, `(action, at)`, `request_id`; `login_tokens(email, created_at)`; `sessions(user_id)` y `token_hash` unico; `push_subscriptions(user_id)` y `endpoint` unico.
- RLS: todas las tablas de datos de usuario tienen `enableRLS` y la politica `owner_only` (`user_id = current_setting('app.user_id')`) con `USING` y `WITH CHECK`; `meal_items` lleva `user_id` propio, asi que la politica no depende de un join.
- N+1: la lista diaria de comidas carga los items con una sola consulta `IN (...)`; el historial usa `groupBy` agregado; el export hace una consulta por tabla; `GET /v1/weights` obtiene pesos y metas en dos consultas, no una por peso.
- Bucles por usuario (`runDailyDigest`, `runPush`, `runPhotoRetention`): una consulta de candidatos y luego un UPDATE atomico por usuario que lo procesa. Es inherente a que cada usuario tenga su zona horaria y su envio (SMTP, web-push, llamadas HTTP); no es un N+1 evitable con SQL. Con el volumen actual es aceptable.

## Pendiente / recomendaciones (no aplicadas, bajo riesgo hoy)

- `meals.created_at` / `photo_key` en la expiracion de fotos: la consulta ya filtra por usuario via RLS y `meals_user_day`; un indice parcial solo compensaria con muchos miles de comidas por usuario.
- Revisar con `EXPLAIN` en produccion cuando haya volumen real: `activity.ts` (auditoria con `leftJoin` a usuarios) y el filtro por `status`/`daily_email` en el candidato del digest (hoy tabla `users` pequena, seq scan barato).

## Archivos

- Nueva migracion `packages/db/migrations/0014_db_audit_indexes.sql`, entrada en `meta/_journal.json` y `meta/0014_snapshot.json` (convencion del repo: un snapshot por migracion).
- Esquema: `packages/db/src/schema/profile.ts`, `packages/db/src/schema/auth.ts`.
- Consultas: `apps/profile-svc/src/index.ts` (upsert de metas).
