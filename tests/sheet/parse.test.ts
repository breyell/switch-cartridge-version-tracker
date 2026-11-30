import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { buildSnapshot, parseCurrentTab, parsePastTab } from "@/lib/sheet/parse";
import { SheetFormatError } from "@/lib/sheet/types";

const fx = (name: string) => readFileSync(join(import.meta.dirname, "../fixtures", name), "utf8");
const ALL_GIDS = ["0", "1882179329", "561582322", "236361288", "609274111", "1855432644", "1502445119", "644096094"];
const allFixtures = () => Object.fromEntries(ALL_GIDS.map((g) => [g, fx(`${g}.csv`)]));

describe("parseCurrentTab", () => {
  test("a key card with a revision number is still a key card, never complete on cart", () => {
    const csv = "Game Name,Revision #,Version on Cart,Download Available?,Download Size,Regions,Front Cart Code ,Additional Comments ,Last Checked\n" +
      "Pokemon Pokopia,00, N/A,Key,6.2 GB,JPN,LP-AAB5A-JPN-0,Download updates to version 1.0.2,\n" +
      "1-2-Switch,001,1.1.0,No,N/A,EUR,LA-H-AACCA-EUR,Complete on cart,30/05/2024\n" +
      "Narita Boy,,1.0.4,No,N/A,EUR,LA-H-AXXXA-EUR,Complete on cart,\n";
    const { rows } = parseCurrentTab(csv, { gid: "561582322", platform: "switch2", party: "first" });
    expect(rows[0]).toMatchObject({ isKeyCard: true, completeOnCart: false, revisionNumber: 0 });
    expect(rows[1]).toMatchObject({ isKeyCard: false, completeOnCart: true });
    expect(rows[2]).toMatchObject({ isKeyCard: false, completeOnCart: true, revisionNumber: null });
  });

  test("finds the region column whether headed Region or 'Regions '", () => {
    const third = parseCurrentTab(fx("1882179329.csv"), { gid: "1882179329", platform: "switch1", party: "third" });
    const first = parseCurrentTab(fx("0.csv"), { gid: "0", platform: "switch1", party: "first" });
    expect(third.rows[0]).toMatchObject({ nameKey: ".hack//g.u. last recode", region: "JPN", revisionNumber: 0 });
    expect(first.rows[0]).toMatchObject({ displayName: "1-2-Switch", region: "EUR", revisionNumber: 1, completeOnCart: true });
    expect(third.rows.every((r) => r.region !== null)).toBe(true);
  });

  test("keeps a row whose region looks like a cart code, with a warning", () => {
    const { rows, warnings } = parseCurrentTab(fx("edge-current.csv"), { gid: "x", platform: "switch2", party: "third" });
    const odd = rows.find((r) => r.displayName === "Odd Region Game");
    expect(odd).toBeDefined();
    expect(warnings.filter((w) => w.includes("Odd Region Game"))).toHaveLength(1);
  });

  test("skips rows with a blank game name", () => {
    const { rows } = parseCurrentTab(fx("edge-current.csv"), { gid: "x", platform: "switch2", party: "third" });
    expect(rows.map((r) => r.displayName)).toEqual(["Odd Region Game", "Print Code Game", "Key Card Game"]);
  });

  test("splits print codes and handles key cards", () => {
    const { rows } = parseCurrentTab(fx("edge-current.csv"), { gid: "x", platform: "switch2", party: "third" });
    expect(rows[1]).toMatchObject({ revisionNumber: 0, revisionExtra: "59G", completeOnCart: false, lastCheckedRaw: "5/11/2024" });
    expect(rows[2]).toMatchObject({ revisionNumber: null, downloadAvailableRaw: "Key", completeOnCart: false });
  });

  test("missing Revision # header is a SheetFormatError", () => {
    const broken = fx("0.csv").replace("Revision #", "Rev");
    expect(() => parseCurrentTab(broken, { gid: "0", platform: "switch1", party: "first" })).toThrow(SheetFormatError);
  });
});

test("parsePastTab: blank names inherit the game above", () => {
  const { rows } = parsePastTab(fx("edge-past.csv"), { gid: "609274111", platform: "switch1" });
  const ac = rows.filter((r) => r.nameKey === "animal crossing: new horizons").map((r) => r.revisionNumber);
  expect(ac).toEqual([0, 1, 4, 5, 7]);
  expect(rows.at(-1)).toMatchObject({ nameKey: "arms", revisionNumber: 0 });
});

describe("buildSnapshot", () => {
  test("counts rows per current tab and tags platform/party from the tab", () => {
    const snap = buildSnapshot(allFixtures());
    expect(Object.keys(snap.rowCounts).sort()).toEqual(["0", "1882179329", "236361288", "561582322"]);
    expect(snap.rowCounts["0"]).toBe(30);
    expect(snap.current.find((r) => r.sourceGid === "561582322")).toMatchObject({ platform: "switch2", party: "first" });
    expect(snap.past.length).toBeGreaterThan(0);
  });

  test("DRM notes have no platform; SW2 compat notes are switch1", () => {
    const snap = buildSnapshot(allFixtures());
    const drm = snap.notes.filter((n) => n.kind === "drm");
    const compat = snap.notes.filter((n) => n.kind === "sw2_compat");
    expect(drm.length).toBe(8);
    expect(drm.every((n) => n.platform === null)).toBe(true);
    expect(drm.map((n) => n.nameKey)).toContain("bloodstained: ritual of the night");
    expect(compat[0]).toMatchObject({ platform: "switch1", nameKey: "80 days & overboard" });
    expect(compat[0].data).toMatchObject({ "Firmwares Tested": "20.5.0", "Download Required on SW2": "No" });
  });

  test("a missing tab is a SheetFormatError", () => {
    const f = allFixtures();
    delete f["0"];
    expect(() => buildSnapshot(f)).toThrow(SheetFormatError);
  });
});
