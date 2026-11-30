import { formatRevision } from "@/lib/sheet/format";
import type { Platform } from "@/lib/sheet/types";
import type { RevisionRow } from "@/lib/collection/queries";
import { regionName } from "@/lib/format";
import { CompleteBadge, DownloadBadge } from "./Badges";

/** One region's current revisions, drawn as a cartridge with the notched corner. */
export function RegionTile({ region, rows, platform }: { region: string; rows: RevisionRow[]; platform: Platform }) {
  return (
    <section className="cart border border-line p-5" aria-labelledby={`region-${region}`}>
      <h3 id={`region-${region}`} className="flex items-baseline justify-between gap-3">
        <span className="text-xl font-bold">{region}</span>
        <span className="text-sm text-muted">{regionName(region)}</span>
      </h3>
      <ul className="mt-3 grid gap-4">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-1.5">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <span className="code text-2xl font-extrabold">
                {r.revisionNumber === null ? "Key card" : `Rev ${formatRevision(r.revisionNumber, platform)}`}
                {r.revisionExtra && <span className="ml-1 text-base font-semibold text-muted">{r.revisionExtra}</span>}
              </span>
              {r.versionOnCart && r.versionOnCart !== "-" && <span className="code text-muted">v{r.versionOnCart} on cart</span>}
            </div>
            <div>{r.completeOnCart ? <CompleteBadge /> : r.revisionNumber !== null && <DownloadBadge size={r.downloadSize} />}</div>
            {r.comments && <p className="text-sm">{r.comments}</p>}
            <p className="code text-sm text-muted">
              {r.cartCode && r.cartCode !== "???" ? r.cartCode : "Cart code not recorded"}
              {r.lastCheckedRaw && <> — checked {r.lastCheckedRaw}</>}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
