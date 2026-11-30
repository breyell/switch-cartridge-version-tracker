import { expect, test } from "vitest";
import { requireSecret } from "@/lib/secrets";

test("requireSecret returns a long-enough string secret", () => {
  expect(requireSecret("x".repeat(32), "S")).toBe("x".repeat(32));
});

test.each([undefined, "", "short", 123])("requireSecret rejects %j", (value) => {
  expect(() => requireSecret(value, "BETTER_AUTH_SECRET")).toThrow(/BETTER_AUTH_SECRET/);
});

test("requireSecret honours a custom minimum length", () => {
  expect(requireSecret("abcdefgh", "S", 8)).toBe("abcdefgh");
});

import { safeEqual } from "@/lib/secrets";

test("safeEqual compares strings without short-circuiting on length", async () => {
  expect(await safeEqual("abc", "abc")).toBe(true);
  expect(await safeEqual("abc", "abd")).toBe(false);
  expect(await safeEqual("abc", "abcd")).toBe(false);
  expect(await safeEqual("", "x")).toBe(false);
});
