# Ejecución de pruebas funcionales: estado final del 8 de diciembre de 2026

**Alcance:** pruebas funcionales de punta a punta en el proyecto móvil (Chrome, perfil iPhone 14), más pruebas unitarias y los informes de auditoría del día. **Estado del informe:** final, con las cifras del 8 de diciembre de 2026.

## 1. Resumen ejecutivo

| Tipo de prueba | Herramienta | Resultado |
|---|---|---|
| Unitarias, aplicación web | Jest | 19 suites, 420 aprobadas |
| Unitarias, servicio de visión | Vitest | 75 aprobadas |
| Unitarias, servicio de nutrición | Jest | 6 aprobadas |
| Funcionales de punta a punta, móvil | Playwright | Corridas completas: 131 aprobadas y 11 omitidas (el chat se omite salvo con `E2E_CHAT=1` y la auditoría de usabilidad salvo con `E2E_USABILITY_AUDIT=1`), con 1 fallo intermitente (prueba de CSV de 17-system-gaps) que pasó al ejecutarla sola. Tras los cambios de login y del código de respaldo, una corrida acotada de las especificaciones 02, 03, 11, 13, 17, 19 y 20 dio 37 aprobadas y 0 fallidas |

**Producción:** se hicieron dos despliegues sin caída de servicio (azul/verde) el 8 de diciembre de 2026 (el primero a las 15:56 y el segundo a las 17:08, hora de Chile). Se aplicaron las migraciones 0011 a 0015 y hay 4 usuarios (administración más 3 personas autorizadas). Las notificaciones push siguen sin configurar (faltan las claves VAPID) y el chat con la nutricionista está construido pero apagado (`CHAT_ENABLED=false`).

**Hallazgo más importante:** una tabla nueva sin permisos (`auth.push_subscriptions`) habría roto la exportación de datos en producción. Se corrigió con la migración 0013 antes de que ocurriera. El resto de fallos eran pruebas desactualizadas o problemas de la propia prueba, no de la app.

## 2. Resultados por caso de prueba (proyecto móvil)

Cada fila es un archivo de `tests/e2e/specs`. Los casos se contaron leyendo los archivos (son los casos declarados; el proyecto móvil excluye los marcados `@responsive`, por eso la suma estática no coincide con el total ejecutado). Estados: **Pasa** (sin cambios), **Corregido** (falló o quedó obsoleto hoy y se arregló), **Falla** (abierto). El detalle por caso de la corrida final no se midió archivo por archivo; solo se registran los totales de la sección 1. Las especificaciones 18 a 20 se añadieron después y no figuran en la tabla; el conteo por archivo no se volvió a medir.

| Archivo | Pantalla o flujo | Casos | Estado |
|---|---|---|---|
| 01-public | Páginas públicas y rutas protegidas | 12 | Pasa / corregido (selector) |
| 02-login | Acceso por código y enlace | 11 | Corregido (pruebas desactualizadas tras el rediseño) |
| 03-authorized-onboarding | Personas autorizadas y bienvenida | 4 | Corregido (semilla) |
| 04-today | Hoy | 14 | Corregido (formato es-CL, textos) |
| 05-scan-review | Escanear y Revisar | 13 | Corregido (carrera de hidratación al rellenar) |
| 06-diary-meal | Diario y detalle de comida | 8 | Corregido (trabajos sin id) |
| 07-progress | Progreso | 5 | Corregido (formato es-CL) |
| 08-profile | Perfil | 9 | Corregido (aislamiento tras recalcular metas) |
| 09-privacy | Privacidad y exportación | 6 | Corregido (permiso de base de datos, migración 0013) |
| 11-admin | Administración | 7 | Pasa / corregido (selector) |
| 12-responsive | Tablet y escritorio (`@responsive`) | 2 | Fuera del proyecto móvil |
| 13-field-validation-access | Validación de campos: acceso | 12 | Pasa |
| 14-field-validation-onboarding-profile | Validación: bienvenida y perfil | 13 | Corregido (formato, hidratación) |
| 15-daily-photo-limit | Límite diario de fotos | 3 | Pasa |
| 15-field-validation-log | Validación: registro de comidas | 11 | Corregido (hidratación) |
| 16-scan-tabs-description-note | Pestañas, descripción y nota de Escanear | 15 | Corregido (pruebas desactualizadas) |
| 17-system-gaps | Brechas del sistema | 11 | Corregido (trabajos sin id) |
| 98-usability-audit | Auditoría de usabilidad en vivo | 4 | Corregido (selector del detalle de comida) |
| **Total declarado** | | **160** | Total ejecutado en móvil: ver sección 1 |

## 3. Causas raíz y soluciones aplicadas

| # | Causa raíz | Tipo | Solución |
|---|---|---|---|
| 1 | Pruebas desactualizadas tras el rediseño y los cambios de usabilidad (textos, orden, controles que ya no existen). | Prueba | Se actualizaron a la interfaz actual. |
| 2 | Selectores ambiguos (strict mode): el anunciador de rutas de Next.js repite el texto del título y el selector encontraba dos elementos. | Prueba | Selectores acotados a la región principal. |
| 3 | Carrera de hidratación: la prueba rellenaba un campo antes de que React se hidratara y el valor se perdía. | Prueba | Esperar a que la página esté hidratada y verificar el valor tras rellenar. |
| 4 | Trabajos de visión sembrados sin `id`. | Datos de prueba | Las semillas generan el `id`. |
| 5 | **Falta de `GRANT` sobre `auth.push_subscriptions`: la exportación de datos habría fallado en producción.** | **Error real de la app** | Migración 0013. |
| 6 | Fuga de aislamiento: la prueba de peso recalculaba las metas y contaminaba otras pruebas. | Prueba | La prueba restaura el estado y no depende de metas compartidas. |
| 7 | Formato numérico es-CL: las pruebas esperaban separadores en inglés. | Prueba | Aserciones con formato es-CL; los casos se repararon. |
| 8 | Archivos de servidor antiguos en la compilación del VPS (versión vieja servida). | Despliegue | Compilación limpia antes de arrancar. |
| 9 | Carrera de verificación en el script azul/verde: se comprobaba el nuevo color antes de que estuviera listo. | Despliegue | Reintentos con espera antes de dar por bueno el color. |

## 4. Hallazgos de base de datos

Fuentes: `db-auditoria-2026-12-08.md` y `db-campos-sin-uso-2026-12-08.md`. Auditoría de solo lectura del código y las migraciones.

- **Corregidos (migración 0014):** metas sin unicidad por usuario y fecha (ahora índice único y escritura con upsert); índices nuevos para la purga de sesiones y de códigos de acceso.
- **Revisado y correcto:** índices de acceso, políticas de seguridad por fila en todas las tablas de usuario, consultas sin N+1.
- **Migración 0015:** agrega el tipo de comida «Once».
- **Campos y tablas sin uso (informados, no eliminados):** columnas del antiguo acceso con contraseña, bloqueo antiguo, tabla de invitaciones históricas y algunos campos de solo escritura. Eliminar requiere una migración irreversible y una decisión.

## 5. Código muerto

Fuente: `codigo-muerto-2026-12-08.md`. Auditoría de solo lectura, sin borrar nada. Resultado: ningún componente, endpoint ni acción sin uso; unos 25 exports sin uso externo (la mayoría solo necesita dejar de exportarse), 2 claves de idioma sin referencias, 2 dependencias dudosas y código heredado del acceso con contraseña que se conserva por datos históricos. Cada candidato debe confirmarse antes de borrar.

## 6. Valores fijos corregidos

Fuente: `hardcoded-pwa-2026-12-08.md`. Corregido: modelo por defecto del banco de pruebas, ícono de inicio en iOS, horas fijas de notificaciones en los textos, configuración de modelos centralizada, verificación previa de contraseñas en el script de producción y versión del service worker. Los nombres de variables de entorno se unificaron con alternativas heredadas de respaldo.

## 7. Usabilidad en vivo

Fuente: `usabilidad-fase3-2026-12-08.md` y capturas y salidas en `usabilidad-live/` (17 pantallas a 390 px, axe, objetivos táctiles, teclado, zoom, flujos, consola).

- 17 hallazgos (F1 a F17): 3 altos, 8 medios, 6 bajos. Quedan pendientes F12 y F15 y F6 por verificar.
- axe: 0 violaciones en las 17 pantallas. Consola sin errores. Foco visible en todo lo medido.
- Corregidos: edición de gramos (era un selector de la auditoría), reflow de bienvenida a 320 px, casillas de 24 px, texto truncado, palabra cortada, historial de peso, color de macros, enlace de privacidad.
- Pendientes: F12 y F15, y verificar F6. El formato es-CL en pantallas ya se aplicó. La auditoría de zoom y la de tabulación deben repetirse con teléfono y lector de pantalla reales.

## 8. Resumen por pantalla: problemas encontrados, corregidos y pendientes

| Pantalla | Problemas encontrados | Corregidos | Pendientes |
|---|---|---|---|
| Login | Pruebas desactualizadas; selectores ambiguos | Pruebas actualizadas | Ninguno conocido |
| Bienvenida | Sin reflow a 320 px; carrera de hidratación; semilla sin id | Reflow; esperas de hidratación | Ninguno conocido |
| Hoy | Formato numérico en inglés; mensajes duplicados | Aserciones y formato es-CL; chips ×2 | Ninguno conocido |
| Escanear | Etiquetas de poco contraste en modo oscuro; carrera al rellenar | Esperas de hidratación | Jerarquía en modo oscuro (F12/F15 pendientes) |
| Revisar | Formato numérico; fricción del flujo | Pruebas actualizadas | Fricción del flujo (por verificar F6) |
| Detalle de comida | Selector de auditoría de gramos | Selector corregido | Verificar en zoom |
| Diario | Trabajos sin id en datos de prueba | Semillas | Ninguno conocido |
| Progreso | Formato numérico; historial desalineado; gráfico con pocos datos | Historial, color de macros | Estado vacío del gráfico (F12/F15 por cerrar) |
| Perfil | Texto truncado a 200 %; fuga de metas entre pruebas; metas sin unicidad | Salto de línea; aislamiento; índice único (0014) | Ninguno conocido |
| Privacidad | Exportación sin permiso en `auth.push_subscriptions` | Migración 0013; enlace de 44 px | Ninguno conocido |
| Administración | Selectores y texto truncado | Selectores, saltos de línea | Ninguno conocido |
| Transversal | Archivos viejos en el VPS; carrera del script azul/verde | Compilación limpia; reintentos | Pruebas con dispositivos reales; claves VAPID |

## 9. Estado final y pendientes

Se añadieron también los límites diarios de fotos (10 y 20), el código de respaldo de acceso y solo reciben correos de la app las personas con sesión iniciada (correo diario personalizado con IA).

1. Configurar las claves VAPID para activar las notificaciones push.
2. Decidir si se activa el chat con la nutricionista y si se quita el Diario (recomendado en el informe de redundancias, diferido).
3. Pruebas con teléfono y lector de pantalla reales.
4. Decisiones sobre eliminar campos sin uso y código muerto (informados, no eliminados).
