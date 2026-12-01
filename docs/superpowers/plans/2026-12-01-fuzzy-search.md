# Search Suggestions and Fuzzy Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Forgiving, ranked game search shared by as-you-type suggestions and the Browse results page.

**Spec:** `docs/superpowers/specs/2026-12-01-fuzzy-search-design.md`

## Global Constraints

- Fold: NFD + strip marks, lowercase, `normalizeName` rules, every non-letter/digit → space.
- Typo tolerance: 0 for words under 5 letters, 1 for 5–8, 2 for 9+. Stop words never fail a match: `the, of, and, a`.
- Suggestions: 2+ characters, at most 8, `Cache-Control: public, max-age=60`.
- Index cache: 5 minutes, per database object.
- D1: ≤100 bound parameters per statement.

### Task 1: Fuzzy matcher

**Files:** create `lib/search/fuzzy.ts`; test `tests/search/fuzzy.test.ts`.

**Produces:** `fold(s): string`; `type SearchEntry = { id: number; familyKey: string; name: string; platform: Platform }`; `rankFamilies(entries, query): { familyKey: string; id: number; score: number }[]` (best version per family, best first; ties: shorter name, then alphabetical).

- [ ] Failing tests: typo "zleda" finds Zelda; "pokemon snap" finds "New Pokémon Snap"; "mariokart" finds "Mario Kart 8 Deluxe"; "kirb" finds Kirby; "kirby star" finds the Kirby Switch 2 Edition family; "Bayonetta" ranks "Bayonetta" before "Bayonetta 2"; "the zelda" ignores "the"; short words get no typos ("mari" doesn't match "mars"); "zzzz" finds nothing; a family appears once.
- [ ] Run `pnpm test tests/search` → FAIL; implement; → PASS. Commit `feat(search): fuzzy name matcher`.

### Task 2: Server side — index, suggestions endpoint, ranked Browse

**Files:** create `lib/search/index.ts`, `app/api/search/route.ts`; modify `lib/collection/queries.ts` (`searchGames`), move `shortVersions` to `lib/sheet/family.ts`; tests `tests/search/index.test.ts`, `tests/queries.test.ts`.

**Produces:** `loadSearchEntries(db): Promise<SearchEntry[]>` (cached); `suggestGames(db, q, limit = 8): Promise<{ id: number; title: string; versions: string }[]>`.

- [ ] Failing tests: `suggestGames` with a typo returns the right group with title and versions; under 2 characters returns `[]`; `searchGames({ text: "zleda" })` finds Zelda; text plus `platform: "switch2"` only returns families with a matching Switch 2 version; results come best match first; existing search tests still pass.
- [ ] Implement; `pnpm test`, `tsc`. Commit `feat(search): ranked fuzzy results and a suggestions endpoint`.

### Task 3: Suggestions UI

**Files:** modify `components/GameSearch.tsx` (client component), `e2e/smoke.spec.ts`.

- [ ] Combobox per the spec. e2e: type "animal crosing" on Browse → a suggestion "Animal Crossing: New Horizons" appears → ArrowDown, Enter → the game page's h1 is "Animal Crossing: New Horizons". Pressing Enter on "zleda" without choosing shows Zelda results.
- [ ] `pnpm test`, `tsc`, `pnpm build`, `pnpm test:e2e`; look at it at 390px and 1280px, light and dark. Commit `feat(search): suggestions as you type`.

### Task 4: Ship

- [ ] Final review (fresh reviewer), fixes, merge to main, `pnpm run deploy`, check live search for "zleda", "pokemon", "mariokart". README "How it works" line. Push.
