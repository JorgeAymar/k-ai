# Activación del chat con nutricionista (2026-12-08)

Pasos para habilitar el chat en producción sin downtime con `scripts/deploy-bluegreen.sh`. No contiene secretos: los valores se generan en el servidor.

Esta primera versión sale **sin búsqueda web** (`WEB_SEARCH_ENABLED=false`, sin contenedor SearXNG; queda para después, ver `docs/despliegue-searxng.md`).

**No ejecutar `scripts/prod-setup.sh` con el stack en marcha**: recrearía el stack histórico.

## 0. Antes de empezar
- Resultados de `docs/qa/chat-evaluacion-2026-12-08.md` revisados y aceptables (si el archivo existe).
- Código nuevo copiado a `/opt/k-ai` sin sobrescribir `.env*`, `infra/keys`, `infra/s3` ni los archivos de estado (`.active-color`, `.image-tag*`).
- Aviso a los usuarios: `CONSENT_VERSION` pasa a 1.5 y **todos deberán volver a aceptar** el consentimiento al abrir la app.

## 1. Secuencia de comandos (en el servidor, como root)
```bash
cd /opt/k-ai
scripts/deploy-bluegreen.sh status      # sin switch pendiente
scripts/enable-chat.sh                  # respalda los env (600) y activa el chat
scripts/deploy-bluegreen.sh check
scripts/deploy-bluegreen.sh backup      # obligatorio: la 0016 solo se revierte con este respaldo
scripts/deploy-bluegreen.sh migrate     # construye la imagen y aplica las migraciones
scripts/deploy-bluegreen.sh up
scripts/deploy-bluegreen.sh verify
scripts/deploy-bluegreen.sh switch
# observar 30 minutos y hacer las pruebas de la sección 3
scripts/deploy-bluegreen.sh finalize
```
Si un paso falla, no seguir con el siguiente.

`enable-chat.sh` escribe `CHAT_ENABLED=true` (web y vision-svc), `CHAT_MODEL=gemma4:31b-cloud` y `WEB_SEARCH_ENABLED=false` (vision-svc), y en web el historial (`true`, 180 días, 100 conversaciones) y los límites (10 usuario / 20 admin), respetando los valores que ya estén en `.env`. Exige `ALLOW_CLOUD_MODELS=true`. Los compose no necesitan cambios: cada color carga `.env.prod.web` y `.env.prod.svc` completos.

## 2. Migraciones (con la versión actual sirviendo)
- `0016_clear_password_data`: no cambia el esquema, pero **borra datos** (`password_hash`, `password_updated_at`, `must_change_password`, `failed_logins` en las filas afectadas). Es segura solo si la versión en producción ya no ofrece login por contraseña.
- `0017_login_failures`: tabla e índices nuevos, con GRANT a `svc_auth`.
- `0018_chat_history`: tablas `auth.chat_conversations` y `auth.chat_messages`, con GRANT a `svc_auth` y borrado en cascada al eliminar un usuario.

## 3. Verificación
- Con sesión, `/chat` responde y contesta una pregunta de prueba (sin fuentes web en esta versión).
- El historial guarda la conversación y se puede borrar.
- Al pasar el tope diario aparece el mensaje de límite.
- `SELECT count(*) FROM auth.users WHERE password_hash IS NOT NULL;` da 0.
- `docker logs k-ai-<color>-vision-svc` sin errores.

## 4. Rollback
- **Antes de `finalize`**: `scripts/deploy-bluegreen.sh rollback`. Vuelve a la versión anterior, sin chat. Quien ya aceptó la 1.5 podría tener que aceptar de nuevo la versión anterior. Luego, si no se va a reintentar, `scripts/enable-chat.sh disable`.
- **Después de `finalize`** (apagar solo el chat, misma imagen, sin cortes):
```bash
cd /opt/k-ai
scripts/enable-chat.sh disable
scripts/deploy-bluegreen.sh up
scripts/deploy-bluegreen.sh verify
scripts/deploy-bluegreen.sh switch
scripts/deploy-bluegreen.sh finalize    # tras al menos 5 minutos
```
- Las migraciones no se revierten; los datos de contraseña solo se recuperan desde el respaldo.

- El asistente usa `@anthropic-ai/sdk` contra `/v1/messages` del Ollama existente (nada va a Anthropic). Vision-svc y web deben desplegarse juntos: web ejecuta las lecturas de registros que vision-svc le pide.
