# K-AI: informe de pruebas funcionales / E2E (Playwright)

Fecha: 2026-12-05 · Destino: servidor de desarrollo local `http://localhost:3000` (Next 16 dev, Turbopack) · BD: PostgreSQL 17 local (puerto 55432) · IA: llamadas reales a Ollama local.

## Resultado

| Ejecución | Proyectos | Pruebas | Aprobadas | Fallidas |
|---|---|---|---|---|
| Ejecución combinada final (`npx playwright test`) | móvil (iPhone 14) + tablet (iPad) + escritorio (1440x900) | 131 | 131 | 0 |
| Solo móvil (`--project=mobile`) | iPhone 14 | 91 | 91 | 0 |
| Prueba rápida responsive (`--project=tablet --project=desktop`) | iPad gen 7, 1440x900 | 40 | 40 | 0 |

Tasa de aprobación: **100 %** después de las correcciones. La ejecución combinada final fue de **131/131** (91 en móvil iPhone 14 + 40 en tablet/escritorio). Se encontraron y corrigieron 3 errores de la app (ver abajo). Las primeras ejecuciones tuvieron 8 fallas en móvil. 3 eran errores de la app (CORREGIDA). Las demás eran problemas de las pruebas: selectores que coincidían con más de un elemento, textos de la interfaz cambiados por agentes que trabajaban en la app al mismo tiempo, el overlay de desarrollo de Next sobre la barra de navegación y datos que se acumulaban entre proyectos. Esos problemas se corrigieron en las pruebas.

Después de dos correcciones pequeñas posteriores (el aviso de instalación ahora se oculta en /escanear y /revisar; helper compartido para la IP del cliente en `lib/client-ip.ts`), se volvieron a ejecutar los specs de login y de escanear/revisar: **24/24 aprobadas**.

Informe HTML: `tests/e2e/report/index.html` (ábrelo con `npx playwright show-report tests/e2e/report`; la ejecución no inicia ningún servidor).
Capturas de pantalla (tablet y escritorio): `docs/qa/screens/{tablet,desktop}-<page>.png`.

## Cómo ejecutar

```bash
cd tests/e2e
npm install                     # @playwright/test, pg, sharp (separate package, not part of the pnpm workspace)
# The dev server must already be running (pnpm dev). The suite never starts or stops it.
npx playwright test --project=mobile --reporter=html          # full functional suite (91 tests)
npx playwright test --project=tablet --project=desktop        # responsive smoke (@smoke + @responsive)
npx playwright test                                            # everything (mobile + tablet + desktop)
```

Entorno (todo opcional; las credenciales se leen en tiempo de ejecución del `.env` en la raíz del repo y nunca se escriben en un archivo):

| Variable | Valor por defecto | Uso |
|---|---|---|
| `E2E_BASE_URL` | `http://localhost:3000` | URL de la app (`baseURL`) |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` | del `.env` raíz | URL de BD de administrador `postgres://…@127.0.0.1:55432/kai` |
| `E2E_DATABASE_URL`, `E2E_DB_HOST`, `E2E_DB_PORT`, `E2E_DB_NAME` | | sobrescriben la conexión a la BD |
| `E2E_CHROMIUM_PATH` | | binario de navegador explícito |
| `E2E_KEEP_DATA=1` | | omite la limpieza final (depuración) |

Navegador: canal Chrome (`channel: "chrome"`) cuando Google Chrome está instalado. Si no, el Chromium 1254 incluido en `~/Library/Caches/ms-playwright`. Todos los proyectos se ejecutan en Chromium con `locale es-MX` y `timezoneId America/Mexico_City` (la zona horaria por defecto del perfil).

## Estructura de la suite

```
tests/e2e/
  package.json, tsconfig.json, playwright.config.ts   reporter list + html (tests/e2e/report), trace retain-on-failure
  global-setup.ts      server check, cleanup of stale e2e users, test users + seed data, fixture JPEGs, route warm-up
  global-teardown.ts   deletes every row created by e2e users (auth, profile, meal_log, vision) by user_id
  fixtures.ts          test.extend: run state, loginAs(), console guard, allowConsole(), pwaBanner option, helpers
  support/env.ts       loads root .env at runtime, builds the DB URL, BASE_URL
  support/db.ts        pg pool, scrypt hash (app format), sessions, seed profile/meals, cleanup
  support/run.ts       per-run state (.auth/run.json, gitignored, mode 600)
  fixtures/            generated JPEGs (meal / avatar) from the app's own Pexels images (gitignored)
  specs/01-public … 12-responsive
```

**Cuentas de prueba.** El administrador real (`ADMIN_EMAIL`) nunca se usa ni se modifica. `createUser` rechaza cualquier dirección que no sea `e2e-*@example.test`. El setup global inserta 11 usuarios directamente en `auth.users` como `e2e-<role>-<runid>@example.test`: admin, user, prof, privacy, deleter, pw, login, lock, code, first, victim. Cada uno recibe:

- una contraseña aleatoria por ejecución, con hash en el formato de la app `scrypt$32768$8$1$salt$hash` (base64url, salt de 16 bytes, clave de 32 bytes)
- `last_login_at = now()`, excepto `first`, que queda en NULL para poder probar el flujo de código del primer inicio de sesión
- `consent_version` = el `CONSENT_VERSION` leído de `apps/web/src/lib/consent.ts`, y `consent_at = now()`
- un perfil con filas de meta y de peso

La cuenta `user` recibe además dos comidas precargadas (hoy y hace 8 días). El usuario invitado lo crea la app mediante el flujo de invitación.

**Sesiones.** `loginAs()` inserta una fila de sesión de la misma forma que `lib/session.ts` (sha256 del token) y establece la cookie `kai_session`. Los flujos de inicio de sesión en sí siempre se prueban a través de la interfaz.

**Límites de frecuencia.** Los límites de frecuencia en memoria de la app se indexan por `x-real-ip` y persisten entre ejecuciones mientras el servidor de desarrollo siga activo. Por eso cada prueba envía su propio `x-real-ip` aleatorio (`extraHTTPHeaders`), y cada ejecución usa direcciones de correo nuevas.

**Limpieza final.** Elimina, para todos los usuarios `e2e-*@example.test`:

- filas en `meal_log.meal_items`, `meals`, `water`, `profile.weights`, `targets`, `profiles` y `vision.jobs`
- invitaciones creadas o usadas por ellos, además de invitaciones dirigidas a correos `e2e-*` o con una nota `e2e-*`
- sus filas de `audit_log`, además de las filas de auditoría anónimas `delete_account` / `user_delete` de sus ids
- sesiones, `login_tokens` y, al final, los usuarios

**Lo que queda (aceptado):** fotos de comidas y avatares de los usuarios de prueba en el bucket S3 (`u/<test-user-id>/…`).

**Vigilancia de consola** (fixture automático, en cada prueba). Registra los mensajes de consola `log`, `warning`, `error` e `info` y los eventos `pageerror` de todas las páginas, y los adjunta como `browser-console.txt`. Una prueba falla ante cualquier error de página no capturado o cualquier `console.error` que no se haya permitido explícitamente. Los únicos errores permitidos son los mensajes deliberados de Chromium `Failed to load resource … 404` en las pruebas de 404 (`allowConsole(/status of 404/)`).

El fixture también oculta `nextjs-portal`, el indicador/overlay de Next.js **solo de desarrollo**. En modo desarrollo tapa la pestaña "Hoy" de la barra de navegación inferior e interceptaba clics. Los errores reales en tiempo de ejecución siguen siendo detectados por la vigilancia de consola. Por defecto, el aviso de iOS "Instala K-AI" se descarta de antemano; tiene su propia prueba.

**IA.** Las pruebas de descripción con texto y de foto llaman al pipeline real de Ollama a través de vision-svc y nutrition-svc, con un margen de 150 s. En la ejecución final tardaron unos 19 s (texto) y 31 s (foto).

## Casos de prueba

Estados: APROBADA = pasó a la primera · CORREGIDA = falló por un error de la app, corregido en el código de la app, ahora pasa · APROBADA (prueba ajustada) = la prueba misma estaba mal o era frágil y se corrigió.

### 01 Páginas públicas y control de acceso (27)
| Prueba | Estado |
|---|---|
| /privacidad sin sesión | APROBADA |
| /baja sin token → enlace inválido | APROBADA |
| /baja con token falsificado → confirmar → `estado=invalido` | APROBADA |
| /offline + enlace para reintentar | APROBADA |
| ruta desconocida → 404 localizado + "Volver a Hoy" | APROBADA |
| /comida/<unknown uuid> → 404 | APROBADA |
| 11 rutas protegidas sin sesión → /login (/, /diario, /progreso, /perfil, /perfil/privacidad, /escanear, /revisar, /admin, /bienvenida, /crear-clave, /comida/id) | APROBADA |
| 7 rutas de API sin sesión → 401 `{error:"unauthorized"}` (foods, export, budget, avatar, photo, describe, analyze) | APROBADA |
| cookie de sesión falsificada → sesión cerrada | APROBADA |
| usuario normal → /admin redirige a Hoy | APROBADA |
| el usuario normal no tiene fila ni insignia de administrador en Perfil | APROBADA |

### 02 Inicio de sesión (16)
| Prueba | Estado |
|---|---|
| @smoke cambio ES/EN/PT (aria-pressed, `<html lang>`, cookie `kai_lang`) | APROBADA (prueba ajustada: nombres exactos de botones) |
| enlace de privacidad en el pie de página | APROBADA |
| login con contraseña válida → Hoy, `failed_logins` reiniciado | APROBADA |
| botón mostrar/ocultar contraseña | APROBADA |
| contraseña incorrecta → error genérico, `failed_logins`+1, se conserva el correo | APROBADA (prueba ajustada: otro agente amplió el texto del error → `toContainText`) |
| cuenta desconocida → mismo error genérico | APROBADA |
| campos vacíos → `required` del navegador (valueMissing) | APROBADA |
| correo mal formado → typeMismatch del navegador; `a@b` → error genérico del servidor, sin cookie | APROBADA |
| 10 fallos → "Cuenta bloqueada temporalmente. Intenta en 15 minutos.", se establece `locked_until` | APROBADA |
| "Entrar con un código": código incorrecto → "Te quedan 4/3 intentos", correcto → Hoy | APROBADA |
| el campo de código filtra lo que no son dígitos; Entrar deshabilitado hasta tener 4 dígitos | APROBADA |
| reenviar → "Te enviamos un código nuevo.", el código nuevo funciona | APROBADA |
| correo desconocido → "Revisa tu correo" neutral, no se emite código (sin enumeración de cuentas) | APROBADA (prueba actualizada al nuevo comportamiento anti-enumeración agregado por otro agente) |
| correo inválido (`a@b`) → "Escribe un correo válido." | APROBADA |
| primer inicio de sesión (`last_login_at` NULL): contraseña + código (incorrecto → quedan 4, correcto → Hoy) | APROBADA |
| primer inicio de sesión: 5 códigos incorrectos → quedan 4/3/2/1 → "Demasiados intentos", campo deshabilitado | APROBADA |

### 03 Invitación → código → onboarding (2)
| Prueba | Estado |
|---|---|
| @smoke el admin de prueba crea una invitación en /admin → `/login?invite=CODE` ("Invitación válida") → código (incorrecto/correcto) → /bienvenida: consentimiento (3 casillas, enlace a la política), sexo, datos corporales (nombre vacío/en blanco; año de nacimiento 1919 / menor de 18 / año actual / vacío / letras rechazados, 1920 y año−18 aceptados; estatura 119/231/0 rechazadas, 120/230 aceptadas; peso 34.9/300.1/0 rechazados, 35/300/"72,5" aceptados; el signo menos se elimina; decimales escritos tecla por tecla), Atrás conserva los datos, las 5 opciones de actividad, objetivo (mantener oculta el control deslizante, bajar lo muestra; deslizador 0.50→0.75; peso meta), kcal del resumen → Empezar → Hoy; se verifican en la BD el perfil, el consentimiento y `used_by` de la invitación | **CORREGIDA** (error 1) |
| código de invitación desconocido → "Invitación no válida o vencida" + error del servidor | APROBADA |

### 04 Hoy (8)
| Prueba | Estado |
|---|---|
| @smoke encabezado, anillo (consumido / restante calculado desde la BD), macros, comida precargada, presupuesto semanal | APROBADA (prueba ajustada: texto exacto; números derivados de la BD) |
| navegación semanal: día activo, los días futuros no son enlaces, semana anterior, un día de la semana pasada (comida precargada), semana siguiente | APROBADA |
| `?d=` futuro o basura → hoy | APROBADA |
| agua: tocar 3 → 3/8 (BD), tocar 3 otra vez → 2, recargar lo conserva, "1 vaso" | APROBADA |
| tarjeta de comida → /comida/id | APROBADA |
| @smoke navegación inferior: Progreso, Diario, Perfil, Hoy, Escanear (+ Cerrar) | APROBADA (prueba ajustada: el indicador de desarrollo de Next tapaba "Hoy"; ahora está oculto) |
| avatar del encabezado → Perfil; "+ Agregar" → revisión con búsqueda de alimentos | APROBADA |
| el aviso PWA de iOS aparece y el cierre se recuerda tras recargar | APROBADA |

### 05 Escanear + Revisar (8)
| Prueba | Estado |
|---|---|
| /revisar sin borrador → Hoy | APROBADA |
| @smoke /escanear: pestañas foto/describir, los ejemplos llenan el área de texto, "Calcular calorías" deshabilitado con texto vacío o de 1 carácter, límite de 500 caracteres, atajo de búsqueda | APROBADA |
| **Describir con texto (IA real)**: "Calculando…", → /revisar; **autoguardado** (comida en la BD antes de guardar, texto de origen); gramos +/−, gramos escritos (5000 se revierte, 120 se aplica), porción ½ / Todo, quitar elemento, agregar ingrediente por búsqueda, título, **Guardar cambios → sin duplicado**, elementos actualizados | APROBADA |
| **Subida de foto (IA real)** con un JPEG real: pasos de progreso, botones deshabilitados, autoguardado con `photo_key` bajo `u/<user>/`, guardar → sin duplicado, la foto se sirve a su dueño | APROBADA (prueba ajustada: otro agente cambió el texto de la nota de privacidad) |
| Registro manual (/agregar): búsqueda < 2 caracteres, agregar resultado, validaciones de alimento personalizado (kcal > 9×g, macros > gramos, gramos 0, el signo menos no se puede escribir, nombre vacío), opciones de tipo de comida, hora futura hoy, fecha de mañana, fecha vacía, ayer válido → guardado con tipo, fecha y origen | **CORREGIDA** (error 3) |
| Borrador autoguardado: aviso de baja confianza, totales, quitar → Guardar cambios reemplaza (misma cantidad de comidas), borrador eliminado | APROBADA |
| "Descartar": el primer toque solo pregunta, el segundo elimina la comida y sus elementos | APROBADA |
| Botón Atrás | APROBADA |

### 06 Diario y detalle de comida (7)
| Prueba | Estado |
|---|---|
| @smoke secciones por día de /diario (Hoy/Ayer), totales "/ 1,800 kcal", enlace al día | APROBADA (prueba ajustada: alcance de selectores, títulos por proyecto) |
| estado vacío + "Registrar comida" | APROBADA |
| paginación `?antes=`, valores basura ignorados | APROBADA |
| edición en /comida/[id]: error con título vacío, límite de 120 caracteres, fecha futura bloqueada, hora futura del mismo día rechazada por el servidor, guardar fecha/hora/tipo/título → /diario, verificado en la BD | APROBADA |
| eliminar: confirmar, cancelar, eliminar → ya no está en la BD | APROBADA |
| comida de otro usuario → 404 | APROBADA |
| botón Atrás | APROBADA |

### 07 Progreso (2)
| Prueba | Estado |
|---|---|
| @smoke rangos Semana (7 barras) / Mes (5) / 3 meses (13), rango desconocido → semana | APROBADA |
| peso: 20/34.9/301/0 bloqueados con aviso; letras filtradas; 35/300 aceptados; "72,5" guardado (BD), diferencia "+4.5 kg", gráfica; el mismo día se reemplaza (una sola fila) | APROBADA |

### 08 Perfil (8)
| Prueba | Estado |
|---|---|
| @smoke resumen (correo, meta y objetivo actuales), enlaces a Contraseña / Privacidad, atrás | APROBADA (prueba ajustada: valores derivados de la BD) |
| editar nombre: en blanco → OK deshabilitado, límite de 40 caracteres, guardado (BD + encabezado de Hoy) | APROBADA |
| avatar: subida (selector de archivos) → BD + la imagen carga, menú Cancelar, Quitar foto → BD en null, archivo que no es imagen → error | APROBADA |
| idioma ES → EN → PT → ES (interfaz + `locale` en la BD) | APROBADA |
| interruptor del correo diario apagado/encendido (BD, recarga), sin botón de prueba de administrador para usuarios | APROBADA |
| "Objetivo y datos": sin paso de consentimiento, Cancelar, datos precargados, cambiar objetivo → guardado | APROBADA |
| admin: insignia, "Enviar prueba" (sin SMTP → mensaje), enlace a Administración | APROBADA |
| cerrar sesión → fila de sesión eliminada, página protegida → /login | APROBADA |

### 09 Privacidad y datos (5)
| Prueba | Estado |
|---|---|
| @smoke retención 30d → siempre → ninguna → 30d (BD, recarga) | APROBADA |
| descarga de exportación JSON (`k-ai-mis-datos-YYYY-MM-DD.json`, cuenta/perfil/comidas) | APROBADA |
| fila de versión del consentimiento → /privacidad | APROBADA |
| sesiones: etiquetas de dispositivo (iPhone · Safari, Windows · Chrome), "Este dispositivo", cerrar las demás → 1, cerrar todas → /login, 0 sesiones | APROBADA |
| eliminar cuenta: palabra incorrecta deshabilita, Cancelar, " eliminar " aceptada → /login; usuario, comidas, elementos, perfil, metas, pesos y sesiones eliminados | APROBADA |

### 10 /crear-clave (2)
| Prueba | Estado |
|---|---|
| reglas en vivo (longitud, letras+dígitos, sin el correo), límite de 128 caracteres, no coinciden, misma contraseña → error del servidor, éxito → otras sesiones cerradas, contraseña anterior rechazada, la nueva contraseña funciona | APROBADA |
| cerrar sesión desde /crear-clave | APROBADA |

### 11 /admin (6)
| Prueba | Estado |
|---|---|
| @smoke conteo de personas, fila propia "(tú)" sin acciones, sin opción de eliminar para administradores | APROBADA |
| invitación sin correo: casilla de envío deshabilitada, código visible, Copiar (el portapapeles contiene enlace + código), Crear otra | APROBADA |
| invitación con correo: correo inválido → "Revisa el correo."; con correo + envío (sin SMTP → "No se pudo enviar…"); envío desmarcado → "No se envió correo…" | **CORREGIDA** (error 2) |
| reenviar (nuevo hash de código) y revocar (estado Revocada, sin acciones) | APROBADA |
| bloquear → sesiones cortadas, login con contraseña rechazado; desbloquear | APROBADA (prueba ajustada: consultar la BD en ciclo en lugar de leerla de inmediato) |
| eliminar usuario: diálogo de confirmación, cancelar, eliminar → usuario y perfil eliminados | APROBADA |

### 12 Responsive (tablet + escritorio, 10 páginas × 2)
login, hoy, escanear, diario, progreso, perfil, privacidad-datos, admin, privacidad, 404. Cada prueba renderiza la página, verifica que no haya desbordamiento horizontal ni controles fuera del viewport, y guarda una captura de página completa. Estado: APROBADA (prueba ajustada: la página 404 necesita sesión, porque los visitantes sin sesión se redirigen a /login por diseño). Las pruebas @smoke de los specs 02–11 también se ejecutan en tablet y escritorio.

## Errores encontrados y corregidos (código de la app)

1. **Los campos numéricos del onboarding muestran "NaN" y no aceptan decimales escritos tecla por tecla.**
   - Dónde: `apps/web/src/app/bienvenida/onboarding.tsx:186-205` (`Num`, línea 190).
   - Causa raíz: el valor del input estaba ligado a `Number(text)`. Al escribir letras se guardaba `NaN`, que se mostraba como el texto literal "NaN" y registraba un `console.error` de React ("Received NaN for the value attribute"). Escribir "72," tecla por tecla se convertía en 72, así que el separador se perdía y no se podían escribir pesos con decimales en un teclado real.
   - Corrección: guardar el texto sin procesar en un estado local. Aceptar solo dígitos (más `.`/`,` en campos decimales) y pasar `undefined` para valores no finitos. La validación no cambia (`canNext` sigue verificando los rangos).
2. **Crear una invitación con un correo inválido devolvía HTTP 500.**
   - Dónde: `apps/web/src/app/(app)/admin/actions.ts:17-24` (`createInvite`) y `apps/web/src/app/(app)/admin/client.tsx:54-59`.
   - Causa raíz: `z.parse()` lanzaba una excepción dentro de la server action. La interfaz la capturaba y mostraba "Revisa el correo.", pero la petición fallaba con un 500 y el navegador registraba un error en consola.
   - Corrección: `safeParse` devuelve `{ error }` (el texto localizado "Revisa el correo."), y el cliente lo muestra. La validación es igual de estricta que antes.
3. **La pantalla de revisión mostraba el error de fecha/hora dos veces, y la segunda copia quedaba desactualizada.**
   - Dónde: `apps/web/src/app/(app)/revisar/page.tsx:74-76` (`save`).
   - Causa raíz: al pulsar guardar con una fecha/hora futura o vacía, el mensaje en línea se copiaba al `error` general. Entonces aparecía dos veces, y la copia permanecía después de que el usuario corregía la fecha, contradiciendo los campos ya válidos.
   - Corrección: no copiarlo. El mensaje en línea bajo los campos ya explica el problema y desaparece solo.

`cd apps/web && npx tsc --noEmit -p .` pasa sin errores después de las correcciones.

## Otros hallazgos (sin cambios)

- **Los límites de frecuencia confían en las cabeceras de IP del cliente** (`apps/web/src/app/login/actions.ts`, `x-real-ip` / `x-forwarded-for`). Esto está bien detrás de un proxy inverso que las sobrescribe. Si la app se expone directamente, un cliente puede rotar la cabecera para evadir los límites por IP (la suite depende de esto). Los límites por correo, que otro agente hizo persistentes, siguen aplicando. Hay que asegurarse de que producción esté detrás del proxy.
- **El aviso de iOS "Instala K-AI"** (`components/pwa.tsx`, `fixed bottom-24 z-50`) flota sobre el contenido. En /revisar tapa los macros justo encima de "Guardar cambios" hasta que se descarta (captura de la ejecución móvil en el informe HTML). Conviene no mostrarlo en flujos de pantalla completa (/escanear, /revisar).
- **El indicador de desarrollo de Next.js** ("N" abajo a la izquierda) se superpone a la pestaña "Hoy" en desarrollo. Solo ocurre en desarrollo, no en producción; `devIndicators: false` en `next.config.ts` lo evitaría localmente.
- **Sin SMTP**, el correo de invitación y el reenvío informan "No se pudo enviar el correo…". Es correcto para el desarrollo local.
- **Entorno:** el servidor de desarrollo compartido se cayó una vez durante la sesión (panic interno de Turbopack, SIGABRT) y el coordinador lo reinició. Las pruebas que fallaron en ese intervalo se volvieron a ejecutar; ninguna de esas fallas era un error de la app.
- **Cambios simultáneos:** durante esta ejecución, otros agentes cambiaron textos del login, hicieron que el login con código sea anti-enumeración (respuesta neutral para correos desconocidos), agregaron límites persistentes de códigos y reformularon la nota de privacidad de la foto. La suite se alineó con ese comportamiento; nada de eso se revirtió.

## Hallazgos de consola

En las ejecuciones finales (todas las páginas, todos los proyectos) no hubo errores de página no capturados ni `console.error` sin explicación. Se observó:

- `[log] [HMR] connected`, `[Fast Refresh] rebuilding/done`: ruido del servidor de desarrollo (otros agentes editaban código durante la ejecución).
- `[info] Download the React DevTools…`: solo en desarrollo.
- `[warning] The resource /img/meal-lunch.webp was preloaded using link preload but not used within a few seconds…`: en Hoy, cuando no se renderiza la imagen del estado vacío. Inofensivo, pero se podría omitir la precarga cuando el usuario tiene comidas.
- Antes de las correcciones: `[error] Received NaN for the value attribute` (error 1) y `Failed to load resource: 500` en /admin (error 2).
- Esperado y permitido solo dentro de las pruebas de 404: `Failed to load resource: … 404`.

## Hallazgos de responsive

Las capturas de tablet (iPad gen 7, 810x1080) y escritorio (1440x900) están en `docs/qa/screens/`. En las 10 pantallas no hubo desbordamiento horizontal ni controles renderizados fuera del viewport. La app mantiene su diseño de columna móvil en tamaños mayores (por diseño: PWA mobile-first). La navegación inferior y los flujos de cámara/revisión a pantalla completa se ven correctamente en ambos proyectos.

## Ejecución final (después de las últimas correcciones)

Tras cerrar las observaciones de seguridad del login, la prueba «login con contraseña: 10 fallos bloquean la cuenta por 15 minutos sin revelar que existe» se ajustó al nuevo comportamiento: el mensaje es siempre el genérico, la cuenta queda bloqueada en la base de datos y ni la contraseña correcta inicia sesión durante el bloqueo.

Ejecución combinada final: **131/131 aprobadas** (móvil, tablet y escritorio, 3,2 min). Al terminar, el teardown eliminó las cuentas de prueba, sus invitaciones y sus objetos en S3.
