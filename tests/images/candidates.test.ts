import { expect, test } from "vitest";
import { candidatesFor, gametdbCandidates, orderedCodes, productCode } from "@/lib/images/candidates";

test("productCode reads Switch 1 cart codes only", () => {
  expect(productCode("LA-H-ACBAA-USA")).toBe("ACBAA");
  expect(productCode("LB-AAACA-EUR-0")).toBeNull(); // Switch 2
  expect(productCode("LN-ACBAD-USA-0")).toBeNull();
  expect(productCode("???")).toBeNull();
  expect(productCode("")).toBeNull();
});

test("orderedCodes: USA first, then English regions, then the rest, deduped", () => {
  expect(orderedCodes([
    { region: "JPN", cartCode: "LA-H-AAAAB-JPN" }, { region: "EUR", cartCode: "LA-H-AAAAC-EUR" },
    { region: "USA", cartCode: "LA-H-AAAAA-USA" }, { region: "AUS", cartCode: "LA-H-AAAAC-AUS" },
  ])).toEqual(["AAAAA", "AAAAC", "AAAAB"]);
});

test("gametdbCandidates: region order and URLs", () => {
  const c = gametdbCandidates("cart", ["ACBAA"]);
  expect(c.map((x) => x.region).slice(0, 4)).toEqual(["US", "CA", "EN", "AU"]);
  expect(c[0]).toMatchObject({ source: "gametdb", url: "https://art.gametdb.com/switch/cart/US/ACBAA.png", key: "gametdb/cart/US/ACBAA.webp" });
  expect(gametdbCandidates("box", ["ACBAA"])[0].url).toBe("https://art.gametdb.com/switch/coverM/US/ACBAA.jpg");
});

test("a US image of the second code outranks a JA image of the first", () => {
  const c = gametdbCandidates("box", ["AAAAA", "BBBBB"]);
  const r = (region: string, id: string) => c.find((x) => x.region === region && x.key.includes(id))!.rank;
  expect(r("US", "BBBBB")).toBeLessThan(r("JA", "AAAAA"));
  expect(c.map((x) => x.rank)).toEqual([...c.map((x) => x.rank)].sort((a, b) => a - b));
});

test("switch 2 versions have no GameTDB candidates", () => {
  expect(candidatesFor({ platform: "switch2", rows: [{ region: "USA", cartCode: "LB-AAACA-USA-0" }] }, "box")).toEqual([]);
});

test("switch 1 versions get candidates from their own codes", () => {
  const c = candidatesFor({ platform: "switch1", rows: [{ region: "USA", cartCode: "LA-H-ACBAA-USA" }, { region: "JPN", cartCode: "???" }] }, "cart");
  expect(c[0].key).toBe("gametdb/cart/US/ACBAA.webp");
  expect(c.every((x) => x.key.includes("ACBAA"))).toBe(true);
});
