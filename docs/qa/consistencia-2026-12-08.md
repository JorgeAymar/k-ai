# Revisión de usabilidad: consistencia y redacción (2026-12-08)

Alcance: lectura del código de `apps/web` y diccionarios es/en/pt; `/login` comprobado en `localhost:3000`. El resto no se probó en ejecución. No se modificó código de la app. Rutas relativas a `apps/web/src/` (`es/…` = `i18n/dict/es/…`).

**Resumen:** 25 hallazgos: 6 de severidad Alta, 12 Media, 7 Baja. Esfuerzo: S = horas, M = 1 a 2 días.

Lo que ya está bien: las tres lenguas comparten claves (verificado por tipos), casi todo el texto visible viene del diccionario, hay página 404, sin conexión y de error con acción clara.

| ID | Severidad | Pantalla | Esfuerzo |
|---|---|---|---|
| CON-01 | Alta | Login | S |
| CON-02 | Alta | Perfil → Cambiar contraseña | S |
| CON-03 | Alta | Escanear / Describir | S |
| CON-04 | Alta | Onboarding / Objetivo y datos | M |
| CON-05 | Alta | Perfil, Hoy, Admin (acciones sin manejo de error) | M |
| CON-06 | Alta | Admin, Privacidad, Perfil (acciones destructivas) | M |
| CON-07 | Media | Confirmaciones de borrado (global) | M |
| CON-08 | Media | Revisar comida | S |
| CON-09 | Media | Guardados con éxito (global) | M |
| CON-10 | Media | Carga entre pantallas | S |
| CON-11 | Media | Buscar alimento | S |
| CON-12 | Media | Foto de perfil | S |
| CON-13 | Media | Hoy (días pasados) | S |
| CON-14 | Media | Toda la app (terminología es/en/pt) | S |
| CON-15 | Media | Login, política y consentimiento | S |
| CON-16 | Media | Login (primera vez con código de invitación) | S |
| CON-17 | Media | Hoy / Diario (registrar comida) | S |
| CON-18 | Media | Política de privacidad | S |
| CON-19 | Baja | Cabeceras y botones de volver | M |
| CON-20 | Baja | Estados vacíos | M |
| CON-21 | Baja | Progreso / Perfil (botones) | S |
| CON-22 | Baja | Palabras y regionalismos (es) | S |
| CON-23 | Baja | Onboarding (ritmo semanal) | S |
| CON-24 | Baja | Correo diario | S |
| CON-25 | Baja | Textos fijos y claves sin uso | S |

## CON-01 · Login

- **Severidad:** Alta · **Esfuerzo:** S
- **Problema:** No existe el enlace «¿Olvidaste tu contraseña?». El texto está traducido (`forgotPassword`) pero no se usa; el modo de recuperación solo se alcanza escribiendo `?modo=recuperar`. Quien olvida la contraseña entra con código y nada le sugiere cambiarla.
- **Evidencia:** `app/login/login-form.tsx:43-47`; `app/login/page.tsx:18`; `i18n/dict/es/auth.ts:12`
- **Recomendación:** Añadir bajo el campo de contraseña el botón «¿Olvidaste tu contraseña?» que llame a `setMode("reset")`.
- **Estado:** No aplica. El enlace se quitó a propósito: no se obliga a tener contraseña y «Entrar con un código» lo sustituye. Se borró la clave sin uso

## CON-02 · Perfil → Cambiar contraseña

- **Severidad:** Alta · **Esfuerzo:** S
- **Problema:** La pantalla no tiene Atrás ni Cancelar. La única salida visible es «Cerrar sesión», fácil de tocar creyendo que cancela. Al guardar redirige a Hoy sin confirmar.
- **Evidencia:** `app/crear-clave/page.tsx:20-31`; `app/crear-clave/actions.ts:31`
- **Recomendación:** Si `hasPassword`, mostrar cabecera con Atrás a `/perfil` y ocultar «Cerrar sesión». Tras guardar, volver a Perfil con «Contraseña actualizada».
- **Estado:** Corregido. Atrás a Perfil, sin «Cerrar sesión», vuelve a Perfil con «Contraseña actualizada»

## CON-03 · Escanear / Describir

- **Severidad:** Alta · **Esfuerzo:** S
- **Problema:** Se muestran al usuario errores técnicos: sin red aparece el mensaje del navegador en inglés (`Failed to fetch`, `Load failed`) y con sesión vencida aparece `unauthorized`. Los textos `photoFailed`/`textFailed` casi nunca se usan.
- **Evidencia:** `app/(app)/escanear/page.tsx:41,46,61,66`; `app/api/analyze/route.ts:14`; `app/api/describe/route.ts`
- **Recomendación:** No mostrar `e.message` de errores no propios. Sin red: «Sin conexión. Revisa tu internet e inténtalo de nuevo.» Con 401: llevar a `/login` con «Tu sesión venció. Vuelve a entrar.» Traducir en es/en/pt.
- **Estado:** Corregido. Mensajes propios; sin red y sesión vencida tienen texto traducido

## CON-04 · Onboarding / Objetivo y datos

- **Severidad:** Alta · **Esfuerzo:** M
- **Problema:** «Continuar» queda deshabilitado sin explicar por qué (menor de 18, año, altura 120–230, peso 35–300, nombre vacío). El peso meta no muestra rango.
- **Evidencia:** `app/bienvenida/onboarding.tsx:38,168`
- **Recomendación:** Mensaje en línea por campo al salir de él: «Debes tener 18 años o más», «Altura entre 120 y 230 cm», «Peso entre 35 y 300 kg».
- **Estado:** Corregido. Mensaje por campo al salir de él, incluido el peso meta

## CON-05 · Perfil, Hoy, Admin (acciones sin manejo de error)

- **Severidad:** Alta · **Esfuerzo:** M
- **Problema:** Nombre, agua, correo diario, retención de fotos, quitar avatar, cerrar sesiones, revocar y bloquear no capturan fallos: el cambio se revierte en silencio o salta la pantalla genérica «No pudimos cargar esta pantalla».
- **Evidencia:** `name-field.tsx:18`; `water-card.tsx:12`; `daily-email.tsx:23`; `privacidad/client.tsx:15,28-29`; `avatar.tsx:52`; `admin/client.tsx:90,116`
- **Recomendación:** Patrón único: la acción devuelve `{error}` y se muestra en línea o en un aviso común: «No pudimos guardar. Inténtalo de nuevo.»
- **Estado:** Corregido. El fallo se muestra en un aviso común y la pantalla no se pierde

## CON-06 · Admin, Privacidad, Perfil (acciones destructivas)

- **Severidad:** Alta · **Esfuerzo:** M
- **Problema:** Sin confirmación: revocar invitación, bloquear persona (cierra todas sus sesiones), cerrar sesión en todos los dispositivos, quitar foto de perfil. En cambio eliminar comida o cuenta sí confirma.
- **Evidencia:** `admin/client.tsx:90,116`; `privacidad/client.tsx:29`; `avatar.tsx:50-52`; `admin/actions.ts` (setUserStatus)
- **Recomendación:** Confirmar con verbo explícito al revocar, bloquear y cerrar todo: «¿Bloquear a Ana? Se cerrará su sesión ahora.» [Cancelar] [Bloquear]. Para el avatar basta con deshacer.
- **Estado:** Corregido. Confirmación al revocar, bloquear, cerrar todas las sesiones y quitar la foto

## CON-07 · Confirmaciones de borrado (global)

- **Severidad:** Media · **Esfuerzo:** M
- **Problema:** Cuatro patrones distintos: tarjeta en línea (comida), «Toca otra vez» (descartar, que además no se desarma), palabra escrita (cuenta) y alertdialog rojo (admin). El botón rojo usa texto oscuro en comida y cuenta (contraste aprox. 3.8:1) y blanco en admin; las etiquetas varían («Eliminar» / «Sí, eliminar»).
- **Evidencia:** `comida/[id]/editor.tsx:87`; `revisar/page.tsx:188`; `privacidad/client.tsx:52`; `admin/client.tsx:133`
- **Recomendación:** Crear `ConfirmCard` y clase `.btn-danger` (texto blanco). Etiqueta = verbo + objeto: «Eliminar comida», «Eliminar cuenta».
- **Estado:** Corregido. `ConfirmCard` y `.btn-danger` con etiqueta verbo + objeto. Eliminar cuenta mantiene la palabra escrita

## CON-08 · Revisar comida

- **Severidad:** Media · **Esfuerzo:** S
- **Problema:** Si falla descartar por excepción se muestra «No pudimos guardar la comida».
- **Evidencia:** `revisar/page.tsx:100` (existe `discardFailed`)
- **Recomendación:** Usar `tr.discardFailed`.
- **Estado:** Corregido. Usa `discardFailed`

## CON-09 · Guardados con éxito (global)

- **Severidad:** Media · **Esfuerzo:** M
- **Problema:** Guardar o eliminar comida, guardar perfil, contraseña, retención y cerrar otras sesiones no confirman nada; solo redirigen o no cambia nada visible.
- **Evidencia:** `comida/[id]/actions.ts` (redirect); `revisar/actions.ts` (redirect); `crear-clave/actions.ts:31`; `privacidad/client.tsx:15,28`
- **Recomendación:** Aviso común no bloqueante: «Comida guardada», «Comida eliminada», «Cambios guardados».
- **Estado:** Corregido. Aviso común no bloqueante

## CON-10 · Carga entre pantallas

- **Severidad:** Media · **Esfuerzo:** S
- **Problema:** No hay ningún `loading.tsx`; `/agregar` y `/revisar` devuelven pantalla en blanco mientras cargan. `common.loading` no se usa.
- **Evidencia:** `agregar/page.tsx:10`; `revisar/page.tsx:95`
- **Recomendación:** Añadir `app/(app)/loading.tsx` con esqueleto y «Cargando…».
- **Estado:** Corregido. `loading.tsx` y estado de carga en Agregar y Revisar

## CON-11 · Buscar alimento

- **Severidad:** Media · **Esfuerzo:** S
- **Problema:** No hay estado «buscando», «sin resultados» ni error de red; la lista queda vacía.
- **Evidencia:** `components/food-search.tsx:24,49-59`
- **Recomendación:** Mostrar «Buscando…», «No encontramos “{q}”. Créalo abajo.» y «No pudimos buscar. Revisa tu conexión.»
- **Estado:** Corregido. Buscando, sin resultados y error de red

## CON-12 · Foto de perfil

- **Severidad:** Media · **Esfuerzo:** S
- **Problema:** Cualquier fallo del navegador o de red al subir muestra «Elige una imagen (máx. 5 MB)», aunque la imagen sea válida.
- **Evidencia:** `perfil/avatar.tsx:45`
- **Recomendación:** En el `catch` usar `a.failed`.
- **Estado:** Corregido. Usa `avatar.failed`

## CON-13 · Hoy (días pasados)

- **Severidad:** Media · **Esfuerzo:** S
- **Problema:** Al ver un día anterior se muestra «Elige algo ligero», «kcal disponibles» y «Esta semana… mañana es un buen día», redactados para hoy.
- **Evidencia:** `app/(app)/page.tsx:112,151`; `i18n/dict/es/today.ts:9-10`
- **Recomendación:** Ocultar consejos si `date !== today`; usar «Ese día quedaron {kcal}» y «Semana del {rango}».
- **Estado:** Corregido. En días pasados no hay consejos y la semana se titula «Semana del …»

## CON-14 · Toda la app (terminología es/en/pt)

- **Severidad:** Media · **Esfuerzo:** S
- **Problema:** El mismo límite se llama «máximo», «Máx.», «meta», «objetivo» y «presupuesto»; «meta» designa también el peso meta y «objetivo» bajar/mantener/ganar. «kcal máximo por día» es agramatical.
- **Evidencia:** `es/today.ts:7`; `es/profile.ts:11`; `es/log.ts:110,119`; `es/auth.ts:138-139`
- **Recomendación:** Glosario: «máximo diario/semanal» = kcal; «objetivo» = bajar/mantener/ganar; «peso meta» = kg. Cambiar a «Máximo de kcal por día». Replicar en en/pt.
- **Estado:** Corregido. máximo = kcal, objetivo = bajar/mantener/ganar, peso meta = kg (es/en/pt y correos)

## CON-15 · Login, política y consentimiento

- **Severidad:** Media · **Esfuerzo:** S
- **Problema:** Los textos contradicen el comportamiento: dicen que se entra con contraseña y que el código solo sirve para activar o recuperar, pero la pantalla ofrece «Entrar con un código» siempre y la contraseña es opcional.
- **Evidencia:** `es/auth.ts:25,153,178`; `login-form.tsx:45`; `app/(app)/layout.tsx` (comentario: contraseña opcional)
- **Recomendación:** «Entra con tu contraseña o con un código por correo». Actualizar es/en/pt y revisar la versión de la política.
- **Estado:** Corregido. Textos actualizados. La versión de la política sigue en 1.4: subirla obliga a todos a aceptar de nuevo y queda a decisión del responsable

## CON-16 · Login (primera vez con código de invitación)

- **Severidad:** Media · **Esfuerzo:** S
- **Problema:** Quien tiene el código pero no el enlace toca «Entrar con un código», que no ofrece el campo de invitación; se le dice «Si el correo tiene acceso…» y no llega nada.
- **Evidencia:** `login-form.tsx:46,105-121`; `login/actions.ts` (respuesta genérica)
- **Recomendación:** Mostrar «¿Tienes un código de invitación?» también en el modo `login`, o enlazar a la activación desde la ayuda de primera vez.
- **Estado:** Corregido. «¿Tienes un código de invitación?» también al entrar con código

## CON-17 · Hoy / Diario (registrar comida)

- **Severidad:** Media · **Esfuerzo:** S
- **Problema:** «+ Agregar» abre la búsqueda manual, mientras la tarjeta vacía, «Registrar comida» y el botón central abren la cámara. El nombre no anticipa el destino.
- **Evidencia:** `app/(app)/page.tsx:138,141`; `diario/page.tsx:38`
- **Recomendación:** Renombrar a «+ Buscar alimento» o llevar a `/escanear` (que ya incluye la búsqueda).
- **Estado:** Corregido. Ahora dice «+ Buscar alimento»

## CON-18 · Política de privacidad

- **Severidad:** Media · **Esfuerzo:** S
- **Problema:** Atrás siempre va a `/`; desde Perfil → Privacidad pierde el lugar y en la pestaña nueva del onboarding no vuelve al paso.
- **Evidencia:** `app/privacidad/page.tsx:17`
- **Recomendación:** Usar `router.back()` con `/` como respaldo.
- **Estado:** Corregido. Vuelve en el historial; en pestaña nueva la cierra o va al inicio

## CON-19 · Cabeceras y botones de volver

- **Severidad:** Baja · **Esfuerzo:** M
- **Problema:** Hay flecha plana, flecha en círculo sobre imagen, X, enlace de texto y pantallas sin salida. Los estilos se repiten a mano en cada archivo; existe `.icon-btn` pero apenas se usa.
- **Evidencia:** `admin/page.tsx`, `privacidad/client` y `page.tsx`, `editor.tsx:47`, `revisar/page.tsx:112`, `globals.css` (.icon-btn)
- **Recomendación:** Componentes `PageHeader` y `BackButton` (flecha = volver, X = cerrar flujo).
- **Estado:** Corregido. `PageHeader` y `HistoryBack`; las flechas sobre imagen se mantienen

## CON-20 · Estados vacíos

- **Severidad:** Baja · **Esfuerzo:** M
- **Problema:** Hoy usa tarjeta con foto, Diario tarjeta con icono y botón; Progreso, Admin y Actividad solo texto sin acción.
- **Evidencia:** `page.tsx:141`; `diario/page.tsx:38`; `progreso/page.tsx:104,119`; `admin/actividad/page.tsx:59`
- **Recomendación:** Componente `EmptyState` (icono, qué falta, acción).
- **Estado:** Corregido. `EmptyState` en Diario, Progreso, Administración y Actividad

## CON-21 · Progreso / Perfil (botones)

- **Severidad:** Baja · **Esfuerzo:** S
- **Problema:** El botón para registrar peso dice solo «+ Peso» y se confirma con «OK», igual que el nombre. No se puede cancelar la edición.
- **Evidencia:** `weight-form.tsx:21,27`; `name-field.tsx:20`; `es/log.ts` (`ok`)
- **Recomendación:** «+ Registrar peso», «Guardar» y botón Cancelar.
- **Estado:** Corregido. «Registrar peso», «Guardar» y «Cancelar»

## CON-22 · Palabras y regionalismos (es)

- **Severidad:** Baja · **Esfuerzo:** S
- **Problema:** Conviven «Agregar»/«Añadir», «Saca»/«Toma una foto», «Carbos»/«Carbohidratos», «Snack»/«colación». «Almuerzo» y la inicial «X» de miércoles no son los usos habituales de es-MX, que es el formato configurado.
- **Evidencia:** `es/log.ts:55`; `es/today.ts:5,13,14`; `es/auth.ts:22`; `es/common.ts:8`; `es/email.ts:84`; `i18n/locales.ts` (INTL)
- **Recomendación:** Elegir es neutro latino: «Agregar», «Toma una foto», «Colación» o «Snack» en todo; decidir «Comida»/«Almuerzo» según público; iniciales L M M J V S D.
- **Estado:** Parcial. Unificado «Agregar», «Toma una foto», «Snack» y la inicial M. «Carbos» se mantiene en espacios estrechos (no cabe «Carbohidratos») y «Almuerzo» depende del público

## CON-23 · Onboarding (ritmo semanal)

- **Severidad:** Baja · **Esfuerzo:** S
- **Problema:** El control tiene 4 posiciones y 3 etiquetas; «Recomendado» queda en el centro (0.625) aunque el valor por defecto es 0.5.
- **Evidencia:** `onboarding.tsx:139-141`
- **Recomendación:** Etiquetar el valor seleccionado («0.5 kg · Recomendado») en lugar de tres etiquetas fijas.
- **Estado:** Corregido. Una sola etiqueta según el valor elegido

## CON-24 · Correo diario

- **Severidad:** Baja · **Esfuerzo:** S
- **Problema:** Perfil, política y consentimiento prometen resumen y 3 recomendaciones; el correo de bienvenida añade una receta.
- **Evidencia:** `es/profile.ts:20`; `es/email.ts:44`
- **Recomendación:** Unificar: «Resumen de ayer, 3 recomendaciones y una receta, a las 8:00».
- **Estado:** Corregido. Todos los textos mencionan la receta

## CON-25 · Textos fijos y claves sin uso

- **Severidad:** Baja · **Esfuerzo:** S
- **Problema:** «kg» escrito en el código; Actividad muestra metadatos crudos (`reason=…`); `MEAL_LABEL` en español está obsoleto; claves sin uso (`forgotPassword`, `accountDisabled`, `inviteRequired`, `needsActivation`, `loading`, `edit`).
- **Evidencia:** `progreso/page.tsx:64`; `weight-form.tsx`; `admin/actividad/page.tsx:73`; `lib/dates.ts:53`
- **Recomendación:** Mover unidades al diccionario, borrar código y claves muertas.
- **Estado:** Corregido. «kg» en el diccionario, metadatos con nombre traducido (los valores siguen siendo códigos), `MEAL_LABEL` y claves muertas eliminados

## Estado

Verificado con tipos y pruebas unitarias. Las pruebas E2E se actualizaron pero no se ejecutaron, y las pantallas con sesión no se revisaron en el navegador.

| ID | Estado |
|---|---|
| CON-01 | No aplica |
| CON-02 | Corregido |
| CON-03 | Corregido |
| CON-04 | Corregido |
| CON-05 | Corregido |
| CON-06 | Corregido |
| CON-07 | Corregido |
| CON-08 | Corregido |
| CON-09 | Corregido |
| CON-10 | Corregido |
| CON-11 | Corregido |
| CON-12 | Corregido |
| CON-13 | Corregido |
| CON-14 | Corregido |
| CON-15 | Corregido |
| CON-16 | Corregido |
| CON-17 | Corregido |
| CON-18 | Corregido |
| CON-19 | Corregido |
| CON-20 | Corregido |
| CON-21 | Corregido |
| CON-22 | Parcial |
| CON-23 | Corregido |
| CON-24 | Corregido |
| CON-25 | Corregido |
