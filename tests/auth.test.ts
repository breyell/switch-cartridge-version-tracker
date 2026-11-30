import { afterEach, expect, test } from "vitest";
import { createAuth } from "@/lib/auth/auth";
import { createTestDb, type TestDb } from "./helpers/db";

let t: TestDb | undefined;
afterEach(async () => t?.dispose());

import type { OutgoingEmail } from "@/lib/email/send";

const outbox: OutgoingEmail[] = [];
const config = {
  appUrl: "http://localhost:5173",
  secret: "test-secret-test-secret-test-secret!",
  sendEmail: async (m: OutgoingEmail) => void outbox.push(m),
};
afterEach(() => void outbox.splice(0));

test("email + password sign-up then sign-in works against D1", async () => {
  t = await createTestDb();
  const auth = createAuth(t.db, config);
  await auth.api.signUpEmail({ body: { email: "a@example.com", password: "correct-horse-1", name: "A" } });
  const res = await auth.api.signInEmail({ body: { email: "a@example.com", password: "correct-horse-1" } });
  expect(res.token).toBeTruthy();
});

test("sign-in with the wrong password is rejected", async () => {
  t = await createTestDb();
  const auth = createAuth(t.db, config);
  await auth.api.signUpEmail({ body: { email: "b@example.com", password: "correct-horse-1", name: "B" } });
  await expect(
    auth.api.signInEmail({ body: { email: "b@example.com", password: "wrong-password-9" } }),
  ).rejects.toThrow();
});

test("sign-up sends a verification email with a verify link", async () => {
  t = await createTestDb();
  const auth = createAuth(t.db, config);
  await auth.api.signUpEmail({ body: { email: "v@example.com", password: "correct-horse-1", name: "V" } });
  const mail = outbox.find((m) => m.to === "v@example.com");
  expect(mail?.subject).toMatch(/verify/i);
  expect(mail?.text).toContain("http://localhost:5173/api/auth/verify-email?token=");
  expect(mail?.html).toContain("verify-email?token=");
});

test("password reset sends a reset link", async () => {
  t = await createTestDb();
  const auth = createAuth(t.db, config);
  await auth.api.signUpEmail({ body: { email: "r@example.com", password: "correct-horse-1", name: "R" } });
  outbox.splice(0);
  await auth.api.requestPasswordReset({ body: { email: "r@example.com", redirectTo: "/reset-password" } });
  expect(outbox).toHaveLength(1);
  expect(outbox[0].subject).toMatch(/reset/i);
  expect(outbox[0].text).toContain("/api/auth/reset-password/");
});

test("with a Turnstile secret, sign-up without a captcha token is rejected", async () => {
  t = await createTestDb();
  const auth = createAuth(t.db, { ...config, turnstileSecret: "1x0000000000000000000000000000000AA" });
  const res = await auth.handler(
    new Request("http://localhost:5173/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:5173" },
      body: JSON.stringify({ email: "c@example.com", password: "correct-horse-1", name: "C" }),
    }),
  );
  expect(res.status).toBeGreaterThanOrEqual(400);
  expect(outbox).toHaveLength(0);
});
