"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { TurnstileWidget } from "../TurnstileWidget";
import { FormError } from "./FormShell";
import { useCaptcha } from "./useCaptcha";

export function SignupForm({ siteKey }: { siteKey: string }) {
  const router = useRouter();
  const captcha = useCaptcha();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const { error } = await authClient.signUp.email({
      name: String(f.get("name")),
      email: String(f.get("email")),
      password: String(f.get("password")),
      callbackURL: "/collection?verified=1",
      fetchOptions: captcha.fetchOptions(),
    });
    setBusy(false);
    captcha.reset();
    if (error) return setError(error.message ?? "Couldn’t create the account. Check the details and try again.");
    router.push("/collection?welcome=1");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <label className="field">
        <span>Name</span>
        <input className="input" name="name" autoComplete="name" required />
      </label>
      <label className="field">
        <span>Email</span>
        <input className="input" name="email" type="email" autoComplete="email" required />
      </label>
      <label className="field">
        <span>Password</span>
        <input className="input" name="password" type="password" autoComplete="new-password" minLength={10} required />
        <small className="text-muted">At least 10 characters.</small>
      </label>
      <TurnstileWidget siteKey={siteKey} onToken={captcha.setToken} resetKey={captcha.resetKey} />
      <FormError message={error} />
      <button className="btn" disabled={busy || !captcha.token}>{busy ? "Creating account…" : "Create account"}</button>
      <p className="text-sm text-muted">
        Already have an account? <Link href="/login" className="underline">Log in</Link>
      </p>
    </form>
  );
}
