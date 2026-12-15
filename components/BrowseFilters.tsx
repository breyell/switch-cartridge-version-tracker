"use client";

import Link from "next/link";
import { type ReactNode, useId, useRef, useState } from "react";

/**
 * Browse's secondary filters. Each one applies as soon as it changes, like the platform pills, so
 * nothing sits half-applied. On phones the set folds behind a "Filters" button to keep results in
 * the first screen; from `sm` up it is always shown. Without JavaScript it is a plain form with a
 * submit button.
 */
export function BrowseFilters({
  activeCount,
  resetHref,
  children,
}: {
  /** How many filters differ from the defaults, shown on the mobile toggle. */
  activeCount: number;
  /** Clears every filter but keeps the search text. */
  resetHref: string | null;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const panelId = useId();

  return (
    <div className="mt-3 sm:mt-4">
      <div className="flex items-center gap-3 sm:hidden">
        <button
          type="button"
          data-js-only
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="btn btn-quiet rounded-full px-4 py-1.5 text-sm"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          Filters{activeCount > 0 && <span className="text-action-text"> · {activeCount}</span>}
        </button>
        {resetHref && (
          <Link href={resetHref} className="text-sm font-semibold text-action-text no-underline hover:underline">
            Reset filters
          </Link>
        )}
      </div>
      <form
        ref={formRef}
        id={panelId}
        action="/games"
        method="get"
        // Every control applies on change; a select or checkbox never waits for a button.
        onChange={() => formRef.current?.requestSubmit()}
        data-filters
        className={`${open ? "flex" : "hidden"} mt-3 flex-wrap items-end gap-3 text-sm sm:mt-0 sm:flex`}
      >
        {children}
        <noscript>
          {/* Without JavaScript the toggle can't open the form, so show it, with a submit button. */}
          <style>{"[data-filters]{display:flex!important}[data-js-only]{display:none!important}"}</style>
          <button className="btn btn-quiet rounded-full px-4">Apply filters</button>
        </noscript>
        {resetHref && (
          <Link href={resetHref} className="hidden pb-2 text-sm font-semibold text-action-text no-underline hover:underline sm:inline">
            Reset filters
          </Link>
        )}
      </form>
    </div>
  );
}
