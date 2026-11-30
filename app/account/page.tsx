import {
  DeletePanel, EmailAlertsPanel, PasskeysPanel, PasswordPanel, SignOutPanel, VerifyBanner,
} from "@/components/account/AccountPanels";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { emailAlertsEnabled } from "@/lib/notify/prefs";

export const metadata = { title: "Account" };

export default async function AccountPage() {
  const me = await requireUser();
  const enabled = await emailAlertsEnabled(getDb(), me.id);
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <h1 className="text-3xl font-bold">Account</h1>
      <p className="mt-1 text-muted">{me.email}</p>
      {!me.emailVerified && <div className="mt-6"><VerifyBanner email={me.email} /></div>}
      <div className="mt-6">
        <EmailAlertsPanel enabled={enabled} verified={me.emailVerified} />
        <PasskeysPanel verified={me.emailVerified} />
        <PasswordPanel />
        <SignOutPanel />
        <DeletePanel />
      </div>
    </main>
  );
}
