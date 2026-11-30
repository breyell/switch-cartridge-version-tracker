import { confirmUnsubscribe } from "@/lib/notify/unsubscribe-action";

export const metadata = { title: "Stop alert emails" };

export default async function Unsubscribe({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-2xl font-semibold">Stop revision alert emails?</h1>
      <p className="mt-3 text-muted">You’ll stop getting emails about new cartridge revisions. Your carts and watchlist stay as they are.</p>
      <form action={confirmUnsubscribe} className="mt-6">
        <input type="hidden" name="token" value={token} />
        <button className="btn">Stop alert emails</button>
      </form>
    </main>
  );
}
