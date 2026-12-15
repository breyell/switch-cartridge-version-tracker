import { EmailOffNotice, FormShell } from "@/components/auth/FormShell";
import { SignupForm } from "@/components/auth/SignupForm";
import { emailEnabled, turnstileSiteKey } from "@/lib/env";

export const metadata = { title: "Create an account" };

export default function Page() {
  return (
    <FormShell
      title="Create an account"
      intro={
        emailEnabled()
          ? "Track the carts you own and get an email when a newer revision is printed."
          : "Track the carts you own and see when a newer revision is printed."
      }
    >
      {!emailEnabled() && (
        <EmailOffNotice>
          This site can’t send email yet, so new accounts can’t be verified and alert emails are paused. You can still track
          your carts now; alerts start once email is set up.
        </EmailOffNotice>
      )}
      <SignupForm siteKey={turnstileSiteKey()} />
    </FormShell>
  );
}
