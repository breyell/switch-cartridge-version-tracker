import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "cart-revisions",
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
      DB: bindings.d1({ name: "cart-revisions" }),
      EMAIL: bindings.sendEmail(),
      // Placeholders until the owner picks a domain.
      APP_URL: bindings.text("https://cartrevisions.example"),
      EMAIL_FROM: bindings.text("Cart Revisions <alerts@cartrevisions.example>"),
      TURNSTILE_SITE_KEY: bindings.text("1x00000000000000000000AA"),
      BETTER_AUTH_SECRET: bindings.secret(),
      TURNSTILE_SECRET_KEY: bindings.secret(),
      UNSUBSCRIBE_SECRET: bindings.secret(),
      SYNC_SECRET: bindings.secret(),
    },
    triggers: [triggers.scheduled({ schedule: "0 6 * * *" })],
    observability: { enabled: true },
  }),
});
