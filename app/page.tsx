import Link from "next/link";
import { BoxThumb } from "@/components/BoxThumb";
import { GameSearch } from "@/components/GameSearch";
import { HeroLooseCarts } from "@/components/HeroLooseCarts";
import { RevisionGuideDialog } from "@/components/RevisionGuideDialog";
import { CheckIcon, ChevronRightIcon } from "@/components/StatusIcons";
import { getSession } from "@/lib/auth/session";
import { getCollection } from "@/lib/collection/collection";
import { getShowcaseCarts } from "@/lib/collection/finder";
import { versionHref } from "@/lib/collection/links";
import {
  type EnrichedChangeItem,
  enrichChangeEvents,
  recentChanges,
  recentChangesForUser,
} from "@/lib/collection/queries";
import { collectionSummary } from "@/lib/collection/status";
import { getDb } from "@/lib/db/client";
import { emailEnabled } from "@/lib/env";
import { formatRevision, formatSoftwareVersion, PLATFORM_LABEL } from "@/lib/sheet/format";

export default async function Home({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const [{ deleted }, session] = await Promise.all([searchParams, getSession()]);
  const db = getDb();
  const [rawChanges, showcaseCarts, carts, rawMyChanges] = await Promise.all([
    recentChanges(db, 6),
    getShowcaseCarts(db, 4),
    session ? getCollection(db, session.user.id) : Promise.resolve([]),
    session ? recentChangesForUser(db, session.user.id, 5) : Promise.resolve([]),
  ]);

  const [changes, myChanges] = await Promise.all([
    enrichChangeEvents(db, rawChanges),
    rawMyChanges.length ? enrichChangeEvents(db, rawMyChanges) : Promise.resolve([]),
  ]);

  const alerts = emailEnabled();

  return (
    <main className="w-full">
      {/* Switch Red Quick check stage */}
      <section className="relative isolate bg-bar text-bar-ink">
        <HeroLooseCarts carts={showcaseCarts} />

        <div className="relative z-10 mx-auto max-w-6xl px-4 pt-9 pb-11 text-center sm:pt-14 sm:pb-16 lg:pt-16 lg:pb-20">
          {deleted && (
            <p
              role="status"
              className="mx-auto mb-6 max-w-xl rounded-2xl bg-surface px-4 py-3 text-left text-sm font-medium text-ink shadow-sm"
            >
              Your account and its data have been deleted.
            </p>
          )}

          <h1 className="mx-auto max-w-[8em] font-display text-[clamp(2.3rem,5.8vw,3.9rem)] font-extrabold leading-[1.06] tracking-[-0.048em] text-balance sm:max-w-none">
            What’s on your cart?
          </h1>
          <p className="mx-auto mt-3 max-w-[30em] text-[0.98rem] leading-snug text-bar-ink/95 text-balance sm:mt-3.5 sm:text-lg">
            Find the latest revision of your Switch or Switch 2 game and compare it with your copy.
          </p>

          <div className="mx-auto mt-6 max-w-[34rem] sm:mt-7 lg:max-w-[38rem]">
            <GameSearch variant="hero" />
          </div>

          <RevisionGuideDialog />
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-11">
        {session && (
          <section className="panel mb-9 overflow-hidden sm:mb-11">
            <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6 sm:py-5">
              <div>
                <h2 className="font-display text-xl font-extrabold tracking-[-0.025em]">
                  {collectionSummary(carts)}
                </h2>
                <p className="mt-0.5 text-sm text-muted">
                  {carts.length > 0
                    ? "Track your cartridges and see when newer prints turn up."
                    : "Search for a game above to start tracking the revisions you own."}
                </p>
              </div>
              <Link href="/collection" className="btn shrink-0 rounded-full px-5 py-2 text-sm">
                Go to my carts
              </Link>
            </div>

            {myChanges.length > 0 && (
              <div className="border-t border-line">
                <h3 className="px-5 pt-3.5 pb-1 text-xs font-bold tracking-[0.04em] text-muted uppercase sm:px-6">
                  Recent changes to your games
                </h3>
                <QuickChangeList changes={myChanges} empty="" />
              </div>
            )}
          </section>
        )}

        <section aria-labelledby="recently-reported-heading">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="recently-reported-heading"
              className="font-display text-[1.45rem] font-extrabold tracking-[-0.032em] sm:text-[1.65rem]"
            >
              Recently reported
            </h2>
            <Link
              href="/changes"
              className="inline-flex items-center gap-0.5 text-[0.95rem] font-bold text-action-text no-underline hover:underline"
            >
              All changes
              <ChevronRightIcon className="size-4" />
            </Link>
          </div>

          <div className="panel mt-3.5 overflow-hidden">
            <QuickChangeList
              changes={changes}
              empty="Nothing new yet — the daily check will list new revisions here."
            />
          </div>
        </section>

        {!session && (
          <section className="panel mt-8 flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:mt-10 sm:px-6">
            <div className="max-w-xl">
              <h2 className="font-display text-lg font-extrabold tracking-[-0.025em]">
                {alerts ? "Get alerted when a newer print turns up" : "Know when a newer print turns up"}
              </h2>
              <p className="mt-1 text-sm text-muted sm:text-[0.95rem]">
                {alerts
                  ? "Record the revisions you own and get an email when a newer or complete-on-cart cartridge appears in your region."
                  : "Record the revisions you own and see at a glance when a newer or complete-on-cart cartridge appears in your region. Email alerts are coming soon."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/signup" className="btn rounded-full px-5 py-2 text-sm">
                Start tracking your carts
              </Link>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

function QuickChangeList({ changes, empty }: { changes: EnrichedChangeItem[]; empty: string }) {
  if (!changes.length) {
    return <p className="px-5 py-6 text-muted">{empty}</p>;
  }

  return (
    <ul className="divide-y divide-line">
      {changes.map((c) => {
        const version = formatSoftwareVersion(c.versionOnCart);
        return (
          <li key={c.id}>
            <Link
              href={versionHref(c.gameId)}
              className="group flex items-center gap-3.5 px-4 py-3.5 text-left leading-snug no-underline transition-colors hover:bg-action-soft sm:gap-4 sm:px-5"
            >
              <BoxThumb
                boxImage={c.boxImage}
                platform={c.platform}
                title={c.gameName}
                className="w-10 shrink-0"
              />
              <span className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <span className="min-w-0">
                  <strong className="line-clamp-2 text-[1rem] font-bold text-ink group-hover:text-action-text sm:line-clamp-1">
                    {c.gameName}
                  </strong>
                  <span className="mt-0.5 block truncate text-[0.86rem] text-muted">
                    {PLATFORM_LABEL[c.platform]} · {c.region}
                    {c.revisionNumber !== null && (
                      <>
                        {" · "}
                        <span className="code">Rev {formatRevision(c.revisionNumber, c.platform)}</span>
                      </>
                    )}
                    {version && (
                      <>
                        {" · "}
                        <span className="code">{version}</span>
                      </>
                    )}
                  </span>
                </span>
                {c.completeOnCart ? (
                  <span className="inline-flex w-fit shrink-0 items-center gap-1 rounded-lg bg-complete-bg px-2.5 py-1 text-[0.82rem] font-bold text-complete">
                    <CheckIcon className="size-3.5" />
                    Complete on cart
                  </span>
                ) : c.downloadSize ? (
                  <span className="inline-flex w-fit shrink-0 items-center rounded-lg border border-line px-2.5 py-1 text-[0.82rem] font-semibold text-muted">
                    {c.downloadSize} download
                  </span>
                ) : null}
              </span>
              <ChevronRightIcon className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-action-text" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
