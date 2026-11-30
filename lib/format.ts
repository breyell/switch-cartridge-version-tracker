/** "29 Nov 2026" — dates are shown day-first and unambiguous. */
export function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export const REGION_NAMES: Record<string, string> = {
  USA: "North America",
  EUR: "Europe",
  JPN: "Japan",
  ASIA: "Asia",
  CHT: "Asia (Traditional Chinese)",
  KOR: "Korea",
  AUS: "Australia",
  MSE: "Middle East",
  UAE: "United Arab Emirates",
};

export const regionName = (code: string) => REGION_NAMES[code] ?? code;
