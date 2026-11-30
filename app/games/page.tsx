import Link from "next/link";
import { GameSearch } from "@/components/GameSearch";
import { CompleteBadge, KeyCardTag } from "@/components/Badges";
import { getDb } from "@/lib/db/client";
import { PAGE_SIZE, searchGames } from "@/lib/collection/queries";
import type { Party, Platform } from "@/lib/sheet/types";

export const metadata = { title: "Browse games" };

type Params = { q?: string; platform?: string; party?: string; region?: string; complete?: string; page?: string };

/** "Nintendo Switch 2 Edition + Mega Dimensions" → "Switch 2 Edition"; duplicates dropped. */
const shortVersions = (labels: string[]) =>
  [...new Set(labels.map((l) => l.replace(/^Nintendo /, "").replace(/\s+\+.*$/, "")))].join(" · ");

const REGIONS = ["USA", "EUR", "JPN", "ASIA", "CHT", "KOR", "AUS"];

export default async function Browse({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const platform = p.platform === "switch1" || p.platform === "switch2" ? (p.platform as Platform) : undefined;
  const party = p.party === "first" || p.party === "third" ? (p.party as Party) : undefined;
  const page = Math.max(1, Number(p.page) || 1);
  const { games, total } = await searchGames(getDb(), {
    text: p.q, platform, party, region: p.region || undefined, hasComplete: p.complete === "1", page,
  });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageHref = (n: number) => `/games?${new URLSearchParams({ ...p, page: String(n) } as Record<string, string>)}`;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="text-3xl font-bold">Browse games</h1>
      <div className="mt-4 max-w-2xl"><GameSearch defaultValue={p.q} /></div>

      <form action="/games" method="get" className="mt-4 flex flex-wrap items-end gap-3 text-sm">
        {p.q && <input type="hidden" name="q" value={p.q} />}
        <label className="field">
          <span>Console</span>
          <select name="platform" defaultValue={platform ?? ""} className="input">
            <option value="">Both</option>
            <option value="switch1">Switch</option>
            <option value="switch2">Switch 2</option>
          </select>
        </label>
        <label className="field">
          <span>Publisher</span>
          <select name="party" defaultValue={party ?? ""} className="input">
            <option value="">Any</option>
            <option value="first">Nintendo</option>
            <option value="third">Third party / indie</option>
          </select>
        </label>
        <label className="field">
          <span>Region</span>
          <select name="region" defaultValue={p.region ?? ""} className="input">
            <option value="">Any</option>
            {REGIONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2">
          <input type="checkbox" name="complete" value="1" defaultChecked={p.complete === "1"} className="size-4" />
          Has a complete-on-cart revision
        </label>
        <button className="btn btn-quiet">Apply filters</button>
      </form>

      <p className="mt-6 text-muted" aria-live="polite">
        {total === 0 ? "No games match. Try a shorter name or fewer filters." : `${total.toLocaleString()} game${total === 1 ? "" : "s"}`}
      </p>
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {games.map((g) => (
          <li key={g.id}>
            <Link href={`/games/${g.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 no-underline hover:bg-surface">
              <span className="w-full min-w-0 font-semibold sm:w-auto sm:flex-1">{g.title}</span>
              <span className="text-sm text-muted">{shortVersions(g.versions.map((v) => v.label))}</span>
              <span className="code text-sm text-muted">{g.regions.join(" ")}</span>
              {g.keyCards !== "none" && <KeyCardTag some={g.keyCards === "some"} />}
              {g.hasComplete && <CompleteBadge />}
            </Link>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <nav aria-label="Pages" className="mt-6 flex items-center gap-4">
          {page > 1 && <Link href={pageHref(page - 1)} className="underline">Previous page</Link>}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages && <Link href={pageHref(page + 1)} className="underline">Next page</Link>}
        </nav>
      )}
    </main>
  );
}
