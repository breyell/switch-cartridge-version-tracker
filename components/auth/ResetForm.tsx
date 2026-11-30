"use client";
import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { FormError } from "./FormShell";

export function ResetForm({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const newPassword = String(new FormData(e.currentTarget).get("password"));
    const { error } = await authClient.resetPassword({ newPassword, token });
    if (error) return setError(error.message ?? "That reset link is invalid or has expired. Request a new one.");
    setDone(true);
  }

  if (done) return <p>Password changed. <Link href="/login" className="underline">Log in</Link> with your new password.</p>;
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <label className="field">
        <span>New password</span>
        <input className="input" name="password" type="password" autoComplete="new-password" minLength={10} required />
        <small className="text-muted">At least 10 characters.</small>
      </label>
      <FormError message={error} />
      <button className="btn">Change password</button>
    </form>
  );
}
