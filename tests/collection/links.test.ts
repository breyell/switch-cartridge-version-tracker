import { expect, test } from "vitest";
import { versionHref } from "@/lib/collection/links";

test("versionHref opens the game page at that version's section", () => {
  expect(versionHref(42)).toBe("/games/42#version-42");
});
