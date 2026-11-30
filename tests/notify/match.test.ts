import { describe, expect, test } from "vitest";
import { type MatchEvent, type MatchOwned, type MatchWatch, matchEvents } from "@/lib/notify/match";

const ev = (over: Partial<MatchEvent> = {}): MatchEvent => ({
  id: 10, gameId: 1, region: "EUR", kind: "new_revision", revisionNumber: 2, completeOnCart: false, createdAt: 1000, ...over,
});
const own = (over: Partial<MatchOwned> = {}): MatchOwned => ({
  userId: "u1", gameId: 1, region: "EUR", revisionNumber: 1, isKeyCard: false, createdAt: 500, ...over,
});
const w = (over: Partial<MatchWatch> = {}): MatchWatch => ({
  userId: "u1", gameId: 1, region: "EUR", completeOnly: false, createdAt: 500, ...over,
});
const none = new Set<string>();

describe("matchEvents", () => {
  test("owned older revision matches", () => {
    expect(matchEvents([ev()], [own()], [], none).get("u1")).toEqual([
      { eventId: 10, gameId: 1, region: "EUR", revisionNumber: 2, completeOnCart: false, reason: "owned" },
    ]);
  });
  test("owned same revision does not match", () => {
    expect(matchEvents([ev()], [own({ revisionNumber: 2 })], [], none).size).toBe(0);
  });
  test("unknown owned revision matches as owned_unknown", () => {
    expect(matchEvents([ev()], [own({ revisionNumber: null })], [], none).get("u1")?.[0].reason).toBe("owned_unknown");
  });
  test("key cards never match", () => {
    expect(matchEvents([ev()], [own({ isKeyCard: true, revisionNumber: null })], [], none).size).toBe(0);
  });
  test("other regions and new_region events never match", () => {
    expect(matchEvents([ev({ region: "JPN" })], [own()], [w()], none).size).toBe(0);
    expect(matchEvents([ev({ kind: "new_region" })], [own()], [w()], none).size).toBe(0);
  });
  test("watch matches; completeOnly needs a complete-on-cart event", () => {
    expect(matchEvents([ev()], [], [w()], none).get("u1")?.[0].reason).toBe("watch");
    expect(matchEvents([ev()], [], [w({ completeOnly: true })], none).size).toBe(0);
    expect(matchEvents([ev({ completeOnCart: true })], [], [w({ completeOnly: true })], none).get("u1")?.[0].reason).toBe("watch");
  });
  test("owned + watch on the same event gives one item, reason owned", () => {
    const items = matchEvents([ev()], [own()], [w()], none).get("u1");
    expect(items).toHaveLength(1);
    expect(items?.[0].reason).toBe("owned");
  });
  test("already-sent pairs are excluded", () => {
    expect(matchEvents([ev()], [own()], [], new Set(["u1:10"])).size).toBe(0);
  });
  test("a cart owned in two revisions still yields one item per event", () => {
    expect(matchEvents([ev()], [own(), own({ revisionNumber: 0 })], [], none).get("u1")).toHaveLength(1);
  });
  test("users are kept apart", () => {
    const m = matchEvents([ev()], [own(), own({ userId: "u2" })], [], none);
    expect([...m.keys()].sort()).toEqual(["u1", "u2"]);
  });
  test("matchEvents ignores events older than the owned cart / watch", () => {
    expect(matchEvents([ev({ createdAt: 1000 })], [own({ createdAt: 1500 })], [], none).size).toBe(0);
    expect(matchEvents([ev({ createdAt: 1000 })], [], [w({ createdAt: 1500 })], none).size).toBe(0);
  });
});
