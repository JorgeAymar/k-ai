# K-AI

**Snap a photo. Know what you eat.**

K-AI is a private, authorized-people-only, **mobile-first PWA** for tracking meals and calories.

- **Logging:** log a meal from a photo (with an optional note about the dish), by typing a description, or by dictating it by voice. Saved meals can be corrected later.
- **AI and nutrition data:** the AI identifies the dishes and estimates portions. The calories and macros come from nutrition databases; the model never makes them up.
- **Budgets:** each person gets a daily and a weekly calorie budget, with warnings before they go over.
- **Daily email and push:** a morning email (and push notification) summarizes yesterday, personalized with AI from the last 7 days of habits. Only people who already logged in receive them.
- **Languages:** the app is available in **English, Spanish and Portuguese**.

Production: **https://k-ai.labshub.cc**

<p>
  <img src="docs/screenshots/login.png" width="200" alt="Sign in">
  <img src="docs/screenshots/today.png" width="200" alt="Today">
  <img src="docs/screenshots/scan.png" width="200" alt="Scan a meal">
  <img src="docs/screenshots/review.png" width="200" alt="Review before saving">
</p>

## Features

| Area | What it does |
|---|---|
| **Sign in** | **No passwords.** Enter your email and type the **4-digit code** we send (or tap the link in the same email). The code expires after 15 minutes, works once and allows 5 attempts. Sessions last 30 days. Ten wrong codes within 24 hours lock the account for 60 minutes. The 4-digit length is a deliberate, accepted trade-off, protected by those limits. If you already have a code, the **"Ya tengo un código"** button on the login screen skips straight to code entry. An unauthorized or blocked email gets a clear message instead of a generic one (an accepted trade-off). |
| **Admin** | The `ADMIN_EMAIL` account is the administrator. It signs in with the emailed code like everyone else, without being on the authorized list. |
| **Authorized people** | Admins authorize an email address (optionally with a name) and block, unblock or delete people. Authorizing sends **no notice email**; the person simply requests an access-code email at login. Blocking signs the user out immediately. An unauthorized email gets a clear message and no code. Admins can also press **Generate access code** for a person: a single-use code valid for 15 minutes (`BACKUP_CODE_ENABLED`, `BACKUP_CODE_TTL_MINUTES`). |
| **Onboarding** | Consent, then sex, height, weight, birth year, activity level and goal. The daily target uses Mifflin-St Jeor plus macro targets. A **welcome email** (designed in Google Stitch) is sent when the account is ready. |
| **Today** | Calories left in a ring, macro rings, weekly budget (7 × daily target, Monday to Sunday), water, and one row per meal type (breakfast, lunch, **once**, dinner and snack; *once* is the Chilean afternoon meal, 16:30-19:30 by default, and the snack is shown as "Colación" in es-CL). The **+** button on a row opens the scanner with that meal type already selected. |
| **Log a meal** | The scanner (`/escanear`) has three tabs: **Photo**, **Text** and **Audio**. In the Photo tab you can add an optional note about the dish (for example "fried in oil, with mayonnaise"), which is sent to the AI together with the photo. Voice is transcribed **by the browser** (Web Speech API): K-AI never receives or stores audio, only the resulting text, which you can review before calculating. Every meal is **saved as soon as the AI analyzes it** (nothing is lost if the review is skipped). Foods missing from the nutrition databases get an **AI calorie estimate**, marked as estimated. A manual food search is also available. Photo analysis has a daily limit per person (`MAX_PHOTOS_PER_DAY` 10, `MAX_PHOTOS_PER_DAY_ADMIN` 20). Quantity chips (**×2, ×3, ×½**) scale a dish quickly, the dish note stays visible, and the **Guardar** (save) button is always visible. Numbers follow the es-CL format. Every item can be edited before saving, and a warning appears if the meal would exceed the daily or weekly budget. |
| **Diary** | Meal history by day and time. Meals can be edited (time, type, title) or deleted. The meal detail has **Save photo to phone**. **Edit foods** reopens the review screen to change the foods and grams of an already saved meal; saving replaces the meal. |
| **Progress** | Weight chart with its full history, calories against the daily max, average macros and logging streak. Logging a weight (`POST /v1/weights` in profile-svc) stores it in the history and, if it is the most recent one, **recomputes the daily and weekly max kcal** from it. An older weight only fills the history and does not change the current target. |
| **Daily email and push** | At 8:00 in each person's time zone: a summary of yesterday plus AI-generated tips and a recipe for their goal, in their language, personalized from the last 7 days of habits and sent only to people who already logged in. Push notifications follow the same rule. Users can turn it off in Profile or with the unsubscribe link in the email (one confirmation tap). |
| **Profile** | Profile photo (taken or chosen from the gallery, cropped to 256 px, metadata removed, private), language (EN / ES / PT), daily email, goals, photo retention (the 30-day option is enforced by a scheduled job), active sessions, data export (JSON) and account deletion. |
| **Privacy** | Versioned policy: users accept it again whenever it changes. Photos are re-encoded without EXIF/GPS. |
| **Traceability** | Every change of data and every security-relevant event is written to an append-only audit log, with a correlation id that can be followed from web to the services. Admins browse it at `/admin/actividad`. See [docs/traceability.md](docs/traceability.md). |
| **Nutritionist assistant** | A chat with a nutritionist assistant exists but is **OFF by default** (`CHAT_ENABLED=false`). When enabled it answers nutrition questions and has per-day message limits (`MAX_CHAT_MESSAGES_PER_DAY`, `MAX_CHAT_MESSAGES_PER_DAY_ADMIN`, `CHAT_TIMEOUT_MS`). See the environment table below. |
| **PWA** | Installable. The install banner remembers it was dismissed with a server-set cookie. The account time zone follows the phone's, so "today" and the 8:00 email use local time. |

<p>
  <img src="docs/screenshots/describe.png" width="200" alt="Describe a meal">
  <img src="docs/screenshots/diary.png" width="200" alt="Diary">
  <img src="docs/screenshots/progress.png" width="200" alt="Progress">
  <img src="docs/screenshots/profile.png" width="200" alt="Profile">
</p>

<p>
  <img src="docs/screenshots/admin.png" width="200" alt="Admin">
  <img src="docs/screenshots/login-es.png" width="200" alt="Spanish">
  <img src="docs/screenshots/login-pt.png" width="200" alt="Portuguese">
</p>

### Emails

<p>
  <img src="docs/screenshots/email-welcome.png" width="300" alt="Welcome email">
  <img src="docs/screenshots/email-daily.png" width="300" alt="Daily email">
</p>

All emails (access code, welcome and daily summary) are table-based HTML with inline styles, so they render well in Gmail, Outlook and iOS Mail. Each one is sent in the recipient's language.

## Design

- **Design system:** "K-AI Fresh": lime green on a light gray background, white cards without borders, large rounded corners, pill buttons, **Inter** for text and **Inter Tight** for headlines and numbers (`font-display`).

  | Role | Color | Hex |
  |---|---|---|
  | Primary (fills, rings, main button) | lime | `#A4D533` |
  | Text on primary | near black | `#141714` |
  | Green text and icons | olive | `#3F6B0F` |
  | Highlight cards, bars | pale lime | `#DCF2A8` |
  | Background | light gray | `#F3F4F2` |
  | Water | blue | `#1F65A3` |
  | Protein / Carbs / Fat | red / orange / mint | `#D9453A` / `#B96A0C` / `#148A62` |
  | Budget warnings | orange | `#A84515` |

  Lime is never used for text on white (low contrast); green text uses the olive token instead.
- **Tokens and Stitch screens:** the tokens live in `apps/web/src/app/globals.css`. The Stitch screens are listed in [design/README.md](design/README.md).
- **Components:** the shared set lives in `apps/web/src/components` (rings, meal cards, page header, day navigation, week budget, water card, bottom navigation, toasts, confirmation cards, empty states). Non-production installs show a `DEV` / `QA` badge.
- **Look and feel:** no emojis, line icons, and 44 px touch targets. On desktop, the app is shown inside a phone frame.

## Architecture

```
browser (PWA) ──HTTPS──> nginx ──> web (Next.js 16: UI, auth, BFF)
                                      │  internal ES256 JWT (60 s)
            ┌───────────────┬─────────┼──────────────┐
       profile-svc    meal-log-svc   vision-svc    nutrition-svc
            └──── PostgreSQL 17 (schema + role + RLS per service) ────┘
                 Redis · SeaweedFS (S3-compatible photo storage)   Ollama · USDA FDC
cron ──every 5 min──> web /api/cron/daily-digest (daily email)
cron ──every 6 h───> web /api/cron/photo-retention (30-day photos, expired rows)
```

```
apps/web            Next.js 16 App Router: PWA, sign-in, i18n (src/i18n), emails, cron endpoint
apps/profile-svc    profile, targets, weight history
apps/meal-log-svc   meals, water, history, stats
apps/vision-svc     photo/text → foods (Ollama), daily tips, photo storage, tolerant JSON parsing of model replies
apps/nutrition-svc  local food table + USDA FoodData Central (cached)
packages/contracts  shared Zod schemas and target calculation
packages/db         Drizzle ORM: schemas, migrations, RLS, withUser(), admin seed
packages/service-kit  Hono base: internal JWT verification, headers, logging
infra/              docker-compose (base, dev, prod), Postgres init
scripts/            gen-keys, db-setup, verify (dev), prod-setup (first install) and deploy-bluegreen (zero-downtime deploys)
```

**Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS v4, Hono, Zod v4, Drizzle ORM, PostgreSQL 17, Redis, SeaweedFS, sharp, jose, nodemailer, Ollama, pnpm, Turborepo, Docker, nginx.

### Internationalization

- **Dictionaries:** they live in `apps/web/src/i18n/dict/{es,en,pt}/`. Spanish is the source, and English and Portuguese are typed against it, so **a missing translation fails the build**.
- **Language choice:** the user's language is stored in `auth.users.locale`. Before sign-in it comes from the `kai_lang` cookie, falling back to the browser's `Accept-Language`.
- **The AI uses the user's language too:** food names, notes and daily tips come back in it.

## Local development

Requirements: Node 22, pnpm 10, Docker and Ollama.

```bash
cp .env.example .env          # set every secret, and ADMIN_EMAIL (names: docs/env-example-sugerido.md; AUTH_SECRET, TEXT_MODEL, INTERNAL_JWT_*_PATH and ADMIN_INITIAL_PASSWORD are not read by any code)
./scripts/gen-keys.sh         # ES256 keys, .env.services, infra/s3/s3.json
pnpm install
pnpm infra:up                 # Postgres :55432, Redis :56379, S3 :8333 (127.0.0.1 only)
./scripts/db-setup.sh         # service role passwords, migrations, apps/web/.env.local
ollama pull qwen2.5vl:7b      # local model (or point OLLAMA_BASE_URL to a remote Ollama)
pnpm dev                      # web :3000, services :4001-4004
```

Without SMTP, access codes and links are printed to the console and shown in a "development mode" box on screen. This only happens when `APP_ENV=dev`; `qa` and `prod` refuse to sign anyone in without SMTP, so codes are never shown or logged there.

```bash
pnpm typecheck                         # all packages
cd apps/web && npx tsc --noEmit -p .   # web app
pnpm test                              # vitest
./scripts/verify.sh                    # security and isolation checks
```

## Production (VPS)

The app runs with **Docker Compose** in `/opt/k-ai`, behind **nginx** with a Let's Encrypt certificate.

- **Containers:** `web`, `profile-svc`, `meal-log-svc`, `vision-svc`, `nutrition-svc`, `postgres`, `redis`, `s3` (SeaweedFS) and `cron`.
- **Networking:** the data network is `internal` (no internet access). Only `web` publishes a port, and only on `127.0.0.1:3311`.
- **Data:** stored in Docker volumes (`k-ai_pg_data`, `k-ai_s3_data`, `k-ai_redis_data`).

Deploys are **zero-downtime blue/green**, run on the server with `scripts/deploy-bluegreen.sh`. See [docs/despliegue-zero-downtime.md](docs/despliegue-zero-downtime.md). **Never run `scripts/prod-setup.sh` on a live stack**: it is only for the first install of a new server. Working conventions are in [docs/instrucciones-de-trabajo.md](docs/instrucciones-de-trabajo.md).

Secrets on the server (mode 600, never in git):

| File | Contents |
|---|---|
| `.env` | DB/Redis/S3 passwords, `APP_ENV` (`dev`, `qa` or `prod`), `ADMIN_EMAIL`, `APP_URL`, optional `BACKUP_CODE_ENABLED` (default `true`) and `BACKUP_CODE_TTL_MINUTES` (default `15`), `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (legacy: `SMTP_URL`, `MAIL_FROM`), `CRON_SECRET` |
| `.env.ollama` | `OLLAMA_BASE_URL`, `OLLAMA_API_KEY`, `VISION_MODEL`, `OLLAMA_MODEL_FALLBACK`, `ALLOW_CLOUD_MODELS` |
| `.env.prod.*` | Generated by the script: do not edit by hand |

```bash
cd /opt/k-ai
docker compose -p k-ai -f infra/docker-compose.yml -f infra/docker-compose.prod.yml --env-file .env ps
docker logs -f k-ai-web-1
docker logs -f k-ai-cron-1          # daily email and photo-retention runs
```

## Environment variable names

Code reads the canonical name first, then the legacy alias, so an existing server `.env` keeps working. Credentials are never logged.

| Canonical | Legacy alias | Purpose |
|---|---|---|
| `SMTP_HOST`, `SMTP_PORT` (587 STARTTLS default, 465 implicit TLS), `SMTP_USER`, `SMTP_PASS` | `SMTP_URL` (nodemailer URL, used only when `SMTP_HOST` is unset) | outgoing mail (web) |
| `SMTP_FROM` | `MAIL_FROM` | sender address |
| `OLLAMA_BASE_URL` | `OLLAMA_URL` | Ollama server (vision-svc) |
| `VISION_MODEL` | `OLLAMA_MODEL` | vision/text/tips model (`TEXT_MODEL_LOCAL`, `TIPS_MODEL`, `OLLAMA_MODEL_FALLBACK` unchanged) |
| `DB_PASSWORD_AUTH`, `DB_PASSWORD_MEAL_LOG`, `DB_PASSWORD_NUTRITION`, `DB_PASSWORD_PROFILE`, `DB_PASSWORD_VISION` | `PW_AUTH`, `PW_MEAL_LOG`, `PW_NUTRITION`, `PW_PROFILE`, `PW_VISION` | `svc_*` DB role passwords (`scripts/prod-setup.sh`) |
| `MAX_PHOTOS_PER_DAY`, `MAX_PHOTOS_PER_DAY_ADMIN` | none (defaults 10 / 20) | max AI photo analyses per user / admin per local day, done + failed attempts (vision-svc); text and voice are not limited |
| `CHAT_ENABLED`, `MAX_CHAT_MESSAGES_PER_DAY`, `MAX_CHAT_MESSAGES_PER_DAY_ADMIN` | off / 20 / 50 | nutritionist assistant chat (web + vision-svc, OFF by default; `true` enables): switch and max messages per user / admin per local day (counted from the audit log); a chat photo also counts against `MAX_PHOTOS_PER_DAY` |
| `CHAT_TIMEOUT_MS` | 120000 | max time of one assistant answer (vision-svc) |
| `WEB_SEARCH_ENABLED`, `WEB_SEARCH_MAX_PER_DAY`, `WEB_SEARCH_MAX_PER_DAY_ADMIN` | off / 10 / 30 | assistant web search (vision-svc, Ollama web_search API with `OLLAMA_API_KEY`); only a food/topic query without personal data leaves the server |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_MORNING_HOUR`, `PUSH_EVENING_HOUR` | none | push notifications (web) |

## AI models

| Variable | Production value |
|---|---|
| `OLLAMA_BASE_URL` (legacy `OLLAMA_URL`) | `https://ollama.example.com` (your Ollama server; set it in `.env.ollama`, do not commit it) |
| `VISION_MODEL` (legacy `OLLAMA_MODEL`; vision, text, tips) | `glm-5.3-flash:cloud`, about 4 s for text and about 8 s for a photo |
| `OLLAMA_MODEL_FALLBACK` | `kimi-k3.1-pro:cloud`, used automatically if the main model fails |
| `ALLOW_CLOUD_MODELS` | `true` |

- **Cloud models:** `:cloud` models process the image in Ollama's cloud, so they require `ALLOW_CLOUD_MODELS=true`. The privacy policy states this.
- **What gets sent:** only the image (without EXIF/GPS) or the text. The tips receive aggregated numbers only, never names or emails.
- **Fully local:** to keep everything on your own server, use `qwen2.5vl:7b` (the best local model in our benchmark) with `ALLOW_CLOUD_MODELS=false`.

## Security and privacy

- **Service identity:** services take the `userId` **only** from the internal JWT (`sub`), never from the body, query or URL.
- **Row Level Security:** every user-data table has `user_id` and enforced Row Level Security (`FORCE ROW LEVEL SECURITY`), and queries run inside `withUser()`. Each service has its own schema and a `NOBYPASSRLS` Postgres role.
- **Sign-in codes:** there are no user passwords. The 4-digit codes are hashed, expire after 15 minutes, are invalidated after 5 wrong attempts and are rate limited per email; sign-in responses do not reveal whether an account exists.
- **Sessions:** stored in the database (only a hash of the token) behind an `httpOnly`, `secure`, `sameSite=lax` cookie lasting 30 days. Sensitive actions are recorded in an audit log.
- **Browser hardening:** a Content-Security-Policy with a per-request nonce, `X-Frame-Options: DENY`, HSTS, `Cross-Origin-Opener-Policy: same-origin`, a restrictive `Permissions-Policy`, and a same-origin check on state-changing `/api` calls. The data export is sent with `no-store`.
- **Photos:** re-encoded to WebP without metadata and stored under `u/{userId}/`, with an ownership check. A photo whose analysis fails is deleted right away; with the 30-day setting, photos older than that are removed by the retention job.
- **Offline caching:** the service worker never caches `/api` or pages with user data.
- **Logs:** no emails, weights, meals or images (pino with redaction).
- **User control:** users can export their data and delete their account, which also deletes their photos.
