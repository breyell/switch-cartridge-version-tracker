import { expect, test } from "vitest";
import { fetchImage, imageSize } from "@/lib/images/fetch";

const JPEG_BYTES = [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0];
const PNG_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];
const reply = (body: BodyInit, type: string, status = 200, headers: Record<string, string> = {}) =>
  (async () => new Response(body, { status, headers: { "content-type": type, ...headers } })) as unknown as typeof fetch;

test("imageSize reads PNG, GIF and JPEG headers", () => {
  const png = new Uint8Array(24);
  png.set(PNG_BYTES.slice(0, 8));
  new DataView(png.buffer).setUint32(16, 506);
  new DataView(png.buffer).setUint32(20, 736);
  expect(imageSize({ body: png.buffer, contentType: "image/png" })).toEqual({ width: 506, height: 736 });
  const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x40, 0x01, 0xf0, 0x00]);
  expect(imageSize({ body: gif.buffer, contentType: "image/gif" })).toEqual({ width: 320, height: 240 });
  // SOI, an APP0 segment of 16 bytes, then SOF0 with height 1080 and width 1920.
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, ...new Array(14).fill(0), 0xff, 0xc0, 0x00, 0x11, 0x08, 0x04, 0x38, 0x07, 0x80, 0x03]);
  expect(imageSize({ body: jpeg.buffer, contentType: "image/jpeg" })).toEqual({ width: 1920, height: 1080 });
  expect(imageSize({ body: new Uint8Array(JPEG_BYTES).buffer, contentType: "image/jpeg" })).toBeNull();
  expect(imageSize({ body: new ArrayBuffer(30), contentType: "image/webp" })).toBeNull();
});

test("accepts JPEG and PNG whose bytes match", async () => {
  expect(await fetchImage(reply(new Uint8Array(JPEG_BYTES), "image/jpeg"), "u")).toMatchObject({ contentType: "image/jpeg" });
  expect(await fetchImage(reply(new Uint8Array(PNG_BYTES), "image/png"), "u")).toMatchObject({ contentType: "image/png" });
});

test("rejects SVG and other non-raster image types", async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
  expect(await fetchImage(reply(svg, "image/svg+xml"), "u")).toBe("absent");
  expect(await fetchImage(reply(new Uint8Array(JPEG_BYTES), "image/x-icon"), "u")).toBe("absent");
});

test("rejects a body that doesn't look like the type it claims", async () => {
  expect(await fetchImage(reply("<html>oops</html>", "image/jpeg"), "u")).toBe("absent");
  expect(await fetchImage(reply(new Uint8Array(PNG_BYTES), "image/jpeg"), "u")).toBe("absent");
});

test("stops reading once the body passes the size cap, without a content-length", async () => {
  let pulled = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(c) {
      pulled++;
      c.enqueue(pulled === 1 ? new Uint8Array([...JPEG_BYTES, ...new Uint8Array(1000)]) : new Uint8Array(1000));
      if (pulled > 10_000) c.close();
    },
  });
  expect(await fetchImage(reply(stream, "image/jpeg"), "u", { maxBytes: 5000 })).toBe("absent");
  expect(pulled).toBeLessThan(20);
});

test("404 is absent; 5xx, 429 and throws are errors", async () => {
  expect(await fetchImage(reply("", "text/html", 404), "u")).toBe("absent");
  expect(await fetchImage(reply("", "text/html", 503), "u")).toBe("error");
  expect(await fetchImage(reply("", "text/html", 429), "u")).toBe("error");
  expect(await fetchImage((async () => { throw new TypeError("down"); }) as unknown as typeof fetch, "u")).toBe("error");
});

test("content types named like Object properties are rejected", async () => {
  for (const type of ["constructor", "__proto__", "tostring", "hasownproperty"]) {
    expect(await fetchImage(reply(new Uint8Array(JPEG_BYTES), type), "u"), type).toBe("absent");
  }
});

test("only 404 and 410 mean no image; other refusals are errors to retry", async () => {
  expect(await fetchImage(reply("", "text/html", 410), "u")).toBe("absent");
  for (const status of [401, 403, 451, 400]) expect(await fetchImage(reply("", "text/html", status), "u"), String(status)).toBe("error");
});
