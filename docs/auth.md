# Autenticación y acceso

K-AI funciona solo por invitación. Solo dos tipos de dirección de correo pueden crear una cuenta: la que está en `ADMIN_EMAIL` y las que llegan con una invitación válida.

Archivos:

- `apps/web/src/app/login/actions.ts` y `login-form.tsx`: la interfaz de inicio de sesión y sus server actions;
- `apps/web/src/app/auth/verify/`: canje del enlace mágico;
- `apps/web/src/lib/login.ts`, `lib/session.ts`, `lib/password.ts`, `lib/crypto.ts`: funciones auxiliares compartidas;
- `apps/web/src/app/crear-clave/`: crear o cambiar una contraseña;
- `packages/db/src/seed-admin.ts`: la contraseña inicial del administrador.

## Componentes básicos

| Elemento | Implementación |
|---|---|
| Hash de contraseña | scrypt con N=2^15, r=8, p=1, una sal aleatoria de 16 bytes y una clave de 32 bytes. Primero la contraseña se normaliza con NFKC. Se guarda como `scrypt$N$r$p$salt$hash` (base64url). Se compara con `timingSafeEqual`. Si la cuenta no tiene hash, igual se ejecuta un scrypt ficticio, para que el tiempo de respuesta sea similar. |
| Reglas de contraseña (`passwordProblem`) | De 8 a 128 caracteres, al menos una letra y un dígito, y no debe contener la parte del correo anterior a `@` (si esa parte tiene 3 o más caracteres). También debe ser distinta de la contraseña actual. |
| Código de 4 dígitos | `randomInt(0, 10000)`, rellenado con ceros. Se guarda como `sha256("<login_token.id>:<code>")`. Es válido durante **15 minutos**. **5** intentos fallidos lo invalidan. |
| Enlace mágico | Un token aleatorio de 32 bytes, guardado como SHA-256. Es válido durante 15 minutos y se puede usar una sola vez. URL: `$APP_URL/auth/verify?token=...` (más `&p=reset` para recuperar la contraseña). |
| Emisión de un código | `issueCode()` primero marca como usados todos los tokens sin usar de ese correo, así que **solo funcionan el código y el enlace más recientes**. Se crean juntos un código y un enlace, y se envían en un solo correo. |
| Código de invitación | `KAI-XXXX-XXXX` (alfabeto de 32 caracteres sin caracteres ambiguos), guardado como SHA-256. Opcionalmente queda vinculado a una dirección de correo. Vence después de 1 a 30 días (7 por defecto). |
| Sesión | Token aleatorio de 32 bytes en la cookie **`kai_session`**: `httpOnly`, `secure` en producción, `sameSite=lax`, `path=/`, duración máxima de **30 días**. La base de datos guarda solo su SHA-256, junto con el user agent y la fecha de vencimiento. |

## Pantalla de inicio de sesión

`/login` tiene tres modos (`LoginForm`):

- **password** (por defecto);
- **activate**: se elige automáticamente cuando la URL tiene `?invite=...`, o con `?modo=activar`;
- **reset**: solo se llega a él mediante `?modo=recuperar`. En la interfaz actual no hay ningún enlace a este modo.

El botón "Entrar con un código" cambia al modo de código (`purpose=login`).

Un selector de idioma (ES / EN / PT) guarda la cookie `kai_lang` durante 1 año.

### 1. Correo y contraseña (`loginWithPassword`)

1. Al correo se le quitan los espacios sobrantes y se pasa a minúsculas. Un correo inválido o una contraseña vacía devuelven el error genérico "Correo o contraseña incorrectos."
2. **Límites de frecuencia en memoria** (por proceso, ventana deslizante de 15 minutos): 10 intentos por correo (`pw:<email>`) y 30 por IP (`pwip:<ip>`). La IP se toma de `X-Real-IP` y, si no existe, de la primera dirección de `X-Forwarded-For`. Al superar el límite: "Demasiados intentos".
3. La contraseña siempre se verifica (incluso cuando la cuenta no existe).
4. Si la cuenta no existe o está bloqueada, se devuelve el error genérico.
5. Si `locked_until` está en el futuro: "Cuenta bloqueada temporalmente. Intenta en N minutos."
6. Si la cuenta **no tiene contraseña**, la acción devuelve `needsActivation` con el mensaje "Tu cuenta entra con un código...". Entonces el formulario ofrece el botón "Entrar con un código".
7. Si la contraseña es incorrecta, `failed_logins` aumenta en 1. Cuando llega a **10**, `failed_logins` vuelve a 0, `locked_until = now + 15 min`, se escribe una fila de auditoría `login_locked` y se muestra el mensaje de bloqueo. El contador cuenta fallos **consecutivos** (se reinicia con un acierto). No tiene ventana de tiempo propia; los 15 minutos son la duración del bloqueo.
8. **Regla del primer inicio de sesión:** si la contraseña es correcta pero el usuario **nunca ha iniciado sesión** (`last_login_at IS NULL`) **o** tiene `must_change_password = true`:
   - se reinician `failed_logins` y `locked_until`;
   - se emite un código de 4 dígitos (`purpose=login`) y se envía por correo, y se escribe una fila de auditoría `login_code_sent`;
   - **todavía no se crea ninguna sesión**: el formulario pasa al paso del código (ver el punto 3 más abajo).
9. En cualquier otro caso: se reinician los contadores, se actualiza `last_login_at`, se crea una sesión, se escribe una fila de auditoría `login_password` y el usuario es redirigido a `/`.

### 2. Enlace de invitación (`purpose=activate`)

Un administrador comparte o envía por correo `$APP_URL/login?invite=KAI-XXXX-XXXX`:

1. El formulario se abre en modo activate con el campo de invitación ya completado. Mientras la persona escribe, `checkInvite` muestra "Invitación válida" o "no válida". Está limitado a 20 comprobaciones por IP cada 15 minutos.
2. `requestLink` valida el correo y luego aplica límites: 5 solicitudes por correo y 15 por IP cada 15 minutos (en memoria).
3. Según el correo:
   - **usuario existente**: debe estar `active` (si no, "Esta cuenta está desactivada"); no necesita la invitación;
   - **usuario nuevo que no es el administrador**: se requiere una invitación. Debe estar sin usar, sin revocar y sin vencer. Si está vinculada a una dirección de correo, la dirección debe coincidir.
   - **`ADMIN_EMAIL`**: no necesita invitación.
4. `issueCode` envía por correo el código y el enlace. Sin `SMTP_URL` y fuera de producción, se imprimen en la consola del servidor y se muestran en pantalla dentro de un recuadro "Modo desarrollo" (ver [operations.md](operations.md#solución-de-problemas)).
5. La persona escribe el código (se envía automáticamente al llegar a 4 dígitos) o usa el enlace del correo. Después se canjea el código.

### 3. Paso del código y "Entrar con un código" (`verifyCode`)

La misma acción maneja el paso del código después de un primer inicio de sesión con contraseña, después de "Entrar con un código" (`purpose=login`, para cualquier cuenta activa existente, con o sin contraseña) y después de una invitación:

1. Se usa el token más reciente, sin usar y sin vencer, de ese correo.
2. Si ya acumula 5 o más intentos fallidos, se devuelve el error "too many attempts" y el formulario queda bloqueado hasta que se solicite un código nuevo ("Enviarme un código nuevo").
3. Un código incorrecto incrementa `attempts` y muestra cuántos intentos quedan.
4. Un código correcto se canjea dentro de una transacción, que marca el token como usado y luego llama a `userForToken`:
   - **usuario existente**: debe estar activo; se actualiza `last_login_at`;
   - **usuario nuevo**: la invitación se consume de forma **atómica** (`UPDATE ... WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at > now()`). El usuario se crea con rol `admin` si el correo es igual a `ADMIN_EMAIL`, y con `user` en caso contrario. La zona horaria viene del navegador y, si no está disponible, se usa `America/Mexico_City`. El idioma viene de `kai_lang` y, si no está, de `Accept-Language`. Se asigna `invites.used_by`.
5. Se crea una sesión, se escribe una fila de auditoría `login_code` y `must_change_password` se pone en false.
6. Redirección a `/`, o a `/crear-clave` cuando `purpose=reset`.

### 4. Enlace mágico (`/auth/verify`)

El enlace del correo abre una página con un solo botón. El canje ocurre en una server action POST (`verifyLogin`), para que los escáneres de vista previa de enlaces no puedan consumir el token. El resultado es el mismo que con un código correcto:

- se ejecuta `userForToken`, se crea una sesión, se escribe una fila de auditoría `login` y `must_change_password` se pone en false;
- el usuario va a `/`, o a `/crear-clave` si el enlace tenía `p=reset`;
- un enlace inválido, vencido o ya usado redirige a `/login?error=expired`.

## Nadie está obligado a crear una contraseña

- Los usuarios invitados pueden seguir iniciando sesión con "Entrar con un código" sin definir nunca una contraseña.
- `/crear-clave` es opcional. Se llega desde Perfil → "Contraseña" (o después de un flujo `reset`).
- `(app)/layout.tsx` **no** redirige a `/crear-clave`. Solo exige el consentimiento, la versión vigente de la política y la existencia de un perfil.
- `must_change_password` (definido por el seed del administrador) solo provoca el código adicional por correo al iniciar sesión. Luego el paso del código lo desactiva.

### Crear o cambiar la contraseña (`savePassword`)

Requiere una sesión. Se aplican las reglas de `passwordProblem` y se rechaza una contraseña igual a la actual.

Si todo sale bien:

- se guarda el hash, se asigna `password_updated_at` y se limpian los contadores de bloqueo y `must_change_password`;
- **se eliminan todas las demás sesiones del usuario** (la actual se mantiene);
- se escribe una fila de auditoría `password_set` y el usuario es redirigido a `/`.

## Después del inicio de sesión

`apps/web/src/app/(app)/layout.tsx` aplica estas comprobaciones en orden:

1. Si no hay `consent_at`, redirige a `/bienvenida` (onboarding: consentimiento, sexo, datos corporales, actividad, objetivo, resumen).
2. Si `consent_version` es distinto de `CONSENT_VERSION` (actualmente `1.2`), redirige a `/consentimiento` para aceptar la nueva versión.
3. Si profile-svc no tiene perfil, redirige a `/bienvenida`.

## Sesiones

- **Validación:** `getUser()` busca `sha256(cookie)` con `expires_at > now()` y un usuario cuyo `status` sea `active`. `last_seen_at` se actualiza si tiene más de 10 minutos de antigüedad. Las sesiones no se extienden (no hay vencimiento deslizante).
- **Cerrar sesión:** `destroySession()` elimina la fila y la cookie.
- **Perfil → Privacidad y datos** lista las sesiones activas. Desde ahí el usuario puede cerrar las demás sesiones, o todas.
- **Bloquear a un usuario** elimina todas sus sesiones. Además, `getUser()` rechaza a los usuarios bloqueados.

## Cuenta de administrador

- `ADMIN_EMAIL` es el administrador. Ese correo puede iniciar sesión **sin invitación**, y el usuario creado para él recibe el rol `admin`.
- **Contraseña inicial:** `packages/db/src/seed-admin.ts` (ejecutado por `scripts/prod-setup.sh` a través del contenedor `migrate`) lee `ADMIN_EMAIL` y `ADMIN_INITIAL_PASSWORD`:
  - si falta alguna de las dos, no hace nada;
  - en caso contrario, inserta al administrador (`role=admin`, `status=active`, hash scrypt en el mismo formato que `password.ts`, `must_change_password=true`), o actualiza la fila existente, **pero solo si `password_hash IS NULL`**. Una contraseña que ya existe nunca se sobrescribe.
- **Primer inicio de sesión del administrador:** correo más la contraseña inicial, y luego el código de 4 dígitos del correo (porque `must_change_password` es true y/o `last_login_at` es null). Después del código, el administrador ya entra. Se recomienda cambiar la contraseña (Perfil → Contraseña), pero el código no lo exige.
- En desarrollo local, `db-setup.sh` no ejecuta `seed-admin.ts`. El administrador igual puede iniciar sesión con "Entrar con un código" usando `ADMIN_EMAIL`, o puedes ejecutar el seed a mano (ver [operations.md](operations.md)).
- `requireAdmin()` redirige a `/` a los usuarios que no son administradores.

## Administrador: usuarios e invitaciones (`/admin`)

Desde `apps/web/src/app/(app)/admin/actions.ts`:

- **Crear invitación:** nota opcional, correo y "enviar por correo". El código se muestra **una sola vez**. La acción acepta una vigencia de 1 a 30 días, pero la interfaz actual nunca la envía, así que las invitaciones siempre duran los 7 días por defecto.
- **Reenviar:** para invitaciones pendientes o vencidas que tienen correo. Genera un código nuevo (el anterior queda invalidado) y renueva el vencimiento a 7 días.
- **Revocar:** solo invitaciones pendientes.
- **Bloquear / desbloquear** a otro usuario. Bloquear elimina las sesiones del usuario de inmediato. Los administradores no pueden bloquearse a sí mismos.
- **Eliminar usuario:** borra las fotos, trabajos, comidas, agua, perfil, pesos y objetivos del usuario en cada servicio, y luego la fila de `auth.users` (las sesiones se eliminan en cascada). Los administradores no pueden eliminarse a sí mismos ni a otro administrador.

La página lista a todos los usuarios (nombre o correo, rol, último inicio de sesión o "blocked") y las últimas 50 invitaciones, con su estado (`pending`, `used`, `revoked`, `expired`).

## Notas y limitaciones encontradas en el código

- Los límites de frecuencia están en la memoria del proceso, no en Redis. Se reinician al reiniciar el proceso y no se comparten entre instancias.
- El inicio de sesión con código (`requestLink` + `verifyCode`) no revisa `locked_until`. Un bloqueo por contraseña no impide que alguien con acceso al buzón inicie sesión con un código.
- Algunas respuestas revelan el estado de la cuenta pese al error genérico de contraseña: `needsActivation` (la cuenta existe sin contraseña), `inviteRequired` (dirección desconocida), `accountDisabled` (bloqueada).
- `loginWithPassword` termina con `redirect(u.mustChangePassword ? "/crear-clave" : "/")`. La rama `/crear-clave` es inalcanzable, porque las cuentas con `must_change_password` siempre pasan primero por el paso del código.
- Los comentarios en `seed-admin.ts`, `scripts/prod-setup.sh` y `.env.example` dicen que el administrador está "obligado a cambiar" la contraseña inicial. El código actual no lo obliga.
