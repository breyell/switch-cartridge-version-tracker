import type { Db } from "@/lib/db/types";
import { setEmailEnabled } from "./prefs";
import { verifyUnsubscribeToken } from "./unsubscribe";

/** Verifies a signed token and turns email alerts off. */
export async function unsubscribeWithToken(db: Db, secret: string, token: string): Promise<boolean> {
  const userId = await verifyUnsubscribeToken(token, secret);
  return userId ? setEmailEnabled(db, userId, false) : false;
}

/**
 * GET never changes anything — mail scanners fetch links automatically — it only
 * forwards to a confirmation page. POST is RFC 8058 one-click unsubscribe.
 */
export async function handleUnsubscribe(db: Db, secret: string, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  if (request.method === "POST") {
    return new Response(null, { status: (await unsubscribeWithToken(db, secret, token)) ? 200 : 400 });
  }
  return Response.redirect(new URL(`/unsubscribe?token=${encodeURIComponent(token)}`, url), 303);
}
