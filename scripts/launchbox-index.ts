/**
 * Builds lib/images/launchbox-index.json: the Switch and Switch 2 box fronts and cartridge fronts in
 * the LaunchBox Games Database, keyed by game name. The full database is a 112 MB zip, far too big
 * for the Worker to read, so this small index ships with the app instead. Re-run it now and then:
 *
 *   curl -o /tmp/lb/Metadata.zip https://gamesdb.launchbox-app.com/Metadata.zip
 *   unzip -o /tmp/lb/Metadata.zip Metadata.xml -d /tmp/lb
 *   node scripts/launchbox-index.ts /tmp/lb/Metadata.xml
 */
import { createReadStream, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const PLATFORMS: Record<string, "switch1" | "switch2"> = { "Nintendo Switch": "switch1", "Nintendo Switch 2": "switch2" };
const TYPES: Record<string, "box" | "cart"> = { "Box - Front": "box", "Cart - Front": "cart" };
const OUT = new URL("../lib/images/launchbox-index.json", import.meta.url);

type Image = [kind: "box" | "cart", region: string, file: string];

async function main(path: string) {
  const games = new Map<string, { platform: "switch1" | "switch2"; names: Set<string>; images: Image[] }>();
  let block: Record<string, string> | null = null;
  let tag = "";
  const lines = createInterface({ input: createReadStream(path, "utf8"), crlfDelay: Infinity });
  for await (const line of lines) {
    const open = /^\s*<(Game|GameAlternateName|GameImage)>\s*$/.exec(line);
    if (open) {
      block = {};
      tag = open[1];
      continue;
    }
    if (!block) continue;
    if (line.trim() === `</${tag}>`) {
      take(games, tag, block);
      block = null;
      continue;
    }
    const field = /^\s*<(\w+)>(.*)<\/\1>\s*$/.exec(line);
    if (field) block[field[1]] = decode(field[2]);
  }

  // Only games with at least one image, as { platform: { name: images } }; alternate names share them.
  const out: Record<string, Record<string, Image[]>> = { switch1: {}, switch2: {} };
  for (const g of games.values()) {
    if (g.images.length === 0) continue;
    for (const name of g.names) out[g.platform][name] = g.images;
  }
  writeFileSync(OUT, JSON.stringify(out));
  const count = (p: string, k: string) => Object.values(out[p]).filter((imgs) => imgs.some((i) => i[0] === k)).length;
  console.log(`switch1: ${count("switch1", "box")} names with a box, ${count("switch1", "cart")} with a cart`);
  console.log(`switch2: ${count("switch2", "box")} names with a box, ${count("switch2", "cart")} with a cart`);
}

function take(games: Map<string, { platform: "switch1" | "switch2"; names: Set<string>; images: Image[] }>, tag: string, b: Record<string, string>) {
  const id = b.DatabaseID;
  if (!id) return;
  if (tag === "Game") {
    const platform = PLATFORMS[b.Platform ?? ""];
    if (platform && b.Name) games.set(id, { platform, names: new Set([b.Name]), images: [] });
    return;
  }
  const g = games.get(id);
  if (!g) return;
  if (tag === "GameAlternateName" && b.AlternateName) g.names.add(b.AlternateName);
  const kind = TYPES[b.Type ?? ""];
  // One image per kind and region is all the job can use, and it never uses Switch 1 carts (see launchbox.ts).
  const region = b.Region ?? "";
  if (g.platform === "switch1" && kind === "cart") return;
  if (tag === "GameImage" && kind && b.FileName && !g.images.some((i) => i[0] === kind && i[1] === region)) {
    g.images.push([kind, region, b.FileName]);
  }
}

function decode(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

const path = process.argv[2];
if (!path) {
  console.error("usage: node scripts/launchbox-index.ts <Metadata.xml>");
  process.exit(1);
}
await main(path);
