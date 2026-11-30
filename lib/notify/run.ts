import { and, eq, gte, inArray } from "drizzle-orm";
import { changeEvent, game, notificationPref, notificationSent, ownedCart, user, watch } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";
import type { NotificationChannel } from "./channel";
import { type DigestEntry, renderDigest } from "./digest";
import { matchEvents } from "./match";
import { signUnsubscribeToken } from "./unsubscribe";

/** Events this recent are (re)considered, so a failed send is retried on later runs. */
const RETRY_WINDOW_MS = 7 * 86_400_000;
/** D1 allows 100 bound parameters per statement. */
const IN_CHUNK = 90;
/** 4 columns per notification_sent row → 20 rows stays under the 100-parameter cap. */
const SENT_ROWS_PER_INSERT = 20;

/**
 * Sends each affected, verified, opted-in user one digest. Per-user failures
 * are logged and retried next run; notification_sent is written only after a
 * successful send, so nobody gets the same event twice.
 */
export async function sendDigests(
  db: Db,
  channel: NotificationChannel,
  opts: { appUrl: string; unsubscribeSecret: string; now: number },
): Promise<{ sent: number; failed: number }> {
  const cutoff = opts.now - RETRY_WINDOW_MS;
  const recent = and(gte(changeEvent.createdAt, cutoff), eq(changeEvent.kind, "new_revision"));

  const events = await db.select().from(changeEvent).where(recent);
  if (!events.length) return { sent: 0, failed: 0 };

  const eventJoin = (t: typeof ownedCart | typeof watch) => and(eq(changeEvent.gameId, t.gameId), eq(changeEvent.region, t.region));
  const owned = await db.selectDistinct({
    id: ownedCart.id, userId: ownedCart.userId, gameId: ownedCart.gameId, region: ownedCart.region,
    revisionNumber: ownedCart.revisionNumber, isKeyCard: ownedCart.isKeyCard, createdAt: ownedCart.createdAt,
  }).from(ownedCart).innerJoin(changeEvent, eventJoin(ownedCart)).where(recent);
  const watches = await db.selectDistinct({
    id: watch.id, userId: watch.userId, gameId: watch.gameId, region: watch.region,
    completeOnly: watch.completeOnly, createdAt: watch.createdAt,
  }).from(watch).innerJoin(changeEvent, eventJoin(watch)).where(recent);
  const sent = await db
    .select({ userId: notificationSent.userId, eventId: notificationSent.changeEventId })
    .from(notificationSent)
    .innerJoin(changeEvent, eq(changeEvent.id, notificationSent.changeEventId))
    .where(and(recent, eq(notificationSent.channel, channel.name)));

  const byUser = matchEvents(events, owned, watches, new Set(sent.map((s) => `${s.userId}:${s.eventId}`)));
  if (!byUser.size) return { sent: 0, failed: 0 };

  const games = new Map(
    (await db.selectDistinct({ id: game.id, name: game.displayName, platform: game.platform })
      .from(game).innerJoin(changeEvent, eq(changeEvent.gameId, game.id)).where(recent))
      .map((g) => [g.id, g]),
  );

  const userIds = [...byUser.keys()];
  const recipients = [];
  for (let i = 0; i < userIds.length; i += IN_CHUNK) {
    recipients.push(
      ...(await db
        .select({ id: user.id, name: user.name, email: user.email, verified: user.emailVerified, enabled: notificationPref.emailEnabled })
        .from(user)
        .leftJoin(notificationPref, eq(notificationPref.userId, user.id))
        .where(inArray(user.id, userIds.slice(i, i + IN_CHUNK)))),
    );
  }

  let ok = 0;
  let failed = 0;
  for (const r of recipients) {
    if (!r.verified || r.enabled === false) continue;
    const items: DigestEntry[] = byUser.get(r.id)!.map((it) => {
      const g = games.get(it.gameId)!;
      return { ...it, gameName: g.name, platform: g.platform };
    });
    const token = await signUnsubscribeToken(r.id, opts.unsubscribeSecret);
    const unsubscribeUrl = `${opts.appUrl}/api/unsubscribe?token=${encodeURIComponent(token)}`;
    try {
      await channel.send({ email: r.email, name: r.name }, { ...renderDigest({ items, appUrl: opts.appUrl, unsubscribeUrl }), unsubscribeUrl });
    } catch (e) {
      failed++;
      console.error(JSON.stringify({ event: "digest.send_failed", userId: r.id, error: String(e) }));
      continue;
    }
    const rows = items.map((it) => ({ userId: r.id, changeEventId: it.eventId, channel: channel.name, sentAt: opts.now }));
    for (let i = 0; i < rows.length; i += SENT_ROWS_PER_INSERT) {
      await db.insert(notificationSent).values(rows.slice(i, i + SENT_ROWS_PER_INSERT));
    }
    ok++;
  }
  return { sent: ok, failed };
}
