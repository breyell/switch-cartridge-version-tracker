import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Miniflare, type MiniflareOptions } from "miniflare";
import { drizzle } from "drizzle-orm/d1";
import type { Db } from "@/lib/db/types";
import * as schema from "@/lib/db/schema";

type Binding = NonNullable<MiniflareOptions["workers"][number]["config"]["env"]>[string];

/** An empty module Worker with only the given bindings, for tests that need a binding and no code. */
export function bindingsOnly(env: Record<string, Binding>): Miniflare {
  return new Miniflare({
    workers: [
      {
        config: {
          name: "test",
          compatibilityDate: "2026-11-30",
          manifest: { mainModule: "index.js", modules: { "index.js": { type: "esm", contents: "export default {}" } } },
          env,
        },
      },
    ],
  });
}

export type TestDb = { db: Db; dispose(): Promise<void> };

const MIGRATIONS_DIR = join(import.meta.dirname, "../../migrations");

async function applyMigrations(d1: D1Database) {
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
    for (const stmt of sql.split("--> statement-breakpoint")) {
      if (stmt.trim()) await d1.prepare(stmt).run();
    }
  }
}

/** A fresh in-memory D1 (via Miniflare) with every migration applied in order. */
export async function createTestDb(): Promise<TestDb> {
  const mf = bindingsOnly({ DB: { type: "d1", id: "DB" } });
  const d1 = await mf.getD1Database("DB");
  await applyMigrations(d1 as unknown as D1Database);
  return { db: drizzle(d1 as unknown as D1Database, { schema }), dispose: () => mf.dispose() };
}

export type TestEnv = TestDb & { bucket: R2Bucket };

/** A fresh D1 (all migrations) plus an empty R2 bucket, from one Miniflare. */
export async function createTestEnv(): Promise<TestEnv> {
  const mf = bindingsOnly({ DB: { type: "d1", id: "DB" }, IMAGES: { type: "r2", name: "IMAGES" } });
  const d1 = await mf.getD1Database("DB");
  await applyMigrations(d1 as unknown as D1Database);
  const bucket = (await mf.getR2Bucket("IMAGES")) as unknown as R2Bucket;
  return { db: drizzle(d1 as unknown as D1Database, { schema }), bucket, dispose: () => mf.dispose() };
}
