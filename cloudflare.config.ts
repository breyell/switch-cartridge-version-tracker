import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig(({ mode }) => {
  const dev = mode === "development";
  return {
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
      // Real ID comes from D1_DATABASE_ID at deploy; the fixed placeholder keys local dev state.
      DB: bindings.d1({ name: "cart-revisions", id: process.env.D1_DATABASE_ID ?? "00000000-0000-4000-8000-000000000001" }),
      EMAIL: bindings.sendEmail(),
      // Placeholders until the owner picks a domain.
      APP_URL: bindings.text(dev ? "http://localhost:5173" : "https://cartrevisions.example"),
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
};
});
