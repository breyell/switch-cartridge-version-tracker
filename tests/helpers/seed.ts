import { changeEvent, game, notificationPref, ownedCart, syncRun, user, watch } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";

export async function seedUser(db: Db, id: string, opts: { verified?: boolean; emailEnabled?: boolean } = {}) {
  await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: opts.verified ?? true });
  if (opts.emailEnabled !== undefined) await db.insert(notificationPref).values({ userId: id, emailEnabled: opts.emailEnabled });
}

export async function seedGame(db: Db, name = "Test Game", platform: "switch1" | "switch2" = "switch1") {
  const [g] = await db
    .insert(game)
    .values({ platform, party: "first", nameKey: name.toLowerCase(), displayName: name, firstSeenAt: 0, lastSeenAt: 0 })
    .returning();
  return g;
}

export async function seedEvent(db: Db, gameId: number, over: Partial<typeof changeEvent.$inferInsert> = {}) {
  const [run] = await db.insert(syncRun).values({ startedAt: 0, status: "ok" }).returning();
  const [e] = await db
    .insert(changeEvent)
    .values({ syncRunId: run.id, gameId, region: "EUR", kind: "new_revision", revisionNumber: 2, completeOnCart: false, createdAt: 1000, ...over })
    .returning();
  return e;
}

export async function seedOwned(db: Db, userId: string, gameId: number, over: Partial<typeof ownedCart.$inferInsert> = {}) {
  await db.insert(ownedCart).values({ userId, gameId, region: "EUR", revisionNumber: 1, createdAt: 0, ...over });
}

export async function seedWatch(db: Db, userId: string, gameId: number, over: Partial<typeof watch.$inferInsert> = {}) {
  await db.insert(watch).values({ userId, gameId, region: "EUR", createdAt: 0, ...over });
}
