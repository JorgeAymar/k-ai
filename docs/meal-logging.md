# Registro de comidas

Una comida se puede registrar a partir de una **foto**, una **descripción escrita**, un **dictado por voz** (convertido a texto en el navegador) o
una **búsqueda manual**. La IA identifica los alimentos y las porciones. Las calorías y los macros provienen de las bases de datos nutricionales siempre que tengan el alimento.

## Flujo de procesamiento

```mermaid
sequenceDiagram
  participant UI as /escanear (navegador)
  participant W as web
  participant V as vision-svc
  participant N as nutrition-svc
  participant M as meal-log-svc
  UI->>UI: reduce la foto a JPEG de ≤1280 px (+ vista previa de 480 px)
  UI->>W: POST /api/analyze (imagen) o /api/describe ({text})
  W->>V: /v1/analyze (imagen, lang) o /v1/parse-text ({text, lang})
  V-->>W: items [{name_es, name_en, grams, confidence, est_100g}], notes, photo_key
  W->>N: /v1/resolve (name_en, name_es)
  N-->>W: por ítem: encontrado + per_g, o no encontrado
  W->>W: respaldo: est_100g de la IA → per_g, food_ref "ai-estimate"
  W->>M: POST /v1/meals (guardado automático)
  M-->>W: id
  W-->>UI: items, notes, photo_key, meal_id
  UI->>UI: borrador en sessionStorage → /revisar
  UI->>W: saveMeal → PUT /v1/meals/:id   (o discardMeal → DELETE)
```

### 1. Captura (`apps/web/src/app/(app)/escanear/page.tsx`)

`/escanear` tiene tres pestañas (`mode`: `photo`, `text`, `audio`): **Foto**, **Describir** (texto) y **Audio**.

- **Foto** (cámara o galería). El navegador la escala a 1280 px como máximo (calidad JPEG 0.85) y genera una vista previa de 480 px (data URL), que solo se usa en la pantalla de revisión. La subida es `POST /api/analyze`.
  - **Nota opcional del plato** ("Detalles del plato", hasta 500 caracteres, por ejemplo "pollo frito en aceite, con mayonesa"). Se envía en el campo `note` junto con la foto y llega al prompt de vision-svc como `Aclaración: "<texto>"`, para que el modelo ajuste ingredientes y porciones.
- **Describir** (`components/describe-panel.tsx`). El área de texto acepta hasta 500 caracteres y va a `POST /api/describe`.
- **Audio** (el mismo panel, con el micrófono como acción principal). Si el navegador admite `SpeechRecognition` / `webkitSpeechRecognition`, la voz se **transcribe en el navegador**, en el idioma del usuario, y el texto queda en el área de texto para revisarlo antes de calcular. Si no hay soporte, se indica usar el micrófono del teclado. **K-AI no recibe ni guarda el audio**: al servidor solo llega el texto. Tanto el audio como el texto escrito van a `POST /api/describe`, así que se guardan con `source = text`.
- **Tipo de comida y día de antemano:** en Hoy, cada fila de tipo de comida tiene un botón **+** que abre `/escanear?t=<tipo>` (con `&d=<fecha>` si se está viendo un día pasado). `?t=` deja elegido el tipo (`breakfast`, `lunch`, `once`, `dinner` o `snack`) en lugar de deducirlo de la hora; el valor viaja con la comida hasta el guardado.
- **Buscar** ("Buscar alimento", `/agregar`) abre una pantalla de revisión vacía con el buscador de alimentos (`/api/foods`, solo la tabla integrada).

Si la IA no devuelve ítems, la interfaz muestra las `notes` del modelo o un mensaje de "no se encontró comida". En ese caso no se guarda nada.

### 2. Identificación (vision-svc)

- **Foto:** sharp la vuelve a codificar a WebP (1024 px como máximo, sin metadatos) y la guarda en `u/{userId}/{uuidv7}.webp`. Luego se llama al modelo.
- **Prompts** (`apps/vision-svc/src/ollama.ts`) piden:
  - platos tal como se sirven, no ingredientes ("a pizza is ONE item");
  - como máximo 6 ítems en las fotos;
  - gramos estimados a partir de referencias visuales;
  - un valor de confianza;
  - **`est_100g`**: la estimación del modelo de kcal y macros por 100 g, que solo se usa si la base de datos no tiene el alimento.
- **Idioma:** `name_es` vuelve en el idioma del usuario (es / en / pt) y `name_en` como un nombre genérico en inglés para la base de datos. El prompt de texto incluye conversiones de unidades propias de cada idioma (por ejemplo, 1 tortilla de maíz = 30 g, 1 oz = 28 g).
- **Validación:** la respuesta se valida con Zod. Se descartan los ítems duplicados (mismo `name_en` y mismos gramos redondeados) y la lista se limita a 20.
- **Modelo de respaldo:** ver [architecture.md](architecture.md#ollama).

### 3. Resolución nutricional (`apps/web/src/lib/resolve.ts`)

Para cada ítem, en orden:

1. **Coincidencia en la base de datos** (nutrition-svc `/v1/resolve`): la tabla integrada (`local:*`) o USDA (`usda:<fdcId>`) aporta `per_g`.
2. **Respaldo con la estimación de la IA:** si no hay coincidencia y `est_100g.kcal > 0`, entonces:
   - `per_g = est_100g / 100`, con las kcal limitadas a 900/100 g y cada macro limitado a 100 g/100 g;
   - si los macros suman más de 100 g por cada 100 g, se reducen proporcionalmente;
   - el ítem recibe **`food_ref = "ai-estimate"`** y `estimated: true`, y la pantalla de revisión muestra "Calorías estimadas por la IA".
3. **Desconocido:** sin ninguna de las dos, el ítem queda con 0 kcal y recibe `unknown: true` (se muestra como "Sin calorías"). Aun así se guarda, para que la persona pueda reemplazarlo.

Si falla el propio nutrition-svc, todos los ítems pasan por el respaldo (el error de la llamada se ignora).

Los gramos se redondean a números enteros.

### 4. Guardado automático (`apps/web/src/lib/autosave.ts`)

En cuanto `/api/analyze` o `/api/describe` tiene ítems, `autoSaveMeal()` guarda la comida con `POST /v1/meals`:

| Campo | Valor |
|---|---|
| hora | la elegida en "Cuándo lo comiste" (`date`, `time`, validada: no futura) o, si no, ahora, en la zona horaria del **perfil** (`nowIn`, `zonedIso`) |
| fecha | la elegida o la fecha local |
| `type` | el de `?t=` si viene (botón + de Hoy); si no, según la hora: antes de las 11, desayuno; antes de las 16:30, almuerzo; antes de las 19:30, once (merienda de la tarde); antes de las 22, cena; en otro caso, snack |
| `source` | `photo` o `text` |
| valores de los ítems | `per_g × grams`, redondeado a 1 decimal |
| `food_ref`, `ai_confidence` | se conservan de la resolución |
| `user_edited` | `false` |
| `photo_key` | ver la regla de retención más abajo |

Si la retención de fotos del usuario es `none`, la foto se elimina del almacenamiento de inmediato y la comida se guarda sin `photo_key`.

Si el guardado automático falla, `meal_id` queda sin definir. La pantalla de revisión igual puede guardar la comida como una nueva.

Así, **no se pierde nada si el usuario cierra la app u omite la revisión**: la comida ya está en el diario.

### 5. Revisión (`apps/web/src/app/(app)/revisar/page.tsx`, `actions.ts`)

El borrador (`kai_draft` en `sessionStorage`: `meal_id`, `photo_key`, vista previa, ítems, origen, notas) alimenta la pantalla de revisión:

- Cuando hay un `meal_id`, un aviso dice "Ya quedó registrada en tu diario...".
- La persona puede editar el título, el tipo de comida, la fecha y la hora (en la zona horaria del perfil; no se permiten horas futuras), los gramos de cada ítem (+/-) y la porción consumida (toda, ¾, ½, ¼), quitar ítems o agregar ingredientes mediante el buscador de alimentos.
- Una **verificación del presupuesto** (desde `/api/budget?date=`) avisa cuando la comida haría que la persona supere el máximo diario o el máximo semanal, o cuando se acerca al diario (≥ 90 %).
- **"Guardar cambios"** (`saveMeal`): el servidor valida la hora y la consistencia física (ver [api.md](api.md#server-actions)), y luego:
  - **reemplaza** la comida guardada automáticamente con `PUT /v1/meals/:id` (encabezado e ítems en una sola transacción);
  - si no hay `meal_id`, o si el PUT falla (por ejemplo, porque la comida se eliminó mientras tanto), crea una comida nueva con `POST /v1/meals`;
  - los ítems se marcan como `user_edited` cuando se cambiaron sus gramos o la porción no es "toda".
- **"Descartar esta comida"** (tocar dos veces para confirmar; `discardMeal`) elimina la comida guardada automáticamente y su foto.
- La flecha de regreso solo sale de la pantalla. La comida guardada automáticamente se mantiene.

Las comidas guardadas se pueden editar después en el Diario (`/comida/[id]`: fecha, hora, tipo y título mediante `PATCH`), corregir los alimentos (ver el siguiente apartado) o eliminar (la foto también se elimina).

### 6. Editar los alimentos de una comida guardada

En `/comida/[id]`, el botón **"Editar alimentos y cantidades"** (`editor.tsx`) reutiliza la pantalla de revisión:

1. Construye un borrador con `editing: true`, el `meal_id`, la foto, el título, el tipo, la fecha y hora y los ítems actuales (con `per_g` calculado como valor guardado ÷ gramos, y `estimated` si su `food_ref` es `ai-estimate`).
2. Lo guarda en `sessionStorage` y navega a `/revisar`.
3. Ahí se pueden cambiar gramos y porciones, quitar ítems o agregar ingredientes. Con `editing: true` **no** aparecen el aviso "Ya quedó registrada" ni "Descartar esta comida" (la comida ya existía y no es un análisis nuevo).
4. "Guardar cambios" ejecuta `saveMeal`, que reemplaza el encabezado y todos los ítems con `PUT /v1/meals/:id`.

## Retención de fotos

El ajuste es `auth.users.photo_retention`, y se cambia en Perfil → Privacidad y datos. El valor por defecto es `30d`.

| Valor | Etiqueta en la interfaz | Qué hace el código |
|---|---|---|
| `none` | "Borrar al guardar la comida" | `autoSaveMeal` elimina la foto justo después del análisis y guarda la comida sin `photo_key`. `saveMeal` también descarta `photo_key` y elimina la foto. La pantalla de revisión solo usa la vista previa local. |
| `30d` | "Guardar 30 días" | La foto se conserva con la comida. El cron `photo-retention` (cada 6 horas) quita `photo_key` de las comidas con más de 30 días y borra esas fotos de S3 (ver [architecture.md](architecture.md#contenedor-cron)). La comida y sus datos se conservan; solo desaparece la foto. |
| `forever` | "Guardar siempre" | Se conserva hasta que se elimine la comida o la cuenta. El cron no la toca. |

Sea cual sea el ajuste:

- Si el análisis de una foto falla, la foto se borra de inmediato.

- Eliminar una comida (en el Diario, o al descartarla en la revisión) elimina su foto.
- Eliminar la cuenta elimina todo lo que está bajo `u/{userId}/`.
- Las fotos se sirven solo a su dueño, a través de `/api/photo` → `/v1/photo` (verificación de prefijo).

## Presupuestos

Código: `apps/web/src/lib/budget.ts`, `GET /api/budget`, `components/week-budget.tsx`.

| Valor | Cálculo |
|---|---|
| `dailyLimit` | las `kcal` del objetivo vigente (la fila más reciente de `profile.targets`), o 2000 si no hay ninguno |
| `weekLimit` | **7 × dailyLimit** |
| Semana | **de lunes a domingo**, en la zona horaria del usuario |
| `weekConsumed`, `dayConsumed` | de `/v1/stats` de meal-log para la semana |
| `daysLeft` | días desde la fecha de referencia hasta el domingo, inclusive (al menos 1) |
| `perDayToStayOnTrack` | `(weekLimit − kcal consumidas antes del día de referencia) / daysLeft`, acotado a `[0, dailyLimit]`. El máximo diario es un tope de salud: comer de menos en días anteriores nunca se "recupera" comiendo más. |
| `underPlanKcal` | las kcal semanales que quedarían sin usar aun comiendo el máximo diario en cada uno de los días restantes |

Dónde aparecen los presupuestos:

- **Hoy** muestra un anillo de calorías restantes del día, anillos de macros y una tarjeta "Esta semana".
- **Revisión** muestra los avisos descritos arriba.
- **Correo diario** incluye el total de la semana frente al límite semanal.

Nota: en la pantalla de revisión, la comida guardada automáticamente ya está incluida en `dayConsumed` y `weekConsumed`, y la verificación vuelve a sumar las kcal de la comida (`revisar/page.tsx`, `BudgetCheck`, alrededor de las líneas 235–236). Por eso los avisos pueden sobrestimar el total en una comida.
