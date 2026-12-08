# Referencia de la API

El navegador solo habla con **web**. Los cuatro servicios son internos: en producción están en una red de Docker
sin puertos publicados. En local escuchan en `127.0.0.1`, salvo que se defina `HOST`.

## Comportamiento común de los servicios

Estas reglas se aplican a todos los servicios (`packages/service-kit`):

- **`GET /healthz`** no requiere autenticación y devuelve `{ "ok": true, "service": "<name>" }`.
- **`/v1/*`** requiere `Authorization: Bearer <internal JWT>`: ES256, `iss=kai-web`, `aud=kai-services`, con una antigüedad máxima de 120 s, `sub` un UUID, `role` `user|admin`. Si alguna verificación falla, la respuesta es `401` sin detalles (el cuerpo es `{"error":"error"}`, porque la excepción no lleva mensaje). El usuario es **siempre** el `sub` del token. Ver [architecture.md](architecture.md#flujo-de-una-petición).
- **Errores**: JSON `{ "error": string }`. Las fallas de validación de `@hono/zod-validator` devuelven `400`. Los errores no controlados devuelven `500 {"error":"internal"}`.
- **Cuerpo de la petición**: limitado a 12 MB.
- **Campos de respuesta:** las filas de Drizzle se devuelven con claves en camelCase (`localDate`, `proteinG`, ...). Los cuerpos de las peticiones usan snake_case (`local_date`, `protein_g`, ...).

Esquemas de petición compartidos (`packages/contracts/src/index.ts`):

```ts
MealItemInput = { name: string(1..120), grams: number(>0, ≤3000), kcal ≥0, protein_g ≥0, carbs_g ≥0, fat_g ≥0,
                  food_ref?: string(≤80), ai_confidence?: number(0..1), user_edited: boolean = false }
MealCreate    = { eaten_at: ISO datetime with offset, local_date: YYYY-MM-DD,
                  type: "breakfast"|"lunch"|"once"|"dinner"|"snack",
                  source: "photo"|"barcode"|"search"|"text"|"manual",
                  title?: string(≤120), photo_key?: string(≤200), items: MealItemInput[1..30] }
ProfileUpsert = { sex: "female"|"male", birth_year: int ≥1900 and ≤ currentYear-18, height_cm: 120..230,
                  weight_kg: 35..300, activity: "sedentary"|"light"|"moderate"|"active"|"very_active",
                  goal: "lose"|"maintain"|"gain", weekly_rate_kg: 0..1, target_weight_kg?: 35..300,
                  local_date: YYYY-MM-DD }
```

---

## profile-svc (:4001), `apps/profile-svc/src/index.ts`

| Método | Ruta | Entrada | Respuesta |
|---|---|---|---|
| GET | `/v1/profile` | ninguna | `{ profile \| null, target \| null, weight \| null }`. `target` es la fila con el `fromDate` más reciente; `weight` es el más reciente por `date`. |
| PUT | `/v1/profile` | JSON `ProfileUpsert` | `{ target: { kcal, protein_g, carbs_g, fat_g, water_glasses } }` |
| GET | `/v1/weights` | query `from=YYYY-MM-DD` | `{ weights: [{ date, kg, kcal }] }`, en orden ascendente, `date >= from`. `kcal` es el máximo diario que estaba vigente ese día (`null` si aún no había objetivo). |
| POST | `/v1/weights` | JSON `{ date: YYYY-MM-DD, kg: 35..300 }` | `{ ok: true, target }`. Upsert por fecha en el historial. `target` es el objetivo recalculado, o `null` (ver abajo). |
| DELETE | `/v1/me` | ninguna | `{ ok: true }`. Borra todos los pesos, las metas y el perfil. |
| GET | `/v1/export` | ninguna | `{ profile: [], weights: [], targets: [] }` |

Qué hace `POST /v1/weights`, en una sola transacción:

1. Guarda el peso en el historial (upsert por fecha).
2. Si ese peso es el **más reciente** y existe un perfil, vuelve a ejecutar `computeTargets()` con el perfil guardado y ese peso, y reemplaza el objetivo con `from_date = date`. Con eso cambian el máximo diario y, como es 7 × el diario, el semanal. Devuelve el objetivo nuevo.
3. Si el peso es de una fecha anterior al más reciente, solo completa el historial: no cambia el objetivo vigente y `target` es `null`.

Qué hace `PUT /v1/profile`, en una sola transacción:

1. Ejecuta `computeTargets()` (`packages/contracts/src/targets.ts`).
2. Hace upsert del perfil.
3. Hace upsert del peso para `local_date`.
4. Reemplaza cualquier meta con `from_date = local_date`.

`computeTargets()` funciona así:

- TMB según Mifflin-St Jeor, multiplicada por el factor de actividad (1,2, 1,375, 1,55, 1,725 o 1,9).
- Ajuste por objetivo: `lose` resta `weekly_rate_kg × 7700 / 7`, `gain` suma la mitad de eso y `maintain` usa el gasto energético diario total (TDEE) tal cual.
- El resultado se redondea a 10 kcal y nunca baja de 1200 (mujer) o 1500 (hombre).
- Proteína: 1,8 g/kg (2,0 g/kg con `gain`). Grasa: 25 % de las kcal. Carbohidratos: el resto. Agua: 8 vasos.

## meal-log-svc (:4002), `apps/meal-log-svc/src/index.ts`

| Método | Ruta | Entrada | Respuesta |
|---|---|---|---|
| POST | `/v1/meals` | JSON `MealCreate` | `201 { id }` |
| GET | `/v1/meals/:id` | `id` UUID | fila de la comida más `items[]`, o `404` |
| PATCH | `/v1/meals/:id` | JSON `{ eaten_at?, local_date?, type?, title?: 1..120 }` | `{ ok: true }`, o `404`. Un cuerpo vacío no hace nada. |
| PUT | `/v1/meals/:id` | JSON `MealCreate` | `{ id }`, o `404`. Reemplaza la cabecera y **todos** los ítems en una sola transacción. `photo_key` solo cambia si viene en el cuerpo. |
| DELETE | `/v1/meals/:id` | `id` UUID | `{ ok: true }`, o `404`. Los ítems se borran en cascada. |
| GET | `/v1/days/:date` | `date` YYYY-MM-DD | `{ date, meals: [meal + items[] + kcal, proteinG, carbsG, fatG], totals: { kcal, proteinG, carbsG, fatG }, water }` |
| PUT | `/v1/water/:date` | JSON `{ glasses: int 0..30 }` | `{ ok: true }` (upsert) |
| GET | `/v1/stats` | query `from`, `to` (fechas) | `{ days: [{ date, kcal, proteinG, carbsG, fatG }], streak }` |
| GET | `/v1/logged-days` | query `from`, `to` | `{ dates: [YYYY-MM-DD] }` |
| GET | `/v1/history` | query `before` (fecha), `days` 1..60 (por defecto 14) | `{ days: [{ date, kcal, meals: [...] }], next: YYYY-MM-DD \| null }` |
| POST | `/v1/photos/expire` | JSON `{ before: ISO datetime con offset }` | `{ ok: true, cleared }`. Quita `photo_key` de las comidas del usuario creadas antes de `before` (retención de 30 días). Los archivos los borra vision-svc. |
| DELETE | `/v1/me` | ninguna | `{ ok: true, photoKeys: string[] }`. Borra todas las comidas, los ítems y el agua. |
| GET | `/v1/export` | ninguna | `{ meals: [], items: [], water: [] }` |

Notas:

- **Título por defecto:** si `title` está vacío, se unen con ", " los nombres de los tres primeros ítems.
- **Racha:** cuenta los días consecutivos con al menos una comida, hacia atrás desde `to`. Si `to` todavía no tiene comidas, el conteo empieza el día anterior, así que "hoy aún sin registrar" no rompe la racha.
- **Historial:** devuelve hasta `days` fechas distintas con comidas, en `before` o antes. `next` es el día anterior a la última fecha devuelta, o `null` cuando volvieron menos de `days` fechas.
- **404:** por RLS, una comida que pertenece a otra persona actualiza o borra 0 filas y devuelve `404`.

## vision-svc (:4003), `apps/vision-svc/src/index.ts`

| Método | Ruta | Entrada | Respuesta |
|---|---|---|---|
| POST | `/v1/analyze` | multipart: `image` (archivo, ≤10 MB), `lang` (`es\|en\|pt`; cualquier otro valor pasa a `es`), `note?` (aclaración opcional sobre el plato, se recorta a 500 caracteres) | `{ photo_key, items: VisionItem[], notes?, model, latency_ms }` |
| POST | `/v1/parse-text` | JSON `{ text: 2..500 chars (trimmed), lang: es\|en\|pt = es }` | `{ items: VisionItem[], notes?, latency_ms }` |
| POST | `/v1/tips` | JSON `DaySummary` (`packages/contracts/src/digest.ts`) | `{ headline, tips: string[≤3] }` |
| GET | `/v1/photo` | query `key` (1..200) | `image/webp`, `cache-control: private, max-age=300`. `404` si la clave no está bajo `u/{sub}/` o no existe. |
| DELETE | `/v1/photo` | query `key` | `{ ok: true }`, o `404` si no le pertenece |
| PUT | `/v1/avatar` | multipart: `image` (≤10 MB) | `{ ok: true }`. Se guarda en `u/{sub}/avatar.webp`. |
| GET | `/v1/avatar` | ninguna | `image/webp`, `cache-control: private, max-age=86400`, o `404` |
| DELETE | `/v1/avatar` | ninguna | `{ ok: true }` |
| POST | `/v1/photos/expire` | JSON `{ before: ISO datetime con offset }` | `{ ok: true, deleted }`. Borra las fotos del usuario anteriores a `before`, salvo el avatar. `400` si `before` es de hace menos de 24 horas. |
| DELETE | `/v1/me` | ninguna | `{ ok: true, photos: <count> }`. Borra todos los objetos bajo `u/{sub}/` y todas las filas de `vision.jobs`. |

`VisionItem = { name_es, name_en, grams (>0, ≤3000), confidence (0..1), est_100g?: { kcal ≤900, protein_g ≤100, carbs_g ≤100, fat_g ≤100 } }`.
`name_es` contiene el nombre **en el idioma del usuario** (el campo conserva su nombre antiguo por compatibilidad). Se devuelven hasta 20 ítems.
Se eliminan los ítems que repiten a la vez el mismo `name_en` y los mismos gramos redondeados.

Códigos de error de `analyze` y `parse-text`:

| Código | Significado |
|---|---|
| `400` | falta la imagen |
| `413` | imagen de más de 10 MB |
| `415` | sharp no puede decodificar la imagen |
| `429` | el usuario ya tiene 2 análisis en curso (contador en memoria compartido por ambos endpoints) |
| `502` | falla del modelo (después del modelo de respaldo, si está configurado) |

`analyze` guarda la foto recodificada **antes** de llamar al modelo y escribe una fila en `vision.jobs` (`done` o `failed`).
Si el modelo falla, la foto se borra del almacenamiento (la fila `failed` se conserva, sin resultado). Cuando viene `note`, el prompt de la foto añade una línea `Aclaración: "<texto>"` para que el modelo la tenga en cuenta (`imagePrompt` en `apps/vision-svc/src/ollama.ts`). `parse-text` no escribe fila de job.

Las respuestas de los modelos pasan por `parseModelJson` (`apps/vision-svc/src/model-json.ts`), que extrae el objeto JSON aunque el modelo lo envuelva en texto o en Markdown.

`/v1/tips` devuelve `502` si fallan ambos modelos. En ese caso web recurre a consejos basados en reglas.

## nutrition-svc (:4004), `apps/nutrition-svc/src/index.ts`

| Método | Ruta | Entrada | Respuesta |
|---|---|---|---|
| POST | `/v1/resolve` | JSON `{ items: [{ name_en: 1..100, name_es?: ≤100 }] (1..20) }` | `{ items: ({ found: false } \| { found: true, food_ref, per_g: { kcal, protein_g, carbs_g, fat_g } })[] }`, en el mismo orden que la petición |
| GET | `/v1/search` | query `q` (2..60) | `{ results: [{ ref, name, name_en, per100 }] }`, hasta 8 coincidencias, solo de la tabla integrada |

Cómo busca `resolve` cada ítem:

1. Tabla integrada (`apps/nutrition-svc/src/foods.ts`, unos 90 alimentos comunes) por `name_en` y luego por `name_es`. La coincidencia es por palabras completas, con una lista de bloqueo de "sustitutos" (por ejemplo, "cauliflower rice" no coincide con "rice"). Resultado: `food_ref = local:<name>`.
2. Búsqueda en USDA FoodData Central (`pageSize=3`, tipos de datos Foundation, SR Legacy y Survey (FNDDS), timeout de 5 s). Solo se envía el **nombre** del alimento. Se usa `USDA_API_KEY`, o `DEMO_KEY` si está vacía. El primer resultado con kcal > 0 se guarda en caché en `nutrition.foods_cache` con la clave `q:<normalized name>`. Resultado: `food_ref = usda:<fdcId>`.
3. Si no, `{ found: false }`.

`search` devuelve `name` desde la columna en **español** de la tabla, sin importar el idioma del usuario.

`nutrition-svc` no llama a `withUser()`: su única tabla contiene datos públicos y no tiene RLS. El JWT sigue siendo obligatorio.

---

## Route handlers de web (`apps/web/src/app/api/*`)

Todos los handlers, salvo el de cron, requieren una sesión válida (`getUser()`). Sin ella devuelven `401` (JSON `{error:"unauthorized"}`, o un cuerpo vacío en el caso de las imágenes).
Los mensajes de error están localizados.

| Método | Ruta | Entrada | Respuesta |
|---|---|---|---|
| POST | `/api/analyze` | multipart `image`, `note?` (hasta 500 caracteres), `type?` (tipo de comida), `date?` y `time?` ("Cuándo lo comiste", no futuro) | `{ photo_key, items: ResolvedItem[], notes?, meal_id? }`. Llama a vision `/v1/analyze` (con el idioma del usuario), luego a `resolveItems()` y luego a `autoSaveMeal()`. Traduce los errores 400/413/415/429 del servicio a mensajes localizados y conserva el estado. |
| POST | `/api/describe` | JSON `{ text: 2..500, type?, date?, time? }` | `{ items: ResolvedItem[], notes?, meal_id? }`. El mismo flujo con vision `/v1/parse-text`; source `text`. Devuelve `400` si el texto no es válido. |
| GET | `/api/budget` | query `date` (opcional, YYYY-MM-DD) | `Budget` (ver [meal-logging.md](meal-logging.md#presupuestos)) |
| GET | `/api/foods` | query `q` | Hace de proxy a nutrition `/v1/search`. Devuelve `{results: []}` si `q` tiene menos de 2 caracteres. |
| GET | `/api/photo` | query `key` | Hace de proxy a vision `/v1/photo` (webp, privada, 5 min). `404` ante cualquier falla. |
| GET | `/api/avatar` | ninguna (la UI agrega `?v=<avatarUpdatedAt>` para invalidar la caché) | Hace de proxy a vision `/v1/avatar`. `cache-control: private, max-age=86400`. |
| GET | `/api/export` | ninguna | Descarga de un archivo JSON `{ exported_at, account: { email, name, timezone, created_at, consent_version, photo_retention }, profile, meals }`. Escribe el evento de auditoría `export`. |
| POST | `/api/cron/daily-digest` | cabecera `Authorization: Bearer <CRON_SECRET>` | `{ candidates, sent, skipped, failed, eveningSent, eveningFailed }`. Devuelve `401` si `CRON_SECRET` tiene menos de 32 caracteres o no coincide (comparación en tiempo constante). Ruta pública (sin sesión). |
| POST | `/api/cron/photo-retention` | igual | `{ photos: { users, cleared, deleted, failed }, purged: { sessions, loginTokens, audit } }`. Retención de fotos de 30 días y limpieza de filas vencidas (ver [architecture.md](architecture.md#contenedor-cron)). Mismas reglas de autenticación. |
| GET | `/api/admin/activity` | filtros de la vista de actividad | CSV del registro de actividad (máximo 10 000 filas). Solo administradores; responde `404` al resto. Ver [traceability.md](traceability.md). |

`ResolvedItem = { name, name_en, grams, confidence, food_ref?, per_g: { kcal, protein_g, carbs_g, fat_g }, estimated? }`. web además agrega
`unknown: true` cuando ni la base de datos ni la estimación de la IA produjeron valores (`apps/web/src/lib/resolve.ts`).

---

## Server actions

Las server actions se ejecutan con la cookie de sesión. Cada una llama a `requireUser()` o `requireAdmin()` (que redirigen a `/login` o a `/`), salvo que se indique lo contrario.

### `apps/web/src/app/login/actions.ts` (sin sesión)

| Acción | Entrada (FormData) | Comportamiento |
|---|---|---|
| `requestLink` | `email` | Comprueba que el correo esté autorizado (usuario activo o `ADMIN_EMAIL`; si no, respuesta genérica con código señuelo) y emite un código de 4 dígitos más un enlace mágico (`issueCode`). Devuelve `{ok, email, devLink?, devCode?}` o `{error}`. |
| `verifyCode` | `email`, `code`, `tz` | Verifica el código (5 intentos). Si es correcto: crea el usuario si hace falta, crea una sesión y redirige a `/`. Ver [auth.md](auth.md). |
| `setLocale` | `locale` | Fija la cookie `kai_lang` (1 año) antes del inicio de sesión. |

### `apps/web/src/app/auth/verify/actions.ts`

- **`verifyLogin(token, tz)`** canjea el enlace mágico. La página muestra un botón y el canje es un POST, así que los escáneres de enlaces del correo no lo consumen. Crea una sesión y redirige a `/`. Un enlace inválido o ya usado redirige a `/login?error=expired`.

### `apps/web/src/app/(app)/revisar/actions.ts`

| Acción | Comportamiento |
|---|---|
| `localNow()` | Devuelve el `{date, time}` actual en la zona horaria del perfil. |
| `saveMeal(input)` | Sirve tanto para una comida recién analizada como para **corregir los alimentos de una comida ya guardada** (borrador con `editing: true`, ver [meal-logging.md](meal-logging.md#6-editar-los-alimentos-de-una-comida-guardada)). Valida la fecha y la hora (no más de 5 minutos en el futuro) y la consistencia física de cada ítem (kcal ≤ 9,2 × gramos + 1, cada macro ≤ gramos + 0,5, suma de macros ≤ 1,02 × gramos + 1), y luego `MealCreate`. Si `meal_id` es válido, ejecuta `PUT /v1/meals/:id`; si eso falla, ejecuta `POST /v1/meals`. Con retención `none`, descarta `photo_key` y borra la foto. Redirige a `/?d=<date>`. |
| `discardMeal(mealId, photoKey?)` | Borra la comida guardada automáticamente y su foto (ignora los errores), y luego redirige a `/`. |

### `apps/web/src/app/(app)/perfil/actions.ts`

| Acción | Comportamiento |
|---|---|
| `logout()` | Borra la sesión actual y redirige a `/login`. |
| `setRetention(v)` | `none \| 30d \| forever` → `auth.users.photo_retention` |
| `setLocale(l)` | Actualiza `auth.users.locale` y la cookie `kai_lang`. |
| `setDailyEmail(on)` | Activa o desactiva `daily_email`. Evento de auditoría `daily_email_on` o `daily_email_off`. |
| `sendDigestNow()` | Solo administradores. Envía los correos de la mañana (ayer) y de la noche (hoy) a la dirección del propio administrador. |
| `savePushSubscription(sub)` / `removePushSubscription(endpoint)` | (en `perfil/push-actions.ts`) Guardan o quitan la suscripción push del dispositivo en `auth.push_subscriptions` (máximo 10 por persona, solo `https`). Auditoría `push_on` / `push_off`. |
| `updateName(name)` | De 1 a 40 caracteres. |
| `closeSessions(all)` | Borra las demás sesiones del usuario, o todas (y luego cierra la sesión). |
| `deleteAccount(confirm)` | `confirm` debe ser igual a la palabra localizada (ELIMINAR / DELETE / EXCLUIR). Ejecuta `DELETE /v1/me` en vision, meal-log y profile; escribe una fila de auditoría con solo los primeros 8 caracteres del id; borra el usuario (las sesiones se borran en cascada). |
| `uploadAvatar(fd)` | Solo imágenes, ≤5 MB → vision `PUT /v1/avatar` → fija `avatar_updated_at`. |
| `removeAvatar()` | vision `DELETE /v1/avatar` y luego `avatar_updated_at = null`. |

### `apps/web/src/app/(app)/admin/actions.ts` (`requireAdmin()`)

| Acción | Comportamiento |
|---|---|
| `authorizePerson({name?, email, sendEmail=false})` | Valida y pasa a minúsculas el correo; crea la fila en `auth.users` (rol `user`, `active`, sin consentimiento). Si ya existe, `{error}`. Audita `user_authorize`. Con `sendEmail` envía el aviso de acceso **sin código** (`access_email`). |
| `setUserStatus(id, "active"\|"blocked")` | No se permite sobre uno mismo. Bloquear también borra todas las sesiones de ese usuario. |
| `deleteUser(id)` | No se permite sobre uno mismo ni sobre otro administrador. Firma un JWT interno **para el usuario objetivo** para llamar a `DELETE /v1/me` en vision, meal-log y profile, y luego borra la fila de `auth.users`. |

### Otras acciones

| Archivo | Acción | Comportamiento |
|---|---|---|
| `app/(app)/actions.ts` | `setWater(date, glasses)` | → `PUT /v1/water/:date` |
| `app/(app)/actions.ts` | `addWeight(kg, date)` | 35–300 kg, fecha no futura (en la zona del usuario) → `POST /v1/weights`. Devuelve la `kcal` del objetivo recalculado para que la interfaz la muestre; revalida todo el layout porque cambian Hoy y el presupuesto semanal. Audita `weight_add`. |
| `app/(app)/actions.ts` | `syncTimezone(tz)` | Si la zona del teléfono difiere de la de la cuenta y es válida, la guarda. Audita `timezone_sync`. |
| `components/pwa-actions.ts` | `rememberInstallDismissed()` | Pone la cookie `kai_install_dismissed` (400 días, `sameSite=lax`) desde el servidor, porque Safari borra a los pocos días lo que escribe JavaScript. Evita que el aviso de instalación reaparezca. |
| `app/(app)/comida/[id]/actions.ts` | `updateMeal(id, {date, time, type, title})` | → `PATCH /v1/meals/:id` |
| `app/(app)/comida/[id]/actions.ts` | `deleteMeal(id, photoKey)` | → `DELETE` de la comida y su foto |
| `app/bienvenida/actions.ts` | `saveOnboarding(input)` | → `PUT /v1/profile`. Guarda el nombre. La primera vez que se completa, registra el consentimiento y envía el correo de bienvenida. |
| `app/consentimiento/actions.ts` | `acceptPolicy()` | Guarda `CONSENT_VERSION` (actualmente `1.4`). |
| `app/baja/actions.ts` | `unsubscribe(t)` | Verifica el token firmado y fija `daily_email=false`. No requiere sesión. |
