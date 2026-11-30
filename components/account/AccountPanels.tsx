"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { deleteAccount, setEmailAlerts } from "@/lib/account/actions";
import { authClient } from "@/lib/auth/client";
import { FormError } from "../auth/FormShell";

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line py-6">
      <h2 className="text-lg font-bold">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function VerifyBanner({ email }: { email: string }) {
  const [sent, setSent] = useState(false);
  return (
    <div role="status" className="rounded-lg bg-newer-bg px-4 py-3 text-ink">
      <strong>Verify your email to get alerts.</strong> We sent a link to {email}.{" "}
      {sent ? (
        "A new link is on its way."
      ) : (
        <button
          className="underline"
          onClick={async () => {
            await authClient.sendVerificationEmail({ email, callbackURL: "/collection?verified=1" });
            setSent(true);
          }}
        >
          Send it again
        </button>
      )}
    </div>
  );
}

export function EmailAlertsPanel({ enabled: initial, verified }: { enabled: boolean; verified: boolean }) {
  const [enabled, setEnabled] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <Panel title="Email alerts">
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-5 accent-[var(--action)]"
          checked={enabled}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.checked;
            setEnabled(next);
            start(() => setEmailAlerts(next));
          }}
        />
        <span>
          Email me when a cart I own or watch gets a newer revision. At most one email a day.
          {!verified && <span className="block text-sm text-muted">Alerts start once your email is verified.</span>}
        </span>
      </label>
    </Panel>
  );
}

export function PasswordPanel() {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  return (
    <Panel title="Password">
      <form
        className="grid max-w-sm gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          setError(null);
          setDone(false);
          const { error } = await authClient.changePassword({
            currentPassword: String(f.get("current")),
            newPassword: String(f.get("next")),
            revokeOtherSessions: true,
          });
          if (error) return setError(error.message ?? "Couldn’t change the password.");
          form.reset();
          setDone(true);
        }}
      >
        <label className="field">
          <span>Current password</span>
          <input className="input" name="current" type="password" autoComplete="current-password" required />
        </label>
        <label className="field">
          <span>New password</span>
          <input className="input" name="next" type="password" autoComplete="new-password" minLength={10} required />
        </label>
        <FormError message={error} />
        {done && <p role="status">Password changed. Other devices have been logged out.</p>}
        <button className="btn justify-self-start">Change password</button>
      </form>
    </Panel>
  );
}

type Passkey = { id: string; name?: string | null; createdAt: Date | string };

export function PasskeysPanel({ verified }: { verified: boolean }) {
  const [keys, setKeys] = useState<Passkey[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = async () => setKeys(((await authClient.passkey.listUserPasskeys()).data as Passkey[] | null) ?? []);
  useEffect(() => void load(), []);
  return (
    <Panel title="Passkeys">
      <p className="text-muted">Log in with your fingerprint, face or a security key instead of a password.</p>
      <ul className="mt-3 grid gap-2">
        {keys?.map((k) => (
          <li key={k.id} className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
            <span>
              {k.name || "Passkey"} <span className="text-sm text-muted">added {new Date(k.createdAt).toLocaleDateString()}</span>
            </span>
            <button
              className="text-sm text-danger underline"
              onClick={async () => {
                await authClient.passkey.deletePasskey({ id: k.id });
                await load();
              }}
            >
              Remove
            </button>
          </li>
        ))}
        {keys?.length === 0 && <li className="text-sm text-muted">No passkeys yet.</li>}
      </ul>
      <FormError message={error} />
      {!verified && <p className="mt-3 text-sm text-muted">Verify your email first — then you can add a passkey.</p>}
      <button
        className="btn btn-quiet mt-3"
        disabled={!verified}
        onClick={async () => {
          setError(null);
          const res = await authClient.passkey.addPasskey({ name: navigator.platform || "Passkey" });
          if (res?.error) return setError("The passkey wasn’t added. Try again.");
          await load();
        }}
      >
        Add a passkey
      </button>
    </Panel>
  );
}

export function SignOutPanel() {
  const router = useRouter();
  return (
    <Panel title="Log out">
      <button
        className="btn btn-quiet"
        onClick={async () => {
          await authClient.signOut();
          router.push("/");
          router.refresh();
        }}
      >
        Log out
      </button>
    </Panel>
  );
}

export function DeletePanel() {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  return (
    <Panel title="Delete account">
      <p className="text-muted">Permanently deletes your account, your carts and your watchlist. This can’t be undone.</p>
      {confirming ? (
        <div className="mt-3 flex gap-3">
          <button className="btn btn-danger" disabled={pending} onClick={() => start(() => deleteAccount())}>
            {pending ? "Deleting…" : "Yes, delete everything"}
          </button>
          <button className="btn btn-quiet" onClick={() => setConfirming(false)}>Keep my account</button>
        </div>
      ) : (
        <button className="btn btn-quiet mt-3 text-danger" onClick={() => setConfirming(true)}>Delete account</button>
      )}
    </Panel>
  );
}
