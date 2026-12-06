# Informe de ejecución de pruebas

**Fecha:** 2026-12-05 · **Entorno:** desarrollo local (`APP_ENV=dev`), Chromium (Playwright) · **Versión:** commit posterior a `2d2e4d7`

## 1. Resumen ejecutivo

K-AI pasó todas las pruebas funcionales: **441 pruebas automáticas, 441 aprobadas (100 %)**.

| Tipo de prueba | Herramienta | Pruebas | Aprobadas | Resultado |
|---|---|---|---|---|
| Unitarias (lógica de negocio y seguridad del login) | Jest | 291 | 291 | 100 % |
| Envío de correos (SMTP real local) | Jest + smtp-server | 19 | 19 | 100 % |
| Funcionales de punta a punta (móvil) | Playwright · Chromium · iPhone 14 | 91 | 91 | 100 % |
| Responsive (tablet y escritorio) | Playwright · iPad · 1440×900 | 40 | 40 | 100 % |
| **Total** | | **441** | **441** | **100 %** |

Además:

- **Correo en producción verificado:** conexión y autenticación con el servidor de correo (puerto 587) correctas y un correo de prueba aceptado por el servidor (`250 Ok: queued`).
- **Revisión de tipos (TypeScript)** sin errores en los 7 paquetes.
- **Consola del navegador** vigilada en cada prueba: ningún error no controlado.

Durante la ejecución se encontraron y corrigieron **20 fallos reales de la app**, **4 riesgos de seguridad** (H-01 a H-04) y **1 brecha de rendimiento** en la base de datos. Todos se corrigieron en su causa raíz, sin debilitar validaciones.

**Conclusión:** la app está lista para desplegarse. Queda 1 observación menor de bajo riesgo (sección 8).

## 2. Alcance

- **Pantallas:** login (contraseña y código), invitación, bienvenida (onboarding), consentimiento, Hoy, escanear, revisar, diario, detalle de comida, progreso, perfil, foto de perfil, privacidad y datos, crear contraseña, administración, baja del correo diario, sin conexión y 404.
- **Por pantalla:** cada menú, campo y botón; validaciones; mensajes de error; idioma (es/en/pt); accesos sin sesión.
- **Servicios:** análisis de foto y de texto con la IA real (Ollama), registro automático de comidas, estimación de calorías, correos.
- **Base de datos:** índices, claves foráneas, consultas N+1, limpieza de datos vencidos.
- **Usabilidad:** áreas táctiles, zoom, textos fijos y diseño en móvil, tablet y escritorio.

**Datos de prueba:** cuentas `e2e-*@example.test` creadas y eliminadas en cada corrida; la cuenta real del administrador nunca se usa. Contraseñas y códigos se generan al momento (sin valores fijos).

## 3. Resultados por módulo (E2E)

| Módulo | Pruebas | Resultado |
|---|---|---|
| 01 Páginas públicas y control de acceso | 27 | APROBADAS |
| 02 Login (contraseña, código de 4 dígitos, bloqueos) | 16 | APROBADAS |
| 03 Invitación → código → bienvenida | 2 | APROBADAS (1 corrección) |
| 04 Hoy | 8 | APROBADAS |
| 05 Escanear y revisar (foto y texto con IA real) | 8 | APROBADAS (1 corrección) |
| 06 Diario y detalle de comida | 7 | APROBADAS |
| 07 Progreso | 2 | APROBADAS |
| 08 Perfil y foto de perfil | 8 | APROBADAS |
| 09 Privacidad y datos (exportar, borrar) | 5 | APROBADAS |
| 10 Crear contraseña | 2 | APROBADAS |
| 11 Administración (invitar, bloquear, eliminar) | 6 | APROBADAS (1 corrección) |
| 12 Responsive (10 pantallas × tablet y escritorio) | 40 | APROBADAS |

Detalle caso por caso: [e2e-report.md](e2e-report.md). Reporte HTML de Playwright: `tests/e2e/report/index.html` (local, no se publica porque contiene trazas de las cuentas de prueba).

## 4. Fallos encontrados y corregidos

| # | Fallo | Causa raíz | Corrección |
|---|---|---|---|
| 1 | Campos numéricos de la bienvenida mostraban «NaN» y no aceptaban decimales con coma | El campo se ataba a `Number(texto)` | Se guarda el texto y se aceptan solo dígitos y `.`/`,` |
| 2 | Invitar con un correo inválido daba error 500 | La validación lanzaba una excepción en el servidor | Devuelve «Revisa el correo.» |
| 3 | Error de fecha duplicado en revisar | Se copiaba el error del campo al error general | Solo se muestra bajo el campo |
| 4 | Comparación de códigos fallaba con caracteres como «ñ» | Comparaba largo de texto y no de bytes | Compara bytes |
| 5 | Textos traducidos podían mostrar código interno | `k in vars` incluía propiedades heredadas | Solo propiedades propias |
| 6 | Retención de fotos de 30 días no se aplicaba | No había tarea programada | Tarea cada 6 h que borra fotos vencidas |
| 7 | El presupuesto semanal contaba dos veces la comida recién registrada | La comida ya estaba guardada automáticamente | Se excluye la comida en revisión |
| 8 | Textos de privacidad decían «en tu servidor» | Texto antiguo; la IA usa la nube | Textos actualizados (política v1.3) |
| 9 | Fotos de análisis fallidos quedaban guardadas | No se borraban al fallar | Se borran |
| 10 | El login por código ignoraba el bloqueo de la cuenta | Faltaba la comprobación | Respeta `locked_until` |
| 11 | Pantalla «La app se actualizó» ante cualquier error | Manejo de errores genérico | Solo para versiones antiguas; otro error muestra «Reintentar» |
| 12 | `verify.sh` llamaba a un endpoint inexistente | Script desactualizado | Usa `/v1/profile` |
| 13 | No se podía ampliar la pantalla con los dedos | `maximumScale: 1` | Eliminado |
| 14 | Botones de volver y cerrar de 40 px | Tamaño fijo | 44 px (mínimo recomendado) |
| 15 | Aviso «Instala K-AI» tapaba «Guardar cambios» en iPhone | Se mostraba en todas las pantallas | Oculto en escanear y revisar |
| 16 | Estadísticas aceptaban rangos sin límite | Sin validación | Máximo 366 días |
| 17 | IP del cliente leída de forma distinta en cada lugar | Código repetido; una variante aceptaba una cabecera falsificable | Función única `clientIp()` |
| 18 | El nombre de la app al instalarla estaba solo en español | Texto fijo en el manifiesto | Sale del diccionario según el idioma de la persona |
| 19 | Un enlace de acceso servía aunque la cuenta se bloqueara después | No se revisaba el bloqueo al usar el enlace | Se revisa al canjearlo |
| 20 | Tras 10 contraseñas incorrectas, el mensaje revelaba que la cuenta existía | Mensaje distinto para cuentas bloqueadas | Mismo mensaje genérico; el bloqueo sigue activo |

## 5. Seguridad

| Id | Riesgo | Corrección |
|---|---|---|
| H-01 | Adivinar el código de 4 dígitos por fuerza bruta | 10 códigos incorrectos en 24 h bloquean la cuenta 60 min e invalidan los códigos abiertos |
| H-02 | Los límites de envío se perdían al reiniciar | Se guardan en la base de datos (5 códigos cada 15 min por correo) |
| H-03 | El login revelaba si un correo tenía cuenta | Respuesta neutra para correos desconocidos, bloqueados o limitados |
| H-04 | Guardar o descartar podía fallar sin avisar | Solo se recrea la comida si no existe (404); otros errores se muestran |

Verificado también: Cloudflare → nginx entrega la IP real del cliente (rangos de Cloudflare configurados), y no se publican secretos en el repositorio.

## 6. Base de datos

- **Índices:** completos en comidas, ítems, agua, peso, metas, trabajos, sesiones, auditoría e invitaciones. Faltaba uno en `login_tokens`; se agregó `(email, created_at)` (migración `0010`) y `EXPLAIN` confirma su uso.
- **Claves foráneas y RLS:** correctas; cada servicio solo ve los datos de su usuario.
- **N+1:** no se encontraron.
- **Limpieza:** sesiones vencidas y códigos de más de 2 días ahora se borran solos.

Detalle: [db-usability-report.md](db-usability-report.md).

## 7. Usabilidad y responsive

- Móvil (390×844): ancho completo, sin desbordes.
- Tablet (820×1180) y escritorio (1440×900): la app se muestra centrada en un marco de teléfono de 430 px, como está diseñado.
- Textos «kcal» y «g» y el color del tema dejaron de estar fijos en el código.
- 20 capturas en `docs/qa/screens/`.

## 8. Observaciones abiertas (bajo riesgo)

Las tres observaciones de la primera ronda quedaron **cerradas**: el nombre de la app al instalarla sale en el idioma de la persona; un enlace de acceso ya no sirve si la cuenta se bloquea; y tras 10 contraseñas incorrectas el mensaje es el mismo exista o no la cuenta.

Queda una:

1. Al ingresar un código de acceso incorrecto, la respuesta es distinta si el correo tiene un código pendiente o no, lo que podría revelar que la cuenta existe. Riesgo bajo: requiere probar correos uno a uno y está limitado por los bloqueos por IP y por correo.

Al terminar, las pruebas borran las cuentas de prueba y también sus fotos y avatares del almacenamiento.

## 9. Cómo repetir las pruebas

```bash
# Unitarias y correos
cd apps/web && npx jest -c jest.config.mjs
# E2E (con pnpm dev corriendo)
cd tests/e2e && npm install && npx playwright test --reporter=html && npx playwright show-report report
```

## 10. Documentos relacionados

- [plan-qa.md](plan-qa.md): plan de QA.
- [unit-tests-report.md](unit-tests-report.md): pruebas unitarias y de correo.
- [e2e-report.md](e2e-report.md): pruebas funcionales y responsive.
- [db-usability-report.md](db-usability-report.md): base de datos, seguridad y usabilidad.
