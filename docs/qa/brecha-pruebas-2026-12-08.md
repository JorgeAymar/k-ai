# Brecha de pruebas E2E: plan de QA vs. suite actual (8 de diciembre de 2026)

Fase 1 del QA funcional. Compara los 57 casos E2E y los 36 casos por campo de `docs/qa/plan-qa-2026-12-08.md` con las 84 pruebas de `tests/e2e/specs` (01 a 11; `12-responsive` es solo tablet/escritorio y queda fuera) y con la interfaz actual: sin invitaciones (acceso por correos que autoriza el administrador y código de 4 dígitos), pestañas Foto/Texto/Voz, nota previa a la foto, historial y máximo de peso, interruptor de notificaciones en Perfil y sección de personas autorizadas.

**Estado de verificación.** Las pruebas nuevas se escribieron y pasan `npx tsc --noEmit -p tests/e2e`, pero **no se ejecutaron** (instrucción de la fase). Pueden requerir ajustes de selectores al primera corrida.

## Archivos nuevos o cambiados

| Archivo | Contenido |
|---|---|
| `tests/e2e/fixtures.ts` (cambio) | La guarda de consola ya existía (`console.error` y `pageerror` fallan; `warning` se adjunta). Se añadió: fallo por `requestfailed` y por respuestas HTTP 5xx, fixture `allowRequests(...)` para casos esperados, y `E2E_STRICT_WARNINGS=1` para que los `console.warn` también fallen. Permitidos globalmente: `net::ERR_ABORTED` (navegación/abortos) y el HMR de Next en desarrollo. Todo se adjunta en `browser-console.txt`. |
| `tests/e2e/support/throwaway.ts` | Crea personas desechables `e2e-*@example.test` (limpiadas por el teardown) y opcionalmente inicia sesión. |
| `specs/13-field-validation-access.spec.ts` | Correo del login y formulario "Autorizar a una persona". |
| `specs/14-field-validation-onboarding-profile.spec.ts` | Campos del onboarding, abandono, nombre del perfil, interruptor de notificaciones. |
| `specs/15-field-validation-log.spec.ts` | Peso, nombre/fecha/hora/tipo de la comida, vasos de agua. |
| `specs/16-scan-tabs-description-note.spec.ts` | Pestañas Foto/Texto/Voz, descripción (máx. 500), nota de la foto, archivo inválido, errores y estados deshabilitados (IA simulada con `page.route`). |
| `specs/17-system-gaps.spec.ts` | Política nueva, enlace de un solo uso, actividad y CSV, cron sin secreto. |

Sin URL ni credenciales fijas: `BASE_URL` y la base salen de `support/env.ts`.

## Casos E2E

Leyenda: **Cubierto** (ya había prueba), **Añadido** (esta fase), **Omitido** (no automatizable aquí, con razón), **Pendiente** (automatizable, aún sin prueba), **Obsoleto** (la función se eliminó).

| ID | Estado | Detalle |
|---|---|---|
| E2E-001 | Cubierto | 02 login con código |
| E2E-002 | Añadido | 17: segundo uso del enlace dice "venció"; primer uso ya estaba en 02 |
| E2E-003 | Cubierto | 02 y 03 respuesta neutral |
| E2E-004 | Cubierto | 02 intentos restantes y reenvío |
| E2E-005 | Cubierto | 02 bloqueo por 10 fallos |
| E2E-006 | Pendiente | Código vencido a 15 min (se puede simular moviendo `expires_at` en BD) |
| E2E-007 | Cubierto | 01 |
| E2E-008 | Cubierto | 08 cerrar sesión (botón atrás no se verifica explícitamente) |
| E2E-009 | Cubierto | 02 |
| E2E-010, 011 | Obsoleto | Invitaciones eliminadas; reemplazadas por autorización (11, 13) |
| E2E-012 | Cubierto | 03 y 14. Omitido: correo de bienvenida (correo real) |
| E2E-013 | Añadido | 14 |
| E2E-014 | Cubierto | 08 |
| E2E-015 | Añadido | 17 (aceptar y "No acepto") |
| E2E-016 | Cubierto | 05 (IA real) |
| E2E-017 | Parcial | Nota añadida en 16 (viaja en la petición, IA simulada). Omitido: que la nota influya en el resultado (IA real) |
| E2E-018 | Parcial | Archivo inválido y respuesta "sin comida" en 16. Omitido: paisaje real (IA) |
| E2E-019 | Pendiente | Cerrar durante el análisis; requiere IA lenta controlada |
| E2E-020 | Parcial | Errores 400/429/500 traducidos y texto conservado en 16. Omitido: detener Ollama |
| E2E-021 | Omitido | Tres análisis simultáneos: depende de la IA real |
| E2E-022 | Cubierto | 05 (IA real) y 16 (envío) |
| E2E-023 | Parcial | 16 con reconocedor simulado: pestaña Voz, permiso denegado, texto editable, apagado al cambiar de pestaña. **Omitido: micrófono real y transcripción** |
| E2E-024 | Cubierto | 05 |
| E2E-025 | Cubierto en parte | 04 (`?d=`, agua ayer) y 05 |
| E2E-026 | Pendiente | Alimento estimado/sin datos |
| E2E-027, 028, 029, 030 | Cubierto | 05. Pendiente: descartar con servicio caído |
| E2E-031, 032 | Cubierto | 04 |
| E2E-033 | Pendiente | Aviso al exceder el máximo |
| E2E-034 | Cubierto | 06 |
| E2E-035 | Cubierto y ampliado | 06 y 15 |
| E2E-036, 037 | Cubierto | 06 |
| E2E-038 | Cubierto y ampliado | 07 y 15 (historial, máximo diario/semanal, Hoy) |
| E2E-039 | Pendiente | Zona horaria del dispositivo (la config fija `America/Mexico_City`) |
| E2E-040 | Cubierto | 08 |
| E2E-041 | Parcial | Interruptor en 08. **Omitido: correo real y enlace de baja desde un correo recibido** |
| E2E-042 | Parcial | Botón de prueba visible en 08. **Omitido: envío real (SMTP)** |
| E2E-043 | Pendiente | Retención "none" sin objeto en S3 (09 solo guarda la opción) |
| E2E-044, 045, 046 | Cubierto | 09 |
| E2E-047 | Cubierto y ampliado | 01/11 y 17 (CSV 404, `/admin/actividad`) |
| E2E-048, 049 | Obsoleto | Invitaciones; reemplazadas por autorizar/bloquear/eliminar (11, 13) |
| E2E-050 | Cubierto | 11 |
| E2E-051 | Cubierto en parte | 11 (usuario; la fila propia/admin sin acciones) |
| E2E-052 | Añadido | 17 (filtros, parámetros manipulados, página 10000, CSV). Pendiente: CSV de 10000 filas |
| E2E-053 | Parcial | `/offline` (01) y aviso iOS (04). **Omitido: modo avión e instalación real (requieren build de producción y dispositivo)** |
| E2E-054 | Fuera de alcance | `12-responsive` (tablet/escritorio) |
| E2E-055 | Omitido | Despliegue con pestaña abierta |
| E2E-056 | Parcial | 404 en 01. Pendiente: error genérico con servicio caído |
| E2E-057 | Parcial | 17: 401 sin secreto, con secreto falso y con esquema erróneo en los 3 cron. **Omitido: la parte positiva (con secreto) ejecutaría el resumen diario y los avisos sobre la base real** |

Sin prueba y **no automatizable aquí**: entrega real de notificaciones push (el interruptor solo se prueba en estados sin suscripción real: sin Push, bloqueado o sin llave), correo real, micrófono real.

## Casos por campo (36)

| ID | Estado | Dónde |
|---|---|---|
| CAM-01 correo login | Añadido | 13 (vacío, `a`, `a@`, `a@b`, mayúsculas y espacios, más de 254) |
| CAM-02 código de invitación | Obsoleto | Sin invitaciones |
| CAM-03 código 4 dígitos | Cubierto | 02 (incorrecto, letras filtradas, reenvío, bloqueo) |
| CAM-04 idioma login | Cubierto | 02. Pendiente: valor `fr` enviado a mano |
| CAM-05 consentimiento | Añadido | 14 (cada casilla sin marcar, marcar/desmarcar, atrás) |
| CAM-06 sexo/actividad/objetivo | Añadido | 14 (recalcula al cambiar tras el resumen) y 03 |
| CAM-07 nombre | Añadido | 14, 15 y 08 (1/40/41, vacío, espacios, emoji, HTML) |
| CAM-08 año de nacimiento | Cubierto | 03 (1919/1920, año-18, texto) |
| CAM-09 altura | Cubierto | 03 (119/120/230/231) |
| CAM-10 peso actual | Cubierto y ampliado | 03 y 14 (coma y punto, texto, fuera de rango) |
| CAM-11 ritmo semanal | Añadido | 14 (Inicio/Fin/flechas, oculto en Mantenerme, valor manipulado) |
| CAM-12 peso meta | Añadido | 14 (vacío, 34/35/300/301, oculto con valor inválido) |
| CAM-13 vasos de agua | Añadido | 15 (0 y 30) y 04 |
| CAM-14 `?d=` `?r=` `?antes=` | Cubierto | 04, 06, 07 |
| CAM-15 nota previa a la foto | Añadido | 16 (plegada, 500/501, vacía) |
| CAM-16 archivo de foto | Parcial | 16 (texto renombrado y 0 B). Pendiente: HEIC/PNG/WebP, más de 10 MB, panorámica |
| CAM-17 pestañas | Añadido | 16 (deshabilitadas durante el análisis; micrófono se apaga) |
| CAM-18 descripción | Añadido | 16 y 05 (1, 2, 500, 501, espacios, otros idiomas) |
| CAM-19 fecha | Añadido | 15 (vacía, futura, 29-feb) |
| CAM-20 hora | Añadido | 15 (vacía, 00:00, 23:59) y 06 (futura hoy) |
| CAM-21 título | Añadido | 15 (espacios, 120/121, emoji, HTML) |
| CAM-22 tipo | Añadido | 15 (las 4 opciones) |
| CAM-23 a 26 | Cubierto | 05 (gramos, porciones, búsqueda, alimento personalizado) |
| CAM-27 peso (Progreso) | Añadido | 15 y 07 (67,45, texto, 34.9/300.1, dos registros) |
| CAM-28 rangos | Cubierto | 07 |
| CAM-29 foto de perfil | Cubierto | 08 |
| CAM-30, 31, 32, 33 | Cubierto | 08 y 09 |
| CAM-34, 35 invitación | Obsoleto | Reemplazados por "Autorizar a una persona": Añadido en 13 (correo vacío/inválido/254/255, nombre 60/61, HTML) |
| CAM-36 filtros de actividad | Añadido | 17 |

## Observaciones

- La nueva ruta "Buscar alimento" pasa por `/agregar`, que redirige a `/revisar`; la prueba existente de 05 sigue siendo válida.
- En el correo del login no hay límite de 254 caracteres en el servidor (`z.email()` sin `max`), a diferencia del formulario de autorizar, que sí lo tiene (`max(254)`). La prueba de 13 solo exige una respuesta controlada y que no se cree cuenta; conviene decidir si el login debe rechazarlo igual.
- Las pruebas de notificaciones y voz usan simulaciones del navegador; no prueban el servicio push ni el micrófono real.
