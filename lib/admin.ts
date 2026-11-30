import { env } from "cloudflare:workers";
import { requireSecret, safeEqual } from "@/lib/secrets";

/** Guard for /api/admin/*: a 403 response unless the x-sync-secret header matches SYNC_SECRET, else null. */
export async function requireAdmin(request: Request): Promise<Response | null> {
  const expected = requireSecret(env.SYNC_SECRET, "SYNC_SECRET");
  if (await safeEqual(request.headers.get("x-sync-secret") ?? "", expected)) return null;
  return new Response("Forbidden", { status: 403 });
}
