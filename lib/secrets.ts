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
