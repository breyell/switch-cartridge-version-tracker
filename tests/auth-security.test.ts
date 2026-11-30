import { afterEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { createAuth } from "@/lib/auth/auth";
import { passkey, user } from "@/lib/db/schema";
import type { OutgoingEmail } from "@/lib/email/send";
import { createTestDb, type TestDb } from "./helpers/db";

let t: TestDb;
afterEach(async () => t?.dispose());

const APP = "http://localhost:5173";
const outbox: OutgoingEmail[] = [];
afterEach(() => void outbox.splice(0));

function setup() {
  return createAuth(t.db, { appUrl: APP, secret: "x".repeat(40), sendEmail: async (m) => void outbox.push(m) });
}

async function call(auth: ReturnType<typeof setup>, path: string, init: { method?: string; body?: unknown; cookie?: string } = {}) {
  const headers: Record<string, string> = { origin: APP };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.cookie) headers.cookie = init.cookie;
  return auth.handler(
    new Request(`${APP}/api/auth${path}`, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
  );
}

async function signUp(auth: ReturnType<typeof setup>, email: string) {
  const res = await call(auth, "/sign-up/email", { body: { email, password: "correct-horse-1", name: "N" } });
  expect(res.status).toBe(200);
  return res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}

test("passkeys can only be added once the email is verified", async () => {
  t = await createTestDb();
  const auth = setup();
  const cookie = await signUp(auth, "p@example.com");
  expect((await call(auth, "/passkey/generate-register-options", { cookie })).status).toBe(403);
  await t.db.update(user).set({ emailVerified: true }).where(eq(user.email, "p@example.com"));
  expect((await call(auth, "/passkey/generate-register-options", { cookie })).status).toBe(200);
});

test("resending verification needs a session and only targets your own address", async () => {
  t = await createTestDb();
  const auth = setup();
  const cookie = await signUp(auth, "me@example.com");
  outbox.splice(0);
  expect((await call(auth, "/send-verification-email", { body: { email: "me@example.com" } })).status).toBe(401);
  expect((await call(auth, "/send-verification-email", { body: { email: "victim@example.com" }, cookie })).status).toBe(403);
  expect(outbox).toHaveLength(0);
  expect((await call(auth, "/send-verification-email", { body: { email: "me@example.com" }, cookie })).status).toBe(200);
  expect(outbox.map((m) => m.to)).toEqual(["me@example.com"]);
});

test("resetting the password signs out every existing session", async () => {
  t = await createTestDb();
  const auth = setup();
  const cookie = await signUp(auth, "r@example.com");
  outbox.splice(0);
  await call(auth, "/request-password-reset", { body: { email: "r@example.com", redirectTo: "/reset-password" } });
  const token = /reset-password\/([^?\s]+)/.exec(outbox[0].text)![1];
  expect((await call(auth, "/reset-password", { body: { newPassword: "brand-new-horse-2", token } })).status).toBe(200);
  const session = await call(auth, "/get-session", { cookie });
  expect(await session.json()).toBeNull();
});

test("verifying an email signs out sessions created before verification", async () => {
  t = await createTestDb();
  const auth = setup();
  const attackerCookie = await signUp(auth, "victim@example.com");
  const url = new URL(/(http:\/\/\S+verify-email\S+)/.exec(outbox[0].text)![1]);
  await call(auth, `/verify-email${url.search}`);
  const session = await call(auth, "/get-session", { cookie: attackerCookie });
  expect(await session.json()).toBeNull();
  const [u] = await t.db.select().from(user).where(eq(user.email, "victim@example.com"));
  expect(u.emailVerified).toBe(true);
});

test("resetting the password removes every passkey", async () => {
  t = await createTestDb();
  const auth = setup();
  await signUp(auth, "k@example.com");
  const [u] = await t.db.select().from(user).where(eq(user.email, "k@example.com"));
  await t.db.insert(passkey).values({
    id: "pk1", name: "attacker", publicKey: "pk", userId: u.id, credentialID: "cred", counter: 0, deviceType: "singleDevice",
    backedUp: false, createdAt: new Date(),
  });
  outbox.splice(0);
  await call(auth, "/request-password-reset", { body: { email: "k@example.com", redirectTo: "/reset-password" } });
  const token = /reset-password\/([^?\s]+)/.exec(outbox[0].text)![1];
  await call(auth, "/reset-password", { body: { newPassword: "brand-new-horse-2", token } });
  expect(await t.db.select().from(passkey).where(eq(passkey.userId, u.id))).toHaveLength(0);
});

test("with email off, no reset or verification tokens are issued", async () => {
  t = await createTestDb();
  const auth = createAuth(t.db, { appUrl: APP, secret: "x".repeat(40), sendEmail: async (m) => void outbox.push(m), emailEnabled: false });
  const cookie = await signUp(auth, "off@example.com");
  expect(outbox).toHaveLength(0);
  expect((await call(auth, "/request-password-reset", { body: { email: "off@example.com", redirectTo: "/reset-password" } })).status).toBe(403);
  expect((await call(auth, "/send-verification-email", { body: { email: "off@example.com" }, cookie })).status).toBe(403);
  expect(outbox).toHaveLength(0);
  const { verification } = await import("@/lib/db/schema");
  expect(await t.db.select().from(verification)).toHaveLength(0);
});
