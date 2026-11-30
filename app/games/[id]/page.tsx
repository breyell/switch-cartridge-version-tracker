import Link from "next/link";
import { notFound } from "next/navigation";
import { VersionSection } from "@/components/VersionSection";
import { getSession } from "@/lib/auth/session";
import { getCollection, getWatchlist } from "@/lib/collection/collection";
import { getGroup, lastSync } from "@/lib/collection/queries";
import { getDb } from "@/lib/db/client";
import { formatDate } from "@/lib/format";

type Props = { params: Promise<{ id: string }> };

async function load(id: string) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? getGroup(getDb(), n) : null;
}

export async function generateMetadata({ params }: Props) {
  const g = await load((await params).id);
  return { title: g ? g.title : "Game not found" };
}

/** Every version of a game — Switch, Switch 2 Edition, + DLC bundles — one section each. */
export default async function GamePage({ params }: Props) {
  const db = getDb();
  const group = await load((await params).id);
  if (!group) notFound();
  const [synced, session] = await Promise.all([lastSync(db), getSession()]);
  const [owned, watches] = session
    ? await Promise.all([getCollection(db, session.user.id), getWatchlist(db, session.user.id)])
    : [[], []];
  const multiple = group.versions.length > 1;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <p className="text-sm text-muted">
        <Link href="/games" className="underline">Browse</Link>
      </p>
      <h1 className="mt-2 max-w-4xl text-3xl font-bold sm:text-4xl">{group.title}</h1>
      {multiple && (
        <nav aria-label="Versions" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {group.versions.map((v) => <a key={v.id} href={`#version-${v.id}`} className="underline">{v.label}</a>)}
        </nav>
      )}

      {!session && (
        <p className="mt-6">
          <Link href="/signup" className="underline">Create an account</Link> to track which revision you own and get an email when a newer one appears.
        </p>
      )}

      {group.versions.map((v, i) => (
        <VersionSection
          key={v.id}
          first={i === 0}
          version={v}
          title={group.title}
          signedIn={Boolean(session)}
          owned={owned.filter((c) => c.gameId === v.id)}
          watching={watches.filter((w) => w.gameId === v.id)}
        />
      ))}

      <p className="mt-10 text-sm text-muted">
        {synced ? `Data last synced ${formatDate(synced.finishedAt)}.` : "Not synced yet."} Spotted something wrong? The sheet’s maintainers take corrections.
      </p>
    </main>
  );
}
