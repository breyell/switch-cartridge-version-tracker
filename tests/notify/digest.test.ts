import { describe, expect, test } from "vitest";
import { renderDigest } from "@/lib/notify/digest";
import { formatRevision } from "@/lib/sheet/format";

const item = (over = {}) => ({
  eventId: 1, gameId: 7, region: "EUR", revisionNumber: 3, completeOnCart: false, reason: "owned" as const,
  gameName: "Animal Crossing: New Horizons", platform: "switch1" as const, ...over,
});
const opts = { appUrl: "https://cr.example", unsubscribeUrl: "https://cr.example/api/unsubscribe?token=abc" };

test("formatRevision pads like the sheet does", () => {
  expect(formatRevision(3, "switch1")).toBe("003");
  expect(formatRevision(1, "switch2")).toBe("01");
});

describe("renderDigest", () => {
  test("lists every item in both bodies with links and the count in the subject", () => {
    const d = renderDigest({
      items: [item(), item({ eventId: 2, gameId: 8, gameName: "Donkey Kong Bananza", platform: "switch2", region: "JPN", revisionNumber: 4, completeOnCart: true })],
      ...opts,
    });
    expect(d.subject).toContain("2");
    for (const body of [d.html, d.text]) {
      expect(body).toContain("Animal Crossing: New Horizons");
      expect(body).toContain("Donkey Kong Bananza");
      expect(body).toContain("Rev 003");
      expect(body).toContain("Rev 04");
      expect(body).toContain("JPN");
      expect(body).toContain("Complete on cart");
      expect(body).toContain(opts.unsubscribeUrl);
      expect(body).toContain("https://cr.example/collection");
      expect(body).toContain("https://cr.example/games/7#version-7");
    }
  });

  test("singular subject for one item, and no complete badge when not complete", () => {
    const d = renderDigest({ items: [item()], ...opts });
    expect(d.subject).toMatch(/1 cartridge update\b/);
    expect(d.text).not.toContain("Complete on cart");
  });

  test("explains why each item is included", () => {
    const d = renderDigest({ items: [item({ reason: "watch" }), item({ eventId: 3, reason: "owned_unknown" })], ...opts });
    expect(d.text).toMatch(/watch/i);
    expect(d.text).toMatch(/revision unknown/i);
  });

  test("renderDigest escapes HTML in game names", () => {
    const d = renderDigest({ items: [item({ gameName: `Mario & Luigi <Brothership> "x"` })], ...opts });
    expect(d.html).toContain("Mario &amp; Luigi &lt;Brothership&gt; &quot;x&quot;");
    expect(d.html).not.toContain("<Brothership>");
    expect(d.text).toContain(`Mario & Luigi <Brothership> "x"`);
  });

  test("renderDigest includes software version and required download size when present", () => {
    const d = renderDigest({
      items: [
        item({ versionOnCart: "1.8.0", downloadSize: "4.3 GB", completeOnCart: false }),
        item({ eventId: 2, gameId: 8, gameName: "Donkey Kong Bananza", platform: "switch2", revisionNumber: 3, versionOnCart: "3.2.0", downloadSize: "N/A", completeOnCart: true }),
      ],
      ...opts,
    });
    for (const body of [d.html, d.text]) {
      expect(body).toContain("Rev 003 (v1.8.0)");
      expect(body).toContain("4.3 GB download");
      expect(body).toContain("Rev 03 (v3.2.0)");
      expect(body).toContain("Complete on cart");
      expect(body).not.toContain("N/A");
    }
  });
});
