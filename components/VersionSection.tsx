import Link from "next/link";
import { StatusBadge } from "@/components/Badges";
import { OwnCartForm } from "@/components/OwnCartForm";
import { RegionTile } from "@/components/RegionTile";
import { VersionArt } from "@/components/VersionArt";
import { WatchControls } from "@/components/WatchControls";
import type { OwnedCartView, WatchView } from "@/lib/collection/collection";
import { revisionOptions } from "@/lib/collection/options";
import type { GameDetail } from "@/lib/collection/queries";
import type { VersionImages } from "@/lib/images/queries";
import { formatDate } from "@/lib/format";
import { formatRevision } from "@/lib/sheet/format";

type Props = {
  version: GameDetail & { label: string; images: VersionImages };
  /** The group's title; the sheet's full name is shown when it differs. */
  title: string;
  signedIn: boolean;
  owned: OwnedCartView[];
  watching: WatchView[];
  /** The page's first section: its images load eagerly. */
  first?: boolean;
};

/** One version of a game (e.g. the Switch 2 Edition): its own regions, controls, notes and earlier revisions. */
export function VersionSection({ version: g, title, signedIn, owned, watching, first = false }: Props) {
  const headingId = `version-${g.id}`;
  const regionCodes = g.regions.map((r) => r.region).filter((r) => r !== "Unknown");
  const drm = g.notes.some((n) => n.kind === "drm");
  const compat = g.notes.find((n) => n.kind === "sw2_compat");
  // A version that left the sheet has no regions to add or watch; its carts are re-linked from My carts.
  const listed = g.missingSince === null;
  const currentRows = g.regions.flatMap((r) => r.rows);
  const keyCardOnly = currentRows.length > 0 && currentRows.every((r) => r.isKeyCard);

  return (
    <section id={headingId} aria-labelledby={`${headingId}-h`} className="mt-10 scroll-mt-6 border-t-2 border-ink pt-6 first-of-type:mt-6">
      <h2 id={`${headingId}-h`} className="text-2xl font-bold">{g.label}</h2>
      <p className="mt-1 text-sm text-muted">
        {g.displayName !== title && <><span className="text-ink">{g.displayName}</span> · </>}
        {g.party === "first" ? "Nintendo" : "Third party / indie"}
      </p>

      <VersionArt title={g.displayName} label={g.label} platform={g.platform} images={g.images} keyCardOnly={keyCardOnly} eager={first} />

      {g.missingSince && (
        <p role="status" className="mt-4 rounded-lg bg-newer-bg px-4 py-3">
          This version disappeared from the sheet on {formatDate(g.missingSince)}. It may have been renamed.
        </p>
      )}

      {signedIn && (listed || owned.length > 0) && (
        <div className="mt-5 grid gap-8 rounded-xl border border-line bg-surface p-5 lg:grid-cols-2">
          <div>
            <h3 className="text-lg font-bold">I own this</h3>
            {owned.length > 0 && (
              <ul className="mt-2 grid gap-1">
                {owned.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-2">
                    <span className="code">
                      {c.region} {c.isKeyCard ? "Key card" : c.revisionNumber === null ? "" : `Rev ${formatRevision(c.revisionNumber, g.platform)}`}
                    </span>
                    <StatusBadge status={c.status} />
                  </li>
                ))}
              </ul>
            )}
            {listed ? (
              <div className="mt-3">
                <OwnCartForm gameId={g.id} regions={regionCodes.map((region) => ({ region, options: revisionOptions(g, region) }))} />
              </div>
            ) : (
              <p className="mt-3 text-sm">Re-link these carts to the game’s new name from <Link href="/collection" className="underline">My carts</Link>.</p>
            )}
          </div>
          {listed && (
            <div>
              <h3 className="text-lg font-bold">Watch for new revisions</h3>
              <p className="text-sm text-muted">Don’t own it yet? Get an email when a new revision appears.</p>
              <div className="mt-3"><WatchControls gameId={g.id} regions={regionCodes} watches={watching} /></div>
            </div>
          )}
        </div>
      )}

      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {g.regions.map((r) => <RegionTile key={r.region} gameId={g.id} region={r.region} rows={r.rows} platform={g.platform} />)}
      </div>

      {(drm || compat) && (
        <div className="mt-8 max-w-3xl">
          <h3 className="text-xl font-bold">Good to know</h3>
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
        </div>
      )}

      {g.past.length > 0 && (
        <div className="mt-8 max-w-3xl">
          <h3 className="text-xl font-bold">Earlier revisions</h3>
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
        </div>
      )}

    </section>
  );
}
