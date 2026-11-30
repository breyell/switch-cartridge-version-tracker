import { env } from "cloudflare:workers";
import { runScheduled } from "@/lib/scheduled";
import { scheduledDepsFromEnv } from "@/lib/scheduled-env";
import { requireSecret, safeEqual } from "@/lib/secrets";

/** Manual trigger for the daily job (first deploy, testing). Requires the x-sync-secret header. */
export async function POST(request: Request) {
  const expected = requireSecret(env.SYNC_SECRET, "SYNC_SECRET");
  if (!(await safeEqual(request.headers.get("x-sync-secret") ?? "", expected))) {
    return new Response("Forbidden", { status: 403 });
  }
  return Response.json(await runScheduled(scheduledDepsFromEnv()));
}
