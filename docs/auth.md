# Autenticación y acceso

K-AI funciona solo con personas autorizadas. La **única** forma de entrar es el código de 4 dígitos (o el enlace) que llega por correo al iniciar sesión. No existen códigos ni enlaces de invitación. Solo pueden entrar el correo de `ADMIN_EMAIL` y los correos que el administrador autorizó en `/admin` (una fila en `auth.users`, activa).

Archivos:

- `apps/web/src/app/login/actions.ts` y `login-form.tsx`: la interfaz de inicio de sesión y sus server actions;
- `apps/web/src/app/auth/verify/`: canje del enlace mágico;
- `apps/web/src/lib/login.ts`, `lib/session.ts`, `lib/crypto.ts`: funciones auxiliares compartidas.

**K-AI no usa contraseñas.** Se entra solo con el código de 4 dígitos (o el enlace) que llega por correo. No hay otra vía de acceso: ni contraseña, ni recuperación de contraseña, ni inicio de sesión social.

Reglas que valen para todo el flujo:

- el código y el enlace **vencen a los 15 minutos** y se pueden usar **una sola vez**;
- cada código admite **5 intentos**; solo vale el más reciente;
- la sesión dura **30 días** y no se extiende;
- **la longitud de 4 dígitos es una decisión aceptada.** El riesgo de adivinarlo (1 entre 10 000 por intento) se compensa con los límites de abajo: 5 intentos por código, 5 códigos cada 15 minutos por correo, 10 incorrectos en 30 min por (correo, IP) que bloquean solo esa IP 30 minutos, 40 incorrectos en 24 horas de cualquier origen que bloquean la cuenta 60 minutos, y límites por IP. No se debe subir la frecuencia de estos límites sin revisar esta decisión.

## Componentes básicos

| Elemento | Implementación |
|---|---|
| Código de 4 dígitos | `randomInt(0, 10000)`, rellenado con ceros. Se guarda como `sha256("<login_token.id>:<code>")`. Es válido durante **15 minutos**. **5** intentos fallidos lo invalidan. |
| Enlace mágico | Un token aleatorio de 32 bytes, guardado como SHA-256. Es válido durante 15 minutos y se puede usar una sola vez. URL: `$APP_URL/auth/verify?token=...`. |
| Emisión de un código | `issueCode()` primero marca como usados todos los tokens sin usar de ese correo, así que **solo funcionan el código y el enlace más recientes**. Se crean juntos un código y un enlace, y se envían en un solo correo. |
| Sesión | Token aleatorio de 32 bytes en la cookie **`kai_session`**: `httpOnly`, `secure` en producción, `sameSite=lax`, `path=/`, duración máxima de **30 días**. La base de datos guarda solo su SHA-256, junto con el user agent y la fecha de vencimiento. |

## Pantalla de inicio de sesión

`/login` tiene un solo flujo (`LoginForm`): correo y luego código. No hay campo ni botón de invitación y `?invite=` se ignora. `?email=` completa el correo.

Las URL antiguas no se rompen: `?modo=activar`, `?modo=recuperar` y `&p=reset` se ignoran, y `/crear-clave` redirige a `/perfil`.

Un selector de idioma (ES / EN / PT) guarda la cookie `kai_lang` durante 1 año.

### 1. Pedir el código (`requestLink`)

1. Al correo se le quitan los espacios sobrantes y se pasa a minúsculas.
2. **Límites:** 15 solicitudes por IP cada 15 minutos (en memoria). Por correo, y guardado en `login_tokens`: 5 códigos cada 15 minutos y 40 códigos incorrectos en 24 horas (tope global; ver el bloqueo por correo + IP más abajo).
3. **Mensajes claros (decisión del dueño):** correo no autorizado (no existe en `users` y no es `ADMIN_EMAIL`) → "Este correo no tiene acceso. Pide al administrador que lo autorice." (auditoría `login_code_requested` denegado, `reason: not_authorized`); cuenta desactivada → "Esta cuenta está desactivada. Contacta al administrador."; cuenta bloqueada por intentos o límite por correo → mensaje neutro "Demasiados intentos. Prueba de nuevo en unos minutos.". El error se muestra en el paso del correo, no se emite código ni señuelo.
   - **Trade-off aceptado:** esto permite enumerar qué correos tienen acceso. El dueño lo aceptó; lo mitigan los límites por IP (15 por 15 min) y por correo. `verifyCode` sigue siendo genérico: no revela si la cuenta existe.
4. `issueCode` envía por correo el código y el enlace. Sin `SMTP_URL` y solo con `APP_ENV=dev`, se imprimen en la consola del servidor y se muestran en pantalla dentro de un recuadro "Modo desarrollo" (ver [operations.md](operations.md#solución-de-problemas)).

### 2. Verificar el código (`verifyCode`)

1. Máximo 30 envíos por IP cada 15 minutos. Se usa el token más reciente, sin usar y sin vencer, de ese correo.
2. El intento se reserva **antes** de comparar, de forma atómica: máximo 5 por código. Un código incorrecto muestra cuántos intentos quedan.
3. **Bloqueo de cuenta (por correo + IP).** Cada código incorrecto se guarda en `auth.login_failures` (correo, huella sha256 de la IP, hora; se purga a los 2 días). Hay dos niveles:
   - **Por (correo, IP):** 10 incorrectos en 30 min (o 20 en 24 h) desde la misma IP bloquean **solo a esa IP** para ese correo (respuesta genérica "Demasiados intentos"; se audita `login_code_locked` con `scope: "ip"`). La persona legítima desde otra IP no se ve afectada. No toca `users.locked_until` ni retira el código/enlace pendiente.
   - **Tope global por correo (respaldo contra fuerza bruta):** 40 incorrectos en 24 h, de cualquier IP (`SUM(attempts)` de `login_tokens`), asignan `locked_until = ahora + 60 min`, retiran los códigos pendientes, auditan `login_code_locked` (`scope: "email"`) y, si la persona ya había entrado alguna vez (`last_login_at` no nulo), le envían un aviso por correo sin código (una vez por bloqueo; auditoría `email_lock_notice`). Mientras haya 40 fallos en la ventana de 24 h no se aceptan más códigos para ese correo: en la práctica el bloqueo dura hasta que los fallos más antiguos salgan de la ventana (hasta 24 h) o el admin lo quite.
   - **Desbloqueo manual:** en Admin → Personas autorizadas aparece "Desbloquear acceso" si la persona está bloqueada: `locked_until` futuro, 40 fallos en 24 h o alguna IP bloqueada. Hay que desbloquear antes de generar un código de respaldo. Limpia `locked_until`, pone a 0 los intentos de sus códigos de las últimas 24 h y borra sus `login_failures`; audita `user_unlock`.
   - **Trade-off (decisión de seguridad D1):** antes, cualquiera que supiera un correo gastaba 10 intentos y bloqueaba a la persona hasta 24 h. Ahora un atacante desde una IP solo se bloquea a sí mismo; para bloquear la cuenta debe sumar 40 fallos, es decir al menos 2 IPs (tope de 20 por IP en 24 h) y sin desbloqueo previo, y la persona recibe aviso y el admin puede desbloquear. A cambio, el límite por IP se puede esquivar con muchas IPs, pero el tope global de 40/24 h acota la fuerza bruta sobre 4 dígitos: como mucho 40 intentos al día sobre 10 000 combinaciones (0,4 %/día por correo), además de 5 por código, 5 códigos por 15 min y los límites por IP. El griefing sostenido con varias IPs sigue siendo posible pero cuesta (un código por intento y mensajes de error), queda auditado y se corta con el desbloqueo del admin. Si hiciera falta más, el siguiente paso es CAPTCHA (D1, descartado por ahora).
   - Constantes en `apps/web/src/app/login/actions.ts`: `IP_MAX_FAILS_30M=10`, `IP_LOCK_MINUTES=30`, `IP_MAX_FAILS_24H=20`, `MAX_CODE_FAILS_24H=40`, `CODE_LOCK_MINUTES=60`.
4. El mensaje de cuenta bloqueada solo lo ve quien escribe el código correcto.
5. Un código correcto se canjea dentro de una transacción, que marca el token como usado y luego llama a `userForToken`:
   - **usuario existente**: debe estar activo y sin bloqueo; se actualiza `last_login_at`;
   - **correo sin usuario**: solo `ADMIN_EMAIL` crea su cuenta (rol `admin`; zona horaria del navegador o `America/Mexico_City`, idioma de `kai_lang` o `Accept-Language`). Cualquier otro correo sin fila devuelve `null` (no se crea nada).
   - **primer acceso de una persona autorizada**: la fila ya existe (activa, sin consentimiento); en ese primer acceso se toma la zona horaria del dispositivo y la persona pasa por el onboarding (consentimiento y datos) como cualquier cuenta nueva.
6. Se crea una sesión, se escribe una fila de auditoría `login_code` y se redirige a `/`.

### 3. Enlace mágico (`/auth/verify`)

El enlace del correo abre una página con un solo botón. El canje ocurre en una server action POST (`verifyLogin`), para que los escáneres de vista previa de enlaces no puedan consumir el token. El resultado es el mismo que con un código correcto:

- se ejecuta `userForToken`, se crea una sesión, se escribe una fila de auditoría `login` y el usuario va a `/`;
- con la cuenta bloqueada, redirige a `/login?error=locked&m=N`;
- un enlace inválido, vencido o ya usado redirige a `/login?error=expired`.

### Columnas y eventos sin uso

Las columnas `password_hash`, `password_updated_at`, `must_change_password` y `failed_logins` siguen en la base de datos pero ya no se leen ni se escriben. Los eventos `login_password`, `password_set`, `login_locked`, `login_code_sent` y `admin_seed` ya no se generan; se conservan para mostrar el historial en `/admin/actividad`.

## Después del inicio de sesión

`apps/web/src/app/(app)/layout.tsx` aplica estas comprobaciones en orden:

1. Si no hay `consent_at`, redirige a `/bienvenida` (onboarding: consentimiento, sexo, datos corporales, actividad, objetivo, resumen).
2. Si `consent_version` es distinto de `CONSENT_VERSION` (actualmente `1.4`), redirige a `/consentimiento` para aceptar la nueva versión.
3. Si profile-svc no tiene perfil, redirige a `/bienvenida`.

## Sesiones

- **Validación:** `getUser()` busca `sha256(cookie)` con `expires_at > now()` y un usuario cuyo `status` sea `active`. `last_seen_at` se actualiza si tiene más de 10 minutos de antigüedad. Las sesiones no se extienden (no hay vencimiento deslizante).
- **Cerrar sesión:** `destroySession()` elimina la fila y la cookie.
- **Zona horaria:** al abrir la app, `TzSync` (`app/(app)/tz-sync.tsx`) compara la zona del teléfono con la de la cuenta y, si difieren, llama a `syncTimezone` (valida contra `Intl.supportedValuesOf`, audita `timezone_sync`). Así "hoy", las horas de las comidas y el correo de las 8:00 siguen la hora local real.
- **Perfil → Privacidad y datos** lista las sesiones activas. Desde ahí el usuario puede cerrar las demás sesiones, o todas.
- **Bloquear a un usuario** elimina todas sus sesiones. Además, `getUser()` rechaza a los usuarios bloqueados.

## Cuenta de administrador

- `ADMIN_EMAIL` es el administrador. Ese correo puede iniciar sesión **sin estar autorizado en la lista**, y el usuario creado para él recibe el rol `admin`.
- **Primer inicio de sesión del administrador:** igual que cualquier persona, con el código enviado a `ADMIN_EMAIL`. No hay seed ni contraseña inicial.
- `requireAdmin()` redirige a `/` a los usuarios que no son administradores.

## Código de respaldo por persona

Para quien no recibe el correo del login. En `/admin`, cada persona activa (menos el propio administrador) tiene el botón **Generar código de acceso** (`generateBackupCode(userId)`): crea un token de acceso normal para su correo (mismo código de 4 dígitos con `codeHash(id, código)`, un solo uso, mismos límites de intentos y bloqueo; retira los pendientes), **sin enviar correo**, y muestra el código una sola vez junto con el vencimiento. Nunca hay un código fijo ni universal. Límite: 5 por persona y hora; auditoría `backup_code_issue` con el id de la persona y sin el código. La persona escribe su correo en el login, pulsa **Ya tengo un código** (no pide otro: pedirlo retiraría el de respaldo) y escribe el código; `verifyCode` no cambia. Variables: `BACKUP_CODE_ENABLED` (por defecto `true`; `false` oculta el botón y la acción responde error) y `BACKUP_CODE_TTL_MINUTES` (por defecto 15). Lógica compartida en `apps/web/src/lib/login-code.ts`.

## Administrador: personas autorizadas (`/admin`)

Desde `apps/web/src/app/(app)/admin/actions.ts`:

- **Autorizar a una persona (`authorizePerson`):** correo (se valida y se pasa a minúsculas), nombre opcional y "avisarle por correo" (opcional). Crea la fila en `auth.users` (rol `user`, estado `active`, sin consentimiento, idioma del administrador); si el correo ya existe, responde que ya está autorizado. Audita `user_authorize`. El aviso (`sendAccessGranted`, auditado como `access_email`) **no lleva código**: solo el enlace de la app y "entra con tu correo".
- **Bloquear / desbloquear** a otro usuario. Bloquear elimina las sesiones del usuario de inmediato. Los administradores no pueden bloquearse a sí mismos.
- **Eliminar usuario:** borra las fotos, trabajos, comidas, agua, perfil, pesos y objetivos del usuario en cada servicio, y luego la fila de `auth.users` (las sesiones se eliminan en cascada). Los administradores no pueden eliminarse a sí mismos ni a otro administrador.

La página lista a todos los usuarios (nombre o correo, rol, último inicio de sesión o "blocked") con su estado ("Aún no entra", último acceso o "Bloqueado"). Quitar el acceso = bloquear o eliminar.

La tabla `auth.invites` y `login_tokens.invite_id` se conservan solo por historia (sin escrituras nuevas); las acciones `invite_*` siguen existiendo en el registro de actividad para que las filas antiguas se vean.

## Notas y limitaciones encontradas en el código

- Sin `APP_ENV=dev`, si falta `SMTP_URL` el inicio de sesión falla en lugar de mostrar el código (en QA y producción nunca se muestran ni se registran códigos ni enlaces).
- Los límites de frecuencia por IP están en la memoria del proceso, no en Redis. Se reinician al reiniciar el proceso y no se comparten entre instancias.
