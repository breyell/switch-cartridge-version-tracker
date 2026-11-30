"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  findGamesAction, relinkOwnedCartAction, removeOwnedCartAction, revisionOptionsAction, updateOwnedCartAction,
} from "@/lib/collection/actions";
import type { OwnedCartView } from "@/lib/collection/collection";
import { type RevisionOption, currentRevisionChoice } from "@/lib/collection/options";
import type { GameListItem } from "@/lib/collection/queries";
import { PLATFORM_LABEL, formatRevision } from "@/lib/sheet/format";
import { StatusBadge } from "./Badges";

export function OwnedCartCard({ cart }: { cart: OwnedCartView }) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "edit" | "relink">("view");
  const [options, setOptions] = useState<RevisionOption[] | null>(null);
  const [matches, setMatches] = useState<GameListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return setError(res.error ?? "Something went wrong.");
      setError(null);
      setMode("view");
      router.refresh();
    });

  const owned = currentRevisionChoice(cart);
  const editOptions = options && !options.some((o) => o.value === owned) ? [{ value: owned, label: "Current choice" }, ...options] : options;
  const rev =
    cart.isKeyCard ? "Key card" : cart.revisionNumber === null ? "Rev ?" : `Rev ${formatRevision(cart.revisionNumber, cart.platform)}${cart.revisionExtra ? ` ${cart.revisionExtra}` : ""}`;
  const latest = cart.latestRevision !== null && !cart.isKeyCard ? `Latest in ${cart.region}: Rev ${formatRevision(cart.latestRevision, cart.platform)}` : null;

  return (
    <li className="cart flex flex-col gap-3 border border-line p-5">
      <div>
        <Link href={`/games/${cart.gameId}`} className="font-bold underline-offset-2 hover:underline">{cart.gameName}</Link>
        <p className="text-sm text-muted">{PLATFORM_LABEL[cart.platform]}, {cart.region}</p>
      </div>
      <p className="code text-3xl font-extrabold">{rev}</p>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={cart.status} />
        {latest && cart.status !== "up_to_date" && <span className="code text-sm text-muted">{latest}</span>}
      </div>
      {cart.note && <p className="text-sm">{cart.note}</p>}

      {mode === "edit" && (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const chosen = String(f.get("revision"));
            act(() => updateOwnedCartAction({ id: cart.id, revision: chosen === owned ? undefined : chosen, note: String(f.get("note") ?? "") }));
          }}
        >
          <label className="field">
            <span>Revision</span>
            <select className="input" name="revision" disabled={!editOptions} defaultValue={owned} key={editOptions ? "loaded" : "loading"}>
              {(editOptions ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Note</span>
            <input className="input" name="note" defaultValue={cart.note} maxLength={200} />
          </label>
          <div className="flex gap-2">
            <button className="btn" disabled={pending || !options}>Save</button>
            <button type="button" className="btn btn-quiet" onClick={() => setMode("view")}>Cancel</button>
          </div>
        </form>
      )}

      {mode === "relink" && (
        <div className="grid gap-2">
          <label className="field">
            <span>Find the game’s new name</span>
            <input
              className="input"
              onChange={(e) => {
                const q = e.target.value;
                start(async () => setMatches(await findGamesAction(q)));
              }}
            />
          </label>
          <ul className="grid gap-1">
            {matches.map((m) => (
              <li key={m.id}>
                <button className="text-left underline" onClick={() => act(() => relinkOwnedCartAction(cart.id, m.id))}>
                  {m.displayName} ({PLATFORM_LABEL[m.platform]}, {m.regions.join(" ")})
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-quiet justify-self-start" onClick={() => setMode("view")}>Cancel</button>
        </div>
      )}

      {mode === "view" && (
        <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {cart.status === "not_found" ? (
            <button className="underline" onClick={() => setMode("relink")}>Re-link to the renamed game</button>
          ) : (
            <button
              className="underline"
              onClick={() => {
                setMode("edit");
                if (!options) start(async () => setOptions(await revisionOptionsAction(cart.gameId, cart.region)));
              }}
            >
              Edit
            </button>
          )}
          <button className="text-danger underline" disabled={pending} onClick={() => act(() => removeOwnedCartAction(cart.id))}>Remove</button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </li>
  );
}
