import { ForgotForm } from "@/components/auth/ForgotForm";
import { FormShell } from "@/components/auth/FormShell";
import { turnstileSiteKey } from "@/lib/env";

export const metadata = { title: "Reset your password" };

export default function Page() {
  return (
    <FormShell title="Reset your password" intro="Enter your account’s email and we’ll send a link to choose a new password.">
      <ForgotForm siteKey={turnstileSiteKey()} />
    </FormShell>
  );
}
