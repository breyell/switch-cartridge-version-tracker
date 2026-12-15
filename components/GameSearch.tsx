"use client";

import { useRouter } from "next/navigation";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import type { Suggestion } from "@/lib/collection/suggest";

/**
 * Search box with suggestions as you type (forgiving of typos; see lib/search/fuzzy.ts). It is
 * still a plain GET form, so search works without JavaScript and results are linkable.
 */
export function GameSearch({
  defaultValue = "",
  autoFocus = false,
  variant = "default",
  hiddenFields,
}: {
  defaultValue?: string;
  autoFocus?: boolean;
  variant?: "default" | "finder" | "hero";
  hiddenFields?: Record<string, string | undefined>;
}) {
  const router = useRouter();
  const listId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const [value, setValue] = useState(defaultValue);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const q = value.trim();
  // Suggestions apply the same filters the form submits, so each is one of the results Search shows.
  const filterQuery = new URLSearchParams(
    Object.entries(hiddenFields ?? {}).filter((e): e is [string, string] => Boolean(e[1])),
  ).toString();
  const showing = open && q.length >= 2 && items.length > 0;
  // The suggestions plus a last "See all results" row.
  const count = items.length + 1;

  // The input is uncontrolled so React never overwrites typing; pick up anything typed before the page finished loading.
  useEffect(() => {
    if (!inputRef.current) return;
    if (inputRef.current.value !== defaultValue) setValue(inputRef.current.value);
    if (document.activeElement === inputRef.current) setOpen(true);
  }, [defaultValue]);

  useEffect(() => {
    if (q.length < 2) {
      request.current?.abort();
      setItems([]);
      return;
    }
    const timer = setTimeout(async () => {
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}${filterQuery ? `&${filterQuery}` : ""}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          setItems(await res.json());
          setActive(-1);
        }
      } catch {
        // Aborted by newer typing, or offline: the form still submits normally.
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [q, filterQuery]);

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function choose(index: number) {
    close();
    if (index < items.length) router.push(items[index].href);
    else formRef.current?.requestSubmit();
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!items.length) return;
      e.preventDefault();
      setOpen(true);
      setActive((a) => (e.key === "ArrowDown" ? (a + 1) % count : a <= 0 ? count - 1 : a - 1));
    } else if (e.key === "Enter" && showing && active >= 0) {
      e.preventDefault();
      choose(active);
    } else if (e.key === "Escape" && showing) {
      e.preventDefault();
      close();
    }
  }

  const optionId = (i: number) => `${listId}-${i}`;
  const isFinder = variant === "finder";
  const isHero = variant === "hero";
  const isPill = isFinder || isHero;

  return (
    <form ref={formRef} action="/games" method="get" role="search" className={isPill ? "block" : "flex gap-2"}>
      {hiddenFields &&
        Object.entries(hiddenFields).map(([name, val]) =>
          val ? <input key={name} type="hidden" name={name} value={val} /> : null,
        )}
      <div className="relative min-w-0 flex-1">
        <label className="sr-only" htmlFor="q">Search games</label>
        <div
          className={
            isHero
              ? "flex items-center gap-2.5 rounded-full bg-surface p-1.5 pl-4 text-left text-ink shadow-[0_12px_32px_rgba(109,0,25,0.28)] transition focus-within:ring-3 focus-within:ring-white/75 sm:gap-3 sm:pl-5"
              : isFinder
                ? "flex items-center gap-3 rounded-full border border-line bg-surface px-4 py-3 text-muted transition focus-within:outline-2 focus-within:outline-action"
                : undefined
          }
        >
          {isPill && (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className={`size-5 shrink-0 ${isHero ? "text-muted" : "text-action-text"}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="10.5" cy="10.5" r="7.3" />
              <path d="m16 16 5 5" />
            </svg>
          )}
          <input
            id="q"
            name="q"
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showing}
            aria-controls={listId}
            aria-activedescendant={showing && active >= 0 ? optionId(active) : undefined}
            autoComplete="off"
            ref={inputRef}
            defaultValue={defaultValue}
            onChange={(e) => {
              setValue(e.target.value);
              setOpen(true);
              // The highlighted suggestion was for the old text; Enter now searches what's typed.
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onBlur={close}
            onKeyDown={onKeyDown}
            autoFocus={autoFocus}
            // Search matches cart codes as well as titles; say so everywhere the box appears.
            placeholder="Game title or cart code"
            className={
              isHero
                ? "w-full min-w-0 bg-transparent py-2 text-base text-ink placeholder:text-muted outline-none focus-visible:outline-none sm:text-[1.04rem]"
                : isFinder
                  ? "w-full min-w-0 bg-transparent text-base text-ink placeholder:text-muted outline-none focus-visible:outline-none"
                  : "input text-lg"
            }
          />
          {isHero && (
            <button className="shrink-0 cursor-pointer rounded-full bg-ink px-5 py-2.5 text-[0.95rem] font-bold text-surface transition-opacity hover:opacity-90 focus-visible:outline-bar sm:min-w-[6.4rem] sm:px-6">
              Search
            </button>
          )}
          {isFinder && (
            <button className="btn shrink-0 rounded-full px-4 py-1.5 text-sm">
              Search
            </button>
          )}
        </div>
        <ul
          id={listId}
          role="listbox"
          aria-label="Suggestions"
          hidden={!showing}
          className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-[70vh] overflow-auto rounded-2xl border border-line bg-surface py-1 text-left text-ink shadow-lg"
        >
          {items.map((s, i) => (
            <li
              key={s.href}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              // Keep focus in the box so the list doesn't close before the click lands.
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(i)}
              className={`cursor-pointer px-4 py-2 ${i === active ? "bg-action-soft text-action-text" : ""}`}
            >
              <span className="block font-semibold">{s.title}</span>
              <span className="block text-sm text-muted">
                {s.versions}
                {s.region && <> · {s.region}</>}
                {s.cartCode && <> · <span className="code">{s.cartCode}</span></>}
              </span>
            </li>
          ))}
          <li
            id={optionId(items.length)}
            role="option"
            aria-selected={active === items.length}
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => setActive(items.length)}
            onClick={() => choose(items.length)}
            className={`cursor-pointer border-t border-line px-4 py-2 text-sm text-action-text ${active === items.length ? "bg-action-soft" : ""}`}
          >
            See all results for “{q}”
          </li>
        </ul>
      </div>
      <p className="sr-only" aria-live="polite">{showing ? `${items.length} suggestion${items.length === 1 ? "" : "s"}, use the arrow keys to choose` : ""}</p>
      {!isPill && <button className="btn">Search</button>}
    </form>
  );
}
