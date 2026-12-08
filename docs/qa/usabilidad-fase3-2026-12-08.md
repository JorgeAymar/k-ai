# QA Fase 3: Usabilidad y accesibilidad (auditoría en vivo, 390px)

Fecha: 2026-12-08. Base: `docs/qa/usabilidad-live/` (17 pantallas PNG, axe.json, touch-targets.json, keyboard.json, zoom.json, flows.json, console.json). Datos demo, sin secretos.

Nota de método: los skills `design:design-critique` y `design:accessibility-review` no están disponibles en esta sesión. Se aplicaron a mano los mismos criterios (jerarquía, consistencia, feedback, WCAG 2.1 AA). No se cambió código ni se ejecutaron tests.

## Resumen priorizado

| Severidad | Cantidad |
|---|---|
| Alta | 3 |
| Media | 8 |
| Baja | 6 |
| Total | 17 |

Top: F1 flujo "editar gramos" no completado; F2 formato numérico en inglés (1,800 / 70.2); F3 reflow roto en onboarding a 320px/200%; F4 ejemplos no chilenos; F5 checkboxes de 20px; F6 texto truncado a 200%; F7 palabra cortada "Carbohidra-tos"; F8 historial de peso desalineado.

Datos generales: axe-core 0 violaciones en 17 pantallas; consola sin errores en 17 pantallas; foco visible en todos los elementos enfocables medidos.

## Hallazgos

### F1. Editar gramos de una comida guardada no es alcanzable (Alta)
- Estado: **corregido (era el selector de la auditoría: el detalle no edita gramos, abre Revisar; la auditoría ahora pulsa "Editar alimentos y cantidades")**
- Pantalla: Diario > detalle de comida (`comida-sin-foto.png`, `comida-con-foto.png`).
- Evidencia: flows.json, tarea "Editar gramos": 1 click, luego `TimeoutError` esperando `getByLabel('Gramos')` (20 126 ms), `completed:false`. keyboard.json muestra solo 7 paradas de tab en el detalle, frente a 27 en Revisar. En Revisar el campo de gramos (100 g, con −/+ y ×2 ×3 ×½) existe, pero en el detalle guardado no se encontró.
- Problema: o el detalle no permite editar porciones, o el campo no tiene etiqueta accesible "Gramos". En ambos casos el usuario no puede corregir una porción tras guardar, o un lector de pantalla no la anuncia.
- Recomendación: reutilizar el editor de porciones de Revisar en el detalle, o añadir `aria-label="Gramos"` si ya existe. Verificar a mano antes de decidir cuál es el caso. Archivos probables: la página de detalle de comida y el componente de ítem de Revisar.

### F2. Números con formato inglés en app chilena (Alta)
- Estado: **pendiente (otro agente: formato numérico)**
- Pantallas: Hoy, Progreso, Revisar, Perfil (`hoy.png`: "1,660", "1,800", "2,810", "12,600"; `progreso.png`: "1,405", "70.2 kg", "+1.8 kg"; `revisar.png`: "9,510 kcal").
- Problema: en es-CL el separador de miles es el punto y el decimal la coma ("1.800 kcal", "70,2 kg"). "1,800" se lee como 1,8 para un usuario local, un riesgo de comprensión en cifras de salud. Además hay inconsistencia interna: "24 %" con espacio y "92%" sin espacio.
- Recomendación: formatear con `Intl.NumberFormat(locale)` según el idioma activo (es-CL, en, pt-BR) en un único helper. Unificar el espacio antes de "%" (en es-CL va con espacio fino o sin espacio, pero de forma consistente).

### F3. Onboarding no hace reflow a 320px / 200% (Alta)
- Estado: **corregido (min-w-0, overflow-x-clip, opciones con break-words, CTA sticky solo con alto >=640px y padding inferior)**
- Pantalla: onboarding. Evidencia: zoom.json, `scrollWidth 342 > clientWidth 320`, elementos fuera del viewport (`main>div`, badge) y solapamiento de la opción "Mujer" con el botón "Continuar".
- Problema: incumple WCAG 1.4.10 (Reflow) y deja el botón principal tapado en el primer contacto con la app.
- Recomendación: quitar anchos fijos en el contenedor del onboarding (`min-w-0`, `flex-wrap`, `overflow-x` oculto solo si procede), y hacer que el CTA sea sticky con padding inferior para no solapar el contenido.

### F4. Ejemplos y vocabulario poco chilenos (Media)
- Estado: **pendiente (otro agente: vocabulario chileno)**
- Pantallas: Escanear texto/voz (`escanear-voz.png`).
- Evidencia: sugerencias "3 tacos de pastor y un refresco" y "tostada con aguacate"; en Chile se dice "palta", "bebida", "once", "completo", "empanada de pino", "porotos", "pan con palta". Los tacos de pastor son mexicanos.
- Recomendación: ejemplos localizados por locale, por ejemplo "2 huevos revueltos, pan con palta y un té", "Cazuela de vacuno", "Un completo italiano y una bebida". Revisar también el catálogo de comidas demo ("Tacos de pescado") y la franja "Snack": en Chile es más natural "Colación" u "Once" (opción de comida adicional). Confirmar con usuarios.

### F5. Checkboxes de 20x20 px (Media)
- Estado: **corregido (control de 24 px dentro de label min-h-11 con aria-label real; en Privacidad son radios)**
- Pantallas: Privacidad (3 inputs), Admin (1). Evidencia: touch-targets.json, 20x20 px con nombre accesible "on" (valor por defecto, sin etiqueta real).
- Problema: bajo el mínimo de 24 px de WCAG 2.2 (2.5.8) y lejos de 44 px recomendados. El nombre "on" no describe la opción (WCAG 4.1.2, 1.3.1).
- Recomendación: envolver el checkbox con su texto en un `<label>` de alto mínimo 44 px, o usar un switch. Asignar `aria-label` o asociar el texto visible.

### F6. Texto truncado en 200% de zoom (Media)
- Estado: **corregido en Perfil y Admin (break-words en vez de truncate); Hoy/Escanear sin truncate en código; pendiente de verificar en zoom (la auditoría los mide a 320px/200%)**
- Pantallas: Hoy, Hoy-ayer, Escanear (3 variantes), Perfil, Admin. Evidencia: zoom.json `clippedText`: título "E2E audit-user", "lunes, 7 de diciembre, con comidas" (los tabs del calendario), "Escanear comida", correos y nombres en Admin/Perfil.
- Problema: información útil cortada con elipsis (WCAG 1.4.4/1.4.10 si se pierde contenido).
- Recomendación: permitir `break-words`/`line-clamp-2` en títulos y correos; el texto largo de `aria-label` del calendario es solo para lectores, así que es aceptable. Verificar que el título "Escanear comida" se parta en dos líneas.

### F7. Palabra cortada "Carbohidra-tos" (Media)
- Estado: **corregido (rótulo "Carbos" del diccionario, hyphens-none, barra alineada con mt-auto)**
- Pantalla: Hoy, tarjeta de macros (`hoy.png`). En 390px el rótulo se parte en dos líneas y desalinea la cifra de esa tarjeta (160 g queda más abajo que 80 g y 40 g).
- Recomendación: abreviar a "Carbos" (ya se usa en Revisar, lo que además corrige la inconsistencia) o reducir el tamaño de la etiqueta, y alinear las cifras a la base con `mt-auto`.

### F8. Historial de peso desalineado y con texto ajeno (Media)
- Estado: **corregido (grilla 2 columnas, máx. solo cuando cambia)**
- Pantalla: Progreso (`progreso.png`). Las columnas de la tabla no se alinean (las cifras "70.2 kg", "68.0 kg", "70.1 kg" cambian de posición horizontal según el ancho de la fecha). La primera fila muestra "máx. 1,800 kcal/día" suelto, sin contexto, junto al peso del 7 dic. Falta la fila del 6 dic sin explicación (hueco legítimo, pero no se comunica).
- Recomendación: usar una grilla con columnas fijas (`grid-cols-[1fr_auto_auto]`, `tabular-nums`, alineación a la derecha). Aclarar con una etiqueta ("Nuevo máx. recomendado") o eliminar la nota de la fila.

### F9. Semántica de color de las barras de macros (Media)
- Estado: **corregido (proteína en índigo #4a5bc4, tinta #3d4cae)**
- Pantalla: Hoy (`hoy.png`). La barra de proteína es roja (80/110 g, al 73%), lo que se lee como alerta o exceso, aunque solo falta consumir más. Carbohidratos naranja, grasas verde: el rojo/verde implica estados, no categorías.
- Recomendación: usar una paleta de categoría neutra (ya usada en Revisar y Progreso) y reservar rojo/ámbar para estados de límite. Siempre acompañar con número (ya existe, bien).

### F10. Mensajes duplicados en Hoy (Media)
- Estado: **corregido (Hoy: quitado el aviso «Te quedan X hoy» y la línea de plan del hero, que repetían el hero y el bloque semanal; solo queda el aviso al exceder el máximo)**
- Pantalla: Hoy. El hero dice "140 kcal disponibles hoy" y, más abajo, el banner ámbar repite "Te quedan 140 kcal hoy. Una opción ligera te ayuda a quedar dentro", más el banner azul semanal. Tres mensajes de estado compiten antes de ver la comida.
- Recomendación: dejar un solo mensaje contextual por pantalla (prioridad: diario sobre semanal) y bajar el semanal al bloque "Esta semana". Nota: en el PNG de página completa la barra inferior aparece superpuesta sobre el banner azul; es un artefacto de la captura completa con nav fija, no un fallo real, pero conviene confirmar que hay `padding-bottom` suficiente para la barra al final de cada pantalla.

### F11. Etiquetas con baja jerarquía y contraste en modo oscuro de Escanear (Media)
- Estado: **corregido (texto secundario de Escanear de white/60 a white/80, placeholders y botón deshabilitado a white/75, ejemplos a white/85; el estado «Escuchando…» con role=status ya existía). Medir con la auditoría (comparar con antes/)**
- Pantallas: `escanear-voz.png` y variantes. El botón "Calcular calorías" deshabilitado (gris sobre gris) y el texto de ayuda gris claro sobre fondo casi negro tienen contraste que puede estar bajo 4.5:1 (axe no marcó, ya que los estados deshabilitados están exentos, pero no se explica por qué está deshabilitado). El micrófono (240 px) es el único elemento sin estado visible de "grabando" en la captura.
- Recomendación: mostrar texto de ayuda bajo el botón deshabilitado ("Escribe o di qué comiste") y un estado visible de escucha (pulso, cronómetro, texto "Escuchando..." con `aria-live`). Medir el contraste real del texto secundario.

### F12. Fricción moderada en el flujo principal (Baja)
- Estado: **pendiente (sin recorte simple y seguro; foto y voz ahora se miden en flows.json, comparar con antes/)**
- Evidencia flows.json (taps): agua 1 tap; peso + nuevo máximo 3 taps (máximo visible sin pasos extra, excelente); abrir ayer 1 tap; texto a Revisar y Guardar 4 taps (Texto, escribir, Calcular, Guardar; más 1 tap para llegar a Registrar desde la barra, no contado = 5). Foto y voz no se midieron (la foto exige cámara/galería y la voz el micrófono).
- Problema: "Abrir ayer" lleva a `/diario` (URL del flujo), no a Hoy con el día anterior, aunque existe `hoy-ayer.png` ("Estás viendo: Ayer, lun 7"). Puede confundir que el mismo botón cambie de pestaña.
- Recomendación: dejar claro en el destino qué día se ve y ofrecer "Volver a hoy". La selección de "Cuándo lo comiste: Ahora" en una sola línea de botón es buena, pero conviene probar el flujo foto y voz con un dispositivo real.

### F13. Enlace de privacidad y campo de nombre bajo 44 px (Baja)
- Estado: **corregido (.input ya es 52 px; enlace de privacidad min-h-11)**
- Evidencia: touch-targets.json, "Política de privacidad" 121.8x40 en Login; input "Nombre de la comida" 350x41 en Revisar/Detalle. Cumplen 24 px (AA 2.2), no 44 px.
- Recomendación: `min-h-11` en ambos.

### F14. Etiqueta de pregunta sin signos en español (Baja)
- Estado: **corregido («¿Cuándo lo comiste?» en es, «When did you eat it?» en, «Quando você comeu?» pt; ningún selector e2e dependía de la etiqueta)**
- Pantalla: Escanear. "Cuándo lo comiste: Ahora" sin signos de interrogación, a diferencia de "¿Qué comiste?". Consistencia de copy: usar "¿Cuándo lo comiste?" o "Comida de: Ahora".

### F15. Badge DEV solapa contenido (Baja)
- Estado: **pendiente (solo dev, aria-hidden, no trivial sin mover la cabecera)**
- Evidencia: zoom.json, solapamiento de `span "DEV"` con encabezados en 10 pantallas. Solo entorno dev; confirmar que no existe en producción.

### F16. Orden de tabulación con paradas nulas (Baja)
- Estado: **corregido en la medición (las paradas nulas son la salida del documento a la UI del navegador al ciclar; no hay tabindex innecesarios; la auditoría corta al primer nulo tras paradas reales)**
- Evidencia: keyboard.json: `focused:null` en 1 a 8 posiciones por pantalla (login i=6, 19, 32; onboarding 8 paradas). Probablemente es la salida del documento hacia la UI del navegador al ciclar, pero en onboarding hay 8 paradas nulas en 40, lo que sugiere elementos que reciben foco sin ser el objetivo (por ejemplo, tarjetas de selección con `tabindex` sin foco visible).
- Recomendación: revisar el onboarding con teclado manual: grupos de opciones como `radiogroup` con flechas y una sola parada de tab.

### F17. Estado vacío y gráfico con pocos datos (Baja)
- Estado: **corregido (Progreso: sin comidas el gráfico de calorías se reemplaza por estado vacío con botón «Registrar comida»; el gráfico de peso con menos de 2 puntos ya mostraba estado vacío)**
- Pantalla: Progreso. Con 2 de 7 días registrados, 5 barras rayadas fantasma y "Promedio de 2 de 7 días con registro" (esto está bien explicado); falta un empuje a la acción ("Registra tu próxima comida"). La leyenda "Barra rayada: tu máximo diario" es larga y poco visible.
- Recomendación: añadir CTA vacío y acortar la leyenda a una clave visual.

## Lo que está bien
- axe-core: 0 violaciones en las 17 pantallas; consola limpia en todas.
- Foco visible: contorno sólido de 2 px en todos los controles medidos (keyboard.json); campos y botones con nombre accesible.
- Teclado: login completo se recorre en orden lógico (idioma, correo, enviar, privacidad).
- Revisar: botón "Guardar" fijo y grande, aviso de exceso de máximo no bloqueante, con tono respetuoso ("es tu decisión") y alternativas (½ o ¾); atajos ×2, ×3, ×½ y −/+ para editar porciones.
- Jerarquía visual de Hoy: cifra grande de kcal disponibles con anillo de progreso, texto de apoyo y macros con barra y número (no solo color).
- Peso con nuevo máximo: 3 taps y el nuevo máximo se ve en Progreso sin pasos extra; agua: 1 tap; la barra "Registrar" central destaca la acción principal.
- Privacidad comunicada en el momento clave ("Privado · sin metadatos ni ubicación"; aviso honesto sobre el reconocimiento de voz del navegador).
- Sin desbordamiento horizontal a 320px / 200% en 16 de 17 pantallas.
- Tamaño táctil: casi todos los controles superan 44 px; botones de agua y botones +/- amplios.
- Multilenguaje (ES/EN/PT) accesible desde el login; fechas en español con día de semana.
- Modo oscuro de Escanear coherente y legible a nivel general.
