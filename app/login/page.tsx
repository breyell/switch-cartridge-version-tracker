import { FormShell } from "@/components/auth/FormShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { turnstileSiteKey } from "@/lib/env";

export const metadata = { title: "Log in" };

export default function Page() {
  return (
    <FormShell title="Log in">
      <LoginForm siteKey={turnstileSiteKey()} />
    </FormShell>
  );
}
