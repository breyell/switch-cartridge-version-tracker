import { and, eq, gte, inArray } from "drizzle-orm";
import { cartRevision, changeEvent, game, notificationPref, notificationSent, ownedCart, user, watch } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";
import { cleanDownloadSize, cleanVersionOnCart } from "@/lib/sheet/format";
import type { NotificationChannel } from "./channel";
import { type DigestEntry, renderDigest } from "./digest";
import { matchEvents } from "./match";
import { signUnsubscribeToken } from "./unsubscribe";

/** Events this recent are (re)considered, so a failed send is retried on later runs. */
const RETRY_WINDOW_MS = 7 * 86_400_000;
/** D1 allows 100 bound parameters per statement. */
const IN_CHUNK = 90;
/**
 * Each recipient costs one D1 query (its sent-record insert). Capping recipients
 * keeps a run well inside the ~1000-queries-per-invocation limit; the rest are
 * picked up next run (events stay eligible for 7 days).
 */
const DEFAULT_MAX_RECIPIENTS = 500;

/**
 * Sends each affected, verified, opted-in user one digest. Per-user failures
 * are logged and retried next run; notification_sent is written only after a
 * successful send, so nobody gets the same event twice.
 */
export async function sendDigests(
  db: Db,
  channel: NotificationChannel,
  opts: { appUrl: string; unsubscribeSecret: string; now: number; maxRecipients?: number },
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

  const revDetails = new Map<string, { versionOnCart: string; downloadSize: string }>();
  const revRows = await db
    .selectDistinct({
      gameId: cartRevision.gameId,
      region: cartRevision.region,
      revisionNumber: cartRevision.revisionNumber,
      versionOnCart: cartRevision.versionOnCart,
      downloadSize: cartRevision.downloadSize,
      completeOnCart: cartRevision.completeOnCart,
    })
    .from(cartRevision)
    .innerJoin(
      changeEvent,
      and(
        eq(changeEvent.gameId, cartRevision.gameId),
        eq(changeEvent.region, cartRevision.region),
        eq(changeEvent.revisionNumber, cartRevision.revisionNumber),
      ),
    )
    .where(and(recent, eq(cartRevision.isCurrent, true)));
  for (const row of revRows) {
    if (!row.region || row.revisionNumber === null) continue;
    const key = `${row.gameId}|${row.region}|${row.revisionNumber}`;
    if (!revDetails.has(key)) {
      revDetails.set(key, {
        versionOnCart: cleanVersionOnCart(row.versionOnCart),
        downloadSize: row.completeOnCart ? "" : cleanDownloadSize(row.downloadSize),
      });
    }
  }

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
  const eligible = recipients
    .filter((r) => r.verified && r.enabled !== false)
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(0, opts.maxRecipients ?? DEFAULT_MAX_RECIPIENTS);
  for (const r of eligible) {
    const items: DigestEntry[] = byUser.get(r.id)!.map((it) => {
      const g = games.get(it.gameId)!;
      const detail = revDetails.get(`${it.gameId}|${it.region}|${it.revisionNumber}`);
      return {
        ...it,
        gameName: g.name,
        platform: g.platform,
        versionOnCart: detail?.versionOnCart,
        downloadSize: detail?.downloadSize,
      };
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
    ok++;
    // The email is out; failing to record it must not stop the run for everyone else.
    try {
      await db.$client
        .prepare(
          `INSERT OR IGNORE INTO notification_sent (user_id, change_event_id, channel, sent_at)
           SELECT ?1, value, ?2, ?3 FROM json_each(?4)`,
        )
        .bind(r.id, channel.name, opts.now, JSON.stringify(items.map((it) => it.eventId)))
        .run();
    } catch (e) {
      console.error(JSON.stringify({ event: "digest.record_failed", userId: r.id, error: String(e) }));
    }
  }
  return { sent: ok, failed };
}
