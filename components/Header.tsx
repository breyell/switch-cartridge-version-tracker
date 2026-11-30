import Link from "next/link";
import { SITE_NAME } from "@/lib/auth/auth";
import { getSession } from "@/lib/auth/session";

export async function Header() {
  const session = await getSession();
  const links = session
    ? [["/games", "Browse"], ["/changes", "Recent changes"], ["/collection", "My carts"], ["/watchlist", "Watchlist"], ["/account", "Account"]]
    : [["/games", "Browse"], ["/changes", "Recent changes"], ["/login", "Log in"]];
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <Link href="/" className="mr-auto text-lg font-bold no-underline">
          {SITE_NAME}
        </Link>
        <nav aria-label="Main" className="flex flex-wrap gap-x-5 gap-y-1 text-[0.95rem]">
          {links.map(([href, label]) => (
            <Link key={href} href={href} className="no-underline hover:underline">
              {label}
            </Link>
          ))}
          {!session && (
            <Link href="/signup" className="font-semibold text-action no-underline hover:underline">
              Sign up
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
