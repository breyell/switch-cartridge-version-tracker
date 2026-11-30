import Link from "next/link";
import { ChangeList } from "@/components/ChangeList";
import { GameSearch } from "@/components/GameSearch";
import { getSession } from "@/lib/auth/session";
import { getCollection } from "@/lib/collection/collection";
import { collectionSummary } from "@/lib/collection/status";
import { recentChanges, recentChangesForUser } from "@/lib/collection/queries";
import { getDb } from "@/lib/db/client";

export default async function Home({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const [{ deleted }, session] = await Promise.all([searchParams, getSession()]);
  const db = getDb();
  const [changes, carts, myChanges] = await Promise.all([
    recentChanges(db, 8),
    session ? getCollection(db, session.user.id) : Promise.resolve([]),
    session ? recentChangesForUser(db, session.user.id, 5) : Promise.resolve([]),
  ]);
  const behind = carts.filter((c) => c.status === "newer_available" || c.status === "complete_available").length;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10">
      {deleted && <p role="status" className="mb-6 rounded-lg border border-line px-4 py-3">Your account and its data have been deleted.</p>}

      <section className="grid items-center gap-10 md:grid-cols-[1.3fr_1fr]">
        <div>
          <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl">Know which revision is in your cartridge case.</h1>
          <p className="mt-4 max-w-xl text-lg text-muted">
            The same Switch game gets reprinted with newer versions on the cart. Record the revisions you own and get an email
            when a newer one — or a complete-on-cart one — turns up in your region.
          </p>
          <div className="mt-6 max-w-xl"><GameSearch /></div>
          {!session && (
            <p className="mt-4">
              <Link href="/signup" className="btn">Start tracking your carts</Link>
            </p>
          )}
        </div>
        <ExampleCart />
      </section>

      {session && (
        <section className="mt-12 rounded-xl border border-line bg-surface p-5">
          <h2 className="text-xl font-bold">
            {collectionSummary(behind, carts.length)}
          </h2>
          <p className="mt-1"><Link href="/collection" className="underline">Go to my carts</Link></p>
          {myChanges.length > 0 && (
            <div className="mt-4">
              <h3 className="font-semibold">Recent changes to your games</h3>
              <div className="mt-2"><ChangeList changes={myChanges} empty="" /></div>
            </div>
          )}
        </section>
      )}

      <section className="mt-16">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-2xl font-bold">Latest from the sheet</h2>
          <Link href="/changes" className="underline">All recent changes</Link>
        </div>
        <div className="mt-4">
          <ChangeList changes={changes} empty="Nothing new yet — the daily check will list new revisions here." />
        </div>
      </section>
    </main>
  );
}

/** The hero's one memorable thing: a cartridge showing the difference a revision makes. */
function ExampleCart() {
  return (
    <figure aria-label="Example: two revisions of the same game" className="relative mx-auto w-full max-w-sm">
      <div className="cart border border-line p-6" style={{ ["--notch" as string]: "34px" }}>
        <p className="text-sm text-muted">Animal Crossing: New Horizons, Europe</p>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <div>
            <p className="code text-4xl font-extrabold">Rev 000</p>
            <p className="code text-muted">v1.0.0</p>
            <p className="mt-2 text-sm font-semibold text-newer">Large download needed</p>
          </div>
          <div>
            <p className="code text-4xl font-extrabold">Rev 009</p>
            <p className="code text-muted">v1.8.0</p>
            <p className="mt-2 text-sm font-semibold text-complete">Much newer on cart</p>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-sm text-muted">Same game, same box art, very different cartridges.</figcaption>
    </figure>
  );
}
