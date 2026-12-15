import { expect, test } from "vitest";
import { type LaunchboxIndex, LAUNCHBOX_RANK, launchboxCandidates, launchboxLookup } from "@/lib/images/launchbox";

const index: LaunchboxIndex = {
  switch1: {
    "Animal Crossing: New Horizons": [["box", "Japan", "jp-box.jpg"], ["box", "North America", "na-box.png"], ["cart", "Europe", "eu-cart.png"]],
    "Same Name": [["box", "North America", "one.png"]],
    "Same  Name": [["box", "North America", "two.png"]],
    "Alt Title": [["box", "Brazil", "alt.png"]],
    "Alt-Title": [["box", "Brazil", "alt.png"]],
  },
  switch2: {
    "Star Fox": [["cart", "Germany", "r2_8cdaae4a-449b-4385.png"]],
  },
};
const lookup = launchboxLookup(async () => index);

test("matches by exact product name and orders by region, US first", async () => {
  const c = await lookup({ platform: "switch1", displayName: "Animal Crossing New Horizons" }, "box");
  expect(c.map((x) => x.region)).toEqual(["JA", "US"]);
  const best = [...c].sort((a, b) => a.rank - b.rank)[0];
  expect(best).toMatchObject({
    source: "launchbox", region: "US", url: "https://images.launchbox-app.com/na-box.png", key: "launchbox/box/US/na-box.webp",
  });
  expect(best.rank).toBeGreaterThanOrEqual(LAUNCHBOX_RANK);
});

test("only the asked-for kind, and only its own platform", async () => {
  expect((await lookup({ platform: "switch1", displayName: "Animal Crossing: New Horizons" }, "box")).every((x) => x.key.startsWith("launchbox/box/"))).toBe(true);
  expect(await lookup({ platform: "switch2", displayName: "Animal Crossing: New Horizons" }, "box")).toEqual([]);
  expect(await lookup({ platform: "switch2", displayName: "Star Fox" }, "cart")).toMatchObject([{ region: "DE", key: "launchbox/cart/DE/r2_8cdaae4a-449b-4385.webp" }]);
});

test("never Switch 1 carts: too many there are mock-ups with made-up cart codes", async () => {
  expect(await lookup({ platform: "switch1", displayName: "Animal Crossing: New Horizons" }, "cart")).toEqual([]);
});

test("two different games under one name are ambiguous and give nothing; alternate names of one game are fine", async () => {
  expect(await lookup({ platform: "switch1", displayName: "Same Name" }, "box")).toEqual([]);
  expect(await lookup({ platform: "switch1", displayName: "Alt Title" }, "box")).toMatchObject([{ region: "XX" }]);
});

test("the bundled index loads and has Switch 2 box art", async () => {
  const c = await launchboxCandidates({ platform: "switch2", displayName: "Donkey Kong Bananza" }, "box");
  expect(c.length).toBeGreaterThan(0);
  expect(c.every((x) => x.url.startsWith("https://images.launchbox-app.com/"))).toBe(true);
});
