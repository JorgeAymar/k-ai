# Auditoría de redundancias — 2026-12-08

Alcance: auditoría de solo lectura del código (`apps/web/src`, `tests/e2e`, `docs/`) y de las capturas de `docs/qa/usabilidad-live/`. No se ejecutó nada ni se tocó código.
Criterio del dueño: "el menú Diario sobra porque su información ya está en Hoy; la app no debe tener cosas redundantes".

## 1. Resumen

| Veredicto | Cantidad |
|---|---|
| Redundancia real, quitar o fusionar | 6 |
| Solapamiento parcial, conviene simplificar | 5 |
| Parece repetido pero sirve a otra necesidad, mantener | 6 |
| **Total de hallazgos** | **17** |

### Lista priorizada

| # | Hallazgo | Veredicto | Riesgo |
|---|---|---|---|
| R1 | Pestaña y pantalla **Diario** frente al selector de día de Hoy | Quitar | Medio (specs e2e y 2 redirects) |
| R2 | Tres caminos para registrar en Hoy: "+ Añadir" (`/agregar`), "+" por comida, tarjeta vacía, más la pestaña Registrar | Fusionar | Bajo |
| R3 | Dos accesos a la búsqueda manual: enlace "Buscar" en `/escanear` y "+ Añadir" de Hoy, ambos a `/agregar` | Fusionar | Bajo |
| R4 | Máximo diario mostrado en Hoy (hero, 2 veces) y en Progreso (tarjeta "Máximo") y Perfil (kcal/día) | Simplificar | Bajo |
| R5 | Presupuesto semanal: tarjeta `WeekBudget` en Hoy y "máximo semanal" (7x) en Progreso | Simplificar | Bajo |
| R6 | Peso: Perfil (peso actual), Progreso (tarjeta + gráfico + historial), con el historial repitiendo el gráfico | Simplificar | Bajo |
| R7 | Asistente: pestaña (si `CHAT_ENABLED`), tarjeta en Hoy y fila en Perfil: tres entradas | Fusionar | Bajo |
| R8 | Textos del Diario duplicados en i18n (`diary.subtitle` no se usa) | Quitar con R1 | Nulo |
| R9 | Barra de kcal por día del Diario repite el anillo de Hoy | Se va con R1 | Nulo |
| R10 | Dos rutas hacia el mismo día pasado: `/?d=` desde la tira y desde el Diario | Se va con R1 | Nulo |
| R11 | Estados vacíos "Registrar comida" repetidos (Diario, Progreso x2, Hoy) | Simplificar | Bajo |
| R12 | Correo diario: activar en Perfil y baja por enlace firmado en el correo | Mantener | n/a |
| R13 | Racha: solo en Progreso | Mantener | n/a |
| R14 | Agua: solo en Hoy | Mantener | n/a |
| R15 | Perfil "Objetivo y datos" (`/bienvenida`) reutiliza el onboarding | Mantener | n/a |
| R16 | Privacidad: `/privacidad` (pública) y `/perfil/privacidad` (datos y exportar) | Mantener | n/a |
| R17 | Escanear: pestañas Foto/Texto/Voz | Mantener | n/a |

Orden recomendado: R1 (con R8, R9, R10) primero, luego R2 y R3 juntos, R7, R4, R5, R6, R11.

## 2. Detalle

### R1. Diario frente a Hoy — quitar

- Archivos: `apps/web/src/app/(app)/diario/page.tsx`, `apps/web/src/components/bottom-nav.tsx`, `apps/web/src/app/(app)/page.tsx`.
- Qué se repite: cada día del Diario muestra título del día, kcal / máximo, barra de progreso y las comidas con `MealCard`. Hoy muestra lo mismo para el día elegido (anillo y kcal, comidas agrupadas por tipo con `MealCard`). El título del día del Diario enlaza a `/?d=<fecha>`, es decir, a Hoy. El Diario no tiene ninguna acción propia: abrir comida (`/comida/[id]`, también desde Hoy) y registrar (pestaña central).
- Qué tiene el Diario que Hoy no (honesto):
  1. Ver varios días con sus comidas en un solo scroll (10 días por página, con "Ver días anteriores" por `?antes=`). En Hoy hay que tocar día por día.
  2. Kcal total de cada día sin entrar en él. La tira semanal de Hoy solo marca un punto de "hay comidas", sin cifra.
- Qué cubre ya el resto: la tira de Hoy navega por días y semanas hacia atrás sin límite y marca los días con registro; Progreso muestra por día el % del máximo (semana) o la media semanal (mes y 3 meses).
- No hay vista de mes en ninguna parte. Hoy solo tiene semana; Progreso tiene mes pero como barras agrupadas por semana, sin comidas.
- Conclusión: es redundante en lo esencial. La única pérdida es el "scroll de varios días". Si el dueño la quiere, la forma barata es poner la kcal bajo cada día de la tira de Hoy (no un menú nuevo). No hace falta calendario de mes para cubrir lo que hoy cubre el Diario.
- Recomendación: quitar la pestaña y la página, y mandar `/diario` a `/`.
- Riesgo: medio. Ver la lista exacta de cambios en la sección 3.

### R2. Cuatro formas de empezar un registro en Hoy — fusionar

- Archivo: `app/(app)/page.tsx` (líneas ~176-204).
- Formas: (a) pestaña central Registrar (`/escanear`, conserva `?d=` desde Hoy); (b) enlace "+ Añadir" junto a "Comidas de hoy" (`/agregar`); (c) botón "+" en cada tarjeta de tipo (`/escanear?t=`); (d) tarjeta vacía con foto (`/escanear`) y fila "Añadir a: Desayuno/Comida/...".
- Sirven a necesidades distintas solo en parte. El "+" por tipo fija el tipo de comida y es útil. El "+ Añadir" (b) lleva a un camino que ya está dentro de `/escanear` (R3). La fila "Añadir a:" y los "+" por tipo con 0 comidas hacen lo mismo, y la tarjeta vacía repite la pestaña.
- Recomendación: quitar el "+ Añadir" de la cabecera de la sección (b). Cuando no hay comidas, dejar una sola cosa (tarjeta vacía o fila de tipos, no ambas). Mantener los "+" por tipo.
- Riesgo: bajo. Hay que revisar `04-today.spec.ts`, `05-scan-review.spec.ts` y `98` por selectores de "Añadir".

### R3. `/agregar` y "Buscar" — fusionar

- Archivos: `app/(app)/agregar/page.tsx` (18 líneas), `agregar/layout.tsx`, `escanear/page.tsx` línea 217 (enlace "Buscar" a `/agregar?d=&t=`).
- `/agregar` abre Revisar vacío con el buscador. Se llega por dos sitios (Hoy "+ Añadir" y `/escanear` "Buscar"). Es una ruta mínima, no una pantalla distinta, pero es una cuarta modalidad de registro al lado de Foto, Texto y Voz.
- Recomendación: mantener `/agregar` como único camino de búsqueda, enlazado solo desde `/escanear` (como cuarta opción junto a Foto/Texto/Voz). Quitar el acceso desde Hoy (R2). No borrar la ruta (la usan `05-scan-review.spec.ts:169`, `global-setup.ts` y `01`).
- Riesgo: bajo.

### R4. Máximo diario en tres sitios — simplificar

- Hoy: hero con `kcal disponibles` y el pie "Tu máximo diario N", y además el texto `ofDailyMax`. Progreso: línea "máx N" en la tarjeta de la media y tarjeta "Máximo" con día y semana (`data-testid="max-kcal"`, `#max-kcal-card`). Perfil: caja "kcal/día".
- Hoy es el sitio natural. Progreso muestra el tope dos veces en pantalla (línea "máx" y tarjeta) y una nota (`maxNote`). Perfil lo repite como resumen de objetivo.
- Importante: `weight-form.tsx` (líneas 27-33) hace scroll a `#max-kcal-card` y lo resalta tras guardar un peso. Es un uso deliberado: se muestra el nuevo máximo recalculado. Si se quita la tarjeta hay que cambiar ese flujo y el toast (`weightSavedMax`).
- Recomendación: en Progreso quitar la línea "máx N" del encabezado de la media (el gráfico ya dibuja la barra rayada del máximo y la leyenda lo explica) y mantener la tarjeta "Máximo" solo si se conserva el flujo de peso. Mantener Hoy. En Perfil, mantener (es el resumen del objetivo que se edita ahí).
- Riesgo: bajo. `07-progress.spec.ts` usa `data-testid="max-kcal"`.

### R5. Presupuesto semanal — simplificar

- Hoy: `components/week-budget.tsx` (consumido, límite, barra, consejo). Progreso: "Máximo semanal" = 7 x diario, más la barra de la semana.
- La tarjeta de Hoy es la que tiene el dato vivo (consumido y restante). El valor 7x en Progreso es solo el límite, sin consumo. Es el mismo número que `ofMax` de Hoy.
- Recomendación: dejar el presupuesto vivo solo en Hoy; en Progreso, si se mantiene la tarjeta "Máximo", que muestre el semanal sin repetir el texto. Si se quiere eliminar de verdad el solapamiento, que Progreso no vuelva a explicar "máximo semanal".
- Riesgo: bajo.

### R6. Peso en Perfil y Progreso — simplificar

- Perfil: caja con el peso actual. Progreso: tarjeta "Peso" con último valor y diferencia, gráfico `WeightChart` y, abajo, otra tarjeta "Historial" con la lista de todos los pesos y su kcal. Solo en Progreso se puede registrar el peso.
- El historial es el mismo dato que el gráfico en forma de lista. Aporta la fecha exacta y el cambio de máximo, que el gráfico no da.
- Recomendación: mantener el peso en Progreso; en Perfil mantener el valor actual (resumen). Plegar el "Historial" dentro de la tarjeta de peso (detalle plegable) en vez de una tarjeta aparte. Opcional.
- Riesgo: bajo.

### R7. Tres entradas al asistente — fusionar

- Pestaña "Asistente" en `bottom-nav.tsx` (con `CHAT_ENABLED`, barra de 6), tarjeta "Pregunta..." al final de Hoy (`dict.chat.askButton`) y fila en Perfil (`t.chat.menuTitle`).
- Es la misma pantalla `/chat`. Con la pestaña ya hay un acceso permanente.
- Recomendación: dejar la pestaña (o, si se quiere la barra de 5, la tarjeta de Hoy) y quitar la fila de Perfil y una de las otras dos. Al quitar Diario la barra queda en 4 pestañas + Registrar, o 5 + Registrar con el asistente: hay sitio, así que la pestaña se puede conservar.
- Riesgo: bajo; `18-chat.spec.ts` usa el menú de Perfil o la pestaña, revisar.

### R8-R10. Restos que desaparecen con R1

- R8: en `i18n/dict/{es,en,pt}/today.ts` el bloque `today.diary` (`title`, `subtitle`, `empty`, `logMeal`, `older`, `viewDay`). `subtitle` no se usa ya en ninguna pantalla. `logMeal` se usa también en Progreso (x2): conservar esa clave, moverla a `common` o a `log.progress`.
- R9: la barra de kcal/máximo por día del Diario repite el anillo de Hoy.
- R10: dos puertas al mismo `/?d=`.

### R11. Estado vacío "Registrar comida" repetido

- Diario (`EmptyState` + botón), Progreso (dos veces: media y macros) y Hoy (tarjeta vacía). Con Diario fuera quedan tres. En Progreso, cuando no hay comidas, las dos tarjetas (media y macros) muestran el mismo vacío; basta uno.
- Riesgo: bajo.

### Mantener (no es redundancia real)

- R12 Correo diario: el interruptor en Perfil y la baja por enlace firmado (`/baja`) son dos puertas legítimas (el enlace no exige sesión). El texto de privacidad lo describe: no duplicar su copia.
- R13 Racha: solo está en Progreso.
- R14 Agua: solo en Hoy (`WaterCard`).
- R15 "Objetivo y datos" reutiliza `/bienvenida` (onboarding) con el flujo de edición: es un solo componente.
- R16 `/privacidad` (política pública, también desde login) frente a `/perfil/privacidad` (exportar, borrar, retirar consentimiento): distintos. Revisar solo que la copia no se repita palabra por palabra.
- R17 Foto/Texto/Voz son tres métodos de entrada distintos.

Revisado sin hallazgos: login (código por correo), onboarding, Revisar (guardar o descartar), detalle de comida (editar/eliminar), Admin y Actividad (solo administradores, lista y auditoría distintas), notificaciones push (un interruptor; `push-core.ts` solo manda a `/`).

## 3. Lista exacta de cambios para quitar Diario sin romper nada

### 3.1 Código (`apps/web/src`)

1. `components/bottom-nav.tsx`: quitar `{ href: "/diario", key: "diary", icon: NotebookText }` de `base`, el import `NotebookText`, y rehacer `withChat` (usa `base.slice(0, 4)` y `base[4]`; al quitar un elemento los índices cambian: pasa a `base.slice(0, 3)` + chat + `base[3]`). Ajustar `grid-cols-5/6` a 4 (+ botón central) o 5 (con asistente).
2. `app/(app)/diario/page.tsx`: borrar la carpeta `diario/`.
3. Redirect de `/diario` hacia `/`: añadir en `apps/web/next.config.ts` (no hay `redirects` hoy) `{ source: "/diario", destination: "/", permanent: false }` para que marcadores, correos antiguos y la PWA instalada no den 404. Si el matcher de `proxy.ts` o la lista de rutas protegidas nombra `/diario`, revisarla (la búsqueda no lo encontró).
4. `app/(app)/comida/[id]/actions.ts`: líneas 32-33 y 42-43 (`revalidatePath("/diario")` y `redirect("/diario")`) tras guardar o eliminar. Cambiar a `redirect("/?d=<local_date de la comida>")` (como hace `revisar/actions.ts:73`) o a `/`. Hay que leer la fecha de la comida antes de eliminarla.
5. `app/(app)/revisar/page.tsx` (línea ~132) y `revisar/actions.ts` (línea 73): ya van a `/?d=`; no enlazan al Diario. Solo el comentario de la línea 80 menciona "diario" (texto, opcional).
6. `app/(app)/page.tsx` (Hoy) y `progreso/page.tsx`: no enlazan a `/diario`. Progreso usa `t.today.diary.logMeal` (líneas de los dos estados vacíos): mover la clave antes de borrar el bloque.
7. i18n: `i18n/dict/{es,en,pt}/common.ts` línea 10 (`nav.diary`), `i18n/dict/{es,en,pt}/today.ts` bloque `diary` (conservar `logMeal` movida). Mensajes que dicen "diario" y siguen valiendo como palabra común (no hay pantalla con ese nombre): `log.ts` `scan.savedInBackground` ("quedó registrada en el diario") y `review.discardAsk` ("se borrará de tu diario"); conviene cambiarlos a "en Hoy" o "de tus comidas" en es/en/pt.
8. Correos y push: `lib/mail.ts` (enlaces `${app}/`) y `lib/push-core.ts` (`url: "/"`) no apuntan a `/diario` ni a `?d=`. Sin cambios. `public/sw.js` solo acepta rutas que empiezan con `/`; un push antiguo a `/diario` caería en el redirect del punto 3.
9. `app/manifest.ts`: sin atajos a `/diario` (no aparece en la búsqueda).
10. Tests unitarios: `tests/unit/chat.test.ts` menciona "diario" solo como palabra; sin cambios.

### 3.2 Specs e2e (`tests/e2e`)

- `specs/06-diary-meal.spec.ts`: es el spec del Diario. Mover a un spec de "Detalle de comida" solo los casos de `/comida/[id]` (líneas ~75-112 cambian el `toHaveURL(/\/diario$/)` por la nueva URL); borrar los tres primeros casos (`/diario` lista, vacío, `?antes=`). Renombrar el archivo.
- `specs/04-today.spec.ts` líneas 138-139: el clic en el enlace "Diario" de la barra y la espera de `/diario$`. Quitar o cambiar por otra pestaña.
- `specs/05-scan-review.spec.ts` líneas 14, 38 y 288: `goto("/diario")` y `toHaveURL(/diario$/)`; pasar a `/` y a la URL nueva.
- `specs/15-field-validation-log.spec.ts` líneas 96, 102, 128, 141: `toHaveURL(/\/diario/)` tras guardar o eliminar.
- `specs/14-field-validation-onboarding-profile.spec.ts` línea 164: `goto("/diario")`.
- `specs/12-responsive.spec.ts` línea 13: entrada `{ name: "diario", path: "/diario", ready: "Todo lo que comiste" }`.
- `specs/01-public.spec.ts` línea 51: lista de rutas protegidas con `/diario` (la redirección a login se mantiene mientras el redirect del punto 3 conserve el orden; si el redirect responde antes que el login, quitarla).
- `specs/98-usability-audit.spec.ts` líneas 270, 275, 329, 336-337: captura "diario", pasos de teclado y cronometrado "abrir comida (Diario)". Cambiar a Hoy.
- `global-setup.ts` líneas 19-20: precalentamiento de rutas, quitar `/diario`.
- `specs/07-progress.spec.ts` línea 6: solo un comentario.
- `support/run.ts` línea 8: comentario "diary".
- Nota: `tests/e2e/playwright-report/` son artefactos generados; no se editan.

### 3.3 Documentación

- `docs/user-guide-es.md`: sección "5. Diario" (línea 76) y la frase de la línea 48 ("queda guardada en tu diario").
- `docs/traceability.md`, `docs/architecture.md`, `docs/meal-logging.md`, `docs/api.md`, `docs/data-model.md`, `docs/i18n.md`, `docs/operations.md`: quitar menciones a la pantalla Diario y la ruta `/diario`.
- `docs/qa/*`: informes fechados (plan, ejecución, usabilidad, accesibilidad, consistencia, ux-copy y otros). Son histórico, no hace falta reescribirlos; añadir una nota "Diario eliminado el 2026-12-08" en `informe-ejecutivo-qa.md`.
- `docs/qa/usabilidad-live/diario.png`, `flows.json` y los `*.json` de auditoría: se regeneran con el spec 98; borrar la captura.
- Resto de menciones de la búsqueda ("diario" = correo diario, máximo diario) no son la pantalla.

### 3.4 Riesgos de enlaces profundos

- `/diario` aparece en el código solo en los dos `redirect` de `comida/[id]/actions.ts` y en la barra. Ningún correo ni push lo usa (todos van a `/`). El único riesgo real es la PWA instalada o marcadores antiguos: lo cubre el redirect.
- `?d=` no cambia: lo usan la tira de Hoy, `revisar` (guardar), `escanear` y `agregar`. No tocar.
- Orden seguro de despliegue: 1) cambiar los redirects de `comida/[id]/actions.ts`; 2) añadir el redirect de `/diario`; 3) quitar nav y página; 4) actualizar specs; 5) i18n y docs. Según la memoria del proyecto, no desplegar al VPS hasta que el dueño diga que la construcción terminó.
