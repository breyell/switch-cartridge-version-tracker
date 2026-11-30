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
4. **Digests** (`lib/notify/*`): each verified user whose owned or watched carts are affected gets **one email per day at most**, with one-click unsubscribe. Sent events are recorded so nobody is emailed twice, and a failed send is retried for 7 days.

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

## Deploying to Cloudflare

Requires the Workers Paid plan (password hashing exceeds the free plan's CPU limit).

1. **Log in:** `npx cf auth login`.
2. **Create the database:** `npx cf d1 create` (name it `cart-revisions`). Then export its ID for every deploy and migration:
   ```bash
   export D1_DATABASE_ID=<the new database id>
   pnpm db:migrate:remote
   ```
3. **Choose the domain** and replace the placeholders in `cloudflare.config.ts`:
   - `APP_URL`: `https://cartrevisions.example` becomes your site's URL. Passkeys are tied to this hostname.
   - `EMAIL_FROM`: `alerts@cartrevisions.example` becomes an address on your domain.
   - `domains`: add your domain to the Worker config to serve it there.
4. **Set up Email Sending** for that domain (Cloudflare dashboard → Email Service, or `npx wrangler email sending enable <domain>`). Emails fail until the domain is set up.
5. **Create a Turnstile widget** for the domain. Put its site key in `TURNSTILE_SITE_KEY` in `cloudflare.config.ts`; the secret key goes in the next step.
6. **Set the secrets.** Use long random values; the app refuses to start auth with short ones.
   ```bash
   npx cf workers secrets update BETTER_AUTH_SECRET    # ≥ 32 chars, e.g. `openssl rand -base64 48`
   npx cf workers secrets update UNSUBSCRIBE_SECRET    # ≥ 32 chars
   npx cf workers secrets update SYNC_SECRET           # ≥ 32 chars
   npx cf workers secrets update TURNSTILE_SECRET_KEY  # from the Turnstile widget
   ```
7. **Deploy:** `pnpm deploy`.
8. **Run the first sync** to record a baseline. It sends no emails.
   ```bash
   curl -X POST https://<your-domain>/api/admin/sync -H "x-sync-secret: <SYNC_SECRET>"
   ```
   After that, the cron runs daily at 06:00 UTC.

## Credits

Revision data © the Nintendo Revised community. This is an unofficial fan project and isn't affiliated with Nintendo.
