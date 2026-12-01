# Search suggestions and forgiving search — short design

Approved 2026-12-01 ("proceed" on the builder's picks).

## Intent

While typing in any search box (Home, Browse, My carts), suggest matching games. Matching is forgiving: typos ("zleda"), missing accents ("pokemon" → *Pokémon*), joined words ("mariokart") and partial words ("kirb") still find the game. Pressing Enter shows the same forgiving matches on Browse, best match first, so suggestions and results never disagree.

## Today

`GameSearch` is a plain GET form to `/games?q=`. `searchGames` requires every typed word to appear in the normalised name (`LIKE`), with no accent folding or typo tolerance. About 2,950 game groups are present.

## Goals / non-goals / anti-goals

- Goal: suggestions within a moment of typing; keyboard and screen-reader usable; search still works without JavaScript.
- Goal: Browse results with text are ranked by match quality; the other filters (console, party, region, complete) keep working with text.
- Non-goal: searching anything but names (regions, cart codes); an external search service.
- Anti-goal: noise. A forgiving match that floods results with unrelated games is worse than strict matching. Short words get no typo tolerance.

## Approaches

1. **Rank in the Worker over an in-memory list of present names** (picked). One D1 read of ~3,000 short rows, cached per isolate for 5 minutes; ranking in JS takes a few ms. Same code for suggestions and Browse.
2. SQLite FTS5 in D1: good for word search but no typo tolerance without extra machinery (trigram tables), and migrations/sync must keep the index in step.
3. Ship the whole name list to the browser and rank there: instant suggestions, but ~100 KB on every page with a search box, and Browse results (server-side) would need the same code anyway.

## Design

- `lib/search/fuzzy.ts` (pure): fold names (NFD, strip accents, lowercase, punctuation → spaces). For each query word find its best match among a name's words: exact > prefix > substring (3+ letters) > typo (edit distance with transpositions: 1 for 5+ letters, 2 for 9+, also against the word's prefix so "zeld" and "zleda" both work). Every query word must match, except "the/of/and/a". The joined query also matches the joined name ("mariokart"). Bonuses for names that start with or contain the whole query; shorter names win ties, then alphabetical. A family scores as its best-matching version, so "star-crossed" finds the Kirby page.
- `lib/search/index.ts`: loads present versions (id, name, family, platform) from D1, cached for 5 minutes per database; `suggestGames(db, q, limit 8)` returns `{ id, title, versions }` per family.
- `GET /api/search?q=` returns those suggestions (`Cache-Control: public, max-age=60`); 2+ characters, else empty.
- `searchGames` with text: rank families with the fuzzy matcher among versions that pass the other filters, then page in rank order; total = number of matching families. Without text, unchanged (alphabetical).
- `GameSearch` becomes a client component following the ARIA combobox pattern: suggestions after 2 characters (debounced ~120 ms, stale requests aborted), arrow keys move, Enter opens the highlighted game (or submits the search when nothing is highlighted), Escape closes, clicking opens. Each suggestion shows the title and its versions ("Switch · Switch 2 Edition"); a final "See all results" row submits. A polite live region announces the count. Without JavaScript the form works as before.

## Left to the builder

Exact scores and weights, the debounce delay, and the suggestion list's styling (reuse `.input`, surface and line colours).
