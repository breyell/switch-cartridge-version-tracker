import Link from "next/link";
import { CollectionLedger } from "@/components/CollectionLedger";
import { GameSearch } from "@/components/GameSearch";
import { requireUser } from "@/lib/auth/session";
import { enrichCollectionForLedger, getCollection } from "@/lib/collection/collection";
import { collectionSummary } from "@/lib/collection/status";
import { getDb } from "@/lib/db/client";
import { emailEnabled } from "@/lib/env";

export const metadata = { title: "My carts" };

export default async function CollectionPage({ searchParams }: { searchParams: Promise<{ welcome?: string; verified?: string }> }) {
  const [me, p] = await Promise.all([requireUser(), searchParams]);
  const db = getDb();
  const baseCarts = await getCollection(db, me.id);
  const carts = await enrichCollectionForLedger(db, baseCarts);
  const behind = carts.filter((c) => c.status === "newer_available" || c.status === "complete_available").length;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10">
      {p.welcome && (
        <p role="status" className="panel mb-6 px-4 py-3 text-sm">
          {emailEnabled()
            ? "Welcome! Check your inbox for a link to verify your email — alerts start once it’s verified. Then search for a game you own to add it."
            : "Welcome! Search for a game you own to add it. Email alerts will start once this site can send email."}
        </p>
      )}
      {p.verified && (
        <p role="status" className="mb-6 rounded-2xl bg-complete-bg px-4 py-3 text-sm font-semibold text-complete">
          Email verified. Alerts are on.
        </p>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-[-0.036em] sm:text-4xl">My carts</h1>
          {carts.length > 0 && <p className="mt-1.5 text-lg text-muted">{collectionSummary(behind, carts.length)}</p>}
        </div>
        <div className="w-full max-w-md">
          <GameSearch />
        </div>
      </div>

      {carts.length === 0 ? (
        <div className="panel mt-8 p-6 text-muted">
          No carts yet. Search for a game you own, open it and choose “Add to my carts”. Or{" "}
          <Link href="/games" className="font-semibold text-action-text underline">
            browse every game
          </Link>
          .
        </div>
      ) : (
        <CollectionLedger carts={carts} />
      )}
    </main>
  );
}
