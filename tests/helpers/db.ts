import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Miniflare } from "miniflare";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "@/lib/db/schema";

export type TestDb = { db: DrizzleD1Database<typeof schema>; dispose(): Promise<void> };

const MIGRATIONS_DIR = join(import.meta.dirname, "../../migrations");

/** A fresh in-memory D1 (via Miniflare) with every migration applied in order. */
export async function createTestDb(): Promise<TestDb> {
  const mf = new Miniflare({ modules: true, script: "export default {}", d1Databases: ["DB"] });
  const d1 = await mf.getD1Database("DB");
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
    for (const stmt of sql.split("--> statement-breakpoint")) {
      if (stmt.trim()) await d1.prepare(stmt).run();
    }
  }
  return { db: drizzle(d1 as unknown as D1Database, { schema }), dispose: () => mf.dispose() };
}
