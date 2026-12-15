"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

type NavItem = { href: string; label: string };

/**
 * Main navigation. From `sm` up the links sit in the bar. On phones only the primary action stays
 * in the bar (Sign up or Account) and the rest fold into a menu, so the header stays one row.
 */
export function HeaderNav({ links, signedIn }: { links: NavItem[]; signedIn: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const isActive = (href: string) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

  // Close the menu after navigating.
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const primary = signedIn ? (
    <Link
      href="/account"
      aria-label="Account"
      aria-current={isActive("/account") ? "page" : undefined}
      title="Account"
      className={`inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-2.5 py-1 text-sm no-underline transition-colors focus-visible:outline-bar-ink ${
        isActive("/account") ? "border-bar-ink bg-bar-ink/15" : "border-bar-ink/75 hover:border-bar-ink hover:bg-bar-ink/10"
      }`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21v-2a8 6 0 0 1 16 0v2" />
      </svg>
      <span className="hidden sm:inline">Account</span>
    </Link>
  ) : (
    <Link
      href="/signup"
      className="whitespace-nowrap rounded-full bg-bar-ink px-4 py-1.5 text-sm font-bold text-[#d30416] no-underline transition-opacity hover:opacity-95 focus-visible:outline-bar-ink"
    >
      Sign up
    </Link>
  );

  return (
    <nav aria-label="Main" className="flex items-center gap-x-5 text-[0.94rem] font-semibold">
      {/* Without JavaScript the menu can't open, so the inline links show on phones too. */}
      <noscript>
        <style>{".site-header>div,nav[aria-label=Main]{flex-wrap:wrap;row-gap:.5rem}[data-nav-links]{display:flex!important}[data-nav-toggle]{display:none!important}"}</style>
      </noscript>
      <div data-nav-links className="hidden items-center gap-x-5 sm:flex">
        {links.map(({ href, label }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`whitespace-nowrap border-b-2 py-1 no-underline transition-colors focus-visible:outline-bar-ink ${
                active ? "border-current" : "border-transparent hover:border-current/80"
              }`}
            >
              {label}
            </Link>
          );
        })}
      </div>

      {primary}

      <button
        ref={triggerRef}
        type="button"
        data-nav-toggle
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={open ? "Close menu" : "Menu"}
        onClick={() => setOpen((o) => !o)}
        className="-mr-1.5 inline-flex size-9 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-bar-ink/10 focus-visible:outline-bar-ink sm:hidden"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>

      <ul
        id={menuId}
        hidden={!open}
        className="absolute inset-x-0 top-full z-40 border-t border-bar-ink/20 bg-bar px-4 pb-3 shadow-[0_12px_24px_rgba(109,0,25,0.25)] sm:hidden"
      >
        {links.map(({ href, label }) => {
          const active = isActive(href);
          return (
            <li key={href}>
              <Link
                href={href}
                // Close on every tap: the pathname effect misses links to the page already open.
                onClick={() => setOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`flex items-center justify-between border-b border-bar-ink/15 py-3 text-base no-underline focus-visible:outline-bar-ink ${
                  active ? "font-extrabold" : ""
                }`}
              >
                {label}
                {active && <span aria-hidden="true" className="size-1.5 rounded-full bg-bar-ink" />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
