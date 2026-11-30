import Link from "next/link";

export default async function Unsubscribed({ searchParams }: { searchParams: Promise<{ invalid?: string }> }) {
  const { invalid } = await searchParams;
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-2xl font-semibold">{invalid ? "That link didn’t work" : "You’re unsubscribed"}</h1>
      <p className="mt-3 text-[var(--muted)]">
        {invalid
          ? "The unsubscribe link is invalid or expired. You can turn email alerts off from your account settings."
          : "You won’t get any more revision alert emails. You can turn them back on any time in your account settings."}
      </p>
      <Link href="/account" className="mt-6 inline-block underline">Account settings</Link>
    </main>
  );
}
