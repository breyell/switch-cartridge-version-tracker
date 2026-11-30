import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { captcha } from "better-auth/plugins/captcha";
import { passkey } from "@better-auth/passkey";
import { and, eq, lt } from "drizzle-orm";
import { passkey as passkeyTable, session as sessionTable } from "@/lib/db/schema";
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
  /** False while the site can't send email: no reset/verification tokens are issued at all. */
  emailEnabled?: boolean;
}

/**
 * Builds the Better Auth instance. Pure factory (no `cloudflare:workers`
 * import) so tests and the schema CLI can construct it outside a Worker.
 */
/** Passkey registration endpoints: blocked until the email is verified. */
const PASSKEY_REGISTRATION = ["/passkey/generate-register-options", "/passkey/verify-registration"];

/**
 * Guards against account pre-hijacking and email abuse:
 * - someone who signed up with an address they don't control can't attach a
 *   passkey that would survive the real owner's password reset;
 * - resending verification needs a session and only goes to that session's email.
 */
/** Endpoints whose only purpose is to email a one-time link. */
const EMAIL_TOKEN_ENDPOINTS = ["/request-password-reset", "/send-verification-email"];

const securityHooks = (emailEnabled: boolean) => createAuthMiddleware(async (ctx) => {
  if (!emailEnabled && EMAIL_TOKEN_ENDPOINTS.includes(ctx.path)) {
    throw new APIError("FORBIDDEN", { message: "This site can’t send email yet." });
  }
  if (PASSKEY_REGISTRATION.includes(ctx.path)) {
    const session = await getSessionFromCtx(ctx);
    if (!session) throw new APIError("UNAUTHORIZED");
    if (!session.user.emailVerified) throw new APIError("FORBIDDEN", { message: "Verify your email before adding a passkey." });
  }
  if (ctx.path === "/send-verification-email") {
    const session = await getSessionFromCtx(ctx);
    if (!session) throw new APIError("UNAUTHORIZED");
    const requested = String((ctx.body as { email?: string } | undefined)?.email ?? "").toLowerCase();
    if (requested !== session.user.email.toLowerCase()) throw new APIError("FORBIDDEN");
  }
});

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
      revokeSessionsOnPasswordReset: true,
      // A reset is a "take the account back" moment: drop passkeys someone else may have added.
      onPasswordReset: async ({ user }) => {
        await db.delete(passkeyTable).where(eq(passkeyTable.userId, user.id));
      },
      sendResetPassword: async ({ user, url }) => config.sendEmail(resetPasswordEmail(user.email, url, SITE_NAME)),
    },
    emailVerification: {
      sendOnSignUp: config.emailEnabled !== false,
      autoSignInAfterVerification: true,
      // Sessions opened before the address was proven may belong to whoever typed it in: end them.
      afterEmailVerification: async (user) => {
        await db.delete(sessionTable).where(and(eq(sessionTable.userId, user.id), lt(sessionTable.createdAt, new Date())));
      },
      sendVerificationEmail: async ({ user, url }) => config.sendEmail(verificationEmail(user.email, url, SITE_NAME)),
    },
    hooks: { before: securityHooks(config.emailEnabled !== false) },
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        "/send-verification-email": { window: 300, max: 3 },
        "/request-password-reset": { window: 300, max: 3 },
        "/sign-up/email": { window: 600, max: 5 },
      },
    },
    plugins: [
      passkey({ rpID: new URL(config.appUrl).hostname, rpName: SITE_NAME, origin: config.appUrl }),
      ...(config.turnstileSecret ? [captcha({ provider: "cloudflare-turnstile", secretKey: config.turnstileSecret })] : []),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
