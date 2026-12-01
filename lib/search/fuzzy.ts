import { normalizeName } from "@/lib/sheet/normalize";
import type { Platform } from "@/lib/sheet/types";

/** One version's name, as searched. Versions of a game share `familyKey`. */
export type SearchEntry = { id: number; familyKey: string; name: string; platform: Platform };

export type RankedFamily = { familyKey: string; /** The best-matching version. */ id: number; score: number };

/** Lowercase, accents stripped, every run of punctuation/space → one space ("Pokémon – Snap!" → "pokemon snap"). */
export function fold(s: string): string {
  return normalizeName(s)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const MAX_WORDS = 10;

/** Words that never sink a match on their own ("the zelda" still finds Zelda). */
const STOP_WORDS = new Set(["the", "of", "and", "a"]);

/** Typos allowed in a typed word: none under 5 letters, so short words don't match everything. */
const allowedTypos = (word: string) => (word.length >= 9 ? 2 : word.length >= 5 ? 1 : 0);

type Prepared = { entry: SearchEntry; folded: string; words: string[]; compact: string };

const prepared = new WeakMap<SearchEntry[], Prepared[]>();

function prepare(entries: SearchEntry[]): Prepared[] {
  let p = prepared.get(entries);
  if (!p) {
    p = entries.map((entry) => {
      const folded = fold(entry.name);
      return { entry, folded, words: folded.split(" ").filter(Boolean), compact: folded.replace(/ /g, "") };
    });
    prepared.set(entries, p);
  }
  return p;
}

/**
 * Every family with a version matching `query`, best first. A family scores as its best version;
 * `include` limits which versions count (Browse's console/region filters).
 * Ties go to the shorter name, then alphabetical.
 */
export function rankFamilies(entries: SearchEntry[], query: string, include?: (entry: SearchEntry) => boolean): RankedFamily[] {
  // Only the first 10 words count, so a pasted essay can't cost real CPU.
  const tokens = fold(query.slice(0, 200)).split(" ").filter(Boolean).slice(0, MAX_WORDS);
  if (!tokens.length) return [];
  const q = tokens.join(" ");
  const best = new Map<string, { id: number; score: number; strong: boolean; name: string }>();
  for (const p of prepare(entries)) {
    if (include && !include(p.entry)) continue;
    const m = scoreName(q, tokens, p);
    if (m === null) continue;
    const prev = best.get(p.entry.familyKey);
    if (!prev || m.score > prev.score || (m.score === prev.score && p.entry.name.length < prev.name.length)) {
      best.set(p.entry.familyKey, { id: p.entry.id, score: m.score, strong: m.strong || (prev?.strong ?? false), name: p.entry.name });
    } else if (m.strong) {
      prev.strong = true;
    }
  }
  // Weak matches (typos, joined-up letters) are for when nothing better exists: drop those under half
  // the best score. A name containing every typed word is never dropped.
  const top = Math.max(0, ...[...best.values()].map((b) => b.score));
  return [...best]
    .filter(([, b]) => b.strong || b.score >= top / 2)
    .sort(([, a], [, b]) => b.score - a.score || a.name.length - b.name.length || a.name.localeCompare(b.name))
    .map(([familyKey, { id, score }]) => ({ familyKey, id, score }));
}

/**
 * How well a name matches, or null when some typed word matches nothing in it. `strong` means every
 * typed word appears in the name as a word or the start of one.
 */
function scoreName(q: string, tokens: string[], p: Prepared): { score: number; strong: boolean } | null {
  const counted = tokens.filter((t) => !STOP_WORDS.has(t));
  const scored = counted.length ? counted : tokens;
  let sum = 0;
  let failed = false;
  let strong = true;
  for (const t of tokens) {
    const s = matchWord(t, p.words);
    if (s === 0) {
      if (STOP_WORDS.has(t) && counted.length) continue;
      failed = true;
      break;
    }
    if (scored.includes(t)) {
      sum += s;
      if (s < 0.8) strong = false;
    }
  }
  if (failed) strong = false;
  let base = failed ? 0 : sum / scored.length;

  // Typed without spaces ("mariokart") or with different spacing ("pokemon go" vs "pokémongo").
  const compactQuery = tokens.join("");
  if (compactQuery.length >= 4) {
    if (p.compact.startsWith(compactQuery)) base = Math.max(base, 0.9);
    else if (p.compact.includes(compactQuery)) base = Math.max(base, 0.7);
  }
  if (base === 0) return null;

  // The whole query as a phrase, counted fully only on word boundaries ("smash" in "Super Smash",
  // not in "Smashing").
  const padded = ` ${p.folded} `;
  let bonus = 0;
  if (p.folded === q) bonus += 1;
  else if (padded.startsWith(` ${q} `)) bonus += 0.5;
  else if (padded.includes(` ${q} `)) bonus += 0.3;
  else if (p.folded.startsWith(q)) bonus += 0.1;
  // How much of the name the query accounts for: "Bayonetta" beats "Bayonetta 2" for "bayonetta".
  bonus += 0.2 * Math.min(1, scored.length / p.words.length);
  return { score: base + bonus, strong };
}

/** Best match of one typed word against a name's words: exact 1, prefix ~0.8–0.95, substring 0.5, typo 0.6/0.45. */
function matchWord(t: string, words: string[]): number {
  const maxTypos = allowedTypos(t);
  let best = 0;
  for (const w of words) {
    if (w === t) return 1;
    if (w.startsWith(t)) best = Math.max(best, 0.8 + 0.15 * (t.length / w.length));
    else if (t.length >= 3 && w.includes(t)) best = Math.max(best, 0.5);
    else if (maxTypos) {
      const whole = Math.abs(w.length - t.length) <= maxTypos ? distance(t, w, maxTypos) : Infinity;
      // A typo in a word that's still being typed: "zelad" against "zelda", "legnd" against "legend".
      const prefix = w.length > t.length ? distance(t, w.slice(0, t.length), maxTypos) : Infinity;
      const d = Math.min(whole, prefix);
      if (d <= maxTypos) best = Math.max(best, (d === whole ? 0.6 : 0.55) - 0.15 * (d - 1));
    }
  }
  return best;
}

/** Edit distance counting a swap of neighbours as one edit; gives up (Infinity) past `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return Infinity;
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, rows[i - 2][j - 2] + 1);
      row.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return Infinity;
    rows.push(row);
  }
  const d = rows[a.length][b.length];
  return d <= max ? d : Infinity;
}
