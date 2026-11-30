# Switch Cartridge Version Tracker — Design

Date: 2026-11-29
Status: Draft, awaiting approval

## Intent

Physical Nintendo Switch and Switch 2 cartridges are printed in **revisions**. A later revision of a game's cart often has a newer version of the game on it, and is sometimes "complete on cart", meaning no download is needed. A community group, *Nintendo Revised*, keeps a public Google Sheet listing every known revision by game and region.

The owner wants to **track the cartridges they own and find out when a newer revision of any of them comes out**. They want the site open to the public: anyone can sign up with an email address and use it for their own collection.

Success looks like this: you add your carts once, and the next time the sheet records a newer revision of one of them in your region, you get an email. You can also see at a glance which of your carts are out of date.

## Goals

1. Anyone can create an account with email + password, then optionally add a passkey and sign in with it.
2. A signed-in user can add carts they own: game, region and the revision they have.
3. The site shows, for each owned cart, whether a newer revision exists in that region, and whether a complete-on-cart revision exists.
4. Users get an **email** when a newer revision appears for a game they own (or watch) in their region.
5. A **watchlist** for games the user doesn't own yet, with alerts when a new revision appears. There's an option to alert only when a complete-on-cart revision appears.
6. Anyone, signed in or not, can browse and search the full revision data.
7. The data stays in sync with the Google Sheet automatically, with no manual steps.

## Non-goals (v1)

- Discord notifications. These are planned for a later version, so the notification design should allow adding channels.
- Sign in with Google or other social logins, and magic-link login. **The owner explicitly does not want magic links.**
- Displaying the sheet's *Games Tested* or *ChangeLog* tabs. The site generates its own change feed from its daily comparison instead.
- Editing the revision data or contributing back to the sheet. The site is read-only with respect to the data.
- Collection import/export, barcode scanning, native apps, and an admin UI.

## Anti-goals (failure even if it "works")

- **False or noisy alerts.** If a sheet edit, a renamed game or a broken sync sends people "new revision!" emails for things that aren't new, the site has failed. Being cautious beats being loud.
- **More than one email per user per day.** Alerts are batched into a daily digest.
- **Losing a user's collection** because the sheet renamed or removed a game.
- **Hitting Google on every page view.** Pages read from our own database. Google is contacted only by the scheduled sync.
- **Presenting the data as our own.** Nintendo Revised must be credited visibly.

## Constraints

- **Stack (owner's choice):** pnpm, TailwindCSS, and Next.js-style App Router code running on **vinext** (Cloudflare's Vite-based reimplementation of the Next.js API), deployed to **Cloudflare Workers**.
- **Cloudflare for all services where possible (owner's preference):** D1 for the database, Cron Triggers for scheduling, Cloudflare Email Service for sending, and Turnstile for bot protection.
- The owner is on the **Workers Paid plan**, so password hashing isn't limited by the free plan's 10ms CPU cap.
- **Data source:** the public sheet `1CEABCBrPv1tWf89hSZqUunK0JW-sQo8XpxuvZhdtHQs`. Each tab is fetched as CSV from
  `https://docs.google.com/spreadsheets/d/<id>/export?format=csv&gid=<gid>`. No Google API key is needed while the sheet stays public.
- **Email Service prerequisite:** the sending domain must be onboarded to Cloudflare Email Sending, and the `from` address must use that domain.

## Approaches considered

| | Approach | Trade-off | Outcome |
|---|---|---|---|
| A | Real Next.js on Workers via the OpenNext adapter, with cron in a custom worker wrapper | Genuine Next.js, but needs an extra adapter build step | Not chosen |
| **B** | **vinext**: Next.js API on Vite, native Workers integration | Cloudflare's current default and a simpler Workers integration. Not bug-for-bug Next.js, it's newer, and some App Router edge features have gaps | **Chosen by owner** |
| C | Like A, plus a separate Worker for the sync and emails | Clean separation, but two deployables | Not chosen. The data is small (~4,300 rows). |

### What vinext implies (verified against the vinext README and repo, Nov 2026)

- Scaffold with `pnpm create vinext-app@latest` (Cloudflare target). Do **not** use `create-next-app`.
- Bindings come from `import { env } from "cloudflare:workers"` in server components, route handlers and server actions.
- Config lives in `cloudflare.config.ts` (`defineConfig` / `defineWorker` / `bindings` / `triggers` from `cf/config`).
- **The cron job is supported:** set `entrypoint: "./worker/index.ts"`. That file hands `fetch` to `vinext/server/fetch-handler` and also exports `scheduled()`. Register `triggers: [triggers.scheduled({ schedule: "…" })]`. vinext's own site (`apps/web` in the vinext repo) uses this exact pattern, so use it as a reference.
- **Avoid** features listed as gaps: `"use cache"` / Cache Components / PPR, and build-time `next/font` optimisation. Use plain dynamic rendering plus D1, which is fast enough at this scale.
- Deploy with `npx @vinext/cloudflare deploy`.

## The data

### Tabs used

| Tab | gid | Used for |
|---|---|---|
| S1: 1st Party Nintendo | `0` | current revisions, Switch 1, first-party |
| S1: Third Party/Indies | `1882179329` | current revisions, Switch 1, third-party (~3,850 rows) |
| S2: 1st Party Nintendo | `561582322` | current revisions, Switch 2, first-party |
| S2: Third Party/Indies | `236361288` | current revisions, Switch 2, third-party |
| Past Revisions SW1 | `609274111` | older revisions (for picking the one you own) |
| Past Revisions SW2 | `1855432644` | older revisions, Switch 2 |
| SW1 on SW2 | `1502445119` | "works on Switch 2?" notes on game pages |
| Games with DRM | `644096094` | DRM flag on game pages |

Tabs are found by **gid**, not by name. Tab names have stray spaces (for example `" S2: Third Party/Indies"`).

### Current-revision tabs: columns

`Game Name, Revision #, Version on Cart, Download Available?, Download Size, Region(s), Front Cart Code, Additional Comments, Last Checked`.
Find columns by **trimmed header name**. Headers have trailing spaces, one tab says `Region` and another `Regions`, and one tab has an extra junk column.

### Known messiness (seen in the actual data) and how to handle it

- **Region values:** mostly `USA`, `EUR`, `JPN`, `ASIA`, `CHT`, `KOR`, `AUS`. Normalise `ASI→ASIA` and `JAP→JPN`, and keep other unknown codes as they are. A row whose region is blank or looks like a cart code goes into the sync's warning log and is still stored.
- **Revision values:** usually `000`/`001` on Switch 1 and `00`/`01` on Switch 2. Some third-party rows look like `00 59G` or `06 547`: a revision number plus an extra print code. Rule: the **leading digits are the revision number** (compare them as integers), and any remainder is stored as `revision_extra`. `-`, `???` or blank means **no revision**. This is typical for game-key cards, where `Download Available? = Key`.
- **Download Available?:** `Yes`, `yes`, `Yes*`, `No`, `Key` or blank. Store it raw and derive `complete_on_cart = (value is No)`. Also treat a comment starting "Complete on cart" as complete. The comment is authoritative when the two disagree.
- **Last Checked:** mixes day-first (`30/05/2024`) and month-first (`5/11/2024`) dates, plus `.`/`-` separators. Store the **raw string** and display it as written. Don't sort or compare on it.
- **Duplicates:** the same game + region can appear more than once on a current tab (different editions, or two revisions both listed). Keep every row. "Latest revision for game + region" is the maximum revision number across those rows.
- **Past Revisions tabs have no region column**, and a blank `Game Name` means the row belongs to the game above it. Past revisions therefore attach to the game, not to a region.
- **Game names drift between tabs** (for example "Animal Crossing: New Horizon" on SW1 on SW2). Match names by a normalised key: lowercase, trim, collapse whitespace, unify curly quotes and en/em dashes to ASCII, and strip `™®`. Accept that some secondary-tab lookups will miss.

### Identity

- **Game:** `(platform, normalised name)`, where `platform ∈ {switch1, switch2}` comes from which tab the row is on. Each game also keeps `party ∈ {first, third}` from its tab and a display name (the first spelling seen).
- **Cartridge row:** `(game, region, revision_number, revision_extra)`.

## Sync (daily Cron Trigger)

Run it once a day (owner can change; suggested `0 6 * * *` UTC). In order:

1. Fetch every tab's CSV.
2. **Sanity checks.** Abort the whole sync, keep the previous data, send **no** alerts, and log an error if any of these happen:
   - any fetch fails;
   - expected headers are missing;
   - any current-revision tab's row count drops by more than 20% compared with the last good sync.
3. Parse and normalise into the new snapshot.
4. **Diff** the new snapshot against the previous one, per `(game, region)`. Record a **change event** for each:
   - `new_revision`: a revision number appears for that game + region that is higher than any previously seen.
   - `new_region`: the game appears in a region it never had before.

   Comment-only, download-size and last-checked edits update the stored rows but produce **no** events.
5. Write the snapshot and events to D1 in one batch.
6. **First sync ever:** store a baseline only and generate no events.
7. Queue the notification digest (below).

Change events also feed a public **Recent changes** page.

## Notifications (email only in v1)

After a sync with events, each user with email alerts on gets **at most one digest email per day**, and only if something relevant happened:

- **Owned cart:** a `new_revision` event for the same game + region where the new revision number is higher than the one they own. This is marked prominently if the new revision is complete on cart.
- **Owned cart with unknown revision:** any `new_revision` event for that game + region.
- **Watchlist entry (game + region):** any `new_revision` event, or, if the user ticked "only complete on cart", only events where the new revision is complete on cart.

Rules:
- Alerts go only to **verified** email addresses.
- Every email contains a one-click **unsubscribe** link (signed token, no login needed) and a link to the user's collection. Both HTML and plain-text bodies are sent.
- Record which events have been emailed to each user, so a re-run never sends the same alert twice.
- Design the sending code around a `NotificationChannel` interface so Discord can be added later without restructuring.

## Accounts

- **Better Auth** with the D1 database (via Drizzle).
  - **Email + password** sign-up and login, with **email verification** required before alerts are sent. Users can still sign in and build a collection before verifying.
  - **Password reset** by email.
  - **Passkeys** through Better Auth's passkey plugin. Users add a passkey from account settings, and the sign-in page offers "Sign in with a passkey" alongside the password form.
  - Better Auth's built-in rate limiting on auth endpoints.
- **Turnstile** on the sign-up, login and password-reset forms (*my call*: it's a cheap, Cloudflare-native way to stop scripted sign-ups).
- Account settings page: change password, manage passkeys, toggle email alerts, and **delete account**, which removes all of the user's data.
- Verification and reset emails go through the same Cloudflare Email Service binding as alerts.

## Pages

| Page | Who | What |
|---|---|---|
| Home | all | Search box. Signed out: what the site does and a sign-up prompt. Signed in: a collection summary ("3 of 27 carts have a newer revision") and recent changes affecting you. |
| Browse / search | all | Every game, searchable by name, with filters: platform, first/third party, region, "has complete-on-cart revision". |
| Game page | all | Per region: latest revision, version on cart, download needed and its size, cart code, comments, last checked. Past revisions. Switch 2 compatibility notes and the DRM flag where known. Signed in: "I own this" and "Watch" buttons. |
| My collection | signed in | Owned carts with status badges: *Up to date* / *Newer revision available* / *Complete-on-cart revision available* / *Revision unknown* / *Not found in sheet*. Edit or remove a cart. |
| Watchlist | signed in | Watched game + region pairs, with the complete-on-cart-only toggle. |
| Recent changes | all | Feed of change events from recent syncs. |
| Account | signed in | See Accounts. |
| Sign up / log in / reset | all | |
| About | all | Credit to Nintendo Revised, links to the sheet and their site/socials (from the *Quicklinks* tab), and how revisions work. |

A footer on every page credits Nintendo Revised and links to the source sheet (*my call*, to satisfy the anti-goal).

### Adding a cart

From a game page (or search → game), the user chooses a **region**, limited to regions that game has. Then they choose a **revision** from a list:
- the current-tab revisions for that region, and
- the game's past revisions (not region-specific, see the data notes), and
- **"I don't know"**.

There's an optional free-text note. One user can own the same game in several regions or revisions. Key cards, which have no revision, can be added but never trigger alerts.

### When the sheet loses a game

If a later sync no longer finds a game a user owns or watches, **don't delete** the entry. Mark it *Not found in sheet* and let the user re-link it to another game from the collection page. If the game reappears under the same normalised key, it re-links automatically.

## Data model (D1, sketch)

- `game(id, platform, party, name_key, display_name, first_seen_at, last_seen_at, missing_since)`
- `cart_revision(id, game_id, region, revision_number NULL, revision_extra, version_on_cart, download_available_raw, download_size, complete_on_cart, cart_code, comments, last_checked_raw, source_tab, is_current)`. Past-revision rows have `region NULL` and `is_current = 0`.
- `game_note(game_id, kind ∈ {sw2_compat, drm}, data_json)`
- `sync_run(id, started_at, finished_at, status, row_counts_json, warnings_json, error)`
- `change_event(id, sync_run_id, game_id, region, kind, revision_number, complete_on_cart, created_at)`
- `owned_cart(id, user_id, game_id, region, revision_number NULL, revision_extra, note, created_at)`
- `watch(id, user_id, game_id, region, complete_only)`
- `notification_pref(user_id, email_enabled, unsubscribe_token)`
- `notification_sent(user_id, change_event_id, channel, sent_at)`
- Better Auth's own tables (user, session, account, verification, passkey).

Users' collections reference `game.id`, so a sync must **update games in place** (matched by `platform + name_key`) rather than deleting and re-inserting them.

## Testing

- The parser, normaliser and diff are where the bugs will be. Cover them with unit tests using **fixture CSVs copied from the real sheet**, including the messy cases listed above. Also test the sanity-check abort paths and the "first sync sends nothing" rule.
- Test the notification matching rules (owned vs unknown vs watch vs complete-only) and the "never email the same event twice" rule.
- Do a light end-to-end test of sign-up, adding a cart, and seeing a "newer revision" badge.

## First build step: de-risk vinext

Before building features, scaffold the vinext app and confirm three things work together on vinext + Workers: Better Auth (email/password and passkey), D1 through Drizzle, and a `scheduled()` handler. If Better Auth doesn't work under vinext, stop and bring it back to the owner. Don't quietly switch frameworks.

## Left to the builder

- Project layout, component structure, and visual design (Tailwind, clean and readable, works on mobile and dark mode).
- The exact digest email copy and layout.
- Search implementation. A D1 `LIKE` query or a small in-memory index is fine at about 4,000 games.
- Whether to write snapshots with D1 batch statements or a staging-table swap.
- The test runner (Vitest suggested) and how to run D1 locally.

## Open items for the owner

- The **domain** the site and its emails will use. It must be onboarded to Cloudflare Email Sending before any email can be sent. Until it's known, build against config values (`APP_URL`, `EMAIL_FROM`). It's only needed at deploy time.
- The **site name**. Until then, use "Cart Revisions" as a placeholder.
