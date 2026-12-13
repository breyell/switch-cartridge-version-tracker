import Link from "next/link";
import type { ChangeListItem } from "@/lib/collection/queries";
import { formatDate } from "@/lib/format";
import { PLATFORM_LABEL, formatRevision } from "@/lib/sheet/format";
import { CompleteBadge } from "./Badges";
import { versionHref } from "@/lib/collection/links";

export function ChangeList({ changes, empty, borderless = false }: { changes: ChangeListItem[]; empty: string; borderless?: boolean }) {
  if (!changes.length) return <p className={borderless ? "py-4 text-muted" : "text-muted"}>{empty}</p>;
  return (
    <ul className={`divide-y divide-line${borderless ? "" : " border-y border-line"}`}>
      {changes.map((c) => (
        <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
          <time className="w-28 shrink-0 text-sm text-muted" dateTime={new Date(c.createdAt).toISOString()}>{formatDate(c.createdAt)}</time>
          <Link href={versionHref(c.gameId)} className="w-full min-w-0 font-semibold sm:w-auto sm:flex-1 underline-offset-2 hover:underline">{c.gameName}</Link>
          <span className="text-sm">
            {c.kind === "new_revision" ? "New revision" : "New region"} in {c.region}
            {c.revisionNumber !== null && <>: <span className="code font-semibold">Rev {formatRevision(c.revisionNumber, c.platform)}</span></>}
            <span className="text-muted"> ({PLATFORM_LABEL[c.platform]})</span>
          </span>
          {c.completeOnCart && <CompleteBadge />}
        </li>
      ))}
    </ul>
  );
}
