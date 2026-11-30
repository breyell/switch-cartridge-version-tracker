import { FormShell } from "@/components/auth/FormShell";
import { SignupForm } from "@/components/auth/SignupForm";
import { turnstileSiteKey } from "@/lib/env";

export const metadata = { title: "Create an account" };

export default function Page() {
  return (
    <FormShell title="Create an account" intro="Track the carts you own and get an email when a newer revision is printed.">
      <SignupForm siteKey={turnstileSiteKey()} />
    </FormShell>
  );
}
