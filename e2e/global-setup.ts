import { readFileSync } from "node:fs";

/** Makes sure local D1 has sheet data by running the daily job once (needs network for the live sheet). */
export default async function globalSetup() {
  const secret = /^SYNC_SECRET=(.*)$/m.exec(readFileSync(".dev.vars", "utf8"))?.[1];
  if (!secret) throw new Error("SYNC_SECRET missing from .dev.vars");
  const res = await fetch("http://localhost:5173/api/admin/sync", { method: "POST", headers: { "x-sync-secret": secret } });
  const body = (await res.json()) as { sync: { status: string; reason?: string } };
  if (body.sync.status !== "ok") throw new Error(`sync ${body.sync.status}: ${body.sync.reason}`);
}
