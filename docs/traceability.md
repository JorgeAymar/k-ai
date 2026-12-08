# Trazabilidad

Todo lo que cambia datos o afecta la seguridad queda registrado en `auth.audit_log`, y cada petición lleva un id de correlación que se puede seguir de web a los servicios.

## Qué se registra

El catálogo está en `apps/web/src/lib/audit-actions.ts`.

| Grupo | Acciones |
|---|---|
| Acceso | `login_password`, `login_code`, `login` (enlace), `login_failed`, `login_code_requested`, `login_code_sent`, `login_locked`, `login_code_locked`, `rate_limited`, `session_create`, `account_create`, `logout`, `logout_all`, `logout_others`, `password_set` |
| Cuenta | `consent`, `onboarding_complete`, `profile_update` (perfil u objetivo), `name_update`, `avatar_update`, `avatar_remove`, `photo_retention_change`, `language_change`, `timezone_sync`, `daily_email_on`, `daily_email_off`, `push_on`, `push_off`, `unsubscribe`, `export`, `delete_account` |
| Comidas y registros | `meal_analyze`, `meal_describe`, `meal_autosave`, `meal_create`, `meal_update`, `meal_delete`, `meal_discard`, `water_set`, `weight_add` |
| Correos | `email_login_code`, `invite_email` (histórica), `access_email`, `welcome_email`, `email_daily`, `push_morning`, `push_evening`, `push_expired` |
| Administración | `invite_create`, `invite_resend`, `invite_revoke` (históricas), `user_authorize`, `user_block`, `user_unblock`, `user_delete`, `admin_denied`, `activity_export`, `admin_seed` |
| Sistema | `cron_digest`, `cron_push`, `cron_retention` (con conteos), `cron_denied`, `service_error`, `server_error` |

`login_password`, `password_set`, `login_locked`, `login_code_sent` y `admin_seed` son históricos: ya no se generan (K-AI no usa contraseñas), pero `/admin/actividad` los sigue mostrando.

## Campos

| Campo | Contenido |
|---|---|
| `at` | fecha y hora |
| `actor_id` | id de quien actuó; `NULL` si no hay sesión o es una tarea |
| `action` | una de las acciones de arriba |
| `target` | id del objeto (comida, usuario), versión de consentimiento o `email:<16 hex de SHA-256>` cuando no hay cuenta |
| `outcome` | `ok`, `error` o `denied` |
| `source` | `web`, `cron` o `system` |
| `request_id` | id de correlación de la petición |
| `meta` | JSON pequeño: motivo, código de error, estado HTTP, servicio, ruta, modelo, latencia, conteos |
| `ip_hash` | primeros 16 caracteres hex del SHA-256 de la IP |

**Nunca** se guardan códigos, tokens, correos en claro, textos de correos, nombres de alimentos, pesos, vasos de agua ni fotos. `meta` solo admite las claves de la lista permitida de `lib/audit.ts`.

Auditar nunca rompe la acción: si falla la escritura, web imprime `{"level":"error","msg":"audit failed",...}` y sigue. Los rechazos sin sesión tienen un tope por IP (60 por acción cada 15 minutos) para que nadie llene la tabla.

## Cómo seguir una petición

1. `proxy.ts` genera el id (descarta el que envíe el cliente) y lo devuelve en la cabecera `x-request-id`.
2. `lib/svc.ts` lo envía a los servicios. Cada servicio escribe un registro JSON por petición (`service`, `requestId`, `method`, `path`, `status`, `ms`, `userId`) y devuelve la cabecera.
3. Las filas de auditoría llevan el mismo id.

Con una "Referencia" que alguien vea en la pantalla de error:

- Búscala en **Administración → Actividad** (campo "Id de petición o referencia"). Si el fallo fue de un servicio, la referencia es el id de la petición; si fue otro error del servidor, es el `digest` de la fila `server_error`, que a su vez muestra el id.
- Busca ese id en los logs de los servicios: `docker compose logs | grep <id>`.

## Vista de administración

`/admin/actividad`: lo más reciente primero, 50 por página, filtros por tipo, persona (lo que hizo y lo que se hizo sobre su cuenta), resultado e id de petición, horas en la zona del administrador y descarga CSV (máximo 10 000 filas). Solo administradores: la página redirige y `/api/admin/activity` responde 404 al resto.

## Integridad, retención y privacidad

- La tabla es de solo añadir: el rol de web (`svc_auth`) no tiene `UPDATE` ni `DELETE`, y un trigger lo impide aunque se vuelvan a conceder permisos. Solo hay dos funciones: `auth.audit_purge(días)` y `auth.audit_anonymize(...)` (únicamente para cuentas ya borradas).
- La tarea de retención (cada 6 h) borra lo anterior a `AUDIT_RETENTION_DAYS` días (por defecto 365, mínimo 30). Si se cambia, hay que actualizar la política de privacidad, que menciona 365 días.
- Al borrar una cuenta la traza se conserva anonimizada: `actor_id` no es clave foránea, sus filas pasan a un id aleatorio y pierden `ip_hash` y la referencia al correo.
- La exportación de datos incluye las filas donde la persona es el actor (`activity`).

## Lo que no queda en este registro

- Lecturas (ver las comidas del día, fotos, buscar alimentos): solo en los logs de los servicios.
- Acciones solo del dispositivo (instalar la PWA, uso sin conexión).
- Peticiones sin sesión que `proxy.ts` redirige a `/login`; al pedir el código sí se registra.
- Cambios hechos directamente en la base de datos o en el servidor (migraciones, SQL manual).
