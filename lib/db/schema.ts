import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const syncRun = sqliteTable("sync_run", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  startedAt: integer("started_at").notNull(),
  finishedAt: integer("finished_at"),
  status: text("status", { enum: ["running", "ok", "aborted", "failed"] }).notNull(),
  rowCountsJson: text("row_counts_json"),
  warningsJson: text("warnings_json"),
  error: text("error"),
});

export * from "./auth-schema";
