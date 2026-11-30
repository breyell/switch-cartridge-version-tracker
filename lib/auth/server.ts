import { env } from "cloudflare:workers";
import { getDb } from "@/lib/db/client";
import { sendEmail } from "@/lib/email/send";
import { appUrl, emailEnabled } from "@/lib/env";
import { requireSecret } from "@/lib/secrets";
import { createAuth, type Auth } from "./auth";

let instance: Auth | undefined;

/** The Worker's Better Auth instance, built once per isolate from bindings. */
export function getAuth(): Auth {
  instance ??= createAuth(getDb(), {
    appUrl: appUrl(),
    secret: requireSecret(env.BETTER_AUTH_SECRET, "BETTER_AUTH_SECRET"),
    sendEmail,
    emailEnabled: emailEnabled(),
    turnstileSecret: requireSecret(env.TURNSTILE_SECRET_KEY, "TURNSTILE_SECRET_KEY", 20),
  });
  return instance;
}
