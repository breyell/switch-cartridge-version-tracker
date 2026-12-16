import Link from "next/link";
import { redirect } from "next/navigation";
import { CompleteBadge, DownloadBadge, KeyCardTag } from "@/components/Badges";
import { BoxThumb } from "@/components/BoxThumb";
import { BrowseFilters } from "@/components/BrowseFilters";
import { RememberBrowse } from "@/components/BrowseReturn";
import { GameSearch } from "@/components/GameSearch";
import { HeroCartFan } from "@/components/HeroCartFan";
import { ChevronRightIcon } from "@/components/StatusIcons";
import { clampPage, parseBrowseParams, type RawParam } from "@/lib/collection/browse-params";
import { enrichBrowseGames, getShowcaseCarts } from "@/lib/collection/finder";
import { PAGE_SIZE, searchGames } from "@/lib/collection/queries";
import { browseRowHref } from "@/lib/collection/links";
import { getDb } from "@/lib/db/client";
import { shortVersions } from "@/lib/sheet/family";
import { formatSoftwareVersion } from "@/lib/sheet/format";
import type { Platform } from "@/lib/sheet/types";

export const metadata = { title: "Browse games" };

type Params = { q?: string; platform?: string; party?: string; region?: string; complete?: string; page?: string };
type RawParams = Partial<Record<keyof Params, RawParam>>;

const REGIONS = ["USA", "EUR", "JPN", "ASIA", "CHT", "KOR", "AUS"];

const PLATFORMS: { value: Platform | undefined; label: string }[] = [
  { value: undefined, label: "All" },
  { value: "switch1", label: "Switch" },
  { value: "switch2", label: "Switch 2" },
];

export default async function Browse({ searchParams }: { searchParams: Promise<RawParams> }) {
  const raw = await searchParams;
  // Repeated keys (?q=a&q=b) arrive as arrays; junk pages and regions fall back to defaults.
  const p = parseBrowseParams((k) => raw[k as keyof Params]);
  const { platform, party, region, regionParam, defaultRegion, complete } = p;
  // The region as written into links: left out when it's the default.
  const regionLink = regionParam === defaultRegion ? undefined : regionParam;

  const db = getDb();
  const [{ games: rawGames, total }, showcaseCarts] = await Promise.all([
    searchGames(db, { text: p.q, platform, party, region, hasComplete: complete, page: p.page }),
    getShowcaseCarts(db, 3),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = clampPage(p.page, total, PAGE_SIZE);

  const buildHref = (overrides: Partial<Record<keyof Params, string | undefined>>) => {
    const next = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      q: p.q,
      platform: platform,
      party: party,
      region: regionLink,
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

  // Past the last page (e.g. a stale link after the filters narrowed): go to the last real page.
  if (page !== p.page) redirect(buildHref({}));
  const games = await enrichBrowseGames(db, rawGames, { platform, region, hasComplete: complete });

  const hasQuery = Boolean(p.q?.trim());
  const activeFilters = [platform, party, complete, regionParam !== defaultRegion].filter(Boolean).length;
  const resetHref = activeFilters
    ? buildHref({ platform: undefined, party: undefined, region: undefined, complete: undefined, page: undefined })
    : null;
  const resultHeading = hasQuery
    ? `${total.toLocaleString()} ${total === 1 ? "match" : "matches"}`
    : "Browse games";

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-5 sm:py-10">
      <RememberBrowse href={buildHref({})} />
      {/* Switch Red Finder hero */}
      <section className="relative pt-1 pb-5 sm:pt-3 sm:pb-11">
        <div className="relative z-10 w-full sm:w-[62%]">
          <h1 className="max-w-[65%] font-display text-[clamp(1.75rem,5.2vw,3.35rem)] font-extrabold leading-[1.08] tracking-[-0.036em] text-balance sm:max-w-none">
            Check a cartridge
          </h1>
          <p className="mt-1.5 w-[64%] text-[0.95rem] leading-snug text-muted sm:mt-2 sm:w-auto sm:text-lg">
            Search by title or cart code to find the latest print for Switch or Switch 2.
          </p>
          <div className="mt-4 sm:mt-6">
            <GameSearch
              defaultValue={p.q}
              variant="finder"
              hiddenFields={{
                platform,
                party,
                region: regionLink,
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

      {/* Secondary filters: apply on change; folded behind a button on phones */}
      {/* Keyed by the applied filters: the controls are uncontrolled, so after Reset or Back they
          must remount to show what the URL applies, not what was last picked. */}
      <BrowseFilters key={buildHref({ page: undefined })} activeCount={activeFilters} resetHref={resetHref}>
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
      </BrowseFilters>

      {/* Finder results panel */}
      <div className="panel mt-4 overflow-hidden">
        {games.length > 0 ? (
          <ul className="divide-y divide-line">
            {games.map((g) => (
              <li key={g.id}>
                <Link
                  href={browseRowHref(g)}
                  // Phones: badges drop under the title so it keeps the row's width. From sm: one line.
                  className="group grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3.5 gap-y-2 px-4 py-3.5 text-left leading-snug no-underline transition-colors hover:bg-action-soft sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:items-center sm:gap-x-4 sm:px-5"
                >
                  <BoxThumb
                    boxImage={g.boxImage}
                    platform={g.primaryPlatform}
                    title={g.title}
                    className="row-span-2 w-10 shrink-0 sm:row-span-1 sm:w-11"
                    transitionName={`game-box-${g.primaryId}`}
                  />

                  <span className="min-w-0 flex-1">
                    {/* Titles wrap to two lines rather than truncating to "Th…" on phones. */}
                    <strong className="line-clamp-2 text-[1.03rem] font-bold text-ink group-hover:text-action-text sm:line-clamp-1">
                      {g.title}
                    </strong>
                    <span className="mt-0.5 block text-[0.86rem] text-muted sm:truncate">
                      {shortVersions(g.versions.map((v) => v.label))}
                      {g.regions.length > 0 && <> · {g.regions.join(" ")}</>}
                      {g.cartCode && (
                        <>
                          {" · "}
                          <span className="code break-all sm:break-normal">{g.cartCode}</span>
                        </>
                      )}
                    </span>
                  </span>

                  <RowFacts g={g} className="col-start-2 flex flex-wrap items-center gap-x-2 gap-y-1 sm:col-start-auto sm:justify-end md:flex-nowrap" />
                  <ChevronRightIcon className="hidden size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-action-text sm:block" />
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

/** The revision shown and its badges, scoped to the edition and region the row describes. */
function RowFacts({ g, className }: { g: Awaited<ReturnType<typeof enrichBrowseGames>>[number]; className: string }) {
  const version = formatSoftwareVersion(g.shownVersion);
  const needsDownload = !g.shownComplete && g.shownKeyCards !== "all" && Boolean(g.latestRevision);
  if (!g.latestRevision && !version && g.shownKeyCards === "none" && !g.shownComplete) return null;
  return (
    <span className={className}>
      {g.latestRevision && (
        <b className="code whitespace-nowrap text-[0.98rem] font-extrabold text-ink group-hover:text-action-text">
          {g.shownRegion && <span className="mr-1 text-[0.8rem] font-bold text-muted">{g.shownRegion}</span>}
          Rev {g.latestRevision}
        </b>
      )}
      {version && (
        <span title={version} className="code max-w-[11rem] truncate text-[0.86rem] font-semibold text-muted">
          {version}
        </span>
      )}
      {g.shownKeyCards !== "none" && <KeyCardTag some={g.shownKeyCards === "some"} />}
      {g.shownKeyCards === "all" && g.shownDownloadSize && (
        <span className="inline-flex items-center rounded-full border border-line px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap text-muted">
          {g.shownDownloadSize} download
        </span>
      )}
      {g.shownComplete ? <CompleteBadge /> : needsDownload ? <DownloadBadge size={g.shownDownloadSize} /> : null}
    </span>
  );
}
