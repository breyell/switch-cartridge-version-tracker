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
import type { CartStatus } from "@/lib/collection/status";

const carts = (...statuses: CartStatus[]) => statuses.map((status) => ({ status }));

test("collectionSummary reads naturally for every count", () => {
  expect(collectionSummary([])).toBe("You haven’t added any carts yet.");
  expect(collectionSummary(carts("up_to_date"))).toBe("Your cart is on the latest revision we know of.");
  expect(collectionSummary(carts("up_to_date", "up_to_date", "up_to_date"))).toBe("All 3 of your carts are on the latest revision we know of.");
  expect(collectionSummary(carts("newer_available"))).toBe("Your cart has a newer revision.");
  expect(collectionSummary(carts("complete_available", "up_to_date", "up_to_date"))).toBe("1 of your 3 carts has a newer revision.");
  expect(collectionSummary(carts("newer_available", "complete_available", "unknown_revision"))).toBe("2 of your 3 carts have a newer revision.");
});

test("collectionSummary never calls carts it can't compare up to date", () => {
  expect(collectionSummary(carts("unknown_revision"))).toBe("Add your cart’s revision to check it against the latest.");
  expect(collectionSummary(carts("key_card"))).toBe("Your game-key card has no revision to check.");
  expect(collectionSummary(carts("not_found"))).toBe("Your cart’s game is no longer on the sheet.");
  expect(collectionSummary(carts("up_to_date", "unknown_revision"))).toBe(
    "1 of your 2 carts is on the latest revision we know of; 1 can’t be checked.",
  );
  expect(collectionSummary(carts("up_to_date", "up_to_date", "key_card", "not_found"))).toBe(
    "2 of your 4 carts are on the latest revision we know of; 2 can’t be checked.",
  );
  expect(collectionSummary(carts("key_card", "unknown_revision"))).toBe("None of your 2 carts can be checked against the latest revision.");
  for (const s of [carts("unknown_revision"), carts("key_card", "key_card"), carts("up_to_date", "not_found")]) {
    expect(collectionSummary(s)).not.toMatch(/All|^Your cart is on the latest/);
  }
});
