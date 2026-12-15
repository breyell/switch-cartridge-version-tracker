import { emailEnabled } from "@/lib/env";
import { SITE_NAME } from "@/lib/auth/auth";
import { SHEET_URL } from "@/lib/sheet/sources";

export const metadata = { title: "About" };

const LINKS = [
  ["Nintendo Revised website", "https://sites.google.com/view/nintendo-revised-reviews/home"],
  ["The revision spreadsheet", SHEET_URL],
  ["Facebook group", "https://www.facebook.com/groups/1213697449370032/"],
  ["YouTube tests", "https://www.youtube.com/@NintendoRevised"],
  ["X", "https://x.com/NintendoRevised"],
];

export default function About() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <h1 className="text-3xl font-bold">About {SITE_NAME}</h1>
      <div className="mt-6 grid gap-4 text-[1.05rem]">
        <p>
          Nintendo keeps printing new batches of the same Switch cartridge. Later batches — revisions — often carry a newer
          version of the game, and some carry the whole game with no download needed. Two copies of the same game can be
          quite different depending on which revision you picked up.
        </p>
        <p>
          {SITE_NAME} lets you record which revision you own and{" "}
          {emailEnabled()
            ? "emails you when a newer one turns up for your region."
            : "shows you when a newer one turns up for your region. Email alerts are coming soon."}
        </p>
        <h2 className="mt-4 text-xl font-bold">Where the data comes from</h2>
        <p>
          Every revision on this site comes from the community spreadsheet maintained by <strong>Nintendo Revised</strong>,
          whose volunteers check physical cartridges and record what’s on them. {SITE_NAME} reads the sheet once a day and
          doesn’t change it. Corrections belong with them.
        </p>
        <ul className="grid gap-1">
          {LINKS.map(([label, href]) => (
            <li key={href}><a href={href} className="underline">{label}</a></li>
          ))}
        </ul>
        <p className="text-sm text-muted">{SITE_NAME} is an unofficial fan project and isn’t affiliated with Nintendo.</p>
      </div>
    </main>
  );
}
