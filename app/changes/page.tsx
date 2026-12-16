import Link from "next/link";
import { BoxThumb } from "@/components/BoxThumb";
import { ArrowRightIcon, CheckIcon, UpIcon } from "@/components/StatusIcons";
import { WatchRow } from "@/components/WatchRow";
import { getSession } from "@/lib/auth/session";
import { getCollection, getWatchlist } from "@/lib/collection/collection";
import { versionHref } from "@/lib/collection/links";
import { enrichChangeEvents, lastSync, recentChanges } from "@/lib/collection/queries";
import { getDb } from "@/lib/db/client";
import { emailEnabled } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { imageKeysFor } from "@/lib/images/queries";
import { formatRevision, formatSoftwareVersion, PLATFORM_LABEL } from "@/lib/sheet/format";

export const metadata = { title: "Recent changes" };

export default async function Changes() {
  const db = getDb();
  const [rawChanges, synced, session] = await Promise.all([recentChanges(db, 200), lastSync(db), getSession()]);
  const [changes, owned, watches] = await Promise.all([
    enrichChangeEvents(db, rawChanges),
    session ? getCollection(db, session.user.id) : Promise.resolve([]),
    session ? getWatchlist(db, session.user.id) : Promise.resolve([]),
  ]);

  const watchImages = watches.length ? await imageKeysFor(db, [...new Set(watches.map((w) => w.gameId))]) : new Map();

  // Map owned revisions by game+region so changes affecting a user's cart show the exact Rev delta.
  const ownedByKey = new Map<string, number>();
  for (const c of owned) {
    if (c.revisionNumber === null || c.isKeyCard) continue;
    const key = `${c.gameId}|${c.region}`;
    const prev = ownedByKey.get(key);
    if (prev === undefined || c.revisionNumber < prev) ownedByKey.set(key, c.revisionNumber);
  }

  // Group events by formatted UTC date so each day sits under one timeline dot.
  const groups: { dateLabel: string; iso: string; items: typeof changes }[] = [];
  for (const c of changes) {
    const dateLabel = formatDate(c.createdAt);
    const last = groups[groups.length - 1];
    if (last && last.dateLabel === dateLabel) {
      last.items.push(c);
    } else {
      groups.push({ dateLabel, iso: new Date(c.createdAt).toISOString(), items: [c] });
    }
  }

  // Ensure every shared-element box transition name is unique on this page.
  const seenBoxIds = new Set<number>();
  const claimBoxTransition = (gameId: number) => {
    if (seenBoxIds.has(gameId)) return undefined;
    seenBoxIds.add(gameId);
    return `game-box-${gameId}`;
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10">
      <div>
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.036em] sm:text-4xl">Recent changes</h1>
        <p className="mt-1.5 text-muted">
          New revisions and regions spotted in the sheet. Checked once a day
          {synced ? `, last on ${formatDate(synced.finishedAt)}` : ""}.
        </p>
      </div>

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1fr_320px]">
        {/* Left column: vertical timeline feed */}
        <section aria-label="Updates timeline">
          {groups.length === 0 ? (
            <div className="panel p-6 text-muted">
              No changes recorded yet. The first daily check records what’s already on the sheet.
            </div>
          ) : (
            <div className="ml-2 border-l-2 border-line pl-6">
              {groups.map((group) => (
                <div key={group.dateLabel} className="mb-7 last:mb-0">
                  <time
                    dateTime={group.iso}
                    className="timeline-date mb-3 block text-[0.92rem] font-bold text-muted"
                  >
                    {group.dateLabel}
                  </time>
                  <div className="grid gap-3.5">
                    {group.items.map((c) => {
                      const ownedRev = ownedByKey.get(`${c.gameId}|${c.region}`);
                      const showDelta =
                        ownedRev !== undefined && c.revisionNumber !== null && c.revisionNumber > ownedRev;
                      const formattedRev =
                        c.revisionNumber !== null ? formatRevision(c.revisionNumber, c.platform) : null;
                      const version = formatSoftwareVersion(c.versionOnCart);

                      return (
                        <Link
                          key={c.id}
                          href={versionHref(c.gameId)}
                          className="panel group flex items-center gap-4 p-4 no-underline transition hover:outline-2 hover:outline-action"
                        >
                          <BoxThumb
                            boxImage={c.boxImage}
                            platform={c.platform}
                            title={c.gameName}
                            className="w-14 shrink-0 sm:w-[76px]"
                            transitionName={claimBoxTransition(c.gameId)}
                          />
                          <span className="min-w-0 flex-1">
                            <b className="block font-display text-[1.12rem] font-extrabold leading-tight tracking-[-0.02em] text-ink group-hover:text-action-text sm:text-[1.2rem]">
                              {c.gameName}
                            </b>
                            <span className="mt-1 block text-[0.86rem] text-muted">
                              {PLATFORM_LABEL[c.platform]} · {c.region}
                            </span>

                            <span className="code mt-2.5 flex flex-wrap items-center gap-1.5 text-[1.02rem] font-bold text-ink">
                              {showDelta && formattedRev ? (
                                <>
                                  <span>Rev {formatRevision(ownedRev, c.platform)}</span>
                                  <ArrowRightIcon className="size-4 text-muted" />
                                  <span className="text-action-text">{formattedRev}</span>
                                </>
                              ) : (
                                <span>{formattedRev ? `Rev ${formattedRev}` : "Revision not recorded"}</span>
                              )}
                            </span>

                            <span
                              className={`mt-1.5 inline-flex items-center gap-1.5 text-[0.86rem] font-semibold ${
                                c.completeOnCart ? "text-complete" : "text-newer"
                              }`}
                            >
                              {c.completeOnCart ? (
                                <CheckIcon className="size-4 shrink-0" />
                              ) : (
                                <UpIcon className="size-4 shrink-0" />
                              )}
                              {/* One line says what happened; the revision line above says which print. */}
                              <span>
                                {c.kind === "new_revision" ? "New revision" : "New region"}
                                {c.completeOnCart
                                  ? " · complete on cart"
                                  : c.downloadSize
                                    ? ` · ${c.downloadSize} download`
                                    : ""}
                                {version ? ` · ${version}` : ""}
                              </span>
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right column: Watchlist panel */}
        <aside className="panel overflow-hidden">
          <div className="px-4 pt-4 pb-2">
            <h2 className="font-display text-lg font-extrabold tracking-[-0.025em]">Watchlist</h2>
          </div>

          {!session ? (
            <div className="px-4 pt-1 pb-5 text-sm text-muted">
              <p>
                {emailEnabled()
                  ? "Sign in to keep a watchlist here and get an email when a newer print appears."
                  : "Sign in to keep a watchlist of games and see their new prints here."}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Link href="/signup" className="btn rounded-full px-4 py-1.5 text-sm">
                  Sign up
                </Link>
                <Link href="/login" className="font-semibold text-action-text no-underline hover:underline">
                  Log in
                </Link>
              </div>
            </div>
          ) : watches.length === 0 ? (
            <div className="px-4 pt-1 pb-5 text-sm text-muted">
              <p>Nothing watched yet. Open any game and choose “Watch” to track new prints here.</p>
              <p className="mt-3">
                <Link href="/games" className="font-semibold text-action-text no-underline hover:underline">
                  Browse games →
                </Link>
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {watches.map((w) => (
                <WatchRow
                  key={w.id}
                  w={w}
                  boxImage={watchImages.get(w.gameId)?.box ?? null}
                  transitionName={claimBoxTransition(w.gameId)}
                />
              ))}
            </ul>
          )}
        </aside>
      </div>
    </main>
  );
}
