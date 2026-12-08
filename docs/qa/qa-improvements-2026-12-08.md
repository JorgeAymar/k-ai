# Mejoras de calidad (8 de diciembre de 2026)

**Estado:** producción se desplegó sin caída de servicio (azul/verde) el 8 de diciembre de 2026, con un segundo despliegue el mismo día (15:56 y 17:08, hora de Chile), migraciones 0011 a 0015 aplicadas y 4 usuarios (administración y 3 personas autorizadas). Las notificaciones push siguen sin configurar (faltan claves VAPID) y el chat con la nutricionista está construido pero apagado.

## 1. Resumen ejecutivo

| Área | Hallazgos | Corregido en local | Queda abierto |
|---|---|---|---|
| Seguridad (sin duplicados ni puntos que ya no aplican) | 44 | 22 | 19 por decidir, 3 aceptados |
| Usabilidad: flujos | 16 | 14 | 2 parciales |
| Usabilidad: consistencia y textos | 25 | 23 | 1 parcial, 1 no aplica |
| Accesibilidad | 19 | 19 | Probar con lector de pantalla y teléfono real |
| Diseño visual (referencias de Stitch y criterio propio) | 22 | Rediseño aplicado (ver sección 6) | Verificar en teléfono real |

**Lo que hay que saber**

1. **Producción ya tiene los dos despliegues del 8 de diciembre.** Los detalles de seguridad están en los informes privados (ver informes privados).
2. **Quedan dos riesgos altos sin resolver**, ambos sobre la robustez del acceso por correo. Requieren una decisión de producto.
3. **Hay que verificar una afirmación de la política de privacidad** sobre dónde se procesa la IA: debe coincidir con la configuración real de producción.
4. **La suite de punta a punta quedó en 131 aprobadas y 11 omitidas, con 1 fallo intermitente que pasó al ejecutarla sola.** Una corrida acotada posterior dio 37 aprobadas y 0 fallidas.

**Siguiente paso recomendado:** decidir los puntos de la sección 5, configurar las claves VAPID y probar con teléfono y lector de pantalla reales.

## 2. Seguridad

Se revisaron autenticación, permisos, validación de entradas, datos sensibles, cabeceras, dependencias y configuración. Las pruebas fueron locales; no se auditó el servidor de producción.

| Severidad | Total | Corregido en local | Por decidir | Aceptado |
|---|---|---|---|---|
| Crítica | 1 | 1 | 0 | 0 |
| Alta | 3 | 1 | 2 | 0 |
| Media | 10 | 5 | 5 | 0 |
| Baja | 30 | 15 | 12 | 3 |
| **Total** | **44** | **22** | **19** | **3** |

### Corregido en local (pendiente de despliegue)

| Severidad | Qué se corrigió |
|---|---|
| Crítica | Control de intentos del código de acceso |
| Alta | Un entorno de pruebas sin correo configurado ya no muestra datos de acceso |
| Media | Respuestas del acceso que no deben revelar si existe una cuenta; límite de análisis simultáneos; política de contenido (CSP); exclusión de archivos de prueba de la imagen y del servidor |
| Baja | Límites por IP, revocación de sesiones, protección de origen, validación de archivos y parámetros, registros sin datos personales, contenedores con menos permisos, exportación sin caché, cabeceras y configuración por variables de entorno |

Además, el acceso con contraseña se retiró: ahora se entra con código o enlace por correo.

### Abierto (descripción general)

| Severidad | Tema | Recomendación |
|---|---|---|
| Alta | Robustez del código de acceso como único factor | Reforzar el código y añadir un segundo factor para administración |
| Alta | Disponibilidad del acceso ante abuso de terceros | Revisar la política de bloqueo y definir cómo desbloquear. Resolver junto con el anterior |
| Media | Datos antiguos de contraseñas que ya no se usan | Borrarlos con una migración (irreversible) |
| Media | Uso de la IA sin cuota diaria | Definir la cuota |
| Media | Dependencias de desarrollo con avisos | Actualizar y no incluirlas en la imagen de producción |
| Media | Información de infraestructura e higiene del repositorio público | Revisar qué se publica y confirmar las restricciones de acceso |
| Media | Exposición del entorno de desarrollo | Limitarlo al propio equipo por defecto |
| Baja (12) | Sesiones, correos de acceso, validaciones internas, versiones fijas, permisos, seudonimización y copias locales | Planificar tras lo anterior |

Dependencias: `pnpm audit` informa 15 avisos (2 críticos y 13 moderados); 1 moderado alcanza a producción y no se encontró uso de la función afectada.

El repositorio es público: antes de subir este informe y los de seguridad, conviene revisar que no expongan detalles de lo que sigue abierto.

## 3. Usabilidad y accesibilidad

### Flujos (16 hallazgos: 5 altos, 8 medios, 3 bajos)

| Problema principal | Estado |
|---|---|
| El agua podía guardarse en el día equivocado mientras cargaba | Corregido |
| No se veía qué día se estaba mirando | Corregido |
| Registrar desde un día pasado guardaba en hoy | Corregido |
| Fecha y hora poco visibles | Corregido; falta confirmar en iPhone y Android |
| No se podían corregir los alimentos de una comida guardada | Corregido |
| Salir de Revisar con cambios sin guardar | Parcial: no cubre el gesto "atrás" del sistema |
| Confirmaciones tras guardar o eliminar | Parcial: falta "Deshacer" y volver a la pantalla de origen |

### Consistencia y textos (25: 6 altos, 12 medios, 7 bajos)

Se corrigieron los errores técnicos visibles, las acciones destructivas sin confirmación, los formularios sin explicación y la terminología en los tres idiomas. Queda parcial la unificación de algunas palabras en español.

### Accesibilidad (19: 5 altos, 9 medios, 5 bajos)

Referencia: puntos básicos de WCAG 2.1 AA. Los 19 están corregidos en local: texto al 200 %, diálogos y foco, avisos anunciados, contraste, estados seleccionados y tamaño táctil. No se repitió la herramienta automática (axe) ni se probó con VoiceOver o TalkBack. No es una certificación.

Las correcciones de flujos y textos se verificaron con tipos y pruebas unitarias; las pantallas con sesión no se revisaron entonces en el navegador. El rediseño posterior obliga a volver a revisar usabilidad y accesibilidad.

## 4. Validación de pantallas (Stitch)

**Alcance real:** Stitch no compara ni puntúa capturas. Se generaron pantallas de referencia (comida, Hoy, Progreso y login) y las diferencias se juzgaron a mano. El resto de pantallas se evaluó solo con criterio propio. Las referencias son bocetos, no especificaciones.

**22 discrepancias:** 8 altas, 9 medias, 5 bajas. **Todas eran recomendaciones al cerrar la revisión.**

| Prioridad | Qué cambiar |
|---|---|
| 1 | Elementos que se parten o descuadran (filas de comida, diario, administración) |
| 2 | Comida y Revisar: quitar el bloque vacío y poner primero calorías y alimentos |
| 3 | Hoy: un solo resumen principal y comidas antes que agua |
| 4 | Progreso: ejes y fechas en la gráfica; historial más compacto |
| 5 | Login y registro inicial más compactos |
| 6 | Escala común de letra, radios y espacios |

Perfil fue la pantalla más coherente. **Estado del rediseño: aplicado**; las capturas posteriores están en la sección 6.

## 5. Corregido frente a pendiente de decisión

**Corregido automáticamente (solo en local):** 22 hallazgos de seguridad, 19 de accesibilidad y 37 de usabilidad y consistencia.

**Pendiente de decisión**

| # | Decisión | Por qué importa |
|---|---|---|
| 1 | Nuevas fases de despliegue (los dos del 8 de diciembre ya se hicieron) | Detalles en los informes privados |
| 2 | Cómo reforzar el acceso por correo y su bloqueo | Dos riesgos altos |
| 3 | Confirmar el texto de privacidad sobre la IA y el bloqueo de cuenta; decidir si se sube la versión de la política (obliga a aceptarla de nuevo) | Cumplimiento y confianza |
| 4 | Borrar los datos antiguos de contraseñas | Reduce el impacto de una filtración |
| 5 | Cuota diaria de IA y duración de las sesiones | Coste y seguridad |
| 6 | Actualizaciones mayores de dependencias y versiones fijas de imágenes | Mantenimiento |
| 7 | Qué documentación publicar en el repositorio | El repositorio es público |

**Notas para el despliegue:** un entorno de QA necesita ahora correo configurado; revisar que el proxy o la red de entrega no choquen con la nueva política de contenido; verificar los cambios de contenedores en el servidor.

## 6. Evidencia

Capturas del entorno local con datos de demostración (la insignia "DEV" es del entorno local). "Antes" es el estado previo al rediseño del 8 de diciembre; ya incluye correcciones de usabilidad y accesibilidad.

| Pantalla | Antes | Después |
|---|---|---|
| Login | <img src="redesign/before/login.png" width="220" alt="Login antes"> | <img src="redesign/after/login.png" width="220" alt="Login después"> |
| Registro inicial | <img src="redesign/before/onboarding.png" width="220" alt="Registro inicial antes"> | <img src="redesign/after/onboarding.png" width="220" alt="Registro inicial después"> |
| Hoy | <img src="redesign/before/hoy.png" width="220" alt="Hoy antes"> | <img src="redesign/after/hoy.png" width="220" alt="Hoy después"> |
| Escanear | <img src="redesign/before/escanear.png" width="220" alt="Escanear antes"> | <img src="redesign/after/escanear.png" width="220" alt="Escanear después"> |
| Revisar | <img src="redesign/before/revisar.png" width="220" alt="Revisar antes"> | <img src="redesign/after/revisar.png" width="220" alt="Revisar después"> |
| Comida sin foto | <img src="redesign/before/comida-sin-foto.png" width="220" alt="Comida sin foto antes"> | <img src="redesign/after/comida-sin-foto.png" width="220" alt="Comida sin foto después"> |
| Comida con foto | <img src="redesign/before/comida-foto.png" width="220" alt="Comida con foto antes"> | <img src="redesign/after/comida-foto.png" width="220" alt="Comida con foto después"> |
| Diario | <img src="redesign/before/diario.png" width="220" alt="Diario antes"> | <img src="redesign/after/diario.png" width="220" alt="Diario después"> |
| Progreso | <img src="redesign/before/progreso.png" width="220" alt="Progreso antes"> | <img src="redesign/after/progreso.png" width="220" alt="Progreso después"> |
| Perfil | <img src="redesign/before/perfil.png" width="220" alt="Perfil antes"> | <img src="redesign/after/perfil.png" width="220" alt="Perfil después"> |

Archivos de evidencia (antes y después, en `docs/qa/redesign/before` y `docs/qa/redesign/after`): `login.png`, `onboarding.png`, `onboarding-paso.png`, `hoy.png`, `escanear.png`, `revisar.png`, `comida-sin-foto.png`, `comida-foto.png`, `diario.png`, `progreso.png`, `perfil.png`. Rutas: `redesign/before/<nombre>` y `redesign/after/<nombre>`.

Otra evidencia:

- Problemas de usabilidad tal como se encontraron: [`screens/usabilidad/`](screens/usabilidad/)
- Referencias de Stitch: [`../../design/stitch-2026-12-08/variantes/`](../../design/stitch-2026-12-08/variantes/)

## 7. Resultados de pruebas

### Código actual

| Prueba | Resultado |
|---|---|
| Revisión de tipos | no medido en esta actualización |
| Unitarias de la web (Jest) | 19 suites, 420 aprobadas |
| Envío de correos | no medido en esta actualización |
| Pruebas de los servicios | Visión (Vitest) 75 aprobadas; nutrición 6 aprobadas |
| Funcionales de punta a punta, móvil (Playwright) | 131 aprobadas y 11 omitidas, 1 fallo intermitente (CSV de 17-system-gaps) que pasó solo; corrida acotada de las especificaciones 02, 03, 11, 13, 17, 19 y 20: 37 aprobadas, 0 fallidas |
| Tablet y escritorio | no medido |
| Auditoría de usabilidad en vivo | axe 0 violaciones en 17 pantallas; 17 hallazgos (F1 a F17), con F12 y F15 pendientes y F6 por verificar |
| Base de datos | índice único `targets(user_id, from_date)` y 2 índices (migración 0014); permisos corregidos (0013); tipo «Once» (0015); columnas sin uso informadas, no eliminadas |
| Código muerto y redundancias | informes hechos; quitar el Diario recomendado y diferido |

Detalle completo, causas raíz y resumen por pantalla en `functional-test-execution-2026-12-08.md`. Entre los hallazgos: la exportación de datos habría fallado en producción por un permiso faltante (corregido con la migración 0013).

### Resultados anteriores (5 de diciembre, versión previa)

| Tipo | Pruebas | Aprobadas |
|---|---|---|
| Unitarias (lógica y seguridad del acceso) | 291 | 291 |
| Envío de correos (servidor local) | 19 | 19 |
| Funcionales de punta a punta, móvil | 91 | 91 |
| Tablet y escritorio | 40 | 40 |
| **Total** | **441** | **441 (100 %)** |

La conclusión de entonces ("lista para desplegar") **ya no vale**: después se encontraron los hallazgos de este informe y cambiaron el acceso y varias pantallas.

## Fuentes

En `docs/qa/`:

- Seguridad (informes privados, no publicados): `seguridad-auth-2026-12-08`, `seguridad-config-2026-12-08`, `seguridad-revision2-2026-12-08`, `auditoria-tecnica`
- Experiencia: `usabilidad-2026-12-08.md`, `consistencia-2026-12-08.md`, `accesibilidad-2026-12-08.md`, `diseno-stitch-2026-12-08.md`
- Ejecución funcional final: `functional-test-execution-2026-12-08.md`
- Pruebas anteriores: `test-execution-2026-12-05.md`, `informe-ejecutivo-qa.md`, `unit-tests-report.md`, `e2e-report.md`
