import { afterEach, expect, test } from "vitest";
import { and, eq } from "drizzle-orm";
import { cartRevision, game, versionImage } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";
import { blockImage, runImageBatch } from "@/lib/images/run";
import type { Shrinker } from "@/lib/images/shrink";
import { createTestEnv, type TestEnv } from "../helpers/db";

let t: TestEnv;
afterEach(async () => t?.dispose());

const DAY = 86_400_000;
const T0 = 1_000_000_000_000;
const JPEG = { status: 200, type: "image/jpeg", bytes: 1000 };
const PNG = { status: 200, type: "image/png", bytes: 1000 };
const MAGIC: Record<string, number[]> = { "image/jpeg": [0xff, 0xd8, 0xff], "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] };
/** Stands in for Cloudflare Images: a tiny WebP whose last byte says which kind was asked for. */
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
const shrink: Shrinker = async (_image, kind) => ({ body: new Uint8Array([...WEBP, kind === "box" ? 1 : 2]).buffer, contentType: "image/webp" });

type Reply = { status: number; type?: string; bytes?: number; size?: [width: number, height: number] } | "throw";

/** A fetch stub: URL → reply; anything else is a 404. Records every URL asked for. */
function fakeFetch(replies: Record<string, Reply>) {
  const urls: string[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    const r = replies[url];
    if (r === "throw") throw new TypeError("network down");
    if (!r) return new Response("not found", { status: 404 });
    const body = new Uint8Array(r.bytes ?? 10);
    body.set(MAGIC[r.type ?? ""] ?? []);
    if (r.size) {
      // PNG header: width and height at bytes 16 and 20.
      new DataView(body.buffer).setUint32(16, r.size[0]);
      new DataView(body.buffer).setUint32(20, r.size[1]);
    }
    return new Response(body, { status: r.status, headers: { "content-type": r.type ?? "text/html" } });
  }) as typeof fetch;
  return { fetcher, urls };
}

const tdb = (kind: "cover" | "cart", region: string, id: string) =>
  `https://art.gametdb.com/switch/${kind === "cover" ? "coverM" : "cart"}/${region}/${id}.${kind === "cover" ? "jpg" : "png"}`;

async function seedVersion(db: Db, name: string, platform: "switch1" | "switch2", rows: { region: string; cartCode: string }[]) {
  const [g] = await db
    .insert(game)
    .values({ platform, party: "first", nameKey: name.toLowerCase(), displayName: name, familyKey: name.toLowerCase(), firstSeenAt: 0, lastSeenAt: 0 })
    .returning();
  for (const r of rows) await db.insert(cartRevision).values({ gameId: g.id, region: r.region, cartCode: r.cartCode, sourceGid: "0", isCurrent: true });
  return g.id;
}

const rowFor = async (db: Db, gameId: number, kind: "box" | "cart") =>
  (await db.select().from(versionImage).where(and(eq(versionImage.gameId, gameId), eq(versionImage.kind, kind))))[0];

test("stores the best available image and records it", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "ACNH", "switch1", [{ region: "EUR", cartCode: "LA-H-ACBAA-EUR" }]);
  const f = fakeFetch({ [tdb("cover", "EN", "ACBAA")]: JPEG, [tdb("cover", "JA", "ACBAA")]: JPEG });
  const r = await runImageBatch(t.db, t.bucket, { shrink, fetcher: f.fetcher, now: T0 });
  expect(r).toMatchObject({ versions: 1, found: 1, missing: 1, errors: 0 });
  expect(await rowFor(t.db, id, "box")).toMatchObject({ status: "found", source: "gametdb", region: "EN", r2Key: "gametdb/box/EN/ACBAA.webp", checkedAt: T0 });
  const obj = await t.bucket.get("gametdb/box/EN/ACBAA.webp");
  expect(obj?.httpMetadata?.contentType).toBe("image/webp");
  expect(new Uint8Array(await obj!.arrayBuffer())).toEqual(new Uint8Array([...WEBP, 1]));
  expect(f.urls).not.toContain(tdb("cover", "JA", "ACBAA"));
  expect(await rowFor(t.db, id, "cart")).toMatchObject({ status: "missing", r2Key: null });
});

test("never requests GameTDB for switch 2", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "Donkey Kong Bananza", "switch2", [{ region: "USA", cartCode: "LB-AAACA-USA-0" }]);
  const f = fakeFetch({ [tdb("cover", "US", "AAACA")]: JPEG, [tdb("cart", "US", "AAACA")]: PNG });
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: f.fetcher, now: T0 });
  expect(f.urls.filter((u) => u.includes("gametdb"))).toEqual([]);
  expect((await rowFor(t.db, id, "box")).status).toBe("missing");
  expect((await rowFor(t.db, id, "cart")).status).toBe("missing");
});

test("switch 2 box art comes from the box finder", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "Donkey Kong Bananza", "switch2", [{ region: "USA", cartCode: "LB-AAACA-USA-0" }]);
  const url = "https://images.example/abc.jpg";
  const f = fakeFetch({ [url]: JPEG });
  await runImageBatch(t.db, t.bucket, {
    shrink, fetcher: f.fetcher, now: T0,
    switch2Box: async (v) => (v.id === id ? [{ source: "igdb", region: "US", url, key: "igdb/box/abc.jpg", rank: 0 }] : []),
  });
  expect(await rowFor(t.db, id, "box")).toMatchObject({ status: "found", source: "igdb", r2Key: "igdb/box/abc.jpg" });
});

const lb = (kind: "box" | "cart", region: string, file: string) => ({
  source: "launchbox" as const, region, url: `https://images.launchbox-app.com/${file}.png`, key: `launchbox/${kind}/${region}/${file}.webp`,
  rank: 10_000 + (region === "US" ? 0 : 200),
});

test("Switch 2: the store's box comes first, LaunchBox fills the cart", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "Star Fox", "switch2", [{ region: "USA", cartCode: "LB-ABGWA-USA-0" }]);
  const store = "https://assets.nintendo.com/sf.jpg";
  const f = fakeFetch({ [store]: JPEG, "https://images.launchbox-app.com/sf-box.png": PNG, "https://images.launchbox-app.com/sf-cart.png": PNG });
  await runImageBatch(t.db, t.bucket, {
    shrink, fetcher: f.fetcher, now: T0,
    switch2Box: async () => [{ source: "nintendo", region: "US", url: store, key: "nintendo/box/US/125676.webp", rank: 0 }],
    launchbox: async (_v, kind) => [kind === "box" ? lb("box", "US", "sf-box") : lb("cart", "EN", "sf-cart")],
  });
  expect(await rowFor(t.db, id, "box")).toMatchObject({ status: "found", source: "nintendo", r2Key: "nintendo/box/US/125676.webp", nextCheckAt: null });
  expect(await rowFor(t.db, id, "cart")).toMatchObject({ status: "found", source: "launchbox", region: "EN", nextCheckAt: T0 + 30 * DAY });
  expect(f.urls).not.toContain("https://images.launchbox-app.com/sf-box.png");
});

test("LaunchBox only fills a gap GameTDB leaves, and its US art is still re-checked monthly", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "ACNH", "switch1", [{ region: "USA", cartCode: "LA-H-ACBAA-USA" }]);
  const launchbox = async (_v: unknown, kind: "box" | "cart") => [lb(kind, "US", `acnh-${kind}`)];
  const f = fakeFetch({ [tdb("cover", "JA", "ACBAA")]: JPEG, "https://images.launchbox-app.com/acnh-box.png": PNG, "https://images.launchbox-app.com/acnh-cart.png": PNG });
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: f.fetcher, now: T0, launchbox });
  expect(await rowFor(t.db, id, "box")).toMatchObject({ source: "gametdb", region: "JA" });
  expect(await rowFor(t.db, id, "cart")).toMatchObject({ source: "launchbox", region: "US", nextCheckAt: T0 + 30 * DAY });
  // A month on, GameTDB has the cart: it replaces LaunchBox's.
  const later = fakeFetch({ [tdb("cart", "US", "ACBAA")]: PNG });
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: later.fetcher, now: T0 + 31 * DAY, launchbox });
  expect(await rowFor(t.db, id, "cart")).toMatchObject({ source: "gametdb", region: "US", nextCheckAt: null });
  expect(await t.bucket.head("launchbox/cart/US/acnh-cart.webp")).toBeNull();
});

test("a landscape LaunchBox image (a logo or banner filed as a box) is skipped for the next one", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "Jet Kave", "switch1", [{ region: "USA", cartCode: "LA-H-AAAAA-USA" }]);
  const f = fakeFetch({
    "https://images.launchbox-app.com/wide.png": { ...PNG, size: [600, 400] },
    "https://images.launchbox-app.com/tall.png": { ...PNG, size: [400, 640] },
  });
  await runImageBatch(t.db, t.bucket, {
    shrink, fetcher: f.fetcher, now: T0,
    launchbox: async (_v, kind) => (kind === "box" ? [lb("box", "US", "wide"), lb("box", "EN", "tall")] : []),
  });
  expect(await rowFor(t.db, id, "box")).toMatchObject({ status: "found", r2Key: "launchbox/box/EN/tall.webp" });
  expect(await t.bucket.head("launchbox/box/US/wide.webp")).toBeNull();
});

test("a store that can't be reached is retried the next day, even when LaunchBox has art", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "Star Fox", "switch2", [{ region: "USA", cartCode: "LB-ABGWA-USA-0" }]);
  const f = fakeFetch({ "https://images.launchbox-app.com/sf-box.png": PNG });
  const r = await runImageBatch(t.db, t.bucket, {
    shrink, fetcher: f.fetcher, now: T0, switch2Box: async () => "error", launchbox: async (_v, kind) => (kind === "box" ? [lb("box", "US", "sf-box")] : []),
  });
  expect(r.errors).toBe(1);
  expect(await rowFor(t.db, id, "box")).toMatchObject({ status: "error", nextCheckAt: T0 + DAY });
});

test("a store lookup is deferred when the run's request budget can't cover it", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "Star Fox", "switch2", [{ region: "USA", cartCode: "LB-ABGWA-USA-0" }]);
  let calls = 0;
  const r = await runImageBatch(t.db, t.bucket, {
    shrink, fetcher: fakeFetch({}).fetcher, now: T0, maxFetches: 2, launchbox: async () => [],
    switch2Box: async () => (calls++, []),
  });
  expect(calls).toBe(0);
  expect(r.deferred).toBe(1);
  expect(await rowFor(t.db, id, "box")).toBeUndefined();
});

test("rejects non-image and oversized responses", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "ACNH", "switch1", [{ region: "USA", cartCode: "LA-H-ACBAA-USA" }]);
  const f = fakeFetch({
    [tdb("cover", "US", "ACBAA")]: { status: 200, type: "text/html" },
    [tdb("cover", "CA", "ACBAA")]: { status: 200, type: "image/jpeg", bytes: 3 * 1024 * 1024 },
    [tdb("cover", "EN", "ACBAA")]: JPEG,
    [tdb("cart", "US", "ACBAA")]: { status: 200, type: "text/html" },
  });
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: f.fetcher, now: T0 });
  expect(await rowFor(t.db, id, "box")).toMatchObject({ status: "found", region: "EN" });
  expect(await t.bucket.head("gametdb/box/US/ACBAA.webp")).toBeNull();
  expect(await t.bucket.head("gametdb/box/CA/ACBAA.webp")).toBeNull();
  expect((await rowFor(t.db, id, "cart")).status).toBe("missing");
});

test("network errors are never recorded as missing and are retried the next day", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "ACNH", "switch1", [{ region: "USA", cartCode: "LA-H-ACBAA-USA" }]);
  const f = fakeFetch({ [tdb("cover", "US", "ACBAA")]: "throw", [tdb("cart", "US", "ACBAA")]: { status: 503 } });
  const r = await runImageBatch(t.db, t.bucket, { shrink, fetcher: f.fetcher, now: T0 });
  expect(r.errors).toBe(2);
  expect((await rowFor(t.db, id, "box")).status).toBe("error");
  expect((await rowFor(t.db, id, "cart")).status).toBe("error");
  // A failing version doesn't sit at the front of the queue: the backfill loop reaches 0.
  expect((await runImageBatch(t.db, t.bucket, { shrink, fetcher: f.fetcher, now: T0 + 3_600_000 })).versions).toBe(0);
  const ok = fakeFetch({ [tdb("cover", "US", "ACBAA")]: JPEG });
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: ok.fetcher, now: T0 + DAY + 1 });
  expect(await rowFor(t.db, id, "box")).toMatchObject({ status: "found", region: "US" });
  expect((await rowFor(t.db, id, "cart")).status).toBe("missing");
});

test("an error while re-checking a found image keeps the image", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "ACNH", "switch1", [{ region: "JPN", cartCode: "LA-H-ACBAA-JPN" }]);
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: fakeFetch({ [tdb("cover", "JA", "ACBAA")]: JPEG }).fetcher, now: T0 });
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: fakeFetch({ [tdb("cover", "US", "ACBAA")]: "throw" }).fetcher, now: T0 + 31 * DAY });
  expect(await rowFor(t.db, id, "box")).toMatchObject({ status: "found", region: "JA", r2Key: "gametdb/box/JA/ACBAA.webp" });
});

test("versions never checked go before monthly re-checks", async () => {
  t = await createTestEnv();
  await seedVersion(t.db, "Old", "switch1", [{ region: "USA", cartCode: "LA-H-AAAAA-USA" }]);
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: fakeFetch({}).fetcher, now: T0 });
  const fresh = await seedVersion(t.db, "New", "switch1", [{ region: "USA", cartCode: "LA-H-BBBBB-USA" }]);
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: fakeFetch({}).fetcher, now: T0 + 31 * DAY, limit: 1 });
  expect((await rowFor(t.db, fresh, "box")).status).toBe("missing");
});

test("missing is re-checked after 30 days, not before", async () => {
  t = await createTestEnv();
  await seedVersion(t.db, "ACNH", "switch1", [{ region: "USA", cartCode: "LA-H-ACBAA-USA" }]);
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: fakeFetch({}).fetcher, now: T0 });
  const early = fakeFetch({});
  expect((await runImageBatch(t.db, t.bucket, { shrink, fetcher: early.fetcher, now: T0 + 29 * DAY })).versions).toBe(0);
  expect(early.urls).toEqual([]);
  const late = fakeFetch({});
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: late.fetcher, now: T0 + 31 * DAY });
  expect(late.urls.length).toBeGreaterThan(0);
});

test("upgrades a non-US image when a better region appears", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "ACNH", "switch1", [{ region: "JPN", cartCode: "LA-H-ACBAA-JPN" }]);
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: fakeFetch({ [tdb("cover", "JA", "ACBAA")]: JPEG }).fetcher, now: T0 });
  expect((await rowFor(t.db, id, "box")).region).toBe("JA");

  // Within 30 days nothing is asked for; after it, only better-ranked regions are tried.
  const later = fakeFetch({ [tdb("cover", "US", "ACBAA")]: JPEG, [tdb("cover", "JA", "ACBAA")]: JPEG });
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: later.fetcher, now: T0 + 31 * DAY });
  expect(await rowFor(t.db, id, "box")).toMatchObject({ status: "found", region: "US", r2Key: "gametdb/box/US/ACBAA.webp" });
  expect(await t.bucket.head("gametdb/box/JA/ACBAA.webp")).toBeNull();
  expect(later.urls).not.toContain(tdb("cover", "JA", "ACBAA"));

  const much = fakeFetch({});
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: much.fetcher, now: T0 + 400 * DAY });
  expect(much.urls.filter((u) => u.includes("/coverM/"))).toEqual([]);
});

test("a non-US image with nothing better is kept and not re-asked for another 30 days", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "ACNH", "switch1", [{ region: "JPN", cartCode: "LA-H-ACBAA-JPN" }]);
  const jaOnly = { [tdb("cover", "JA", "ACBAA")]: JPEG, [tdb("cart", "JA", "ACBAA")]: PNG };
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: fakeFetch(jaOnly).fetcher, now: T0 });
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: fakeFetch(jaOnly).fetcher, now: T0 + 31 * DAY });
  expect(await rowFor(t.db, id, "box")).toMatchObject({ region: "JA", checkedAt: T0 + 31 * DAY });
  expect(await t.bucket.head("gametdb/box/JA/ACBAA.webp")).not.toBeNull();
  expect((await runImageBatch(t.db, t.bucket, { shrink, fetcher: fakeFetch({}).fetcher, now: T0 + 32 * DAY })).versions).toBe(0);
});

test("blocked images are removed and never re-checked", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "ACNH", "switch1", [{ region: "JPN", cartCode: "LA-H-ACBAA-JPN" }]);
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: fakeFetch({ [tdb("cover", "JA", "ACBAA")]: JPEG }).fetcher, now: T0 });
  expect(await blockImage(t.db, t.bucket, id, "box")).toBe(true);
  expect(await t.bucket.head("gametdb/box/JA/ACBAA.webp")).toBeNull();
  expect(await rowFor(t.db, id, "box")).toMatchObject({ status: "blocked", r2Key: null });
  const later = fakeFetch({ [tdb("cover", "US", "ACBAA")]: JPEG });
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: later.fetcher, now: T0 + 400 * DAY });
  expect(later.urls.filter((u) => u.includes("/coverM/"))).toEqual([]);
  expect(await blockImage(t.db, t.bucket, 9999, "box")).toBe(false);
});

test("an image shared by two versions stays in R2 while one still uses it", async () => {
  t = await createTestEnv();
  const a = await seedVersion(t.db, "Game A", "switch1", [{ region: "USA", cartCode: "LA-H-ACBAA-USA" }]);
  await seedVersion(t.db, "Game A + Extra", "switch1", [{ region: "USA", cartCode: "LA-H-ACBAA-USA" }]);
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: fakeFetch({ [tdb("cover", "US", "ACBAA")]: JPEG }).fetcher, now: T0 });
  await blockImage(t.db, t.bucket, a, "box");
  expect(await t.bucket.head("gametdb/box/US/ACBAA.webp")).not.toBeNull();
});

test("processes at most limit versions per run", async () => {
  t = await createTestEnv();
  for (const n of ["A", "B", "C"]) await seedVersion(t.db, n, "switch1", [{ region: "USA", cartCode: `LA-H-AAAA${n}-USA` }]);
  const r = await runImageBatch(t.db, t.bucket, { shrink, fetcher: fakeFetch({}).fetcher, now: T0, limit: 2 });
  expect(r.versions).toBe(2);
  expect(await t.db.select().from(versionImage)).toHaveLength(4);
});

test("versions gone from the sheet are skipped", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "Gone", "switch1", [{ region: "USA", cartCode: "LA-H-ACBAA-USA" }]);
  await t.db.update(game).set({ missingSince: 5 }).where(eq(game.id, id));
  expect((await runImageBatch(t.db, t.bucket, { shrink, fetcher: fakeFetch({}).fetcher, now: T0 })).versions).toBe(0);
});

test("the source image is what gets shrunk, at the right size for its kind", async () => {
  t = await createTestEnv();
  await seedVersion(t.db, "ACNH", "switch1", [{ region: "USA", cartCode: "LA-H-ACBAA-USA" }]);
  const seen: { kind: string; type: string; bytes: number }[] = [];
  const spy: Shrinker = async (image, kind) => {
    seen.push({ kind, type: image.contentType, bytes: image.body.byteLength });
    return shrink(image, kind);
  };
  const f = fakeFetch({ [tdb("cover", "US", "ACBAA")]: JPEG, [tdb("cart", "US", "ACBAA")]: PNG });
  await runImageBatch(t.db, t.bucket, { shrink: spy, fetcher: f.fetcher, now: T0 });
  expect(seen.sort((a, b) => a.kind.localeCompare(b.kind))).toEqual([
    { kind: "box", type: "image/jpeg", bytes: 1000 },
    { kind: "cart", type: "image/png", bytes: 1000 },
  ]);
  expect(new Uint8Array(await (await t.bucket.get("gametdb/cart/US/ACBAA.webp"))!.arrayBuffer())).toEqual(new Uint8Array([...WEBP, 2]));
});

test("a failed shrink stores nothing and is retried the next day", async () => {
  t = await createTestEnv();
  const id = await seedVersion(t.db, "ACNH", "switch1", [{ region: "USA", cartCode: "LA-H-ACBAA-USA" }]);
  const f = fakeFetch({ [tdb("cover", "US", "ACBAA")]: JPEG });
  const broken: Shrinker = async () => {
    throw new Error("images service down");
  };
  const r = await runImageBatch(t.db, t.bucket, { shrink: broken, fetcher: f.fetcher, now: T0 });
  expect(r.errors).toBe(1);
  expect(await rowFor(t.db, id, "box")).toMatchObject({ status: "error", nextCheckAt: T0 + DAY });
  expect(await t.bucket.head("gametdb/box/US/ACBAA.webp")).toBeNull();
  await runImageBatch(t.db, t.bucket, { shrink, fetcher: f.fetcher, now: T0 + DAY + 1 });
  expect(await rowFor(t.db, id, "box")).toMatchObject({ status: "found", r2Key: "gametdb/box/US/ACBAA.webp" });
});
