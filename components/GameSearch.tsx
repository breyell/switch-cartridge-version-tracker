"use client";

import { useRouter } from "next/navigation";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { versionHref } from "@/lib/collection/links";

type Suggestion = { id: number; title: string; versions: string };

/**
 * Search box with suggestions as you type (forgiving of typos; see lib/search/fuzzy.ts). It is
 * still a plain GET form, so search works without JavaScript and results are linkable.
 */
export function GameSearch({ defaultValue = "", autoFocus = false }: { defaultValue?: string; autoFocus?: boolean }) {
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
  const showing = open && q.length >= 2 && items.length > 0;
  // The suggestions plus a last "See all results" row.
  const count = items.length + 1;

  // The input is uncontrolled so React never overwrites typing; pick up anything typed before the page finished loading.
  useEffect(() => {
    if (inputRef.current && inputRef.current.value !== defaultValue) setValue(inputRef.current.value);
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
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        if (res.ok) {
          setItems(await res.json());
          setActive(-1);
        }
      } catch {
        // Aborted by newer typing, or offline: the form still submits normally.
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [q]);

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function choose(index: number) {
    close();
    if (index < items.length) router.push(versionHref(items[index].id));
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

  return (
    <form ref={formRef} action="/games" method="get" role="search" className="flex gap-2">
      <div className="relative min-w-0 flex-1">
        <label className="sr-only" htmlFor="q">Search games</label>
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
          placeholder="Search by game name"
          className="input text-lg"
        />
        <ul
          id={listId}
          role="listbox"
          aria-label="Suggestions"
          hidden={!showing}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-[70vh] overflow-auto rounded-lg border border-line bg-surface py-1 shadow-lg"
        >
          {items.map((s, i) => (
            <li
              key={s.id}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              // Keep focus in the box so the list doesn't close before the click lands.
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(i)}
              className={`cursor-pointer px-3 py-2 ${i === active ? "bg-paper" : ""}`}
            >
              <span className="block font-semibold">{s.title}</span>
              <span className="block text-sm text-muted">{s.versions}</span>
            </li>
          ))}
          <li
            id={optionId(items.length)}
            role="option"
            aria-selected={active === items.length}
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => setActive(items.length)}
            onClick={() => choose(items.length)}
            className={`cursor-pointer border-t border-line px-3 py-2 text-sm text-action ${active === items.length ? "bg-paper" : ""}`}
          >
            See all results for “{q}”
          </li>
        </ul>
      </div>
      <p className="sr-only" aria-live="polite">{showing ? `${items.length} suggestion${items.length === 1 ? "" : "s"}, use the arrow keys to choose` : ""}</p>
      <button className="btn">Search</button>
    </form>
  );
}
