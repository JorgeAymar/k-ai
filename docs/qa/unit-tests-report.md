# K-AI: unit test report (Jest)

**Date:** 2026-12-05 · **Result:** 277/277 tests pass (100 %) across 9 suites · **App bugs fixed:** 2

## 1. Framework and configuration

| Item | Value |
|---|---|
| Runner | Jest 30 (`jest`, `@types/jest`), devDependencies of `apps/web` |
| Transform | `@swc/jest` + `@swc/core`. TypeScript and the ESM-only `jose` are compiled to CommonJS. `transformIgnorePatterns` lets `jose` through under pnpm's `.pnpm/` layout. |
| Config | `apps/web/jest.config.mjs`. `rootDir` is the monorepo root, so coverage also counts `packages/contracts`. |
| Module mapping | `server-only` → `tests/unit/support/empty.ts`; `@/…` → `apps/web/src/…`; `@kai/contracts` → `packages/contracts/src/index.ts` |
| Environment | `node`. `tests/unit/support/setup-env.ts` creates a **new EC P-256 key on each run** (`INTERNAL_JWT_PRIVATE_KEY`). The repo holds no real key or secret. |
| Fixtures | `tests/unit/support/fixtures.ts`. E-mail addresses use the reserved `.test` TLD (`TEST_EMAIL_DOMAIN` can override it). The tests have no hardcoded URLs. Test passwords are generated at runtime. |
| Scope | Only `apps/web/tests/unit/**/*.test.ts` (E2E in `tests/e2e` is not touched or run). |
| Scripts | `pnpm --filter web test:unit` · `pnpm --filter web test:unit:coverage` |
| Typecheck | `cd apps/web && npx tsc --noEmit -p .` passes (no tsconfig change was needed; `@types/jest` provides the globals). |
| Existing tests | Root `pnpm test` (vitest in the services): 5/5 turbo tasks succeed (nutrition-svc 6/6, vision-svc 6/6; profile/meal-log have no tests). Nothing was deleted. |
| Lint | `eslint jest.config.mjs tests/unit` passes. |

## 2. Suites and cases

Status key: PASS = passed the first time. FIXED = failed at first because of an app bug, which was fixed (see section 3).

### password.test.ts (`src/lib/password.ts`): 23 PASS
- hash → verify round trip; hash format `scrypt$32768$8$1$salt$hash`; the hash never contains the plaintext
- wrong password and changed case → false
- random salt: the same password gives 2 different hashes, and both verify
- `null` / `undefined` / `""` stored hash → false (dummy work is still done)
- malformed or foreign-algorithm hash (`bcrypt$…`, empty salt/hash) → false
- NFKC normalisation (full-width chars, composed vs. decomposed accent)
- unicode password (ñ, emoji, ç/ã)
- `passwordProblem` length boundaries: 0/1/7 → short, 8/9/127/128 → null, 129/500 → long
- weak (letters only, digits only, symbols plus digit, letters plus symbols)
- letters from any script (Latin, Cyrillic, CJK) are accepted
- length is counted in UTF-16 units (an emoji counts as 2), documented as current behaviour
- email rule: case-insensitive; local parts shorter than 3 chars are ignored; missing or empty email is ignored
- rule order (short/long are checked before weak/email)

### crypto.test.ts (`src/lib/crypto.ts`): 19 PASS + 1 FIXED
- `loginCode`: 2000 draws are all `^\d{4}$`; leading-zero padding for 0/7/42/999/9999 (with `randomInt` mocked); `randomInt(0, 10000)` range
- `codeHash`: stable for the same token+code, different across tokens and codes, 64 hex chars, equals `sha256("id:code")`
- `sha256`: known vectors ("" and "abc"), unicode hashed as UTF-8
- `safeEqual`: equal/unequal/empty, different lengths do not throw, **same UTF-16 length but different UTF-8 byte length does not throw (FIXED)**
- `normalizeCode`: trims and uppercases
- `randomToken`: base64url, 43 chars = 32 bytes, custom byte length, 5000 draws with no collision and all 64 alphabet characters seen
- `inviteCode`: `KAI-XXXX-XXXX` with no ambiguous characters (500 draws)

### resolve.test.ts (`src/lib/resolve.ts`, `svc` mocked with `jest.mock("@/lib/svc")`): 14 PASS
- empty list → `[]` and nutrition-svc is not called
- request body sent to `/v1/resolve`
- DB hit: uses the DB `per_g` and `food_ref`, ignores `est_100g`, no `estimated` flag
- grams rounded (150.4 → 150, 150.5 → 151)
- miss with `est_100g` → `estimated: true`, `food_ref: "ai-estimate"`, `per_g` = value / 100
- macros whose sum exceeds 100 g/100 g are scaled so the sum is exactly 1 g/g, with proportions kept
- clamps: kcal 5000 → 9 kcal/g; fat 400 → 1 g/g; a sum of exactly 100 is not rescaled
- miss with no estimate, kcal 0, or NaN kcal → `unknown: true`, all per_g values 0
- nutrition-svc rejects → every item still resolves (estimated or unknown)
- short response array: order is kept and each item uses the right fallback
- property test: 300 random valid estimates → 0 < kcal ≤ 9, macros ≥ 0, Σ ≤ 1

### dates.test.ts (`src/lib/dates.ts`): 64 PASS
- `todayIn`: local day vs. UTC day (Mexico City, Tokyo); format; invalid time zone throws RangeError
- `addDays`: 14 cases (month and year ends, leap years 2024, US and EU DST dates, ±365/366, 0, negative)
- `offsetIn`: UTC, Mexico City (no DST), New York in winter and summer, Kolkata +05:30, São Paulo
- `zonedIso`: 10 cases including the NY spring-forward and fall-back days and Sydney's southern-hemisphere DST; each is checked by a **round trip** through `nowIn`; the ambiguous fall-back hour gives one of the two valid offsets
- `nowIn`: local date/time; midnight is `00:00`, never `24:00`
- `timeIn`, `dayLabel` (Today/Yesterday/long date in es and en)
- `mealTypeFor`: explicit table for hours 0-23 plus boundary checks (10/11, 15/16, 21/22)

### budget.test.ts (`src/lib/budget.ts`, `svc` mocked): 19 PASS
- `weekRange` (Monday-Sunday): Mon, Wed, Sat, Sun, week crossing a year, leap day
- `getBudget`: service calls; on plan; under plan (per-day value capped at the daily limit, plus `underPlanKcal`); over plan (per-day value reduced, never below 0); default of 2000 kcal when there is no target; Sunday → 1 day left, Monday → 7; default date = today in the user's time zone (fake timers); errors propagate
- `excludeMealId` (added by another agent while this work ran): subtracts the meal from its own day, URL-encodes the id, clamps at 0, other days unaffected, failed lookup → stats used unchanged, no lookup when no id is given

### digest.test.ts (`src/lib/digest.ts`, db/mail/svc/budget mocked): 19 PASS
- `ruleTips`: on target, no meals, over target (kcal interpolated), boundaries at exactly 110 % and 70 % of target, protein below 80 % (96 g vs. 95 g out of 120), water below target, at most 3 tips, no leftover `{placeholder}` in es/en/pt, output always valid against `DailyTips`
- unsubscribe token: sign → verify returns the userId; claims checked (iss/aud/p and a 60-day exp); key with escaped `\n` as stored in `.env`; tampered payload or signature → null; token signed with another key → null; wrong audience (service token), wrong purpose, or expired → null; garbage and `alg: none` → null

### i18n.test.ts (`src/i18n`): 26 PASS + 1 FIXED
- es has more than 100 keys; **en and pt have exactly the same key paths as es** (no missing or extra keys)
- every leaf in all 3 locales is a non-empty string
- **the `{placeholders}` match es in every string** of en and pt
- `fmt`: known and repeated vars, unknown vars kept, empty input, values containing `$&` / `$1` inserted literally, 0 as a value, **prototype keys such as `{toString}` are not treated as variables (FIXED)**
- `LOCALES`, `DEFAULT_LOCALE`, `INTL`, `LOCALE_LABEL`; `isLocale` with bad inputs; `fromAcceptLanguage` with 10 headers (pt-BR, en-US, upper case, fallback order, `*`, empty, null/undefined, spaces)

### contracts.test.ts (`packages/contracts`): 65 PASS
- `VisionItem` with and without `est_100g`; `est_100g` bounds (900 kcal, 100 g) and missing fields; 8 invalid cases (grams 0, negative or over 3000, confidence out of range, empty or missing names, grams as a string); grams 3000 and confidence 0/1 accepted; `VisionResult` max 20 items
- `MealCreate`: valid (with `user_edited` defaulting to false); `Z` and `+05:30` offsets; 12 invalid cases (no offset, space separator, local_date with a time, month 13, **Feb 30**, **Feb 29 in a non-leap year**, short date, missing date, bad type/source, title too long); leap day 2028-02-29 accepted; items min 1 / max 30 (0 and 31 rejected); 16 item cases (grams 0/0.1/3000/3001, negative kcal/protein/carbs/fat, all-zero macros, name 0/120/121, food_ref 81, ai_confidence 1.5, NaN, Infinity)
- `ProfileInput`: 18+ evaluated at parse time, year 1899 and a non-integer year rejected, 8 out-of-range cases
- `DaySummary`: kcalTarget minimum of 800
- `computeTargets` (Mifflin-St Jeor), values worked out by hand:
  - F, 30 y, 165 cm, 70 kg, moderate, lose 0.5 kg/wk → 1650 kcal / P126 / F46 / C183
  - M, 36 y, 180 cm, 80 kg, active, maintain → 3020 / P144 / F84 / C422
  - M, 26 y, 175 cm, 70 kg, light, gain 0.5 kg/wk → 2570 / P140 / F71 / C343
  - safe floor: F → 1200 kcal (P81 / F33 / C145), M → 1500
  - weekly rate above 1 kg is clamped to 1; activity multipliers are ordered; kcal is a multiple of 10; macros add up to kcal within ±10; carbs are never negative

### revisar-actions.test.ts (`src/app/(app)/revisar/actions.ts`): 26 PASS
`ItemCheck` **is not exported**. It is a `const` inside a `"use server"` module, and such a module may only export async functions, so exporting it would mean a refactor. It is therefore tested **through the public `saveMeal` action**, with `requireUser`, `svc`, `getI18n`, `next/navigation` and `next/cache` mocked. No app code was changed for this.
- accepted: pure fat (100 g / 900 kcal), the edge of the 9.2 kcal/g + 1 margin, the edge of the macro + 0.5 g margin, water (all zeros), 3000 g
- rejected (returns `invalidItems`, nothing persisted): negative kcal/protein/carbs/fat, 0 g, 3001 g, kcal denser than fat, one macro heavier than the food, macros summing to more than the weight (×1.02 + 1), NaN
- invalid date/time (`24:00`, Feb 30) → `invalidWhen`; future meal → `futureWhen`; empty item list → `invalidMeal`
- persistence: with a `meal_id` → PUT only; PUT 404 → POST; **PUT 500 → `saveFailed` and no duplicate POST**; non-UUID `meal_id` ignored; retention `none` → `photo_key` not stored and the photo DELETEd
- `discardMeal`: 404 is treated as already deleted (redirect); 5xx → `discardFailed` with no redirect; a non-UUID id throws before any call

## 3. Failures, root causes and fixes

| # | Test | Root cause | Fix (app code) |
|---|---|---|---|
| 1 | `crypto › safeEqual › does not throw when string lengths match but UTF-8 byte lengths differ` | `safeEqual` compared **UTF-16 string lengths** and then called `timingSafeEqual` on the UTF-8 buffers. With non-ASCII input (`"ñ"` vs `"n"`, both length 1, buffers of 2 and 1 bytes) it threw `RangeError: Input buffers must have the same byte length` instead of returning false. Today's only caller (login code hash, hex vs. hex) cannot hit this, but the helper is generic and its failure is a thrown exception (a 500) instead of a mismatch. | `apps/web/src/lib/crypto.ts:18-22`: build both buffers first and compare `x.length === y.length` (bytes) before calling `timingSafeEqual`. |
| 2 | `i18n › fmt › does not treat prototype keys as vars` | `fmt` used `k in vars`, which is also true for inherited `Object.prototype` members. A `{toString}` or `{constructor}` placeholder with no value became `"function toString() { [native code] }"` instead of being left as is. | `apps/web/src/i18n/locales.ts:22`: `k in vars` → `Object.prototype.hasOwnProperty.call(vars, k)`. |

No test had to be corrected for a wrong expectation. All other cases passed on the first run. Both fixes are one-line or one-expression changes and do not change behaviour for valid inputs (tsc and the full suite pass).

## 4. Observations (not changed)
- `mealTypeFor`: hours 0-10 map to `breakfast`, so a 01:00 meal is suggested as breakfast. This looks like a product decision, not a bug; it is covered by an explicit table test.
- `passwordProblem` counts UTF-16 code units, so `"a1🙂🙂🙂"` (5 visible characters) passes the 8-character minimum. This is acceptable because scrypt hashes the full string; noted for product.
- `ruleTips` with `kcalTarget = 0` would give the "under" tip, but `DaySummary` requires `kcalTarget ≥ 800`, so this cannot happen.
- `budget.ts` and `revisar/actions.ts` were changed by other agents while this work ran (`excludeMealId`, PUT/404 handling, `SvcError`). Tests were added for the new behaviour, and all pass on the current code.

## 5. Coverage (`pnpm --filter web test:unit:coverage`, v8 provider)

```
--------------------------------|---------|----------|---------|---------|-----------------------
File                            | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
--------------------------------|---------|----------|---------|---------|-----------------------
All files                       |   90.69 |     96.7 |   86.04 |   90.69 |
 apps/web/src/app/(app)/revisar |   96.59 |    97.22 |   66.66 |   96.59 |
  actions.ts                    |   96.59 |    97.22 |   66.66 |   96.59 | 16-18
 apps/web/src/i18n              |     100 |      100 |     100 |     100 |
  index.ts                      |     100 |      100 |     100 |     100 |
  locales.ts                    |     100 |      100 |     100 |     100 |
 apps/web/src/lib               |   84.17 |    95.96 |   85.29 |   84.17 |
  budget.ts                     |     100 |      100 |     100 |     100 |
  crypto.ts                     |     100 |      100 |     100 |     100 |
  dates.ts                      |     100 |    88.46 |     100 |     100 | 27-28,32
  digest.ts                     |   55.83 |    95.65 |   44.44 |   55.83 | 21,59-78,82-89,97-120
  password.ts                   |     100 |    96.15 |     100 |     100 | 6
  resolve.ts                    |     100 |      100 |     100 |     100 |
 packages/contracts/src         |     100 |      100 |     100 |     100 |
  digest.ts                     |     100 |      100 |     100 |     100 |
  index.ts                      |     100 |      100 |     100 |     100 |
  targets.ts                    |     100 |      100 |     100 |     100 |
--------------------------------|---------|----------|---------|---------|-----------------------
Statements   : 90.69% ( 546/602 )
Branches     : 96.7% ( 176/182 )
Functions    : 86.04% ( 37/43 )
Lines        : 90.69% ( 546/602 )
```

Uncovered code is I/O orchestration that is outside unit scope: `digest.ts` `summaryFor` / `sendDigestTo` / `runDailyDigest` (DB, mail and cron, better covered by integration tests), and `localNow()` in actions.ts.

## 6. Files added or changed
- Added: `apps/web/jest.config.mjs`, `apps/web/tests/unit/{password,crypto,resolve,dates,budget,digest,i18n,contracts,revisar-actions}.test.ts`, `apps/web/tests/unit/support/{setup-env,fixtures,empty}.ts`
- `apps/web/package.json`: scripts `test:unit` and `test:unit:coverage`; devDeps `jest`, `@swc/jest`, `@swc/core`, `@types/jest`
- App fixes: `apps/web/src/lib/crypto.ts:18-22`, `apps/web/src/i18n/locales.ts:22`
