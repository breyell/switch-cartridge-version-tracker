"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { removeWatchAction, setWatchAction } from "@/lib/collection/actions";
import { initialRegion } from "@/lib/collection/initial-region";

type Watch = { id: number; region: string; completeOnly: boolean };

export function WatchControls({
  gameId,
  regions,
  watches,
  defaultRegion,
}: {
  gameId: number;
  regions: string[];
  watches: Watch[];
  /** The region the page is showing; the form starts on it. */
  defaultRegion?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const res = await fn();
      setError(res.ok ? null : (res.error ?? "Something went wrong."));
      if (res.ok) router.refresh();
    });

  return (
    <div className="grid gap-3">
      {watches.length > 0 && (
        <ul className="grid gap-1">
          {watches.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-3">
              <span>
                Watching <strong>{w.region}</strong>
                {w.completeOnly ? ", only for complete-on-cart revisions" : ", for any new revision"}
              </span>
              <button className="text-sm underline" disabled={pending} onClick={() => act(() => removeWatchAction(w.id))}>Stop watching</button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          act(() => setWatchAction({ gameId, region: String(f.get("region")), completeOnly: f.get("completeOnly") === "on" }));
        }}
      >
        <label className="field">
          <span>Region</span>
          <select className="input" name="region" defaultValue={initialRegion(regions, defaultRegion)}>
            {regions.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2">
          <input type="checkbox" name="completeOnly" className="size-4" /> Only tell me about complete-on-cart revisions
        </label>
        <button className="btn btn-quiet" disabled={pending}>Watch</button>
      </form>
      {error && <p role="alert" className="text-danger">{error}</p>}
    </div>
  );
}
