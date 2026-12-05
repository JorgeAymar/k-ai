# Correos

Todos los correos los envía **web** con nodemailer, usando `SMTP_URL` (una URL de conexión de nodemailer) y `MAIL_FROM`.
Las plantillas están en `apps/web/src/lib/mail.ts`:

- HTML basado en tablas con estilos en línea (para Gmail, Outlook e iOS Mail), con la paleta de K-AI;
- una alternativa en texto plano;
- los valores que aporta el usuario (nombre, código, host) se escapan para HTML;
- los textos vienen de `apps/web/src/i18n/dict/<lang>/email.ts`.

## Mensajes

| Función | Disparador | Contenido | Idioma | Sin `SMTP_URL` |
|---|---|---|---|---|
| `sendLoginLink(email, url, code)` | `requestLink`, y el paso de primer inicio de sesión de `loginWithPassword` | código de 4 dígitos (el asunto incluye el código), nota de validez de 15 minutos, botón "Entrar a K-AI" con el enlace mágico | cookie `kai_lang` → idioma guardado del usuario → idioma de la petición → `es` | **Desarrollo:** imprime el código y el enlace en la consola del servidor y devuelve `devLink`, que la interfaz muestra en un recuadro "Modo desarrollo". **Producción:** lanza `SMTP_URL no configurado`, así que el inicio de sesión con código falla. |
| `sendInvite(email, link, code, from, locale)` | `createInvite` del administrador (si se indica un correo y está activado "enviar por correo"), `resendInvite` | quién te invitó, un botón a `$APP_URL/login?invite=CODE`, el código | el idioma del administrador que invita | devuelve `false`; el administrador comparte el código o el enlace a mano |
| `sendWelcome(email, name, kcal)` | primera vez que se completa el onboarding (`saveOnboarding`, cuando `consent_at` estaba vacío) | 3 pasos (escanear, revisar, objetivo con las kcal diarias y semanales), sugerencia de instalación, nota sobre el correo de la mañana | idioma guardado del usuario | devuelve `false` (registra una línea en desarrollo). Nunca bloquea el onboarding. |
| `sendDailyDigest(...)` | cron diario, o "Enviar prueba" del administrador | kcal de ayer frente al objetivo (resaltadas si se excede), número de comidas, kcal de la semana frente al límite semanal, racha, proteínas, carbohidratos, grasas y agua frente a los objetivos, 3 consejos, botón "abrir app", aviso legal, enlace para darse de baja, encabezado `List-Unsubscribe` | idioma guardado del usuario | devuelve `false` (registra los consejos en desarrollo) |

Fallos de envío:

- `sendInvite` y `sendWelcome` capturan los errores, registran `[K-AI] No se pudo enviar ...` y devuelven `false`.
- `sendLoginLink` y `sendDailyDigest` dejan que los errores se propaguen.

## Correo diario (resumen)

La lógica está en `apps/web/src/lib/digest.ts`.

### Programación

1. El contenedor `cron` llama a `POST /api/cron/daily-digest` cada 15 minutos con `Authorization: Bearer $CRON_SECRET`. La ruta rechaza secretos de menos de 32 caracteres y compara en tiempo constante.
2. `runDailyDigest()` selecciona a los usuarios candidatos: `status = active`, `daily_email = true`, `consent_at IS NOT NULL`.
3. Para cada usuario, en **su propia zona horaria**:
   - se omite si la hora local es anterior a `DIGEST_HOUR` (env, por defecto **8**) o posterior a las 21;
   - se omite si `last_digest_on >= today`.
4. El día se **reclama** con una actualización atómica (`SET last_digest_on = today WHERE last_digest_on IS NULL OR < today`), así que ejecuciones superpuestas no pueden enviar dos veces.
5. Se ejecuta `sendDigestTo(user, yesterday)`:
   - `summaryFor()` construye un `DaySummary` agregado a partir de los servicios del propio usuario (firmado con el JWT de ese usuario, así que se aplica RLS): el perfil y el objetivo actual, el resumen del día de ayer, las estadísticas de 7 días (racha) y el presupuesto de la semana de ayer. Si no hay perfil u objetivo, no se envía nada.
   - Los consejos vienen de `POST /v1/tips` de vision-svc. Si eso falla, `ruleTips()` genera consejos locales basados en reglas (sin comidas registradas, por encima o por debajo del objetivo, proteínas, agua, caminar).
   - La URL para darse de baja es `$APP_URL/baja?t=<token>`.
6. Si el envío lanza un error, `last_digest_on` vuelve a su valor anterior, así que la siguiente ejecución (15 minutos después) lo reintenta. Si `sendDigestTo` devuelve `false` (sin perfil o sin SMTP), el día queda reclamado.
7. La respuesta es `{ candidates, sent, skipped, failed }`, que el contenedor cron registra.

### Qué recibe la IA

Solo números agregados:

- objetivo, kcal y macros frente a los objetivos, agua;
- número de comidas, kcal de la semana y límite, días restantes, racha;
- idioma.

Nunca recibe un nombre, correo ni foto (`DaySummary` en `packages/contracts/src/digest.ts`). El prompt pide 3 consejos prácticos, no médicos y sin emojis. La salida se valida y solo se conservan 3 consejos.

### Darse de baja

- Interruptor **Perfil → Correo diario** (`setDailyEmail`).
- **Enlace para darse de baja:** un JWT ES256 firmado con la clave privada interna, con `aud = kai-unsubscribe`, `sub = userId`, claim `p = daily_email`, válido por **60 días**.
  - `/baja?t=...` muestra un botón de confirmación. La baja es un POST, así que los escáneres de correo no la activan.
  - Si tiene éxito: `daily_email = false` y una fila de auditoría `daily_email_off`.
  - Los enlaces inválidos o vencidos muestran una página de error.
- El encabezado `List-Unsubscribe` lleva la misma URL. Ten en cuenta que apunta a la página de confirmación; no hay un endpoint POST de un clic según RFC 8058.

### Pruebas

- Un administrador puede enviarse a sí mismo el correo diario de ayer con Perfil → Correo diario → "Enviar prueba" (`sendDigestNow`).
- En producción también puedes lanzar una ejecución a mano (solo envía a los usuarios cuya ventana local está abierta y que no han recibido el correo de hoy):

  ```bash
  docker compose -p k-ai -f infra/docker-compose.yml -f infra/docker-compose.prod.yml --env-file .env \
    exec cron node -e "fetch('http://web:3000/api/cron/daily-digest',{method:'POST',headers:{authorization:'Bearer '+process.env.CRON_SECRET}}).then(r=>r.text()).then(console.log)"
  ```

## Notas sobre SMTP

- `SMTP_URL` es cualquier URL de nodemailer, por ejemplo `smtps://user:pass@smtp.example.com:465` o `smtp://user:pass@smtp.example.com:587`.
- Muchas redes domésticas y de oficina, y algunos proveedores de nube, bloquean los puertos salientes 587 y 465. En local, la opción más sencilla es dejar `SMTP_URL` vacío y usar el código de desarrollo que aparece en pantalla (ver [operations.md](operations.md#solución-de-problemas)).
- En producción, web está en la red `edge` para poder llegar al servidor SMTP.
