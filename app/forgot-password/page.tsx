import { ForgotForm } from "@/components/auth/ForgotForm";
import { EmailOffNotice, FormShell } from "@/components/auth/FormShell";
import { emailEnabled, turnstileSiteKey } from "@/lib/env";

export const metadata = { title: "Reset your password" };

export default function Page() {
  return (
    <FormShell title="Reset your password" intro="Enter your account’s email and we’ll send a link to choose a new password.">
      {emailEnabled() ? (
        <ForgotForm siteKey={turnstileSiteKey()} />
      ) : (
        <EmailOffNotice>Password reset emails aren’t available yet because this site can’t send email. Check back soon.</EmailOffNotice>
      )}
    </FormShell>
  );
}
