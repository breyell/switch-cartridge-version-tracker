import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { captcha } from "better-auth/plugins/captcha";
import { passkey } from "@better-auth/passkey";
import type { Db } from "@/lib/db/types";
import type { SendEmailFn } from "@/lib/email/send";
import { resetPasswordEmail, verificationEmail } from "./emails";

export const SITE_NAME = "Cart Revisions";

export interface AuthConfig {
  appUrl: string;
  secret: string;
  sendEmail: SendEmailFn;
  /** Enables Turnstile on sign-up, sign-in and password reset. Always set in the Worker. */
  turnstileSecret?: string;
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
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      requireEmailVerification: false,
      sendResetPassword: async ({ user, url }) => config.sendEmail(resetPasswordEmail(user.email, url, SITE_NAME)),
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => config.sendEmail(verificationEmail(user.email, url, SITE_NAME)),
    },
    plugins: [
      passkey({ rpID: new URL(config.appUrl).hostname, rpName: SITE_NAME, origin: config.appUrl }),
      ...(config.turnstileSecret ? [captcha({ provider: "cloudflare-turnstile", secretKey: config.turnstileSecret })] : []),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
