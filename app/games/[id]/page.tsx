import Link from "next/link";
import { notFound } from "next/navigation";
import { BackToBrowse } from "@/components/BrowseReturn";
import { VersionSection } from "@/components/VersionSection";
import { getSession } from "@/lib/auth/session";
import { firstParam } from "@/lib/collection/browse-params";
import { getCollection, getWatchlist } from "@/lib/collection/collection";
import { getGroup, lastSync } from "@/lib/collection/queries";
import { getDb } from "@/lib/db/client";
import { emailEnabled } from "@/lib/env";
import { formatDate } from "@/lib/format";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ region?: string | string[] }> };

async function load(id: string) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? getGroup(getDb(), n) : null;
}

export async function generateMetadata({ params }: Pick<Props, "params">) {
  const g = await load((await params).id);
  return { title: g ? g.title : "Game not found" };
}

/**
 * Every version of a game — Switch, Switch 2 Edition, + DLC bundles — one section each. The
 * version in the URL leads (Browse links to the edition it showed), and `?region=` highlights the
 * region the visitor searched in.
 */
export default async function GamePage({ params, searchParams }: Props) {
  const db = getDb();
  const [{ id }, { region: regionRaw }] = await Promise.all([params, searchParams]);
  const regionParam = firstParam(regionRaw);
  const group = await load(id);
  if (!group) notFound();
  const [synced, session] = await Promise.all([lastSync(db), getSession()]);
  const [owned, watches] = session
    ? await Promise.all([getCollection(db, session.user.id), getWatchlist(db, session.user.id)])
    : [[], []];
  const region = regionParam && /^[A-Z]{2,5}$/.test(regionParam) ? regionParam : undefined;
  const activeId = group.versions.some((v) => v.id === Number(id)) ? Number(id) : group.versions[0].id;
  const versions = [...group.versions].sort((a, b) => Number(b.id === activeId) - Number(a.id === activeId));
  const alerts = emailEnabled();
  const regionQuery = region ? `?region=${region}` : "";

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-8">
      <BackToBrowse />
      <h1 className="mt-3 max-w-4xl font-display text-[clamp(1.75rem,4.6vw,2.6rem)] font-extrabold leading-[1.1] tracking-[-0.036em] text-balance">
        {group.title}
      </h1>
      {versions.length > 1 && (
        <nav aria-label="Editions" className="mt-4 max-w-full overflow-x-auto">
          <ul className="inline-flex items-center gap-0.5 rounded-full border border-line bg-surface p-[3px]">
            {group.versions.map((v) => {
              const active = v.id === activeId;
              return (
                <li key={v.id}>
                  <Link
                    href={`/games/${v.id}${regionQuery}`}
                    aria-current={active ? "page" : undefined}
                    className={`block rounded-full px-3 py-1.5 text-[0.82rem] font-bold sm:px-4 sm:text-[0.88rem] whitespace-nowrap no-underline transition-colors ${
                      active ? "bg-action text-action-ink" : "text-ink hover:bg-action-soft hover:text-action-text"
                    }`}
                  >
                    {v.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      {versions.map((v, i) => (
        <VersionSection
          key={v.id}
          first={i === 0}
          version={v}
          title={group.title}
          signedIn={Boolean(session)}
          owned={owned.filter((c) => c.gameId === v.id)}
          watching={watches.filter((w) => w.gameId === v.id)}
          region={region}
          alerts={alerts}
        />
      ))}

      {!session && (
        <section className="panel mt-8 flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-6">
          <p className="max-w-xl text-[0.95rem] text-muted">
            <strong className="block font-display text-lg font-extrabold tracking-[-0.025em] text-ink">Own this game?</strong>
            {alerts
              ? "Create an account to track which revision you own and get an email when a newer one appears."
              : "Create an account to track which revision you own and see when a newer one appears."}
          </p>
          <Link href="/signup" className="btn rounded-full px-5 py-2 text-sm">
            Start tracking your carts
          </Link>
        </section>
      )}

      <p className="mt-8 text-sm text-muted">
        {synced ? `Data last synced ${formatDate(synced.finishedAt)}.` : "Not synced yet."} Spotted something wrong? The sheet’s maintainers take corrections.
      </p>
    </main>
  );
}
