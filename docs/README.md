# Documentación de K-AI

Documentación técnica y de usuario de K-AI, una PWA privada, solo para personas autorizadas y pensada primero para móviles, para registrar comidas y calorías.
El [README](../README.md) principal es la visión general del proyecto. Estas páginas profundizan más, y cada afirmación en ellas
se verificó contra el código. Cuando el código y la documentación no coincidan, manda el código. Por favor, abre un issue.

| Página | Contenido |
|---|---|
| [architecture.md](architecture.md) | Componentes, flujo de una petición (proxy, CSP con nonce, CSRF), JWT interno, esquemas de Postgres por servicio y RLS, Redis, SeaweedFS, Ollama (con `parseModelJson`), cron (correo diario y retención de fotos) |
| [api.md](api.md) | Todos los endpoints HTTP de los cuatro servicios, los route handlers de web y las principales server actions |
| [data-model.md](data-model.md) | Tablas por esquema, enums, políticas, historial de migraciones |
| [auth.md](auth.md) | Flujos de inicio de sesión sin contraseñas (código de 4 dígitos o enlace por correo; 15 min, un solo uso, sesiones de 30 días), sesiones, zona horaria, bloqueo, alta inicial del administrador, gestión de usuarios por el administrador |
| [meal-logging.md](meal-logging.md) | Flujo de registro por pestañas Foto / Texto / Audio, nota opcional del plato, botón + por tipo de comida, estimación de IA como respaldo, guardado automático, revisión, edición de alimentos de una comida guardada, retención de fotos, presupuestos |
| [i18n.md](i18n.md) | Idiomas, diccionarios, resolución del idioma, idioma de las respuestas de la IA |
| [emails.md](emails.md) | Correos de código de acceso, aviso de acceso, bienvenida y correo diario; la tarea cron; cancelación de suscripción |
| [privacy-security.md](privacy-security.md) | Aislamiento, cabeceras y CSP, `APP_ENV`, secretos, registros (logs), exportación/eliminación de datos, limitaciones conocidas |
| [traceability.md](traceability.md) | Registro de actividad, id de correlación, cómo seguir una petición, retención |
| [operations.md](operations.md) | Desarrollo local, variables de entorno, despliegue, logs, respaldos, solución de problemas |
| [user-guide-es.md](user-guide-es.md) | Guía para usuarios finales en español |

Otros archivos en esta carpeta: [CREDITS.md](CREDITS.md) (créditos de imágenes) y `screenshots/`.

## Convenciones

- Las rutas son relativas a la raíz del repositorio.
- Marcadores de posición: `$VPS_HOST`, `$SSH_PORT`, `$APP_URL`, `admin@example.com`. En esta documentación no aparecen hosts, direcciones ni secretos reales.
- "web" se refiere a la app Next.js en `apps/web`. "Servicios" se refiere a las cuatro apps Hono en `apps/*-svc`.
