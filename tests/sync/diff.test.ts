import { describe, expect, test } from "vitest";
import { diffSnapshot, regionKey } from "@/lib/sync/diff";
import { row } from "../helpers/rows";

const KEY = regionKey("switch1", "test game", "EUR");

describe("diffSnapshot", () => {
  test("first sync: no events, high water initialised", () => {
    const { events, highWater } = diffSnapshot(null, [row({ revisionNumber: 2 })]);
    expect(events).toEqual([]);
    expect(highWater.get(KEY)).toBe(2);
  });

  test("a higher revision in a known region is a new_revision event", () => {
    const hw = new Map([[KEY, 2]]);
    const { events, highWater } = diffSnapshot(hw, [row({ revisionNumber: 2 }), row({ revisionNumber: 3, completeOnCart: true })]);
    expect(events).toEqual([
      { platform: "switch1", nameKey: "test game", region: "EUR", kind: "new_revision", revisionNumber: 3, completeOnCart: true },
    ]);
    expect(highWater.get(KEY)).toBe(3);
  });

  test("a new region for a known game is a new_region event", () => {
    const hw = new Map([[KEY, 1]]);
    const { events } = diffSnapshot(hw, [row(), row({ region: "JPN", revisionNumber: 0 })]);
    expect(events).toEqual([
      { platform: "switch1", nameKey: "test game", region: "JPN", kind: "new_region", revisionNumber: 0, completeOnCart: false },
    ]);
  });

  test("comment-only changes produce no events", () => {
    const hw = new Map([[KEY, 1]]);
    expect(diffSnapshot(hw, [row({ comments: "now with a note" })]).events).toEqual([]);
  });

  test("two rows for one region: the max revision counts", () => {
    const { highWater } = diffSnapshot(null, [row({ revisionNumber: 1 }), row({ revisionNumber: 2 })]);
    expect(highWater.get(KEY)).toBe(2);
  });

  test("rows with no region are ignored", () => {
    const { events, highWater } = diffSnapshot(new Map(), [row({ region: null })]);
    expect(events).toEqual([]);
    expect(highWater.size).toBe(0);
  });

  test("a key-card row on an existing key is not an event", () => {
    const hw = new Map([[KEY, 1]]);
    expect(diffSnapshot(hw, [row({ revisionNumber: null })]).events).toEqual([]);
  });

  test("a region first seen with only key cards records a null high water", () => {
    const { highWater } = diffSnapshot(null, [row({ revisionNumber: null })]);
    expect(highWater.has(KEY)).toBe(true);
    expect(highWater.get(KEY)).toBeNull();
  });

  test("diff does not re-alert when a revision drops and returns", () => {
    const first = diffSnapshot(new Map([[KEY, 3]]), [row({ revisionNumber: 2 })]);
    expect(first.events).toEqual([]);
    expect(first.highWater.get(KEY)).toBe(3);
    const second = diffSnapshot(first.highWater, [row({ revisionNumber: 3 })]);
    expect(second.events).toEqual([]);
  });

  test("high water keeps keys that vanish from the sheet", () => {
    const hw = new Map([[KEY, 3]]);
    expect(diffSnapshot(hw, []).highWater.get(KEY)).toBe(3);
  });
});
