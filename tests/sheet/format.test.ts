import { describe, expect, test } from "vitest";
import { cleanDownloadSize, cleanVersionOnCart, formatRevision, formatSoftwareVersion } from "@/lib/sheet/format";

describe("formatRevision", () => {
  test("pads Switch 1 to 3 digits and Switch 2 to 2 digits", () => {
    expect(formatRevision(0, "switch1")).toBe("000");
    expect(formatRevision(9, "switch1")).toBe("009");
    expect(formatRevision(0, "switch2")).toBe("00");
    expect(formatRevision(3, "switch2")).toBe("03");
  });
});

describe("cleanVersionOnCart & formatSoftwareVersion", () => {
  test("drops empty and sentinel values", () => {
    for (const raw of ["", " ", "-", "N/A", "n/a", "NA", "M/A", "???", "?", "Unknown", "unknown", null, undefined]) {
      expect(cleanVersionOnCart(raw)).toBe("");
      expect(formatSoftwareVersion(raw)).toBeNull();
    }
  });

  test("formats numeric versions with a single lowercase v prefix", () => {
    expect(cleanVersionOnCart(" 1.8.0 ")).toBe("1.8.0");
    expect(formatSoftwareVersion("1.8.0")).toBe("v1.8.0");
    expect(formatSoftwareVersion("1.1.1, 1.3.6")).toBe("v1.1.1, 1.3.6");
    expect(formatSoftwareVersion("V1.2.21.1")).toBe("v1.2.21.1");
    expect(formatSoftwareVersion("v2.0")).toBe("v2.0");
  });

  test("keeps non-numeric version labels as-is without prepending v", () => {
    expect(formatSoftwareVersion("BUILD-010003")).toBe("BUILD-010003");
    expect(formatSoftwareVersion("N1.30")).toBe("N1.30");
  });
});

describe("cleanDownloadSize", () => {
  test("keeps valid sizes and drops sentinels or misaligned text", () => {
    expect(cleanDownloadSize("4.3 GB")).toBe("4.3 GB");
    expect(cleanDownloadSize(" 294 MB ")).toBe("294 MB");
    expect(cleanDownloadSize("6.2 GB")).toBe("6.2 GB");
    for (const raw of ["", " ", "-", "N/A", "NA", "M/A", "???", "?", "Unknown", "JPN", null, undefined]) {
      expect(cleanDownloadSize(raw)).toBe("");
    }
  });
});
