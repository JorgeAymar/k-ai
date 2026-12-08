# Privacidad y seguridad

Esta página describe los controles que existen hoy en el código y, a continuación, las limitaciones encontradas al escribir esta documentación.

## Identidad y aislamiento

- **Una sola fuente de identidad en los servicios.** `requireUser` toma el id de usuario únicamente del `sub` del JWT interno (ES256, `iss=kai-web`, `aud=kai-services`, con un máximo de 120 s de antigüedad). Solo web tiene la clave privada; los servicios reciben la clave pública. Tests: `packages/service-kit/src/auth.test.ts` (clave incorrecta, audiencia incorrecta, claims inválidos y una consulta `?userId=` que se ignora).
- **RLS de Postgres.** Las tablas de usuario usan la política `owner_only` con `FORCE ROW LEVEL SECURITY`, y las consultas se ejecutan en `withUser()` con `app.user_id` definido por transacción. Cada servicio se conecta con su propio rol `NOBYPASSRLS`, con permisos solo sobre su esquema. Si `app.user_id` no está definido, no se ve ninguna fila.
- **Propiedad de las fotos.** Las claves deben empezar con `u/{sub}/` y no deben contener `..`. De lo contrario, la respuesta es 404.
- **Acciones de administrador entre usuarios.** Al eliminar un usuario, el administrador firma un JWT cuyo `sub` es el usuario objetivo, así que cada servicio elimina solo las filas de ese usuario.
- **Red.** Solo web publica un puerto, en `127.0.0.1`. La red de datos es `internal` (sin salida). En desarrollo, Postgres, Redis y S3 publican solo en `127.0.0.1`. `scripts/verify.sh` lo verifica.

## Autenticación

Ver [auth.md](auth.md). En resumen:

- sin contraseñas: se entra solo con el código o el enlace del correo;
- códigos de 4 dígitos por correo, hasheados, válidos 15 minutos, de un solo uso y con 5 intentos (la longitud es una decisión aceptada, compensada por los límites);
- enlaces mágicos hasheados, de un solo uso y canjeados por POST;
- tokens de sesión hasheados en una cookie `httpOnly`, `sameSite=lax` (`secure` en producción) que dura 30 días;
- un bloqueo de 30 minutos solo para la IP que falla 10 códigos en 30 minutos, y un bloqueo de cuenta de 60 minutos tras 40 códigos incorrectos en 24 horas (de cualquier origen; hasta 24 h en la práctica, o hasta que el admin use "Desbloquear acceso"), con aviso por correo a quien ya había entrado;
- bloquear a un usuario elimina sus sesiones.

## Endurecimiento HTTP

- **web** (`apps/web/next.config.ts`) envía `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=(self), geolocation=(), payment=(), usb=()`, `Cross-Origin-Opener-Policy: same-origin` y HSTS (2 años, includeSubDomains), y desactiva `X-Powered-By`. `/api/export` se envía con `Cache-Control: private, no-store` y `/sw.js` con `no-cache`.
- **Content-Security-Policy con nonce** (`apps/web/src/proxy.ts`): se genera un nonce nuevo en cada petición. `script-src 'self' 'nonce-…' 'strict-dynamic'` (más `'unsafe-eval'` solo en desarrollo), `default-src 'self'`, `img-src 'self' blob: data:` (vistas previas de cámara y fotos), `media-src 'self' blob:`, `connect-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'` y `frame-ancestors 'none'`.
- **CSRF:** `proxy.ts` responde `403` a las peticiones `/api` que cambian datos y llegan con `Sec-Fetch-Site` distinto de `same-origin` o `none` (`SameSite=Lax` no cubre subdominios). Los clientes sin esa cabecera, como el cron, siguen el resto de controles (por ejemplo `CRON_SECRET`).
- **Entorno (`APP_ENV`):** `dev`, `qa` o `prod` (`apps/web/src/lib/env.ts`; si falta, `prod` cuando `NODE_ENV=production`). Solo con `dev` se muestran o registran códigos de acceso y correos de prueba; QA y producción nunca. Fuera de `prod` se ve una insignia `DEV` / `QA` en pantalla.
- **Los servicios** usan `secureHeaders()` de Hono y un límite de 12 MB para el cuerpo.
- **Robots:** la app está marcada como `noindex, nofollow`.
- **Service worker** (`apps/web/public/sw.js`): guarda en caché solo los recursos estáticos (`/_next/static`, `/icons`) y la página sin conexión. `/api/*` y las navegaciones de página nunca se guardan en caché, así que en un teléfono compartido no quedan en la caché datos de otra persona.

## Imágenes

- Las fotos y los avatares se recodifican con sharp. Esto elimina EXIF, GPS y otros metadatos, y sharp verifica el formato real (`limitInputPixels` 50 MP).
- Las fotos de comidas se guardan como WebP de 1024 px como máximo. Los avatares son de 256×256.
- Las imágenes se sirven a través de web con `cache-control: private`.

## IA y terceros

- **Qué se envía al modelo:** solo la imagen (sin metadatos) o el texto de la comida. Los consejos diarios reciben números agregados y el idioma, nunca un nombre, correo ni foto. **El audio nunca sale del dispositivo hacia K-AI:** el navegador transcribe la voz (puede usar el servicio de reconocimiento de su fabricante) y K-AI solo recibe el texto. La nota opcional del plato se envía al modelo junto con la foto.
- **Modelos en la nube:** los modelos `:cloud` envían el contenido a la nube de Ollama y requieren `ALLOW_CLOUD_MODELS=true`. Sin esto, vision-svc se niega a arrancar con un modelo en la nube de visión, de texto o de respaldo. La política de privacidad y el texto de consentimiento (`dict/*/auth.ts`, versión de la política `1.5`) indican que las fotos y el texto se analizan con un modelo de IA en la nube.
- **USDA:** nutrition-svc envía solo el nombre genérico del alimento.

## Registros (logs)

- Los servicios registran con pino y ocultan `req.headers.authorization`, `email`, `*.email`, `weight_kg`, `items` e `image`. Los errores se registran solo como mensajes.
- **web con `APP_ENV=dev`** imprime los códigos de acceso y los enlaces en la consola cuando `SMTP_URL` está vacío. Con `qa` o `prod`, `sendLoginLink` se niega a funcionar sin SMTP, así que los códigos nunca se registran.
- **Registro de actividad** (`auth.audit_log`): de solo añadir, sin contenido sensible, IP solo como hash, retención de 365 días (`AUDIT_RETENTION_DAYS`) y anonimizado al borrar la cuenta. Ver [traceability.md](traceability.md).

## Control del usuario

- **Exportar:** Perfil → Privacidad y datos → "Exportar mis datos" (`GET /api/export`) descarga un JSON con los campos de la cuenta, el perfil, los pesos, los objetivos, las comidas, los ítems y el agua. No se incluyen las fotos ni `vision.jobs`.
- **Historial del chat:** si `CHAT_HISTORY_ENABLED`, las conversaciones (título, fechas, mensajes de texto, `had_photo` y enlaces de fuentes) se guardan en `auth.chat_conversations` / `auth.chat_messages`, ligadas a la cuenta (`ON DELETE CASCADE`, sin RLS como el resto de tablas `auth`). Las fotos del chat nunca se guardan. El usuario borra una conversación o todo el historial cuando quiera; el cron de retención borra las conversaciones sin actividad tras `CHAT_HISTORY_RETENTION_DAYS` (180; 0 = nunca) y se borran con la cuenta. No existe pantalla de administración para leerlas. El modelo de IA recibe el texto de la conversación. Se incluye en `GET /api/export` (`chat_conversations`).
- **Eliminar la cuenta:** el usuario escribe la palabra de confirmación localizada. Esto llama a `DELETE /v1/me` en vision (todos los objetos bajo `u/{userId}/` y todos los jobs), meal-log y profile, y luego elimina la fila de `auth.users` (las sesiones se eliminan en cascada; las invitaciones conservan `used_by` en null).
- **Sesiones:** listar, cerrar las demás, cerrar todas.
- **Correo diario:** interruptor en Perfil, o el enlace para darse de baja.
- **Notificaciones push:** interruptor en Perfil (por dispositivo). Se guarda la suscripción en `auth.push_subscriptions`; se borra al desactivar, cuando el servicio de push responde 404/410 y con la cuenta. La exportación solo incluye cuántos dispositivos y desde cuándo (no el endpoint ni las claves).
- **Retención de fotos:** `none`, `30d` o `forever`. Con `30d`, un cron (cada 6 horas) quita la foto de las comidas con más de 30 días y la borra de S3; con `none` se borra al guardar. Si el análisis de una foto falla, se borra de inmediato.
- **Versionado de la política:** cuando cambia `CONSENT_VERSION`, los usuarios deben aceptar la nueva versión (`/consentimiento`) antes de usar la app.

## Secretos

Estos archivos existen solo en la máquina (modo 600) y están excluidos por `.gitignore` / `.dockerignore`:

- `.env`, `.env.services`, `.env.prod.*`, `.env.ollama`;
- `apps/web/.env.local`;
- `infra/keys/` (par de claves ES256);
- `infra/s3/s3.json`.

`scripts/verify.sh` verifica que ninguno esté versionado en git. Nunca pegues valores de estos archivos en issues, documentación ni registros.

## Limitaciones conocidas

Se encontraron al revisar el código para esta documentación:

1. **`vision.jobs` conserva `result` e `image_key` indefinidamente**, incluso con retención `none` o `30d`. El resultado contiene los alimentos identificados. Con la retención, la foto a la que apunta `image_key` ya no existe, pero la fila sí.
2. **Los límites de tasa por IP son por proceso y en memoria** (`login/actions.ts`, mapa `running` de vision-svc). Redis está aprovisionado pero no se usa. Los límites por correo del inicio de sesión sí son persistentes (cuentan filas de `login_tokens`).
3. **Respuesta genérica en el inicio de sesión:** no revela si la cuenta existe, está desactivada o bloqueada. Un correo no autorizado recibe la misma respuesta y un código señuelo.
4. **`TIPS_MODEL` no está cubierto** por la verificación de `ALLOW_CLOUD_MODELS` al arrancar (`apps/vision-svc/src/tips.ts`).
5. **El código de acceso tiene 4 dígitos.** Es una decisión aceptada; se mitiga con los límites de intentos, de códigos y de bloqueo descritos en [auth.md](auth.md).
6. **`style-src` de la CSP admite `'unsafe-inline'`** porque la interfaz usa atributos `style`; los scripts sí están restringidos por nonce.
