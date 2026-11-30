import { env } from "cloudflare:workers";
import { getDb } from "@/lib/db/client";
import { setEmailEnabled } from "@/lib/notify/prefs";
import { verifyUnsubscribeToken } from "@/lib/notify/unsubscribe";
import { requireSecret } from "@/lib/secrets";

async function unsubscribe(request: Request): Promise<boolean> {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const userId = await verifyUnsubscribeToken(token, requireSecret(env.UNSUBSCRIBE_SECRET, "UNSUBSCRIBE_SECRET"));
  return userId ? setEmailEnabled(getDb(), userId, false) : false;
}

/** Link clicked in an email. */
export async function GET(request: Request) {
  const ok = await unsubscribe(request);
  return Response.redirect(new URL(ok ? "/unsubscribed" : "/unsubscribed?invalid=1", request.url), 303);
}

/** RFC 8058 one-click unsubscribe (List-Unsubscribe-Post). */
export async function POST(request: Request) {
  const ok = await unsubscribe(request);
  return new Response(null, { status: ok ? 200 : 400 });
}
