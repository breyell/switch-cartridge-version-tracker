import Link from "next/link";
import { notFound } from "next/navigation";
import { RegionTile } from "@/components/RegionTile";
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
  const synced = await lastSync(db);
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

      {/* Own / watch controls are added here in Task 11. */}

      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {g.regions.map((r) => <RegionTile key={r.region} region={r.region} rows={r.rows} platform={g.platform} />)}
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
