import { expect, test } from "vitest";
import { productKey } from "@/lib/images/match";

test("case, accents, ™ and punctuation don't count", () => {
  expect(productKey("Pokémon Legends: Z-A", "switch2")).toBe(productKey("Pokemon Legends Z-A", "switch2"));
  expect(productKey("Mario Kart™ World", "switch2")).toBe(productKey("Mario Kart World", "switch2"));
  expect(productKey("Hades II", "switch1")).toBe("hadesii");
});

test("on Switch 2 the edition words are dropped but the DLC must still match", () => {
  const plain = productKey("Pokémon Legends: Z-A – Nintendo Switch™ 2 Edition", "switch2");
  expect(productKey("Pokemon Legends Z-A - Nintendo Switch 2 Edition", "switch2")).toBe(plain);
  expect(productKey("Pokemon Legends Z-A - Nintendo Switch 2 Edition + Mega Dimensions", "switch2")).not.toBe(plain);
  expect(productKey("Sonic Racing: Crossworlds Switch 2 Edition", "switch2")).toBe(productKey("Sonic Racing: CrossWorlds", "switch2"));
  // How the boxed product is named on the US store: "Nintendo Switch 2" without "Edition".
  expect(productKey("Super Mario Bros.™ Wonder - Nintendo Switch 2 + Meetup in Bellabel Park", "switch2")).toBe(
    productKey("Super Mario Bros. Wonder - Nintendo Switch 2 Edition + Meetup in Bellabel Park", "switch2"),
  );
  expect(productKey("Nintendo Switch 2 Welcome Tour", "switch2")).toBe("welcometour");
});

test("every other word counts", () => {
  expect(productKey("Xenoblade Chronicles X: Definitive Edition", "switch1")).not.toBe(productKey("Xenoblade Chronicles: Definitive Edition", "switch1"));
  expect(productKey("Hollow Knight", "switch2")).not.toBe(productKey("Hollow Knight: Silksong", "switch2"));
});
