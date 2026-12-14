import Link from "next/link";
import { CompleteBadge, KeyCardTag } from "@/components/Badges";
import { BoxThumb } from "@/components/BoxThumb";
import { GameSearch } from "@/components/GameSearch";
import { HeroCartFan } from "@/components/HeroCartFan";
import { ChevronRightIcon } from "@/components/StatusIcons";
import { enrichBrowseGames, getShowcaseCarts } from "@/lib/collection/finder";
import { PAGE_SIZE, searchGames } from "@/lib/collection/queries";
import { getDb } from "@/lib/db/client";
import { shortVersions } from "@/lib/sheet/family";
import type { Party, Platform } from "@/lib/sheet/types";

export const metadata = { title: "Browse games" };

type Params = { q?: string; platform?: string; party?: string; region?: string; complete?: string; page?: string };

const REGIONS = ["USA", "EUR", "JPN", "ASIA", "CHT", "KOR", "AUS"];

const PLATFORMS: { value: Platform | undefined; label: string }[] = [
  { value: undefined, label: "All" },
  { value: "switch1", label: "Switch" },
  { value: "switch2", label: "Switch 2" },
];

export default async function Browse({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const platform = p.platform === "switch1" || p.platform === "switch2" ? (p.platform as Platform) : undefined;
  const party = p.party === "first" || p.party === "third" ? (p.party as Party) : undefined;
  const regionParam = p.region === undefined ? "USA" : p.region;
  const region = regionParam === "all" || regionParam === "" ? undefined : regionParam;
  const complete = p.complete === "1";
  const page = Math.max(1, Number(p.page) || 1);

  const db = getDb();
  const [{ games: rawGames, total }, showcaseCarts] = await Promise.all([
    searchGames(db, { text: p.q, platform, party, region, hasComplete: complete, page }),
    getShowcaseCarts(db, 3),
  ]);
  const games = await enrichBrowseGames(db, rawGames, { platform, region });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const buildHref = (overrides: Partial<Record<keyof Params, string | undefined>>) => {
    const next = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      q: p.q,
      platform: platform,
      party: party,
      region: regionParam === "USA" ? undefined : regionParam || "all",
      complete: complete ? "1" : undefined,
      page: page > 1 ? String(page) : undefined,
      ...overrides,
    };
    for (const [k, v] of Object.entries(merged)) {
      if (v) next.set(k, v);
    }
    const qs = next.toString();
    return `/games${qs ? `?${qs}` : ""}`;
  };

  const hasQuery = Boolean(p.q?.trim());
  const hasSecondaryFilters = Boolean(party || complete || regionParam !== "USA");
  const resultHeading = hasQuery
    ? `${total.toLocaleString()} ${total === 1 ? "match" : "matches"}`
    : "Browse games";

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10">
      {/* Switch Red Finder hero */}
      <section className="relative pt-2 pb-8 sm:pt-3 sm:pb-11">
        <div className="relative z-10 w-full sm:w-[62%]">
          <h1 className="max-w-[65%] font-display text-[clamp(2rem,5.2vw,3.35rem)] font-extrabold leading-[1.08] tracking-[-0.036em] text-balance sm:max-w-none">
            Check a cartridge
          </h1>
          <p className="mt-2 w-[64%] text-[0.98rem] text-muted sm:w-auto sm:text-lg">
            Find the latest print for Switch or Switch 2.
          </p>
          <div className="mt-6">
            <GameSearch
              defaultValue={p.q}
              variant="finder"
              hiddenFields={{
                platform,
                party,
                region: regionParam === "USA" ? undefined : regionParam || "all",
                complete: complete ? "1" : undefined,
              }}
            />
          </div>
        </div>
        <HeroCartFan carts={showcaseCarts} />
      </section>

      {/* Results header + platform pill toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2
            className="font-display text-[1.45rem] font-extrabold leading-tight tracking-[-0.032em]"
            aria-live="polite"
          >
            {resultHeading}
          </h2>
          {!hasQuery && total > 0 && (
            <span className="text-sm text-muted">
              {total.toLocaleString()} {total === 1 ? "game" : "games"}
            </span>
          )}
        </div>

        <div
          role="group"
          aria-label="Platform"
          className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-line bg-surface p-[3px]"
        >
          {PLATFORMS.map((item) => {
            const active = platform === item.value;
            return (
              <Link
                key={item.label}
                href={buildHref({ platform: item.value, page: undefined })}
                aria-current={active ? "page" : undefined}
                className={`rounded-full px-4 py-1.5 text-[0.88rem] font-bold whitespace-nowrap no-underline transition-colors ${
                  active
                    ? "bg-action text-action-ink"
                    : "text-ink hover:bg-action-soft hover:text-action-text"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </div>

      {/* Compact secondary filters */}
      <form
        action="/games"
        method="get"
        className="mt-4 flex flex-wrap items-end gap-3 text-sm"
      >
        {p.q && <input type="hidden" name="q" value={p.q} />}
        {platform && <input type="hidden" name="platform" value={platform} />}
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
          <select name="region" defaultValue={region ?? "all"} className="input">
            <option value="all">Any</option>
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2">
          <input type="checkbox" name="complete" value="1" defaultChecked={complete} className="size-4 accent-action" />
          Has a complete-on-cart revision
        </label>
        <button className="btn btn-quiet rounded-full px-4">Apply filters</button>
        {hasSecondaryFilters && (
          <Link
            href={buildHref({ party: undefined, region: undefined, complete: undefined, page: undefined })}
            className="pb-2 text-sm font-semibold text-action-text no-underline hover:underline"
          >
            Reset
          </Link>
        )}
      </form>

      {/* Finder results panel */}
      <div className="panel mt-4 overflow-hidden">
        {games.length > 0 ? (
          <ul className="divide-y divide-line">
            {games.map((g) => (
              <li key={g.id}>
                <Link
                  href={`/games/${g.primaryId}`}
                  className="group flex items-center gap-3.5 px-4 py-3.5 text-left leading-snug no-underline transition-colors hover:bg-action-soft sm:gap-4 sm:px-5"
                >
                  <BoxThumb
                    boxImage={g.boxImage}
                    platform={g.primaryPlatform}
                    title={g.title}
                    className="w-10 shrink-0 sm:w-11"
                    transitionName={`game-box-${g.primaryId}`}
                  />

                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-[1.03rem] font-bold text-ink group-hover:text-action-text">
                      {g.title}
                    </strong>
                    <span className="mt-0.5 block truncate text-[0.86rem] text-muted">
                      {shortVersions(g.versions.map((v) => v.label))}
                      {g.regions.length > 0 && <> · {g.regions.join(" ")}</>}
                      {g.cartCode && (
                        <>
                          {" · "}
                          <span className="code">{g.cartCode}</span>
                        </>
                      )}
                    </span>
                  </span>

                  <span className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    {g.keyCards !== "none" && <KeyCardTag some={g.keyCards === "some"} />}
                    {g.hasComplete && <CompleteBadge />}
                    {g.latestRevision && (
                      <b className="code whitespace-nowrap text-[0.98rem] font-extrabold text-ink group-hover:text-action-text">
                        Rev {g.latestRevision}
                      </b>
                    )}
                    <ChevronRightIcon className="hidden size-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-action-text sm:block" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-6 text-muted">
            No games match{region ? ` in ${region}` : ""}. Try another title, cart code, or{" "}
            {region ? (
              <Link href={buildHref({ region: "all", page: undefined })} className="font-semibold text-action-text underline">
                search all regions
              </Link>
            ) : (
              "fewer filters"
            )}
            .
          </p>
        )}
      </div>

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-6 flex items-center justify-between gap-4 text-sm">
          <div>
            {page > 1 && (
              <Link href={buildHref({ page: String(page - 1) })} className="btn btn-quiet rounded-full px-4">
                Previous page
              </Link>
            )}
          </div>
          <span className="text-muted">
            Page {page} of {pages}
          </span>
          <div>
            {page < pages && (
              <Link href={buildHref({ page: String(page + 1) })} className="btn btn-quiet rounded-full px-4">
                Next page
              </Link>
            )}
          </div>
        </nav>
      )}
    </main>
  );
}
