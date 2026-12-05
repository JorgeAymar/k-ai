# Documentación de K-AI

Documentación técnica y de usuario de K-AI, una PWA privada, solo por invitación y pensada primero para móviles, para registrar comidas y calorías.
El [README](../README.md) principal es la visión general del proyecto. Estas páginas profundizan más, y cada afirmación en ellas
se verificó contra el código. Cuando el código y la documentación no coincidan, manda el código. Por favor, abre un issue.

| Página | Contenido |
|---|---|
| [architecture.md](architecture.md) | Componentes, flujo de una petición, JWT interno, esquemas de Postgres por servicio y RLS, Redis, SeaweedFS, Ollama, cron |
| [api.md](api.md) | Todos los endpoints HTTP de los cuatro servicios, los route handlers de web y las principales server actions |
| [data-model.md](data-model.md) | Tablas por esquema, enums, políticas, historial de migraciones |
| [auth.md](auth.md) | Flujos de inicio de sesión (contraseña, código del primer inicio de sesión, solo código, enlace de invitación), sesiones, bloqueo, alta inicial del administrador, gestión de usuarios por el administrador |
| [meal-logging.md](meal-logging.md) | Flujo de registro por foto / texto / voz, estimación de IA como respaldo, guardado automático, revisión, retención de fotos, presupuestos |
| [i18n.md](i18n.md) | Idiomas, diccionarios, resolución del idioma, idioma de las respuestas de la IA |
| [emails.md](emails.md) | Correos de código de acceso, invitación, bienvenida y correo diario; la tarea cron; cancelación de suscripción |
| [privacy-security.md](privacy-security.md) | Aislamiento, secretos, registros (logs), exportación/eliminación de datos, limitaciones conocidas |
| [operations.md](operations.md) | Desarrollo local, variables de entorno, despliegue, logs, respaldos, solución de problemas |
| [user-guide-es.md](user-guide-es.md) | Guía para usuarios finales en español |

Otros archivos en esta carpeta: [CREDITS.md](CREDITS.md) (créditos de imágenes) y `screenshots/`.

## Convenciones

- Las rutas son relativas a la raíz del repositorio.
- Marcadores de posición: `$VPS_HOST`, `$SSH_PORT`, `$APP_URL`, `admin@example.com`. En esta documentación no aparecen hosts, direcciones ni secretos reales.
- "web" se refiere a la app Next.js en `apps/web`. "Servicios" se refiere a las cuatro apps Hono en `apps/*-svc`.
