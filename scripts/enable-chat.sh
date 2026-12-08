#!/usr/bin/env bash
# Activa o desactiva el chat con nutricionista editando los archivos de entorno del servidor.
# Uso (en /opt/k-ai): scripts/enable-chat.sh [enable|disable]
# No toca contenedores: el cambio se aplica al recrear un color con scripts/deploy-bluegreen.sh.
# Idempotente. Nunca imprime el contenido de los archivos. La búsqueda web queda apagada.
set -euo pipefail
umask 077

APP_DIR="${APP_DIR:-/opt/k-ai}"
BACKUP_DIR="${BACKUP_DIR:-/root/k-ai-backups}"
die() { echo "[ERROR] $*" >&2; exit 1; }

mode="${1:-enable}"
case "$mode" in enable|disable) ;; *) die "Uso: $0 [enable|disable]" ;; esac
cd "$APP_DIR" 2>/dev/null || die "No existe $APP_DIR."
FILES=(.env .env.prod.web .env.prod.svc)
for f in "${FILES[@]}"; do [ -f "$f" ] || die "Falta $APP_DIR/$f (no se cambió nada)."; done
# Entre 'switch' y 'finalize', 'up' recrearía el color que está sirviendo.
[ ! -s .switch-time ] || die "Hay un switch sin cerrar: ejecuta antes 'deploy-bluegreen.sh finalize' o 'rollback' (no se cambió nada)."
# El modelo del chat es de nube: sin este permiso vision-svc no debe activarse.
if [ "$mode" = enable ]; then
  grep -qE "^ALLOW_CLOUD_MODELS=[\"']?true[\"']?[[:space:]]*$" .env.prod.svc \
    || die "ALLOW_CLOUD_MODELS no es true en .env.prod.svc (no se cambió nada)."
fi

mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
bak="$(mktemp -d "$BACKUP_DIR/env-$(date +%Y%m%d-%H%M%S)-XXXXXX")"
for f in "${FILES[@]}"; do cp -p "$f" "$bak/$f"; chmod 600 "$bak/$f"; done
echo "[ OK ] Respaldo (600): $bak"

# set_var <archivo> <CLAVE> <valor>: deja exactamente una línea CLAVE=valor.
set_var() {
  local f="$1" k="$2" v="$3" tmp
  tmp="$(mktemp "$f.XXXXXX")"
  cp -p "$f" "$tmp"   # conserva dueño y permisos
  awk -v k="$k" 'index($0, k "=") != 1' "$f" > "$tmp"
  printf '%s=%s\n' "$k" "$v" >> "$tmp"
  mv -f "$tmp" "$f"
}
# default_var <archivo> <CLAVE> <valor>: usa el valor de .env si existe; si no, el indicado.
default_var() {
  local f="$1" k="$2" v="$3" cur
  cur="$(awk -v k="$k" 'index($0, k "=") == 1 { v = substr($0, length(k) + 2) } END { print v }' .env)"
  v="${cur:-$v}"
  set_var .env "$k" "$v"
  set_var "$f" "$k" "$v"
}

enabled=true; [ "$mode" = enable ] || enabled=false
for f in "${FILES[@]}"; do set_var "$f" CHAT_ENABLED "$enabled"; done

if [ "$mode" = enable ]; then
  for f in .env .env.prod.svc; do
    set_var "$f" CHAT_MODEL gemma4:31b-cloud
    set_var "$f" WEB_SEARCH_ENABLED false
  done
  default_var .env.prod.web CHAT_HISTORY_ENABLED true
  default_var .env.prod.web CHAT_HISTORY_RETENTION_DAYS 180
  default_var .env.prod.web CHAT_HISTORY_MAX_CONVERSATIONS 100
  default_var .env.prod.web MAX_CHAT_MESSAGES_PER_DAY 10
  default_var .env.prod.web MAX_CHAT_MESSAGES_PER_DAY_ADMIN 20
fi

echo "[ OK ] CHAT_ENABLED=$enabled. Los contenedores en marcha no cambian hasta desplegar un color."
