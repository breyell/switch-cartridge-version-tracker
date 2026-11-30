# Cartridge and Box Images Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every version section on `/games/{id}` shows its box art and cartridge side by side, with region preference US → English → others, and drawn placeholders when no image exists.

**Architecture:**
- After the daily sync, a batch job works out image candidates for each version. Switch 1 uses GameTDB, by the product code in the cart code. Switch 2 box art uses IGDB, by exact name.
- The job copies the first real image into R2 and records it in a D1 table, `version_image`.
- Pages read that table and load images through a Worker route, `/img/...`, that serves only from R2. Anything not found renders an inline SVG placeholder.

**Tech Stack:** vinext, D1 + Drizzle, R2 (`bindings.r2`), Vitest + Miniflare (D1 + R2), Playwright.

**Spec:** `docs/superpowers/specs/2026-11-30-cartridge-and-box-images-design.md`

## Global Constraints

- **Switch 2 versions are never looked up on GameTDB.** Its codes collide with Switch 1 codes, e.g. `LB-AAACA` is Donkey Kong Bananza while GameTDB's `AAACA` is Super Mario Odyssey.
- **IGDB matches must be exact.** An Edition or bundle never borrows another product's box. No confident match means a placeholder.
- **GameTDB region order:** `US, CA, EN, AU, JA, DE, FR, ES, IT, NL, KO, ZH, RU, MX, SA`, in that order. For the version's own product codes: the USA row's code first, then codes from rows in EUR/AUS/UKV/CAN, then the rest.
- **GameTDB URLs:**
  - box: `https://art.gametdb.com/switch/coverM/{R}/{ID}.jpg`
  - cart: `https://art.gametdb.com/switch/cart/{R}/{ID}.png`
- **R2 keys:**
  - GameTDB: `gametdb/{box|cart}/{R}/{ID}.{jpg|png}`
  - IGDB: `igdb/box/{image_id}.jpg`
- **Batch rules:**
  - Batch size: 150 versions per run, at most 4 concurrent fetches, 10 s timeout per fetch.
  - Accept only HTTP 200 responses with an `image/*` content type, up to 2 MB.
- **Re-checks:**
  - Missing images: after 30 days.
  - Found images from outside the US: after 30 days, replaced only when a better-ranked region is now available.
  - US images and blocked images: never.
- **Failures:** image work never fails the sync or digests. A network error writes no row, so it's retried next run; it never records "missing".
- **Serving:** `/img/{key}` serves only keys that `version_image` records as `found`. It returns `Cache-Control: public, max-age=31536000, immutable`.
- **Copy:**
  - Placeholder caption: **"No image yet"**.
  - Key-card placeholder label: **"Game-key card"**. Key-card means every current row of that version is a key card.
  - Footer credit: **"Box and cartridge images: GameTDB and IGDB."**
- **Deploying:** `pnpm run deploy`. Secrets are declared in `cloudflare.config.ts` and must exist before deploy, so IGDB secrets are added only in Task 4.

## Review Focus

1. **Switch 2 code collision.** A Switch 2 version whose code matches a GameTDB Switch 1 entry (Bananza `LB-AAACA`) must get no GameTDB request at all. Covered by Task 1 test `switch 2 versions have no GameTDB candidates` and Task 2 test `never requests GameTDB for switch 2`.
2. **Not an image.** A 200 response that isn't an image (HTML error page) or is oversized is skipped, not stored. Covered by Task 2 test `rejects non-image and oversized responses`.
3. **US art appears later.** A version first found only as JA must be upgraded once US art appears, and only then. Covered by Task 2 test `upgrades a non-US image when a better region appears`.
4. **GameTDB is down.** Thrown or timed-out fetches leave no row; the scheduled job still returns sync and digest results. Covered by Task 2 tests `network errors leave no row` and `image failure doesn't break the daily job`.
5. **Arbitrary keys in `/img`.** A path not recorded as found, such as `../`, an unknown key or a blocked image, returns 404. Covered by Task 3 test `serves only recorded keys`.

---

### Task 1: GameTDB candidates

**Files:**
- Create: `lib/images/candidates.ts`
- Test: `tests/images/candidates.test.ts`

**Interfaces:**
- Produces:
  - `type ImageKind = "box" | "cart"`
  - `interface ImageCandidate { source: "gametdb" | "igdb"; region: string; url: string; key: string; rank: number }`. Lower `rank` is better: region index × 100 + code index.
  - `productCode(cartCode: string): string | null`, which matches only `/^LA-H-([A-Z0-9]{5})-/`
  - `orderedCodes(rows: { region: string | null; cartCode: string }[]): string[]`
  - `gametdbCandidates(kind: ImageKind, codes: string[]): ImageCandidate[]`
  - `candidatesFor(version: { platform: Platform; rows: { region: string | null; cartCode: string }[] }, kind: ImageKind): ImageCandidate[]`, which returns `[]` for switch2

- [ ] **Step 1: Write failing tests**

```ts
test("productCode reads Switch 1 cart codes only", () => {
  expect(productCode("LA-H-ACBAA-USA")).toBe("ACBAA");
  expect(productCode("LB-AAACA-EUR-0")).toBeNull();   // Switch 2
  expect(productCode("LN-ACBAD-USA-0")).toBeNull();
  expect(productCode("???")).toBeNull();
  expect(productCode("")).toBeNull();
});
test("orderedCodes: USA first, then English regions, then the rest, deduped", () => {
  expect(orderedCodes([
    { region: "JPN", cartCode: "LA-H-AAAAB-JPN" }, { region: "EUR", cartCode: "LA-H-AAAAC-EUR" },
    { region: "USA", cartCode: "LA-H-AAAAA-USA" }, { region: "AUS", cartCode: "LA-H-AAAAC-AUS" },
  ])).toEqual(["AAAAA", "AAAAC", "AAAAB"]);
});
test("gametdbCandidates: region order and URLs", () => {
  const c = gametdbCandidates("cart", ["ACBAA"]);
  expect(c.map((x) => x.region).slice(0, 4)).toEqual(["US", "CA", "EN", "AU"]);
  expect(c[0]).toMatchObject({ source: "gametdb", url: "https://art.gametdb.com/switch/cart/US/ACBAA.png", key: "gametdb/cart/US/ACBAA.png" });
  expect(gametdbCandidates("box", ["ACBAA"])[0].url).toBe("https://art.gametdb.com/switch/cover/US/ACBAA.jpg");
});
test("a US image of the second code outranks a JA image of the first", () => {
  const c = gametdbCandidates("box", ["AAAAA", "BBBBB"]);
  const r = (region: string, id: string) => c.find((x) => x.region === region && x.key.includes(id))!.rank;
  expect(r("US", "BBBBB")).toBeLessThan(r("JA", "AAAAA"));
});
test("switch 2 versions have no GameTDB candidates", () => {
  expect(candidatesFor({ platform: "switch2", rows: [{ region: "USA", cartCode: "LB-AAACA-USA-0" }] }, "box")).toEqual([]);
});
```

- [ ] **Step 2: Run** `pnpm test tests/images` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement.** The candidates come out sorted by `rank`, ascending.
- [ ] **Step 4: Run** `pnpm test` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(images): GameTDB image candidates by product code and region preference`

### Task 2: Store images — table, R2, batch job, admin endpoints

**Files:**
- Modify:
  - `lib/db/schema.ts` (adds `versionImage`)
  - `cloudflare.config.ts` (`IMAGES: bindings.r2({ name: "cart-revisions-images" })`)
  - `lib/scheduled.ts`, `lib/scheduled-env.ts`
  - `tests/helpers/db.ts`, which gains `createTestEnv()` with Miniflare `r2Buckets: ["IMAGES"]` returning `{ db, bucket, dispose }`
- Create:
  - `migrations/0005_*.sql` (generated)
  - `lib/images/fetch.ts`, `lib/images/run.ts`
  - `app/api/admin/images/route.ts` (POST runs one batch)
  - `app/api/admin/images/block/route.ts` (POST `{gameId, kind}`)
  - `lib/admin.ts`, which moves the `x-sync-secret` check out of the sync route into `requireAdmin(request): Promise<Response | null>`; all three admin routes use it
- Test: `tests/images/run.test.ts`, `tests/scheduled.test.ts`

**Interfaces:**
- Consumes: `candidatesFor`, `ImageCandidate` (Task 1).
- Produces:
  - `versionImage` table:

    | Column | Type |
    |---|---|
    | `gameId` | int, references `game` |
    | `kind` | `box` / `cart` |
    | `status` | `found` / `missing` / `blocked` |
    | `source` | text, nullable |
    | `region` | text, nullable |
    | `r2Key` | text, nullable |
    | `rank` | int, nullable |
    | `checkedAt` | ms |

    The primary key is (`gameId`, `kind`).
  - `fetchImage(fetcher, url, opts?: { timeoutMs?: number; maxBytes?: number }): Promise<{ body: ArrayBuffer; contentType: string } | "absent" | "error">`. It returns `"absent"` for a 404, a non-image or an oversized body, and `"error"` for a throw, timeout or 5xx.
  - `type BoxFinder = (version: { id: number; platform: Platform; displayName: string }) => Promise<ImageCandidate[] | "error">`. This is the Switch 2 box hook; Task 4 provides the real one.
  - `runImageBatch(db: Db, bucket: R2Bucket, opts: { fetcher?: typeof fetch; now: number; limit?: number; concurrency?: number; switch2Box?: BoxFinder }): Promise<{ versions: number; found: number; missing: number; errors: number }>`
  - `blockImage(db: Db, bucket: R2Bucket, gameId: number, kind: ImageKind): Promise<boolean>`
  - `ScheduledDeps.images?: { bucket: R2Bucket; switch2Box?: BoxFinder }`, and `runScheduled` returns `{ sync, digests, images }`.

- [ ] **Step 1: Write failing tests** in `tests/images/run.test.ts`. Seed games and rows directly. The fake fetcher maps URL to response and records the URLs it was asked for.
  - `stores the best available image and records it`: Switch 1 `ACBAA` with EN and JA covers.
    - A `found` row with region `EN` and key `gametdb/box/EN/ACBAA.jpg`.
    - The R2 object exists with the right content type.
    - The cart has no candidates that return 200, so it gets a `missing` row.
  - `never requests GameTDB for switch 2`: a Switch 2 game with `LB-AAACA-USA-0`. No requested URL contains `gametdb`, and both rows are `missing` (no `switch2Box` given).
  - `rejects non-image and oversized responses`: a 200 `text/html` response and a 3 MB `image/jpeg` are both skipped. The next candidate is used if it exists, otherwise the row is `missing`.
  - `network errors leave no row`: the fetcher throws, no row is written for that kind, and `errors > 0`.
  - `missing is re-checked after 30 days, not before`: a run at `now + 29d` makes no requests, and one at `now + 31d` requests again.
  - `upgrades a non-US image when a better region appears`: first run finds JA only.
    - At +31 days with US available, the row's region becomes `US` and the old R2 object is deleted.
    - A US row is never re-requested, even at +400 days.
  - `blocked images are removed and never re-checked`: `blockImage` deletes the R2 object and sets status `blocked`. Later runs make no requests for it.
  - `processes at most limit versions per run`: `limit: 2` with 3 pending versions handles 2 of them.

  In `tests/scheduled.test.ts`, `image failure doesn't break the daily job`: with an `images.bucket` whose `put` throws, `runScheduled` still returns `sync.status === "ok"`, and `images` reports the error.
- [ ] **Step 2: Run** `pnpm test tests/images tests/scheduled.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** Run `pnpm db:generate`. Then:
  - **Pending query:** current, present (`missingSince IS NULL`) games lacking a row for a kind, or with a `missing` row checked more than 30 days ago, or a `found` row with `region != 'US'` checked more than 30 days ago. Exclude `blocked`. Order by game id and limit to `limit` versions; each version handles both kinds.
  - **Per kind:** read the version's current rows (region and cart code) and call `candidatesFor`. For a Switch 2 box, call `switch2Box`. Try candidates in rank order and stop at the first hit. For an upgrade check, only try candidates ranked better than the stored `rank`.
  - **On success:** `bucket.put(key, body, { httpMetadata: { contentType } })`, then upsert the row. Delete the old R2 key if it differs.
  - **Concurrency:** a small pool of 4 promises.
  - **Wiring:** `runScheduled` runs the batch after the sync and digests, inside try/catch, when `deps.images` is set. `scheduledDepsFromEnv` passes `{ bucket: env.IMAGES }`.
  - **Admin routes:** they return the JSON result. The block route validates that `gameId` is a positive integer and `kind` is `box` or `cart`.
- [ ] **Step 4: Run** `pnpm test`, `pnpm exec tsc --noEmit` and `pnpm db:migrate:local` — Expected: all pass.
- [ ] **Step 5: Commit** `feat(images): fetch images into R2 after the daily sync; admin run/block endpoints`

### Task 3: Serve and show — `/img` route, images on the game page, placeholders

**Files:**
- Create: `app/img/[...key]/route.ts`, `lib/images/queries.ts`, `components/VersionArt.tsx`
- Modify: `lib/collection/queries.ts` (`getGroup` versions gain `images`), `components/VersionSection.tsx` (renders `VersionArt` at the top), `components/Footer.tsx` (credit), `e2e/smoke.spec.ts`
- Test: `tests/images/serve.test.ts`, `tests/queries.test.ts`

**Interfaces:**
- Consumes: `versionImage`, `ImageKind` (Task 2).
- Produces:
  - `imageKeysFor(db: Db, gameIds: number[]): Promise<Map<number, { box: string | null; cart: string | null }>>`. It reads `found` rows only and uses a join or chunking, so at most 100 parameters.
  - `getGroup` versions gain `images: { box: string | null; cart: string | null }`.
  - `serveImage(db: Db, bucket: R2Bucket, key: string): Promise<Response>`, in `lib/images/queries.ts`, which the route calls.
  - `VersionArt({ title, label, platform, images, keyCardOnly })`.
  - Image `src` is `/img/${key}`.

- [ ] **Step 1: Write failing tests:**
  - `serves only recorded keys`:
    - A recorded `found` key returns 200 with the stored content type and the immutable Cache-Control header.
    - An unknown key, `../x` and a `blocked` row's key each return 404.
  - `getGroup includes image keys`: seed a `found` box for the ACNH Switch 1 version. Its `images` is `{ box: "<key>", cart: null }`, and the Switch 2 version's is `{ box: null, cart: null }`.
- [ ] **Step 2: Run** `pnpm test tests/images tests/queries.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `VersionArt` shows two figures side by side:
    - Box art at 160px wide (120px under the `sm` breakpoint), aspect ratio 1:1.6. Real images get `width`, `height`, `alt` text like `"{title} — {label} box art"`, and `loading="lazy"`.
    - The cartridge, 110px wide (84px small), aspect 2:3.
  - Placeholders are inline SVG using theme colours (`currentColor` and CSS variables), so they work in dark mode:
    - **Box:** a case outline with the title wrapped onto up to 4 lines, plus a console band. Switch 1 gets a red band, Switch 2 a darker band with "SWITCH 2" text.
    - **Cart:** the notched cart silhouette with the console name. Key-card-only versions get the label "Game-key card".
    - Both carry the caption "No image yet".
  - `keyCardOnly` means every current row of the version has `isKeyCard`.
- [ ] **Step 4: Verify.**
  - e2e: on the ACNH page, each version section shows two figures, each holding either an `img` or an element with the text "No image yet".
  - Run `pnpm test`, `tsc`, `pnpm build` and `pnpm test:e2e`. All pass.
  - Seed a local image with `curl -X POST localhost:5173/api/admin/images -H x-sync-secret…`, then look at ACNH, Kirby and Bravely Default at 1280px and 390px, light and dark.
- [ ] **Step 5: Commit** `feat(images): box and cartridge art per version with drawn placeholders`

### Task 4: IGDB box art for Switch 2

**Files:**
- Create: `lib/images/igdb.ts`, `tests/fixtures/igdb/*.json` (recorded responses)
- Modify: `lib/scheduled-env.ts`, `cloudflare.config.ts` (`IGDB_CLIENT_ID`, `IGDB_CLIENT_SECRET` as `bindings.secret()`), `.dev.vars.example`, `README.md`
- Test: `tests/images/igdb.test.ts`

**Interfaces:**
- Consumes: `BoxFinder`, `ImageCandidate` (Tasks 1–2), `normalizeName`, `familyKey` (`lib/sheet`).
- Produces:
  - `createIgdbBoxFinder(fetcher: typeof fetch, creds: { clientId: string; clientSecret: string }): BoxFinder`. It caches its token for the run.
  - `igdbNameKey(name: string): string`, built from `normalizeName`, then NFD with marks stripped and punctuation collapsed. This is the same normalisation as `familyKey`, but without removing the "Switch 2 Edition" suffix.

- [ ] **Step 1: Get credentials.** Ask the owner to create a Twitch developer application (dev.twitch.tv → Applications → Register; category "Website Integration"; OAuth redirect `http://localhost`). Collect the client ID and secret with `request_secret`, then put them in `.dev.vars`. Never print them.
- [ ] **Step 2: Verify the API live, and record fixtures.**
  - Get a token: `POST https://id.twitch.tv/oauth2/token?client_id=…&client_secret=…&grant_type=client_credentials`.
  - Find the Switch 2 platform id: `POST https://api.igdb.com/v4/platforms` with body `fields id,name; where name ~ *"Switch 2"*;`.
  - For 10 sheet Switch 2 names, query `games` with `search "<name>"; fields name,cover.image_id,game_localizations.cover.image_id,game_localizations.region.identifier,platforms; where platforms = (<id>); limit 20;`. Include Bananza, Mario Kart World, both Kirby and Zelda Editions, Pokémon Z-A and its Mega Dimensions bundle, Hogwarts Legacy and Bravely Default.
  - Save the responses as fixtures and ledger the match rate.
  - If fewer than 3 of the 10 match exactly, rule: ship without IGDB and leave Switch 2 boxes as placeholders. Skip to Step 6, note it in the README, and still commit the fixtures and findings.
- [ ] **Step 3: Write failing tests** against the fixtures and a fake fetcher:
  - `exact name match returns NA, then EU, then main cover`: candidates come back in that order. The URL is `https://images.igdb.com/igdb/image/upload/t_cover_big/{image_id}.jpg` and the key is `igdb/box/{image_id}.jpg`.
  - `an Edition never matches its base game`: a version named "Kirby and the Forgotten Land – Nintendo Switch 2 Edition + Star-Crossed World" doesn't match an IGDB result named "Kirby and the Forgotten Land".
  - `no exact match means no candidates`.
  - `token failure or 5xx returns "error"`.
- [ ] **Step 4: Run** `pnpm test tests/images/igdb.test.ts`. FAIL, then implement, then PASS.
- [ ] **Step 5: Wire it up.** In `scheduledDepsFromEnv`, pass `switch2Box: createIgdbBoxFinder(fetch, creds)` when both secrets are present. Requests are 4 per second at most, within IGDB's limit, and the batch's concurrency of 4 with sequential IGDB calls keeps under it.
- [ ] **Step 6: Run** `pnpm test`, `tsc`. **Commit** `feat(images): Switch 2 box art from IGDB with exact-name matching`

### Task 5: Ship

- [ ] **Step 1:** Create the R2 bucket `cart-revisions-images` with the `cf` CLI, falling back to `npx wrangler r2 bucket create`. Set `IGDB_CLIENT_ID` and `IGDB_CLIENT_SECRET` with `npx cf workers secrets update`, unless Task 4 ruled IGDB out. Expected: the bucket is listed and the secrets are set.
- [ ] **Step 2:** Run `pnpm db:migrate:remote`, then `pnpm run deploy`. Expected: 0005 applied and the deploy completes.
- [ ] **Step 3:** Backfill by POSTing `/api/admin/images` in a loop until `versions == 0`, pausing 2 seconds between runs. Expected: the counts are logged; found/total is reported per platform and kind.
- [ ] **Step 4:** Check live pages for ACNH, Kirby, Pokémon Z-A, Bananza and Bravely Default, and confirm an `/img/...` response has the immutable cache header. Update the README (sources, R2, admin block endpoint, credit), then commit and push `main`.
