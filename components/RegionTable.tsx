import { formatRevision } from "@/lib/sheet/format";
import type { Platform } from "@/lib/sheet/types";
import type { RevisionRow } from "@/lib/collection/queries";
import { regionName } from "@/lib/format";
import { CompleteBadge, DownloadBadge, KeyCardBadge } from "./Badges";

type Region = { region: string; rows: RevisionRow[] };

const cell = "px-3 py-3 align-top";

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

function contentsBadge(r: RevisionRow) {
  return r.isKeyCard ? <KeyCardBadge /> : r.completeOnCart ? <CompleteBadge /> : <DownloadBadge size={r.downloadSize} />;
}

const versionOf = (r: RevisionRow) => (r.versionOnCart && !["-", "N/A"].includes(r.versionOnCart) ? r.versionOnCart : null);
const codeOf = (r: RevisionRow) => (r.cartCode && r.cartCode !== "???" ? r.cartCode : null);

/**
 * Every region's current revisions. Phones get one card per region, so badges and cart codes keep
 * their full width; wider screens get a table with a row per revision. `highlight` marks the
 * region the visitor came from (e.g. the Browse region filter).
 */
export function RegionTable({
  regions,
  platform,
  caption,
  highlight,
}: {
  regions: Region[];
  platform: Platform;
  caption: string;
  highlight?: string;
}) {
  // The visitor's region leads; the rest stay alphabetical.
  regions = [...regions].sort((a, b) => Number(b.region === highlight) - Number(a.region === highlight));
  return (
    <>
      <ul aria-label={caption} className="mt-5 grid gap-3 md:hidden">
        {regions.map(({ region, rows }) => {
          const selected = region === highlight;
          return (
            <li
              key={region}
              aria-current={selected ? "true" : undefined}
              className={`rounded-xl border bg-surface ${selected ? "border-action ring-1 ring-action" : "border-line"}`}
            >
              <div className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-2.5">
                <span>
                  <span className="text-lg font-bold leading-tight">{region}</span>{" "}
                  <span className="text-[0.84rem] text-muted">{regionName(region)}</span>
                </span>
                {selected && <span className="text-xs font-bold tracking-[0.04em] text-action-text uppercase">Selected</span>}
              </div>
              <ul className="divide-y divide-dashed divide-line">
                {rows.map((r) => {
                  const n = note(r);
                  const version = versionOf(r);
                  const code = codeOf(r);
                  return (
                    <li key={r.id} className="grid gap-1.5 px-4 py-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <span>{revisionLabel(r, platform)}</span>
                        {version && <span className="code text-[0.88rem] text-muted">v{version} on cart</span>}
                      </div>
                      <div>{contentsBadge(r)}</div>
                      <div className="code text-[0.84rem] text-muted">
                        <span className="whitespace-nowrap text-ink">{code ?? "Cart code not recorded"}</span>
                        {r.lastCheckedRaw && <> · checked {r.lastCheckedRaw}</>}
                      </div>
                      {n && <p className="text-sm">{n}</p>}
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>

      <div className="panel mt-6 hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-[0.94rem]">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="bg-action-soft text-[0.88rem] font-semibold text-muted">
              <th scope="col" className={`${cell} pl-5`}>Region</th>
              <th scope="col" className={cell}>Revision</th>
              <th scope="col" className={cell}>On cart</th>
              <th scope="col" className={cell}>Contents</th>
              <th scope="col" className={cell}>Cart code</th>
              <th scope="col" className={`${cell} hidden pr-5 lg:table-cell`}>Notes</th>
            </tr>
          </thead>
          {regions.map(({ region, rows }) => {
            const selected = region === highlight;
            return (
              <tbody key={region} className={`border-t border-line ${selected ? "bg-action-soft" : ""}`}>
                {rows.map((r, i) => {
                  const n = note(r);
                  const version = versionOf(r);
                  const code = codeOf(r);
                  return (
                    <tr key={r.id} className={i > 0 ? "border-t border-dashed border-line" : undefined}>
                      {i === 0 && (
                        <th
                          scope="rowgroup"
                          rowSpan={rows.length}
                          className={`${cell} pl-5 font-normal ${selected ? "shadow-[inset_3px_0_0_var(--action)]" : ""}`}
                        >
                          <span className="block text-lg font-bold leading-tight">{region}</span>
                          <span className="block text-[0.84rem] text-muted">{regionName(region)}</span>
                          {selected && <span className="sr-only">(selected region)</span>}
                        </th>
                      )}
                      <td className={cell}>
                        {revisionLabel(r, platform)}
                        {n && <span className="mt-1 block text-sm lg:hidden">{n}</span>}
                      </td>
                      <td className={cell}>
                        {version ? <span className="code">v{version}</span> : <span className="text-muted">—</span>}
                      </td>
                      <td className={cell}>{contentsBadge(r)}</td>
                      <td className={cell}>
                        <span className="code block whitespace-nowrap">{code ?? <span className="text-muted">Not recorded</span>}</span>
                        {r.lastCheckedRaw && <span className="block text-xs text-muted">Checked {r.lastCheckedRaw}</span>}
                      </td>
                      <td className={`${cell} hidden max-w-xs pr-5 text-sm lg:table-cell`}>{n ?? <span className="text-muted">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </table>
      </div>
    </>
  );
}
