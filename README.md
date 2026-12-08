# K-AI

**Snap a photo. Know what you eat.**

K-AI is a private, mobile-first PWA to log meals and stay within a daily and weekly calorie budget. AI identifies the food and estimates portions; calories and macros come from nutrition data (a local food table and USDA FoodData Central), with a clearly marked AI estimate only when a food is not found. Available in English, Spanish and Portuguese. Only authorized people can sign in.

Production: **https://k-ai.labshub.cc**

<p>
  <img src="docs/screenshots/today.png" width="160" alt="Today">
  <img src="docs/screenshots/scan.png" width="160" alt="Log a meal">
  <img src="docs/screenshots/review.png" width="160" alt="Review">
  <img src="docs/screenshots/chat.png" width="160" alt="Nutritionist assistant">
  <img src="docs/screenshots/progress.png" width="160" alt="Progress">
</p>

## Features

Navigation: **Today · Assistant · Log · Progress · Profile** (no Assistant tab when the chat is off).

**Logging**
- Photo, text or voice. A photo can carry a note about the dish ("fried in oil, with mayonnaise").
- Voice is transcribed by the browser; K-AI receives only the text.
- Photo analyses are limited to 10 per day (20 for admins).

**Review**
- Edit foods and grams, or use **×2, ×3, ×½**, then **Guardar** (save).
- Warns when a meal would exceed the daily or weekly budget.
- Saved meals can be edited or deleted later.

**Today**
- Week strip with kcal per day, calories left, macros, weekly budget and water.
- Meal types: breakfast, lunch, **once** (the Chilean afternoon meal), dinner and snack.

**Progress and weight**
- Calories against your maximum, macros, streak and weight history.
- Logging your latest weight recalculates the daily and weekly maximum.

**Nutritionist assistant**
- Chat about nutrition and your own records, with server-side history.
- 10 questions per day (20 for admins). Off unless `CHAT_ENABLED=true` (on in production).

**Emails and push**
- Sign-in code, welcome email and a morning summary with AI tips.
- Optional morning and evening push notifications.
- Apart from the sign-in code, email goes only to people who have signed in. The daily email can be turned off.

**Admin**
- Authorize, block or delete people, and unlock a locked account.
- Generate a single-use backup access code.
- Browse the activity log.

<p>
  <img src="docs/screenshots/login.png" width="160" alt="Sign in">
  <img src="docs/screenshots/comida.png" width="160" alt="Meal detail">
  <img src="docs/screenshots/profile.png" width="160" alt="Profile">
  <img src="docs/screenshots/admin.png" width="160" alt="Admin">
  <img src="docs/screenshots/email-daily.png" width="220" alt="Daily email">
</p>

## Privacy and security

- **Sign-in:** only a 4-digit code (or link) emailed to an authorized address (plus the admin backup code); no passwords. Codes expire after 15 minutes by default and work once. Sessions last 30 days.
- **Lockout:** 10 failures in 30 minutes block that email and IP pair; 40 failures in 24 hours lock the account.
- **Isolation:** each service has its own database schema and role; user data is protected by PostgreSQL Row Level Security, and services take the user id only from the internal token.
- **AI:** cloud models require `ALLOW_CLOUD_MODELS=true`. The assistant's tools are read-only and limited to the signed-in person. It uses `@anthropic-ai/sdk` only as a client for Ollama's compatible `/v1/messages`; nothing is sent to Anthropic. Web search exists but is off.
- **Photos:** re-encoded without EXIF/GPS metadata.
- **Control:** versioned consent (currently 1.5), data export, account deletion and an audit log.

Details: [docs/privacy-security.md](docs/privacy-security.md).

## Architecture

```
PWA ──> nginx ──> web (Next.js 16: UI, auth, BFF)
                    │ short-lived internal JWT
          profile · meal-log · vision · nutrition   (Hono services)
                    │
          PostgreSQL · SeaweedFS (photos) · Ollama · USDA
cron ──> web (daily email, push, retention)
```

`apps/` holds the web app and the four services, `packages/` the shared contracts, database and service base, `infra/` Docker Compose, and `scripts/` setup and deployment.

## Local setup

Requires Node 22, pnpm 10, Docker and Ollama. The database script is written for macOS.

```bash
cp .env.example .env     # change every secret and set ADMIN_EMAIL
./scripts/gen-keys.sh
pnpm install
pnpm infra:up
./scripts/db-setup.sh    # migrations and apps/web/.env.local
ollama pull qwen2.5vl:7b
pnpm dev                 # http://localhost:3000
```

With `APP_ENV=dev` and no SMTP, the sign-in code is shown on screen.

## Configuration

Start from [.env.example](.env.example). Locally, the setup scripts copy only the basic settings into `apps/web/.env.local` and `.env.services`; add other web or service options to those files (both are rewritten when the scripts run again).

| Variable | Default | Purpose |
|---|---|---|
| `APP_ENV` | `dev` locally | `dev`, `qa` or `prod` |
| `APP_URL`, `ADMIN_EMAIL` | | Public URL and administrator account |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD` | | Infrastructure credentials |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_ENDPOINT`, `S3_BUCKET` | bucket `kai-photos` | Photo storage |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | port 587 | Outgoing mail (`SMTP_URL`, `MAIL_FROM` also accepted) |
| `CRON_SECRET` | | Protects the scheduled endpoints |
| `OLLAMA_BASE_URL`, `OLLAMA_API_KEY` | local Ollama | Model server (`OLLAMA_URL` also accepted) |
| `VISION_MODEL`, `OLLAMA_MODEL_FALLBACK` | `qwen2.5vl:7b` in `.env.example`, none | Main and backup model |
| `TEXT_MODEL_LOCAL`, `TIPS_MODEL` | | Optional models for text and tips |
| `ALLOW_CLOUD_MODELS` | `false` | Permit cloud models |
| `USDA_API_KEY` | `DEMO_KEY` | Nutrition data |
| `MAX_PHOTOS_PER_DAY`, `MAX_PHOTOS_PER_DAY_ADMIN` | 10, 20 | Photo analysis limits |
| `CHAT_ENABLED`, `CHAT_MODEL` | `false`, `gemma4:31b-cloud` | Assistant; the default model needs cloud models allowed |
| `MAX_CHAT_MESSAGES_PER_DAY`, `MAX_CHAT_MESSAGES_PER_DAY_ADMIN` | 10, 20 | Question limits |
| `CHAT_HISTORY_ENABLED`, `CHAT_HISTORY_RETENTION_DAYS`, `CHAT_HISTORY_MAX_CONVERSATIONS` | `true`, 180, 100 | Chat history |
| `WEB_SEARCH_ENABLED`, `SEARXNG_BASE_URL` | `false`, none | Assistant web search (SearXNG if set, else Ollama) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | | Push notifications |
| `DIGEST_HOUR`, `EVENING_EMAIL_HOUR`, `PUSH_MORNING_HOUR`, `PUSH_EVENING_HOUR` | 8, 20, 8, 20 | Local send hours (morning and evening email, push) |
| `BACKUP_CODE_ENABLED`, `BACKUP_CODE_TTL_MINUTES` | `true`, 15 | Admin backup codes |
| `AUDIT_RETENTION_DAYS` | 365 | Activity log retention |

Timeouts, size limits and other tuning options are in `.env.example` and the service code.

## Deployment

Production runs on Docker Compose behind nginx. Updates are **blue/green with zero downtime**, run on the server:

```bash
scripts/deploy-bluegreen.sh all        # check, backup, migrate, start, verify, switch
scripts/deploy-bluegreen.sh finalize   # after observing the new version
scripts/deploy-bluegreen.sh rollback   # instead of finalize, to go back
```

Read the [deployment runbook](docs/despliegue-zero-downtime.md) first. `scripts/prod-setup.sh` is for a first install only; never run it on a live stack.

## Tests

```bash
pnpm typecheck
pnpm test                                  # Vitest
pnpm --filter ./apps/web test:unit         # Jest (web)
./scripts/verify.sh                        # security and isolation checks
cd tests/e2e && npm install && npm test    # Playwright, with the dev server running
```

Chat tests also need `E2E_CHAT=1` and the app started with `CHAT_ENABLED=true`.

## Documentation

Most documents are in Spanish. Start at the [index](docs/README.md).

- [Architecture](docs/architecture.md), [API](docs/api.md), [data model](docs/data-model.md)
- [Sign-in](docs/auth.md), [meal logging](docs/meal-logging.md), [emails](docs/emails.md), [i18n](docs/i18n.md)
- [Privacy and security](docs/privacy-security.md), [traceability](docs/traceability.md)
- [Operations](docs/operations.md), [zero-downtime deployment](docs/despliegue-zero-downtime.md)
- [User guide](docs/user-guide-es.md), [design](design/README.md)

## Credits

Photos from [Pexels](https://www.pexels.com); sources in [docs/CREDITS.md](docs/CREDITS.md). Nutrition data includes [USDA FoodData Central](https://fdc.nal.usda.gov).
