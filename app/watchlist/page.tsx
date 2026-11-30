import Link from "next/link";
import { WatchRow } from "@/components/WatchRow";
import { requireUser } from "@/lib/auth/session";
import { getWatchlist } from "@/lib/collection/collection";
import { getDb } from "@/lib/db/client";

export const metadata = { title: "Watchlist" };

export default async function WatchlistPage() {
  const me = await requireUser();
  const watches = await getWatchlist(getDb(), me.id);
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8">
      <h1 className="text-3xl font-bold">Watchlist</h1>
      <p className="mt-2 text-muted">Games you don’t own yet. You’ll get an email when a new revision appears in the region you picked.</p>
      {watches.length === 0 ? (
        <p className="mt-8">Nothing watched yet. Open any <Link href="/games" className="underline">game page</Link> and choose “Watch”.</p>
      ) : (
        <ul className="mt-6 divide-y divide-line border-y border-line">{watches.map((w) => <WatchRow key={w.id} w={w} />)}</ul>
      )}
    </main>
  );
}
