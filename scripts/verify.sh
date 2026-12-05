#!/usr/bin/env bash
# Verifica la fase 0 de punta a punta. Uso: ./scripts/verify.sh
set -uo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; cd "$root"
ok=0; fail=0
pass() { echo "  ✅ $1"; ok=$((ok+1)); }
bad()  { echo "  ❌ $1"; fail=$((fail+1)); }
compose="docker compose -f infra/docker-compose.yml -f infra/docker-compose.dev.yml --env-file .env"

echo "1) Infraestructura (Docker)"
for s in postgres redis s3; do
  $compose ps --status running --services 2>/dev/null | grep -qx "$s" && pass "$s corriendo" || bad "$s no está corriendo (pnpm infra:up)"
done

echo "2) Código: tipos y tests"
pnpm -r typecheck >/dev/null 2>&1 && pass "typecheck de todos los paquetes" || bad "typecheck falló (pnpm -r typecheck)"
pnpm --filter @kai/service-kit test >/dev/null 2>&1 && pass "tests del token interno (6)" || bad "tests fallaron (pnpm --filter @kai/service-kit test)"

echo "3) Servicio + token interno"
(cd apps/profile-svc && pnpm exec tsx --env-file=../../.env.services src/index.ts >/dev/null 2>&1) & pid=$!
for _ in $(seq 1 20); do curl -s 127.0.0.1:4001/healthz >/dev/null && break; sleep 0.5; done
code=$(curl -s -o /dev/null -w '%{http_code}' 127.0.0.1:4001/v1/profile)
[ "$code" = 401 ] && pass "sin token → 401" || bad "sin token devolvió $code"
token=$(cd packages/service-kit && node --input-type=module -e '
import { SignJWT, importPKCS8 } from "jose"; import { readFileSync } from "node:fs";
const k = await importPKCS8(readFileSync("../../infra/keys/internal.key","utf8"),"ES256");
console.log(await new SignJWT({role:"user"}).setProtectedHeader({alg:"ES256"}).setSubject("0193a5b2-0000-7000-8000-00000000000a").setIssuer("kai-web").setAudience("kai-services").setIssuedAt().setExpirationTime("60s").sign(k));')
# /v1/whoami ya no existe: se usa /v1/profile. Con un token válido de un usuario sin datos responde 200 con
# profile:null (el userId sale del token; ?userId=otro se ignora). Un token alterado → 401.
body=$(curl -s -H "Authorization: Bearer $token" "127.0.0.1:4001/v1/profile?userId=otro")
echo "$body" | grep -q '"profile":null' && pass "con token → 200, userId sale del token (ignora ?userId=otro)" || bad "respuesta inesperada: $body"
code=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer ${token}x" 127.0.0.1:4001/v1/profile)
[ "$code" = 401 ] && pass "token alterado → 401" || bad "token alterado devolvió $code"
kill $pid 2>/dev/null; wait $pid 2>/dev/null; lsof -nP -iTCP:4001 -sTCP:LISTEN -t | xargs kill 2>/dev/null

echo "4) Aislamiento entre usuarios (Postgres RLS)"
out=$(docker exec -i k-ai-postgres-1 psql -qtA -U svc_meal_log -d kai 2>&1 <<'SQL'
DROP TABLE IF EXISTS rls_probe;
CREATE TABLE rls_probe(user_id uuid NOT NULL);
ALTER TABLE rls_probe ENABLE ROW LEVEL SECURITY; ALTER TABLE rls_probe FORCE ROW LEVEL SECURITY;
CREATE POLICY p ON rls_probe USING (user_id = current_setting('app.user_id', true)::uuid) WITH CHECK (user_id = current_setting('app.user_id', true)::uuid);
BEGIN; SELECT set_config('app.user_id','00000000-0000-0000-0000-00000000000a',true) \g /dev/null
INSERT INTO rls_probe VALUES ('00000000-0000-0000-0000-00000000000a'); COMMIT;
BEGIN; SELECT set_config('app.user_id','00000000-0000-0000-0000-00000000000b',true) \g /dev/null
SELECT 'B_VE=' || count(*) FROM rls_probe; ROLLBACK;
BEGIN; SELECT set_config('app.user_id','00000000-0000-0000-0000-00000000000b',true) \g /dev/null
INSERT INTO rls_probe VALUES ('00000000-0000-0000-0000-00000000000a'); ROLLBACK;
DROP TABLE rls_probe;
SQL
)
echo "$out" | grep -q 'B_VE=0' && pass "usuario B no ve filas de A" || bad "B ve datos de A: $out"
echo "$out" | grep -q 'row-level security' && pass "usuario B no puede escribir como A" || bad "B pudo escribir como A"

echo "5) Secretos fuera de git"
leaked=$(git ls-files | grep -E '(^|/)\.env$|\.env\.services|\.key$|s3\.json' || true)
[ -z "$leaked" ] && pass "ningún secreto versionado" || bad "secretos en git: $leaked"

echo "6) Puertos solo en localhost"
public=$($compose ps --format '{{.Ports}}' | tr ',' '\n' | grep -E '0\.0\.0\.0|:::' || true)
[ -z "$public" ] && pass "nada expuesto a la red" || bad "puertos públicos: $public"

echo; echo "Resultado: $ok ok, $fail fallos"; [ $fail -eq 0 ]
