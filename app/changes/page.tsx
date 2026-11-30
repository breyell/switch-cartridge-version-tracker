import { ChangeList } from "@/components/ChangeList";
import { lastSync, recentChanges } from "@/lib/collection/queries";
import { getDb } from "@/lib/db/client";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Recent changes" };

export default async function Changes() {
  const db = getDb();
  const [changes, synced] = await Promise.all([recentChanges(db, 200), lastSync(db)]);
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8">
      <h1 className="text-3xl font-bold">Recent changes</h1>
      <p className="mt-2 text-muted">
        New revisions and regions spotted in the sheet. Checked once a day{synced ? `, last on ${formatDate(synced.finishedAt)}` : ""}.
      </p>
      <div className="mt-6">
        <ChangeList changes={changes} empty="No changes recorded yet. The first daily check records what’s already on the sheet." />
      </div>
    </main>
  );
}
