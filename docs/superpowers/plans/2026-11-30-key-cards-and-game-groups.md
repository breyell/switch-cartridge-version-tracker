# Key Cards and Game Groups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Label game-key cards clearly, and show every version of a game (Switch 1, Switch 2 Edition, Switch 2 Edition + DLC) on one page and one Browse row.

**Architecture:** The parser flags key-card rows and the sync stores `cart_revision.is_key_card` plus a `game.family_key` computed by a pure `familyKey()` function. Browse groups by `family_key` in SQL; the game page loads every game sharing the requested game's `family_key` and renders one section per version. Game ids, ownership, watches and alerts stay per game.

**Tech Stack:** vinext (Next.js App Router API), D1 + Drizzle (drizzle-kit migrations), Vitest + Miniflare D1, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-30-key-cards-and-game-groups-design.md`

## Global Constraints

- Existing `/games/{id}` URLs keep working; game ids never change; never delete `game` rows.
- Ownership, watches and alerts stay per game (per version). Owning a Switch 1 cart never matches Switch 2 Edition events.
- "+" alone never means DLC. Only text after "Switch 2 Edition" is treated as a DLC suffix.
- D1: ≤100 bound parameters per statement; the snapshot write stays one atomic `d1.batch`.
- Copy: key-card badge reads **"Game-key card · download required"**; Browse tag reads **"Key card"** (all current listings are key cards) or **"Some key cards"** (mixed).
- Section labels: `Nintendo Switch` (switch1); `Nintendo Switch 2 Edition` + optional ` + <DLC>` when the name contains "Switch 2 Edition"; otherwise `Nintendo Switch 2`.
- Deploy with `pnpm run deploy`; apply migrations with `pnpm db:migrate:local` / `pnpm db:migrate:remote`.

## Review Focus

1. Titles containing "+" that are not DLC (*Advance Wars 1+2: Reboot Camp*, *The Binding of Isaac: Repentance* vs *Repentance+*) must stay separate groups. → Task 1 test `familyKey keeps "+" titles apart`.
2. Two versions on the same console in one group (*Pokemon Legends Z-A - Nintendo Switch 2 Edition* and *… + Mega Dimensions*) render two working sections whose element ids don't collide. → Task 4 test `getGroup returns every version` + Task 5 unique ids (`region-${gameId}-${region}`) and e2e step.
3. A key card that carries a revision number (Pokémon Pokopia JPN "00", `Key`) is a key card: no "Rev 00" choice, no download badge, no complete-on-cart. → Task 1 parse test, Task 3 options test.
4. A group member that dropped off the sheet: Browse omits it from versions and title; the page still shows its section with the missing notice. → Task 4 test `missing members are left out of Browse`.
5. Pagination counts groups, not games (`total` = distinct groups). → Task 4 test `total counts groups`.

---

### Task 1: Key-card flag and family key in the sheet layer

**Files:**
- Create: `lib/sheet/family.ts`
- Modify: `lib/sheet/normalize.ts`, `lib/sheet/types.ts` (`CurrentRow.isKeyCard: boolean`), `lib/sheet/parse.ts`, `tests/helpers/rows.ts` (default `isKeyCard: false`)
- Test: `tests/sheet/family.test.ts`, `tests/sheet/normalize.test.ts`, `tests/sheet/parse.test.ts`

**Interfaces:**
- Produces: `isKeyCardRow(revisionRaw: string, downloadRaw: string, comments: string): boolean` (normalize.ts); `familyKey(nameKey: string): string`, `versionLabel(platform: Platform, displayName: string): string` (family.ts); `CurrentRow.isKeyCard`.

- [ ] **Step 1: Write failing tests**

```ts
// tests/sheet/normalize.test.ts
test("isKeyCardRow", () => {
  expect(isKeyCardRow("00", "Key", "Download updates to version 1.0.2")).toBe(true); // Pokopia
  expect(isKeyCardRow("-", "Key", "Game key card")).toBe(true);
  expect(isKeyCardRow("", "", "Game key card")).toBe(true);
  expect(isKeyCardRow("-", "-", "")).toBe(true);
  expect(isKeyCardRow("001", "No", "Complete on cart")).toBe(false);
  expect(isKeyCardRow("000", "Yes", "Download updates to version 3.0.10")).toBe(false); // KeyWe
});

// tests/sheet/family.test.ts
const fk = (name: string) => familyKey(normalizeName(name));
test("Switch 2 Editions and DLC bundles join their base game", () => {
  expect(fk("Kirby and the Forgotten Land – Nintendo Switch 2 Edition + Star-Crossed World")).toBe(fk("Kirby and the Forgotten Land"));
  expect(fk("Sonic Racing: Crossworlds Switch 2 Edition")).toBe(fk("Sonic Racing: CrossWorlds"));
  expect(fk("Trails in the Sky 2nd Chapter Nintendo Switch 2 Edition")).toBe(fk("Trails in the Sky 2nd Chapter"));
  expect(fk("Pokemon Legends Z-A - Nintendo Switch  2 Edition + Mega Dimensions")).toBe(fk("Pokémon Legends: Z-A"));
  expect(fk("Xenoblade Chronicles X: Definitive Edition - Nintendo Switch 2 Edition")).toBe(fk("Xenoblade Chronicles X : Definitive Edition"));
  expect(fk("Minishoot' Adventures - Nintendo Switch 2 Edition")).toBe(fk("Minishoot Adventures"));
});
test("hand-kept aliases", () => {
  expect(fk("Dave the Diver: Complete Edition - Nintendo Switch 2 Edition")).toBe(fk("Dave the Diver Anniversary Edition"));
  expect(fk("Rune Factory: Guardians of Azuma - Nintendo Switch 2 Edition")).toBe(fk("Rune Factory : Guardians of Azuma (Earth Dancer Edition)"));
});
test('familyKey keeps "+" titles apart', () => {
  expect(fk("The Binding of Isaac: Repentance+")).not.toBe(fk("The Binding of Isaac: Repentance"));
  expect(fk("Advance Wars 1+2: Reboot Camp")).toBe("advance wars 1+2 reboot camp");
  expect(fk("Rune Factory 3 (Special Edition)")).not.toBe(fk("Rune Factory 3 (Golden Memories Edition)"));
  expect(fk("Hades")).not.toBe(fk("Hades II"));
});
test("versionLabel", () => {
  expect(versionLabel("switch1", "Kirby and the Forgotten Land")).toBe("Nintendo Switch");
  expect(versionLabel("switch2", "Kirby and the Forgotten Land – Nintendo Switch 2 Edition + Star-Crossed World")).toBe("Nintendo Switch 2 Edition + Star-Crossed World");
  expect(versionLabel("switch2", "Pokemon Legends Z-A - Nintendo Switch  2 Edition")).toBe("Nintendo Switch 2 Edition");
  expect(versionLabel("switch2", "Sonic Racing: Crossworlds Switch 2 Edition")).toBe("Nintendo Switch 2 Edition");
  expect(versionLabel("switch2", "Mario Kart World")).toBe("Nintendo Switch 2");
});

// tests/sheet/parse.test.ts — CSV with header + "Pokemon Pokopia,00, N/A,Key,6.2 GB,JPN,LP-AAB5A-JPN-0,Download updates to version 1.0.2,"
// expect rows[0]: isKeyCard true, completeOnCart false, revisionNumber 0
```

- [ ] **Step 2: Run** `pnpm test tests/sheet` — Expected: FAIL (`isKeyCardRow`/`familyKey` not exported).

- [ ] **Step 3: Implement**
  - `isKeyCardRow`: true when download is `key` (case-insensitive, trimmed), the comment contains "game key card" or "game-key card", or the revision is blank or `-`.
  - `familyKey`, applied in order to the already-normalised name key:
    1. NFD + strip `\p{M}`.
    2. Drop `/[\s:-]*(nintendo\s+)?switch\s*2\s+edition\b.*$/`.
    3. Replace `/[^\p{L}\p{N}+]+/gu` with a space; collapse and trim.
    4. Look up `ALIASES: Record<string,string>` with exactly `{"dave the diver anniversary edition": "dave the diver", "dave the diver complete edition": "dave the diver", "rune factory guardians of azuma earth dancer edition": "rune factory guardians of azuma"}`.
  - `versionLabel`: switch1 → `Nintendo Switch`; switch2 with `/(?:nintendo\s+)?switch\s+2\s+edition(.*)$/i` → `Nintendo Switch 2 Edition` + the trimmed rest (prefixed with a space when non-empty); else `Nintendo Switch 2`.
  - Parser: set `isKeyCard`; when true, force `completeOnCart: false`.

- [ ] **Step 4: Run** `pnpm test` — Expected: all pass (existing tests unaffected; `row()` default added).

- [ ] **Step 5: Commit** `feat(sheet): detect game-key cards and compute game family keys`

### Task 2: Store `is_key_card` and `family_key`

**Files:**
- Modify: `lib/db/schema.ts`, `lib/sync/persist.ts`
- Create: `migrations/0004_*.sql` (generated) + appended backfill
- Test: `tests/sync/run.test.ts`

**Interfaces:**
- Consumes: `familyKey`, `CurrentRow.isKeyCard` (Task 1).
- Produces: `game.familyKey` (`family_key text not null default ''`, index `game_family_key`), `cartRevision.isKeyCard` (`is_key_card integer boolean not null default false`). The game upsert also refreshes `display_name` and `family_key`.

- [ ] **Step 1: Write failing test** in `tests/sync/run.test.ts`: after a fixture sync,
  - the Switch 1 *Animal Crossing: New Horizons* and the Switch 2 *… - Nintendo Switch 2 Edition* have equal `familyKey`;
  - the *Bravely Default: Flying Fairy HD Remaster* rows all have `isKeyCard === true`;
  - *1-2-Switch* rows have `isKeyCard === false`.
  Add a second sync in which a game's display name changes only in case/spacing, and expect `displayName` to update.
- [ ] **Step 2: Run** `pnpm test tests/sync/run.test.ts` — Expected: FAIL (no such columns).
- [ ] **Step 3: Implement.**
  - Add the schema columns, then run `pnpm db:generate`.
  - Append `UPDATE game SET family_key = name_key WHERE family_key = '';` to the generated SQL.
  - In `persist.ts`, the games map carries `familyKey: familyKey(r.nameKey)`. The upsert inserts `family_key` and on conflict sets `display_name = excluded.display_name, family_key = excluded.family_key`.
  - `revisionInsert` adds `is_key_card` from `j("isKeyCard")`. Map booleans to 1/0 as `completeOnCart` does; past rows get 0.
- [ ] **Step 4: Run** `pnpm test` and `pnpm db:migrate:local` — Expected: all pass, and the migration applies.
- [ ] **Step 5: Commit** `feat(sync): store key-card flag and family key`

### Task 3: Key-card logic in revision choices and the region tile

**Files:**
- Modify: `lib/collection/options.ts`, `components/Badges.tsx` (add `KeyCardBadge`), `components/RegionTile.tsx`
- Test: `tests/collection/options.test.ts`

**Interfaces:**
- Consumes: `RevisionRow.isKeyCard` (Task 2).
- Produces: `KeyCardBadge(): JSX.Element` with the copy "Game-key card · download required"; `RegionTile` gains a `gameId: number` prop (used in the heading id).

- [ ] **Step 1: Write failing test**: for a region whose only current row is `{revisionNumber: 0, isKeyCard: true}`, `revisionOptions` returns values `["unknown", "key_card"]` with no `known:0:` option; a region with a normal Rev 1 row returns no `key_card` option.
- [ ] **Step 2: Run** `pnpm test tests/collection/options.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `revisionOptions`: skip current rows that are key cards when listing revisions, and offer `key_card` when `current.some(r => r.isKeyCard)`.
  - `RegionTile`:
    - for key-card rows, the headline is "Game-key card", with "Rev NN" as small muted text when there's a number, and `KeyCardBadge` replaces the complete/download badge;
    - heading id is `region-${gameId}-${region}`.
- [ ] **Step 4: Run** `pnpm test` — Expected: PASS.
- [ ] **Step 5: Commit** `feat: label game-key cards on region tiles and revision choices`

### Task 4: Group queries

**Files:**
- Modify: `lib/collection/queries.ts`
- Test: `tests/queries.test.ts`

**Interfaces:**
- Consumes: `game.familyKey`, `cartRevision.isKeyCard`, `versionLabel`.
- Produces:
  - `GameListItem` becomes `{ id: number /* first present member, Switch 1 first */; title: string; versions: { id: number; label: string }[]; regions: string[]; hasComplete: boolean; keyCards: "none" | "some" | "all" }`.
  - `searchGames(db, q)` returns one item per family. `total` is the count of distinct families with at least one present member matching the filters.
  - `getGroup(db, id: number): Promise<GameGroup | null>`, where `GameGroup = { title: string; versions: (GameDetail & { label: string })[] }`. It holds every member (missing ones included), ordered switch1 first, then by label.
  - `groupTitle(names: string[]): string` returns the shortest name, with ties going to the alphabetically first.

- [ ] **Step 1: Write failing tests** in `tests/queries.test.ts`, using the fixture sync already in `beforeAll`:
  - `searchGames groups versions`: searching "animal crossing new horizons" gives one item.
    - Its `title` is "Animal Crossing: New Horizons".
    - Its `versions.map(v => v.label)` equals `["Nintendo Switch", "Nintendo Switch 2 Edition"]`.
  - `total counts groups`: with no text, `total` equals the number of distinct `familyKey` among games with `missingSince IS NULL`.
  - `key card tag`: the Bravely Default item has `keyCards === "all"`, and *1-2-Switch* has `"none"`.
  - `getGroup returns every version`: `getGroup` on the Switch 2 ACNH id returns 2 versions, the Switch 1 one first, with title "Animal Crossing: New Horizons".
  - `missing members are left out of Browse`: after setting one member's `missingSince`, its search item lists one version, but `getGroup` still returns 2.
  - Update the existing KIRBY and pagination expectations to use `title`.
- [ ] **Step 2: Run** `pnpm test tests/queries.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** Keep within D1's 100-parameter limit by using joins on `family_key`, not id lists.
  - The page query selects `family_key` from `game` with the existing filters, grouped by `family_key`, ordered by `family_key`, with limit and offset. `total` is `count(distinct family_key)` under the same filters.
  - Then load present members with `family_key IN (page keys)` (at most 50 params).
  - Then load facts per family by joining `cart_revision` to `game` on the same keys: regions, `max(complete_on_cart)`, and `min`/`max(is_key_card)`.
  - `getGroup` reads the requested game's `family_key`, selects all members, and calls the existing `getGame` for each.
- [ ] **Step 4: Run** `pnpm test` — Expected: PASS.
- [ ] **Step 5: Commit** `feat: group game versions by family`

### Task 5: Browse rows and the grouped game page

**Files:**
- Modify: `app/games/page.tsx`, `app/games/[id]/page.tsx`, `e2e/smoke.spec.ts`
- Create: `components/VersionSection.tsx` (server component: one version's notice, own/watch controls, region tiles, notes, earlier revisions; it holds what the page renders today for one game)

**Interfaces:**
- Consumes: `searchGames`/`GameListItem`, `getGroup`/`GameGroup` (Task 4), `KeyCardBadge`, `RegionTile` with `gameId` (Task 3).

- [ ] **Step 1: Update e2e first.** After opening ACNH:
  - expect h1 "Animal Crossing: New Horizons";
  - expect section headings "Nintendo Switch" and "Nintendo Switch 2 Edition";
  - scope the revision select and the "Add to my carts" button to `page.getByRole("region", { name: "Nintendo Switch", exact: true })`.

  Add a check that `/games?q=bravely+default` shows "Key card", and that the game page shows "Game-key card · download required".
- [ ] **Step 2: Implement Browse.** Each row links to `/games/{item.id}` and shows:
  - the `title`;
  - the version labels joined with " · ", shortened to "Switch", "Switch 2" and "Switch 2 Edition" (keeping "+ DLC" text out of the row);
  - the regions;
  - `CompleteBadge` when `hasComplete`;
  - a "Key card" or "Some key cards" tag in the muted badge style.
- [ ] **Step 3: Implement the game page.**
  - h1 is `group.title`, and the metadata title is the same.
  - Each version renders a `<section aria-labelledby>` with:
    - an h2 holding the label;
    - the full sheet name in muted text when it differs from the title;
    - publisher text and `VersionSection`.
  - The "I own this" list shows "Key card" for key-card carts.
  - `notFound()` when `getGroup` is null.
- [ ] **Step 4: Verify.**
  - Run `pnpm test`, `pnpm exec tsc --noEmit`, `pnpm build` and `pnpm test:e2e`. All should pass.
  - Manually check `/games?q=kirby` and the Kirby, Pokémon Z-A (three sections) and Bravely Default pages at desktop and 390px widths in the dev server.
- [ ] **Step 5: Commit** `feat: one page per game with a section per version; key-card tags in Browse`

### Task 6: Ship

- [ ] **Step 1:** Run `pnpm db:migrate:remote`. Expected: 0004 applied.
- [ ] **Step 2:** Run `pnpm run deploy`, then POST `/api/admin/sync` with the `SYNC_SECRET`. Expected: `ok`, no new change events beyond real sheet changes.
- [ ] **Step 3:** Check the live `/games?q=zelda` and the ACNH page. Expected: grouped rows and sections; Bravely Default tagged as a key card.
- [ ] **Step 4:** Update the README "How it works" with one line on groups and key cards, then commit and push `main`.
