import Link from "next/link";
import { SHEET_URL } from "@/lib/sheet/sources";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-line">
      <div className="mx-auto max-w-6xl px-4 py-6 text-sm text-muted">
        Revision data comes from the{" "}
        <a href={SHEET_URL} className="underline">Nintendo Revised community spreadsheet</a>, maintained by{" "}
        <a href="https://sites.google.com/view/nintendo-revised-reviews/home" className="underline">Nintendo Revised</a>.
        Box and cartridge images: <a href="https://www.gametdb.com/" className="underline">GameTDB</a> and{" "}
        <a href="https://www.igdb.com/" className="underline">IGDB</a>.{" "}
        This site is an unofficial tracker and isn’t affiliated with Nintendo. <Link href="/about" className="underline">About</Link>
      </div>
    </footer>
  );
}
