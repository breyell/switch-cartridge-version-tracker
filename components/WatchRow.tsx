"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { removeWatchAction, setWatchAction } from "@/lib/collection/actions";
import type { WatchView } from "@/lib/collection/collection";
import { PLATFORM_LABEL, formatRevision } from "@/lib/sheet/format";
import { CompleteBadge } from "./Badges";
import { versionHref } from "@/lib/collection/links";

export function WatchRow({ w }: { w: WatchView }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<unknown>) => start(async () => { await fn(); router.refresh(); });
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <span className="w-full min-w-0 sm:w-auto sm:flex-1">
        <Link href={versionHref(w.gameId)} className="font-semibold underline-offset-2 hover:underline">{w.gameName}</Link>
        <span className="text-sm text-muted"> {PLATFORM_LABEL[w.platform]}, {w.region}</span>
      </span>
      {w.latestRevision !== null && <span className="code text-sm">Latest: Rev {formatRevision(w.latestRevision, w.platform)}</span>}
      {w.hasComplete && <CompleteBadge />}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4"
          checked={w.completeOnly}
          disabled={pending}
          onChange={(e) => run(() => setWatchAction({ gameId: w.gameId, region: w.region, completeOnly: e.target.checked }))}
        />
        Only complete-on-cart
      </label>
      <button className="text-sm underline" disabled={pending} onClick={() => run(() => removeWatchAction(w.id))}>Stop watching</button>
    </li>
  );
}
