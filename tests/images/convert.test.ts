import { afterEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { game, versionImage } from "@/lib/db/schema";
import { convertStoredImages } from "@/lib/images/convert";
import type { Shrinker } from "@/lib/images/shrink";
import { createTestEnv, type TestEnv } from "../helpers/db";

let t: TestEnv;
afterEach(async () => t?.dispose());

const T0 = 1_000_000_000_000;
const shrink: Shrinker = async (image, kind) => ({ body: new Uint8Array([kind === "box" ? 1 : 2, image.body.byteLength]).buffer, contentType: "image/webp" });

async function version(name: string) {
  const [g] = await t.db.insert(game).values({ platform: "switch1", party: "first", nameKey: name, displayName: name, firstSeenAt: 0, lastSeenAt: 0 }).returning();
  return g.id;
}

const found = (gameId: number, kind: "box" | "cart", r2Key: string) =>
  ({ gameId, kind, status: "found", source: "gametdb", region: "US", r2Key, rank: 0, checkedAt: 1, nextCheckAt: null }) as const;

test("converts each stored original once, moves every row to the .webp key and deletes the original", async () => {
  t = await createTestEnv();
  const a = await version("a");
  const b = await version("b");
  await t.db.insert(versionImage).values([
    found(a, "box", "gametdb/box/US/AAAAA.jpg"),
    found(b, "box", "gametdb/box/US/AAAAA.jpg"), // two versions sharing one image
    found(a, "cart", "gametdb/cart/US/AAAAA.png"),
    found(b, "cart", "gametdb/cart/US/BBBBB.webp"), // already converted: left alone
  ]);
  await t.bucket.put("gametdb/box/US/AAAAA.jpg", new Uint8Array(7), { httpMetadata: { contentType: "image/jpeg" } });
  await t.bucket.put("gametdb/cart/US/AAAAA.png", new Uint8Array(9), { httpMetadata: { contentType: "image/png" } });

  const kinds: string[] = [];
  const spy: Shrinker = (image, kind) => (kinds.push(kind), shrink(image, kind));
  expect(await convertStoredImages(t.db, t.bucket, spy, { now: T0 })).toEqual({ converted: 2, failed: 0, lost: 0, remaining: 0 });
  expect(kinds.sort()).toEqual(["box", "cart"]);

  const keys = (await t.db.select({ r2Key: versionImage.r2Key }).from(versionImage)).map((r) => r.r2Key).sort();
  expect(keys).toEqual(["gametdb/box/US/AAAAA.webp", "gametdb/box/US/AAAAA.webp", "gametdb/cart/US/AAAAA.webp", "gametdb/cart/US/BBBBB.webp"]);
  const box = await t.bucket.get("gametdb/box/US/AAAAA.webp");
  expect(box?.httpMetadata?.contentType).toBe("image/webp");
  expect(new Uint8Array(await box!.arrayBuffer())).toEqual(new Uint8Array([1, 7]));
  expect(await t.bucket.head("gametdb/box/US/AAAAA.jpg")).toBeNull();
  expect(await t.bucket.head("gametdb/cart/US/AAAAA.png")).toBeNull();
});

test("works in batches and reports what's left", async () => {
  t = await createTestEnv();
  const a = await version("a");
  await t.db.insert(versionImage).values([found(a, "box", "gametdb/box/US/AAAAA.jpg"), found(a, "cart", "gametdb/cart/US/AAAAA.png")]);
  await t.bucket.put("gametdb/box/US/AAAAA.jpg", new Uint8Array(1));
  await t.bucket.put("gametdb/cart/US/AAAAA.png", new Uint8Array(1));
  expect(await convertStoredImages(t.db, t.bucket, shrink, { now: T0, limit: 1 })).toMatchObject({ converted: 1, remaining: 1 });
  expect(await convertStoredImages(t.db, t.bucket, shrink, { now: T0, limit: 1 })).toMatchObject({ converted: 1, remaining: 0 });
});

test("an original missing from R2 is queued for the image job to fetch again", async () => {
  t = await createTestEnv();
  const a = await version("a");
  await t.db.insert(versionImage).values(found(a, "box", "gametdb/box/US/AAAAA.jpg"));
  expect(await convertStoredImages(t.db, t.bucket, shrink, { now: T0 })).toEqual({ converted: 0, failed: 0, lost: 1, remaining: 0 });
  const [row] = await t.db.select().from(versionImage).where(eq(versionImage.gameId, a));
  expect(row).toMatchObject({ status: "error", r2Key: null, nextCheckAt: T0 });
});

test("a failed shrink leaves the original and its rows untouched", async () => {
  t = await createTestEnv();
  const a = await version("a");
  await t.db.insert(versionImage).values(found(a, "box", "gametdb/box/US/AAAAA.jpg"));
  await t.bucket.put("gametdb/box/US/AAAAA.jpg", new Uint8Array(1));
  const broken: Shrinker = async () => {
    throw new Error("bad image");
  };
  expect(await convertStoredImages(t.db, t.bucket, broken, { now: T0 })).toEqual({ converted: 0, failed: 1, lost: 0, remaining: 1 });
  expect(await t.bucket.head("gametdb/box/US/AAAAA.jpg")).not.toBeNull();
  const [row] = await t.db.select().from(versionImage).where(eq(versionImage.gameId, a));
  expect(row.r2Key).toBe("gametdb/box/US/AAAAA.jpg");
});
