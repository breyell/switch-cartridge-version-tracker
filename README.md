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
5. **Search** (`lib/search/*`): the search box suggests games as you type, and Browse ranks results best match first. Matching forgives typos, missing accents and spacing ("zleda", "pokemon", "mariokart"); it runs in the Worker over a 5-minute cached list of names, so there is no search service to run.
6. **Images** (`lib/images/*`): after the sync, the job finds box art and a cartridge photo for up to 150 versions and shrinks each one with Cloudflare Images to a WebP at twice its on-page width (box 320px, cart 220px), and stores it in the R2 bucket `cart-revisions-images`; pages load them from `/img/…`, straight from R2 with no database lookup. A stored image's bytes never change (browsers keep `/img` for a year), so a new size needs new keys. Sources, best first:
   - **GameTDB** (Switch 1, box and cart), by the product code in the cart code (`LA-H-ACBAA-USA` → `ACBAA`), preferring US, then English (CA, EN, AU), then other regions. Switch 2 versions are never looked up there, because their codes collide with Switch 1 ones.
   - **My Nintendo Store** (Switch 2 box art, `lib/images/nintendo.ts`): the US store's search finds the game, and its boxed ("Physical Edition") product's pack shot is used, trimmed by Nintendo's image CDN. The search is the undocumented one nintendo.com's own pages use.
   - **LaunchBox Games Database** (`lib/images/launchbox.ts`), only for gaps: box art on both consoles and cartridge scans on Switch 2. Switch 1 carts are never taken from it, because many there are mock-ups with made-up cart codes, and images that aren't portrait (logos filed as boxes) are skipped. The database is a 112 MB download, so a small index of it ships with the app (`lib/images/launchbox-index.json`); rebuild it now and then with `node scripts/launchbox-index.ts` (instructions at the top of the script).

   Every match is by **exact product**: a "+ DLC" bundle never borrows the plain edition's box. Anything without an image shows a drawn placeholder. Missing images, found ones from outside the US and LaunchBox ones are re-checked after 30 days.
7. **Digests** (`lib/notify/*`): each verified user whose owned or watched carts are affected gets **one email per day at most**, with one-click unsubscribe. Sent events are recorded so nobody is emailed twice, and a failed send is retried for 7 days.

## Local development

```bash
npm install -g portless            # once per machine (or: pnpm add -g portless)
pnpm install
cp .dev.vars.example .dev.vars      # local secrets (Turnstile test keys included)
pnpm db:migrate:local               # re-run after every new migration
pnpm dev                            # https://cart-revisions.localhost
```

`pnpm dev` runs Vite through [portless](https://github.com/vercel-labs/portless), which serves it at a stable HTTPS `.localhost` name instead of a port number. In a git worktree the name is prefixed with the worktree's name (`https://<worktree>.cart-revisions.localhost`), so several checkouts can run side by side. The first run asks for `sudo` once, to bind port 443, and creates a local certificate authority that it adds to the system trust store, so browsers don't warn. `portless doctor` checks the setup. Tailscale Serve also listening on port 443 is fine: it binds every address, while portless binds only loopback (`127.0.0.1` and `::1`), and macOS sends loopback connections to the more specific socket. If portless's own `sudo` prompt fails because there's no terminal, start the proxy yourself with `sudo portless proxy start --https`. Use `pnpm dev:5173` for a plain `http://localhost:5173` server without portless; Playwright uses that one.

Load real data by running the daily job once:

```bash
curl -X POST "$(portless get cart-revisions)/api/admin/sync" -H "x-sync-secret: $(grep SYNC_SECRET .dev.vars | cut -d= -f2)"
```

Notes:

- Local emails aren't delivered. The dev server log prints each one with paths to its text and HTML files under `.cloudflare/tmp/email/`, which is where you'll find verification and reset links.
- In development, `APP_URL` is the portless URL (from `PORTLESS_URL`), or `http://localhost:5173` without portless; it's set per mode in `cloudflare.config.ts`. Auth and passkeys only work on the origin `APP_URL` names, so open the app at that URL.
- If dev picks up stale settings after a `pnpm build`, delete `.cloudflare/output/`.
- If sign-up returns a 500 error, a migration probably hasn't been applied. Run `pnpm db:migrate:local`.

## Tests

```bash
pnpm test        # Vitest: parsing, diff, sync, matching, digests, auth, queries (real D1 via Miniflare)
pnpm test:e2e    # Playwright with your installed Chrome; needs network (syncs the live sheet first)
```

## Production

Live at **https://switchcarts.brendon.codes**, on the Workers Paid account (ID `f352fb536ff5675d7842403ecac14aa2`, set in `cloudflare.config.ts`):

- **R2:** `cart-revisions-images` (box and cartridge images).
- **Images:** binding `IMAGE_TRANSFORMS`, which shrinks new images. Local dev, backfill mode included, uses Miniflare's offline version.
- **D1:** `cart-revisions` (`698b48e3-3dfe-4838-9392-4480b9ddfde4`); migrations go through `pnpm db:migrate:remote`.
- **Cron:** `0 6 * * *` UTC.
- **Turnstile:** widget "Cart Revisions" for the switchcarts.brendon.codes hostname; its site key is in the config.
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
curl -X POST https://switchcarts.brendon.codes/api/admin/sync -H "x-sync-secret: <SYNC_SECRET>"
```

Images arrive with the daily job, 150 versions at a time. To push a batch through now (`?limit=N` for a smaller one), or to remove a wrong image so the placeholder shows from then on:

```bash
curl -X POST https://switchcarts.brendon.codes/api/admin/images -H "x-sync-secret: <SYNC_SECRET>"
curl -X POST https://switchcarts.brendon.codes/api/admin/images/block -H "x-sync-secret: <SYNC_SECRET>" \
  -H "content-type: application/json" -d '{"gameId": 123, "kind": "box"}'   # kind: box or cart
```

GameTDB often refuses connections from Cloudflare's network (HTTP 522). The daily job retries those the next day, so images fill in over time. To fill them in quickly, run the batches from your own machine against production:

```bash
pnpm exec vite dev --port 5174 --mode backfill    # local server bound to the production D1 and R2 — everything it does writes to production
curl -X POST localhost:5174/api/admin/images -H "x-sync-secret: <SYNC_SECRET from .dev.vars>"   # repeat until "versions": 0
```

### Turning on email

1. Set up a domain in Cloudflare Email Sending (dashboard → Email Service, or `npx wrangler email sending enable <domain>`).
2. In `cloudflare.config.ts`, set `EMAIL_FROM` to an address on that domain and `EMAIL_ENABLED` to `"true"`.
3. Run `pnpm run deploy`.

### Moving to another domain

The site runs on `switchcarts.brendon.codes`, set by `domains` in `cloudflare.config.ts`; the old `workers.dev` address only redirects there (`worker/index.ts`). To move again:

1. Put the new hostname in `domains` and in `APP_URL`. Passkeys and sign-in cookies are tied to this hostname, so passkeys added on the old address won't work on the new one, and everyone signs in again.
2. Add the new hostname to the Turnstile widget's domains (dashboard → Turnstile, or `npx cf turnstile widgets update`).
3. Run `pnpm run deploy`.

When email turns on, digests also cover changes from the previous 7 days that are newer than people's carts.

## Credits

Revision data © the Nintendo Revised community. Box and cartridge images: GameTDB, My Nintendo Store and the LaunchBox Games Database. This is an unofficial fan project and isn't affiliated with Nintendo.
