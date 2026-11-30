import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { passkey } from "@better-auth/passkey";
import type { Db } from "@/lib/db/types";

export const SITE_NAME = "Cart Revisions";

export interface AuthConfig {
  appUrl: string;
  secret: string;
}

/**
 * Builds the Better Auth instance. Pure factory (no `cloudflare:workers`
 * import) so tests and the schema CLI can construct it outside a Worker.
 */
export function createAuth(db: Db, config: AuthConfig) {
  return betterAuth({
    appName: SITE_NAME,
    baseURL: config.appUrl,
    secret: config.secret,
    database: drizzleAdapter(db, { provider: "sqlite" }),
    emailAndPassword: { enabled: true },
    plugins: [
      passkey({
        rpID: new URL(config.appUrl).hostname,
        rpName: SITE_NAME,
        origin: config.appUrl,
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
