import { eq } from "drizzle-orm";
import { notificationPref, notificationSent, ownedCart, user, watch } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";

/**
 * Permanently removes a user and everything they own, in one atomic batch.
 * App tables are deleted explicitly; Better Auth's tables (session, account,
 * passkey) go via ON DELETE CASCADE from `user`.
 */
export async function deleteUserData(db: Db, userId: string): Promise<void> {
  await db.batch([
    db.delete(notificationSent).where(eq(notificationSent.userId, userId)),
    db.delete(notificationPref).where(eq(notificationPref.userId, userId)),
    db.delete(watch).where(eq(watch.userId, userId)),
    db.delete(ownedCart).where(eq(ownedCart.userId, userId)),
    db.delete(user).where(eq(user.id, userId)),
  ]);
}
