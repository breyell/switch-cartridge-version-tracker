import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/Badges";
import { OwnCartForm } from "@/components/OwnCartForm";
import { RegionTile } from "@/components/RegionTile";
import { WatchControls } from "@/components/WatchControls";
import { getSession } from "@/lib/auth/session";
import { getCollection, getWatchlist } from "@/lib/collection/collection";
import { revisionOptions } from "@/lib/collection/options";
import { getGame, lastSync } from "@/lib/collection/queries";
import { getDb } from "@/lib/db/client";
import { formatDate } from "@/lib/format";
import { PLATFORM_LABEL, formatRevision } from "@/lib/sheet/format";

type Props = { params: Promise<{ id: string }> };

async function load(id: string) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? getGame(getDb(), n) : null;
}

export async function generateMetadata({ params }: Props) {
  const g = await load((await params).id);
  return { title: g ? g.displayName : "Game not found" };
}

export default async function GamePage({ params }: Props) {
  const db = getDb();
  const g = await load((await params).id);
  if (!g) notFound();
  const [synced, session] = await Promise.all([lastSync(db), getSession()]);
  const [owned, watches] = session
    ? await Promise.all([getCollection(db, session.user.id), getWatchlist(db, session.user.id)])
    : [[], []];
  const mine = owned.filter((c) => c.gameId === g.id);
  const watching = watches.filter((w) => w.gameId === g.id);
  const regionCodes = g.regions.map((r) => r.region).filter((r) => r !== "Unknown");
  const drm = g.notes.some((n) => n.kind === "drm");
  const compat = g.notes.find((n) => n.kind === "sw2_compat");

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <p className="text-sm text-muted">
        <Link href="/games" className="underline">Browse</Link> / {PLATFORM_LABEL[g.platform]}, {g.party === "first" ? "Nintendo" : "third party / indie"}
      </p>
      <h1 className="mt-2 max-w-4xl text-3xl font-bold sm:text-4xl">{g.displayName}</h1>

      {g.missingSince && (
        <p role="status" className="mt-4 rounded-lg bg-newer-bg px-4 py-3">
          This game disappeared from the sheet on {formatDate(g.missingSince)}. It may have been renamed.
        </p>
      )}

      {session ? (
        <section className="mt-8 grid gap-8 rounded-xl border border-line bg-surface p-5 lg:grid-cols-2">
          <div>
            <h2 className="text-lg font-bold">I own this</h2>
            {mine.length > 0 && (
              <ul className="mt-2 grid gap-1">
                {mine.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-2">
                    <span className="code">{c.region} {c.revisionNumber === null ? "" : `Rev ${formatRevision(c.revisionNumber, g.platform)}`}</span>
                    <StatusBadge status={c.status} />
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3">
              <OwnCartForm gameId={g.id} regions={regionCodes.map((region) => ({ region, options: revisionOptions(g, region) }))} />
            </div>
          </div>
          <div>
            <h2 className="text-lg font-bold">Watch for new revisions</h2>
            <p className="text-sm text-muted">Don’t own it yet? Get an email when a new revision appears.</p>
            <div className="mt-3"><WatchControls gameId={g.id} regions={regionCodes} watches={watching} /></div>
          </div>
        </section>
      ) : (
        <p className="mt-6">
          <Link href="/signup" className="underline">Create an account</Link> to track which revision you own and get an email when a newer one appears.
        </p>
      )}

      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {g.regions.map((r) => <RegionTile key={r.region} gameId={g.id} region={r.region} rows={r.rows} platform={g.platform} />)}
      </div>

      {(drm || compat) && (
        <section className="mt-10 max-w-3xl">
          <h2 className="text-xl font-bold">Good to know</h2>
          {drm && <p className="mt-2">This game needs a Nintendo Account connection to launch (DRM), even from the cartridge.</p>}
          {compat && (
            <dl className="mt-3 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1">
              <dt className="col-span-2 font-semibold">Played on a Switch 2</dt>
              {Object.entries(compat.data).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      )}

      {g.past.length > 0 && (
        <section className="mt-10 max-w-3xl">
          <h2 className="text-xl font-bold">Earlier revisions</h2>
          <p className="text-sm text-muted">The sheet doesn’t record which regions these were printed for.</p>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {g.past.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-x-4 py-2">
                <span className="code font-semibold">{r.revisionNumber === null ? "Unknown" : `Rev ${formatRevision(r.revisionNumber, g.platform)}`}</span>
                {r.versionOnCart && <span className="code text-muted">v{r.versionOnCart}</span>}
                {r.comments && <span className="text-sm">{r.comments.replace(/\*\*/g, "")}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="mt-10 text-sm text-muted">
        {synced ? `Data last synced ${formatDate(synced.finishedAt)}.` : "Not synced yet."} Spotted something wrong? The sheet’s maintainers take corrections.
      </p>
    </main>
  );
}
