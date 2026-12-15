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
  await t.bucket.put("gametdb/cart/US/ACBAA.webp", new Uint8Array([4]), { httpMetadata: { contentType: "image/webp" } });
  // Not a path the image job ever writes: never served, whatever is in the bucket.
  await t.bucket.put("other/secret.txt", new Uint8Array([5]), { httpMetadata: { contentType: "text/plain" } });
  return g.id;
}

test("serves image-job keys straight from R2, without a database lookup", async () => {
  await seed();
  const ok = await serveImage(t.bucket, "gametdb/box/US/ACBAA.jpg");
  expect(ok.status).toBe(200);
  expect(ok.headers.get("content-type")).toBe("image/jpeg");
  expect(ok.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  expect(ok.headers.get("x-content-type-options")).toBe("nosniff");
  expect(ok.headers.get("content-security-policy")).toContain("default-src 'none'");
  expect(new Uint8Array(await ok.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  const webp = await serveImage(t.bucket, "gametdb/cart/US/ACBAA.webp");
  expect(webp.headers.get("content-type")).toBe("image/webp");
  for (const key of [
    "other/secret.txt", "gametdb/box/US/MISSING.webp", "nope.jpg", "../x", "gametdb/box/US/../US/ACBAA.jpg",
    "gametdb/box/US/ACBAA.svg", "gametdb/other/US/ACBAA.webp", "",
  ]) {
    const res = await serveImage(t.bucket, key);
    expect(res.status, key).toBe(404);
    expect(res.headers.get("cache-control"), key).toBe("public, max-age=300");
  }
});

test("serves Nintendo store and LaunchBox keys, and nothing shaped differently", async () => {
  await seed();
  for (const key of ["nintendo/box/US/121485.webp", "launchbox/cart/DE/r2_8cdaae4a-449b-4385.webp"]) {
    await t.bucket.put(key, new Uint8Array([7]), { httpMetadata: { contentType: "image/webp" } });
    expect((await serveImage(t.bucket, key)).status, key).toBe(200);
  }
  for (const key of ["nintendo/cart/US/121485.webp", "nintendo/box/EN/121485.webp", "nintendo/box/US/abc.webp", "launchbox/box/US/../x.webp", "launchbox/box/us/x.webp"]) {
    expect((await serveImage(t.bucket, key)).status, key).toBe(404);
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
