import Link from "next/link";
import { FormShell } from "@/components/auth/FormShell";
import { ResetForm } from "@/components/auth/ResetForm";

export const metadata = { title: "Choose a new password" };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  return (
    <FormShell title="Choose a new password">
      {token && !error ? (
        <ResetForm token={token} />
      ) : (
        <p>
          That reset link is invalid or has expired. <Link href="/forgot-password" className="underline">Request a new one</Link>.
        </p>
      )}
    </FormShell>
  );
}
