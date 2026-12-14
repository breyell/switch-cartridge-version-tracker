import { formatRevision } from "@/lib/sheet/format";
import type { Platform } from "@/lib/sheet/types";
import type { RevisionRow } from "@/lib/collection/queries";
import { regionName } from "@/lib/format";
import { CompleteBadge, DownloadBadge, KeyCardBadge } from "./Badges";

type Region = { region: string; rows: RevisionRow[] };

const cell = "px-2.5 py-3 align-top sm:px-3";

function revisionLabel(r: RevisionRow, platform: Platform) {
  if (r.isKeyCard) {
    return (
      <>
        <span className="font-extrabold">Key card</span>
        {r.revisionNumber !== null && <span className="code ml-1.5 text-sm font-semibold text-muted">Rev {formatRevision(r.revisionNumber, platform)}</span>}
      </>
    );
  }
  return (
    <span className="code font-extrabold">
      {r.revisionNumber === null ? "Rev ?" : `Rev ${formatRevision(r.revisionNumber, platform)}`}
      {r.revisionExtra && <span className="ml-1 text-sm font-semibold text-muted">{r.revisionExtra}</span>}
    </span>
  );
}

/** The sheet's own "Game-key card" comment repeats the badge, so it is dropped. */
function note(r: RevisionRow) {
  return r.comments && !(r.isKeyCard && /^game[\s-]key card\.?$/i.test(r.comments)) ? r.comments : null;
}

/** Every region's current revisions in one table: a row per revision, the region cell spanning its rows. */
export function RegionTable({ regions, platform, caption }: { regions: Region[]; platform: Platform; caption: string }) {
  return (
    <div className="panel mt-6 overflow-x-auto">
      <table className="w-full border-collapse text-left text-[0.94rem]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="bg-action-soft text-[0.88rem] font-semibold text-muted">
            <th scope="col" className="px-2.5 py-3 pl-4 sm:px-3 sm:pl-5">Region</th>
            <th scope="col" className="px-2.5 py-3 sm:px-3">Revision</th>
            <th scope="col" className="hidden px-2.5 py-3 sm:table-cell sm:px-3">On cart</th>
            <th scope="col" className="px-2.5 py-3 sm:px-3">Contents</th>
            <th scope="col" className="hidden px-2.5 py-3 md:table-cell md:px-3">Cart code</th>
            <th scope="col" className="hidden px-2.5 py-3 pr-4 lg:table-cell lg:px-3 lg:pr-5">Notes</th>
          </tr>
        </thead>
        {regions.map(({ region, rows }) => (
          <tbody key={region} className="border-t border-line">
            {rows.map((r, i) => {
              const n = note(r);
              const version = r.versionOnCart && !["-", "N/A"].includes(r.versionOnCart) ? r.versionOnCart : null;
              const code = r.cartCode && r.cartCode !== "???" ? r.cartCode : null;
              return (
                <tr key={r.id} className={i > 0 ? "border-t border-dashed border-line" : undefined}>
                  {i === 0 && (
                    <th scope="rowgroup" rowSpan={rows.length} className={`${cell} pl-4 font-normal sm:pl-5`}>
                      <span className="block text-lg font-bold leading-tight">{region}</span>
                      <span className="block text-[0.84rem] text-muted">{regionName(region)}</span>
                    </th>
                  )}
                  <td className={cell}>
                    {revisionLabel(r, platform)}
                    {version && <span className="code block text-[0.84rem] text-muted sm:hidden">v{version} on cart</span>}
                    {n && <span className="mt-1 block text-sm lg:hidden">{n}</span>}
                    <span className="code mt-0.5 block text-xs text-muted md:hidden">
                      {code ?? "Cart code not recorded"}
                      {r.lastCheckedRaw && <> · checked {r.lastCheckedRaw}</>}
                    </span>
                  </td>
                  <td className={`${cell} hidden sm:table-cell`}>
                    {version ? <span className="code">v{version}</span> : <span className="text-muted">—</span>}
                  </td>
                  <td className={cell}>
                    {r.isKeyCard ? <KeyCardBadge /> : r.completeOnCart ? <CompleteBadge /> : <DownloadBadge size={r.downloadSize} />}
                  </td>
                  <td className={`${cell} hidden md:table-cell`}>
                    <span className="code block whitespace-nowrap">{code ?? <span className="text-muted">Not recorded</span>}</span>
                    {r.lastCheckedRaw && <span className="block text-xs text-muted">Checked {r.lastCheckedRaw}</span>}
                  </td>
                  <td className={`${cell} hidden max-w-xs pr-4 text-sm lg:table-cell lg:pr-5`}>{n ?? <span className="text-muted">—</span>}</td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}
