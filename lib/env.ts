import { env } from "cloudflare:workers";

/** Public base URL of the site, without trailing slash. */
export function appUrl(): string {
  return String(env.APP_URL).replace(/\/+$/, "");
}

/** The From header for every email the site sends. */
export function emailFrom(): string {
  return String(env.EMAIL_FROM);
}

/** Public Turnstile site key (the always-pass test key until the owner creates a widget). */
export function turnstileSiteKey(): string {
  return String(env.TURNSTILE_SITE_KEY);
}

/** Email sending is off until a domain is onboarded to Cloudflare Email Sending. */
export function emailEnabled(): boolean {
  return String((env as { EMAIL_ENABLED?: string }).EMAIL_ENABLED) === "true";
}
