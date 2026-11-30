/**
 * Fails closed on missing/weak secrets. `String(undefined)` would otherwise
 * silently become the guessable secret "undefined".
 */
export function requireSecret(value: unknown, name: string, minLength = 32): string {
  if (typeof value !== "string" || value.length < minLength) {
    throw new Error(`${name} is missing or shorter than ${minLength} characters`);
  }
  return value;
}

/** Constant-time string comparison (compares SHA-256 digests, so length doesn't leak). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const xa = new Uint8Array(x);
  const ya = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < xa.length; i++) diff |= xa[i] ^ ya[i];
  return diff === 0;
}
