import { expect, test } from "vitest";
import { checkSanity } from "@/lib/sync/sanity";
import { snapshot } from "../helpers/rows";

const counts = (third: number) => ({ "0": 300, "1882179329": third, "561582322": 40, "236361288": 50 });

test("a drop to 81% is ok", () => {
  expect(checkSanity(snapshot([], counts(81)), counts(100))).toEqual({ ok: true });
});

test("a drop below 80% fails and names the tab", () => {
  const r = checkSanity(snapshot([], counts(79)), counts(100));
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.reason).toContain("1882179329");
});

test("an empty current tab fails even on the first sync", () => {
  expect(checkSanity(snapshot([], counts(0)), null).ok).toBe(false);
});

test("first sync (no previous counts) is ok", () => {
  expect(checkSanity(snapshot([], counts(100)), null)).toEqual({ ok: true });
});
