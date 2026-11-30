import { afterEach, expect, test } from "vitest";
import { createAuth } from "@/lib/auth/auth";
import { createTestDb, type TestDb } from "./helpers/db";

let t: TestDb | undefined;
afterEach(async () => t?.dispose());

const config = { appUrl: "http://localhost:5173", secret: "test-secret-test-secret-test-secret!" };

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
