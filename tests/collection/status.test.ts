import { expect, test } from "vitest";
import { cartStatus } from "@/lib/collection/status";

const base = { ownedRevision: 1, isKeyCard: false, gameMissing: false };
const rows = (...revs: [number | null, boolean?][]) => revs.map(([revisionNumber, completeOnCart = false]) => ({ revisionNumber, completeOnCart }));

test("missing game wins over everything", () => {
  expect(cartStatus({ ...base, isKeyCard: true, gameMissing: true, regionRows: rows([2]) })).toBe("not_found");
});
test("key card", () => expect(cartStatus({ ...base, isKeyCard: true, regionRows: rows([2]) })).toBe("key_card"));
test("unknown revision", () => expect(cartStatus({ ...base, ownedRevision: null, regionRows: rows([2]) })).toBe("unknown_revision"));
test("newer complete-on-cart revision", () => {
  expect(cartStatus({ ...base, regionRows: rows([1], [2, true]) })).toBe("complete_available");
});
test("newer revision", () => expect(cartStatus({ ...base, regionRows: rows([1], [2]) })).toBe("newer_available"));
test("up to date", () => expect(cartStatus({ ...base, ownedRevision: 2, regionRows: rows([1], [2]) })).toBe("up_to_date"));
test("owned is newer than the sheet", () => expect(cartStatus({ ...base, ownedRevision: 3, regionRows: rows([2]) })).toBe("up_to_date"));
test("key-card rows in the region don't count as newer", () => {
  expect(cartStatus({ ...base, regionRows: rows([1], [null]) })).toBe("up_to_date");
});
