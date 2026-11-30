"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { TurnstileWidget } from "../TurnstileWidget";
import { FormError } from "./FormShell";
import { useCaptcha } from "./useCaptcha";

export function LoginForm({ siteKey }: { siteKey: string }) {
  const router = useRouter();
  const captcha = useCaptcha();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const done = () => {
    router.push("/collection");
    router.refresh();
  };

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const { error } = await authClient.signIn.email({
      email: String(f.get("email")),
      password: String(f.get("password")),
      fetchOptions: captcha.fetchOptions(),
    });
    setBusy(false);
    captcha.reset();
    if (error) return setError(error.status === 401 ? "That email and password don’t match an account." : (error.message ?? "Couldn’t log in."));
    done();
  }

  async function withPasskey() {
    setError(null);
    const res = await authClient.signIn.passkey();
    if (res?.error) return setError("Passkey sign-in didn’t complete. Try again, or use your password.");
    done();
  }

  return (
    <div className="grid gap-6">
      <button type="button" className="btn btn-quiet" onClick={withPasskey}>Log in with a passkey</button>
      <form onSubmit={onSubmit} className="grid gap-4 border-t border-line pt-6">
        <label className="field">
          <span>Email</span>
          <input className="input" name="email" type="email" autoComplete="email webauthn" required />
        </label>
        <label className="field">
          <span>Password</span>
          <input className="input" name="password" type="password" autoComplete="current-password" required />
        </label>
        <TurnstileWidget siteKey={siteKey} onToken={captcha.setToken} resetKey={captcha.resetKey} />
        <FormError message={error} />
        <button className="btn" disabled={busy || !captcha.token}>{busy ? "Logging in…" : "Log in"}</button>
      </form>
      <p className="text-sm text-muted">
        <Link href="/forgot-password" className="underline">Forgot your password?</Link>{" "}New here?{" "}
        <Link href="/signup" className="underline">Create an account</Link>
      </p>
    </div>
  );
}
