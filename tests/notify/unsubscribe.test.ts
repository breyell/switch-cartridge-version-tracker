import { expect, test } from "vitest";
import { signUnsubscribeToken, verifyUnsubscribeToken } from "@/lib/notify/unsubscribe";

const SECRET = "s".repeat(32);

test("round trip returns the user id", async () => {
  expect(await verifyUnsubscribeToken(await signUnsubscribeToken("user-123", SECRET), SECRET)).toBe("user-123");
});

test("a tampered signature or user id is rejected", async () => {
  const token = await signUnsubscribeToken("user-123", SECRET);
  const [id, sig] = token.split(".");
  expect(await verifyUnsubscribeToken(`${id}.${sig.slice(0, -2)}xx`, SECRET)).toBeNull();
  expect(await verifyUnsubscribeToken(`user-999.${sig}`, SECRET)).toBeNull();
});

test("a token signed with another secret is rejected", async () => {
  expect(await verifyUnsubscribeToken(await signUnsubscribeToken("u", SECRET), "t".repeat(32))).toBeNull();
});

test("garbage is rejected", async () => {
  expect(await verifyUnsubscribeToken("", SECRET)).toBeNull();
  expect(await verifyUnsubscribeToken("no-dot", SECRET)).toBeNull();
});
