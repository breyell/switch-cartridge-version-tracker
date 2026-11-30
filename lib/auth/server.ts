import { env } from "cloudflare:workers";
import { getDb } from "@/lib/db/client";
import { appUrl } from "@/lib/env";
import { createAuth, type Auth } from "./auth";

let instance: Auth | undefined;

/** The Worker's Better Auth instance, built once per isolate from bindings. */
export function getAuth(): Auth {
  instance ??= createAuth(getDb(), { appUrl: appUrl(), secret: String(env.BETTER_AUTH_SECRET) });
  return instance;
}
