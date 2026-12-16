import { SITE_NAME } from "@/lib/auth/auth";
import { PLATFORM_LABEL, cleanDownloadSize, formatRevision, formatSoftwareVersion } from "@/lib/sheet/format";
import type { Platform } from "@/lib/sheet/types";
import type { DigestItem } from "./match";
import { versionHref } from "@/lib/collection/links";

export type DigestEntry = DigestItem & {
  gameName: string;
  platform: Platform;
  versionOnCart?: string;
  downloadSize?: string;
};

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const WHY: Record<DigestItem["reason"], string> = {
  owned: "You own an older revision",
  owned_unknown: "You own this cart (revision unknown)",
  watch: "On your watchlist",
};

export function renderDigest(input: { items: DigestEntry[]; appUrl: string; unsubscribeUrl: string }): {
  subject: string;
  html: string;
  text: string;
} {
  const n = input.items.length;
  const subject = `${SITE_NAME}: ${n} cartridge update${n === 1 ? "" : "s"}`;
  const collectionUrl = `${input.appUrl}/collection`;
  const lines = input.items.map((i) => {
    const version = formatSoftwareVersion(i.versionOnCart);
    const rev = `Rev ${formatRevision(i.revisionNumber, i.platform)}${version ? ` (${version})` : ""}`;
    const downloadSize = i.completeOnCart ? "" : cleanDownloadSize(i.downloadSize);
    return {
      i,
      rev,
      downloadSize,
      url: `${input.appUrl}${versionHref(i.gameId)}`,
      label: `${i.gameName} (${PLATFORM_LABEL[i.platform]}, ${i.region})`,
    };
  });

  const text = [
    `New cartridge revisions were recorded for ${n === 1 ? "a game" : `${n} games`} you follow:`,
    "",
    ...lines.flatMap(({ i, rev, downloadSize, url, label }) => [
      `- ${label}: ${rev}${i.completeOnCart ? " — Complete on cart" : downloadSize ? ` — ${downloadSize} download` : ""}`,
      `  ${WHY[i.reason]}. ${url}`,
    ]),
    "",
    `Your collection: ${collectionUrl}`,
    `Stop these emails: ${input.unsubscribeUrl}`,
  ].join("\n");

  const rows = lines
    .map(
      ({ i, rev, downloadSize, url, label }) => `<li style="margin:0 0 12px">
  <a href="${escapeHtml(url)}"><strong>${escapeHtml(label)}</strong></a>: ${escapeHtml(rev)}${
    i.completeOnCart
      ? ' <span style="color:#15803d;font-weight:600">Complete on cart</span>'
      : downloadSize
        ? ` <span style="color:#555">— ${escapeHtml(downloadSize)} download</span>`
        : ""
  }<br><span style="color:#555">${escapeHtml(WHY[i.reason])}</span>
</li>`,
    )
    .join("\n");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>New cartridge revisions were recorded for ${n === 1 ? "a game" : `${n} games`} you follow:</p>
<ul style="padding-left:20px">${rows}</ul>
<p><a href="${escapeHtml(collectionUrl)}">View your collection</a></p>
<p style="color:#666;font-size:12px">Data from the Nintendo Revised community sheet.
<a href="${escapeHtml(input.unsubscribeUrl)}">Stop these emails</a> (${escapeHtml(input.unsubscribeUrl)})</p>
</body></html>`;
  return { subject, html, text };
}
