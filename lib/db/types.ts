import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "./schema";

/** Drizzle over D1, with the raw client for batched/JSON statements. */
export type Db = DrizzleD1Database<typeof schema> & { $client: D1Database };
