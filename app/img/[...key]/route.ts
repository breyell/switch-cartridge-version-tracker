import { env } from "cloudflare:workers";
import { serveImage } from "@/lib/images/queries";

/** Box and cartridge images from R2, e.g. /img/gametdb/box/US/ACBAA.webp. Only image-job keys are served. */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  return serveImage(env.IMAGES, key.join("/"));
}
