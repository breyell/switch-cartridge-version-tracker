"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, startTransition, useId, useMemo, useState, useTransition, ViewTransition } from "react";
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
import { formatRevision, formatSoftwareVersion, PLATFORM_LABEL } from "@/lib/sheet/format";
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
  {
    label: string;
    /** Badge text for the narrow-screen list; the full label shows once a row is opened. */
    short: string;
    /** Badge colours, matching the app's StatusBadge. */
    badge: string;
    rank: number;
    tone: "warn" | "good" | "muted" | "danger";
    icon: "up" | "check" | "none";
  }
> = {
  complete_available: {
    label: "Complete-on-cart revision available",
    short: "Complete available",
    badge: "bg-complete-bg text-complete",
    rank: 0,
    tone: "good",
    icon: "up",
  },
  newer_available: {
    label: "Newer revision available",
    short: "Newer available",
    badge: "bg-newer-bg text-newer",
    rank: 1,
    tone: "warn",
    icon: "up",
  },
  not_found: { label: "Not found in sheet", short: "Not found", badge: "bg-newer-bg text-danger", rank: 2, tone: "danger", icon: "none" },
  unknown_revision: {
    label: "Revision unknown",
    short: "Revision unknown",
    badge: "border border-dashed border-line text-muted",
    rank: 3,
    tone: "muted",
    icon: "none",
  },
  key_card: { label: "Game-key card", short: "Key card", badge: "border border-line text-muted", rank: 4, tone: "muted", icon: "none" },
  up_to_date: { label: "Up to date", short: "Up to date", badge: "border border-line text-muted", rank: 5, tone: "good", icon: "check" },
};

const TONE_CLASS = { warn: "text-newer", good: "text-complete", danger: "text-danger", muted: "text-muted" } as const;

const COLUMNS: { key: SortKey; label: string; className?: string }[] = [
  { key: "gameName", label: "Game", className: "w-[36%] pl-4 sm:pl-5" },
  { key: "region", label: "Region", className: "hidden min-[490px]:table-cell" },
  { key: "mine", label: "Mine" },
  { key: "latest", label: "Latest" },
  { key: "version", label: "Software", className: "hidden sm:table-cell" },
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


/** Mine for the narrow list's right column: just the number, so the column lines up. */
function formatMineShort(cart: LedgerCartView): string {
  if (cart.isKeyCard) return "—";
  if (cart.revisionNumber === null) return "?";
  return formatRevision(cart.revisionNumber, cart.platform);
}

/** The narrow-screen Sort menu, status first as it is the default. */
const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "status", label: "Status" },
  { key: "gameName", label: "Game" },
  { key: "region", label: "Region" },
  { key: "mine", label: "Mine" },
  { key: "latest", label: "Latest" },
  { key: "version", label: "Software version" },
];

export function CollectionLedger({ carts }: { carts: LedgerCartView[] }) {
  const [platform, setPlatform] = useState<PlatformFilter>("all");
  // Carts that need attention (a better revision is out) come first.
  const [sortBy, setSortBy] = useState<SortKey>("status");
  const [asc, setAsc] = useState(true);
  const sortSelectId = useId();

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

  function chooseSort(key: SortKey) {
    startTransition(() => {
      setSortBy(key);
      setAsc(true);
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

  const showing = platform !== "all" ? ` Showing ${visible.length} of ${carts.length}.` : "";
  const empty = (
    <p className="px-5 py-6 text-muted">No {platform === "switch1" ? "Switch" : "Switch 2"} carts in your collection yet.</p>
  );

  return (
    <section className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="hidden text-sm text-muted sm:block">
          Select a column to sort your carts.
          {showing}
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

        {/* Narrow screens have no column headers to click, so sorting moves into a menu. */}
        <div className="flex items-center gap-1.5 sm:hidden">
          <label htmlFor={sortSelectId} className="text-sm font-semibold text-muted">
            Sort
          </label>
          <select
            id={sortSelectId}
            value={sortBy}
            onChange={(e) => chooseSort(e.target.value as SortKey)}
            className="cursor-pointer rounded-full border border-line bg-surface py-1.5 pr-2 pl-3 text-[0.88rem] font-bold text-ink"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => toggleSort(sortBy)}
            aria-label={asc ? "Reverse order (now ascending)" : "Reverse order (now descending)"}
            className="grid size-9 cursor-pointer place-items-center rounded-full border border-line bg-surface text-ink transition-colors hover:bg-action-soft hover:text-action-text"
          >
            <span aria-hidden="true">{asc ? "↑" : "↓"}</span>
          </button>
        </div>
      </div>
      {showing && <p className="mt-2 text-sm text-muted sm:hidden">{showing.trim()}</p>}

      {/* Desktop and tablet: the sortable table. */}
      <div className="panel mt-4 hidden overflow-hidden sm:block">
        {visible.length === 0 ? (
          empty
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

      {/* Phones: one compact list; tap a row to open its details and actions. */}
      <div className="panel mt-4 overflow-hidden sm:hidden">
        {visible.length === 0 ? (
          empty
        ) : (
          <>
            <p aria-hidden="true" className="flex justify-end px-4 pt-2.5 pb-2 text-[0.78rem] font-semibold text-muted">
              <span className="pr-7">Mine → Latest</span>
            </p>
            <ul aria-label="Your carts" className="divide-y divide-line border-t border-line">
              {visible.map((cart) => (
                <LedgerListItem key={cart.id} cart={cart} />
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

/** Edit / re-link / remove state for one owned cart, shared by the table row and the list item. */
function useCartControls(cart: LedgerCartView) {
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

  return {
    cart,
    mode,
    setMode,
    options,
    editOptions,
    owned,
    matches,
    error,
    pending,
    act,
    toggleEdit() {
      const next = mode === "edit" ? "view" : "edit";
      setMode(next);
      if (next === "edit" && !options) {
        start(async () => setOptions(await revisionOptionsAction(cart.gameId, cart.region)));
      }
    },
    toggleRelink() {
      setMode(mode === "relink" ? "view" : "relink");
    },
    findMatches(q: string) {
      start(async () => setMatches(await findGamesAction(q)));
    },
    remove() {
      act(() => removeOwnedCartAction(cart.id));
    },
  };
}

type CartControls = ReturnType<typeof useCartControls>;

/** Edit (or Re-link, for a cart whose game left the sheet) and Remove. */
function CartActionButtons({ ctl, className = "gap-3 text-xs" }: { ctl: CartControls; className?: string }) {
  return (
    <div className={`inline-flex items-center font-semibold ${className}`}>
      {ctl.cart.status === "not_found" ? (
        <button type="button" className="cursor-pointer text-action-text hover:underline" onClick={ctl.toggleRelink}>
          {ctl.mode === "relink" ? "Close" : "Re-link"}
        </button>
      ) : (
        <button
          type="button"
          className="cursor-pointer text-muted hover:text-action-text hover:underline"
          onClick={ctl.toggleEdit}
        >
          {ctl.mode === "edit" ? "Close" : "Edit"}
        </button>
      )}
      <button type="button" className="cursor-pointer text-danger hover:underline" disabled={ctl.pending} onClick={ctl.remove}>
        Remove
      </button>
    </div>
  );
}

/** The edit form, the re-link search and any action error. */
function CartEditor({ ctl }: { ctl: CartControls }) {
  const { cart, mode, owned, editOptions, options, pending, matches, error } = ctl;
  return (
    <>
      {mode === "edit" && (
        <form
          className="grid max-w-2xl gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const chosen = String(f.get("revision"));
            ctl.act(() =>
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
              onClick={() => ctl.setMode("view")}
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
            <input className="input" onChange={(e) => ctl.findMatches(e.target.value)} />
          </label>
          {matches.length > 0 && (
            <ul className="grid gap-1">
              {matches.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    className="cursor-pointer text-left text-sm font-semibold text-action-text underline"
                    onClick={() => ctl.act(() => relinkOwnedCartAction(cart.id, m.id))}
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
            onClick={() => ctl.setMode("view")}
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
    </>
  );
}

function StatusLabel({ cart }: { cart: LedgerCartView }) {
  const status = STATUS_META[cart.status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-[0.86rem] font-semibold leading-tight ${TONE_CLASS[status.tone]}`}>
      {status.icon === "up" && <UpIcon className="hidden size-[1.15em] shrink-0 min-[490px]:inline" />}
      {status.icon === "check" && <CheckIcon className="hidden size-[1.15em] shrink-0 min-[490px]:inline" />}
      <span>{status.label}</span>
    </span>
  );
}

function LedgerRow({ cart, boxTransitionName }: { cart: LedgerCartView; boxTransitionName?: string }) {
  const ctl = useCartControls(cart);
  const ownedVersion = formatSoftwareVersion(cart.ownedVersionOnCart);
  const ownedDownload = cart.ownedCompleteOnCart
    ? "Complete"
    : cart.ownedDownloadSize
      ? `${cart.ownedDownloadSize} download`
      : "";
  const latestVersion = formatSoftwareVersion(cart.latestVersionOnCart);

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

          <td className="px-2.5 py-3 text-ink sm:px-3">
            <span className="code block">{formatMine(cart)}</span>
            {(ownedVersion || ownedDownload) && (
              <small className="block text-xs text-muted">
                {ownedVersion && <span className="code">{ownedVersion}</span>}
                {ownedVersion && ownedDownload && " · "}
                {ownedDownload && (
                  <span className={cart.ownedCompleteOnCart ? "font-semibold text-complete" : undefined}>{ownedDownload}</span>
                )}
              </small>
            )}
          </td>

          <td className="code px-2.5 py-3 font-extrabold text-ink sm:px-3">{formatLatest(cart)}</td>

          <td className="hidden px-2.5 py-3 sm:table-cell sm:px-3">
            {latestVersion ? (
              <span className="code block">{latestVersion}</span>
            ) : (
              <span className="text-muted">—</span>
            )}
            {cart.latestCompleteOnCart ? (
              <small className="block text-xs font-semibold text-complete">Complete</small>
            ) : cart.latestDownloadSize ? (
              <small className="block text-xs text-muted">{cart.latestDownloadSize} download</small>
            ) : cart.latestRevision !== null || cart.latestIsKeyCard ? (
              <small className="block text-xs text-muted">Download needed</small>
            ) : null}
          </td>

          <td className="px-2.5 py-3 sm:px-3">
            <StatusLabel cart={cart} />
          </td>

          <td className="py-3 pr-4 pl-2 text-right whitespace-nowrap sm:pr-5">
            <CartActionButtons ctl={ctl} />
          </td>
        </tr>
      </ViewTransition>

      {(ctl.mode !== "view" || ctl.error) && (
        <tr className="border-t border-line/60 bg-paper/60">
          <td colSpan={7} className="px-4 py-4 sm:px-5">
            <CartEditor ctl={ctl} />
          </td>
        </tr>
      )}
    </Fragment>
  );
}

function ChevronIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m5 7.5 5 5 5-5" />
    </svg>
  );
}

/** One cart in the phone list: a disclosure button that opens details, the game link and actions. */
function LedgerListItem({ cart }: { cart: LedgerCartView }) {
  const ctl = useCartControls(cart);
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const status = STATUS_META[cart.status];
  const mine = formatMineShort(cart);
  const latest = formatLatest(cart);
  const ownedVersion = formatSoftwareVersion(cart.ownedVersionOnCart);
  const latestVersion = formatSoftwareVersion(cart.latestVersionOnCart);

  return (
    <ViewTransition name={`cart-item-${cart.id}`} default="ledger-row">
      <li>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={() => setOpen(!open)}
          className="flex w-full cursor-pointer items-center gap-3 py-3 pr-3 pl-4 text-left transition-colors hover:bg-action-soft/45"
        >
          <span className="min-w-0 flex-1">
            <span className="block font-bold leading-snug text-ink [overflow-wrap:anywhere]">{cart.gameName}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.82rem] text-muted">
              <span>
                {PLATFORM_LABEL[cart.platform]} · {cart.region}
              </span>
              <span className={`inline-flex items-center rounded-full px-2 py-px text-[0.75rem] font-semibold ${status.badge}`}>
                {status.short}
              </span>
            </span>
          </span>
          <span className="shrink-0 text-right font-mono text-[0.9rem] whitespace-nowrap text-ink">
            <span aria-hidden="true">
              {mine} <span className="text-muted">→</span> <span className="font-extrabold">{latest}</span>
            </span>
            <span className="sr-only">
              {cart.isKeyCard ? "Key card" : `Mine ${mine === "?" ? "unknown" : mine}, latest ${latest === "—" ? "unknown" : latest}`}
            </span>
          </span>
          <ChevronIcon className={`size-4 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
        </button>

        {open && (
          <div id={detailsId} className="border-t border-line/60 bg-paper/60 px-4 py-3">
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[0.88rem]">
              <dt className="text-muted">Status</dt>
              <dd>
                <StatusLabel cart={cart} />
              </dd>
              <dt className="text-muted">Mine</dt>
              <dd className="text-ink [overflow-wrap:anywhere]">
                <span className="code">{formatMine(cart)}</span>
                {ownedVersion && <span className="code ml-2 text-muted">{ownedVersion}</span>}
                {cart.ownedCompleteOnCart ? (
                  <span className="ml-2 inline-flex rounded-full bg-complete-bg px-2 py-px text-[0.75rem] font-semibold text-complete">
                    Complete on cart
                  </span>
                ) : cart.ownedDownloadSize ? (
                  <span className="ml-2 inline-flex rounded-full border border-line px-2 py-px text-[0.75rem] font-semibold text-muted">
                    {cart.ownedDownloadSize} download
                  </span>
                ) : null}
              </dd>
              <dt className="text-muted">Latest</dt>
              <dd className="code font-extrabold text-ink">{latest}</dd>
              <dt className="text-muted">Software</dt>
              <dd className="text-ink">
                {latestVersion ? (
                  <span className="code">{latestVersion}</span>
                ) : (
                  <span className="text-muted">—</span>
                )}
                {cart.latestCompleteOnCart ? (
                  <span className="ml-2 inline-flex rounded-full bg-complete-bg px-2 py-px text-[0.75rem] font-semibold text-complete">
                    Complete on cart
                  </span>
                ) : cart.latestDownloadSize ? (
                  <span className="ml-2 inline-flex rounded-full border border-line px-2 py-px text-[0.75rem] font-semibold text-muted">
                    {cart.latestDownloadSize} download
                  </span>
                ) : cart.latestRevision !== null || cart.latestIsKeyCard ? (
                  <span className="ml-2 inline-flex rounded-full border border-line px-2 py-px text-[0.75rem] font-semibold text-muted">
                    Download needed
                  </span>
                ) : null}
              </dd>
              {cart.note && (
                <>
                  <dt className="text-muted">Note</dt>
                  <dd className="text-ink [overflow-wrap:anywhere]">{cart.note}</dd>
                </>
              )}
            </dl>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <Link
                href={versionHref(cart.gameId)}
                className="text-sm font-semibold text-action-text underline-offset-2 hover:underline"
              >
                Open game page →
              </Link>
              <CartActionButtons ctl={ctl} className="gap-5 text-sm [&>button]:py-1.5" />
            </div>

            {(ctl.mode !== "view" || ctl.error) && (
              <div className="mt-3">
                <CartEditor ctl={ctl} />
              </div>
            )}
          </div>
        )}
      </li>
    </ViewTransition>
  );
}
