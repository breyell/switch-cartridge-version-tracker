"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addOwnedCartAction } from "@/lib/collection/actions";
import { initialRegion } from "@/lib/collection/initial-region";
import type { RevisionOption } from "@/lib/collection/options";

export function OwnCartForm({
  gameId,
  regions,
  defaultRegion,
}: {
  gameId: number;
  regions: { region: string; options: RevisionOption[] }[];
  /** The region the page is showing; the form starts on it. */
  defaultRegion?: string;
}) {
  const router = useRouter();
  const [region, setRegion] = useState(() => initialRegion(regions.map((r) => r.region), defaultRegion));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const options = regions.find((r) => r.region === region)?.options ?? [];

  return (
    <form
      className="grid gap-3 sm:grid-cols-[auto_1fr] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        start(async () => {
          const res = await addOwnedCartAction({ gameId, region, revision: String(f.get("revision")), note: String(f.get("note") ?? "") });
          setMessage(res.ok ? { ok: true, text: "Added to your carts." } : { ok: false, text: res.error });
          if (res.ok) router.refresh();
        });
      }}
    >
      <label className="field">
        <span>Region</span>
        <select className="input" value={region} onChange={(e) => setRegion(e.target.value)}>
          {regions.map((r) => <option key={r.region}>{r.region}</option>)}
        </select>
      </label>
      <label className="field">
        <span>Revision you own</span>
        <select className="input" name="revision" key={region}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      <label className="field sm:col-span-2">
        <span>Note (optional)</span>
        <input className="input" name="note" maxLength={200} placeholder="Where you bought it, condition…" />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button className="btn" disabled={pending}>{pending ? "Adding…" : "Add to my carts"}</button>
        {message && (
          <span role="status" className={message.ok ? "text-complete" : "text-danger"}>
            {message.text} {message.ok && <Link href="/collection" className="underline">See your carts</Link>}
          </span>
        )}
      </div>
    </form>
  );
}
