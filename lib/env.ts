import { env } from "cloudflare:workers";

/** Public base URL of the site, without trailing slash. */
export function appUrl(): string {
  return String(env.APP_URL).replace(/\/+$/, "");
}

/** The From header for every email the site sends. */
export function emailFrom(): string {
  return String(env.EMAIL_FROM);
}
