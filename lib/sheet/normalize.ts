/** Matching key for game names: case/space/dash/quote/™-insensitive. */
export function normalizeName(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/\p{Cc}/gu, " ")
    .replace(/[™®©]/g, "")
    .replace(/[‐-―−]/g, "-")
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function cleanDisplayName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

const REGION_ALIASES: Record<string, string> = { ASI: "ASIA", JAP: "JPN" };

export function normalizeRegion(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  if (!code) return null;
  return REGION_ALIASES[code] ?? code;
}

/** Region codes are short letter codes; anything else (e.g. a cart code) is suspect. */
export function looksLikeRegion(code: string): boolean {
  return /^[A-Z]{2,4}$/.test(code);
}

/** Leading digits are the revision; the rest (print codes like "59G") is kept as `extra`. */
export function parseRevision(raw: string): { number: number | null; extra: string } {
  const m = /^\s*(\d+)\s*(.*?)\s*$/.exec(raw);
  if (!m) return { number: null, extra: "" };
  return { number: Number.parseInt(m[1], 10), extra: m[2] };
}

/** The comment is authoritative; otherwise "No download available" means complete. */
export function isCompleteOnCart(downloadRaw: string, comments: string): boolean {
  const c = comments.trim().toLowerCase();
  if (c.startsWith("complete on cart")) return true;
  if (c.startsWith("download")) return false;
  return downloadRaw.trim().toLowerCase() === "no";
}

/** Game-key cards hold no game data: the sheet marks them "Key", says so in the comment, or gives no revision. */
export function isKeyCardRow(revisionRaw: string, downloadRaw: string, comments: string): boolean {
  if (downloadRaw.trim().toLowerCase() === "key") return true;
  if (/game[\s-]key card/i.test(comments)) return true;
  const rev = revisionRaw.trim();
  return rev === "" || rev === "-";
}
