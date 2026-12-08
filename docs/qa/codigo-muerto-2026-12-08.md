# Auditoría de código muerto (Fase 5 del QA funcional)

Fecha: 2026-12-08. Solo lectura: no se borró ni editó código, no se ejecutaron pruebas y no se leyeron archivos `.env`.

Metodología: búsqueda por `grep`/scripts sobre `apps/*`, `packages/*`, `infra/`, `scripts/` y `tests/`. Un símbolo se marca "sin uso" si su nombre no aparece en ningún otro archivo del monorepo (incluidas las pruebas). Los resultados son candidatos: hay que confirmar antes de borrar.

Riesgo de eliminar: **Bajo** = sin efecto en ejecución. **Medio** = toca contratos, datos históricos o tests. **Alto** = puede romper producción o datos.

## Resumen

| Categoría | Hallazgos | Eliminar | Mantener (justificado) |
|---|---|---|---|
| Archivos nunca importados | 1 | 0 | 1 |
| Exports sin uso externo | 25 | 3 (IS_PROD, PhotoRetention, MealSource+MealItemInput si no se necesitan) | resto: des-exportar |
| Componentes sin renderizar | 0 | 0 | 0 |
| Rutas/páginas/API sin enlace | 1 (redirect) | 0 | 1 |
| Endpoints Hono sin llamador | 0 | 0 | 0 |
| Server actions sin uso | 0 | 0 | 0 |
| Claves i18n sin referencias | 2 (+1 dinámica) | 2 | 1 |
| Variables de entorno | 0 muertas, 3 alias heredados | 0 | 3 |
| Dependencias sin uso aparente | 2 | 1 (`sharp`, confirmar) | 1 |
| Código heredado login con contraseña / invitaciones | 6 | 0 ahora | 6 (históricos) |
| Scripts / assets | 2 | 1 | 1 |

## 1. Archivos nunca importados

| Archivo | Evidencia | Recomendación | Riesgo |
|---|---|---|---|
| `packages/db/src/migrate.ts` | Ningún `import`; se ejecuta como script (`tsx src/migrate.ts`) desde `scripts/db-setup.sh` (línea 14) y flujo de despliegue | Mantener: es punto de entrada | n/a |

Todos los demás archivos de `components/`, `lib/`, `i18n/` y de cada `app/**` (actions, clientes) tienen al menos un importador. Todos los componentes de `apps/web/src/components` se renderizan.

## 2. Exports sin uso fuera de su archivo

Los "usos internos" indican que el símbolo existe y se usa dentro de su archivo; en ese caso basta quitar `export`.

| Archivo | Símbolo | Uso interno | Recomendación | Riesgo |
|---|---|---|---|---|
| `apps/web/src/lib/env.ts:5` | `IS_PROD` | 0 | Borrar (no se usa en ningún sitio) | Bajo |
| `packages/contracts/src/index.ts` | `PhotoRetention` | 0 | Borrar (la columna usa el enum de `@kai/db`) | Bajo |
| `packages/contracts/src/index.ts` | `MealSource`, `MealItemInput` | 1 | Quitar `export` | Bajo |
| `packages/contracts/src/targets.ts` | `Targets` (tipo) | 1 | Quitar `export` o conservar como API pública del paquete | Bajo |
| `apps/web/src/components/food-search.tsx:123` | `validateCustom` | 1 | Quitar `export` | Bajo |
| `apps/web/src/components/toast.tsx:17` | `isRedirect` | 1 | Quitar `export` | Bajo |
| `apps/web/src/lib/retention.ts:9` | `PHOTO_RETENTION_DAYS` | 1 | Quitar `export` | Bajo |
| `apps/web/src/lib/forms.ts` | `BodyError` | 1 | Quitar `export` | Bajo |
| `apps/web/src/lib/format.ts` | `fmtDec` | 1 | Quitar `export` | Bajo |
| `apps/web/src/lib/activity.ts` | `ActivityFilters` | 4 | Quitar `export` | Bajo |
| `apps/web/src/lib/push-core.ts` | `PushMessage` | 1 | Quitar `export` | Bajo |
| `apps/web/src/lib/env.ts` | `AppEnv` | 1 | Quitar `export` | Bajo |
| `apps/web/src/lib/audit.ts` | `AuditOpts` | 1 | Quitar `export` | Bajo |
| `apps/web/src/lib/digest.ts:52` | `fallbackRecipe` | 2 | Quitar `export` | Bajo |
| `apps/vision-svc/src/ollama.ts` | `FALLBACK_MODEL` | 2 | Quitar `export` | Bajo |
| `packages/service-kit/src/auth.ts` | `INTERNAL_AUDIENCE`, `INTERNAL_ISSUER` | 1 | Quitar `export`; mantener si se documentan como contrato | Bajo |
| `packages/db/src/schema/*` | `foodSource`, `jobStatus`, `userStatus`, `mealSource`, `mealLog`, `currentUserId`, `Db` | 1 a 5 | Mantener: son esquema/tipos de Drizzle (se usan vía namespaces o relaciones) | Medio |

Las exportaciones de convención de Next.js (`GET`, `POST`, `generateMetadata`, `config`, `proxy`, `viewport`, `dynamic`, `onRequestError`) son falsos positivos y se mantienen.

## 3. Rutas, páginas y API

Todas las páginas y rutas API tienen al menos una referencia (enlaces, `redirect`, `fetch`, `proxy.ts` o `docker-compose.prod.yml`). Las tres rutas `/api/cron/*` las llama el servicio `cron` de `infra/docker-compose.prod.yml` (línea 68 y siguientes); el `proxy.ts` deja pasar `/api/cron`, `/offline` y `/manifest.webmanifest`. `sw.js` solo precachea `/offline`, íconos y manifiesto, todos existentes.

| Ruta | Evidencia | Recomendación | Riesgo |
|---|---|---|---|
| `apps/web/src/app/crear-clave/page.tsx` | Solo hace `redirect("/perfil")`; ninguna referencia interna. Existe para marcadores o correos antiguos de la época de contraseñas | Mantener un tiempo y borrar cuando no queden correos antiguos en circulación (hoy se usa solo en tests e2e/docs) | Bajo |

## 4. Endpoints Hono

Los 31 endpoints de los 4 servicios tienen llamador en `apps/web/src` (rutas `svc()` / `svcRaw()`), incluidos `PATCH /v1/meals/:id` (`comida/[id]/actions.ts:30`), `POST /v1/photos/expire` (en meal-log y vision, desde `lib/retention.ts`), `/v1/tips` (`lib/digest.ts`) y `/v1/export` (`api/export`). **Sin endpoints huérfanos.**

## 5. Server actions

Todas las acciones exportadas (`setWater`, `addWeight`, `syncTimezone`, `saveOnboarding`, `acceptPolicy`, `unsubscribe`, `requestLink`, `verifyCode`, `setLocale`, `logout`, `setRetention`, `setDailyEmail`, `sendDigestNow`, `updateName`, `closeSessions`, `deleteAccount`, `uploadAvatar`, `removeAvatar`, `authorizePerson`, `setUserStatus`, `deleteUser`, `saveMeal`, `discardMeal`, `updateMeal`, `deleteMeal`, `verifyLogin`, `savePushSubscription`, `removePushSubscription`, `hasPushSubscription`, `rememberInstallDismissed`) tienen un cliente que las invoca. Observación: `setLocale` existe duplicada en `login/actions.ts` y `(app)/perfil/actions.ts`; ambas se usan (login y perfil), pero conviene unificarlas (mejora, no código muerto).

## 6. Claves i18n (diccionario `es`, 561 claves)

Script: extrae rutas de claves de `i18n/dict/es/*.ts` y busca el nombre de la hoja (palabra completa) en todo `apps/web/src` y en `vision-svc/src/tips.ts`. La comprobación por hoja es permisiva (una hoja tipo `title` coincide en muchos sitios), así que el resultado es un mínimo.

| Clave | Evidencia | Recomendación | Riesgo |
|---|---|---|---|
| `common.share` (`dict/es/common.ts:6`, también en `en` y `pt`) | Ninguna referencia a `.share` ni destructuring en el código | Borrar en los 3 idiomas | Bajo |
| `email.push.eveningOver` (`dict/es/email.ts:105`, y `en`/`pt`) | `push-core.ts` usa `eveningTitle/None/Body`, nunca `eveningOver` | Borrar en los 3 idiomas (o justificar si se planea mensaje) | Bajo |
| `auth.privacy.sections.rights` | Falso positivo: `privacidad/page.tsx:20` itera `Object.entries(p.sections)` | Mantener (uso dinámico) | n/a |

Etiquetas de acciones de auditoría (`profile.ts`, líneas 126 a 178): estas **deben mantenerse** porque describen filas históricas de `audit_log`. Acciones que ya no se emiten desde el código pero siguen en el catálogo `lib/audit-actions.ts` y los diccionarios: `login_password`, `password_set`, `admin_seed`, `invite_create`, `invite_resend`, `invite_revoke`, `invite_email`. Recomendación: mantener, con un comentario "histórico" en `audit-actions.ts` (hoy solo `invite_email` y similares aparecen sin esa marca). Riesgo de borrar: **Medio** (la vista de actividad mostraría la clave cruda).

## 7. Variables de entorno

Ninguna variable leída por el código carece de definición en `infra/`, `scripts/prod-setup.sh` o `scripts/db-setup.sh`. Los alias heredados siguen funcionando por diseño:

| Variable | Evidencia | Recomendación | Riesgo |
|---|---|---|---|
| `SMTP_URL` y `MAIL_FROM` | Alias de `SMTP_HOST/..` y `SMTP_FROM` en `lib/smtp-config.ts:7,23,28`; `prod-setup.sh:99-101` los sigue propagando | Mantener hasta migrar el `.env` de producción; luego retirar alias | Medio |
| `OLLAMA_URL` | Alias de `OLLAMA_BASE_URL` en `vision-svc/src/config.ts:4` | Igual que arriba | Bajo |
| `CRON_DIGEST_EVERY_MIN`, `CRON_RETENTION_EVERY_H`, `S3_DEV_PORT` | Solo en compose (no en código TS), es correcto: configuran el contenedor `cron` / puertos | Mantener | n/a |

No se leyeron los `.env`; la comparación contra `.env.example` queda pendiente de revisión manual (hay también `docs/env-example-sugerido.md`, 67 líneas, referenciado desde `docs/operations.md`: confirmar que no está desfasado).

## 8. Dependencias

| Paquete | package.json | Evidencia | Recomendación | Riesgo |
|---|---|---|---|---|
| `sharp` | `apps/web` (devDependencies) | Ninguna importación en código, config ni Dockerfile; no se usa `next/image` (solo `<img>`) | Confirmar que el build/Docker no lo necesita y borrar; si se mantiene, moverlo a justificación en README | Medio |
| `@tailwindcss/turbopack` | `apps/web` | Referenciado solo en `next.config.ts:31` (loader) | Mantener | n/a |
| `vitest` | `meal-log-svc`, `profile-svc`, `nutrition-svc`, `vision-svc` | Script `test` usa `--passWithNoTests`; en `meal-log-svc` y `profile-svc` no hay ningún test | Mantener o quitar vitest + script en los dos servicios sin tests | Bajo |
| `@types/*`, `react-dom`, `tsx`, `turbo`, `@swc/core` | varios | Falsos positivos de la búsqueda (uso implícito por herramientas) | Mantener | n/a |

## 9. Código heredado de contraseñas e invitaciones

| Elemento | Ubicación | Evidencia | Recomendación | Riesgo |
|---|---|---|---|---|
| Columnas `password_hash`, `password_updated_at`, `must_change_password` | `packages/db/src/schema/auth.ts:23-25`; migraciones `0007`, `0008` | Ningún código las lee ni escribe | Planificar migración que las elimine (nueva migración, no editar las existentes) | Alto (datos/migraciones) |
| Tabla `auth.invites` y columna `invite_id` (`schema/auth.ts:37,100`) | Esquema | Ningún `insert/select` en el código | Eliminar con migración tras confirmar que no hay datos útiles; hoy solo se conserva por historial (`admin/actions.ts:81` lo menciona) | Alto |
| Plantilla de correo `email.invite` / `sendAccessGranted` | `lib/mail.ts:122`, dict `email.invite` | **En uso**: el correo "se te dio acceso" se envía desde `admin/actions.ts:37` | Mantener; solo el nombre `invite` es heredado, se puede renombrar a `access` | Bajo |
| Audit actions de contraseña/invitación | ver sección 6 | Solo filas históricas | Mantener | Medio |
| Ruta `/crear-clave` | ver sección 3 | Redirect | Ver sección 3 | Bajo |
| Test `login-actions.test.ts:173` (campo `invite` ignorado) y `mail.test.ts:93` | `apps/web/tests/unit` | Verifican que no quedan restos; son pruebas de regresión | Mantener | n/a |

No se encontró ningún flujo de login con contraseña ni de canje de invitaciones activo en `src`.

## 10. Scripts, assets y otros

| Elemento | Evidencia | Recomendación | Riesgo |
|---|---|---|---|
| `apps/web/public/logo.svg` | Cero referencias en código, manifiesto, SW, docs o compose (el logo se renderiza con `components/logo.tsx` y `app/icon.svg`) | Borrar (confirmar que no se usa externamente) | Bajo |
| `apps/web/public/img/email/*.jpg` | Se referencian dinámicamente (`photo("welcome"|"invite"|"daily")` en `lib/mail.ts:75`) | Mantener | n/a |
| `public/img/meal-lunch.webp`, `hero-vegetables.webp`, íconos | Referenciados (`page.tsx`, `onboarding.tsx`, `login/page.tsx`, manifiesto, `layout.tsx`) | Mantener | n/a |
| `scripts/db-setup.sh`, `prod-setup.sh`, `gen-keys.sh`, `docs-pdf/build.mjs` | Vigentes (no hay script de seed de admin: el seed ya se eliminó, solo queda la etiqueta `admin_seed` histórica) | Mantener | n/a |
| `apps/vision-svc/scripts/bench.ts` | Enlazado por el script `bench` de `package.json` | Mantener | n/a |
| `tests/e2e/specs` | Numeración salta del `09` al `11` (falta `10`) | Revisar si falta un spec o renumerar; no es código muerto | Bajo |
| `apps/web/tsconfig.tsbuildinfo` y carpetas `tests/e2e/{playwright-report,report,test-results}` | Artefactos generados | Verificar que están en `.gitignore` | Bajo |

## 11. Hallazgo de higiene (no es código muerto)

Existe un archivo `packages/db/.env` (generado por `scripts/db-setup.sh`) con credenciales locales de administración de BD. Está cubierto por la regla `.env` del `.gitignore`, así que no debería versionarse; conviene verificar que nunca se subió al historial del repositorio público. No se reproduce aquí su contenido.

## Prioridad sugerida

1. Bajo riesgo, borrar ya: `IS_PROD`, `PhotoRetention`, `public/logo.svg`, claves `common.share` y `push.eveningOver` (3 idiomas), `export` innecesarios.
2. Confirmar y borrar: dependencia `sharp`; vitest en servicios sin tests.
3. Con migración planificada: columnas de contraseña y tabla `invites`.
4. Mantener por historial: acciones de auditoría heredadas, ruta `/crear-clave` (hasta que caduquen enlaces antiguos), alias de variables de entorno.
