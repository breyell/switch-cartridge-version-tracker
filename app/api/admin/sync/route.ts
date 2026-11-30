import { requireAdmin } from "@/lib/admin";
import { runScheduled } from "@/lib/scheduled";
import { scheduledDepsFromEnv } from "@/lib/scheduled-env";

/** Manual trigger for the daily job (first deploy, testing). Requires the x-sync-secret header. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return Response.json(await runScheduled(scheduledDepsFromEnv()));
}
