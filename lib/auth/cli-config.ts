// Used only by `pnpm auth:generate` to emit the Drizzle schema for Better Auth's tables.
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/lib/db/schema";
import { createAuth } from "./auth";

export const auth = createAuth(drizzle({} as D1Database, { schema }), {
  appUrl: "http://localhost:5173",
  secret: "cli-only-secret-cli-only-secret-cli",
  sendEmail: async () => {},
});
