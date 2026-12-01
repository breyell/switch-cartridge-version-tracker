import { expect, test } from "vitest";
import { fold, rankFamilies, type SearchEntry } from "@/lib/search/fuzzy";

let nextId = 1;
const e = (name: string, familyKey = name.toLowerCase(), platform: "switch1" | "switch2" = "switch1"): SearchEntry => ({ id: nextId++, name, familyKey, platform });

const ENTRIES: SearchEntry[] = [
  e("The Legend of Zelda: Breath of the Wild", "zelda botw"),
  e("The Legend of Zelda: Breath of the Wild – Nintendo Switch 2 Edition", "zelda botw", "switch2"),
  e("The Legend of Zelda: Tears of the Kingdom", "zelda totk"),
  e("New Pokémon Snap"),
  e("Pokémon Scarlet"),
  e("Mario Kart 8 Deluxe"),
  e("Mario Kart World", "mario kart world", "switch2"),
  e("Mars Horizon"),
  e("Kirby Air Riders", "kirby air riders", "switch2"),
  e("Kirby and the Forgotten Land", "kirby forgotten land"),
  e("Kirby and the Forgotten Land – Nintendo Switch 2 Edition + Star-Crossed World", "kirby forgotten land", "switch2"),
  e("Bayonetta 2"),
  e("Bayonetta"),
  e("Animal Crossing: New Horizons", "acnh"),
  e("Smashing the Battle"),
  e("Super Smash Bros. Ultimate"),
  e("Smushi Come Home"),
  e("Mario Party"),
  e("Mario Party Superstars"),
  e("Mario & Luigi: Party Time Brothership"),
];

const top = (q: string) => rankFamilies(ENTRIES, q).map((r) => r.familyKey);

test("fold strips accents, case and punctuation", () => {
  expect(fold("New Pokémon Snap")).toBe("new pokemon snap");
  expect(fold("Kirby – Star-Crossed World!")).toBe("kirby star crossed world");
});

test("a typo still finds the game", () => {
  expect(top("zleda")[0]).toMatch(/^zelda/);
  expect(top("animal crosing")).toEqual(["acnh"]);
});

test("accents don't matter", () => {
  expect(top("pokemon snap")[0]).toBe("new pokémon snap");
});

test("joined words match spaced names", () => {
  expect(top("mariokart")).toEqual(expect.arrayContaining(["mario kart 8 deluxe", "mario kart world"]));
});

test("a partial word matches", () => {
  expect(top("kirb")).toEqual(expect.arrayContaining(["kirby air riders", "kirby forgotten land"]));
});

test("words from any version find the family, once", () => {
  expect(top("kirby star")).toEqual(["kirby forgotten land"]);
  expect(top("breath wild")).toEqual(["zelda botw"]);
});

test("the closest name ranks first", () => {
  expect(top("bayonetta").slice(0, 2)).toEqual(["bayonetta", "bayonetta 2"]);
  expect(top("tears of the kingdom")[0]).toBe("zelda totk");
});

test("stop words never fail a match", () => {
  expect(top("the zelda tears")).toEqual(["zelda totk"]);
});

test("short words get no typo tolerance", () => {
  expect(top("mari")).not.toContain("mars horizon");
});

test("nothing matches nonsense", () => {
  expect(top("zzzz")).toEqual([]);
  expect(top("")).toEqual([]);
});

test("each result names the best-matching version", () => {
  const [r] = rankFamilies(ENTRIES, "star crossed");
  expect(ENTRIES.find((x) => x.id === r.id)?.name).toMatch(/Star-Crossed/);
});

test("a whole word beats a longer word that starts the same", () => {
  expect(top("smash")[0]).toBe("super smash bros. ultimate");
});

test("typo-only matches are dropped when real matches exist", () => {
  expect(top("smash")).not.toContain("smushi come home");
  expect(top("smushi")).toEqual(["smushi come home"]);
});

test("names with every typed word are never cut, even when one matches the phrase exactly", () => {
  expect(top("mario party")).toEqual(expect.arrayContaining(["mario party", "mario party superstars", "mario & luigi: party time brothership"]));
});

test("only the first 10 words of a very long query count", () => {
  expect(top("the legend of zelda breath of the wild nintendo switch xyzzy")).toEqual(["zelda botw"]);
  const t0 = performance.now();
  rankFamilies(ENTRIES, "mario the ".repeat(2000));
  expect(performance.now() - t0).toBeLessThan(50);
});
