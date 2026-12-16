import type { CartStatus } from "@/lib/collection/status";
import { cleanDownloadSize } from "@/lib/sheet/format";

const base = "inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-semibold";

export function CompleteBadge() {
  return <span className={`${base} bg-complete-bg text-complete`}>Complete on cart</span>;
}

export function DownloadBadge({ size }: { size?: string }) {
  const known = cleanDownloadSize(size);
  return <span className={`${base} border border-line text-muted`}>Download needed{known ? ` (${known})` : ""}</span>;
}

export function KeyCardBadge({ size }: { size?: string }) {
  const known = cleanDownloadSize(size);
  return (
    <span className={`${base} border border-dashed border-ink text-ink`}>
      Game-key card · download required{known ? ` (${known})` : ""}
    </span>
  );
}

/** Browse tag: every current listing is a key card, or only some are. */
export function KeyCardTag({ some }: { some: boolean }) {
  return <span className={`${base} border border-dashed border-ink text-ink`}>{some ? "Some key cards" : "Key card"}</span>;
}

const STATUS: Record<CartStatus, { label: string; cls: string }> = {
  up_to_date: { label: "Up to date", cls: "border border-line text-muted" },
  newer_available: { label: "Newer revision available", cls: "bg-newer-bg text-newer" },
  complete_available: { label: "Complete-on-cart revision available", cls: "bg-complete-bg text-complete" },
  unknown_revision: { label: "Revision unknown", cls: "border border-dashed border-line text-muted" },
  not_found: { label: "Not found in sheet", cls: "bg-newer-bg text-danger" },
  key_card: { label: "Game-key card", cls: "border border-line text-muted" },
};

export function StatusBadge({ status }: { status: CartStatus }) {
  const s = STATUS[status];
  return <span className={`${base} ${s.cls}`}>{s.label}</span>;
}
