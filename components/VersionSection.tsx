import Link from "next/link";
import { CompleteBadge, DownloadBadge, KeyCardBadge, StatusBadge } from "@/components/Badges";
import { OwnCartForm } from "@/components/OwnCartForm";
import { RegionTable } from "@/components/RegionTable";
import { VersionArt } from "@/components/VersionArt";
import { WatchControls } from "@/components/WatchControls";
import type { OwnedCartView, WatchView } from "@/lib/collection/collection";
import { revisionOptions } from "@/lib/collection/options";
import type { GameDetail, RevisionRow } from "@/lib/collection/queries";
import type { VersionImages } from "@/lib/images/queries";
import { preferredRegion } from "@/lib/collection/finder";
import { formatDate, regionName } from "@/lib/format";
import { cleanDownloadSize, formatRevision, formatSoftwareVersion } from "@/lib/sheet/format";

type Props = {
  version: GameDetail & { label: string; images: VersionImages };
  /** The group's title; the sheet's full name is shown when it differs. */
  title: string;
  signedIn: boolean;
  owned: OwnedCartView[];
  watching: WatchView[];
  /** The page's first section: its images load eagerly. */
  first?: boolean;
  /** The region the visitor came looking for; the summary and table lead with it. */
  region?: string;
  /** Whether alert emails go out; the watch copy says "coming soon" when they don't. */
  alerts: boolean;
};

/** One version of a game (e.g. the Switch 2 Edition): its own regions, controls, notes and earlier revisions. */
export function VersionSection({ version: g, title, signedIn, owned, watching, first = false, region, alerts }: Props) {
  const headingId = `version-${g.id}`;
  const regionCodes = g.regions.map((r) => r.region).filter((r) => r !== "Unknown");
  const drm = g.notes.some((n) => n.kind === "drm");
  const compat = g.notes.find((n) => n.kind === "sw2_compat");
  // A version that left the sheet has no regions to add or watch; its carts are re-linked from My carts.
  const listed = g.missingSince === null;
  const shownRegion = region && regionCodes.includes(region) ? region : preferredRegion(regionCodes);
  const latest = g.regions.find((r) => r.region === shownRegion)?.rows[0];

  return (
    <section id={headingId} aria-labelledby={`${headingId}-h`} className="panel mt-6 scroll-mt-6 p-4 sm:mt-8 sm:p-6">
      <div className="flex items-start gap-4 sm:gap-6">
        <VersionArt gameId={g.id} title={g.displayName} label={g.label} platform={g.platform} images={g.images} eager={first} />
        <div className="min-w-0 flex-1">
          <h2 id={`${headingId}-h`} className="font-display text-[1.3rem] font-extrabold leading-tight tracking-[-0.03em] sm:text-2xl">
            {g.label}
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {g.displayName !== title && <><span className="text-ink">{g.displayName}</span> · </>}
            {g.party === "first" ? "Nintendo" : "Third party / indie"}
          </p>
          {latest && <LatestSummary row={latest} region={shownRegion} platform={g.platform} />}
        </div>
      </div>

      {g.missingSince && (
        <p role="status" className="mt-4 rounded-lg bg-newer-bg px-4 py-3">
          This version disappeared from the sheet on {formatDate(g.missingSince)}. It may have been renamed.
        </p>
      )}

      {g.regions.length > 0 && (
        <RegionTable
          regions={g.regions}
          platform={g.platform}
          caption={`${g.label}: current revisions by region`}
          highlight={region && regionCodes.includes(region) ? region : undefined}
        />
      )}

      {signedIn && (listed || owned.length > 0) && (
        <div className="mt-6 grid gap-8 rounded-xl bg-paper p-4 sm:p-5 lg:grid-cols-2">
          <div>
            <h3 className="font-display text-lg font-extrabold tracking-[-0.02em]">I own this</h3>
            {owned.length > 0 && (
              <ul className="mt-2 grid gap-1">
                {owned.map((c) => {
                  const row = matchOwnedRow(g, c);
                  const version = row ? formatSoftwareVersion(row.versionOnCart) : null;
                  const size = row && row.isCurrent && !row.completeOnCart ? cleanDownloadSize(row.downloadSize) : "";
                  const complete = Boolean(row && row.isCurrent && row.completeOnCart && !row.isKeyCard);
                  return (
                    <li key={c.id} className="flex flex-wrap items-center gap-2">
                      <span className="code">
                        {c.region} {c.isKeyCard ? "Key card" : c.revisionNumber === null ? "" : `Rev ${formatRevision(c.revisionNumber, g.platform)}`}
                      </span>
                      {version && <span className="code text-sm text-muted">{version}</span>}
                      {complete ? (
                        <span className="text-xs font-semibold text-complete">Complete on cart</span>
                      ) : size ? (
                        <span className="text-xs text-muted">{size} download</span>
                      ) : null}
                      <StatusBadge status={c.status} />
                    </li>
                  );
                })}
              </ul>
            )}
            {listed ? (
              <div className="mt-3">
                {/* Keyed by region: moving to another ?region= on the same page resets the choice to it. */}
                <OwnCartForm
                  key={shownRegion}
                  gameId={g.id}
                  defaultRegion={shownRegion}
                  regions={regionCodes.map((region) => ({ region, options: revisionOptions(g, region) }))}
                />
              </div>
            ) : (
              <p className="mt-3 text-sm">Re-link these carts to the game’s new name from <Link href="/collection" className="font-semibold text-action-text no-underline hover:underline">My carts</Link>.</p>
            )}
          </div>
          {listed && (
            <div>
              <h3 className="font-display text-lg font-extrabold tracking-[-0.02em]">Watch for new revisions</h3>
              <p className="text-sm text-muted">
                {alerts
                  ? "Don’t own it yet? Get an email when a new revision appears."
                  : "Don’t own it yet? New revisions will show on your Recent changes watchlist. Email alerts are coming soon."}
              </p>
              <div className="mt-3"><WatchControls key={shownRegion} gameId={g.id} defaultRegion={shownRegion} regions={regionCodes} watches={watching} /></div>
            </div>
          )}
        </div>
      )}


      {(drm || compat) && (
        <div className="mt-8 max-w-3xl">
          <h3 className="font-display text-xl font-extrabold tracking-[-0.025em]">Good to know</h3>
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
          <h3 className="font-display text-xl font-extrabold tracking-[-0.025em]">Earlier revisions</h3>
          <p className="text-sm text-muted">The sheet doesn’t record which regions these were printed for.</p>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {g.past.map((r) => {
              const version = formatSoftwareVersion(r.versionOnCart);
              return (
                <li key={r.id} className="flex flex-wrap gap-x-4 py-2">
                  <span className="code font-semibold">{r.revisionNumber === null ? "Unknown" : `Rev ${formatRevision(r.revisionNumber, g.platform)}`}</span>
                  {version && <span className="code text-muted">{version}</span>}
                  {r.comments && <span className="text-sm">{r.comments.replace(/\*\*/g, "")}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

    </section>
  );
}

function matchOwnedRow(g: GameDetail, c: OwnedCartView): RevisionRow | undefined {
  const regionRows = g.regions.find((r) => r.region === c.region)?.rows ?? [];
  if (c.isKeyCard) return regionRows.find((r) => r.isKeyCard);
  if (c.revisionNumber === null) return undefined;
  return (
    regionRows.find((r) => !r.isKeyCard && r.revisionNumber === c.revisionNumber && r.revisionExtra === c.revisionExtra) ??
    regionRows.find((r) => !r.isKeyCard && r.revisionNumber === c.revisionNumber) ??
    g.past.find((r) => r.revisionNumber === c.revisionNumber && r.revisionExtra === c.revisionExtra) ??
    g.past.find((r) => r.revisionNumber === c.revisionNumber)
  );
}

/** The answer most visitors came for: the newest print in their region, beside the artwork. */
function LatestSummary({ row, region, platform }: { row: RevisionRow; region: string; platform: GameDetail["platform"] }) {
  const code = row.cartCode && row.cartCode !== "???" ? row.cartCode : null;
  const version = formatSoftwareVersion(row.versionOnCart);
  return (
    <div className="mt-3 sm:mt-4">
      <p className="text-xs font-bold tracking-[0.04em] text-muted uppercase">
        Latest in {region} <span className="sr-only">({regionName(region)})</span>
      </p>
      <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <span className="code font-display text-[1.6rem] font-extrabold leading-tight tracking-[-0.02em] sm:text-[2rem]">
          {row.isKeyCard ? "Key card" : row.revisionNumber === null ? "Rev ?" : `Rev ${formatRevision(row.revisionNumber, platform)}`}
          {!row.isKeyCard && row.revisionExtra && <span className="ml-1.5 text-base font-semibold text-muted sm:text-lg">{row.revisionExtra}</span>}
        </span>
        {version && <span className="code text-base font-semibold text-muted sm:text-lg">{version}</span>}
      </p>
      <div className="mt-1.5">
        {row.isKeyCard ? <KeyCardBadge size={row.downloadSize} /> : row.completeOnCart ? <CompleteBadge /> : <DownloadBadge size={row.downloadSize} />}
      </div>
      {code && <p className="code mt-1.5 text-sm break-all text-muted">{code}</p>}
    </div>
  );
}
