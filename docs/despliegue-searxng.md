# Despliegue de SearXNG (búsqueda web del asistente)

Estado: preparado, apagado por defecto. No desplegar hasta que la construcción esté terminada.

## Qué es
Proveedor de búsqueda por defecto de `vision-svc` (`apps/vision-svc/src/websearch.ts`). Si `SEARXNG_BASE_URL` está vacío se usa el respaldo: API web_search de Ollama (`POST https://ollama.com/api/web_search`, `Authorization: Bearer OLLAMA_API_KEY`, cuerpo `{query, max_results}` con máximo 10, respuesta `{results:[{title,url,content}]}`).

## Activación sin downtime
1. En el servidor, define `SEARXNG_SECRET` (valor aleatorio largo, `openssl rand -hex 32`) en el `.env` del compose.
2. Levanta solo el servicio nuevo (no toca el resto): `docker compose --profile search up -d searxng`.
3. Espera a que esté `healthy`: `docker compose ps searxng`.
4. Verifica (ver abajo) antes de conectarlo.
5. En `vision-svc` agrega `SEARXNG_BASE_URL=http://searxng:8080` y `WEB_SEARCH_ENABLED=true`, y recrea solo ese servicio: `docker compose up -d --no-deps vision-svc`.
   Mientras tanto la búsqueda estaba apagada, así que no hay corte para los usuarios.

Red: SearXNG está en `internal` (para que vision-svc lo alcance) y en `edge` (necesita salida a internet para consultar buscadores, porque `internal` no tiene egress). No publica puertos.

Límites (variables de `vision-svc`): `WEB_SEARCH_MAX_PER_DAY` (10 por usuario), `WEB_SEARCH_MAX_PER_DAY_ADMIN` (30), `WEB_SEARCH_TIMEOUT_MS` (8000).

## Recursos
`mem_limit: 512m`; uso típico bajo, sin base de datos (limiter apagado, no requiere Valkey). Imagen fijada por versión y digest (`2026.12.6-410179429`); para actualizar, cambiar tag y digest a propósito.

## Seguridad
- Sin puertos publicados; solo accesible desde la red docker.
- `search.formats` incluye `json` (sin eso la API devuelve 403). `limiter: false` es correcto porque es una instancia privada sin tráfico público; si algún día se expone, hay que activar limiter y Valkey.
- `SEARXNG_SECRET` viene del entorno y reemplaza el placeholder de `settings.yml`; no commitear el valor real.
- Solo sale la consulta ya sanitizada (sin correos, teléfonos ni enlaces); nunca se descargan páginas.
- Riesgo operativo: los buscadores pueden bloquear la IP del servidor (CAPTCHA/403); `settings.yml` define timeouts y baneos cortos. El respaldo Ollama cubre ese caso si se configura la clave.

## Cómo comprobar
Desde un contenedor de la red interna (por ejemplo vision-svc):
`wget -qO- 'http://searxng:8080/search?q=palta+kcal&format=json' | head -c 400`
Debe devolver JSON con `results`. Un 403 indica que falta `json` en `formats`. En la app, hacer una pregunta nutricional de un alimento sin datos propios y revisar las fuentes citadas.

## Rollback
1. Quitar `SEARXNG_BASE_URL` (o poner `WEB_SEARCH_ENABLED=false`) y `docker compose up -d --no-deps vision-svc`.
2. Detener SearXNG: `docker compose --profile search stop searxng` (`rm` si se desea).
No hay datos que migrar.
