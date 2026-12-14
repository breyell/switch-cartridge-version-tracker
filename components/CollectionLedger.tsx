"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, startTransition, useMemo, useState, useTransition, ViewTransition } from "react";
import { BoxThumb } from "@/components/BoxThumb";
import { CheckIcon, UpIcon } from "@/components/StatusIcons";
import {
  findGamesAction,
  relinkOwnedCartAction,
  removeOwnedCartAction,
  revisionOptionsAction,
  updateOwnedCartAction,
} from "@/lib/collection/actions";
import type { LedgerCartView } from "@/lib/collection/collection";
import { versionHref } from "@/lib/collection/links";
import { currentRevisionChoice, type RevisionOption } from "@/lib/collection/options";
import { type CartStatus } from "@/lib/collection/status";
import { formatRevision, PLATFORM_LABEL } from "@/lib/sheet/format";
import type { Platform } from "@/lib/sheet/types";

type PlatformFilter = "all" | Platform;
type SortKey = "gameName" | "region" | "mine" | "latest" | "version" | "status";

const PLATFORMS: { value: PlatformFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "switch1", label: "Switch" },
  { value: "switch2", label: "Switch 2" },
];

const STATUS_META: Record<
  CartStatus,
  { label: string; rank: number; tone: "warn" | "good" | "muted" | "danger"; icon: "up" | "check" | "none" }
> = {
  complete_available: { label: "Complete-on-cart revision available", rank: 0, tone: "good", icon: "up" },
  newer_available: { label: "Newer revision available", rank: 1, tone: "warn", icon: "up" },
  not_found: { label: "Not found in sheet", rank: 2, tone: "danger", icon: "none" },
  unknown_revision: { label: "Revision unknown", rank: 3, tone: "muted", icon: "none" },
  key_card: { label: "Game-key card", rank: 4, tone: "muted", icon: "none" },
  up_to_date: { label: "Up to date", rank: 5, tone: "good", icon: "check" },
};

const COLUMNS: { key: SortKey; label: string; className?: string }[] = [
  { key: "gameName", label: "Game", className: "w-[38%] pl-4 sm:pl-5" },
  { key: "region", label: "Region", className: "hidden min-[490px]:table-cell" },
  { key: "mine", label: "Mine" },
  { key: "latest", label: "Latest" },
  { key: "version", label: "On cart", className: "hidden sm:table-cell" },
  { key: "status", label: "Status" },
];

function formatMine(cart: LedgerCartView): string {
  if (cart.isKeyCard) return "Key card";
  if (cart.revisionNumber === null) return "?";
  const rev = formatRevision(cart.revisionNumber, cart.platform);
  return cart.revisionExtra ? `${rev} ${cart.revisionExtra}` : rev;
}

function formatLatest(cart: LedgerCartView): string {
  if (cart.latestRevision === null || cart.isKeyCard) return "—";
  return formatRevision(cart.latestRevision, cart.platform);
}

export function CollectionLedger({ carts }: { carts: LedgerCartView[] }) {
  const [platform, setPlatform] = useState<PlatformFilter>("all");
  // Carts that need attention (a better revision is out) come first.
  const [sortBy, setSortBy] = useState<SortKey>("status");
  const [asc, setAsc] = useState(true);

  const visible = useMemo(() => {
    const filtered = platform === "all" ? carts : carts.filter((c) => c.platform === platform);
    const dir = asc ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "gameName":
          return dir * a.gameName.localeCompare(b.gameName, undefined, { numeric: true });
        case "region":
          return dir * a.region.localeCompare(b.region);
        case "mine":
          return dir * ((a.revisionNumber ?? -1) - (b.revisionNumber ?? -1));
        case "latest":
          return dir * ((a.latestRevision ?? -1) - (b.latestRevision ?? -1));
        case "version":
          return dir * a.latestVersionOnCart.localeCompare(b.latestVersionOnCart, undefined, { numeric: true });
        case "status":
          return dir * (STATUS_META[a.status].rank - STATUS_META[b.status].rank);
      }
    });
  }, [carts, platform, sortBy, asc]);

  function toggleSort(key: SortKey) {
    startTransition(() => {
      if (sortBy === key) {
        setAsc((prev) => !prev);
      } else {
        setSortBy(key);
        setAsc(true);
      }
    });
  }

  function changePlatform(next: PlatformFilter) {
    startTransition(() => {
      setPlatform(next);
    });
  }

  const seenGameIds = new Set<number>();
  const claimBoxTransition = (gameId: number) => {
    if (seenGameIds.has(gameId)) return undefined;
    seenGameIds.add(gameId);
    return `game-box-${gameId}`;
  };

  return (
    <section className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          Select a column to sort your carts.
          {platform !== "all" && ` Showing ${visible.length} of ${carts.length}.`}
        </p>
        <div
          role="group"
          aria-label="Platform"
          className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-line bg-surface p-[3px]"
        >
          {PLATFORMS.map((p) => {
            const active = platform === p.value;
            return (
              <button
                key={p.value}
                type="button"
                aria-pressed={active}
                onClick={() => changePlatform(p.value)}
                className={`cursor-pointer rounded-full px-4 py-1.5 text-[0.88rem] font-bold whitespace-nowrap transition-colors ${
                  active
                    ? "bg-action text-action-ink"
                    : "text-ink hover:bg-action-soft hover:text-action-text"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="panel mt-4 overflow-hidden">
        {visible.length === 0 ? (
          <p className="px-5 py-6 text-muted">No {platform === "switch1" ? "Switch" : "Switch 2"} carts in your collection yet.</p>
        ) : (
          <table className="w-full border-collapse text-left text-[0.94rem]">
            <thead>
              <tr className="bg-action-soft text-[0.88rem] font-semibold text-muted">
                {COLUMNS.map((col) => {
                  const active = sortBy === col.key;
                  return (
                    <th
                      key={col.key}
                      aria-sort={active ? (asc ? "ascending" : "descending") : "none"}
                      className={`px-2.5 py-3 font-semibold sm:px-3 ${col.className ?? ""}`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className="cursor-pointer whitespace-nowrap rounded px-1 py-0.5 transition-colors hover:bg-action-soft hover:text-action-text"
                      >
                        {col.label}
                        {active ? (asc ? " ↑" : " ↓") : ""}
                      </button>
                    </th>
                  );
                })}
                <th className="px-3 py-3 text-right font-semibold sm:pr-5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((cart) => (
                <LedgerRow key={cart.id} cart={cart} boxTransitionName={claimBoxTransition(cart.gameId)} />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

function LedgerRow({ cart, boxTransitionName }: { cart: LedgerCartView; boxTransitionName?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "edit" | "relink">("view");
  const [options, setOptions] = useState<RevisionOption[] | null>(null);
  const [matches, setMatches] = useState<{ id: number; name: string }[]>([]);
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
  const editOptions =
    options && !options.some((o) => o.value === owned)
      ? [{ value: owned, label: "Current choice" }, ...options]
      : options;

  const status = STATUS_META[cart.status];
  const toneClass =
    status.tone === "warn"
      ? "text-newer"
      : status.tone === "good"
        ? "text-complete"
        : status.tone === "danger"
          ? "text-danger"
          : "text-muted";

  return (
    <Fragment>
      <ViewTransition name={`cart-row-${cart.id}`} default="ledger-row">
        <tr className="border-t border-line align-middle transition-colors hover:bg-action-soft/45">
          <td className="py-3 pr-2.5 pl-4 sm:pr-3 sm:pl-5">
            <div className="flex items-center gap-3">
              <BoxThumb
                boxImage={cart.boxImage}
                platform={cart.platform}
                title={cart.gameName}
                className="hidden w-9 shrink-0 min-[490px]:block"
                transitionName={boxTransitionName}
              />
            <div className="min-w-0">
              <Link
                href={versionHref(cart.gameId)}
                className="block font-bold leading-snug text-ink no-underline hover:text-action-text hover:underline"
              >
                {cart.gameName}
              </Link>
              <span className="mt-0.5 block text-[0.84rem] text-muted">
                {PLATFORM_LABEL[cart.platform]}
                <span className="min-[490px]:hidden"> · {cart.region}</span>
              </span>
              {cart.note && <span className="mt-0.5 block text-xs text-muted">{cart.note}</span>}
            </div>
          </div>
        </td>

        <td className="hidden px-2.5 py-3 text-ink min-[490px]:table-cell sm:px-3">{cart.region}</td>

        <td className="code px-2.5 py-3 text-ink sm:px-3">{formatMine(cart)}</td>

        <td className="code px-2.5 py-3 font-extrabold text-ink sm:px-3">{formatLatest(cart)}</td>

        <td className="hidden px-2.5 py-3 sm:table-cell sm:px-3">
          {cart.latestVersionOnCart ? (
            <span className="code">v{cart.latestVersionOnCart}</span>
          ) : (
            <span className="text-muted">—</span>
          )}
          {cart.latestCompleteOnCart && (
            <small className="block text-xs font-semibold text-complete">Complete</small>
          )}
        </td>

        <td className="px-2.5 py-3 sm:px-3">
          <span className={`inline-flex items-center gap-1.5 text-[0.86rem] font-semibold leading-tight ${toneClass}`}>
            {status.icon === "up" && <UpIcon className="hidden size-[1.15em] shrink-0 min-[490px]:inline" />}
            {status.icon === "check" && <CheckIcon className="hidden size-[1.15em] shrink-0 min-[490px]:inline" />}
            <span>{status.label}</span>
          </span>
        </td>

        <td className="py-3 pr-4 pl-2 text-right whitespace-nowrap sm:pr-5">
          <div className="inline-flex items-center gap-3 text-xs font-semibold">
            {cart.status === "not_found" ? (
              <button
                type="button"
                className="cursor-pointer text-action-text hover:underline"
                onClick={() => setMode(mode === "relink" ? "view" : "relink")}
              >
                {mode === "relink" ? "Close" : "Re-link"}
              </button>
            ) : (
              <button
                type="button"
                className="cursor-pointer text-muted hover:text-action-text hover:underline"
                onClick={() => {
                  const next = mode === "edit" ? "view" : "edit";
                  setMode(next);
                  if (next === "edit" && !options) {
                    start(async () => setOptions(await revisionOptionsAction(cart.gameId, cart.region)));
                  }
                }}
              >
                {mode === "edit" ? "Close" : "Edit"}
              </button>
            )}
            <button
              type="button"
              className="cursor-pointer text-danger hover:underline"
              disabled={pending}
              onClick={() => act(() => removeOwnedCartAction(cart.id))}
            >
              Remove
            </button>
          </div>
        </td>
      </tr>
      </ViewTransition>

      {(mode !== "view" || error) && (
        <tr className="border-t border-line/60 bg-paper/60">
          <td colSpan={7} className="px-4 py-4 sm:px-5">
            {mode === "edit" && (
              <form
                className="grid max-w-2xl gap-3 sm:grid-cols-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const chosen = String(f.get("revision"));
                  act(() =>
                    updateOwnedCartAction({
                      id: cart.id,
                      revision: chosen === owned ? undefined : chosen,
                      note: String(f.get("note") ?? ""),
                    }),
                  );
                }}
              >
                <label className="field">
                  <span>Revision</span>
                  <select
                    className="input"
                    name="revision"
                    disabled={!editOptions}
                    defaultValue={owned}
                    key={editOptions ? "loaded" : "loading"}
                  >
                    {(editOptions ?? []).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Note</span>
                  <input className="input" name="note" defaultValue={cart.note} maxLength={200} />
                </label>
                <div className="flex items-center gap-2 sm:col-span-2">
                  <button className="btn rounded-full px-4 py-1.5 text-sm" disabled={pending || !options}>
                    Save
                  </button>
                  <button
                    type="button"
                    className="btn btn-quiet rounded-full px-4 py-1.5 text-sm"
                    onClick={() => setMode("view")}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {mode === "relink" && (
              <div className="grid max-w-xl gap-2">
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
                {matches.length > 0 && (
                  <ul className="grid gap-1">
                    {matches.map((m) => (
                      <li key={m.id}>
                        <button
                          type="button"
                          className="cursor-pointer text-left text-sm font-semibold text-action-text underline"
                          onClick={() => act(() => relinkOwnedCartAction(cart.id, m.id))}
                        >
                          {m.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  className="btn btn-quiet justify-self-start rounded-full px-4 py-1.5 text-sm"
                  onClick={() => setMode("view")}
                >
                  Cancel
                </button>
              </div>
            )}

            {error && (
              <p role="alert" className="mt-2 text-sm text-danger">
                {error}
              </p>
            )}
          </td>
        </tr>
      )}
    </Fragment>
  );
}
