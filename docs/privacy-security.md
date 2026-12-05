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

- hashes de contraseña con scrypt;
- códigos por correo hasheados, válidos 15 minutos y con 5 intentos;
- enlaces mágicos hasheados, de un solo uso y canjeados por POST;
- códigos de invitación hasheados;
- tokens de sesión hasheados en una cookie `httpOnly`, `sameSite=lax` (`secure` en producción) que dura 30 días;
- un bloqueo tras 10 contraseñas incorrectas consecutivas;
- cambiar la contraseña cierra las demás sesiones del usuario;
- bloquear a un usuario elimina sus sesiones.

## Endurecimiento HTTP

- **web** (`apps/web/next.config.ts`) envía `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=(self), geolocation=()` y HSTS (2 años, includeSubDomains), y desactiva `X-Powered-By`. No se define Content-Security-Policy.
- **Los servicios** usan `secureHeaders()` de Hono y un límite de 12 MB para el cuerpo.
- **Robots:** la app está marcada como `noindex, nofollow`.
- **Service worker** (`apps/web/public/sw.js`): guarda en caché solo los recursos estáticos (`/_next/static`, `/icons`) y la página sin conexión. `/api/*` y las navegaciones de página nunca se guardan en caché, así que en un teléfono compartido no quedan en la caché datos de otra persona.

## Imágenes

- Las fotos y los avatares se recodifican con sharp. Esto elimina EXIF, GPS y otros metadatos, y sharp verifica el formato real (`limitInputPixels` 50 MP).
- Las fotos de comidas se guardan como WebP de 1024 px como máximo. Los avatares son de 256×256.
- Las imágenes se sirven a través de web con `cache-control: private`.

## IA y terceros

- **Qué se envía al modelo:** solo la imagen (sin metadatos) o el texto de la comida. Los consejos diarios reciben números agregados y el idioma, nunca un nombre, correo ni foto.
- **Modelos en la nube:** los modelos `:cloud` envían el contenido a la nube de Ollama y requieren `ALLOW_CLOUD_MODELS=true`. Sin esto, vision-svc se niega a arrancar con un modelo en la nube de visión, de texto o de respaldo. La política de privacidad y el texto de consentimiento (`dict/*/auth.ts`, versión de la política `1.2`) indican que las fotos y el texto se analizan con un modelo de IA en la nube.
- **USDA:** nutrition-svc envía solo el nombre genérico del alimento.

## Registros (logs)

- Los servicios registran con pino y ocultan `req.headers.authorization`, `email`, `*.email`, `weight_kg`, `items` e `image`. Los errores se registran solo como mensajes.
- **web fuera de producción** imprime los códigos de acceso y los enlaces en la consola cuando `SMTP_URL` está vacío. En producción, `sendLoginLink` se niega a funcionar sin SMTP, así que los códigos nunca se registran.
- **Registro de auditoría** (`auth.audit_log`): actor, acción, objetivo y los primeros 16 caracteres hexadecimales del SHA-256 de la IP del cliente. La eliminación de una cuenta guarda solo los primeros 8 caracteres del id de usuario.

## Control del usuario

- **Exportar:** Perfil → Privacidad y datos → "Exportar mis datos" (`GET /api/export`) descarga un JSON con los campos de la cuenta, el perfil, los pesos, los objetivos, las comidas, los ítems y el agua. No se incluyen las fotos ni `vision.jobs`.
- **Eliminar la cuenta:** el usuario escribe la palabra de confirmación localizada. Esto llama a `DELETE /v1/me` en vision (todos los objetos bajo `u/{userId}/` y todos los jobs), meal-log y profile, y luego elimina la fila de `auth.users` (las sesiones se eliminan en cascada; las invitaciones conservan `used_by` en null).
- **Sesiones:** listar, cerrar las demás, cerrar todas.
- **Correo diario:** interruptor en Perfil, o el enlace para darse de baja.
- **Retención de fotos:** `none`, `30d` o `forever` (ver las limitaciones más abajo).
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

1. **La retención de fotos `30d` no se aplica.** Ningún job ni ruta de código elimina las fotos de más de 30 días. La interfaz dice "Guardar 30 días" (`apps/web/src/i18n/dict/es/profile.ts`, retención `d30`).
2. **Algunos textos de la interfaz contradicen el uso de IA en la nube.** "Privado · procesado en tu servidor" (`dict/es/log.ts`, `scan.privateBadge`), "Analizado en tu servidor privado. Nadie más ve tu foto." (`review.privacyNote`) y "Las fotos se analizan en nuestro servidor, sin enviarlas a terceros." (`dict/es/profile.ts`, `privacy.bannerText`) son inexactos cuando se usan modelos `:cloud`, como en producción. La política de privacidad y los textos de consentimiento sí dicen "IA en la nube".
3. **Los análisis fallidos dejan fotos.** vision-svc guarda la foto antes de llamar al modelo. Si el modelo falla, la foto queda en S3 (referenciada solo por una fila de job `failed`) hasta que se elimina la cuenta.
4. **`vision.jobs` conserva `result` e `image_key` indefinidamente**, incluso con retención `none`. El resultado contiene los alimentos identificados.
5. **Los límites de tasa son por proceso y en memoria** (`login/actions.ts`, mapa `running` de vision-svc). Redis está aprovisionado pero no se usa.
6. **Se revela el estado de la cuenta** en la pantalla de inicio de sesión: una cuenta sin contraseña recibe `needsActivation`, una dirección desconocida sin invitación recibe `inviteRequired` y una cuenta bloqueada recibe `accountDisabled`. Además, el inicio de sesión con código ignora el bloqueo por contraseña.
7. **`TIPS_MODEL` no está cubierto** por la verificación de `ALLOW_CLOUD_MODELS` al arrancar (`apps/vision-svc/src/tips.ts`).
8. **No hay encabezado Content-Security-Policy.**
9. **El texto de la política dice "Las calorías no las inventa la IA"** (`dict/es/auth.ts`, sección `ai` de la política), pero los alimentos que faltan en las bases de datos sí reciben calorías estimadas por IA (marcadas como `ai-estimate` y etiquetadas en la interfaz).
