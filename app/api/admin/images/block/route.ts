import { requireAdmin } from "@/lib/admin";
import { blockImage } from "@/lib/images/run";
import { scheduledDepsFromEnv } from "@/lib/scheduled-env";

/**
 * Removes a wrong image: POST {"gameId": 123, "kind": "box" | "cart"}. The stored image is deleted
 * and the version shows a placeholder from then on. Requires the x-sync-secret header.
 */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { gameId?: unknown; kind?: unknown } | null;
  const gameId = body?.gameId;
  const kind = body?.kind;
  if (typeof gameId !== "number" || !Number.isInteger(gameId) || gameId <= 0 || (kind !== "box" && kind !== "cart")) {
    return Response.json({ error: "Expected {gameId: positive integer, kind: \"box\" | \"cart\"}" }, { status: 400 });
  }
  const deps = scheduledDepsFromEnv();
  if (!deps.images) return new Response("No image bucket bound", { status: 500 });
  const ok = await blockImage(deps.db, deps.images.bucket, gameId, kind);
  return ok ? Response.json({ blocked: { gameId, kind } }) : Response.json({ error: "No such version" }, { status: 404 });
}
