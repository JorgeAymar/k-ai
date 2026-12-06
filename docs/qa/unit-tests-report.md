# K-AI: informe de pruebas unitarias (Jest)

**Fecha:** 2026-12-05 · **Resultado:** 310/310 pruebas en 11 suites aprobadas (100 %) · **Errores de la app corregidos:** 2

## 1. Framework y configuración

| Elemento | Valor |
|---|---|
| Ejecutor | Jest 30 (`jest`, `@types/jest`), devDependencies de `apps/web` |
| Transformación | `@swc/jest` + `@swc/core`. TypeScript y `jose` (solo ESM) se compilan a CommonJS. `transformIgnorePatterns` deja pasar `jose` con la estructura `.pnpm/` de pnpm. |
| Configuración | `apps/web/jest.config.mjs`. `rootDir` es la raíz del monorepo, así que la cobertura también cuenta `packages/contracts`. |
| Mapeo de módulos | `server-only` → `tests/unit/support/empty.ts`; `@/…` → `apps/web/src/…`; `@kai/contracts` → `packages/contracts/src/index.ts` |
| Entorno | `node`. `tests/unit/support/setup-env.ts` crea una **nueva clave EC P-256 en cada ejecución** (`INTERNAL_JWT_PRIVATE_KEY`). El repositorio no contiene ninguna clave ni secreto real. |
| Fixtures | `tests/unit/support/fixtures.ts`. Las direcciones de correo usan el TLD reservado `.test` (`TEST_EMAIL_DOMAIN` puede sobrescribirlo). Las pruebas no tienen URLs fijas en el código. Las contraseñas de prueba se generan en tiempo de ejecución. |
| Alcance | Solo `apps/web/tests/unit/**/*.test.ts` (las pruebas E2E en `tests/e2e` no se tocan ni se ejecutan). |
| Scripts | `pnpm --filter web test:unit` · `pnpm --filter web test:unit:coverage` |
| Verificación de tipos | `cd apps/web && npx tsc --noEmit -p .` pasa (no fue necesario cambiar tsconfig; `@types/jest` aporta los globales). |
| Pruebas existentes | `pnpm test` en la raíz (vitest en los servicios): 5/5 tareas de turbo exitosas (nutrition-svc 6/6, vision-svc 6/6; profile/meal-log no tienen pruebas). No se eliminó nada. |
| Lint | `eslint jest.config.mjs tests/unit` pasa. |

## 2. Suites y casos

Leyenda de estados: APROBADA = pasó a la primera. CORREGIDA = falló al principio por un error de la app, que se corrigió (ver sección 3).

### password.test.ts (`src/lib/password.ts`): 23 APROBADAS
- ida y vuelta hash → verify; formato del hash `scrypt$32768$8$1$salt$hash`; el hash nunca contiene el texto plano
- contraseña incorrecta y cambio de mayúsculas/minúsculas → false
- salt aleatorio: la misma contraseña da 2 hashes distintos, y ambos se verifican
- hash almacenado `null` / `undefined` / `""` → false (igual se realiza el trabajo ficticio)
- hash mal formado o de otro algoritmo (`bcrypt$…`, salt/hash vacío) → false
- normalización NFKC (caracteres de ancho completo, acento compuesto vs. descompuesto)
- contraseña unicode (ñ, emoji, ç/ã)
- límites de longitud de `passwordProblem`: 0/1/7 → corta, 8/9/127/128 → null, 129/500 → larga
- débil (solo letras, solo dígitos, símbolos más dígito, letras más símbolos)
- se aceptan letras de cualquier escritura (latina, cirílica, CJK)
- la longitud se cuenta en unidades UTF-16 (un emoji cuenta como 2), documentado como comportamiento actual
- regla del correo: no distingue mayúsculas/minúsculas; las partes locales de menos de 3 caracteres se ignoran; un correo ausente o vacío se ignora
- orden de las reglas (corta/larga se verifican antes que débil/correo)

### crypto.test.ts (`src/lib/crypto.ts`): 19 APROBADAS + 1 CORREGIDA
- `loginCode`: 2000 sorteos, todos `^\d{4}$`; relleno con ceros a la izquierda para 0/7/42/999/9999 (con `randomInt` simulado); rango `randomInt(0, 10000)`
- `codeHash`: estable para el mismo token+código, distinto entre tokens y códigos, 64 caracteres hexadecimales, igual a `sha256("id:code")`
- `sha256`: vectores conocidos ("" y "abc"), unicode con hash como UTF-8
- `safeEqual`: igual/distinto/vacío, longitudes distintas no lanzan excepción, **misma longitud UTF-16 pero distinta longitud en bytes UTF-8 no lanza excepción (CORREGIDA)**
- `normalizeCode`: recorta espacios y convierte a mayúsculas
- `randomToken`: base64url, 43 caracteres = 32 bytes, longitud en bytes personalizada, 5000 sorteos sin colisiones y con los 64 caracteres del alfabeto vistos
- `inviteCode`: `KAI-XXXX-XXXX` sin caracteres ambiguos (500 sorteos)

### resolve.test.ts (`src/lib/resolve.ts`, `svc` simulado con `jest.mock("@/lib/svc")`): 14 APROBADAS
- lista vacía → `[]` y no se llama a nutrition-svc
- cuerpo de la petición enviado a `/v1/resolve`
- coincidencia en la BD: usa `per_g` y `food_ref` de la BD, ignora `est_100g`, sin bandera `estimated`
- gramos redondeados (150.4 → 150, 150.5 → 151)
- sin coincidencia con `est_100g` → `estimated: true`, `food_ref: "ai-estimate"`, `per_g` = valor / 100
- los macros cuya suma excede 100 g/100 g se escalan para que la suma sea exactamente 1 g/g, conservando las proporciones
- límites: kcal 5000 → 9 kcal/g; grasa 400 → 1 g/g; una suma de exactamente 100 no se reescala
- sin coincidencia y sin estimación, kcal 0 o kcal NaN → `unknown: true`, todos los valores per_g en 0
- nutrition-svc rechaza → cada elemento igual se resuelve (estimado o desconocido)
- arreglo de respuesta corto: se conserva el orden y cada elemento usa el respaldo correcto
- prueba de propiedades: 300 estimaciones válidas aleatorias → 0 < kcal ≤ 9, macros ≥ 0, Σ ≤ 1

### dates.test.ts (`src/lib/dates.ts`): 64 APROBADAS
- `todayIn`: día local vs. día UTC (Ciudad de México, Tokio); formato; una zona horaria inválida lanza RangeError
- `addDays`: 14 casos (fin de mes y de año, años bisiestos 2024, fechas de horario de verano de EE. UU. y la UE, ±365/366, 0, negativos)
- `offsetIn`: UTC, Ciudad de México (sin horario de verano), Nueva York en invierno y verano, Kolkata +05:30, São Paulo
- `zonedIso`: 10 casos, incluidos los días de cambio de horario de primavera y otoño en NY y el horario de verano del hemisferio sur en Sídney; cada uno se verifica con una **ida y vuelta** a través de `nowIn`; la hora ambigua del cambio de otoño da uno de los dos offsets válidos
- `nowIn`: fecha/hora local; la medianoche es `00:00`, nunca `24:00`
- `timeIn`, `dayLabel` (Hoy/Ayer/fecha larga en es y en)
- `mealTypeFor`: tabla explícita para las horas 0-23 más verificaciones de límites (10/11, 15/16, 21/22)

### budget.test.ts (`src/lib/budget.ts`, `svc` simulado): 19 APROBADAS
- `weekRange` (lunes-domingo): lun, mié, sáb, dom, semana que cruza un año, día bisiesto
- `getBudget`: llamadas al servicio; dentro del plan; por debajo del plan (valor por día limitado al máximo diario, más `underPlanKcal`); por encima del plan (valor por día reducido, nunca menor que 0); valor por defecto de 2000 kcal cuando no hay meta; domingo → queda 1 día, lunes → 7; fecha por defecto = hoy en la zona horaria del usuario (temporizadores simulados); los errores se propagan
- `excludeMealId` (agregado por otro agente mientras se hacía este trabajo): resta la comida de su propio día, codifica el id para URL, limita a 0, los demás días no se ven afectados, consulta fallida → se usan las estadísticas sin cambios, no hay consulta cuando no se da un id

### digest.test.ts (`src/lib/digest.ts`, db/mail/svc/budget simulados): 19 APROBADAS
- `ruleTips`: en la meta, sin comidas, por encima de la meta (kcal interpolada), límites en exactamente 110 % y 70 % de la meta, proteína por debajo del 80 % (96 g vs. 95 g de 120), agua por debajo de la meta, máximo 3 consejos, sin `{placeholder}` sobrantes en es/en/pt, salida siempre válida según `DailyTips`
- token de baja: firmar → verificar devuelve el userId; se verifican los claims (iss/aud/p y un exp de 60 días); clave con `\n` escapado tal como se guarda en `.env`; payload o firma alterados → null; token firmado con otra clave → null; audiencia incorrecta (token de servicio), propósito incorrecto o vencido → null; basura y `alg: none` → null

### i18n.test.ts (`src/i18n`): 26 APROBADAS + 1 CORREGIDA
- es tiene más de 100 claves; **en y pt tienen exactamente las mismas rutas de claves que es** (sin claves faltantes ni sobrantes)
- cada hoja en los 3 idiomas es una cadena no vacía
- **los `{placeholders}` coinciden con es en cada cadena** de en y pt
- `fmt`: variables conocidas y repetidas, variables desconocidas se conservan, entrada vacía, valores que contienen `$&` / `$1` se insertan literalmente, 0 como valor, **las claves del prototipo como `{toString}` no se tratan como variables (CORREGIDA)**
- `LOCALES`, `DEFAULT_LOCALE`, `INTL`, `LOCALE_LABEL`; `isLocale` con entradas inválidas; `fromAcceptLanguage` con 10 cabeceras (pt-BR, en-US, mayúsculas, orden de respaldo, `*`, vacía, null/undefined, espacios)

### contracts.test.ts (`packages/contracts`): 65 APROBADAS
- `VisionItem` con y sin `est_100g`; límites de `est_100g` (900 kcal, 100 g) y campos faltantes; 8 casos inválidos (gramos 0, negativos o mayores a 3000, confianza fuera de rango, nombres vacíos o faltantes, gramos como cadena); gramos 3000 y confianza 0/1 aceptados; `VisionResult` máximo 20 elementos
- `MealCreate`: válido (con `user_edited` en false por defecto); offsets `Z` y `+05:30`; 12 casos inválidos (sin offset, separador de espacio, local_date con hora, mes 13, **30 de febrero**, **29 de febrero en año no bisiesto**, fecha corta, fecha faltante, tipo/origen inválido, título demasiado largo); día bisiesto 2028-02-29 aceptado; elementos mín. 1 / máx. 30 (0 y 31 rechazados); 16 casos de elementos (gramos 0/0.1/3000/3001, kcal/proteína/carbohidratos/grasa negativos, todos los macros en cero, nombre 0/120/121, food_ref 81, ai_confidence 1.5, NaN, Infinity)
- `ProfileInput`: mayoría de edad (18+) evaluada al momento del parseo, año 1899 y año no entero rechazados, 8 casos fuera de rango
- `DaySummary`: mínimo de kcalTarget de 800
- `computeTargets` (Mifflin-St Jeor), valores calculados a mano:
  - F, 30 años, 165 cm, 70 kg, moderada, bajar 0.5 kg/sem → 1650 kcal / P126 / F46 / C183
  - M, 36 años, 180 cm, 80 kg, activa, mantener → 3020 / P144 / F84 / C422
  - M, 26 años, 175 cm, 70 kg, ligera, subir 0.5 kg/sem → 2570 / P140 / F71 / C343
  - piso seguro: F → 1200 kcal (P81 / F33 / C145), M → 1500
  - un ritmo semanal mayor a 1 kg se limita a 1; los multiplicadores de actividad están ordenados; las kcal son múltiplo de 10; los macros suman las kcal con ±10 de margen; los carbohidratos nunca son negativos

  (Sexo: F = mujer, M = hombre. Macros: P = proteína, F = grasa, C = carbohidratos.)

### revisar-actions.test.ts (`src/app/(app)/revisar/actions.ts`): 26 APROBADAS
`ItemCheck` **no está exportado**. Es una `const` dentro de un módulo `"use server"`, y ese tipo de módulo solo puede exportar funciones async, así que exportarlo implicaría una refactorización. Por eso se prueba **a través de la acción pública `saveMeal`**, con `requireUser`, `svc`, `getI18n`, `next/navigation` y `next/cache` simulados. No se cambió código de la app para esto.
- aceptados: grasa pura (100 g / 900 kcal), el borde del margen de 9.2 kcal/g + 1, el borde del margen de macro + 0.5 g, agua (todo en cero), 3000 g
- rechazados (devuelve `invalidItems`, no se persiste nada): kcal/proteína/carbohidratos/grasa negativos, 0 g, 3001 g, kcal más densas que la grasa, un macro más pesado que el alimento, macros que suman más que el peso (×1.02 + 1), NaN
- fecha/hora inválida (`24:00`, 30 de febrero) → `invalidWhen`; comida futura → `futureWhen`; lista de elementos vacía → `invalidMeal`
- persistencia: con un `meal_id` → solo PUT; PUT 404 → POST; **PUT 500 → `saveFailed` y sin POST duplicado**; `meal_id` que no es UUID se ignora; retención `none` → `photo_key` no se guarda y la foto se elimina con DELETE
- `discardMeal`: 404 se trata como ya eliminada (redirección); 5xx → `discardFailed` sin redirección; un id que no es UUID lanza excepción antes de cualquier llamada

## 3. Fallas, causas raíz y correcciones

| # | Prueba | Causa raíz | Corrección (código de la app) |
|---|---|---|---|
| 1 | `crypto › safeEqual › does not throw when string lengths match but UTF-8 byte lengths differ` | `safeEqual` comparaba **longitudes de cadena UTF-16** y luego llamaba a `timingSafeEqual` sobre los buffers UTF-8. Con entradas no ASCII (`"ñ"` vs `"n"`, ambas de longitud 1, buffers de 2 y 1 bytes) lanzaba `RangeError: Input buffers must have the same byte length` en lugar de devolver false. El único llamador actual (hash del código de login, hex vs. hex) no puede llegar a este caso, pero el helper es genérico y su falla es una excepción lanzada (un 500) en lugar de una no coincidencia. | `apps/web/src/lib/crypto.ts:18-22`: construir primero ambos buffers y comparar `x.length === y.length` (bytes) antes de llamar a `timingSafeEqual`. |
| 2 | `i18n › fmt › does not treat prototype keys as vars` | `fmt` usaba `k in vars`, que también es verdadero para los miembros heredados de `Object.prototype`. Un placeholder `{toString}` o `{constructor}` sin valor se convertía en `"function toString() { [native code] }"` en lugar de quedar tal cual. | `apps/web/src/i18n/locales.ts:22`: `k in vars` → `Object.prototype.hasOwnProperty.call(vars, k)`. |

No fue necesario corregir ninguna prueba por una expectativa equivocada. Todos los demás casos pasaron en la primera ejecución. Ambas correcciones son cambios de una línea o una expresión y no cambian el comportamiento con entradas válidas (tsc y la suite completa pasan).

## 4. Observaciones (sin cambios)
- `mealTypeFor`: las horas 0-10 corresponden a `breakfast`, así que una comida a las 01:00 se sugiere como desayuno. Parece una decisión de producto, no un error; está cubierta por una prueba de tabla explícita.
- `passwordProblem` cuenta unidades de código UTF-16, así que `"a1🙂🙂🙂"` (5 caracteres visibles) cumple el mínimo de 8 caracteres. Es aceptable porque scrypt aplica el hash a la cadena completa; se anota para producto.
- `ruleTips` con `kcalTarget = 0` daría el consejo de "por debajo", pero `DaySummary` exige `kcalTarget ≥ 800`, así que esto no puede ocurrir.
- `budget.ts` y `revisar/actions.ts` fueron modificados por otros agentes mientras se hacía este trabajo (`excludeMealId`, manejo de PUT/404, `SvcError`). Se agregaron pruebas para el nuevo comportamiento, y todas pasan con el código actual.

## 5. Cobertura (`pnpm --filter web test:unit:coverage`, proveedor v8)

```
--------------------------------|---------|----------|---------|---------|-----------------------
File                            | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
--------------------------------|---------|----------|---------|---------|-----------------------
All files                       |   90.69 |     96.7 |   86.04 |   90.69 |
 apps/web/src/app/(app)/revisar |   96.59 |    97.22 |   66.66 |   96.59 |
  actions.ts                    |   96.59 |    97.22 |   66.66 |   96.59 | 16-18
 apps/web/src/i18n              |     100 |      100 |     100 |     100 |
  index.ts                      |     100 |      100 |     100 |     100 |
  locales.ts                    |     100 |      100 |     100 |     100 |
 apps/web/src/lib               |   84.17 |    95.96 |   85.29 |   84.17 |
  budget.ts                     |     100 |      100 |     100 |     100 |
  crypto.ts                     |     100 |      100 |     100 |     100 |
  dates.ts                      |     100 |    88.46 |     100 |     100 | 27-28,32
  digest.ts                     |   55.83 |    95.65 |   44.44 |   55.83 | 21,59-78,82-89,97-120
  password.ts                   |     100 |    96.15 |     100 |     100 | 6
  resolve.ts                    |     100 |      100 |     100 |     100 |
 packages/contracts/src         |     100 |      100 |     100 |     100 |
  digest.ts                     |     100 |      100 |     100 |     100 |
  index.ts                      |     100 |      100 |     100 |     100 |
  targets.ts                    |     100 |      100 |     100 |     100 |
--------------------------------|---------|----------|---------|---------|-----------------------
Statements   : 90.69% ( 546/602 )
Branches     : 96.7% ( 176/182 )
Functions    : 86.04% ( 37/43 )
Lines        : 90.69% ( 546/602 )
```

El código sin cubrir es orquestación de E/S que está fuera del alcance unitario: `summaryFor` / `sendDigestTo` / `runDailyDigest` de `digest.ts` (BD, correo y cron; se cubren mejor con pruebas de integración), y `localNow()` en actions.ts.

## 6. Archivos agregados o modificados
- Agregados: `apps/web/jest.config.mjs`, `apps/web/tests/unit/{password,crypto,resolve,dates,budget,digest,i18n,contracts,revisar-actions}.test.ts`, `apps/web/tests/unit/support/{setup-env,fixtures,empty}.ts`
- `apps/web/package.json`: scripts `test:unit` y `test:unit:coverage`; devDeps `jest`, `@swc/jest`, `@swc/core`, `@types/jest`
- Correcciones de la app: `apps/web/src/lib/crypto.ts:18-22`, `apps/web/src/i18n/locales.ts:22`

## Anexo: validación del envío de correos (`tests/unit/mail.test.ts`)

19 pruebas, todas aprobadas. Cada prueba levanta un servidor SMTP real en `127.0.0.1` (paquete `smtp-server`) y
analiza el correo recibido con `mailparser`, así se valida el camino completo de nodemailer sin enviar nada a Internet.

| Correo | Qué se valida |
|---|---|
| Código de acceso (es/en/pt) | destinatario, remitente (`MAIL_FROM`), asunto con el código en el idioma correcto, `lang` del HTML, código y enlace en HTML y texto |
| Invitación (es/en/pt) | asunto, código, enlace, nombre de quien invita; escape de HTML en el nombre (sin inyección) |
| Bienvenida (es/en/pt) | asunto con nombre, meta de kcal formateada por idioma, enlace a la app |
| Correo diario (es/en/pt) | consejos en HTML y texto, enlace de baja y cabecera `List-Unsubscribe` |
| Fallos | SMTP caído: invitación devuelve `false`; código y correo diario lanzan error (el cron reintenta); sin SMTP en dev se muestra el código en pantalla; sin SMTP en **prod** falla sin escribir el código en los logs |

Total de la suite unitaria tras este anexo: **296 pruebas, 296 aprobadas**

## Anexo: seguridad del login (`tests/unit/login-actions.test.ts`)

14 pruebas, todas aprobadas: una cuenta bloqueada recibe la misma respuesta que un correo desconocido (con o sin la contraseña correcta); el 10.º fallo bloquea y audita; un enlace de acceso no inicia sesión si la cuenta está bloqueada o suspendida; un enlace ya usado no sirve dos veces.

Total final de la suite unitaria: **310 pruebas en 11 suites, 310 aprobadas**.
