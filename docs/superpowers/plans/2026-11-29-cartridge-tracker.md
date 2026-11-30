# Cart Revisions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A public website, deployed on Cloudflare Workers, where anyone can sign up, record the Switch / Switch 2 cartridges they own, and get emailed when the Nintendo Revised sheet records a newer cartridge revision for one of them.

**Architecture:**
- The app is a single vinext (Next.js App Router API on Vite) Worker. Its `worker/index.ts` entry hands HTTP requests to vinext and also exports `scheduled()`.
- A daily cron pulls the sheet's tabs as CSV, normalises them into a snapshot, sanity-checks it, diffs revision numbers against a stored per-region high-water mark, and writes everything to D1 atomically. It then emails each affected user one digest.
- Parsing, diffing, cart status and notification matching are pure functions, which is where the tests concentrate. Persistence is tested against a real local D1 database through Miniflare.

**Tech Stack:** pnpm, vinext + `@cloudflare/vite-plugin` + `cf` CLI, React Server Components, TailwindCSS v4, TypeScript, D1 + Drizzle ORM (`drizzle-orm/d1`, `drizzle-kit`), Better Auth (email/password, `@better-auth/passkey`, `captcha` plugin with Cloudflare Turnstile), Cloudflare Email Service (`send_email` binding), PapaParse, Vitest, Miniflare, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-cartridge-tracker-design.md`

## Global Constraints

- Scaffold with `pnpm create vinext-app@latest` using the Cloudflare target. Never use `create-next-app`. Deploy with `npx @vinext/cloudflare deploy`.
- Read bindings with `import { env } from "cloudflare:workers"`. Config lives in `cloudflare.config.ts` (`defineConfig`/`defineWorker`/`bindings`/`triggers` from `cf/config`). Use `entrypoint: "./worker/index.ts"`, and model it on `apps/web` in the cloudflare/vinext repo.
- Do not use `"use cache"`, Cache Components, PPR or `next/font`. Pages render dynamically from D1.
- Google is contacted **only** by the scheduled sync and never during a page request.
- Sheet ID: `1CEABCBrPv1tWf89hSZqUunK0JW-sQo8XpxuvZhdtHQs`. CSV URL: `https://docs.google.com/spreadsheets/d/<id>/export?format=csv&gid=<gid>`. Find tabs by **gid** and columns by **trimmed header**.
- Sync schedule: `0 6 * * *` (UTC).
- Abort a sync, with no writes and no alerts, if any fetch fails, required headers are missing, or a current-revision tab's row count drops **more than 20%** compared with the last good sync.
- The first successful sync ever is a baseline and generates **zero** change events.
- Each user gets **at most one digest email per day**. Only **verified** emails receive alerts. Every alert email has an HTML body, a text body and a one-click unsubscribe.
- Never email the same (user, change event) pair twice.
- Never delete a `game` row. Mark it with `missing_since` instead. User data references `game.id`.
- Login is email + password plus optional passkeys. **No magic links, no social login, no Discord** in v1.
- Turnstile protects `/sign-up/email`, `/sign-in/email` and `/request-password-reset`.
- Placeholders until the owner decides: site name **"Cart Revisions"**, `APP_URL=http://localhost:5173` (dev) / `https://cartrevisions.example` (prod placeholder), `EMAIL_FROM="Cart Revisions <alerts@cartrevisions.example>"`.
- A footer on every page credits **Nintendo Revised** and links to the source sheet.
- Library APIs named here were checked in Nov 2026. Before using Better Auth, Drizzle or vinext APIs, confirm their current signatures with Context7, and follow the docs where they differ.

## Review Focus

1. **The sheet goes private or Google returns an HTML error page with status 200.** Expect a failed sync with no alerts and an untouched snapshot, never a parse of HTML as CSV. Test: `fetchAllTabs rejects non-CSV content-type` (Task 3).
2. **A sheet editor briefly lowers a revision and later restores it.** Expect no second alert. The high-water mark makes this structural. Test: `diff does not re-alert when a revision drops and returns` (Task 4).
3. **A user adds a cart, or verifies their email, after a change event that is still inside the retry window.** Expect no alert for a change older than their cart or watch. Test: `matchEvents ignores events older than the owned cart / watch` (Task 6).
4. **Game names with `&`, `<`, quotes or accents** (for example "Mario & Luigi: Brothership"). Expect correct escaping in digest HTML and an unchanged name in plain text. Test: `renderDigest escapes HTML in game names` (Task 7).
5. **Email sending fails for one user mid-digest.** Expect the other users to still get their digests, no `notification_sent` rows for the failed user, and a retry on the next run. Test: `sendDigests continues after a channel failure and retries next run` (Task 7).

---

## File Structure

```
cloudflare.config.ts            Worker config: D1, send_email, secrets, cron trigger, entrypoint
vite.config.ts                  vinext + Cloudflare + Tailwind plugins (from scaffold)
drizzle.config.ts               drizzle-kit → migrations/
migrations/                     generated SQL (drizzle-kit generate)
worker/index.ts                 fetch → vinext handler; scheduled → runSync + sendDigests
app/                            routes (layout, pages, api/auth, api/unsubscribe)
components/                     shared UI (Footer, StatusBadge, GameSearch, TurnstileWidget, forms)
lib/env.ts                      typed config accessors (APP_URL, EMAIL_FROM, secrets)
lib/db/schema.ts                app tables (Drizzle)
lib/db/auth-schema.ts           Better Auth tables (generated by @better-auth/cli)
lib/db/client.ts                getDb()
lib/sheet/sources.ts            tab registry, csvUrl, fetchAllTabs
lib/sheet/types.ts              Snapshot & row types
lib/sheet/normalize.ts          name/region/revision/complete-on-cart rules
lib/sheet/parse.ts              CSV → rows, buildSnapshot
lib/sync/sanity.ts              checkSanity
lib/sync/diff.ts                diffSnapshot (high-water based)
lib/sync/persist.ts             loadSyncState, writeSnapshot
lib/sync/run.ts                 runSync orchestration
lib/collection/status.ts        cartStatus
lib/collection/actions.ts       server actions: own / watch / edit / remove / relink
lib/collection/queries.ts       read models for pages
lib/notify/match.ts             matchEvents
lib/notify/digest.ts            renderDigest
lib/notify/channel.ts           NotificationChannel + email channel
lib/notify/unsubscribe.ts       HMAC token sign/verify
lib/notify/run.ts               sendDigests
lib/email/send.ts               sendEmail (Email Service binding)
lib/auth/auth.ts                Better Auth server instance
lib/auth/client.ts              Better Auth React client
lib/auth/session.ts             getSession / requireUser for RSC & actions
tests/fixtures/*.csv            trimmed real CSVs + crafted edge cases
tests/helpers/db.ts             Miniflare D1 + migrations
tests/**/*.test.ts              Vitest
e2e/smoke.spec.ts               Playwright
README.md                       setup, secrets, deploy, Email Sending onboarding
```

## Shared Types (defined in Task 3, used everywhere)

```ts
// lib/sheet/types.ts
export type Platform = "switch1" | "switch2";
export type Party = "first" | "third";
export interface CurrentRow {
  platform: Platform; party: Party; nameKey: string; displayName: string;
  region: string | null; revisionNumber: number | null; revisionExtra: string;
  versionOnCart: string; downloadAvailableRaw: string; downloadSize: string;
  completeOnCart: boolean; cartCode: string; comments: string;
  lastCheckedRaw: string; sourceGid: string;
}
export interface PastRow {
  platform: Platform; nameKey: string; displayName: string;
  revisionNumber: number | null; revisionExtra: string;
  versionOnCart: string; comments: string; sourceGid: string;
}
export interface GameNote { platform: Platform | null; nameKey: string; kind: "sw2_compat" | "drm"; data: Record<string, string> }
export interface Snapshot { current: CurrentRow[]; past: PastRow[]; notes: GameNote[]; warnings: string[]; rowCounts: Record<string, number> }
export interface ChangeEventDraft {
  platform: Platform; nameKey: string; region: string;
  kind: "new_revision" | "new_region"; revisionNumber: number | null; completeOnCart: boolean;
}
export class SheetFormatError extends Error {}
```

---

### Task 1: Scaffold, D1, cron entry, test harness

**Files:**
- Create: the project via `pnpm create vinext-app@latest .` (Cloudflare target), `worker/index.ts`, `drizzle.config.ts`, `lib/db/schema.ts` (placeholder `sync_run` table only), `lib/db/client.ts`, `lib/env.ts`, `tests/helpers/db.ts`, `tests/harness.test.ts`, `.gitignore` additions, `README.md`
- Modify: `cloudflare.config.ts`, `package.json` scripts

**Interfaces:**
- Produces: `getDb(): DrizzleD1Database<typeof schema>` (uses `env.DB`); `createTestDb(): Promise<{ db: DrizzleD1Database<typeof schema>; dispose(): Promise<void> }>` (Miniflare in-memory D1 with every `migrations/*.sql` applied in order); `appUrl(): string`, `emailFrom(): string` from `lib/env.ts`; `package.json` scripts `dev`, `build`, `test`, `db:generate`, `db:migrate:local`, `db:migrate:remote`, `deploy`.

- [ ] **Step 1:** `git init`, then scaffold into the repo root with pnpm. Keep `docs/`. Confirm Tailwind is wired (the scaffold includes it; if not, add `@tailwindcss/vite` and `@import "tailwindcss"` in `app/globals.css`).
- [ ] **Step 2:** In `cloudflare.config.ts`, set `entrypoint: "./worker/index.ts"`, `compatibilityFlags: ["nodejs_compat"]`, `DB: bindings.d1({ name: "cart-revisions" })`, the Email Service `send_email` binding named `EMAIL` (look up the `cf/config` helper name; the Wrangler equivalent is `send_email: [{ name: "EMAIL" }]`), plain vars `APP_URL` and `EMAIL_FROM` (placeholder values above), secrets `BETTER_AUTH_SECRET`, `TURNSTILE_SECRET_KEY`, `UNSUBSCRIBE_SECRET` and `SYNC_SECRET` via `bindings.secret()`, and `triggers: [triggers.scheduled({ schedule: "0 6 * * *" })]`.
- [ ] **Step 3:** Write `worker/index.ts`: `export default { fetch: (req, env, ctx) => handler.fetch(req, env, ctx), scheduled(_c, env, ctx) { ctx.waitUntil(runScheduled(env)) } }`. Use a stub `runScheduled` that logs, for now. Task 8 replaces it.
- [ ] **Step 4: Write the failing test** `tests/harness.test.ts`: `createTestDb()` returns a db where `insert(syncRun).values({ startedAt: 1, status: "running" })` and then a select returns 1 row.
- [ ] **Step 5:** Run `pnpm test`. Expected: FAIL (no helper, no migration).
- [ ] **Step 6:** Implement `tests/helpers/db.ts` with `new Miniflare({ modules: true, script: "export default {}", d1Databases: ["DB"] })` and `getD1Database("DB")`, applying migration files split on `--> statement-breakpoint`. Run `pnpm db:generate` to create the first migration.
- [ ] **Step 7:** Run `pnpm test`. Expected: PASS. Run `pnpm build`. Expected: build succeeds. Run `pnpm dev` and load `/`. Expected: the scaffold page renders.
- [ ] **Step 8: Commit** `chore: scaffold vinext app with D1, cron entry and test harness`

### Task 2: Better Auth spike gate (email/password + passkey on vinext)

**Files:**
- Create: `lib/auth/auth.ts`, `lib/auth/client.ts`, `lib/auth/session.ts`, `lib/db/auth-schema.ts`, `app/api/auth/[...all]/route.ts`, `lib/email/send.ts`, `tests/auth.test.ts`
- Modify: `lib/db/schema.ts` (re-export auth tables), new migration

**Interfaces:**
- Produces: `auth` (Better Auth instance: `drizzleAdapter(getDb(), { provider: "sqlite", schema })`, `emailAndPassword.enabled`, `passkey({ rpID: new URL(appUrl()).hostname, rpName: "Cart Revisions", origin: appUrl() })`); `authClient` (`createAuthClient({ plugins: [passkeyClient()] })`); `getSession(): Promise<{ user: { id: string; email: string; name: string; emailVerified: boolean } } | null>` (reads `headers()` from `next/headers`); `requireUser(): Promise<User>` (redirects to `/login`); `sendEmail(msg: { to: string; subject: string; html: string; text: string; headers?: Record<string,string> }): Promise<void>` (uses `env.EMAIL.send({ from: emailFrom(), ... })`; in dev it logs the message instead when `env.EMAIL` is absent).

- [ ] **Step 1:** Install `better-auth` and `@better-auth/passkey`. Generate `lib/db/auth-schema.ts` with `pnpm dlx @better-auth/cli generate` (Drizzle, sqlite), then run `pnpm db:generate`.
- [ ] **Step 2: Write the failing test** `tests/auth.test.ts`: against `createTestDb()`, a Better Auth instance built by an exported `createAuth(db)` factory can `api.signUpEmail({ body: { email: "a@example.com", password: "correct-horse-1", name: "A" } })` and then `api.signInEmail` with the same credentials. It returns a session token, and a wrong password throws.
- [ ] **Step 3:** Run `pnpm test tests/auth.test.ts`. Expected: FAIL.
- [ ] **Step 4:** Implement `createAuth(db)` in `lib/auth/auth.ts` and `export const auth = createAuth(getDb())`. Mount `auth.handler` at `app/api/auth/[...all]/route.ts` (GET and POST).
- [ ] **Step 5:** Run the test. Expected: PASS.
- [ ] **Step 6: Manual gate:** with `pnpm dev`, build a throwaway page (`app/spike/page.tsx`, a client component) that signs up, signs in, registers a passkey (`authClient.passkey.addPasskey()`), signs out and signs back in with `authClient.signIn.passkey()`. Expected: every step succeeds in Chrome. **If any step can't be made to work on vinext, stop and report to the owner. Don't switch frameworks.**
- [ ] **Step 7:** Delete the spike page. **Commit** `feat: Better Auth with email/password and passkeys on D1`

### Task 3: Sheet sources, normalisation, parsing

**Files:**
- Create: `lib/sheet/types.ts` (Shared Types above), `lib/sheet/sources.ts`, `lib/sheet/normalize.ts`, `lib/sheet/parse.ts`, `tests/fixtures/` (CSV slices, about 30 rows each, copied from the real tabs, plus `edge-current.csv` and `edge-past.csv`), `tests/sheet/normalize.test.ts`, `tests/sheet/parse.test.ts`, `tests/sheet/sources.test.ts`

**Interfaces:**
- Produces:
  - `CURRENT_TABS: { gid: string; platform: Platform; party: Party }[]` = `0`/switch1/first, `1882179329`/switch1/third, `561582322`/switch2/first, `236361288`/switch2/third.
  - `PAST_TABS` = `609274111`/switch1, `1855432644`/switch2. `SW2_COMPAT_GID = "1502445119"`, `DRM_GID = "644096094"`.
  - `csvUrl(gid: string): string`
  - `fetchAllTabs(fetcher?: typeof fetch): Promise<Record<string, string>>` keyed by gid. It throws if any response is not ok **or** its content-type doesn't include `text/csv`.
  - `normalizeName(raw: string): string`, `cleanDisplayName(raw: string): string`, `normalizeRegion(raw: string): string | null`, `looksLikeRegion(code: string): boolean`, `parseRevision(raw: string): { number: number | null; extra: string }`, `isCompleteOnCart(downloadRaw: string, comments: string): boolean`
  - `buildSnapshot(csvByGid: Record<string, string>): Snapshot` (throws `SheetFormatError`)

- [ ] **Step 1: Write failing tests** in `normalize.test.ts`:
  - `normalizeName("  Animal Crossing:  New Horizons ")` → `"animal crossing: new horizons"`; `"Kirby and the Forgotten Land – Nintendo Switch 2 Edition"` and the same with `-` give equal keys; `"Pokémon™ Legends"` → `"pokémon legends"`; curly `’` → `'`.
  - `normalizeRegion`: `"ASI"→"ASIA"`, `"JAP"→"JPN"`, `" usa "→"USA"`, `""→null`.
  - `looksLikeRegion("LN-A8XTB-USA-0")` → false; `looksLikeRegion("EUR")` → true.
  - `parseRevision`: `"001"→{number:1,extra:""}`, `"00 59G"→{0,"59G"}`, `"06 547"→{6,"547"}`, `"-"`, `"???"` and `""` → `{null,""}`.
  - `isCompleteOnCart`: `("No","Complete on cart")→true`; `("No","Download updates to version 1.0.1")→false` (comment wins); `("Yes","Complete on cart (Super Rare Games #129)")→true`; `("No","")→true`; `("Key","Game key card")→false`; `("Yes*","")→false`.
- [ ] **Step 2: Write failing tests** in `parse.test.ts`:
  - Every real fixture parses, and the region column is found whether its header is `Region` or `Regions ` (with trailing space). The extra junk column on the third-party tab is ignored.
  - `edge-past.csv`: rows with a blank game name inherit the previous name (the Animal Crossing rows `001`, `004`, `005`, `007` → name key `"animal crossing: new horizons"`).
  - A row whose region is `LN-A8XTB-USA-0` is kept and adds one warning.
  - Rows with a blank game name on current tabs are skipped.
  - Missing `Revision #` header → `SheetFormatError`.
  - `buildSnapshot` → `rowCounts` has an entry per current-tab gid, platform and party come from the tab, DRM notes have `platform: null`, and SW2-compat notes have `platform: "switch1"`.
- [ ] **Step 3: Write failing tests** in `sources.test.ts`: `fetchAllTabs` with a stub fetcher returns one entry per gid in all four tab lists. It rejects when one response is 500, and **rejects when a response is 200 with `content-type: text/html`** (Review Focus 1).
- [ ] **Step 4:** Run `pnpm test tests/sheet`. Expected: FAIL.
- [ ] **Step 5:** Implement. Parse CSV with `papaparse` (`header: false`; map columns by trimmed header). The DRM tab has its header text in row 0, column 0, so names start at row 1.
- [ ] **Step 6:** Run `pnpm test tests/sheet`. Expected: PASS.
- [ ] **Step 7: Commit** `feat: sheet fetch, normalisation and parsing`

### Task 4: Sanity check and diff

**Files:**
- Create: `lib/sync/sanity.ts`, `lib/sync/diff.ts`, `tests/sync/sanity.test.ts`, `tests/sync/diff.test.ts`

**Interfaces:**
- Consumes: `Snapshot`, `CurrentRow`, `ChangeEventDraft` (Task 3).
- Produces:
  - `checkSanity(next: Snapshot, prevCounts: Record<string, number> | null): { ok: true } | { ok: false; reason: string }`
  - `regionKey(platform: Platform, nameKey: string, region: string): string` (`${platform}|${nameKey}|${region}`)
  - `diffSnapshot(highWater: Map<string, number | null> | null, next: CurrentRow[]): { events: ChangeEventDraft[]; highWater: Map<string, number | null> }`. `highWater` is the max revision ever seen per region key. `null` input means first sync: no events, and the high-water map is initialised.

- [ ] **Step 1: Write failing tests:**
  - sanity: 100 → 81 rows on gid `1882179329` is ok; 100 → 79 fails with a reason naming that gid; a current tab with 0 rows fails; `prevCounts = null` is ok.
  - diff: `null` high water → `events = []` and a populated map. Rev 2 → 3 in EUR → one `new_revision` with `revisionNumber: 3`, and `completeOnCart` true if the rev-3 EUR row is complete. The same game gaining JPN → one `new_region`. Comment-only change → no events. Two current rows for the same key (revs 1 and 2) → max is 2. Rows with `region: null` are ignored by diff. A key-card row (revision null) on an existing key → no event.
  - **`diff does not re-alert when a revision drops and returns`**: high water 3, next shows 2 (no event, high water stays 3), then 3 again (no event).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat: sync sanity checks and high-water revision diff`

### Task 5: Data schema, persistence and runSync

**Files:**
- Modify: `lib/db/schema.ts`, new migration
- Create: `lib/sync/persist.ts`, `lib/sync/run.ts`, `tests/sync/run.test.ts`

**Schema (Drizzle sqlite; `integer` timestamps in ms):**
- `game`: id pk, platform, party, name_key, display_name, first_seen_at, last_seen_at, missing_since nullable; **unique(platform, name_key)**.
- `cart_revision`: id, game_id → game, region nullable, revision_number nullable, revision_extra, version_on_cart, download_available_raw, download_size, complete_on_cart bool, cart_code, comments, last_checked_raw, source_gid, is_current bool; index (game_id, region).
- `game_note`: game_id, kind, data_json.
- `revision_high_water`: game_id, region, max_revision_number nullable; pk(game_id, region).
- `sync_run`: id, started_at, finished_at, status (`running|ok|aborted|failed`), row_counts_json, warnings_json, error.
- `change_event`: id, sync_run_id, game_id, region, kind, revision_number, complete_on_cart, created_at.
- `owned_cart`: id, user_id → user (cascade delete), game_id, region, revision_number nullable, revision_extra, is_key_card bool, note, created_at.
- `watch`: id, user_id (cascade), game_id, region, complete_only bool, created_at; unique(user_id, game_id, region).
- `notification_pref`: user_id pk (cascade), email_enabled bool default true.
- `notification_sent`: user_id (cascade), change_event_id, channel, sent_at; pk(user_id, change_event_id, channel).

(This differs from the spec sketch in two ways. It adds `revision_high_water` so that drop-and-return edits never re-alert, and it uses HMAC unsubscribe tokens (Task 7) instead of a stored `unsubscribe_token`.)

**Interfaces:**
- Consumes: `fetchAllTabs`, `buildSnapshot`, `checkSanity`, `diffSnapshot`.
- Produces:
  - `loadSyncState(db): Promise<{ prevCounts: Record<string, number> | null; highWater: Map<string, number | null> | null }>`, taken from the latest `ok` sync_run and the `revision_high_water` table (null if no ok run exists yet).
  - `writeSnapshot(db, snapshot: Snapshot, drafts: ChangeEventDraft[], highWater: Map<string, number|null>, syncRunId: number, now: number): Promise<number[]>`. It returns the inserted change_event ids and runs as **one `db.batch([...])`**. Multi-row inserts are chunked so each statement binds at most 100 parameters.
  - `runSync(db, opts: { fetcher?: typeof fetch; now?: number }): Promise<{ status: "ok" | "aborted" | "failed"; syncRunId: number; eventIds: number[]; reason?: string }>`

- [ ] **Step 1: Write failing tests** `tests/sync/run.test.ts`, using `createTestDb()` and a stub fetcher serving fixture CSVs:
  - First run: status `ok`, `eventIds = []`, game rows exist, and `cart_revision` count equals the snapshot's row count.
  - Second run with a fixture where one EUR revision is bumped: exactly 1 `change_event`, and **the game id is unchanged** compared with run 1.
  - A game removed from the fixture gets `missing_since` set and its row still exists. When it reappears, `missing_since` is null again with the same id.
  - A stub fetcher returning 500 for one gid gives status `failed`, the previous `cart_revision` rows are unchanged, and no change_events are created.
  - A >20% row drop gives status `aborted` with nothing written except the sync_run row.
  - Snapshot write at real-data scale: generate 4,300 synthetic current rows. The run succeeds (this proves the parameter chunking works).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Upsert games with `onConflictDoUpdate` on (platform, name_key). Replace `cart_revision` and `game_note` wholesale (delete then insert) inside the batch, since nothing user-owned references them. Attach past rows and notes to games by (platform, nameKey). Notes with a null platform match every platform. Unmatched past rows become a warning. Resolve event draft → game_id through the upserted games.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat: persist snapshots and run daily sync`

### Task 6: Cart status and notification matching

**Files:**
- Create: `lib/collection/status.ts`, `lib/notify/match.ts`, `tests/collection/status.test.ts`, `tests/notify/match.test.ts`

**Interfaces:**
- Produces:
  - `type CartStatus = "up_to_date" | "newer_available" | "complete_available" | "unknown_revision" | "not_found" | "key_card"`
  - `cartStatus(input: { ownedRevision: number | null; isKeyCard: boolean; gameMissing: boolean; regionRows: { revisionNumber: number | null; completeOnCart: boolean }[] }): CartStatus`
  - `interface MatchEvent { id: number; gameId: number; region: string; kind: "new_revision" | "new_region"; revisionNumber: number | null; completeOnCart: boolean; createdAt: number }`
  - `interface MatchOwned { userId: string; gameId: number; region: string; revisionNumber: number | null; isKeyCard: boolean; createdAt: number }`
  - `interface MatchWatch { userId: string; gameId: number; region: string; completeOnly: boolean; createdAt: number }`
  - `interface DigestItem { eventId: number; gameId: number; region: string; revisionNumber: number; completeOnCart: boolean; reason: "owned" | "owned_unknown" | "watch" }`
  - `matchEvents(events: MatchEvent[], owned: MatchOwned[], watches: MatchWatch[], alreadySent: Set<string>): Map<string, DigestItem[]>`. Keys are userIds. `alreadySent` entries are `${userId}:${eventId}`.

- [ ] **Step 1: Write failing tests:**
  - status (rules in this priority order): `gameMissing` → `not_found`; `isKeyCard` → `key_card`; null revision → `unknown_revision`; owned 1 with region revs [1, 2(complete)] → `complete_available`; owned 1 with [1, 2] → `newer_available`; owned 2 with [1, 2] → `up_to_date`; owned 3 with [2] → `up_to_date`.
  - match: only `new_revision` events match. Owned rev 1 vs event rev 2 → item `owned`. Owned rev 2 vs event rev 2 → nothing. Unknown owned → `owned_unknown`. Key card → nothing. Wrong region → nothing. Watch `completeOnly` with a non-complete event → nothing, with a complete event → `watch`. Owned + watch on the same event → one item with reason `owned`. `alreadySent` excludes the pair.
  - **`matchEvents ignores events older than the owned cart / watch`**: owned/watch `createdAt` later than event `createdAt` → nothing (Review Focus 3).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat: cart status and notification matching rules`

### Task 7: Digest email, channel, unsubscribe, sendDigests

**Files:**
- Create: `lib/notify/digest.ts`, `lib/notify/channel.ts`, `lib/notify/unsubscribe.ts`, `lib/notify/run.ts`, `app/api/unsubscribe/route.ts`, `app/unsubscribed/page.tsx`, `tests/notify/digest.test.ts`, `tests/notify/unsubscribe.test.ts`, `tests/notify/run.test.ts`

**Interfaces:**
- Consumes: `matchEvents`, `DigestItem`, `sendEmail`, schema tables.
- Produces:
  - `renderDigest(input: { items: (DigestItem & { gameName: string; platform: Platform })[]; appUrl: string; unsubscribeUrl: string }): { subject: string; html: string; text: string }`
  - `interface NotificationChannel { readonly name: "email"; send(to: { email: string; name: string }, msg: { subject: string; html: string; text: string; unsubscribeUrl: string }): Promise<void> }`
  - `createEmailChannel(send: typeof sendEmail): NotificationChannel`. It sets the `List-Unsubscribe: <url>` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers.
  - `signUnsubscribeToken(userId: string, secret: string): Promise<string>` (`${userId}.${base64url(HMAC-SHA256)}`, WebCrypto); `verifyUnsubscribeToken(token: string, secret: string): Promise<string | null>`
  - `sendDigests(db, channel: NotificationChannel, opts: { appUrl: string; unsubscribeSecret: string; now: number }): Promise<{ sent: number; failed: number }>`. It considers change events from the **last 7 days**, so failed sends retry on later runs. It includes only users with `emailVerified = true` whose pref is absent or `email_enabled = true`. Each user gets one channel call. `notification_sent` rows are inserted only after that user's send succeeds.

- [ ] **Step 1: Write failing tests:**
  - digest: two items produce a subject naming the count, html and text both contain each game name, region and `Rev 3` style labels, a complete-on-cart item shows "Complete on cart", and both bodies include `unsubscribeUrl` and a link to `${appUrl}/collection`. **`renderDigest escapes HTML in game names`**: `"Mario & Luigi <Brothership>"` appears escaped in html and raw in text (Review Focus 4).
  - unsubscribe: round trip returns the userId, a tampered signature returns null, and a token signed with another secret returns null.
  - run (Miniflare DB, fake channel recording calls): a verified user owning rev 1 with an event rev 2 gets exactly one call. Running `sendDigests` again → zero calls. An unverified user → zero calls. `email_enabled = false` → zero calls. **`sendDigests continues after a channel failure and retries next run`**: with two users and a fake that throws for user A once, B is sent and A has no `notification_sent` rows. The second run sends A (Review Focus 5).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The unsubscribe route takes `GET /api/unsubscribe?token=…` → sets `email_enabled=false` and redirects to `/unsubscribed`. `POST` (one-click) does the same and returns 200.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat: daily digest emails with one-click unsubscribe`

### Task 8: Wire the scheduled handler

**Files:**
- Modify: `worker/index.ts`
- Create: `lib/scheduled.ts`, `tests/scheduled.test.ts`

**Interfaces:**
- Produces: `runScheduled(deps: { db; channel: NotificationChannel; fetcher?: typeof fetch; appUrl: string; unsubscribeSecret: string; now?: number }): Promise<void>`. It calls `runSync`. Only when the status is `ok` does it call `sendDigests`, and it logs both results with `console.log` as JSON.

- [ ] **Step 1: Write failing test:** if `runSync` is `aborted`, then `sendDigests` is not called (fake channel has zero calls). If it is `ok` with an event affecting a verified owner, there's one call.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement, and have `worker/index.ts` build deps from `env`. Add a protected manual trigger, `POST /api/admin/sync` with header `x-sync-secret` equal to `SYNC_SECRET`, which is useful for the first deploy and testing. **Owner can veto; remove it if unwanted.**
- [ ] **Step 4:** Run. Expected: PASS. Then run `pnpm dev`, call the sync endpoint, and confirm D1 has thousands of `cart_revision` rows from the **live** sheet.
- [ ] **Step 5: Commit** `feat: run sync and digests from the cron trigger`

### Task 9: Auth flows and account settings UI

**Files:**
- Create: `app/signup/page.tsx`, `app/login/page.tsx`, `app/forgot-password/page.tsx`, `app/reset-password/page.tsx`, `app/verify-email/page.tsx`, `app/account/page.tsx`, `components/TurnstileWidget.tsx`, `components/auth/*` (client forms), `lib/account/actions.ts`, `tests/account.test.ts`
- Modify: `lib/auth/auth.ts`

**Interfaces:**
- Consumes: `auth`, `authClient`, `sendEmail`, `requireUser`.
- Produces: `deleteAccount(): Promise<void>` and `setEmailAlerts(enabled: boolean): Promise<void>` server actions in `lib/account/actions.ts`.

- [ ] **Step 1:** Extend `createAuth`:
  - `emailVerification: { sendOnSignUp: true, sendVerificationEmail }`, which sends via `sendEmail` with a link to `/verify-email`;
  - `emailAndPassword.sendResetPassword`, which links to `/reset-password`;
  - `captcha({ provider: "cloudflare-turnstile", secretKey: env.TURNSTILE_SECRET_KEY })`, whose default endpoints match the Global Constraints;
  - `requireEmailVerification: false`, so unverified users can still sign in.
- [ ] **Step 2: Write failing test** `tests/account.test.ts`: `deleteAccount` logic, extracted as `deleteUserData(db, userId)`, removes the user and cascades to owned_cart, watch, notification_pref and notification_sent. Another user's rows survive. `setEmailAlerts` upserts `notification_pref`.
- [ ] **Step 3:** Run. Expected: FAIL. Implement. Run. Expected: PASS.
- [ ] **Step 4:** Build the pages. Each form posts the Turnstile token as the `x-captcha-response` header. In dev, use Turnstile's always-pass test keys (site key `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA`). The login page has "Sign in with a passkey" (`authClient.signIn.passkey()`). The account page has: change password, a passkey list with add/delete, an email-alerts toggle, an "Email not verified — resend" banner, and delete account (with confirm).
- [ ] **Step 5:** Manually check with `pnpm dev`: sign up → verification email logged → verify → log out → reset password → passkey add → passkey sign-in → toggle alerts → delete account.
- [ ] **Step 6: Commit** `feat: sign-up, login, passkeys, reset and account settings`

### Task 10: Public catalogue pages

**Files:**
- Create: `app/layout.tsx` (modify the scaffold), `components/Footer.tsx`, `components/Header.tsx`, `app/page.tsx`, `app/games/page.tsx`, `app/games/[id]/page.tsx`, `app/changes/page.tsx`, `app/about/page.tsx`, `lib/collection/queries.ts`, `tests/queries.test.ts`

**Interfaces:**
- Produces (in `lib/collection/queries.ts`, all `(db, …)`):
  - `searchGames(db, q: { text?: string; platform?: Platform; party?: Party; region?: string; hasComplete?: boolean; page: number }): Promise<{ games: GameListItem[]; total: number }>` with 50 per page, ordered by display name. Text matching uses `LIKE` on `name_key` with the input normalised by `normalizeName`.
  - `getGame(db, id: number): Promise<GameDetail | null>`. It returns current revisions grouped by region (latest first), past revisions, notes and `missingSince`.
  - `recentChanges(db, limit: number): Promise<ChangeListItem[]>`
  - `lastSync(db): Promise<{ finishedAt: number; status: string } | null>`

- [ ] **Step 1: Write failing tests** (Miniflare DB seeded by running `runSync` on fixtures):
  - `searchGames({ text: "kirby" })` finds Kirby titles. The `–` vs `-` spelling still matches.
  - `hasComplete` filters to games with a complete-on-cart current row.
  - `getGame` groups by region, with the region's max revision first.
  - `recentChanges` is newest first.
- [ ] **Step 2:** Run. Expected: FAIL. Implement. Run. Expected: PASS.
- [ ] **Step 3:** Build the pages per the spec's Pages table:
  - Every page has the footer: "Data from the Nintendo Revised community sheet", with links to the sheet, `https://sites.google.com/view/nintendo-revised-reviews/home` and the About page.
  - About lists the Quicklinks URLs.
  - The game page shows the DRM flag and Switch 2 compatibility notes when present, plus a "Data last synced …" line from `lastSync`.
  - Use Tailwind with a mobile-first, dark-mode-aware layout.
- [ ] **Step 4:** Manually check with `pnpm dev` after a sync. Browse, search, filter and open a game while signed out.
- [ ] **Step 5: Commit** `feat: public browse, game, changes and about pages`

### Task 11: Collection and watchlist

**Files:**
- Create: `lib/collection/actions.ts`, `app/collection/page.tsx`, `app/watchlist/page.tsx`, `components/OwnCartForm.tsx`, `components/WatchButton.tsx`, `components/StatusBadge.tsx`, `tests/collection/actions.test.ts`
- Modify: `app/games/[id]/page.tsx` (own/watch controls), `app/page.tsx` (signed-in summary), `lib/collection/queries.ts`

**Interfaces:**
- Consumes: `cartStatus`, `requireUser`, `getGame`.
- Produces:
  - Core functions taking `(db, userId, …)`, wrapped by `"use server"` actions that call `requireUser()`: `addOwnedCart(db, userId, input: { gameId: number; region: string; revision: { kind: "known"; number: number; extra: string } | { kind: "unknown" } | { kind: "key_card" }; note?: string })`, `updateOwnedCart(db, userId, id, input)`, `removeOwnedCart(db, userId, id)`, `relinkOwnedCart(db, userId, id, newGameId)`, `setWatch(db, userId, { gameId, region, completeOnly })`, `removeWatch(db, userId, id)`.
  - `getCollection(db, userId): Promise<(OwnedCartView & { status: CartStatus })[]>`, `getWatchlist(db, userId)`.

- [ ] **Step 1: Write failing tests:**
  - `addOwnedCart` rejects a region the game doesn't have.
  - The same game can be owned in two regions.
  - `updateOwnedCart`/`removeOwnedCart` from another user is a no-op, or throws "not found". It must never touch another user's row.
  - `getCollection` returns the statuses from `cartStatus`, including `not_found` for a game with `missing_since`.
  - `relinkOwnedCart` changes `game_id`.
  - `setWatch` twice for the same game and region updates rather than duplicating.
- [ ] **Step 2:** Run. Expected: FAIL. Implement. Run. Expected: PASS.
- [ ] **Step 3:** Build the UI.
  - **Game page:** an "I own this" form with a region select limited to the game's regions, then a revision select listing that region's current revisions, the game's past revisions, "I don't know" and, when the region has a key-card row, "Key card". Also a note field and a "Watch this region" toggle with "only complete on cart".
  - **Collection page:** a status badge per cart, plus edit, remove and "re-link" (a search picker) for `not_found` carts.
  - **Home when signed in:** "N of M carts have a newer revision" and recent changes for the user's games.
- [ ] **Step 4:** Manually check: own a cart at an old revision → badge "Newer revision available".
- [ ] **Step 5: Commit** `feat: collection and watchlist`

### Task 12: End-to-end smoke test, README, deploy readiness

**Files:**
- Create: `e2e/smoke.spec.ts`, `playwright.config.ts`
- Modify: `README.md`, `package.json` (`test:e2e`)

- [ ] **Step 1: Write** `e2e/smoke.spec.ts` against `pnpm dev`, with the local D1 seeded by the admin sync on fixture data. Use the Turnstile test keys. The flow: sign up → open a game → own it at an older revision → `/collection` shows "Newer revision available".
- [ ] **Step 2:** Run `pnpm test:e2e`. Expected: PASS. Run `pnpm test` and `pnpm build`. Expected: all pass.
- [ ] **Step 3:** In the README, document:
  - creating the D1 database and `pnpm db:migrate:remote`;
  - setting the secrets (`BETTER_AUTH_SECRET`, `TURNSTILE_SECRET_KEY`, `UNSUBSCRIBE_SECRET`, `SYNC_SECRET`);
  - creating a Turnstile widget;
  - onboarding the real domain to Email Sending (`wrangler email sending enable <domain>`) and replacing the `APP_URL`/`EMAIL_FROM` placeholders;
  - `npx @vinext/cloudflare deploy`;
  - triggering the first sync (baseline, no emails).
- [ ] **Step 4: Commit** `test: e2e smoke; docs: setup and deploy`
