import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";
import type { Db } from "./types";

export type { Db };

export function getDb(): Db {
  return drizzle(env.DB, { schema });
}
