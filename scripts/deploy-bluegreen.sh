#!/usr/bin/env bash
# Despliegue blue/green sin caída para K-AI (VPS compartido). Ver docs/despliegue-zero-downtime.md
# Uso: scripts/deploy-bluegreen.sh {check|backup|migrate|up|verify|switch|rollback|finalize|status|all}
# Variables: FORCE=1 (finalize sin esperar), FINALIZE_MIN_WAIT (s, def. 300), VERIFY_TIMEOUT (s, def. 240)
# Seguridad: nunca usa `down -v`, `volume rm`, `system prune`; solo toca contenedores/proyectos k-ai*
# y SOLO la línea proxy_pass de /etc/nginx/sites-available/k-ai.labshub.cc. No lee archivos .env.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/k-ai}"
STATE_FILE="$APP_DIR/.active-color"
TAG_FILE="$APP_DIR/.image-tag"
TAG_PREV_FILE="$APP_DIR/.image-tag.prev"
SWITCH_TIME_FILE="$APP_DIR/.switch-time"
FINALIZE_MIN_WAIT="${FINALIZE_MIN_WAIT:-300}"
NGINX_BACKUP_PTR="$APP_DIR/.nginx-last-backup"
BACKUP_DIR="${BACKUP_DIR:-/root/k-ai-backups}"
NGINX_CONF="${NGINX_CONF:-/etc/nginx/sites-available/k-ai.labshub.cc}"
DOMAIN="${DOMAIN:-k-ai.labshub.cc}"
MIN_DISK_GB="${MIN_DISK_GB:-10}"
VERIFY_TIMEOUT="${VERIFY_TIMEOUT:-240}"
PORT_BLUE=3311
PORT_GREEN=3312
SVCS=(profile-svc meal-log-svc vision-svc nutrition-svc)
COMPOSE_FILES=(-f infra/docker-compose.yml -f infra/docker-compose.prod.yml -f infra/docker-compose.bluegreen.yml)
PROXY_RE='^[[:space:]]*proxy_pass[[:space:]]+http://127\.0\.0\.1:[0-9]+;'

say()  { printf '\033[1;34m[k-ai]\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m[ OK ]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[AVISO]\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31m[ERROR]\033[0m %s\n' "$*" >&2; exit 1; }

cd "$APP_DIR" 2>/dev/null || die "No existe $APP_DIR."
[ "${1:-}" = status ] || [ "$(id -u)" -eq 0 ] || die "Ejecuta como root (necesita nginx, systemctl y /root/k-ai-backups)."

active_color()  { if [ -s "$STATE_FILE" ]; then tr -d '[:space:]' < "$STATE_FILE"; else echo blue; fi; }
other_color()   { if [ "$1" = blue ]; then echo green; else echo blue; fi; }
port_of()       { if [ "$1" = blue ]; then echo "$PORT_BLUE"; else echo "$PORT_GREEN"; fi; }
image_tag()     { if [ -s "$TAG_FILE" ]; then tr -d '[:space:]' < "$TAG_FILE"; else echo latest; fi; }
# El "blue" original es el proyecto histórico `k-ai` (servicios web, profile-svc...). Los demás: k-ai-<color>.
# Legacy = existe el contenedor histórico k-ai-web-1 y todavía NO existe k-ai-blue-web.
is_legacy()     { [ "$1" = blue ] || return 1; local n; n="$(docker ps -a --format '{{.Names}}')"; grep -qx 'k-ai-web-1' <<<"$n" && ! grep -qx 'k-ai-blue-web' <<<"$n"; }
project_of()    { if is_legacy "$1"; then echo k-ai; else echo "k-ai-$1"; fi; }
svc_name()      { if is_legacy "$2"; then echo "$1"; else echo "$1-$2"; fi; }   # svc_name <base> <color>

# dc <proyecto> args...  (--env-file lo lee docker compose, no este script)
dc() { local p="$1"; shift; IMAGE_TAG="$(image_tag)" docker compose -p "$p" --env-file .env "${COMPOSE_FILES[@]}" "$@"; }
color_services() { local c="$1" s; for s in "${SVCS[@]}" web; do svc_name "$s" "$c"; done; }

pg_container() { docker ps -q --filter label=com.docker.compose.project=k-ai --filter label=com.docker.compose.service=postgres | head -1; }
port_in_use()  { ss -ltn "( sport = :$1 )" | tail -n +2 | grep -q .; }
# Estado de salud de un contenedor: healthy|unhealthy|starting|running (sin healthcheck)|exited...|missing
health_of()    { docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$1" 2>/dev/null || echo missing; }
# wait_healthy <contenedor>: sondea cada 3 s hasta VERIFY_TIMEOUT. 0 = healthy; 1 = unhealthy/timeout (mensaje en $WAIT_MSG).
wait_healthy() {
  local c="$1" st="" i
  for ((i=0; i<VERIFY_TIMEOUT; i+=3)); do
    st="$(health_of "$c")"
    case "$st" in
      healthy|running) return 0 ;;
      unhealthy) WAIT_MSG="$c quedó unhealthy"; return 1 ;;
      missing|exited|dead) WAIT_MSG="$c no está corriendo ($st)"; return 1 ;;
    esac
    sleep 3
  done
  WAIT_MSG="timeout (${VERIFY_TIMEOUT}s) esperando $c (último estado: $st)"; return 1
}
fail_logs() {   # fail_logs <color> <mensaje>
  local s; warn "$2"
  for s in "${SVCS[@]}" web; do echo "--- logs k-ai-$1-$s ---"; docker logs --tail 40 "k-ai-$1-$s" 2>&1 || true; done
  exit 1
}
# Espera a servicios (profile, meal-log, vision, nutrition) y luego a web del color.
wait_stack() {
  local t="$1" s
  for s in "${SVCS[@]}" web; do
    say "Esperando healthy: k-ai-$t-$s ..."
    wait_healthy "k-ai-$t-$s" || fail_logs "$t" "$WAIT_MSG"
    ok "k-ai-$t-$s: healthy"
  done
}
# Líneas con error en los últimos 30 min de los contenedores de un color (solo lectura).
error_counts() {
  local t="$1" s n
  for s in "${SVCS[@]}" web; do
    n=$(docker logs --since 30m "k-ai-$t-$s" 2>&1 | grep -ciE '\b(error|fatal|exception|unhandled)\b' || true)
    say "Errores (30 min) k-ai-$t-$s: ${n:-0}"
  done
}
http_code()    { curl -s -o /dev/null -m 10 -w '%{http_code}' "$@" || true; }
nginx_port()   { grep -E "$PROXY_RE" "$NGINX_CONF" | grep -oE ':[0-9]+;' | tr -d ':;'; }

cmd_check() {
  say "Comprobando precondiciones..."
  local color target free_gb pg dup v
  color="$(active_color)"; target="$(other_color "$color")"
  say "Color activo: $color (estado: $STATE_FILE; por defecto blue). Color destino: $target"
  free_gb=$(df -BG --output=avail "$APP_DIR" | tail -1 | tr -dc 0-9)
  [ "$free_gb" -ge "$MIN_DISK_GB" ] || die "Disco insuficiente: ${free_gb} GB libres (mínimo $MIN_DISK_GB)."
  ok "Disco: ${free_gb} GB libres"
  mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"; [ -w "$BACKUP_DIR" ] || die "No se puede escribir en $BACKUP_DIR"
  ok "Directorio de backups: $BACKUP_DIR"
  [ -f "$NGINX_CONF" ] || die "No existe $NGINX_CONF"
  [ "$(grep -cE "$PROXY_RE" "$NGINX_CONF")" -eq 1 ] \
    || die "Se esperaba exactamente UNA línea 'proxy_pass http://127.0.0.1:PUERTO;' en $NGINX_CONF; no es seguro editar con sed."
  nginx -t >/dev/null 2>&1 || { nginx -t; die "nginx -t falla ANTES de empezar; corrígelo primero."; }
  ok "nginx -t correcto; proxy_pass actual -> puerto $(nginx_port)"
  docker network inspect k-ai_internal >/dev/null 2>&1 || die "No existe la red k-ai_internal."
  for v in k-ai_pg_data k-ai_redis_data k-ai_s3_data; do docker volume inspect "$v" >/dev/null 2>&1 || die "Falta el volumen $v (NO se crea ni se toca)."; done
  ok "Red y volúmenes existentes"
  if port_in_use "$(port_of "$target")" && ! docker ps --format '{{.Names}}' | grep -qx "k-ai-$target-web"; then
    die "El puerto 127.0.0.1:$(port_of "$target") ya está ocupado por otro proceso."
  fi
  ok "Puerto destino $(port_of "$target") libre (o es nuestro propio stack $target)"
  pg="$(pg_container)"; [ -n "$pg" ] || die "Postgres (proyecto k-ai) no está corriendo."
  # La migración 0014 borra solo duplicados (user_id, from_date) de profile.targets. Conteo de solo lectura.
  dup=$(docker exec -e PGOPTIONS='-c default_transaction_read_only=on' "$pg" sh -c \
    'psql -qtA -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d kai -c "SELECT COALESCE(SUM(c-1),0) FROM (SELECT count(*) c FROM profile.targets GROUP BY user_id, from_date HAVING count(*)>1) t"' 2>/dev/null) \
    || dup="no disponible (¿la tabla profile.targets aún no existe?)"
  say "Filas duplicadas (user_id, from_date) en profile.targets que la migración 0014 eliminará: ${dup:-0}"
  ok "check completo"
}

cmd_backup() {
  say "Respaldo de base de datos y volumen S3..."
  local ts pg f s3 img
  ts=$(date +%Y%m%d-%H%M%S); mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
  pg="$(pg_container)"; [ -n "$pg" ] || die "Postgres no está corriendo."
  f="$BACKUP_DIR/pg_dumpall-$ts.sql.gz"
  ( umask 077; docker exec "$pg" sh -c 'pg_dumpall -U "$POSTGRES_USER"' | gzip > "$f" )
  chmod 600 "$f"
  [ -s "$f" ] || die "El respaldo $f está vacío."
  gunzip -t "$f" || die "El respaldo $f está corrupto (gunzip -t falló)."
  ok "Postgres: $f ($(du -h "$f" | cut -f1))"
  s3="$BACKUP_DIR/s3_data-$ts.tar.gz"
  img="$(docker inspect -f '{{.Config.Image}}' "$pg")"   # imagen de postgres ya presente (trae tar)
  ( umask 077; docker run --rm -v k-ai_s3_data:/data:ro "$img" tar -C /data -czf - . > "$s3" )
  chmod 600 "$s3"
  [ -s "$s3" ] || die "El tar S3 $s3 está vacío."
  gzip -t "$s3" || die "El tar S3 $s3 está corrupto."
  ok "S3: $s3 ($(du -h "$s3" | cut -f1))"
}

cmd_migrate() {
  local tag="${IMAGE_TAG:-$(date +%Y%m%d%H%M%S)}"
  say "Construyendo imagen k-ai-app:$tag (no toca los contenedores en marcha)..."
  echo "$tag" > "$TAG_FILE.new"
  # Proyecto histórico k-ai para que la migración use la red k-ai_internal.
  IMAGE_TAG="$tag" docker compose -p k-ai --env-file .env "${COMPOSE_FILES[@]}" build migrate \
    || { rm -f "$TAG_FILE.new"; die "Falló el build. No se cambió nada."; }
  say "Ejecutando migraciones aditivas ANTES de cambiar el tráfico..."
  if ! IMAGE_TAG="$tag" docker compose -p k-ai --env-file .env "${COMPOSE_FILES[@]}" run --rm --no-deps migrate; then
    rm -f "$TAG_FILE.new"
    die "La migración falló. Se aborta SIN cambiar nada (tag y nginx intactos; la versión actual sigue sirviendo)."
  fi
  # Conserva el tag anterior (para rollback de imagen) solo si cambia.
  if [ -s "$TAG_FILE" ] && [ "$(image_tag)" != "$tag" ]; then cp -p "$TAG_FILE" "$TAG_PREV_FILE"; fi
  mv -f "$TAG_FILE.new" "$TAG_FILE"
  ok "Migraciones aplicadas con imagen k-ai-app:$tag"
}

cmd_up() {
  local color target port s
  color="$(active_color)"; target="$(other_color "$color")"; port="$(port_of "$target")"
  [ -s "$TAG_FILE" ] || die "No hay imagen nueva (ejecuta 'migrate' primero)."
  if port_in_use "$port" && ! docker ps --format '{{.Names}}' | grep -qx "k-ai-$target-web"; then
    die "El puerto 127.0.0.1:$port está ocupado por otro proceso (¿stack legacy aún en marcha?). No se levanta $target."
  fi
  say "Levantando stack $target (proyecto k-ai-$target, imagen k-ai-app:$(image_tag), puerto 127.0.0.1:$port)..."
  # Solo servicios del color destino: sin --remove-orphans y sin cron (sigue en el color activo).
  local list=(); for s in "${SVCS[@]}" web; do list+=("$s-$target"); done
  dc "k-ai-$target" up -d --no-deps --no-build --force-recreate "${list[@]}"
  wait_stack "$target"
  ok "Stack $target iniciado y sano"
}

cmd_verify() {
  local color target port c i code=0
  color="$(active_color)"; target="$(other_color "$color")"; port="$(port_of "$target")"; c="k-ai-$target-web"
  say "Verificando stack $target en 127.0.0.1:$port (sondeo cada 3 s, timeout ${VERIFY_TIMEOUT}s por contenedor)..."
  wait_stack "$target"
  for ((i=0; i<VERIFY_TIMEOUT; i+=3)); do
    code=$(http_code "http://127.0.0.1:$port/login"); [ "$code" = 200 ] && break; sleep 3
  done
  [ "$code" = 200 ] || fail_logs "$target" "/login no respondió 200 (último: $code)."
  ok "/login -> 200"
  # Prueba respaldada por servicios, sin sesión: profile-svc sin token debe responder 401 (vivo y con JWT activo).
  code=$(docker exec "$c" node -e "fetch('http://profile-svc-$target:4001/v1/profile').then(r=>console.log(r.status)).catch(()=>console.log(0))" 2>/dev/null || echo 0)
  [ "$code" = 401 ] || fail_logs "$target" "profile-svc-$target sin token devolvió $code (se esperaba 401)."
  ok "profile-svc-$target (red interna, sin token) -> 401 esperado"
  code=$(http_code "http://127.0.0.1:$port/privacidad"); [ "$code" = 200 ] || fail_logs "$target" "/privacidad devolvió $code."
  ok "/privacidad -> 200"
  ok "verify completo: el stack $target está sano"
}

restore_nginx() {
  local b; b="$(cat "$NGINX_BACKUP_PTR" 2>/dev/null || true)"
  [ -n "$b" ] && [ -f "$b" ] || die "No hay respaldo de nginx que restaurar ($NGINX_BACKUP_PTR)."
  cp -p "$b" "$NGINX_CONF"
  nginx -t || die "nginx -t falla tras restaurar $b; revisa a mano."
  systemctl reload nginx
  ok "nginx restaurado desde $b y recargado"
}

cmd_switch() {
  local color target port cur ts bak code
  color="$(active_color)"; target="$(other_color "$color")"; port="$(port_of "$target")"
  [ "$(grep -cE "$PROXY_RE" "$NGINX_CONF")" -eq 1 ] || die "proxy_pass ambiguo en $NGINX_CONF; no se toca."
  cur="$(nginx_port)"
  if [ "$cur" = "$port" ]; then ok "nginx ya apunta a $port ($target). Nada que hacer."; return 0; fi
  [ "$(http_code "http://127.0.0.1:$port/login")" = 200 ] || die "El stack $target no responde en $port; ejecuta 'up' y 'verify'."
  ts=$(date +%Y%m%d-%H%M%S); mkdir -p "$BACKUP_DIR/nginx"
  bak="$BACKUP_DIR/nginx/k-ai.labshub.cc.$ts.bak"
  cp -p "$NGINX_CONF" "$bak"; echo "$bak" > "$NGINX_BACKUP_PTR"
  ok "Respaldo de nginx: $bak"
  sed -i -E "s#^([[:space:]]*proxy_pass[[:space:]]+http://127\.0\.0\.1:)[0-9]+;#\1${port};#" "$NGINX_CONF"
  if ! nginx -t; then
    warn "nginx -t falló; restaurando."; cp -p "$bak" "$NGINX_CONF"; nginx -t || true
    die "Cambio revertido. No se recargó nginx."
  fi
  systemctl reload nginx   # reload: las conexiones en curso terminan en el stack anterior
  say "nginx recargado (proxy_pass $cur -> $port). Comprobando https://$DOMAIN/login ..."
  sleep 2
  code=$(http_code --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/login")
  if [ "$code" != 200 ]; then
    warn "https://$DOMAIN/login devolvió $code: ROLLBACK automático."
    restore_nginx; die "Switch revertido; sigue sirviendo $color."
  fi
  date +%s > "$SWITCH_TIME_FILE"
  ok "https://$DOMAIN/login -> 200 vía $target. Tráfico en $target (el cron sigue en $color hasta 'finalize')."
}

cmd_rollback() {
  local color; color="$(active_color)"
  say "Rollback: restaurando nginx; ambos stacks se mantienen."
  restore_nginx
  rm -f "$SWITCH_TIME_FILE"
  # Si el stack anterior se hubiera detenido (rollback tras finalize), se vuelve a arrancar (sin cron).
  local list=(); mapfile -t list < <(color_services "$color")
  dc "$(project_of "$color")" start "${list[@]}" 2>/dev/null || true
  ok "Tráfico de vuelta en el puerto $(nginx_port). El stack nuevo sigue corriendo para diagnóstico."
}

cmd_finalize() {
  local color target
  color="$(active_color)"; target="$(other_color "$color")"
  [ "$(nginx_port)" = "$(port_of "$target")" ] || die "nginx no apunta a $target; ejecuta 'switch' antes de 'finalize'."
  [ "$(http_code "http://127.0.0.1:$(port_of "$target")/login")" = 200 ] || die "El stack $target no está sano; no se finaliza."
  if [ "${FORCE:-0}" != 1 ]; then
    [ -s "$SWITCH_TIME_FILE" ] || die "No hay $SWITCH_TIME_FILE (¿se hizo 'switch'?). Usa FORCE=1 para ignorar."
    local el=$(( $(date +%s) - $(tr -d '[:space:]' < "$SWITCH_TIME_FILE") ))
    [ "$el" -ge "$FINALIZE_MIN_WAIT" ] || die "Solo han pasado ${el}s desde el switch (mínimo ${FINALIZE_MIN_WAIT}s). Espera o usa FORCE=1."
    ok "Han pasado ${el}s desde el switch"
  else
    warn "FORCE=1: se omite la espera mínima tras el switch."
  fi
  say "Errores en logs del stack nuevo ($target) en los últimos 30 min (revísalos antes de seguir):"
  error_counts "$target"
  say "Deteniendo cron de $color (nunca dos crons a la vez)..."
  dc "$(project_of "$color")" stop "$(svc_name cron "$color")" 2>/dev/null || true
  say "Iniciando cron en $target..."
  dc "k-ai-$target" up -d --no-deps --no-build "cron-$target"
  say "Deteniendo stack $color (se conservan volúmenes, postgres/redis/s3 y la red)..."
  local list=(); mapfile -t list < <(color_services "$color")
  dc "$(project_of "$color")" stop "${list[@]}"
  echo "$target" > "$STATE_FILE"
  [ -f "$SWITCH_TIME_FILE" ] && mv -f "$SWITCH_TIME_FILE" "$SWITCH_TIME_FILE.last"
  [ "$(health_of "$(is_legacy "$color" && echo k-ai-web-1 || echo "k-ai-$color-web")")" != running ] || warn "El web de $color sigue corriendo; revisa a mano."
  ok "Finalizado. Color activo: $target. Contenedores de $color detenidos (no eliminados) para rollback manual."
}

cmd_status() {   # solo lectura
  local color c base n bak p
  color="$(active_color)"
  say "Color activo: $color (puerto $(port_of "$color")); destino del próximo deploy: $(other_color "$color")"
  say "nginx proxy_pass -> puerto $(nginx_port 2>/dev/null || echo '?')"
  say "Imagen: $(image_tag) (anterior: $(tr -d '[:space:]' < "$TAG_PREV_FILE" 2>/dev/null || echo ninguna))"
  [ -s "$SWITCH_TIME_FILE" ] && say "Switch pendiente de finalize hace $(( $(date +%s) - $(tr -d '[:space:]' < "$SWITCH_TIME_FILE") ))s"
  for c in blue green; do
    echo "== $c =="
    for base in "${SVCS[@]}" web cron; do
      for n in "k-ai-$c-$base" "$([ "$c" = blue ] && echo "k-ai-$base-1")"; do
        [ -n "$n" ] || continue
        docker inspect "$n" >/dev/null 2>&1 || continue
        printf '  %-28s %s\n' "$n" "$(docker inspect -f '{{.State.Status}} / {{if .State.Health}}{{.State.Health.Status}}{{else}}sin healthcheck{{end}}' "$n")"
      done
    done
  done
  bak="$(cat "$NGINX_BACKUP_PTR" 2>/dev/null || true)"
  if [ -n "$bak" ]; then say "Último respaldo nginx: $bak ($(stat -c %y "$bak" 2>/dev/null || echo no existe))"; else say "Sin respaldo de nginx registrado."; fi
}

cmd_all() {
  cmd_check; cmd_backup; cmd_migrate; cmd_up; cmd_verify; cmd_switch
  cat <<MSG

Tráfico ya en el nuevo color. El stack anterior y su cron siguen corriendo.
Observa logs/errores unos 30 minutos. Luego ejecuta:
   scripts/deploy-bluegreen.sh finalize     # detiene el color viejo y pasa el cron al nuevo
Si algo va mal antes:
   scripts/deploy-bluegreen.sh rollback
MSG
}

case "${1:-}" in
  check) cmd_check ;; backup) cmd_backup ;; migrate) cmd_migrate ;; up) cmd_up ;;
  verify) cmd_verify ;; status) cmd_status ;; switch) cmd_switch ;; rollback) cmd_rollback ;; finalize) cmd_finalize ;; all) cmd_all ;;
  *) echo "Uso: $0 {check|backup|migrate|up|verify|switch|rollback|finalize|status|all}" >&2; exit 2 ;;
esac
