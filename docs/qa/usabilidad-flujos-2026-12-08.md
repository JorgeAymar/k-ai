# Crítica de usabilidad de los flujos principales (2026-12-08)

Alcance: Hoy, Progreso, Diario, Escanear (Foto / Describir / Audio), Revisar y detalle de comida, a 390 px.

## Método y límite de esta revisión (leer primero)

**Es una revisión estática del código y de los textos (es), no una prueba en vivo.** Mi intento de crear usuarios `e2e-crit-*` con datos demo (script propio con Playwright y sesión insertada en la base de datos local) fue bloqueado por el control de permisos del entorno. Lo bloqueado fue leer las credenciales del `.env` y escribir directamente en la base. No lo rodeé. Por eso:

- No hay capturas de pantalla ni medidas reales de tiempo, y no probé las llamadas de IA (foto, texto).
- Los conteos de toques salen de leer los componentes y son estimaciones.
- Cada hallazgo cita el archivo y el texto exacto, así se puede comprobar rápido.
- El script ya está escrito en `/private/tmp/claude-501/s/986692553742/scratchpad/crit/run.mjs`. Crea los usuarios, hace capturas a 390 px de todos los flujos y borra los usuarios al final (con `finally`). Solo falta permiso para ejecutarlo.

Rutas base: `apps/web/src/app/(app)/...` y `apps/web/src/i18n/dict/es/...`.

## Conteo de toques por flujo (estimado)

| Flujo | Toques hasta terminar | Fricción principal |
|---|---|---|
| Foto | Botón central (1), obturador (2), cámara del sistema (1-2), "Guardar cambios" (opcional, ya está guardada) = **3-5** | La comida ya está registrada al analizar, pero la pantalla pide "Guardar" |
| Texto | Botón central (1), pestaña Describir (2), escribir o elegir ejemplo (3), Calcular calorías (4), Guardar (5) = **5** | Espera sin progreso visible |
| Voz | Botón central (1), pestaña Audio (2), micrófono (3), hablar, detener (4), Calcular (5), Guardar (6) = **6** | El dictado no se detiene solo; sin soporte, Audio es igual a Describir |
| Agua | Un toque en "+" o en un vaso = **1** | Dos controles para lo mismo y sin confirmación |
| Peso y ver el nuevo máximo | Progreso (1), bajar hasta la tarjeta (2), "Registrar peso" (3), escribir, Guardar (4) = **4 y desplazarse** | El aviso dura 4 s y no dice cuánto cambió |
| Editar alimentos de una comida | Comida (1), "Editar alimentos y cantidades" (2), ajustar gramos (3+), Guardar cambios (final) = **4 o más** | El paso de gramos es de ±10 |
| Ver ayer | Bajar hasta la tira semanal (1), día (2) = **2 con mucho desplazamiento** | La tira está después de calorías, macros y agua |
| Leer el presupuesto semanal | Bajar hasta el final de Hoy = **0 toques, pero está al fondo** | Es la última tarjeta de la pantalla |

---

## Prioridad ALTA

### A1. Hoy: tres números distintos para "cuánto me queda" y nombres que cambian
- **Estado (2026-12-08):** Hecho. Hero "Te quedan hoy" + "kcal disponibles hoy", "Comiste" / "Tu máximo diario"; aviso "Para cerrar la semana en el plan: hasta N hoy" cuando el tope del plan es menor; tarjeta semanal usa el mismo texto. Pendiente: ayuda de primera vez (aria-describedby) y unificar "máximo recomendado" en Progreso/Revisar.
- **Pantalla:** Hoy (tarjeta principal y tarjeta "Esta semana").
- **Problema:** El encabezado dice "Calorías de hoy" pero el número grande es lo que **queda** ("1,200 kcal disponibles"). Debajo hay "Consumidas" y "Máx. diario". Más abajo, la tarjeta semanal dice "de X kcal máx." y "máximo N kcal/día". Un usuario nuevo no sabe si "disponibles" es lo que puede comer hoy, si el "máx." es un tope médico o una meta, ni por qué hay dos topes diarios. Peor: `perDayToStayOnTrack` puede ser menor que el máximo diario. Hoy puede decir "1,800 disponibles" y la tarjeta semanal, "máximo 1,500 kcal/día hoy". Son dos respuestas a la misma pregunta.
- **Arreglo:**
  1. Un solo vocabulario: "Te quedan hoy" (número grande), "de 1,800 kcal (tu límite diario)" y "Comiste 600". Quitar "Calorías de hoy" y "Máx. diario" abreviado.
  2. Si `perDayToStayOnTrack < dailyLimit`, calcular el hero con ese valor, o decir en el hero "Para cerrar la semana en el plan: hasta N hoy".
  3. Añadir un `aria-describedby` o una línea breve de ayuda la primera vez: "Tu límite diario se calcula con tu peso y meta".
  4. Unificar "máx.", "máximo recomendado" (Progreso) y "máximo diario" (Revisar) en un solo término.
- **Archivos:** `apps/web/src/app/(app)/page.tsx` (sección hero, líneas ~84-104), `apps/web/src/components/week-budget.tsx`, `apps/web/src/i18n/dict/es/today.ts` (`heroToday`, `heroDay`, `kcalLeft`, `consumed`, `dailyMax`, `budget.*`), `apps/web/src/i18n/dict/es/log.ts` (`progress.maxTitle`, `budget.*`).

### A2. Ver ayer y leer el presupuesto semanal están enterrados al fondo de Hoy
- **Estado (2026-12-08):** Hecho. Selector `‹ día ›` (44 px) y tira semanal ahora justo bajo el encabezado; presupuesto semanal subido bajo el hero. Pendiente: plegar el agua.
- **Pantalla:** Hoy.
- **Problema:** Orden actual: encabezado, hero, macros (3 tarjetas), agua (con 8 vasos), **tira semanal**, comidas, **presupuesto semanal**. En 390 px la tira queda a ~900 px o más y el presupuesto, al final. Pasar a "ayer" exige desplazarse mucho. En cambio, el nombre del día (`Hoy`) no tiene flechas. El presupuesto semanal es la información de decisión más importante después del hero y es lo último que se ve.
- **Arreglo:**
  1. Poner un selector de día compacto bajo el saludo: `‹ Hoy ›` o `‹ Ayer, lun 7 dic ›`, con flechas de 44 px.
  2. Subir la tira semanal justo bajo el hero, o fusionarla con el selector.
  3. Mostrar el presupuesto semanal en una línea bajo el hero ("Semana: 6,200 de 12,600 kcal") que enlace a la tarjeta completa, o moverla antes de las comidas.
  4. Plegar el agua a una fila de una sola línea (contador y +/−) con los vasos desplegables.
- **Archivos:** `apps/web/src/app/(app)/page.tsx` (orden de secciones y `<nav aria-label={tt.week}>`), `apps/web/src/components/day-nav.tsx`, `apps/web/src/components/water-card.tsx`.

### A3. Revisar: el botón principal dice "Guardar comida/cambios" cuando la comida ya está guardada
- **Estado (2026-12-08):** Hecho. Con la comida guardada y sin cambios el botón dice "Listo" (va a Hoy, o atrás si se edita desde el detalle); con cambios, "Guardar cambios". Banner acortado.
- **Pantalla:** Revisar (después de foto o texto) y la edición desde el detalle.
- **Problema:** `autoSaveMeal` ya registra la comida al analizar. El banner dice "Ya quedó registrada en tu diario. Ajusta lo que haga falta y guarda los cambios", y el botón fijo dice "Guardar cambios" **aunque no haya cambios**. Hay que leer los dos textos para entender que no es obligatorio. Quien sale con la flecha atrás (alejada del pulgar) puede dudar si perdió la comida. Además hay un "Descartar esta comida" al final de una pantalla larga.
- **Arreglo:**
  1. Con `!dirty`: el botón dice "Listo" (o "Confirmar") y la acción es ir a Hoy. Con `dirty`: "Guardar cambios".
  2. Acortar el banner a "Guardada. Toca Listo o ajusta lo que quieras".
  3. La flecha atrás con meal_id y sin cambios debe salir sin pedir confirmación (ya lo hace); con cambios, el texto "Salir sin guardar" debe aclarar que la versión original se conserva.
- **Archivos:** `apps/web/src/app/(app)/revisar/page.tsx` (botón fijo inferior, `dirty`, banner `autoSaved`), `apps/web/src/i18n/dict/es/log.ts` (`review.autoSaved`, `saveChanges`, `saveMeal`, `leaveAsk`).

### A4. Peso: el nuevo máximo se anuncia en un aviso de 4 s sin contexto
- **Estado (2026-12-08):** Hecho. Mensaje de 8 s "máximo: anterior → nuevo", mensaje persistente junto al botón, desplazamiento y resalte de la tarjeta del máximo, pista permanente del rango, Cancelar y Guardar en una fila. Pendiente: acceso rápido desde Hoy/Perfil.
- **Pantalla:** Progreso (tarjeta Peso, tarjeta "Tu máximo recomendado").
- **Problema:** Tras guardar, el único feedback es un aviso arriba: "Peso registrado. Tu máximo ahora: N kcal al día", que desaparece en 4 s (`toast.tsx`). No dice si subió o bajó, ni cuánto, y la tarjeta con el máximo está más abajo, junto a la racha (sin resaltar el cambio). El botón "Guardar" queda deshabilitado, sin motivo visible, hasta que el peso esté entre 35 y 300 kg (la pista del rango aparece solo después de escribir). El formulario también pone el "Cancelar" en una fila aparte, lo que alarga la tarjeta.
- **Arreglo:**
  1. El aviso debe mostrar la diferencia: "Tu máximo ahora: 1,750 kcal al día (−30)". Subir su duración a unos 7 s para mensajes con números.
  2. Tras guardar, desplazar a la tarjeta "Tu máximo recomendado" y destacarla un momento (anillo o fondo).
  3. Mostrar el rango válido ("35 a 300 kg") como texto de ayuda permanente bajo el campo.
  4. Cancelar y Guardar en la misma fila.
  5. Valorar un acceso rápido a "Registrar peso" desde Hoy o Perfil.
- **Archivos:** `apps/web/src/app/(app)/progreso/weight-form.tsx`, `apps/web/src/components/toast.tsx`, `apps/web/src/app/(app)/actions.ts` (`addWeight` debería devolver también el máximo anterior), `apps/web/src/app/(app)/progreso/page.tsx` (tarjeta `max-kcal`), `apps/web/src/i18n/dict/es/log.ts` (`progress.weightSavedMax`).

### A5. Audio: la pestaña no funciona donde no hay dictado y el micrófono no se detiene solo
- **Estado (2026-12-08):** Hecho. Pestaña Audio oculta sin reconocimiento de voz (cae a Texto); el dictado se corta tras ~3 s de silencio y el foco pasa a "Calcular calorías"; texto visible "Toca el micrófono para terminar". Pestañas renombradas a Foto / Texto / Voz (corregido).
- **Pantalla:** Escanear, pestaña Audio.
- **Problema:** `DescribePanel` detecta `SpeechRecognition`; si no existe (Firefox, algunos iOS y modo PWA), la pestaña **Audio** muestra el mismo cuadro de texto que Describir, con la nota "Para dictar, usa el micrófono de tu teclado". Es una pestaña que promete voz y no la da. Además el dictado es `continuous`: nadie lo detiene salvo un segundo toque en el micrófono. El mensaje de ayuda (voiceHint) dice "Toca el micrófono y di qué comiste", pero la persona no sabe cuándo terminar de hablar.
- **Arreglo:**
  1. Ocultar la pestaña Audio si `!canSpeak` (pasar `canSpeak` al padre) o convertirla en un aviso claro.
  2. Detener el dictado tras unos 3 s de silencio (evento `onspeechend`) y enfocar "Calcular calorías".
  3. Cambiar el icono del micrófono al estado "Detener" con texto visible ("Toca para terminar"), no solo `aria-label`.
  4. Renombrar pestañas a "Foto / Escribir / Voz", más cercano al lenguaje del usuario ("Describir" y "Audio" no se distinguen bien).
- **Archivos:** `apps/web/src/components/describe-panel.tsx`, `apps/web/src/app/(app)/escanear/page.tsx` (pestañas), `apps/web/src/i18n/dict/es/log.ts` (`scan.tabText`, `scan.tabAudio`, `describe.*`).

---

## Prioridad MEDIA

### M1. Escanear: espera de texto sin progreso y pasos de foto simulados
- **Estado (2026-12-08):** Corregido. Botón Cancelar (AbortController) en foto y texto; en texto, línea de estado con spinner; aviso "Está tardando más de lo normal" a los 15 s. Si se cancela, un aviso aclara que la comida podría haberse guardado ya. Los cuatro pasos de la foto siguen siendo temporizados (no hay progreso real del servidor).
- **Pantalla:** Escanear (Describir y Foto).
- **Problema:** En Foto, los cuatro pasos ("Subiendo...", "Identificando...", "Estimando...", "Calculando...") cambian con temporizadores de 2.5 s, no con el progreso real; si tarda más, el último paso se queda quieto. En Describir solo cambia el botón a "Calculando…". En ambos no hay forma de cancelar mientras espera: las pestañas y el campo se deshabilitan.
- **Arreglo:** Añadir "Cancelar" mientras `busy` o `step >= 0` (AbortController). En texto, mostrar una línea de estado con spinner. En foto, avisar "Está tardando más de lo normal" a los 15 s.
- **Archivo:** `apps/web/src/app/(app)/escanear/page.tsx` (`onFile`, `onText`, timers), `apps/web/src/components/describe-panel.tsx`.

### M2. Escanear: el botón central no dice qué hace y la búsqueda manual es un icono mudo
- **Estado (2026-12-08):** Corregido. El botón central lleva rótulo visible "Registrar" (es/pt) / "Log" (en); en Escanear la lupa tiene rótulo visible "Buscar"; el enlace de Hoy pasó a "Agregar alimento" (con ícono +) y el + de cada tipo conserva "Registrar en {comida}". No se creó una hoja con tres opciones.
- **Pantalla:** Barra inferior y Escanear.
- **Problema:** El botón central usa un icono `ScanLine` sin texto y abre una pantalla con tres métodos. Quien quiera registrar por texto lo asocia mal con "escanear". La búsqueda manual es una lupa pequeña (3 rem) en la esquina inferior derecha sin texto. En Hoy, el "+" de cada tipo de comida abre la cámara (no la búsqueda) y "+ Buscar alimento" abre la búsqueda: dos "+" con resultados distintos.
- **Arreglo:** Rotular el botón central "Registrar" (icono +). En Escanear, dar a la lupa una etiqueta visible ("Buscar") o una cuarta pestaña. Hacer que el "+" de cada tipo de comida abra una hoja con las tres opciones (Foto, Escribir, Buscar), o renombrar los enlaces para que no se confundan.
- **Archivos:** `apps/web/src/components/bottom-nav.tsx`, `apps/web/src/app/(app)/escanear/page.tsx` (footer), `apps/web/src/app/(app)/page.tsx` (enlace `tt.add` y botón `addTo`), `apps/web/src/i18n/dict/es/today.ts` (`scanMeal`, `add`, `addTo`).

### M3. Editar alimentos: paso de ±10 g y dos pantallas que editan lo mismo
- **Estado (2026-12-08):** Corregido parcialmente. Paso proporcional de ± (5 g bajo 50 g, 10 g hasta 200 g, 25 g sobre eso); "Todo" ahora es "Toda la porción" y cada fila muestra los gramos resultantes de la porción elegida. Pendiente: hora y tipo siguen editándose en el detalle y en Revisar (se mantiene el editor rápido del detalle).
- **Pantalla:** Detalle de comida y Revisar.
- **Problema:** Corregir "200 g" a "150 g" con los botones son 5 toques. Hay que teclear o tocar mucho. Los botones "−" y "+" miden 44 px, pero solo cambian 10 g. Además, hora y tipo se editan en **dos** sitios (detalle y Revisar) con textos y botones distintos ("Guardar cambios" en ambos). Y "¿Cuánto comiste? Todo / ¾ / ½ / ¼" multiplica sobre los gramos que ya editaste, lo que puede confundir ("Todo" significa 100 %).
- **Arreglo:** Paso proporcional (5 g bajo 50 g, 10 g hasta 200 g, 25 g sobre eso) o un campo numérico que se enfoque al tocar la fila. En el detalle, quitar hora y tipo del bloque inferior o enlazar todo a un único editor. Renombrar "Todo" a "Toda la porción" y mostrar el factor aplicado en cada fila.
- **Archivos:** `apps/web/src/app/(app)/revisar/page.tsx` (`update`, botones Más/Menos, `PORTIONS`), `apps/web/src/app/(app)/comida/[id]/editor.tsx`.

### M4. Quitar un alimento no tiene deshacer
- **Estado (2026-12-08):** Corregido. Quitar un alimento muestra un aviso de 5 s con "Deshacer" (devuelve el alimento a su sitio y el estado de cambios) y la papelera quedó separada de las kcal.
- **Pantalla:** Revisar.
- **Problema:** El icono de papelera (16 px dentro de un área de 44 px) está pegado a las kcal del alimento. Un toque lo borra sin confirmación ni "Deshacer". En el detalle, "Eliminar comida" sí pide confirmación, así que el nivel de cuidado es inconsistente.
- **Arreglo:** Aviso con "Deshacer" de 5 s al quitar un alimento. Separar la papelera de las kcal.
- **Archivos:** `apps/web/src/app/(app)/revisar/page.tsx` (`remove`, botón `tr.remove`), `apps/web/src/components/toast.tsx` (soportar acción).

### M5. Progreso: el gráfico no tiene leyenda y el promedio no dice qué días cuenta
- **Estado (2026-12-08):** Corregido. Leyenda de una línea bajo el gráfico, línea "Promedio de N de M días con registro", pestaña "7 días" y etiquetas ya en 12 px (text-xs); el porcentaje solo aparece en la vista de 7 días y no hay selección de barra.
- **Pantalla:** Progreso.
- **Problema:** La barra rayada es el máximo diario y la de color, lo consumido, pero la explicación solo está en un comentario de código. El porcentaje sobre cada barra no tiene unidad en mes/3 meses (se quita el "%", fuente de 9 px). "Semana" aquí son los últimos 7 días, pero en Hoy "Semana" es lunes a domingo. El promedio se calcula solo con días registrados y no lo dice ("Promedio de kcal al día" con 2 días registrados parece un promedio de 7). Las etiquetas de eje de 9 px no se leen bien.
- **Arreglo:** Leyenda de una línea ("Rayado: tu máximo · Color: lo que comiste"). Título "Promedio (N días con registro)". Renombrar la pestaña a "7 días". Subir la fuente mínima a 11 px y mostrar el porcentaje solo en la barra seleccionada.
- **Archivos:** `apps/web/src/app/(app)/progreso/page.tsx` (bloque de barras y `tp.avgKcal`), `apps/web/src/i18n/dict/es/log.ts` (`progress.week`, `avgKcal`).

### M6. Hoy vacío (usuario nuevo): cinco tarjetas para "no hay nada"
- **Estado (2026-12-08):** Corregido. Con 0 comidas se muestra la tarjeta de bienvenida y una fila compacta de chips (Desayuno, Almuerzo, Cena, Snack) que abren Escanear con ese tipo; las tarjetas por tipo aparecen cuando hay al menos una comida. Macros y anillo en 0 se mantienen.
- **Pantalla:** Hoy sin comidas.
- **Problema:** Aparece la tarjeta "Registra tu primera comida" y, debajo, las cuatro tarjetas "Desayuno / Comida / Cena / Snack: Sin registro", cada una con su "+". Son cinco bloques que dicen lo mismo, y empujan el presupuesto semanal aún más abajo. Los tres macros en 0 g y el anillo en 0 % tampoco ayudan a quien no ha registrado nada.
- **Arreglo:** Con 0 comidas, mostrar solo la tarjeta de bienvenida más una fila compacta de chips (Desayuno, Comida, Cena, Snack) que abren Escanear con ese tipo. Mostrar las tarjetas por tipo solo cuando hay al menos una comida.
- **Archivo:** `apps/web/src/app/(app)/page.tsx` (`byType.map`, `day.meals.length === 0`).

### M7. Diario: el día se abre con un título que no parece enlace
- **Estado (2026-12-08):** Corregido. Cada día del Diario muestra "Ver día ›" junto al título (decorativo, el nombre del enlace sigue siendo el día) y se quitó el subtítulo. Pendiente (opcional): P/C/G por día.
- **Pantalla:** Diario.
- **Problema:** La única forma de ir a ese día en Hoy es tocar el título ("Ayer", "viernes, 4 de diciembre"), que se ve como un encabezado. Tampoco hay resumen de macros por día, ni buscar. El subtítulo ("Todo lo que comiste, día por día y a qué hora") ocupa espacio sin necesidad.
- **Arreglo:** Añadir un chevron `›` y la etiqueta "Ver día" al lado del título. Opcional: mostrar P/C/G del día.
- **Archivo:** `apps/web/src/app/(app)/diario/page.tsx`.

---

## Prioridad BAJA

### B1. Agua: dos controles para lo mismo y un vaso que se "des-llena"
- **Estado (2026-12-08):** Corregido parcialmente. Se mantienen vasos y −/+; tocar el último vaso lleno muestra el aviso "Quitaste un vaso". La tarjeta no se plegó.
- **Pantalla:** Hoy (tarjeta Agua).
- **Problema:** Hay botones −/+ y una cuadrícula de vasos. Tocar el último vaso lleno lo vacía (`n === value ? n - 1`), y eso sorprende. No hay confirmación visual más allá del cambio de color. Con meta de 8 la tarjeta ocupa unos 190 px.
- **Arreglo:** Mantener solo los vasos y el "+" más grande, o los vasos como indicador (no tocables). Hacer que el segundo toque en el último vaso deshaga con un aviso breve.
- **Archivo:** `apps/web/src/components/water-card.tsx`.

### B2. Encabezado de Hoy: dos accesos a Diario y nombre cortado
- **Estado (2026-12-08):** Corregido. Se quitó el icono duplicado de Diario del encabezado y el nombre usa break-words.
- **Pantalla:** Hoy.
- **Problema:** El icono de calendario del encabezado lleva a Diario, que ya está en la barra inferior con otro icono (cuaderno). Si no hay nombre, se muestra el usuario del correo con `break-all` (corta palabras a mitad) y `capitalize`.
- **Arreglo:** Quitar el icono duplicado, o usarlo para el selector de día (ver A2). Usar `break-words`.
- **Archivo:** `apps/web/src/app/(app)/page.tsx` (header).

### B3. Revisar: los colores de los puntos de confianza no tienen leyenda
- **Estado (2026-12-08):** Corregido. El punto de confianza solo aparece cuando hay un texto que lo explica (verde se quita) y es aria-hidden.
- **Pantalla:** Revisar.
- **Problema:** Punto verde, ámbar o rojo junto a cada alimento: significa distinta confianza, pero solo se explica en texto cuando es baja. Es información solo por color.
- **Arreglo:** Mostrar siempre un texto breve en los casos no verdes (ya se hace en dos) y quitar el punto en los verdes, o añadir una leyenda de una línea.
- **Archivo:** `apps/web/src/app/(app)/revisar/page.tsx` (punto con `bg-warn` / `bg-carbs` / `bg-secondary`).

### B4. Escanear: la nota "antes de la foto" queda debajo del visor
- **Estado (2026-12-08):** Corregido. La nota es un botón "Agregar detalles (opcional)" que despliega el campo, con el texto "escríbelos antes de tomar la foto".
- **Pantalla:** Escanear, Foto.
- **Problema:** El campo "Detalles del plato (opcional, antes de la foto)" está debajo del marco y encima del obturador. En pantallas bajas, el teclado lo tapa y es fácil pasarlo por alto. Si se escribe después de la foto, no sirve y no hay aviso.
- **Arreglo:** Cambiar a un botón "Añadir nota" que despliegue el campo, o ofrecer la nota en Revisar y reanalizar.
- **Archivo:** `apps/web/src/app/(app)/escanear/page.tsx`.

### B5. Aviso (toast) siempre arriba y de 4 s
- **Estado (2026-12-08):** Corregido. Los avisos van sobre la barra inferior, los errores de acciones (useSafely) duran 10 s e incluyen "Reintentar", y el aviso admite una acción (Deshacer).
- **Pantalla:** Todas.
- **Problema:** Los avisos aparecen en la parte superior, lejos del pulgar, y se van a los 4 s. Para errores (por ejemplo, el agua que no se guardó) puede ser poco. El texto de error no ofrece "Reintentar".
- **Arreglo:** Errores sin cierre automático, o con "Reintentar". Colocarlos sobre la barra inferior.
- **Archivo:** `apps/web/src/components/toast.tsx`.

---

## Lo que ya funciona bien (conservar)

- Áreas táctiles de 44 px o más en casi todo, con el obturador y los botones principales en la mitad inferior.
- Pantallas de Revisar y Escanear a pantalla completa y con botón principal fijo abajo.
- Banner fijo "Estás viendo: Ayer, ..." con "Volver a hoy"; el botón central de la barra inferior registra en el día que se está viendo.
- Mensajes de presupuesto sin reproche ("Es normal: mañana puedes retomar tu plan") y sin empujar a "recuperar" calorías.
- Confirmación en línea con foco inicial en Cancelar y textos de efecto claros.
- Estados vacíos con acción (Diario, Progreso, peso) y mensajes de error sin jerga.

## Top 5 para actuar primero

1. A1: unificar "disponibles / máx. diario / máx. semanal" y resolver el choque entre el hero y `perDayToStayOnTrack`.
2. A2: selector de día (‹ Hoy ›) arriba y presupuesto semanal visible sin desplazarse.
3. A3: botón "Listo" en Revisar cuando no hay cambios (la comida ya está guardada).
4. A4: aviso del peso con la diferencia del máximo y destacar la tarjeta.
5. A5: ocultar o arreglar Audio sin soporte y detener el dictado solo.
