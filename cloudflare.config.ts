import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig(({ mode }) => {
  // `vite dev --mode backfill` runs locally against the production database and image bucket, so
  // image downloads come from this machine (GameTDB often refuses Cloudflare's network). Careful:
  // everything done in that mode, including sign-ups, writes to production.
  const backfill = mode === "backfill";
  const dev = mode === "development" || backfill;
  return {
  accountId: "f352fb536ff5675d7842403ecac14aa2",
  worker: defineWorker({
    name: "cart-revisions",
    domains: ["switchcarts.brendon.codes"],
    // The old workers.dev address stays up only to redirect to APP_URL (worker/index.ts).
    workersDev: true,
    // Auth and passkeys are bound to APP_URL's hostname, so preview URLs couldn't sign in.
    previewUrls: false,
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-11-30",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // Production database; local dev uses a fixed placeholder ID that keys its simulated state.
      DB: bindings.d1({
        name: "cart-revisions",
        id: dev && !backfill ? "00000000-0000-4000-8000-000000000001" : "698b48e3-3dfe-4838-9392-4480b9ddfde4",
        ...(backfill ? { dev: { remote: true } } : {}),
      }),
      EMAIL: bindings.sendEmail(),
      // Box art and cartridge images, copied from GameTDB/IGDB by the daily job and served at /img/*.
      IMAGES: bindings.r2({ name: "cart-revisions-images", ...(backfill ? { dev: { remote: true } } : {}) }),
      // Cloudflare Images, to shrink each download to a small WebP before it is stored. Local dev
      // (backfill mode included) uses Miniflare's offline version, which costs nothing.
      IMAGE_TRANSFORMS: bindings.images(),
      // Under portless (`pnpm dev`) this is the https://*.localhost URL it serves the app at; auth,
      // passkeys and email links must use the origin the browser is actually on.
      APP_URL: bindings.text(dev ? (process.env.PORTLESS_URL ?? "http://localhost:5173") : "https://switchcarts.brendon.codes"),
      // Email stays off in production until a domain is onboarded to Cloudflare Email Sending;
      // then set EMAIL_FROM to an address on it and EMAIL_ENABLED to "true".
      EMAIL_ENABLED: bindings.text(dev ? "true" : "false"),
      EMAIL_FROM: bindings.text("Cart Revisions <alerts@cartrevisions.example>"),
      // Dev uses Turnstile's always-pass test key; production uses the real widget.
      TURNSTILE_SITE_KEY: bindings.text(dev ? "1x00000000000000000000AA" : "0x4AAAAAAGZHAUq-IxO9lfVX"),
      BETTER_AUTH_SECRET: bindings.secret(),
      TURNSTILE_SECRET_KEY: bindings.secret(),
      UNSUBSCRIBE_SECRET: bindings.secret(),
      SYNC_SECRET: bindings.secret(),
    },
    triggers: [triggers.scheduled({ schedule: "0 6 * * *" })],
    observability: { enabled: true },
  }),
};
});
