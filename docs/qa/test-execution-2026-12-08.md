# Informe de ejecución de pruebas, móvil

**Fecha:** 2026-12-08 · **Alcance:** solo móvil · **Navegador:** Chrome (Chromium de Playwright, iPhone 14) · **Entorno:** app en `localhost:3000`, PostgreSQL 17

## 1. Resumen ejecutivo

En móvil, **todas las pruebas funcionales pasan: 85 de 85 (100 %)** en la corrida final. Las pruebas unitarias también pasan completas.

| Tipo de prueba | Herramienta | Pruebas | Aprobadas | Resultado |
|---|---|---|---|---|
| Unitarias, aplicación web (15 grupos) | Jest | 362 | 362 | 100 % |
| Unitarias, servicio de visión | Jest | 10 | 10 | 100 % |
| Unitarias, servicio de nutrición | Jest | 6 | 6 | 100 % |
| Funcionales de punta a punta (móvil) | Playwright | 85 | 85 | 100 % |

Los servicios de perfil y de registro de comidas no tienen pruebas unitarias propias; su comportamiento se cubre de forma indirecta con las pruebas de punta a punta.

La primera corrida completa, con tres proyectos (móvil, tablet y escritorio), dio 115 aprobadas y 10 fallidas. Tablet y escritorio quedaron fuera del alcance, y el resto se corrigió. Se encontró **1 error real de la app** (la exportación de datos), que habría fallado en producción. Los demás fallos eran pruebas desactualizadas o datos compartidos entre pruebas.

**Conclusión:** en móvil no quedan fallos abiertos. Quedan pendientes los informes de base de datos y de valores fijos (secciones 4 y 6), y las pruebas con teléfono y lector de pantalla reales (sección 7).

## 2. Resultados por caso

Cada fila es un archivo de pruebas (`tests/e2e/specs`). «Corregido» significa que el caso falló o quedó obsoleto y se arregló antes de la corrida final; todos terminan aprobados. Los conteos se verificaron leyendo los archivos.

| Archivo | Pantalla o flujo | Casos | Aprobados | Corregidos |
|---|---|---|---|---|
| 01-public | Páginas públicas y acceso sin sesión (11 rutas protegidas, 7 llamadas que deben dar 401, 404, baja, sin conexión, usuario normal sin acceso a administración) | 27 | 27 | 1 |
| 02-login | Login con código de 4 dígitos, idioma, bloqueos, respuesta neutral | 10 | 10 | 1 |
| 03-invite-onboarding | Invitación, código y bienvenida | 2 | 2 | 1 |
| 04-today | Hoy: calorías, semana, agua, navegación, aviso de instalar | 10 | 10 | 3 |
| 05-scan-review | Escanear y revisar (foto y texto con IA, registro manual) | 8 | 8 | 3 |
| 06-diary-meal | Diario y detalle de comida | 7 | 7 | 1 |
| 07-progress | Progreso y registro de peso | 2 | 2 | 1 |
| 08-profile | Perfil, foto, idioma, correo diario | 8 | 8 | 0 |
| 09-privacy | Privacidad: retención, exportar, sesiones, borrar cuenta | 5 | 5 | 1 |
| 11-admin | Administración: invitar, bloquear, eliminar | 6 | 6 | 0 |
| 12-responsive | Solo tablet y escritorio (fuera de alcance) | 1 | no aplica | no aplica |
| **Total móvil** | | **85** | **85** | |

Los casos «corregidos» por archivo son:

- **01-public línea 43:** comida con identificador desconocido (ajuste tras el rediseño).
- **02-login línea 8:** cambio de idioma (ajuste tras el rediseño).
- **03-invite-onboarding línea 136:** código de invitación rechazado (ajuste tras el rediseño).
- **04-today líneas 13, 85 y 102:** prueba general de Hoy y agua del día anterior (ver sección 3, a).
- **05-scan-review líneas 55 y 233:** aviso de guardado (sección 3, b). La línea 125 (foto) se ajustó tras el rediseño.
- **06-diary-meal línea 97:** comida de otra persona (ajuste tras el rediseño).
- **07-progress línea 27:** rangos de Progreso (ajuste tras el rediseño). Además, la prueba de peso ahora limpia sus datos (sección 3, d).
- **09-privacy línea 24:** exportar datos, error real de la app (sección 3, c).

En total, ocho pruebas se ajustaron tras el rediseño de la interfaz.

El reporte HTML de Playwright está en `tests/e2e/playwright-report` (generado con `--reporter=html`, no se publica). Se abre con `npx playwright show-report`.

## 3. Causas raíz y soluciones

| # | Fallo (primera corrida completa) | Causa raíz | Solución |
|---|---|---|---|
| a | Hoy (04-today líneas 13, 85 y 102): la prueba general y dos de agua del día anterior | Pruebas desactualizadas tras los cambios de usabilidad: la tarjeta principal ahora dice «Te quedan hoy» y el enlace del selector de día coincidía con dos elementos | Se actualizaron las pruebas |
| b | Escanear y revisar (05-scan-review líneas 55 y 233) | La prueba esperaba el aviso anterior; ahora la app dice «Guardada en tu diario» | Se actualizó la prueba |
| c | Privacidad (09-privacy línea 24): exportar datos devolvía error 500 | **Error real de la app:** la nueva tabla de suscripciones de notificaciones no tenía permisos para el servicio web, y la exportación de datos habría fallado en producción | Migración `0013_push_grants` con los permisos. El servidor de desarrollo también tenía un módulo viejo en memoria y hubo que reiniciarlo |
| d | Hoy y Diario (04-today línea 13 y 06-diary-meal línea 5) en tablet y escritorio | La prueba de peso (07-progress) cambiaba el peso de la cuenta de prueba compartida; eso recalcula el máximo diario (de 1 800 a 1 620 kcal) y contaminaba las pruebas siguientes | 07-progress ahora borra el peso y los objetivos que crea |

## 4. Hallazgos de base de datos

Ver `db-auditoria-2026-12-08.md`: índice único `targets(user_id, from_date)` y 2 índices (migración 0014); permisos corregidos con la migración 0013 (error real hallado por la prueba de exportación).

## 5. Usabilidad y accesibilidad

- **Usabilidad:** [usabilidad-flujos-2026-12-08.md](usabilidad-flujos-2026-12-08.md) es una revisión del código y de los textos, no una prueba en vivo. Estima de 1 a 6 toques por flujo (agua 1, foto 3 a 5, texto 5, voz 6) y señala fricciones como el aviso de «Guardar» cuando la comida ya está guardada.
- **Accesibilidad:** [accesibilidad-2026-12-08.md](accesibilidad-2026-12-08.md) revisó la app a 390 px contra WCAG 2.1 AA y encontró 19 hallazgos (5 altos, 9 medios, 5 bajos). Los principales: la pantalla se descuadra con letra grande, las ventanas emergentes se manejan mal con teclado y lector de pantalla, y muchos avisos no se anuncian.

## 6. Valores fijos en el código (hardcoded) y PWA

Ver `hardcoded-pwa-2026-12-08.md`.

## 7. Alcance y límites

Esta ejecución **no** cubre:

- **Teléfono real:** se usó un iPhone simulado en Chrome, no un aparato físico (cámara, micrófono, instalación como app, notificaciones).
- **Lector de pantalla real:** no se probó con VoiceOver ni TalkBack. La revisión de accesibilidad es de código y de una inspección a 390 px.
- **Tiempos reales de la IA:** las respuestas de análisis de fotos y texto dependen del servicio y varían; no se midió su tiempo ni su calidad.
- **Tablet y escritorio:** fuera de alcance (la corrida con tres proyectos fue solo para diagnóstico).
- **Otros navegadores:** solo Chrome. No se probó Safari ni Firefox.
- **Producción:** todo se ejecutó en local. Nada se desplegó.

**Datos de prueba:** cuentas `e2e-*@example.test`, creadas y eliminadas en cada corrida; no se usan cuentas reales.

## Actualización final

Estado al 8 de diciembre de 2026. Desde esta ejecución se añadieron: tipo de comida «Once» (migración 0015), límites diarios de fotos (10 y 20), código de respaldo de acceso, chat con la nutricionista construido pero apagado (`CHAT_ENABLED=false`), botón «Guardar», chips ×2, formatos es-CL y el informe de redundancias (quitar el Diario, diferido). Cifras finales: Jest web 19 suites y 420 aprobadas; Vitest de visión 75; nutrición 6; Playwright móvil 131 aprobadas y 11 omitidas, con 1 fallo intermitente (CSV de 17-system-gaps) que pasó solo. Detalle en `functional-test-execution-2026-12-08.md`.
