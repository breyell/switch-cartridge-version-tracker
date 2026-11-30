import { afterEach, expect, test } from "vitest";
import { game, versionImage } from "@/lib/db/schema";
import { imageKeysFor, serveImage } from "@/lib/images/queries";
import { createTestEnv, type TestEnv } from "../helpers/db";

let t: TestEnv;
afterEach(async () => t?.dispose());

async function seed() {
  t = await createTestEnv();
  const [g] = await t.db.insert(game).values({ platform: "switch1", party: "first", nameKey: "acnh", displayName: "ACNH", firstSeenAt: 0, lastSeenAt: 0 }).returning();
  await t.db.insert(versionImage).values([
    { gameId: g.id, kind: "box", status: "found", source: "gametdb", region: "US", r2Key: "gametdb/box/US/ACBAA.jpg", rank: 0, checkedAt: 1 },
    { gameId: g.id, kind: "cart", status: "blocked", r2Key: null, checkedAt: 1 },
  ]);
  await t.bucket.put("gametdb/box/US/ACBAA.jpg", new Uint8Array([1, 2, 3]), { httpMetadata: { contentType: "image/jpeg" } });
  // An object in the bucket that no row points at (e.g. a blocked image's leftover) is never served.
  await t.bucket.put("gametdb/cart/US/ACBAA.png", new Uint8Array([4]), { httpMetadata: { contentType: "image/png" } });
  return g.id;
}

test("serves only recorded keys", async () => {
  await seed();
  const ok = await serveImage(t.db, t.bucket, "gametdb/box/US/ACBAA.jpg");
  expect(ok.status).toBe(200);
  expect(ok.headers.get("content-type")).toBe("image/jpeg");
  expect(ok.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  expect(ok.headers.get("x-content-type-options")).toBe("nosniff");
  expect(ok.headers.get("content-security-policy")).toContain("default-src 'none'");
  expect(new Uint8Array(await ok.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  for (const key of ["gametdb/cart/US/ACBAA.png", "nope.jpg", "../x", "gametdb/box/US/../US/ACBAA.jpg", ""]) {
    expect((await serveImage(t.db, t.bucket, key)).status, key).toBe(404);
  }
});

test("imageKeysFor returns found keys only, null for the rest", async () => {
  const id = await seed();
  const map = await imageKeysFor(t.db, [id, 999]);
  expect(map.get(id)).toEqual({ box: "gametdb/box/US/ACBAA.jpg", cart: null });
  expect(map.get(999)).toEqual({ box: null, cart: null });
});

test("imageKeysFor handles more ids than D1's bound-parameter limit", async () => {
  await seed();
  const ids = Array.from({ length: 250 }, (_, i) => i + 1);
  expect((await imageKeysFor(t.db, ids)).size).toBe(250);
});
