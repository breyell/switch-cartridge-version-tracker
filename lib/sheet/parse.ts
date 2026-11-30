import Papa from "papaparse";
import { cleanDisplayName, isCompleteOnCart, isKeyCardRow, looksLikeRegion, normalizeName, normalizeRegion, parseRevision } from "./normalize";
import { CURRENT_TABS, DRM_GID, PAST_TABS, SW2_COMPAT_GID } from "./sources";
import { type CurrentRow, type GameNote, type Party, type PastRow, type Platform, type Snapshot, SheetFormatError } from "./types";

function readCsv(csv: string): string[][] {
  return Papa.parse<string[]>(csv, { header: false, skipEmptyLines: false }).data;
}

/** Maps trimmed header names to column indexes; `names` lists accepted spellings per field. */
function columns<K extends string>(header: string[], fields: Record<K, string[]>, gid: string): Record<K, number> {
  const trimmed = header.map((h) => h.trim().toLowerCase());
  const out = {} as Record<K, number>;
  for (const [field, names] of Object.entries(fields) as [K, string[]][]) {
    const idx = trimmed.findIndex((h) => names.some((n) => n.toLowerCase() === h));
    if (idx < 0) throw new SheetFormatError(`tab ${gid}: missing column "${names[0]}"`);
    out[field] = idx;
  }
  return out;
}

const CURRENT_FIELDS = {
  name: ["Game Name"],
  revision: ["Revision #"],
  version: ["Version on Cart"],
  download: ["Download Available?"],
  size: ["Download Size"],
  region: ["Region", "Regions"],
  cartCode: ["Front Cart Code"],
  comments: ["Additional Comments"],
  lastChecked: ["Last Checked"],
};

export function parseCurrentTab(
  csv: string,
  tab: { gid: string; platform: Platform; party: Party },
): { rows: CurrentRow[]; warnings: string[] } {
  const [header = [], ...body] = readCsv(csv);
  const col = columns(header, CURRENT_FIELDS, tab.gid);
  const rows: CurrentRow[] = [];
  const warnings: string[] = [];
  for (const r of body) {
    const cell = (i: number) => (r[i] ?? "").trim();
    const name = cleanDisplayName(cell(col.name));
    if (!name) continue;
    const region = normalizeRegion(cell(col.region));
    if (!region || !looksLikeRegion(region)) {
      warnings.push(`tab ${tab.gid}: "${name}" has unusual region "${cell(col.region)}"`);
    }
    const rev = parseRevision(cell(col.revision));
    const comments = cell(col.comments);
    const isKeyCard = isKeyCardRow(cell(col.revision), cell(col.download), comments);
    rows.push({
      platform: tab.platform,
      party: tab.party,
      nameKey: normalizeName(name),
      displayName: name,
      region,
      revisionNumber: rev.number,
      revisionExtra: rev.extra,
      versionOnCart: cell(col.version),
      downloadAvailableRaw: cell(col.download),
      downloadSize: cell(col.size),
      completeOnCart: !isKeyCard && isCompleteOnCart(cell(col.download), comments),
      isKeyCard,
      cartCode: cell(col.cartCode),
      comments,
      lastCheckedRaw: cell(col.lastChecked),
      sourceGid: tab.gid,
    });
  }
  return { rows, warnings };
}

const PAST_FIELDS = {
  name: ["Game Name"],
  revision: ["Past Revision #"],
  version: ["Version on Cart"],
  comments: ["Additional Comments"],
};

export function parsePastTab(csv: string, tab: { gid: string; platform: Platform }): { rows: PastRow[]; warnings: string[] } {
  const [header = [], ...body] = readCsv(csv);
  const col = columns(header, PAST_FIELDS, tab.gid);
  const rows: PastRow[] = [];
  let current = "";
  for (const r of body) {
    const cell = (i: number) => (r[i] ?? "").trim();
    const name = cleanDisplayName(cell(col.name));
    if (name) current = name;
    const rev = parseRevision(cell(col.revision));
    if (!current || (!name && rev.number === null && !cell(col.version))) continue;
    rows.push({
      platform: tab.platform,
      nameKey: normalizeName(current),
      displayName: current,
      revisionNumber: rev.number,
      revisionExtra: rev.extra,
      versionOnCart: cell(col.version),
      comments: cell(col.comments),
      sourceGid: tab.gid,
    });
  }
  return { rows, warnings: [] };
}

export function parseSw2CompatTab(csv: string): GameNote[] {
  const [header = [], ...body] = readCsv(csv);
  const col = columns(header, { name: ["Game Name"] }, SW2_COMPAT_GID);
  const names = header.map((h) => h.trim());
  return body
    .filter((r) => (r[col.name] ?? "").trim())
    .map((r) => ({
      platform: "switch1" as const,
      nameKey: normalizeName(r[col.name]),
      kind: "sw2_compat" as const,
      data: Object.fromEntries(
        names.map((n, i) => [n, (r[i] ?? "").trim()] as const).filter(([n, v], i) => i !== col.name && n && v),
      ),
    }));
}

/** Row 0 holds the tab's title/explanation; game names start at row 1, column 0. */
export function parseDrmTab(csv: string): GameNote[] {
  return readCsv(csv)
    .slice(1)
    .map((r) => (r[0] ?? "").trim())
    .filter(Boolean)
    .map((name) => ({ platform: null, nameKey: normalizeName(name), kind: "drm" as const, data: {} }));
}

export function buildSnapshot(csvByGid: Record<string, string>): Snapshot {
  const tab = (gid: string) => {
    const csv = csvByGid[gid];
    if (csv === undefined) throw new SheetFormatError(`tab ${gid}: missing`);
    return csv;
  };
  const snap: Snapshot = { current: [], past: [], notes: [], warnings: [], rowCounts: {} };
  for (const t of CURRENT_TABS) {
    const { rows, warnings } = parseCurrentTab(tab(t.gid), t);
    snap.current.push(...rows);
    snap.warnings.push(...warnings);
    snap.rowCounts[t.gid] = rows.length;
  }
  for (const t of PAST_TABS) snap.past.push(...parsePastTab(tab(t.gid), t).rows);
  snap.notes.push(...parseSw2CompatTab(tab(SW2_COMPAT_GID)), ...parseDrmTab(tab(DRM_GID)));
  return snap;
}
