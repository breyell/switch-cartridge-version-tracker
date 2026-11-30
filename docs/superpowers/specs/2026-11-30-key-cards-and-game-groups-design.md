# Key cards and game groups — short design

Approved 2026-11-30.

## Intent

1. Make it obvious when a listing is a **game-key card** (a cartridge that only unlocks a download), not a real cart.
2. Show every version of a game — the Switch 1 cart, the Switch 2 Edition, and any "Switch 2 Edition + DLC" bundle — on **one page**, with a section per version.

## Today

- A row counts as a key card only when its revision is blank. The sheet actually marks key cards with `Key` in *Download Available?* (and usually "Game key card" in comments). Pokémon Pokopia JPN ("Rev 00", `Key`) shows as a normal cart with "Download needed". Browse never marks key cards.
- Each `(platform, name)` is its own game and page, so *Kirby and the Forgotten Land* and *Kirby … – Nintendo Switch 2 Edition + Star-Crossed World* are unrelated.

## Goals / non-goals

- Goal: key cards labelled on the game page, in Browse, and in the "I own this" choices.
- Goal: one Browse row and one page per game group; the page lists each version as its own section with its own regions, ownership and watch controls.
- Non-goal: carrying ownership or alerts across versions. Owning the Switch 1 cart does not alert you about Switch 2 Edition revisions — they are different cartridges.
- Anti-goal: breaking existing `/games/{id}` links, collections, watches or emails. Game ids stay as they are.
- Anti-goal: false groupings. "+" alone does not mean DLC (*Advance Wars 1+2*, *Bibi + Tina*).

## Approach (picked)

**Stored group key, computed during sync.** Considered:

- *Stored `family_key` on `game`, set by the sync* (picked): lets Browse group and paginate in SQL; one place for the matching rules.
- *Group at read time in JS*: Browse pagination would need every game loaded per request.
- *Hand-kept list only*: misses new Switch 2 Editions until someone edits code.

## Design

- **Key cards.** New `is_key_card` on `cart_revision`. A row is a key card when *Download Available?* is `Key` or the comment says "game key card". *(Changed during review: the blank/`-` revision rule was dropped. On the live sheet every real key card says `Key`, and blank revisions only matched real carts like Narita Boy.)* UI uses this flag instead of `revisionNumber === null`:
  - Region tile: "Game-key card" headline plus a "Download required" note; any revision shown as secondary.
  - Browse: a "Key card" tag on rows where every current listing is a key card; "Some key cards" when mixed.
  - Revision choices: the existing "Game-key card" option appears when the region has a key-card row.
  - High-water/alerts: key-card rows keep today's behaviour (no revision number ⇒ no new-revision alert); a key card that has a revision number is treated like today too.
- **Group key** (`familyKey(nameKey)` in `lib/sheet/family.ts`): strip diacritics, unify spacing around `:`/`-`, drop a trailing "(Nintendo) Switch 2 Edition" and everything after it (the "+ DLC" part), drop trailing parenthesised edition notes like "(Earth Dancer Edition)", then apply a small hand-kept alias map for the rest (e.g. Dave the Diver Anniversary/Complete Edition).
  - New `family_key` column on `game` (migration 0004), written by every sync. Rows created before the migration get it on the next sync; the migration also backfills `family_key = name_key` so nothing is null.
- **Version label** for a section: `Nintendo Switch` for Switch 1; for Switch 2, `Nintendo Switch 2 Edition` (+ " + DLC name" when present) if the name says so, otherwise `Nintendo Switch 2`.
- **Browse**: one row per `family_key`; title = the shortest display name in the group (usually the base game); shows the versions present (e.g. "Switch · Switch 2 Edition"), regions, complete-on-cart badge and key-card tag. Filters keep their meaning (a group matches if any version matches). Links go to the group's first version.
- **Game page** `/games/{id}`: loads the group of that id. Title is the group title; sections are ordered Switch 1 first, then Switch 2 versions; the requested version's section is first-class but all are shown. Each section has its own region tiles, "I own this" / watch controls, earlier revisions and notes. Missing-from-sheet notice per section.

## Left to the builder

Exact copy, the alias entries beyond the cases found, tag styling (reuse existing badge styles), and query shapes within D1's limits.
