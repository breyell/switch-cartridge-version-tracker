"use server";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import {
  CollectionError, addOwnedCart, relinkOwnedCart, removeOwnedCart, removeWatch, setWatch, updateOwnedCart,
} from "./collection";
import { type RevisionOption, parseRevisionChoice, revisionOptions } from "./options";
import { getGame, searchGames, versionChoices } from "./queries";

export type ActionResult = { ok: true } | { ok: false; error: string };

const MAX_NOTE = 200;
const id = (v: unknown) => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : null);
const region = (v: unknown) => (typeof v === "string" && /^[A-Z]{2,5}$/.test(v) ? v : null);
const note = (v: unknown) => (typeof v === "string" ? v.slice(0, MAX_NOTE) : "");

async function run(fn: (userId: string) => Promise<boolean | void>): Promise<ActionResult> {
  const me = await requireUser();
  try {
    const ok = await fn(me.id);
    return ok === false ? { ok: false, error: "That cart isn’t in your collection any more. Reload the page." } : { ok: true };
  } catch (e) {
    if (e instanceof CollectionError) return { ok: false, error: e.message };
    throw e;
  }
}

export async function addOwnedCartAction(input: { gameId: number; region: string; revision: string; note?: string }): Promise<ActionResult> {
  const gameId = id(input.gameId);
  const r = region(input.region);
  const revision = parseRevisionChoice(String(input.revision));
  if (!gameId || !r || !revision) return { ok: false, error: "Choose a region and a revision." };
  return run((userId) => addOwnedCart(getDb(), userId, { gameId, region: r, revision, note: note(input.note) }).then(() => undefined));
}

export async function updateOwnedCartAction(input: { id: number; revision?: string; note?: string }): Promise<ActionResult> {
  const cartId = id(input.id);
  const revision = input.revision === undefined ? undefined : parseRevisionChoice(String(input.revision));
  if (!cartId || revision === null) return { ok: false, error: "Choose a valid revision." };
  return run((userId) => updateOwnedCart(getDb(), userId, cartId, { revision, note: input.note === undefined ? undefined : note(input.note) }));
}

export async function removeOwnedCartAction(cartId: number): Promise<ActionResult> {
  const valid = id(cartId);
  if (!valid) return { ok: false, error: "Unknown cart." };
  return run((userId) => removeOwnedCart(getDb(), userId, valid));
}

export async function relinkOwnedCartAction(cartId: number, gameId: number): Promise<ActionResult> {
  const c = id(cartId);
  const g = id(gameId);
  if (!c || !g) return { ok: false, error: "Choose a game." };
  return run((userId) => relinkOwnedCart(getDb(), userId, c, g));
}

export async function setWatchAction(input: { gameId: number; region: string; completeOnly: boolean }): Promise<ActionResult> {
  const gameId = id(input.gameId);
  const r = region(input.region);
  if (!gameId || !r) return { ok: false, error: "Choose a region." };
  return run((userId) => setWatch(getDb(), userId, { gameId, region: r, completeOnly: input.completeOnly === true }));
}

export async function removeWatchAction(watchId: number): Promise<ActionResult> {
  const valid = id(watchId);
  if (!valid) return { ok: false, error: "Unknown watch." };
  return run((userId) => removeWatch(getDb(), userId, valid));
}

/** Game picker for re-linking a cart whose game left the sheet. */
export async function findGamesAction(text: string): Promise<{ id: number; name: string }[]> {
  await requireUser();
  const q = String(text).slice(0, 100).trim();
  if (q.length < 2) return [];
  return versionChoices((await searchGames(getDb(), { text: q, page: 1 })).games).slice(0, 10);
}

/** Revision choices for editing a cart on the collection page (loaded on demand). */
export async function revisionOptionsAction(gameId: number, regionCode: string): Promise<RevisionOption[]> {
  await requireUser();
  const g = id(gameId) ? await getGame(getDb(), gameId) : null;
  return g ? revisionOptions(g, String(regionCode)) : [];
}
