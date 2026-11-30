import { requireAdmin } from "@/lib/admin";
import { runImageBatch } from "@/lib/images/run";
import { scheduledDepsFromEnv } from "@/lib/scheduled-env";

/** Runs one image batch now (the first backfill is a loop of these). Requires the x-sync-secret header. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const deps = scheduledDepsFromEnv();
  if (!deps.images) return new Response("No image bucket bound", { status: 500 });
  return Response.json(await runImageBatch(deps.db, deps.images.bucket, { now: Date.now(), switch2Box: deps.images.switch2Box }));
}
