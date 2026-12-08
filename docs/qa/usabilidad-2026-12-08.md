# Revisión de usabilidad de K-AI — 8 de diciembre de 2026

**Alcance de este informe:** jerarquía visual, respuesta de la app a cada acción (feedback) y esfuerzo necesario en los flujos principales. Accesibilidad y consistencia/textos/idiomas se revisan en informes aparte.

**Cómo se probó:** app real en local, pantalla de teléfono de 390 × 844, navegador Chrome automatizado, con cuentas temporales de prueba (borradas al terminar). La respuesta de la IA (foto y texto) se simuló, así que no se evaluó la calidad ni el tiempo real del análisis. No se probó en un iPhone o Android físico. No se cambió código.

## Resumen ejecutivo

K-AI es clara y agradable: lo que queda por comer hoy se entiende de un vistazo y registrar una comida de **hoy** es rápido. Los problemas aparecen al registrar **cosas de otro día** y en la **confirmación de lo que pasó** después de tocar algo.

- **Agua de ayer:** guardar funciona, pero la pantalla no dice con palabras qué día se está viendo, el agua queda fuera de la vista y, si se toca un vaso antes de que cargue el día elegido, **se guarda en hoy**.
- **Fecha y hora:** se pueden elegir al registrar, pero solo al final, en tres campos pequeños sin título. Si se está viendo ayer y se toca "+ Agregar", la comida se propone para **hoy**.

Total: **16 hallazgos** — 5 de severidad Alta, 8 Media y 3 Baja. Esfuerzo: Bajo = menos de medio día; Medio = 1 a 2 días; Alto = más de 2 días (estimaciones orientativas).

## Las 5 prioridades

1. **UX-01** Evitar que el agua se guarde en el día equivocado mientras carga.
2. **UX-03** Que "+ Agregar" y la cámara respeten el día seleccionado.
3. **UX-02** Mostrar claramente "Estás viendo: Ayer" y acercar el Agua.
4. **UX-04** Fecha y hora visibles, con título y legibles al registrar.
5. **UX-05** Permitir corregir alimentos y gramos de una comida ya guardada.

## Hallazgos

Las capturas están en `docs/qa/screens/usabilidad/`.

### Severidad Alta

#### UX-01 · Un vaso tocado mientras carga otro día se guarda en el día anterior en pantalla
- **Pantalla:** Hoy (selector de día y Agua).
- **Problema:** al tocar "7" (ayer) nada cambia hasta que llega la respuesta: sigue marcado el día 8 y no hay indicador de carga. Un vaso tocado en ese momento se guarda en **hoy**; después aparece ayer con 0 vasos y parece que "no se pudo marcar".
- **Evidencia:** `19-ayer-cargando.png`. Prueba con 3 segundos de demora añadida (conexión lenta): 0,7 s después de tocar ayer seguía seleccionado hoy; tras tocar 2 vasos, hoy quedó con 2 y ayer con 0.
- **Recomendación:** marcar el día tocado al instante, atenuar el contenido y bloquear Agua hasta que cargue.
- **Esfuerzo:** Bajo-Medio.
- **Estado:** Corregido. El día tocado se marca al instante, el contenido queda inactivo hasta cargar y la tarjeta de agua se remonta por fecha. Prueba E2E con respuesta retrasada añadida (sin ejecutar)

#### UX-02 · No es evidente qué día se está viendo ni que el Agua pertenece a ese día
- **Pantalla:** Hoy con un día pasado seleccionado.
- **Problema:** el único indicio es un círculo verde en la tira de días. El encabezado sigue diciendo "Buenos días", no aparece "Ayer" ni la fecha, el título cambia solo a "Comidas del día" y la tarjeta dice "Agua" sin día. El Agua está al final, después del resumen semanal.
- **Evidencia:** `17-ayer-primera-vista.png`, `18-ayer-agua.png`. El título "Agua" está a 1.206 px del inicio y la pantalla mide 844 px: hay que desplazarse, y al hacerlo la tira de días ya no se ve.
- **Recomendación:** franja visible y fija "Estás viendo: Ayer, lun 7 dic · Volver a hoy"; titular "Agua de ayer"; subir el Agua justo debajo de los macros (o una fila compacta con botón "+1 vaso").
- **Esfuerzo:** Bajo.
- **Estado:** Corregido. Franja fija «Estás viendo: …», «Agua · ayer» y Agua debajo de los macros

#### UX-03 · Registrar desde un día pasado guarda en hoy
- **Pantalla:** Hoy (día pasado) → "+ Agregar", cámara o tarjeta vacía → Revisar.
- **Problema:** el día elegido se pierde; la fecha propuesta es la de hoy. Es fácil no notarlo.
- **Evidencia:** viendo el 7 de diciembre, "+ Agregar" abrió la revisión con fecha 8 de diciembre.
- **Recomendación:** llevar el día seleccionado al registro, con la fecha ya puesta y un aviso "Registrando para ayer".
- **Esfuerzo:** Medio.
- **Estado:** Corregido. «+ Buscar alimento», tarjeta vacía y cámara conservan el día; Revisar avisa «Registrando para …»

#### UX-04 · Fecha y hora existen, pero se ven mal y llegan tarde
- **Pantalla:** Revisar comida (y detalle de comida).
- **Problema:** tres campos pequeños en una fila, sin título "¿Cuándo comiste?", con texto cortado ("08/12/202", "a.m" incompleto). No se puede indicar el momento antes de tomar la foto o describir. Además, al cambiar la hora el tipo no se actualiza: a las 9:15 p. m. seguía "Desayuno".
- **Evidencia:** `23-revisar.png`, `24-revisar-ayer.png`, `10-comida.png`. El corte se observó en Chrome; conviene confirmarlo en iPhone y Android.
- **Recomendación:** sección "¿Cuándo comiste?" con accesos "Ahora / Hoy / Ayer", fecha y hora en una segunda fila más ancha, y ajustar el tipo según la hora mientras la persona no lo haya elegido a mano.
- **Esfuerzo:** Bajo-Medio.
- **Estado:** Corregido. «¿Cuándo comiste?» con Ahora/Hoy/Ayer, campos con título, tipo según la hora y «Cuándo lo comiste» en Escanear/Describir. Falta confirmar en iPhone y Android

#### UX-05 · Una comida guardada no permite corregir sus alimentos ni cantidades
- **Pantalla:** Detalle de comida.
- **Problema:** solo se editan nombre, tipo, fecha y hora. Si la porción está mal, hay que borrar la comida y registrarla de nuevo.
- **Evidencia:** `10-comida.png` (los alimentos son solo lectura).
- **Recomendación:** reutilizar en el detalle los controles de Revisar (gramos, quitar, añadir alimento).
- **Esfuerzo:** Medio-Alto.
- **Estado:** Corregido. El detalle abre la revisión con los alimentos guardados y reemplaza la comida

### Severidad Media

#### UX-06 · La comida se guarda sola "ahora", y la pantalla se comporta como si faltara guardar
- **Pantalla:** Escanear → Revisar.
- **Problema:** tras analizar, la comida ya queda en el diario de hoy con la hora actual. Si se cambia la fecha o las porciones y se vuelve con la flecha, esos cambios se pierden sin aviso y queda la versión original en hoy.
- **Evidencia:** comportamiento definido en `apps/web/src/lib/autosave.ts`; el aviso "Ya quedó registrada" está arriba y el botón dice "Guardar cambios". La flecha no pide confirmación. (Con la IA simulada no se probó este tramo en pantalla.)
- **Recomendación:** al salir con cambios, preguntar "¿Guardar los cambios?"; indicar en el aviso el día y la hora con que quedó registrada.
- **Esfuerzo:** Bajo-Medio.
- **Estado:** Parcial. Pide confirmación al salir con cambios por la flecha de la app (no con el gesto atrás del sistema); el aviso no repite día y hora, que se ven en la sección de abajo

#### UX-07 · Cerrar la cámara durante el análisis no lo cancela
- **Pantalla:** Escanear (analizando).
- **Problema:** se toca la X, se vuelve a Hoy y segundos después la app salta sola a Revisar. En la app real la comida además queda registrada.
- **Evidencia:** reproducido: tras cerrar, URL en Hoy; al llegar la respuesta, cambió a `/revisar`. `26-foto-analizando.png` muestra que no hay botón "Cancelar".
- **Recomendación:** botón "Cancelar" que detenga el proceso y no registre; o, si se deja seguir, avisar con un mensaje discreto sin cambiar de pantalla.
- **Esfuerzo:** Medio.
- **Estado:** Corregido. Si se cierra la cámara, no cambia de pantalla y avisa que la comida quedó registrada. No hay botón para cancelar el análisis

#### UX-08 · Falta señal de "cargando" al navegar
- **Pantalla:** toda la app (cambio de día, semana, rango en Progreso, pestañas).
- **Problema:** con conexión lenta, el toque parece no haber hecho nada.
- **Evidencia:** `19-ayer-cargando.png`; la app no define pantallas de carga.
- **Recomendación:** marcar de inmediato lo tocado y mostrar un esqueleto o barra de progreso.
- **Esfuerzo:** Bajo-Medio.
- **Estado:** Corregido. Esqueleto de carga, marca del día tocado y señal en pestañas y rangos

#### UX-09 · Si falla guardar un vaso, desaparece toda la pantalla
- **Pantalla:** Hoy (Agua).
- **Problema:** aparece "Algo salió mal. No pudimos cargar esta pantalla", aunque lo que falló fue guardar.
- **Evidencia:** `20-agua-error.png` (conexión cortada al tocar un vaso).
- **Recomendación:** devolver el vaso a su estado anterior y mostrar "No se guardó el agua. Reintentar", sin salir de Hoy.
- **Esfuerzo:** Bajo.
- **Estado:** Corregido. El vaso vuelve atrás y aparece un aviso

#### UX-10 · Guardar, editar o cambiar ajustes no confirma nada
- **Pantalla:** Revisar, Detalle, Peso, Perfil, Privacidad (fotos).
- **Problema:** no hay mensaje "Guardado" ni "Eliminado". Editar una comida abierta desde Hoy termina en Diario, lo que desorienta.
- **Evidencia:** `25-despues-guardar.png`, `38-despues-editar.png`; al cambiar la retención de fotos no apareció ningún aviso.
- **Recomendación:** mensaje breve de confirmación (con "Deshacer" al eliminar) y volver a la pantalla de origen.
- **Esfuerzo:** Medio.
- **Estado:** Parcial. Hay confirmaciones. Falta «Deshacer» al eliminar y volver a la pantalla de origen tras editar

#### UX-11 · Acciones con consecuencias se ejecutan con un solo toque
- **Pantalla:** Administración (Bloquear, Revocar invitación) y Privacidad ("Cerrar sesión en todos los dispositivos", retención de fotos).
- **Problema:** un toque accidental deja a alguien sin acceso o cierra la propia sesión. Eliminar sí pide confirmación.
- **Evidencia:** `15-admin.png`, `13-privacidad-datos.png`; revisado en el código (no se pulsaron en la prueba).
- **Recomendación:** confirmación corta que explique el efecto.
- **Esfuerzo:** Bajo.
- **Estado:** Corregido. Confirmación en bloquear, revocar y cerrar todo. La retención de fotos solo confirma con un aviso

#### UX-12 · En el registro de datos, "Continuar" se apaga sin explicar por qué
- **Pantalla:** Bienvenida, "Cuéntanos de ti".
- **Problema:** con año 2015 y altura 90 cm el botón queda inactivo y no hay ningún mensaje.
- **Evidencia:** `32-onb-datos-invalidos.png`.
- **Recomendación:** mensaje junto a cada campo ("Debes tener 18 años o más", "Entre 120 y 230 cm").
- **Esfuerzo:** Bajo.
- **Estado:** Corregido. Igual que CON-04

#### UX-13 · El resumen semanal confunde al mirar un día pasado
- **Pantalla:** Hoy (ayer).
- **Problema:** sigue titulado "Esta semana" y, siendo martes, al mirar el lunes habla de "los próximos 7 días".
- **Evidencia:** `18-ayer-agua.png`.
- **Recomendación:** calcular los días restantes desde hoy, o mostrar en días pasados solo el total de esa semana.
- **Esfuerzo:** Bajo.
- **Estado:** Corregido. En días pasados solo el total de esa semana

### Severidad Baja

#### UX-14 · No se pueden registrar más vasos que la meta
- **Pantalla:** Hoy (Agua).
- **Problema:** con meta de 8, no hay forma de anotar el noveno. Quitar un vaso (tocar de nuevo el último) no se explica.
- **Evidencia:** `18-ayer-agua.png`.
- **Recomendación:** controles "− / +" junto al contador.
- **Esfuerzo:** Bajo.
- **Estado:** Corregido. Botones − y + (hasta 30 vasos)

#### UX-15 · El aviso de instalación tapa el contenido
- **Pantalla:** Hoy (y otras).
- **Problema:** flota sobre las comidas del día, en la primera vista.
- **Evidencia:** `36-banner-android.png`, `37-banner-ios.png`.
- **Recomendación:** mostrarlo como tarjeta dentro de la página, o después de la primera comida registrada.
- **Esfuerzo:** Bajo.
- **Estado:** Corregido. El aviso va dentro de la página; el cierre sigue siendo permanente

#### UX-16 · Un día pasado sin comidas dice "Registra tu primera comida"
- **Pantalla:** Hoy (cualquier día sin registros).
- **Problema:** a alguien con historial le suena a error, y la tarjeta lleva a registrar para hoy (ver UX-03).
- **Evidencia:** `05-hoy-vacio.png`; el texto es el mismo para todos los días.
- **Recomendación:** "No registraste comidas este día · Añadir".
- **Esfuerzo:** Bajo.
- **Estado:** Corregido. «No registraste comidas este día»

## Conclusión sobre "no puedo marcar el agua de ayer"

**El guardado funciona.** Se marcaron 3 vasos en ayer, se recargó la página y seguían ahí; hoy quedó en 0. Por eso la prueba automática pasa: espera a que cargue el día y va directo al vaso.

Lo que le puede pasar a una persona:
1. Toca ayer y, antes de que cargue, toca un vaso: se guarda en hoy (UX-01, reproducido).
2. No sabe si está en ayer, o no encuentra el Agua porque está abajo y sin fecha (UX-02).

No se puede saber desde aquí cuál le ocurrió, ni en qué versión probó (local o la publicada). Conviene preguntárselo. Corregir UX-01 y UX-02 cubre ambas causas.

## Esfuerzo en los flujos principales

| Flujo | Toques aproximados | Comentario |
|---|---|---|
| Foto de una comida de hoy | 2 + tomar la foto | Muy bien; queda guardada sola |
| Describir una comida de hoy | 4 + escribir | Bien |
| Registrar a mano una comida de ayer | unos 10 + escribir | Fecha, hora y tipo se corrigen al final (UX-03, UX-04) |
| Agua de ayer | 2 + desplazarse | UX-01, UX-02 |
| Corregir gramos de una comida guardada | borrar y registrar de nuevo | UX-05 |

## Jerarquía visual (primera impresión)

- **Hoy:** la mirada va primero a las kcal disponibles; es lo correcto. Después, macros y comidas. El Agua, que es una acción diaria, queda la última.
- **Revisar:** destacan el total y "Guardar"; la fecha y la hora pasan desapercibidas.
- **Escanear:** muy clara, una sola acción dominante.

## Lo que funciona bien

- El anillo de calorías y el botón central de cámara hacen evidente para qué sirve la app (`04-hoy.png`).
- Aviso en Revisar de cuánto quedará del presupuesto, que distingue "hoy" de "ese día" (`24-revisar-ayer.png`).
- Las fechas futuras se rechazan con un mensaje claro.
- Tras guardar una comida de ayer, la app muestra ayer.
- Análisis de foto con pasos visibles; describir muestra "Calculando…" y conserva el texto si falla (`22-describir-error.png`).
- Errores de inicio de sesión útiles, con salida directa a "Entrar con un código"; los intentos restantes del código se informan.
- El alimento dudoso se marca con "¿Es correcto? Revisa la porción".
- El registro inicial es corto, con barra de avance y un resumen comprensible (`35-onb-resumen.png`).

## Estado

Verificado con tipos y pruebas unitarias. Las pruebas E2E se actualizaron pero no se ejecutaron, y las pantallas con sesión no se revisaron en el navegador.

| ID | Estado |
|---|---|
| UX-01 | Corregido |
| UX-02 | Corregido |
| UX-03 | Corregido |
| UX-04 | Corregido |
| UX-05 | Corregido |
| UX-06 | Parcial |
| UX-07 | Corregido |
| UX-08 | Corregido |
| UX-09 | Corregido |
| UX-10 | Parcial |
| UX-11 | Corregido |
| UX-12 | Corregido |
| UX-13 | Corregido |
| UX-14 | Corregido |
| UX-15 | Corregido |
| UX-16 | Corregido |
