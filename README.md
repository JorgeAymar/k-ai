# K-AI

**Snap a photo. Know what you eat.**

K-AI is a private, invite-only, **mobile-first PWA** for tracking meals and calories.

- **Logging:** log a meal from a photo, by typing a description, or by dictating it by voice.
- **AI and nutrition data:** the AI identifies the dishes and estimates portions. The calories and macros come from nutrition databases; the model never makes them up.
- **Budgets:** each person gets a daily and a weekly calorie budget, with warnings before they go over.
- **Daily email:** a morning email summarizes yesterday and gives 3 health tips.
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
| **Sign in** | Email + password. The **first sign-in** also asks for a **4-digit code** sent by email; nobody is forced to create a password. Invited people sign in through the invitation link with a code, and later with **"Sign in with a code"**. Failed sign-ins lock the account for 15 minutes after 10 attempts. |
| **Admin** | The `ADMIN_EMAIL` account is the administrator. Its first password comes from `ADMIN_INITIAL_PASSWORD` in `.env`; the first sign-in also requires the 4-digit email code. |
| **Invitations** | Admins create invitations (optionally tied to an email address and **sent by email**), resend them, revoke them, and block or unblock users. Blocking signs the user out immediately. |
| **Onboarding** | Consent, then sex, height, weight, birth year, activity level and goal. The daily target uses Mifflin-St Jeor plus macro targets. A **welcome email** (designed in Google Stitch) is sent when the account is ready. |
| **Today** | Calories left in a ring, macro rings, weekly budget (7 × daily target, Monday to Sunday), today's meals and water. |
| **Log a meal** | Every meal is **saved as soon as the AI analyzes it** (nothing is lost if the review is skipped). Foods missing from the nutrition databases get an **AI calorie estimate**, marked as estimated. **Photo**, **text** or **voice** dictation in the user's language, or a manual search. Every item can be edited before saving, and a warning appears if the meal would exceed the daily or weekly budget. |
| **Diary** | Meal history by day and time. Meals can be edited (time, type, title) or deleted. |
| **Progress** | Weight chart, calories against the daily max, average macros and logging streak. |
| **Daily email** | At 8:00 in each person's time zone: a summary of yesterday plus 3 AI-generated tips, in their language. Users can turn it off in Profile or with the one-click unsubscribe link. |
| **Profile** | Profile photo (taken or chosen from the gallery, cropped to 256 px, metadata removed, private), language (EN / ES / PT), daily email, password, goals, photo retention, active sessions, data export (JSON) and account deletion. |
| **Privacy** | Versioned policy: users accept it again whenever it changes. Photos are re-encoded without EXIF/GPS. |

<p>
  <img src="docs/screenshots/describe.png" width="200" alt="Describe a meal">
  <img src="docs/screenshots/diary.png" width="200" alt="Diary">
  <img src="docs/screenshots/progress.png" width="200" alt="Progress">
  <img src="docs/screenshots/profile.png" width="200" alt="Profile">
</p>

<p>
  <img src="docs/screenshots/admin.png" width="200" alt="Admin">
  <img src="docs/screenshots/create-password.png" width="200" alt="Create password">
  <img src="docs/screenshots/login-es.png" width="200" alt="Spanish">
  <img src="docs/screenshots/login-pt.png" width="200" alt="Portuguese">
</p>

### Emails

<p>
  <img src="docs/screenshots/email-welcome.png" width="300" alt="Welcome email">
  <img src="docs/screenshots/email-daily.png" width="300" alt="Daily email">
</p>

All emails (access code, invitation, welcome and daily summary) are table-based HTML with inline styles, so they render well in Gmail, Outlook and iOS Mail. Each one is sent in the recipient's language.

## Design

- **Design system:** "K-AI Fresh": lime green on a light gray background, white cards without borders, large rounded corners, pill buttons and Inter type.

  | Role | Color | Hex |
  |---|---|---|
  | Primary (fills, rings, main button) | lime | `#9ACD3C` |
  | Text on primary | near black | `#141714` |
  | Green text and icons | olive | `#3F6B0F` |
  | Highlight cards, bars | pale lime | `#E5F4C8` |
  | Background | light gray | `#F2F3EF` |
  | Water | blue | `#2677BD` |
  | Protein / Carbs / Fat | red / orange / mint | `#EF5B4C` / `#F29A38` / `#2FBF8D` |
  | Budget warnings | orange | `#C2541C` |

  Lime is never used for text on white (low contrast); green text uses the olive token instead.
- **Tokens and Stitch screens:** the tokens live in `apps/web/src/app/globals.css`. The Stitch screens are listed in [design/README.md](design/README.md).
- **Look and feel:** no emojis, line icons, and 44 px touch targets. On desktop, the app is shown inside a phone frame.

## Architecture

```
browser (PWA) ──HTTPS──> nginx ──> web (Next.js 16: UI, auth, BFF)
                                      │  internal ES256 JWT (60 s)
            ┌───────────────┬─────────┼──────────────┐
       profile-svc    meal-log-svc   vision-svc    nutrition-svc
            └──── PostgreSQL 17 (schema + role + RLS per service) ────┘
                 Redis · SeaweedFS (S3-compatible photo storage)   Ollama · USDA FDC
cron ──every 15 min──> web /api/cron/daily-digest (daily email)
```

```
apps/web            Next.js 16 App Router: PWA, sign-in, i18n (src/i18n), emails, cron endpoint
apps/profile-svc    profile, targets, weight
apps/meal-log-svc   meals, water, history, stats
apps/vision-svc     photo/text → foods (Ollama), daily tips, photo storage
apps/nutrition-svc  local food table + USDA FoodData Central (cached)
packages/contracts  shared Zod schemas and target calculation
packages/db         Drizzle ORM: schemas, migrations, RLS, withUser(), admin seed
packages/service-kit  Hono base: internal JWT verification, headers, logging
infra/              docker-compose (base, dev, prod), Postgres init
scripts/            gen-keys, db-setup, verify (dev) and prod-setup (server)
```

**Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS v4, Hono, Zod v4, Drizzle ORM, PostgreSQL 17, Redis, SeaweedFS, sharp, jose, nodemailer, Ollama, pnpm, Turborepo, Docker, nginx.

### Internationalization

- **Dictionaries:** they live in `apps/web/src/i18n/dict/{es,en,pt}/`. Spanish is the source, and English and Portuguese are typed against it, so **a missing translation fails the build**.
- **Language choice:** the user's language is stored in `auth.users.locale`. Before sign-in it comes from the `kai_lang` cookie, falling back to the browser's `Accept-Language`.
- **The AI uses the user's language too:** food names, notes and daily tips come back in it.

## Local development

Requirements: Node 22, pnpm 10, Docker and Ollama.

```bash
cp .env.example .env          # set every secret, ADMIN_EMAIL and ADMIN_INITIAL_PASSWORD
./scripts/gen-keys.sh         # ES256 keys, .env.services, infra/s3/s3.json
pnpm install
pnpm infra:up                 # Postgres :55432, Redis :56379, S3 :8333 (127.0.0.1 only)
./scripts/db-setup.sh         # service role passwords, migrations, apps/web/.env.local
ollama pull qwen2.5vl:7b      # local model (or point OLLAMA_URL to a remote Ollama)
pnpm dev                      # web :3000, services :4001-4004
```

Without SMTP, access codes and links are printed to the console and shown in a "development mode" box on screen.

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

Deploy or update from your machine (set `VPS_HOST` and `SSH_PORT`):

```bash
rsync -az -e "ssh -p $SSH_PORT" --exclude node_modules --exclude .next --exclude '.env*' \
  --exclude infra/keys --exclude infra/s3/s3.json --exclude design ./ root@$VPS_HOST:/opt/k-ai/
ssh -p $SSH_PORT root@$VPS_HOST 'cd /opt/k-ai && ./scripts/prod-setup.sh'
```

`prod-setup.sh` is idempotent. It does the following:

1. Generates secrets and keys on first run.
2. Builds the image.
3. Sets the database role passwords.
4. Runs the migrations.
5. Applies the admin's initial password if the admin has none yet.
6. Starts every service, including the cron container.

Secrets on the server (mode 600, never in git):

| File | Contents |
|---|---|
| `.env` | DB/Redis/S3 passwords, `ADMIN_EMAIL`, `ADMIN_INITIAL_PASSWORD`, `APP_URL`, `SMTP_URL`, `MAIL_FROM`, `CRON_SECRET` |
| `.env.ollama` | `OLLAMA_BASE_URL`, `OLLAMA_API_KEY`, `OLLAMA_MODEL`, `OLLAMA_MODEL_FALLBACK`, `ALLOW_CLOUD_MODELS` |
| `.env.prod.*` | Generated by the script: do not edit by hand |

```bash
cd /opt/k-ai
docker compose -p k-ai -f infra/docker-compose.yml -f infra/docker-compose.prod.yml --env-file .env ps
docker logs -f k-ai-web-1
docker logs -f k-ai-cron-1          # daily email runs
```

## AI models

| Variable | Production value |
|---|---|
| `OLLAMA_URL` / `OLLAMA_BASE_URL` | `https://ollama.labshub.cc` |
| `OLLAMA_MODEL` (vision, text, tips) | `glm-5.3-flash:cloud`, about 4 s for text and about 8 s for a photo |
| `OLLAMA_MODEL_FALLBACK` | `kimi-k3.1-pro:cloud`, used automatically if the main model fails |
| `ALLOW_CLOUD_MODELS` | `true` |

- **Cloud models:** `:cloud` models process the image in Ollama's cloud, so they require `ALLOW_CLOUD_MODELS=true`. The privacy policy states this.
- **What gets sent:** only the image (without EXIF/GPS) or the text. The tips receive aggregated numbers only, never names or emails.
- **Fully local:** to keep everything on your own server, use `qwen2.5vl:7b` (the best local model in our benchmark) with `ALLOW_CLOUD_MODELS=false`.

## Security and privacy

- **Service identity:** services take the `userId` **only** from the internal JWT (`sub`), never from the body, query or URL.
- **Row Level Security:** every user-data table has `user_id` and enforced Row Level Security (`FORCE ROW LEVEL SECURITY`), and queries run inside `withUser()`. Each service has its own schema and a `NOBYPASSRLS` Postgres role.
- **Passwords:** stored with **scrypt** (random salt) and compared in constant time. Sign-in errors are generic, and accounts are locked temporarily after repeated failures. The 4-digit codes are hashed, expire after 15 minutes, and are invalidated after 5 wrong attempts.
- **Sessions:** stored in the database behind an `httpOnly`, `secure`, `sameSite=lax` cookie lasting 30 days. Changing the password closes the user's other sessions. Sensitive actions are recorded in an audit log.
- **Photos:** re-encoded to WebP without metadata and stored under `u/{userId}/`, with an ownership check.
- **Offline caching:** the service worker never caches `/api` or pages with user data.
- **Logs:** no emails, weights, meals or images (pino with redaction).
- **User control:** users can export their data and delete their account, which also deletes their photos.
