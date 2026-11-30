import { describe, expect, test } from "vitest";
import {
  cleanDisplayName, isCompleteOnCart, isKeyCardRow, looksLikeRegion, normalizeName, normalizeRegion, parseRevision,
} from "@/lib/sheet/normalize";

describe("normalizeName", () => {
  test("lowercases, trims and collapses whitespace", () => {
    expect(normalizeName("  Animal Crossing:  New Horizons ")).toBe("animal crossing: new horizons");
  });
  test("en/em dashes match ASCII hyphen", () => {
    expect(normalizeName("Kirby and the Forgotten Land – Nintendo Switch 2 Edition")).toBe(
      normalizeName("Kirby and the Forgotten Land - Nintendo Switch 2 Edition"),
    );
    expect(normalizeName("A — B")).toBe("a - b");
  });
  test("strips trademark symbols and keeps accents", () => {
    expect(normalizeName("Pokémon™ Legends")).toBe("pokémon legends");
    expect(normalizeName("Thing®")).toBe("thing");
  });
  test("curly quotes become straight", () => {
    expect(normalizeName("Assassin’s Creed")).toBe("assassin's creed");
    expect(normalizeName("“Quoted”")).toBe('"quoted"');
  });
});

test("cleanDisplayName trims and collapses whitespace but keeps case", () => {
  expect(cleanDisplayName("  Animal Crossing:  New Horizons - Nintendo Switch 2 Edition ")).toBe(
    "Animal Crossing: New Horizons - Nintendo Switch 2 Edition",
  );
});

describe("normalizeRegion", () => {
  test.each([["ASI", "ASIA"], ["JAP", "JPN"], [" usa ", "USA"], ["EUR", "EUR"]])("%s → %s", (raw, out) => {
    expect(normalizeRegion(raw)).toBe(out);
  });
  test("blank is null", () => expect(normalizeRegion("  ")).toBeNull());
});

test("looksLikeRegion", () => {
  expect(looksLikeRegion("LN-A8XTB-USA-0")).toBe(false);
  expect(looksLikeRegion("EUR")).toBe(true);
  expect(looksLikeRegion("ASIA")).toBe(true);
});

describe("parseRevision", () => {
  test.each([
    ["001", 1, ""],
    ["00", 0, ""],
    ["00 59G", 0, "59G"],
    ["06 547", 6, "547"],
    ["010", 10, ""],
  ])("%s", (raw, number, extra) => expect(parseRevision(raw)).toEqual({ number, extra }));
  test.each(["-", "???", ""])("%j has no revision", (raw) => {
    expect(parseRevision(raw)).toEqual({ number: null, extra: "" });
  });
});

describe("isCompleteOnCart", () => {
  test.each([
    ["No", "Complete on cart", true],
    ["No", "Download updates to version 1.0.1", false],
    ["Yes", "Complete on cart (Super Rare Games #129)", true],
    ["No", "", true],
    ["Key", "Game key card", false],
    ["Yes*", "", false],
    ["yes", "", false],
  ])("(%s, %s) → %s", (dl, comment, out) => expect(isCompleteOnCart(dl, comment)).toBe(out));
});

describe("isKeyCardRow", () => {
  test("Key in the download column or a key-card comment", () => {
    expect(isKeyCardRow("Key", "Download updates to version 1.0.2")).toBe(true); // Pokopia, Rev 00
    expect(isKeyCardRow("Key", "Game key card")).toBe(true);
    expect(isKeyCardRow("", "Game key card")).toBe(true);
  });
  test("real carts are not key cards, even with a blank revision or 'key' in other text", () => {
    expect(isKeyCardRow("No", "Complete on cart")).toBe(false); // Narita Boy (blank revision)
    expect(isKeyCardRow("Yes", "Download updates to version 1.0.13")).toBe(false); // Bluey (blank revision)
    expect(isKeyCardRow("", "")).toBe(false); // empty placeholder row
    expect(isKeyCardRow("Yes", "Download updates to version 3.0.10")).toBe(false); // KeyWe
  });
});
