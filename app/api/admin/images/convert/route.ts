import { requireAdmin } from "@/lib/admin";
import { convertStoredImages } from "@/lib/images/convert";
import { scheduledDepsFromEnv } from "@/lib/scheduled-env";

/**
 * One-off: shrinks images stored before WebP, ?limit=N (1–500, default 100) at a time; loop until
 * `remaining` is 0. Run it from backfill mode so the shrinking is done locally, for free.
 * Requires the x-sync-secret header.
 */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const deps = scheduledDepsFromEnv();
  if (!deps.images) return new Response("No image bucket bound", { status: 500 });
  const asked = Number(new URL(request.url).searchParams.get("limit"));
  const limit = Number.isInteger(asked) && asked >= 1 && asked <= 500 ? asked : 100;
  return Response.json(await convertStoredImages(deps.db, deps.images.bucket, deps.images.shrink, { limit, now: Date.now() }));
}
