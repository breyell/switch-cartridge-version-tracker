import { expect, test } from "vitest";
import { parseRevisionChoice, revisionOptions } from "@/lib/collection/options";

const rev = (revisionNumber: number | null, revisionExtra = "", isCurrent = true, region: string | null = "EUR", isKeyCard = revisionNumber === null) =>
  ({ revisionNumber, revisionExtra, isCurrent, region, versionOnCart: "1.0", completeOnCart: false, isKeyCard }) as never;

test("revisionOptions: region's current revisions first (newest first), then other past ones, then unknown", () => {
  const opts = revisionOptions({ platform: "switch1", regions: [{ region: "EUR", rows: [rev(9), rev(7)] }], past: [rev(0, "", false, null), rev(7, "", false, null)] }, "EUR");
  expect(opts.map((o) => o.value)).toEqual(["known:9:", "known:7:", "known:0:", "unknown"]);
  expect(opts[0].label).toContain("Rev 009");
  expect(opts.at(-1)?.label).toMatch(/don.t know/i);
});

test("revisionOptions offers key card only when the region has one", () => {
  const withKey = revisionOptions({ platform: "switch2", regions: [{ region: "JPN", rows: [rev(null)] }], past: [] }, "JPN");
  expect(withKey.map((o) => o.value)).toEqual(["key_card", "unknown"]);
});

test("a key card with a revision number is offered only as a key card", () => {
  const opts = revisionOptions({ platform: "switch2", regions: [{ region: "JPN", rows: [rev(0, "", true, "JPN", true)] }], past: [] }, "JPN");
  expect(opts.map((o) => o.value)).toEqual(["key_card", "unknown"]);
});

test("a region with both a real cart and a key card lists the real revision first", () => {
  const opts = revisionOptions({ platform: "switch2", regions: [{ region: "EUR", rows: [rev(1), rev(null)] }], past: [] }, "EUR");
  expect(opts.map((o) => o.value)).toEqual(["known:1:", "unknown", "key_card"]);
});

test("a region with only real carts offers no key-card choice", () => {
  const opts = revisionOptions({ platform: "switch2", regions: [{ region: "EUR", rows: [rev(1)] }], past: [] }, "EUR");
  expect(opts.map((o) => o.value)).toEqual(["known:1:", "unknown"]);
});

test("revisionOptions keeps print-code extras", () => {
  const opts = revisionOptions({ platform: "switch1", regions: [{ region: "USA", rows: [rev(0, "59G", true, "USA")] }], past: [] }, "USA");
  expect(opts[0]).toMatchObject({ value: "known:0:59G" });
  expect(opts[0].label).toContain("59G");
});

test("parseRevisionChoice round-trips and rejects junk", () => {
  expect(parseRevisionChoice("known:9:")).toEqual({ kind: "known", number: 9, extra: "" });
  expect(parseRevisionChoice("known:0:59G")).toEqual({ kind: "known", number: 0, extra: "59G" });
  expect(parseRevisionChoice("unknown")).toEqual({ kind: "unknown" });
  expect(parseRevisionChoice("key_card")).toEqual({ kind: "key_card" });
  for (const bad of ["", "known", "known:-1:", "known:abc:", "known:1:" + "x".repeat(40), "admin", "known:99999:"]) {
    expect(parseRevisionChoice(bad)).toBeNull();
  }
});

import { currentRevisionChoice } from "@/lib/collection/options";

test("currentRevisionChoice preselects what the user already owns", () => {
  expect(currentRevisionChoice({ isKeyCard: true, revisionNumber: null, revisionExtra: "" })).toBe("key_card");
  expect(currentRevisionChoice({ isKeyCard: false, revisionNumber: null, revisionExtra: "" })).toBe("unknown");
  expect(currentRevisionChoice({ isKeyCard: false, revisionNumber: 5, revisionExtra: "59G" })).toBe("known:5:59G");
});

test("parseRevisionChoice accepts the sheet's punctuated print codes", () => {
  // Fatal Frame: Mask of the Lunar Eclipse (ASIA) and Urban Myth Dissolution Center (JPN).
  expect(parseRevisionChoice("known:0:/  00 5X6")).toEqual({ kind: "known", number: 0, extra: "/  00 5X6" });
  expect(parseRevisionChoice("known:0:- 51B")).toEqual({ kind: "known", number: 0, extra: "- 51B" });
  // Every option revisionOptions offers must parse back to the same choice.
  for (const extra of ["/  00 5X6", "- 51B", "59G", ""]) {
    const [opt] = revisionOptions({ platform: "switch1", regions: [{ region: "JPN", rows: [rev(0, extra, true, "JPN")] }], past: [] }, "JPN");
    expect(parseRevisionChoice(opt.value)).toEqual({ kind: "known", number: 0, extra });
  }
  for (const bad of ["known:0:\n", "known:0:\u0000", "known:0:" + "/".repeat(17)]) expect(parseRevisionChoice(bad)).toBeNull();
});

test("revisionOptions labels include software version and download requirement", () => {
  const mk = (over: Record<string, unknown>) =>
    ({ revisionNumber: 0, revisionExtra: "", isCurrent: true, region: "USA", versionOnCart: "1.0.0", downloadSize: "", completeOnCart: false, isKeyCard: false, ...over }) as never;
  const opts = revisionOptions(
    {
      platform: "switch1",
      regions: [
        {
          region: "USA",
          rows: [
            mk({ revisionNumber: 2, versionOnCart: "1.2.0", completeOnCart: true, downloadSize: "N/A" }),
            mk({ revisionNumber: 1, versionOnCart: "1.1.0", completeOnCart: false, downloadSize: "4.3 GB" }),
            mk({ revisionNumber: null, versionOnCart: "N/A", isKeyCard: true, downloadSize: "6.2 GB" }),
          ],
        },
      ],
      past: [mk({ revisionNumber: 0, isCurrent: false, region: null, versionOnCart: "1.0.0" })],
    },
    "USA",
  );
  expect(opts.map((o) => o.label)).toEqual([
    "Rev 002, v1.2.0, complete on cart",
    "Rev 001, v1.1.0, 4.3 GB download",
    "Rev 000, v1.0.0 (earlier print)",
    "I don’t know my revision",
    "Game-key card (6.2 GB download)",
  ]);
});
