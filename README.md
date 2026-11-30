# Cart Revisions

Track the Nintendo Switch / Switch 2 cartridges you own and get an email when a newer **cartridge revision** is printed for your region.

All revision data comes from the [Nintendo Revised community spreadsheet](https://docs.google.com/spreadsheets/d/1CEABCBrPv1tWf89hSZqUunK0JW-sQo8XpxuvZhdtHQs/htmlview). A daily job reads the sheet; the site never edits it.

- **Stack:** pnpm · [vinext](https://github.com/cloudflare/vinext) (Next.js App Router API on Vite) · Tailwind CSS v4 · Cloudflare Workers · D1 + Drizzle · Better Auth (email/password + passkeys) · Turnstile · Cloudflare Email Service
- **Design spec:** `docs/superpowers/specs/2026-11-29-cartridge-tracker-design.md`
- **Build plan:** `docs/superpowers/plans/2026-11-29-cartridge-tracker.md`

## How it works

1. **Daily sync** (`worker/index.ts` → `lib/scheduled.ts`, cron `0 6 * * *` UTC) downloads each sheet tab as CSV, parses and normalises it (`lib/sheet/*`), and sanity-checks it. The sync is abandoned with **no writes and no emails** if any tab fails to download, isn't CSV, is missing a column, or loses more than 20% of its rows.
2. It compares every game + region against the **highest revision ever seen** (`revision_high_water`). A higher number creates a `new_revision` event. Because the comparison is against the highest ever seen, a revision that is lowered by mistake and later restored never alerts twice. The very first sync is only a baseline.
3. The whole snapshot is written to D1 in **one atomic batch**. Rows are sent as JSON and expanded with `json_each`, so about 4,300 rows need only a handful of statements.
4. **Versions and key cards:** every version of a game (Switch 1 cart, Switch 2 Edition, "Switch 2 Edition + DLC" bundles) shares a `family_key` (`lib/sheet/family.ts`, with a short hand-kept alias list for names too different to match), so Browse and the game page show them together, one section per version. Rows with "Key" in *Download Available?* or a "Game key card" comment are stored as game-key cards and labelled as such.
5. **Digests** (`lib/notify/*`): each verified user whose owned or watched carts are affected gets **one email per day at most**, with one-click unsubscribe. Sent events are recorded so nobody is emailed twice, and a failed send is retried for 7 days.

## Local development

```bash
pnpm install
cp .dev.vars.example .dev.vars      # local secrets (Turnstile test keys included)
pnpm db:migrate:local               # re-run after every new migration
pnpm dev                            # http://localhost:5173
```

Load real data by running the daily job once:

```bash
curl -X POST http://localhost:5173/api/admin/sync -H "x-sync-secret: $(grep SYNC_SECRET .dev.vars | cut -d= -f2)"
```

Notes:

- Local emails aren't delivered. The dev server log prints each one with paths to its text and HTML files under `.cloudflare/tmp/email/`, which is where you'll find verification and reset links.
- In development, `APP_URL` is `http://localhost:5173`; it's set per mode in `cloudflare.config.ts`.
- If dev picks up stale settings after a `pnpm build`, delete `.cloudflare/output/`.
- If sign-up returns a 500 error, a migration probably hasn't been applied. Run `pnpm db:migrate:local`.

## Tests

```bash
pnpm test        # Vitest: parsing, diff, sync, matching, digests, auth, queries (real D1 via Miniflare)
pnpm test:e2e    # Playwright with your installed Chrome; needs network (syncs the live sheet first)
```

## Production

Live at **https://cart-revisions.breyell.workers.dev**, on the Workers Paid account (ID `f352fb536ff5675d7842403ecac14aa2`, set in `cloudflare.config.ts`):

- **D1:** `cart-revisions` (`698b48e3-3dfe-4838-9392-4480b9ddfde4`); migrations go through `pnpm db:migrate:remote`.
- **Cron:** `0 6 * * *` UTC.
- **Turnstile:** widget "Cart Revisions" for the workers.dev hostname; its site key is in the config.
- **Secrets:** `BETTER_AUTH_SECRET`, `UNSUBSCRIBE_SECRET`, `SYNC_SECRET`, `TURNSTILE_SECRET_KEY`. Change one with `npx cf workers secrets update <NAME>`.
- **Email is off** (`EMAIL_ENABLED = "false"` in production). There's no sending domain yet, so verification, password resets and alerts are paused, and the site says so. Passkeys need a verified email, so they're unavailable until email is on. The daily sync still runs and records changes.

### Deploying changes

```bash
npx cf auth login                     # once per machine; pick the Workers Paid account
pnpm db:migrate:remote                # only when migrations/ changed
pnpm run deploy                       # builds and deploys (use `pnpm run deploy`, not `pnpm deploy`)
```

Run the daily job by hand (for example after a deploy) with:

```bash
curl -X POST https://cart-revisions.breyell.workers.dev/api/admin/sync -H "x-sync-secret: <SYNC_SECRET>"
```

### Turning on email (and moving to your own domain)

1. Pick a domain or subdomain on the account, for example `carts.retrohardwaretracker.com`, and add it to the Worker with `domains: ["carts.retrohardwaretracker.com"]` in `cloudflare.config.ts`.
2. Set up that domain in Cloudflare Email Sending (dashboard → Email Service, or `npx wrangler email sending enable <domain>`).
3. In `cloudflare.config.ts`, set:
   - `APP_URL` to the new `https://…` address. Passkeys are tied to this hostname, so ones added on the old address won't work on the new one.
   - `EMAIL_FROM` to an address on that domain.
   - `EMAIL_ENABLED` to `"true"`.
4. Add the new hostname to the Turnstile widget's domains (dashboard → Turnstile).
5. Run `pnpm run deploy`.

When email turns on, digests also cover changes from the previous 7 days that are newer than people's carts.

## Credits

Revision data © the Nintendo Revised community. This is an unofficial fan project and isn't affiliated with Nintendo.
