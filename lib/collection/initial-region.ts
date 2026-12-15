/** The region an add/watch form starts on: the one the page is showing, else USA, else the first listed. */
export function initialRegion(regions: string[], preferred?: string): string {
  if (preferred && regions.includes(preferred)) return preferred;
  return regions.includes("USA") ? "USA" : (regions[0] ?? "");
}
