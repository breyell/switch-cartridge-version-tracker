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

import { collectionSummary } from "@/lib/collection/status";

test("collectionSummary reads naturally for every count", () => {
  expect(collectionSummary(0, 0)).toBe("You haven’t added any carts yet.");
  expect(collectionSummary(0, 1)).toBe("Your cart is on the latest revision we know of.");
  expect(collectionSummary(0, 3)).toBe("All 3 of your carts are on the latest revision we know of.");
  expect(collectionSummary(1, 1)).toBe("Your cart has a newer revision.");
  expect(collectionSummary(1, 3)).toBe("1 of your 3 carts has a newer revision.");
  expect(collectionSummary(2, 3)).toBe("2 of your 3 carts have a newer revision.");
});
