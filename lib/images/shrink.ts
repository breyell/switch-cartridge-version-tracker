import type { ImageKind } from "./candidates";
import type { FetchedImage } from "./fetch";

/** Turns a downloaded image into the one we store and serve. */
export type Shrinker = (image: FetchedImage, kind: ImageKind) => Promise<FetchedImage>;

/**
 * Stored widths: twice what the page shows (box 160px, cart 110px) so they stay sharp on 2× screens.
 * The bytes behind a key never change (browsers cache /img for a year), so changing these means
 * changing the keys in candidates.ts too.
 */
export const STORED_WIDTH: Record<ImageKind, number> = { box: 320, cart: 220 };

/** WebP at the stored width, via the Cloudflare Images binding. Smaller images are never enlarged. */
export function imagesShrinker(images: ImagesBinding): Shrinker {
  return async (image, kind) => {
    const result = await images
      .input(new Blob([image.body]).stream())
      .transform({ width: STORED_WIDTH[kind], fit: "scale-down" })
      .output({ format: "image/webp", quality: 80 });
    return { body: await new Response(result.image()).arrayBuffer(), contentType: "image/webp" };
  };
}
