import Link from "next/link";
import { OwnedCartCard } from "@/components/OwnedCartCard";
import { GameSearch } from "@/components/GameSearch";
import { requireUser } from "@/lib/auth/session";
import { getCollection } from "@/lib/collection/collection";
import { collectionSummary } from "@/lib/collection/status";
import { getDb } from "@/lib/db/client";
import { emailEnabled } from "@/lib/env";

export const metadata = { title: "My carts" };

export default async function CollectionPage({ searchParams }: { searchParams: Promise<{ welcome?: string; verified?: string }> }) {
  const [me, p] = await Promise.all([requireUser(), searchParams]);
  const carts = await getCollection(getDb(), me.id);
  const behind = carts.filter((c) => c.status === "newer_available" || c.status === "complete_available").length;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      {p.welcome && (
        <p role="status" className="mb-6 rounded-lg border border-line bg-surface px-4 py-3">
          {emailEnabled()
            ? "Welcome! Check your inbox for a link to verify your email — alerts start once it’s verified. Then search for a game you own to add it."
            : "Welcome! Search for a game you own to add it. Email alerts will start once this site can send email."}
        </p>
      )}
      {p.verified && <p role="status" className="mb-6 rounded-lg bg-complete-bg px-4 py-3 text-complete">Email verified. Alerts are on.</p>}
      <h1 className="text-3xl font-bold">My carts</h1>
      {carts.length > 0 && (
        <p className="mt-2 text-lg">
          {collectionSummary(behind, carts.length)}
        </p>
      )}
      <div className="mt-6 max-w-2xl">
        <GameSearch />
      </div>
      {carts.length === 0 ? (
        <p className="mt-8 text-muted">
          No carts yet. Search for a game you own, open it and choose “Add to my carts”. Or <Link href="/games" className="underline">browse every game</Link>.
        </p>
      ) : (
        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {carts.map((c) => <OwnedCartCard key={c.id} cart={c} />)}
        </ul>
      )}
    </main>
  );
}
