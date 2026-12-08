# Despliegue blue/green sin caída

Script: `scripts/deploy-bluegreen.sh` (ejecutar como root en `/opt/k-ai`). Override: `infra/docker-compose.bluegreen.yml`.

## Cómo funciona

- **blue** = el stack histórico (proyecto `k-ai`, web en `127.0.0.1:3311`). **green** = proyecto `k-ai-green` (web en `127.0.0.1:3312`). Al volver a blue se usa el proyecto `k-ai-blue` (contenedores `k-ai-blue-*`, servicios `web-blue`...), nunca los servicios legacy `web`, `profile-svc`... El blue legacy (contenedores `k-ai-web-1`...) se reconoce mientras exista `k-ai-web-1` y no exista `k-ai-blue-web`; `finalize` lo detiene con el proyecto `k-ai`. Un contenedor detenido no retiene el puerto 3311, así que `k-ai-blue-*` arranca sin conflicto de nombres (los legacy se llaman distinto) ni de puerto; `up` aborta si 3311/3312 lo ocupa otro proceso.
- Postgres, Redis y S3 son **compartidos** (proyecto `k-ai`, red `k-ai_internal`, volúmenes `k-ai_pg_data`, `k-ai_redis_data`, `k-ai_s3_data`). El script nunca los detiene, recrea ni elimina.
- Cada color tiene servicios con nombre propio (`web-green`, `profile-svc-green`, ...), así el DNS interno nunca reparte tráfico entre colores. La web del color nuevo recibe `SVC_*_URL` hacia sus propios servicios.
- El color activo se guarda en `/opt/k-ai/.active-color` (por defecto `blue`). La imagen nueva en `/opt/k-ai/.image-tag` (el tag anterior se conserva en `.image-tag.prev`). El instante del `switch` en `.switch-time`.
- Solo UN cron activo: el del color con tráfico. El cron nuevo arranca en `finalize`.
- nginx: solo se cambia el puerto de la línea `proxy_pass` de `/etc/nginx/sites-available/k-ai.labshub.cc` (con copia de respaldo en `/root/k-ai-backups/nginx/`). `reload` conserva las conexiones en curso.

## Compatibilidad de migraciones (0011–0014)

Son aditivas: el código viejo sigue funcionando durante la ventana blue/green. La 0014 solo borra filas duplicadas `(user_id, from_date)` de `profile.targets`; `check` imprime cuántas son (consulta de solo lectura). Ese borrado no se revierte con rollback de nginx: por eso existe el respaldo previo (`backup`). Una migración destructiva futura (borrar/renombrar columnas) NO es apta para este flujo sin dividirla en dos despliegues.

## Runbook

1. `scripts/deploy-bluegreen.sh all` (equivale a `check` → `backup` → `migrate` → `up` → `verify` → `switch`). También puedes ejecutar cada paso por separado.
2. Observa 30 minutos: `docker logs -f k-ai-green-web`, errores 5xx en los logs de nginx, login y registro de comida desde un navegador.
3. `scripts/deploy-bluegreen.sh finalize` (rechaza si no pasaron 5 min desde el `switch`, salvo `FORCE=1`; imprime los errores de los últimos 30 min del stack nuevo): detiene (sin eliminar) el color viejo y su cron, arranca el cron del nuevo y escribe `.active-color`.

Pasos:

| Comando | Qué hace |
|---|---|
| `check` | Disco (≥10 GB), backups, `nginx -t`, una sola línea `proxy_pass`, red/volúmenes, puerto destino libre, color activo y duplicados que borrará la 0014. |
| `backup` | `pg_dumpall` + gzip (modo 600) y tar del volumen S3 en `/root/k-ai-backups`; verifica no vacío y `gunzip -t`. |
| `migrate` | Construye `k-ai-app:<tag>` y corre la migración. Si falla, aborta sin cambiar nada. |
| `up` | Arranca web + servicios del color inactivo (sin cron) y espera a que cada servicio (profile, meal-log, vision, nutrition) y luego web estén `healthy`. |
| `verify` | Espera (sondeo cada 3 s, hasta `VERIFY_TIMEOUT`=240 s por contenedor) a `healthy` de servicios y web; falla con logs solo si `unhealthy` o timeout. Luego `/login` 200, `profile-svc` sin token = 401, `/privacidad` 200. |
| `switch` | Respaldo de nginx, `sed` del puerto, `nginx -t`, `reload`, prueba `https://k-ai.labshub.cc/login` con `--resolve`; rollback automático si no es 200. |
| `rollback` | Restaura el nginx respaldado y recarga; ambos stacks siguen arriba. |
| `finalize` | Exige 5 min desde el `switch` (`FINALIZE_MIN_WAIT`, `FORCE=1` lo omite), imprime errores de logs (30 min) del stack nuevo, pasa el cron, detiene el color viejo, escribe `.active-color`. |
| `status` | Solo lectura: color activo, puerto de nginx, contenedores por color con salud, tag de imagen (y anterior), último respaldo de nginx. |

## Tiempos reales (primer despliegue en producción)

- El web tarda en pasar de `starting` a `healthy` (`start_period` 15 s + intervalos de 5 s); la primera versión de `verify` miraba el healthcheck una sola vez y falló al instante. Ahora se espera, y `up` también espera a los servicios antes que a web.
- Orden de espera: profile-svc, meal-log-svc, vision-svc, nutrition-svc, web. Presupuesto: hasta 240 s por contenedor (`VERIFY_TIMEOUT`).
- `switch` + `reload` de nginx: segundos, sin cortes. Ventana de observación: 30 min; `finalize` no corre antes de 5 min.
- Rellena aquí los tiempos medidos de `migrate`/`up`/`verify` del siguiente despliegue.

## Rollback

- Antes de `finalize`: `scripts/deploy-bluegreen.sh rollback` (segundos, sin pérdida; el stack viejo nunca se detuvo).
- Imagen anterior: `cat /opt/k-ai/.image-tag.prev` (los contenedores viejos conservan su imagen; el tag solo importa si hay que recrearlos).
- Después de `finalize`: el mismo comando restaura nginx y vuelve a arrancar el stack viejo; hay que mover el cron a mano (`docker stop k-ai-<nuevo>-cron`, iniciar el del viejo) y corregir `.active-color`.
- Datos: restaurar desde `/root/k-ai-backups/pg_dumpall-*.sql.gz` solo si una migración dañó datos (caso excepcional).

## Qué verificar

- `scripts/deploy-bluegreen.sh status` (solo lectura): color activo, puerto de nginx, salud por contenedor, tags y último respaldo.
- Antes de `finalize`: el contador de errores impreso debe ser ~0 en web y servicios del color nuevo.
- Segundo despliegue (destino blue): deben aparecer `k-ai-blue-*` en proyecto `k-ai-blue`, y los `k-ai-*-1` legacy seguir detenidos (no eliminarlos hasta estar seguro).

- `docker ps --filter name=k-ai` muestra ambos stacks durante la ventana y solo un `cron`.
- `curl -I https://k-ai.labshub.cc/login` responde 200; `ss -ltn | grep -E '3311|3312'`.
- Login real, registrar una comida, ver foto (S3) y que el correo/push siguen saliendo tras `finalize`.
- Otros sitios del servidor intactos (`nginx -t` sin cambios en otros archivos).

## Advertencias

- No ejecutes `scripts/prod-setup.sh` ni `docker compose -p k-ai up` durante la ventana: recrearía el stack histórico.
- Los contenedores detenidos del color viejo se conservan; elimínalos a mano (solo los `k-ai*`) cuando ya no hagan falta. No uses `down -v`, `volume rm` ni `system prune`.
- Las imágenes `k-ai-app:<tag>` se acumulan; límpialas selectivamente con `docker rmi` de tags viejos.
- Primer despliegue real hecho; el segundo (blue como destino, `k-ai-blue-*`) aún no se ha ejecutado: haz primero `check` y `status`.
