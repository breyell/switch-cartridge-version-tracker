import { eq } from "drizzle-orm";
import { notificationPref, user } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";

export async function emailAlertsEnabled(db: Db, userId: string): Promise<boolean> {
  const [p] = await db.select().from(notificationPref).where(eq(notificationPref.userId, userId));
  return p?.emailEnabled ?? true;
}

/** Turns email alerts on/off. Returns false if the user doesn't exist. */
export async function setEmailEnabled(db: Db, userId: string, enabled: boolean): Promise<boolean> {
  const [u] = await db.select({ id: user.id }).from(user).where(eq(user.id, userId));
  if (!u) return false;
  await db
    .insert(notificationPref)
    .values({ userId, emailEnabled: enabled })
    .onConflictDoUpdate({ target: notificationPref.userId, set: { emailEnabled: enabled } });
  return true;
}
