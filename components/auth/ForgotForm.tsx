"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { TurnstileWidget } from "../TurnstileWidget";
import { FormError } from "./FormShell";
import { useCaptcha } from "./useCaptcha";

export function ForgotForm({ siteKey }: { siteKey: string }) {
  const captcha = useCaptcha();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email"));
    setError(null);
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password", fetchOptions: captcha.fetchOptions() });
    captcha.reset();
    if (error) return setError(error.message ?? "Couldn’t send the reset email.");
    setSentTo(email);
  }

  if (sentTo) return <p>If an account exists for <strong>{sentTo}</strong>, a reset link is on its way. It expires in one hour.</p>;
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <label className="field">
        <span>Email</span>
        <input className="input" name="email" type="email" autoComplete="email" required />
      </label>
      <TurnstileWidget siteKey={siteKey} onToken={captcha.setToken} resetKey={captcha.resetKey} />
      <FormError message={error} />
      <button className="btn" disabled={!captcha.token}>Send reset link</button>
    </form>
  );
}
