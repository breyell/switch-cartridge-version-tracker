import { requireAdmin } from "@/lib/admin";
import { runImageBatch } from "@/lib/images/run";
import { scheduledDepsFromEnv } from "@/lib/scheduled-env";

/** Runs one image batch now (?limit=N for a smaller one) (the first backfill is a loop of these). Requires the x-sync-secret header. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const deps = scheduledDepsFromEnv();
  if (!deps.images) return new Response("No image bucket bound", { status: 500 });
  // Optional ?limit=N (1–150) for small trial runs.
  const asked = Number(new URL(request.url).searchParams.get("limit"));
  const limit = Number.isInteger(asked) && asked >= 1 && asked <= 150 ? asked : undefined;
  const { bucket, shrink, switch2Box } = deps.images;
  return Response.json(await runImageBatch(deps.db, bucket, { now: Date.now(), limit, switch2Box, shrink }));
}
