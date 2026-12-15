import Link from "next/link";
import { HeaderNav } from "@/components/HeaderNav";
import { SITE_NAME } from "@/lib/auth/auth";
import { getSession } from "@/lib/auth/session";

export async function Header() {
  const session = await getSession();
  const links = session
    ? [
        { href: "/games", label: "Browse" },
        { href: "/collection", label: "My carts" },
        { href: "/changes", label: "Recent changes" },
      ]
    : [
        { href: "/games", label: "Browse" },
        { href: "/changes", label: "Recent changes" },
        { href: "/login", label: "Log in" },
      ];

  return (
    <header className="site-header relative z-30 bg-bar text-bar-ink">
      <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-x-4 px-4 py-2.5 sm:min-h-16 sm:gap-x-6 sm:py-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 font-display text-[1.35rem] font-extrabold leading-none tracking-[-0.04em] whitespace-nowrap no-underline focus-visible:outline-bar-ink"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-[1.35em] w-[1.22em] shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              fill="currentColor"
              stroke="none"
              fillRule="evenodd"
              d="M4 1h12l5 5v15q0 2-2 2H4q-2 0-2-2V3q0-2 2-2ZM5 5v11h13V7l-2-2Zm4 14 2.5 2 2.5-2Z"
            />
            <path d="M9 8v5m-2.5-2.5h5m3-1h.2m-1 3h.2" strokeWidth="1.8" />
          </svg>
          {SITE_NAME}
        </Link>
        <HeaderNav links={links} signedIn={Boolean(session)} />
      </div>
    </header>
  );
}
