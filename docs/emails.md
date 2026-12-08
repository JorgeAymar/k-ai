# Correos

Todos los correos los envía **web** con nodemailer, usando `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` y `SMTP_FROM` (alias heredados: `SMTP_URL`, una URL de conexión de nodemailer, y `MAIL_FROM`).
Las plantillas están en `apps/web/src/lib/mail.ts`:

- HTML basado en tablas con estilos en línea (para Gmail, Outlook e iOS Mail), con la paleta de K-AI;
- una alternativa en texto plano;
- los valores que aporta el usuario (nombre, código, host) se escapan para HTML;
- los textos vienen de `apps/web/src/i18n/dict/<lang>/email.ts`.

## Mensajes

| Función | Disparador | Contenido | Idioma | Sin `SMTP_URL` |
|---|---|---|---|---|
| `sendLoginLink(email, url, code)` | `requestLink` | código de 4 dígitos (el asunto incluye el código), nota de validez de 15 minutos, botón "Entrar a K-AI" con el enlace mágico | cookie `kai_lang` → idioma guardado del usuario → idioma de la petición → `es` | **Con `APP_ENV=dev`:** imprime el código y el enlace en la consola del servidor y devuelve `devLink`, que la interfaz muestra en un recuadro "Modo desarrollo". **Con `APP_ENV=qa` o `prod`:** lanza `SMTP_URL no configurado`, así que el inicio de sesión con código falla (nunca se muestran ni se registran códigos). |
| `sendAccessGranted(email, link, from, locale)` | `authorizePerson` del administrador (si se indica "avisarle por correo") | "te dieron acceso", quién autorizó, "entra con tu correo" y un botón a `$APP_URL/login`; **sin código**; foto de cabecera `invite.jpg` | el idioma del administrador que autoriza | devuelve `false`; el administrador avisa a mano |
| `sendWelcome(email, name, kcal)` | primera vez que se completa el onboarding (`saveOnboarding`, cuando `consent_at` estaba vacío) | 3 pasos (escanear, revisar, objetivo con las kcal diarias y semanales), sugerencia de instalación, nota sobre el correo de la mañana | idioma guardado del usuario | devuelve `false` (con `APP_ENV=dev` registra una línea). Nunca bloquea el onboarding. |
| `sendDailyDigest(...)` | cron diario, o "Enviar prueba" del administrador | kcal de ayer frente al objetivo (resaltadas si se excede), número de comidas, kcal de la semana frente al límite semanal, racha, proteínas, carbohidratos, grasas y agua frente a los objetivos, 3 consejos, botón "abrir app", aviso legal, enlace para darse de baja, encabezado `List-Unsubscribe` | idioma guardado del usuario | devuelve `false` (con `APP_ENV=dev` registra los consejos) |
| `sendEveningEmail(...)` | cron (20:00 locales), o "Enviar prueba" del administrador | kcal de hoy frente al máximo, proteína, carbohidratos, grasas, agua, comidas por tipo, total de comidas, semana frente al máximo, nota, exactamente 3 recomendaciones, receta de cena, mismo pie y baja | idioma guardado del usuario | devuelve `false` |

Fallos de envío:

- `sendAccessGranted` y `sendWelcome` capturan los errores, registran `[K-AI] No se pudo enviar ...` y devuelven `false`.
- `sendLoginLink` y `sendDailyDigest` dejan que los errores se propaguen.

## Correo diario (resumen)

La lógica está en `apps/web/src/lib/digest.ts`.

### Programación

1. El contenedor `cron` llama a `POST /api/cron/daily-digest` cada `CRON_DIGEST_EVERY_MIN` minutos (por defecto 5) con `Authorization: Bearer $CRON_SECRET`. La ruta rechaza secretos de menos de 32 caracteres y compara en tiempo constante.
2. `runDailyDigest()` selecciona a los usuarios candidatos: `status = active`, `daily_email = true`, `consent_at IS NOT NULL`, `last_login_at IS NOT NULL`.
3. Para cada usuario, en **su propia zona horaria**:
   - solo se envía entre las `DIGEST_HOUR`:00 y las `DIGEST_HOUR`:59 hora local (env, por defecto **8**; el cron revisa cada 5 min). Si ese día no sale dentro de esa hora, no se envía;
   - se omite si `last_digest_on >= today`.
4. El día se **reclama** con una actualización atómica (`SET last_digest_on = today WHERE last_digest_on IS NULL OR < today`), así que ejecuciones superpuestas no pueden enviar dos veces.
5. Se ejecuta `sendDigestTo(user, yesterday)`:
   - `summaryFor()` construye un `DaySummary` agregado a partir de los servicios del propio usuario (firmado con el JWT de ese usuario, así que se aplica RLS): el perfil y el objetivo actual, el resumen del día de ayer, las estadísticas de 7 días (racha) y el presupuesto de la semana de ayer. Si no hay perfil u objetivo, no se envía nada.
   - Los consejos vienen de `POST /v1/tips` de vision-svc. Si eso falla, `ruleTips()` genera consejos locales basados en reglas (sin comidas registradas, por encima o por debajo del objetivo, proteínas, agua, caminar).
   - **Receta del día:** la IA devuelve también `recipe` (título, minutos, kcal, ingredientes y pasos) pensada para el objetivo del perfil (`lose` ligera 300-450 kcal, `maintain` equilibrada 400-600, `gain` 600-800). Si la IA falla o no la incluye, se usa la receta de respaldo del diccionario (`email.recipes[goal]`) en el idioma del usuario.
   - La zona horaria de la cuenta se actualiza sola con la del teléfono al abrir la app (`TzSync`), para que las 8:00 sean las de la persona.
   - La URL para darse de baja es `$APP_URL/baja?t=<token>`.
6. Si el envío lanza un error, `last_digest_on` vuelve a su valor anterior, así que la siguiente ejecución (5 minutos después) lo reintenta, siempre dentro de la hora de envío. Si `sendDigestTo` devuelve `false` (sin perfil o sin SMTP), el día queda reclamado.
7. La respuesta es `{ candidates, sent, skipped, failed, eveningSent, eveningFailed }`, que el contenedor cron registra.

### Correo de la noche

- La misma ruta del cron llama después a `runEveningEmail()`: misma elegibilidad y preferencia (`daily_email` controla los dos), ventana `EVENING_EMAIL_HOUR`:00-59 local (por defecto 20), una vez por día local (`last_evening_email_on`, migración `0019`), reclamo atómico y liberación si falla.
- `summaryFor(user, today, "evening")` agrega `moment` y `mealsByType` (los hábitos y el peso se calculan hasta ayer, porque hoy está a medias; todo con el JWT de cada persona, sin texto compartido ni en caché entre usuarios). vision-svc usa `EVENING_PROMPTS`; respaldo: `eveningRuleTips` (3 recomendaciones y una cena de `email.dinners`). Si un macro ya superó su máximo, el prompt prohíbe alimentos ricos en él; además `dinnerFits` descarta la receta de la IA que no calce con las kcal restantes o los use, y se usa la cena ligera.
- Con muy poco registrado (menos del 70 % del máximo) el titular es fijo y neutro, en ambos correos. Los miles se formatean según el idioma (`groupNumbers`), también en el texto de la IA.
- Auditoría: `email_evening`.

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

- Un administrador puede enviarse a sí mismo los dos correos (ayer y hoy) con Perfil → Correo diario → "Enviar prueba" (`sendDigestNow`).
- En producción también puedes lanzar una ejecución a mano (solo envía a los usuarios cuya ventana local está abierta y que no han recibido el correo de hoy):

  ```bash
  docker compose -p k-ai -f infra/docker-compose.yml -f infra/docker-compose.prod.yml --env-file .env \
    exec cron node -e "fetch('http://web:3000/api/cron/daily-digest',{method:'POST',headers:{authorization:'Bearer '+process.env.CRON_SECRET}}).then(r=>r.text()).then(console.log)"
  ```

## Últimos 3 días (mañana y noche)

Cada correo muestra kcal frente al máximo, macros, agua y comidas por día (mañana: los 3 que terminan ayer; noche: los 2 previos y hoy marcado como parcial). Un día sin comidas dice "sin registro"; el promedio usa solo días completos con registro e indica cuántos. La IA y el respaldo analizan ese patrón (`recent`, `recentAvg`) sin concluir nada de días sin datos. De noche no se envían las horas típicas de los hábitos, para que no se atribuyan a hoy.

## Comida y movimiento (mañana y noche)

Ambos correos tienen la sección "Ideas de comida" (platos y porciones, aparte de la receta) y "Movimiento" (1 o 2 actividades suaves con duración y una nota para adaptarlo a su salud). La IA las devuelve en `foods` y `exercise`; si faltan, hablan de quemar o compensar, o (de noche) usan un macro ya superado, se usa `fallbackExtras`.

## Notas sobre SMTP

- `SMTP_URL` es cualquier URL de nodemailer, por ejemplo `smtps://user:pass@smtp.example.com:465` o `smtp://user:pass@smtp.example.com:587`.
- Muchas redes domésticas y de oficina, y algunos proveedores de nube, bloquean los puertos salientes 587 y 465. En local, la opción más sencilla es dejar `SMTP_URL` vacío y usar el código de desarrollo que aparece en pantalla (ver [operations.md](operations.md#solución-de-problemas)).
- En producción, web está en la red `edge` para poder llegar al servidor SMTP.

## Notificaciones push (Web Push)

Dos avisos al día en la zona horaria de cada persona, que reutilizan el patrón del correo diario. Lógica en `apps/web/src/lib/push-core.ts` (franjas y texto, puro) y `apps/web/src/lib/push.ts` (envío).

- **8:00** (`PUSH_MORNING_HOUR`): receta del día para su objetivo (`email.recipes[goal]`, la misma de respaldo del correo) y su meta de kcal.
- **20:00** (`PUSH_EVENING_HOUR`): kcal y vasos de agua de hoy frente a la meta, con el recordatorio de registrar la cena (si no hay comidas, un texto propio).
- Textos en `email.push` de es/en/pt (idioma de la cuenta). No incluyen nombres de alimentos ni fotos.

### Programación

1. El contenedor `cron` llama a `POST /api/cron/push` cada 5 minutos (mismo `CRON_SECRET`, mismas reglas que `daily-digest`; un secreto incorrecto genera `cron_denied`).
2. `runPush()` toma a las personas activas, con consentimiento y con al menos un dispositivo en `auth.push_subscriptions`. Sin claves VAPID responde `{ configured: false }` y no hace nada.
3. Para cada una, `slotFor(timezone)` decide si toca `morning` o `evening` (entre `:00` y `:59` de esa hora local) y se omite si `last_push_morning_on` / `last_push_evening_on` ya es hoy.
4. La franja se **reclama** con un `UPDATE` atómico (como `last_digest_on`): ejecuciones superpuestas no envían doble.
5. Se envía a todos sus dispositivos. Los que responden **404 o 410** se borran (`push_expired`). Si ninguno recibió por un fallo temporal, se libera la franja y se reintenta en la siguiente ejecución dentro de la misma hora.
6. Auditoría: `push_morning` / `push_evening` (una por persona), `push_expired`, `cron_push` (conteos).

### Dispositivo (Perfil → Notificaciones)

- Componente `perfil/push-toggle.tsx`; acciones `savePushSubscription` / `removePushSubscription` (`perfil/push-actions.ts`). La clave pública VAPID llega desde el servidor (no hay variable `NEXT_PUBLIC`).
- Estados: activadas, desactivadas, **bloqueadas** (permiso denegado: hay que cambiarlo en los ajustes del navegador), **no compatible** y **iOS sin instalar** (en iPhone/iPad solo funciona desde la app agregada a la pantalla de inicio, iOS 16.4 o superior).
- El service worker (`public/sw.js`) tiene los manejadores `push` y `notificationclick` (abre o enfoca la app).
- La suscripción es por dispositivo y se guarda hasta 10 por persona. Se borra al desactivar, al caducar y al borrar la cuenta.

### Pruebas

Pruebas unitarias en `apps/web/tests/unit/push.test.ts`. No hay envío de prueba: en un entorno real, activa el interruptor en un dispositivo y llama a `/api/cron/push` a la hora local correspondiente.

## Personalización con hábitos (últimos 7 días)

- `summaryFor` (`apps/web/src/lib/digest.ts`) agrega un objeto opcional `habits` a `DaySummary` (contrato en `packages/contracts/src/digest.ts`; los llamadores antiguos siguen siendo válidos). Se calcula con `computeHabits` (`apps/web/src/lib/habits.ts`) a partir de `meal_log` (`/v1/days/:fecha`) y los pesos de `profile` (`/v1/weights`); no hay tablas nuevas.
- Contiene solo números y nombres de alimentos: días con datos, promedio de kcal y días sobre/bajo el máximo, promedios de proteína/carbohidratos/grasa, agua, los 5 alimentos más repetidos, hora típica de la primera y última comida, cenas después de las 22:00, comidas que se salta (desayuno, almuerzo, once, cena), promedio de semana vs fin de semana, cambio de peso y ritmo semanal. Nunca nombre, correo ni fotos, en línea con el texto de consentimiento (la IA ve información de comidas).
- La IA (`apps/vision-svc/src/tips.ts`) escribe el titular y 3 consejos personales: un hábito, un alimento y una acción pequeña para mañana, en español chileno (palta, once, colación), inglés o portugués, con tono de apoyo y sin afirmaciones médicas. La salida se valida con `parseModelJson`.
- Respaldo: si la IA falla, expira o devuelve JSON inválido, `ruleTips` genera consejos con los mismos datos (alimento más repetido, brecha de proteína, cenas tardías, poca agua, tendencia de peso). Con menos de 3 días con datos, lo dice con cariño y da un consejo de inicio. El resultado lleva `ai: true|false` y cada correo registra en el log (`ia` o `respaldo`) cuál se usó; los fallos se registran solo con el código de error.
- El correo saluda por el primer nombre (sin nombre, saludo neutro; nunca el correo), el asunto incluye la racha cuando existe y, con 3 o más días de datos, muestra el bloque "Tu semana en números" (promedio de kcal al día, días con registro, proteína al día) con formato es-CL (1.800). Las notificaciones push también usan el primer nombre y un número propio (racha, kcal).
- Solo reciben correo diario y push las personas que ya iniciaron sesión (`users.last_login_at` no nulo). El aviso "acceso concedido" ya no se envía al autorizar (se quitó la casilla del formulario de admin); el correo con el código de acceso no cambia.
- Vista previa para el admin: en Perfil, "Ver vista previa (sin enviar)" arma el correo exacto con los datos del admin (indicando si lo escribió la IA o el respaldo) sin enviarlo (`previewDigestNow`).
