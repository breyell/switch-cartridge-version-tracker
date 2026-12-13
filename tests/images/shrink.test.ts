import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Miniflare } from "miniflare";
import { afterEach, expect, test } from "vitest";
import { imagesShrinker } from "@/lib/images/shrink";
import { bindingsOnly } from "../helpers/db";

let mf: Miniflare | undefined;
afterEach(async () => mf?.dispose());

const fixture = (name: string, contentType: string) => {
  const b = readFileSync(join(import.meta.dirname, "../fixtures/images", name));
  return { body: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, contentType };
};

/** Cloudflare Images as Miniflare runs it locally (sharp underneath). */
async function localImages() {
  mf = bindingsOnly({ IMG: { type: "images" } });
  return (await mf.getBindings<{ IMG: ImagesBinding }>()).IMG;
}

async function info(images: ImagesBinding, body: ArrayBuffer) {
  return (await images.info(new Blob([body]).stream())) as { format: string; width: number; height: number };
}

test("box art becomes a 320px-wide WebP, keeping its shape", async () => {
  const images = await localImages();
  const out = await imagesShrinker(images)(fixture("box.jpg", "image/jpeg"), "box");
  expect(out.contentType).toBe("image/webp");
  expect(await info(images, out.body)).toMatchObject({ format: "image/webp", width: 320, height: 518 });
});

test("a cart becomes a 220px-wide WebP", async () => {
  const images = await localImages();
  const out = await imagesShrinker(images)(fixture("cart.png", "image/png"), "cart");
  expect(await info(images, out.body)).toMatchObject({ format: "image/webp", width: 220, height: 330 });
});

test("an image already smaller than the stored width isn't enlarged", async () => {
  const images = await localImages();
  const out = await imagesShrinker(images)(fixture("small.jpg", "image/jpeg"), "box");
  expect(await info(images, out.body)).toMatchObject({ format: "image/webp", width: 100 });
});
