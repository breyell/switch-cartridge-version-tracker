import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema";

export * from "./auth-schema";

/** Timestamps are epoch milliseconds. */
const ms = (name: string) => integer(name);
const bool = (name: string) => integer(name, { mode: "boolean" });

export const game = sqliteTable(
  "game",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    platform: text("platform", { enum: ["switch1", "switch2"] }).notNull(),
    party: text("party", { enum: ["first", "third"] }).notNull(),
    nameKey: text("name_key").notNull(),
    displayName: text("display_name").notNull(),
    /** Versions of one game (Switch 1, Switch 2 Edition, + DLC) share this; see lib/sheet/family.ts. */
    familyKey: text("family_key").notNull().default(""),
    firstSeenAt: ms("first_seen_at").notNull(),
    lastSeenAt: ms("last_seen_at").notNull(),
    missingSince: ms("missing_since"),
  },
  (t) => [uniqueIndex("game_platform_name_key").on(t.platform, t.nameKey), index("game_family_key").on(t.familyKey)],
);

export const cartRevision = sqliteTable(
  "cart_revision",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    gameId: integer("game_id").notNull().references(() => game.id),
    region: text("region"),
    revisionNumber: integer("revision_number"),
    revisionExtra: text("revision_extra").notNull().default(""),
    versionOnCart: text("version_on_cart").notNull().default(""),
    downloadAvailableRaw: text("download_available_raw").notNull().default(""),
    downloadSize: text("download_size").notNull().default(""),
    completeOnCart: bool("complete_on_cart").notNull().default(false),
    isKeyCard: bool("is_key_card").notNull().default(false),
    cartCode: text("cart_code").notNull().default(""),
    comments: text("comments").notNull().default(""),
    lastCheckedRaw: text("last_checked_raw").notNull().default(""),
    sourceGid: text("source_gid").notNull(),
    isCurrent: bool("is_current").notNull(),
  },
  (t) => [index("cart_revision_game_region").on(t.gameId, t.region)],
);

export const gameNote = sqliteTable(
  "game_note",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    gameId: integer("game_id").notNull().references(() => game.id),
    kind: text("kind", { enum: ["sw2_compat", "drm"] }).notNull(),
    dataJson: text("data_json").notNull(),
  },
  (t) => [index("game_note_game").on(t.gameId)],
);

/**
 * Box art and cartridge image per version. `found` rows point at an R2 object; `missing` means the
 * sources had no image; `error` means they couldn't be reached (never shown as "no art"); `blocked`
 * rows were removed by an admin. `next_check_at` says when to look again; null means never.
 */
export const versionImage = sqliteTable(
  "version_image",
  {
    gameId: integer("game_id").notNull().references(() => game.id),
    kind: text("kind", { enum: ["box", "cart"] }).notNull(),
    status: text("status", { enum: ["found", "missing", "error", "blocked"] }).notNull(),
    source: text("source", { enum: ["gametdb", "nintendo", "launchbox", "igdb"] }),
    region: text("region"),
    r2Key: text("r2_key"),
    /** Candidate rank of the stored image; lower is better (see lib/images/candidates.ts). */
    rank: integer("rank"),
    checkedAt: ms("checked_at").notNull(),
    nextCheckAt: ms("next_check_at"),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.kind] }), index("version_image_r2_key").on(t.r2Key), index("version_image_next_check").on(t.nextCheckAt)],
);

/** Highest revision ever seen per game+region; null = only key cards seen. */
export const revisionHighWater = sqliteTable(
  "revision_high_water",
  {
    gameId: integer("game_id").notNull().references(() => game.id),
    region: text("region").notNull(),
    maxRevisionNumber: integer("max_revision_number"),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.region] })],
);

export const syncRun = sqliteTable("sync_run", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  startedAt: ms("started_at").notNull(),
  finishedAt: ms("finished_at"),
  status: text("status", { enum: ["running", "ok", "aborted", "failed"] }).notNull(),
  rowCountsJson: text("row_counts_json"),
  warningsJson: text("warnings_json"),
  error: text("error"),
});

export const changeEvent = sqliteTable(
  "change_event",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    syncRunId: integer("sync_run_id").notNull().references(() => syncRun.id),
    gameId: integer("game_id").notNull().references(() => game.id),
    region: text("region").notNull(),
    kind: text("kind", { enum: ["new_revision", "new_region"] }).notNull(),
    revisionNumber: integer("revision_number"),
    completeOnCart: bool("complete_on_cart").notNull(),
    createdAt: ms("created_at").notNull(),
  },
  (t) => [index("change_event_created").on(t.createdAt), index("change_event_game").on(t.gameId)],
);

const userRef = () => text("user_id").notNull().references(() => user.id, { onDelete: "cascade" });

export const ownedCart = sqliteTable(
  "owned_cart",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: userRef(),
    gameId: integer("game_id").notNull().references(() => game.id),
    region: text("region").notNull(),
    revisionNumber: integer("revision_number"),
    revisionExtra: text("revision_extra").notNull().default(""),
    isKeyCard: bool("is_key_card").notNull().default(false),
    note: text("note").notNull().default(""),
    createdAt: ms("created_at").notNull(),
  },
  (t) => [index("owned_cart_user").on(t.userId), index("owned_cart_game").on(t.gameId)],
);

export const watch = sqliteTable(
  "watch",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: userRef(),
    gameId: integer("game_id").notNull().references(() => game.id),
    region: text("region").notNull(),
    completeOnly: bool("complete_only").notNull().default(false),
    createdAt: ms("created_at").notNull(),
  },
  (t) => [uniqueIndex("watch_user_game_region").on(t.userId, t.gameId, t.region)],
);

export const notificationPref = sqliteTable("notification_pref", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  emailEnabled: bool("email_enabled").notNull().default(true),
});

export const notificationSent = sqliteTable(
  "notification_sent",
  {
    userId: userRef(),
    changeEventId: integer("change_event_id").notNull().references(() => changeEvent.id),
    channel: text("channel").notNull(),
    sentAt: ms("sent_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.changeEventId, t.channel] })],
);
