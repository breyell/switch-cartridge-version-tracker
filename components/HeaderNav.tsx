"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavItem = { href: string; label: string };

export function HeaderNav({ links, signedIn }: { links: NavItem[]; signedIn: boolean }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

  return (
    <nav aria-label="Main" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.94rem] font-semibold">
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
      {signedIn ? (
        <Link
          href="/account"
          aria-label="Account"
          aria-current={isActive("/account") ? "page" : undefined}
          title="Account"
          className={`inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-2.5 py-1 text-sm no-underline transition-colors focus-visible:outline-bar-ink ${
            isActive("/account") ? "border-bar-ink bg-bar-ink/15" : "border-bar-ink/75 hover:border-bar-ink hover:bg-bar-ink/10"
          }`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-4 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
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
      )}
    </nav>
  );
}
