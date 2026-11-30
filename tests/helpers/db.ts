import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Miniflare } from "miniflare";
import { drizzle } from "drizzle-orm/d1";
import type { Db } from "@/lib/db/types";
import * as schema from "@/lib/db/schema";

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
  const mf = new Miniflare({ modules: true, script: "export default {}", d1Databases: ["DB"] });
  const d1 = await mf.getD1Database("DB");
  await applyMigrations(d1 as unknown as D1Database);
  return { db: drizzle(d1 as unknown as D1Database, { schema }), dispose: () => mf.dispose() };
}

export type TestEnv = TestDb & { bucket: R2Bucket };

/** A fresh D1 (all migrations) plus an empty R2 bucket, from one Miniflare. */
export async function createTestEnv(): Promise<TestEnv> {
  const mf = new Miniflare({ modules: true, script: "export default {}", d1Databases: ["DB"], r2Buckets: ["IMAGES"] });
  const d1 = await mf.getD1Database("DB");
  await applyMigrations(d1 as unknown as D1Database);
  const bucket = (await mf.getR2Bucket("IMAGES")) as unknown as R2Bucket;
  return { db: drizzle(d1 as unknown as D1Database, { schema }), bucket, dispose: () => mf.dispose() };
}
