"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { BoxThumb } from "@/components/BoxThumb";
import { removeWatchAction, setWatchAction } from "@/lib/collection/actions";
import type { WatchView } from "@/lib/collection/collection";
import { versionHref } from "@/lib/collection/links";
import { formatRevision, formatSoftwareVersion, PLATFORM_LABEL } from "@/lib/sheet/format";

export function WatchRow({
  w,
  boxImage,
  transitionName,
}: {
  w: WatchView;
  boxImage: string | null;
  transitionName?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      await fn();
      router.refresh();
    });

  const version = formatSoftwareVersion(w.latestVersionOnCart);
  return (
    <li className="px-4 py-3">
      <Link
        href={versionHref(w.gameId)}
        className="group flex items-center gap-3 text-left no-underline"
      >
        <BoxThumb
          boxImage={boxImage}
          platform={w.platform}
          title={w.gameName}
          className="w-9 shrink-0"
          transitionName={transitionName}
        />
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-[0.94rem] font-bold text-ink group-hover:text-action-text">
            {w.gameName}
          </strong>
          <span className="mt-0.5 block truncate text-[0.82rem] text-muted">
            {PLATFORM_LABEL[w.platform]} · {w.region}
            {w.latestRevision !== null && (
              <>
                {" · "}
                <span className="code">Rev {formatRevision(w.latestRevision, w.platform)}</span>
              </>
            )}
            {version && (
              <>
                {" · "}
                <span className="code">{version}</span>
              </>
            )}
            {w.latestCompleteOnCart ? (
              <>
                {" · "}
                <span className="font-semibold text-complete">Complete</span>
              </>
            ) : w.latestDownloadSize ? (
              <> · {w.latestDownloadSize} download</>
            ) : null}
          </span>
        </span>
      </Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pl-12 text-xs text-muted">
        <label className="inline-flex cursor-pointer items-center gap-1.5">
          <input
            type="checkbox"
            className="size-3.5 accent-action"
            checked={w.completeOnly}
            disabled={pending}
            onChange={(e) =>
              run(() => setWatchAction({ gameId: w.gameId, region: w.region, completeOnly: e.target.checked }))
            }
          />
          Complete only
        </label>
        <button
          type="button"
          className="cursor-pointer font-semibold text-danger hover:underline"
          disabled={pending}
          onClick={() => run(() => removeWatchAction(w.id))}
        >
          Stop watching
        </button>
      </div>
    </li>
  );
}
