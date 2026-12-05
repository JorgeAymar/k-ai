# QA phases 4–5: database, bug fixes, usability, hardcoded values, responsive

Date: 2026-12-05 · Scope: `packages/db`, `apps/*-svc`, `apps/web` · Checks: `apps/web: npx tsc --noEmit -p .` OK, `pnpm typecheck` OK (7/7), `pnpm test` OK (5/5 tasks), `apps/web: npx jest` 277/277 OK.

## Part A — Database audit

### Indexes found (already correct)
| Table | Query pattern | Index |
|---|---|---|
| meal_log.meals | `user_id` (RLS) + `local_date` (=, BETWEEN, <=) | `meals_user_day (user_id, local_date)` |
| meal_log.meal_items | `meal_id IN (…)` / `= ?` | `items_meal (meal_id)` |
| meal_log.water | `user_id + local_date` | unique `water_user_day` |
| profile.weights | `user_id + date` (ORDER BY date DESC, range) | unique `weights_user_date` |
| profile.targets | `user_id`, ORDER BY `from_date` DESC | `targets_user_from` |
| vision.jobs | `user_id`, `created_at` | `jobs_user_created` |
| auth.sessions | `token_hash` / `user_id` | unique `token_hash`, `sessions_user_idx` |
| auth.audit_log | `actor_id, at` | `audit_actor_idx` |
| auth.invites | `code_hash` | unique `code_hash` (table holds a few dozen rows; `ORDER BY created_at LIMIT 50` needs no index) |
| auth.users | `email` | unique |

### Added
- **`auth.login_tokens.created_at`** (`timestamptz NOT NULL DEFAULT now()`) and index **`login_tokens_email_created_idx (email, created_at)`**.
  Why: `login_tokens` is filtered by `email` in every code flow (`issueCode` invalidation, `verifyCode` lookup), and it is now the persistent store for per-email rate limits (codes issued in 15 min, failed codes in 24 h; see H-01/H-02). Without the index these were sequential scans over a table that only grows. `EXPLAIN` confirms an Index Scan on both conditions.
  Migration: `packages/db/migrations/0010_login_tokens_rate_limit.sql`, generated with `drizzle-kit generate --name login_tokens_rate_limit` and applied locally with `src/migrate.ts`. The diff has only the column and the index, and no RLS policy changed.
- **Cleanup of expired rows**: `purgeExpiredAuthRows()` in `apps/web/src/lib/retention.ts` deletes expired `sessions` and `login_tokens` older than 2 days. It runs from the photo-retention cron route. Before this, both tables grew without limit.

### Other findings (no change needed or deliberately not changed)
- **Foreign keys**: in `auth`, FKs exist (`invites.created_by/used_by`, `sessions.user_id` cascade, `login_tokens.invite_id`). There are no FKs from service schemas to `auth.users`, on purpose: each service has its own schema and role, and on account deletion every service gets a `DELETE /v1/me`. `audit_log.actor_id` has no FK so the log survives deletion. That is intended.
- **N+1 queries**: none in services. `/v1/days/:date` fetches items in one `IN (…)`, and `/v1/history` uses a grouped JOIN. The per-user loops in `runDailyDigest` and `runPhotoRetention` call services once per user. That is required by design (each call uses that user's internal JWT and RLS), so it is not an N+1 query.
- **Unbounded queries** (left as they are and documented): admin user list (`admin/page.tsx`, small family app); `/v1/export` (the user's own complete data, by definition); `/v1/stats` has no maximum range (callers ask for ≤ 7–30 days; a cap of about 400 days is a possible future hardening); `runDailyDigest` loads all candidate users every 15 min (fine for tens of users).
- **Normalization**: `meals` has no stored totals; totals are computed from `meal_items`. `water` is one row per user per day. No issues found.

## Part B — Reported bugs

| # | Status | Root cause | Fix |
|---|---|---|---|
| 1 Photo retention 30d never enforced | **Fixed** | `photo_retention='30d'` was stored but nothing acted on it. | New `POST /v1/photos/expire` in **meal-log-svc** (`apps/meal-log-svc/src/index.ts:200`, clears `photo_key` on that user's meals with `created_at < before`, under RLS) and in **vision-svc** (`apps/vision-svc/src/index.ts:148` plus `deleteUserPhotosBefore` in `storage.ts`: deletes objects under `u/{userId}/` older than `before`, never the avatar, and refuses `before` values newer than 24 h as a safety guard). Orchestrated by `apps/web/src/lib/retention.ts` (`runPhotoRetention`): for every user whose retention is not `forever`, it calls both services **with that user's own internal JWT**, so services still take the userId only from the token. The `none` users are included to sweep orphaned photos. Exposed at `apps/web/src/app/api/cron/photo-retention/route.ts` (CRON_SECRET bearer; shared check in `src/lib/cron-auth.ts`, also used by `daily-digest`). The cron container (`infra/docker-compose.prod.yml:59-65`) now also calls it every 6 h. Verified locally: 200 with `{users:12,…,failed:0}`; a wrong secret gets 401. |
| 2 Budget warning double-counts the auto-saved meal | **Fixed** | The meal is auto-saved before review, so `dayConsumed` and `weekConsumed` already include it, and `BudgetCheck` added `meal` again. | `getBudget(user, date, excludeMealId)` subtracts that meal's kcal from its day (`apps/web/src/lib/budget.ts:29-42`). `/api/budget?exclude=<uuid>` (`api/budget/route.ts:10-13`). The review page sends `draft.meal_id` (`revisar/page.tsx`, budget `useEffect`). |
| 3 Privacy texts inaccurate with cloud models / AI estimates | **Fixed** | Texts said "processed on your server / not sent to third parties", but production uses Ollama cloud (`ALLOW_CLOUD_MODELS=true`). The policy also said the AI never invents calories, but AI estimates are now used, marked "estimated". | es/en/pt `log.ts:4,58` (`privateBadge`, `privacyNote`), `profile.ts:35` (`bannerText`), `auth.ts` privacy `ai` section and consent `aiBody` (mention AI estimates marked "estimated"), policy version text changed to 1.3. **`CONSENT_VERSION` bumped 1.2 → 1.3** (`apps/web/src/lib/consent.ts`), so **all users will see `/consentimiento` and must accept again**. |
| 4 verify.sh calls `/v1/whoami` | **Fixed** | The endpoint was removed. | `scripts/verify.sh:22-33` now uses `/v1/profile`: no token gives 401; a valid token for a user with no data gives 200 with `profile:null` (`?userId=otro` is ignored); a tampered token gives 401. |
| 5 `.env.example` out of date | **Fixed** | Unused `TEXT_MODEL`, `AUTH_SECRET`, `INTERNAL_JWT_*_PATH`; missing web variables. | `.env.example` rewritten with names and placeholders only. `APP_ENV` stays at the top. Added `APP_URL`, `SMTP_URL`, `MAIL_FROM`, `CRON_SECRET`, `DIGEST_HOUR`, `ALLOW_CLOUD_MODELS`, `S3_*`. Optional `TEXT_MODEL_LOCAL`, `TIPS_MODEL`, `OLLAMA_MODEL_FALLBACK` and `OLLAMA_API_KEY` are **commented out**, because an empty value would override the `??` fallback in `ollama.ts`/`tips.ts`. |
| 6 Code sign-in ignores password lockout | **Fixed** | `requestLink`, `verifyCode` and `issueCode` never read `users.locked_until`. | `apps/web/src/app/login/actions.ts`: `requestLink` does not issue a code while locked (generic response, see H-03); `verifyCode` returns the lock message while locked (≈line 114). Remaining gap: a magic link issued **before** the lock can still be redeemed in `auth/verify/actions.ts` (15-min TTL). Left as is. |
| 7 error.tsx always says "the app was updated" | **Fixed** | One generic screen for every error. | `apps/web/src/app/error.tsx`: "updated / reload" only for `UnrecognizedActionError`, `ChunkLoadError` or a "Server Action … was not found" message. Otherwise it shows a generic localized error with a **Reintentar** button and a digest reference. It uses Next 16.5's `retry()` prop, the documented successor of `reset()` (see `node_modules/next/dist/docs/.../error.md`). New keys `common.failed.{title,body,ref}` in es/en/pt. |
| 8 Stale comments | **Fixed** | Comments claimed a forced password change and Redis rate limiting. | `packages/db/src/seed-admin.ts:1-5`, `scripts/prod-setup.sh:78`, `apps/web/src/app/(app)/layout.tsx:10`, `packages/db/src/schema/auth.ts` (`mustChangePassword` comment), `login/actions.ts` rate-limit comment. The unreachable `redirect(u.mustChangePassword ? "/crear-clave" : "/")` became `redirect("/")`. |
| 9 Failed analyses leave the photo in storage | **Fixed** | The `catch` branch in `/v1/analyze` only logged. | `apps/vision-svc/src/index.ts:56`: `deletePhoto(photoKey)` on failure (best effort, logged). The retention sweep also removes any leftovers. |

### Extra scope (coordinator): login security and autosave
| ID | Status | Fix |
|---|---|---|
| H-01 brute force on the 4-digit code across tokens | **Fixed** | `codeFailures24h(email)` = `SUM(attempts)` over that email's `login_tokens` in the last 24 h (persistent, indexed). After a wrong code, if the total is ≥ 10: all open tokens are invalidated, `users.locked_until = now + 60 min` (`CODE_LOCK_MINUTES`), and `audit(…, "login_code_locked")` is written. While the total is ≥ 10, `requestLink`, `verifyCode` and the first-login code path refuse (`login/actions.ts` ≈ lines 67, 117, 128, 190). |
| H-02 in-memory limiter | **Fixed** | Per-email limits now live in the DB: at most 5 codes issued per email per 15 min (`codesIssuedRecently`, counts `login_tokens.created_at`). Refused requests create no row, so the block always ends 15 min after the 5th code. The per-IP limits stay in memory, but `limited()` no longer records rejected hits, so retries cannot extend a block indefinitely (`login/actions.ts:27`). The separate in-memory `first:` and `pw:` per-email limits were removed: the DB limits and the persistent password lockout (10 failures → 15 min) cover them. |
| H-03 account enumeration | **Fixed** | `requestLink` returns the same `{ok:true}` ("If this email has access to K-AI, we sent a 4-digit code to …", new `codeSentPrefix` es/en/pt) for unknown, blocked or locked emails, for rate-limited emails, and when no invite was given. Specific errors remain only when an invite code was supplied. In `loginWithPassword`, an account with no password returns the same `badCredentials` as a wrong password. Every bad-credentials response carries the same shape, and the text now suggests signing in with a code. scrypt still runs on every attempt, so timing stays constant. **Residual**: after 10 wrong passwords an existing account shows the lock message and a non-existent one does not. This oracle is rate-limited per IP; not changed. |
| H-04 autosave fallback | **Fixed** | `revisar/actions.ts:50-63`: PUT → POST only on **404**; any other error returns `saveFailed` (no duplicate meals). `discardMeal` (`:73-83`) only redirects when the DELETE succeeds or returns 404; otherwise it returns the new `log.review.discardFailed` (es/en/pt), which the review page shows. |

## Part C — Usability, hardcoded values, responsive

### Fixed
- Pinch zoom was disabled (`maximumScale: 1`), which fails WCAG 1.4.4. It is removed (`app/layout.tsx`). Inputs are 16px, so iOS still does not auto-zoom on focus.
- Touch targets: login language buttons went from 36px to 44px high (`login/page.tsx:22`). The privacy-policy link was 15px high and now has a ≥ 39px tap area (`:45`). The PWA banner close button went from 32px to 44px (`components/pwa.tsx:41`).
- Error screen: `role="alert"`, decorative icons `aria-hidden`, and real retry (item 7).
- Login code step: wording is accurate for anti-enumeration (H-03). Failed discards now show feedback instead of failing silently (H-04).

### Hardcoded values
- Theme color `#F2F3EF` was duplicated in `layout.tsx` and `manifest.ts`. It is now `THEME_BG` in `src/lib/theme.ts`, documented as mirroring `--color-bg` (metadata cannot use CSS variables).
- Literal `kcal` and `g` units are now `t.common.kcal` / `t.common.grams` (`comida/[id]/editor.tsx:65,71,74`, `components/meal-card.tsx:37`).
- The CRON auth check was duplicated and is now shared (`lib/cron-auth.ts`).
- Reviewed and left as is: the USDA API URL (public constant), the Ollama default `127.0.0.1:11434` (env override exists), the default timezone `America/Mexico_City` (DB default plus `lib/login.ts`), and the invite placeholder `KAI-XXXX-XXXX` (format, not language).
- **Pending**: `manifest.ts` name and description are hardcoded in Spanish (could come from `getDictFor(DEFAULT_LOCALE)`). `password-form.tsx` duplicates `MIN_PASSWORD = 8` because `lib/password.ts` is `server-only` (a small shared constants module would fix it). Service error messages (`HTTPException` texts in vision-svc) are in Spanish, but web maps them to i18n texts.

### Pending (larger, not done here)
- Back buttons on several screens are 40×40 (`size-10`, 9 places). That passes WCAG 2.5.8 (24px) but not the 44px Apple HIG / WCAG AAA target.
- Magic links issued before an account lock can still be redeemed (item 6 residual).
- The lock-message enumeration oracle in password sign-in (H-03 residual).
- `/v1/stats` could cap the date range.

### Responsive (Playwright, Chromium, `/login`)
| Viewport | Result |
|---|---|
| 390×844 | Full-width mobile layout, no horizontal overflow. |
| 820×1180 (tablet) | `.app-shell` phone frame 430px wide, centered (x = 195), rounded with shadow; content fits; footer at the bottom of the frame. |
| 1440×900 (desktop) | Frame 430×852, centered (x = 505); content scrolls inside the frame as designed; no overflow. |

Functional check: requesting a code for `nobody-qa@example.com` shows the generic "If this email has access to K-AI…" code screen, and no email is sent. Screenshots are in `/private/tmp/claude-501/s/986692553742/scratchpad/qa/shots/`.
