"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const KEY = "browse:last";

/** Remembers the Browse URL being viewed (search, filters, page), so a game page can link back to it. */
export function RememberBrowse({ href }: { href: string }) {
  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, href);
    } catch {
      // Storage off (private mode): the back link falls back to plain Browse.
    }
  }, [href]);
  return null;
}

/**
 * The game page's way back. It returns to the visitor's last Browse search in this tab when there
 * is one, and to the full game list otherwise. The server renders the plain link; the remembered
 * search replaces it after hydration.
 */
export function BackToBrowse() {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(KEY);
      if (saved?.startsWith("/games")) setHref(saved);
    } catch {
      // Keep the plain link.
    }
  }, []);

  return (
    <Link
      href={href ?? "/games"}
      className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold text-ink no-underline transition-colors hover:border-action hover:text-action-text"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m15 6-6 6 6 6" />
      </svg>
      {href && href !== "/games" ? "Back to results" : "Browse games"}
    </Link>
  );
}
