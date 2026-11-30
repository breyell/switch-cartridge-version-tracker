import { env } from "cloudflare:workers";
import { getDb } from "@/lib/db/client";
import { serveImage } from "@/lib/images/queries";

/** Box and cartridge images from R2, e.g. /img/gametdb/box/US/ACBAA.jpg. Only recorded keys are served. */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  return serveImage(getDb(), env.IMAGES, key.join("/"));
}
