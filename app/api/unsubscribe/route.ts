import { env } from "cloudflare:workers";
import { getDb } from "@/lib/db/client";
import { handleUnsubscribe } from "@/lib/notify/unsubscribe-route";
import { requireSecret } from "@/lib/secrets";

const handle = (request: Request) => handleUnsubscribe(getDb(), requireSecret(env.UNSUBSCRIBE_SECRET, "UNSUBSCRIBE_SECRET"), request);

/** Link in an email: forwards to the confirmation page (never unsubscribes by itself). */
export const GET = handle;
/** RFC 8058 one-click unsubscribe (List-Unsubscribe-Post). */
export const POST = handle;
