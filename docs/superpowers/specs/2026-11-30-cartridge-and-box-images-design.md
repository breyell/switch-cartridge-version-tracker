# Cartridge and box images — design

Approved 2026-11-30. Owner's decision: **exact product only** for IGDB matches — an Edition or bundle never borrows the base game's or plain Edition's box; no confident exact match ⇒ placeholder.

## Intent

On a game's page, every version (Switch 1 cart, Switch 2 Edition, + DLC bundle — see `2026-11-30-key-cards-and-game-groups-design.md`) shows **its box art and its cartridge side by side**, so people can recognise the exact product they hold. A game with one version shows that version's pair too. When no real image exists, a **placeholder** is shown in its place, never an empty gap.

## Requirements from the owner

- Box art and cartridge for every version, including single-version games.
- Region preference: **US first**; when a version was never sold in the US, prefer **English** artwork.
- Placeholders where real images aren't available.
- The owner is happy to create logins/API keys (Twitch/IGDB).
- Use Cloudflare services where possible (existing project constraint).

## Goals / non-goals / anti-goals

- Goal: a box + cart pair per version on `/games/{id}`, region-preferred, served from our own Cloudflare storage.
- Goal: images arrive automatically; new games get images within a few daily runs without anyone doing anything.
- Non-goal (v1): thumbnails in Browse, collection or emails; per-region image galleries; manual uploads.
- Anti-goal: **wrong art.** Showing another game's box (e.g. Super Mario Odyssey for Donkey Kong Bananza — both product code `AAACA` on different consoles) is worse than a placeholder. Precision beats coverage.
- Anti-goal: loading images from third-party servers on every page view, or hammering them during backfill.

## Sources (found by research)

| Version | Box art | Cartridge |
|---|---|---|
| Switch 1 | GameTDB `cover` | GameTDB `cart` |
| Switch 2 | IGDB cover | placeholder (no known source) |

- **GameTDB** (`art.gametdb.com/switch/{cover|cart}/{REGION}/{ID}.{jpg|png}`), keyed by the 5-character product code inside the sheet's cart code (`LA-H-ACBAA-USA` → `ACBAA`). Region folders include US, CA, EN (English PAL), AU, JA, DE, FR, … Sample of 40 Switch 1 games: cart photo in US/EN for ~72%, cover for ~90%. GameTDB has **no Switch 2 titles**, and Switch 2 product codes collide with Switch 1 ones, so Switch 2 versions are **never** looked up on GameTDB.
- **IGDB** (Twitch-owned API, free with a Twitch developer app; needs `client_id` + `client_secret`). Box covers only, usually one per game; region-specific covers exist for some games via localizations. Not yet verified for Switch 2 coverage — verified as the first build step once credentials exist.

## Approach (picked)

Considered:

1. **Fetch during the daily job, store in R2, serve from the Worker** (picked). One-time copy per image; pages never touch third parties; R2 is Cloudflare's object storage.
2. Hotlink third-party URLs from pages: no storage, but leaks visitors to third parties, breaks when they move files, and IGDB/GameTDB etiquette discourages it.
3. Cloudflare Images (paid transform/storage service): resizing we don't need; R2 + fixed sizes is enough.

## Design

### Region preference

For a version, collect the distinct product codes of its current sheet rows, ordered: the USA row's code first, then codes from English-speaking regions (EUR, AUS, UKV, …), then the rest.

For each code, try GameTDB region folders in this order: `US, CA, EN, AU`, then `JA, DE, FR, ES, IT, NL, KO, ZH, others`. The first hit wins, separately for box (`cover`) and cart (`cart`).

### Matching IGDB (Switch 2 box art)

- Search IGDB games on the Nintendo Switch 2 platform by the version's name.
- Accept a result only if its name, normalised the same way as the sheet's names (`normalizeName`, and `familyKey` rules for punctuation), equals the version's normalised name. A Switch 2 Edition version may also match the IGDB entry named with "Nintendo Switch 2 Edition".
- Prefer a localization cover for North America, then Europe/English, then the main cover.
- No confident match means a placeholder — never "closest result".

### Storage and serving

- R2 bucket `cart-revisions-images`, binding `IMAGES`. Keys: `{source}/{kind}/{region}/{id}.{ext}` (e.g. `gametdb/cart/US/ACBAA.png`, `igdb/box/xyz.jpg`).
- A new route `GET /img/{key}` streams from R2 with `Cache-Control: public, max-age=31536000, immutable` and the stored content type. Only keys found in the `version_image` table are served.
- D1 table `version_image`:

  | Column | Meaning |
  |---|---|
  | `game_id` | the version |
  | `kind` | `box` or `cart` |
  | `status` | `found` or `missing` |
  | `source` | `gametdb` or `igdb` |
  | `region` | where the image came from |
  | `r2_key` | where it is stored |
  | `checked_at` | last check |

  The primary key is (`game_id`, `kind`). `status` can also be `blocked` (see below).

  *Builder's call:* missing images are re-checked after 30 days. A found image from a region other than US is also re-checked after 30 days and replaced if a more-preferred region now exists, so "US first" holds as GameTDB fills in. US images are never re-fetched; blocked ones are never re-checked.

### Fetching

- After the daily sync, the scheduled job processes up to **150 versions** that have no row, or a stale `missing` row.
- Lookups go at most **4 at a time**, with a short timeout. Responses that aren't images, or are over 2 MB, are rejected.
- An admin endpoint (same `x-sync-secret` guard as `/api/admin/sync`) runs one batch on demand, so the first backfill of about 3,000 versions can be pushed through quickly from a shell loop.
- *Builder's call:* `POST /api/admin/images/block {gameId, kind}` (same guard) removes a wrong image: it deletes the R2 object and sets `status = blocked`, so the placeholder shows from then on. This is the escape hatch for the "wrong art" anti-goal.
- An image failure never fails the sync or the digests.

### Display

- At the top of each version section: box art and cartridge, side by side.
  - Box art is about 160px wide on desktop. The cartridge is shown at its natural proportion beside it.
  - On phones the pair sits side by side at smaller sizes.
  - Each image has `alt` text naming the version and image kind, plus width and height to avoid layout shift, and `loading="lazy"` for sections after the first.
- Placeholders are inline SVG drawn in the site's style:
  - The cartridge placeholder uses the notched `.cart` silhouette, with the console name on it.
  - The box placeholder is a case outline with the version's title.
  - Both say "No image yet" in muted text.
  - A Switch 2 placeholder is visually distinct from a Switch 1 one, for example by its label colour band.
- Key-card versions show their box art and a cartridge placeholder marked "Game-key card", unless a real image exists. *Builder's call:* a version counts as key-card here only when **every** current row is a key card (the same rule as Browse's "Key card" tag); mixed versions get the normal placeholder.
- Footer credit: "Box and cartridge images: GameTDB and IGDB."

### Secrets and config

- Secrets: `IGDB_CLIENT_ID`, `IGDB_CLIENT_SECRET`.
- The Twitch app token comes from the client-credentials flow and is cached in memory for one run.
- Without these secrets, the Switch 2 box art step is skipped and placeholders show.
- *Builder's call:* build GameTDB, placeholders and storage first, since they're useful on their own, and IGDB last. The owner creates the Twitch app when that step starts. If the live API shows poor Switch 2 coverage, ship with Switch 2 placeholders and report the numbers; no second source in this project.

## Left to the builder

- Exact placeholder artwork, the batch size within limits, and IGDB query details. Verify the platform id and the localization fields against the live API.
- Image sizes to request: GameTDB `cover` vs `coverM`, and the IGDB `t_cover_big` size.
- Test fixtures for both sources.

## Addendum 2026-12-14: Switch 2 sources and gap filling

IGDB was never built. Measured against the 69 Switch 2 versions on the sheet:

- **My Nintendo Store** (US) now supplies Switch 2 box art: the boxed product's pack shot, found through the store's own search, exact product only (the boxed product's name must match, so "+ DLC" bundles never borrow the plain edition's box; images not named after their SKU are promos, not pack shots). 22 of 25 first-party versions and 2 third-party ones.
- **LaunchBox Games Database** fills gaps, ranked after every GameTDB candidate: box art on both consoles, cartridge scans on Switch 2. Its Switch 1 carts are never used (many are mock-ups with made-up codes such as `NX-X-SWITCH-USA`), and non-portrait images are skipped. A bundled index (`scripts/launchbox-index.ts`) replaces the 112 MB download.
- Migration `0006` makes every missing image due again so the new sources are tried at once.
- Result locally: Switch 2 boxes 0 → 42 of 69 (23 of 25 first-party), Switch 2 carts 0 → 6. One wrong LaunchBox box (Tomb Raider: Definitive Edition, not the Switch 2 box) was blocked with the admin endpoint. The rest are mostly third-party games no source has yet.
