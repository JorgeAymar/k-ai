# K-AI

PWA **solo móvil** para registrar comidas y calorías. Funciones:

- **Registro de comidas** por foto, por texto o por voz.
- **IA vía Ollama**: identifica alimentos y gramos; las calorías se calculan con bases de datos de nutrición, no las inventa el modelo.
- **Historial por día y hora** de lo que comiste.
- **Límite diario y semanal** de calorías, con avisos antes de pasarte.
- **Acceso solo por invitación** y con enlace mágico al correo.

Producción: **https://k-ai.labshub.cc**

Plan y arquitectura: [PLAN.md](PLAN.md). Diseño (Google Stitch): [design/README.md](design/README.md).

## Funcionalidades

| Área | Qué hace |
|---|---|
| Acceso | Login sin contraseña con enlace de un solo uso (15 min) enviado por correo. Solo entra quien tiene invitación; el correo `ADMIN_EMAIL` entra directo y es administrador. |
| Onboarding | Consentimiento, sexo, altura, peso, año de nacimiento, actividad y objetivo. Calcula la meta diaria con Mifflin-St Jeor y los macros. |
| Hoy | Anillo de calorías disponibles, macros, comidas del día, presupuesto semanal (7 × meta diaria, de lunes a domingo) y agua. |
| Registrar | **Foto** (la IA identifica los platos y estima gramos), **texto** o **voz** (dictado es-MX), búsqueda manual. Antes de guardar se revisa cada alimento y se avisa si se supera el límite. |
| Diario | Historial por día con hora de cada comida. Las comidas se pueden editar (hora, tipo, título) o borrar. |
| Progreso | Gráfico de peso, barras de kcal contra el máximo, promedio de macros y racha. |
| Perfil | Datos y metas, sesiones activas, retención de fotos, exportar datos (JSON) y borrar cuenta. |
| Admin | Crear invitaciones: si llevan correo, se envían por email. Revocar invitaciones, bloquear y desbloquear usuarios (el bloqueo cierra sus sesiones al instante). |

## Arquitectura

```
navegador (PWA) ──HTTPS──> nginx ──> web (Next.js 16, BFF + auth)
                                        │  JWT interno ES256 (60 s)
             ┌───────────────┬──────────┼──────────────┐
        profile-svc     meal-log-svc   vision-svc     nutrition-svc
          :4001            :4002         :4003            :4004
             └──── Postgres 17 (schema + rol + RLS por servicio) ────┘
                         Redis · SeaweedFS (S3, fotos)   Ollama · USDA FDC
```

```
apps/web            Next.js 16 (App Router, PWA, login, BFF)
apps/profile-svc    perfil, metas, peso
apps/meal-log-svc   comidas, agua, historial, estadísticas
apps/vision-svc     foto/texto → alimentos (Ollama), almacenamiento de fotos
apps/nutrition-svc  tabla local de alimentos + USDA FoodData Central (con caché)
packages/contracts  schemas Zod compartidos y cálculo de metas
packages/db         Drizzle ORM: schemas, migraciones, RLS, withUser()
packages/service-kit  base Hono: verificación del JWT interno, headers, logs
infra/              docker-compose (base, dev y prod), init de Postgres
scripts/            gen-keys, db-setup, verify (dev) y prod-setup (servidor)
```

**Stack:** Next.js 16, React 19, TypeScript, Tailwind v4, Hono, Zod v4, Drizzle ORM, PostgreSQL 17, Redis, SeaweedFS, sharp, jose, Ollama, pnpm y Turborepo.

## Desarrollo local

Requisitos: Node 22, pnpm 10, Docker y Ollama.

```bash
cp .env.example .env          # cambia todos los secretos y define ADMIN_EMAIL
./scripts/gen-keys.sh         # claves ES256, .env.services e infra/s3/s3.json
pnpm install
pnpm infra:up                 # Postgres :55432, Redis :56379, S3 :8333 (solo 127.0.0.1)
./scripts/db-setup.sh         # contraseñas de roles, migraciones, apps/web/.env.local
ollama pull qwen2.5vl:7b      # modelo local (o configura un Ollama remoto, ver abajo)
pnpm dev                      # web :3000, servicios :4001-4004
```

Sin SMTP, el enlace de acceso se muestra en pantalla («Modo desarrollo: entrar ahora») y en la consola.
Para probar en el teléfono, abre `http://<ip-del-mac>:3000` desde la misma red.

Comandos útiles:

```bash
pnpm typecheck                # TypeScript de todo el monorepo
pnpm test                     # vitest
./scripts/verify.sh           # 11 chequeos de seguridad y aislamiento
pnpm --filter @kai/vision-svc bench   # compara modelos de visión
```

## Producción (VPS)

Instalado en `/opt/k-ai` con Docker Compose y nginx.

- **Contenedores:** postgres, redis, s3, profile-svc, meal-log-svc, vision-svc, nutrition-svc y web. La red de datos es `internal` (sin salida a internet).
- **Puertos:** solo la web publica uno, `127.0.0.1:3311`.
- **nginx:** `/etc/nginx/sites-available/k-ai.labshub.cc`, con TLS de Let's Encrypt (certbot).
- **DNS:** en Cloudflare.

Desplegar o actualizar desde el Mac (`VPS_HOST` y `SSH_PORT` del servidor):

```bash
rsync -az -e "ssh -p $SSH_PORT" --exclude node_modules --exclude .next --exclude '.env*' \
  --exclude infra/keys --exclude infra/s3/s3.json --exclude design ./ root@$VPS_HOST:/opt/k-ai/
ssh -p $SSH_PORT root@$VPS_HOST 'cd /opt/k-ai && ./scripts/prod-setup.sh'
```

Qué hace `prod-setup.sh`:

1. La primera vez genera `.env` con secretos aleatorios y las claves ES256.
2. Construye la imagen.
3. Pone las contraseñas de los roles de Postgres.
4. Corre las migraciones.
5. Levanta los servicios.

Es idempotente: se puede volver a correr para actualizar.

Archivos de secretos en el servidor (permisos 600, nunca en git):

| Archivo | Contenido |
|---|---|
| `.env` | Contraseñas de Postgres, Redis y S3; ADMIN_EMAIL, APP_URL, SMTP_URL y MAIL_FROM |
| `.env.ollama` | OLLAMA_BASE_URL, OLLAMA_API_KEY, OLLAMA_MODEL, OLLAMA_MODEL_FALLBACK, ALLOW_CLOUD_MODELS |
| `.env.prod.*` | Generados por el script: no se editan a mano |

Operación:

```bash
cd /opt/k-ai
docker compose -p k-ai -f infra/docker-compose.yml -f infra/docker-compose.prod.yml --env-file .env ps
docker logs -f k-ai-web-1          # sin SMTP, aquí aparece el enlace de acceso
docker logs -f k-ai-vision-svc-1
```

## Modelo de IA

| Variable | Valor en producción |
|---|---|
| `OLLAMA_URL` / `OLLAMA_BASE_URL` | `https://ollama.labshub.cc` |
| `OLLAMA_MODEL` (visión y texto) | `glm-5.3-flash:cloud` |
| `OLLAMA_MODEL_FALLBACK` | `kimi-k3.1-pro:cloud` (se usa si el principal falla) |
| `ALLOW_CLOUD_MODELS` | `true` |

En pruebas, el análisis tardó unos 4 s por texto y unos 8 s por foto.

Los modelos `:cloud` procesan la imagen en la nube de Ollama. Por eso exigen `ALLOW_CLOUD_MODELS=true`, y la política de privacidad (v1.1) lo declara. Solo se envía la imagen, sin metadatos EXIF/GPS, o el texto, nunca el nombre ni el correo.

Para que nada salga del servidor, usa un modelo local (`qwen2.5vl:7b`, el mejor en el benchmark) con `ALLOW_CLOUD_MODELS=false`.

## Seguridad y privacidad

- Los servicios toman el `userId` **solo** del JWT interno (`sub`), nunca del body, la query ni la URL.
- Toda tabla con datos de usuario tiene `user_id` y Row Level Security. Las consultas van dentro de `withUser()`.
- Cada servicio tiene su propio schema y su propio rol de Postgres `NOBYPASSRLS`.
- Sesiones en BD con una cookie `httpOnly`, `secure` y `sameSite=lax` que dura 30 días. Los tokens e invitaciones se guardan hasheados (SHA-256). Hay registro de auditoría.
- Las fotos se recodifican a WebP sin EXIF/GPS y se guardan bajo `u/{userId}/`, con verificación de propiedad.
- El service worker nunca cachea `/api` ni páginas con datos.
- Los logs no llevan correos, pesos, comidas ni imágenes (pino con redacción).
- El usuario puede exportar sus datos y borrar su cuenta, lo que también borra sus fotos.
