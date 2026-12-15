import { ViewTransition } from "react";
import type { VersionImages } from "@/lib/images/queries";
import type { Platform } from "@/lib/sheet/types";

type Props = {
  gameId: number;
  /** The version's full name, drawn on the box placeholder. */
  title: string;
  /** "Nintendo Switch", "Nintendo Switch 2 Edition", … */
  label: string;
  platform: Platform;
  images: VersionImages;
  /** Load eagerly (the first section); later sections load lazily. */
  eager?: boolean;
};

const BOX = { w: 160, h: 256 };
const CART = { w: 110, h: 165 };

/**
 * Box art and cartridge side by side, sized to sit beside the revision summary. A drawn,
 * platform-coloured placeholder stands in for missing box art (its label says no image yet, so no
 * caption repeats it); a cartridge is shown only when we have a photo of it, and only from `sm` up.
 */
export function VersionArt({ gameId, title, label, platform, images, eager = false }: Props) {
  return (
    <div className="flex shrink-0 items-end gap-3">
      <figure className="w-[76px] sm:w-[128px]">
        <ViewTransition name={`game-box-${gameId}`} share="morph-box">
          <div className="aspect-[10/16]">
            {images.box ? (
              <img
                src={`/img/${images.box}`}
                alt={`${title} — ${label} box art`}
                width={BOX.w}
                height={BOX.h}
                loading={eager ? "eager" : "lazy"}
                decoding="async"
                className="h-full w-full object-contain object-bottom"
              />
            ) : (
              <BoxPlaceholder title={title} label={label} platform={platform} />
            )}
          </div>
        </ViewTransition>
      </figure>
      {images.cart && (
        <figure className="hidden w-[88px] sm:block">
          <div className="aspect-[2/3]">
            <img
              src={`/img/${images.cart}`}
              alt={`${title} — ${label} cartridge`}
              width={CART.w}
              height={CART.h}
              loading={eager ? "eager" : "lazy"}
              decoding="async"
              className="h-full w-full object-contain object-bottom"
            />
          </div>
        </figure>
      )}
    </div>
  );
}

/** Split a title into at most `max` lines of about `width` characters, ending in "…" if cut. */
export function wrapTitle(text: string, width: number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (next.length <= width || !line) {
      line = next;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= max) return lines.map((l) => (l.length > width + 2 ? `${l.slice(0, width)}…` : l));
  const kept = lines.slice(0, max);
  kept[max - 1] = `${kept[max - 1].slice(0, width - 1)}…`;
  return kept;
}

/** Switch boxes carry a red band; Switch 2 ones are drawn darker with "SWITCH 2" so the two read apart. */
function BoxPlaceholder({ title, label, platform }: { title: string; label: string; platform: Platform }) {
  const s2 = platform === "switch2";
  const lines = wrapTitle(title, 12, 4);
  const top = 82 - (lines.length - 1) * 6;
  return (
    <svg viewBox="0 0 100 160" role="img" aria-label={`${title} — ${label} box art: no image yet`} className="h-full w-full">
      <rect x="1" y="1" width="98" height="158" rx="4" className="fill-surface stroke-line" strokeWidth="2" />
      <rect x="1" y="1" width="98" height="18" rx="4" fill={s2 ? "#2a2d36" : "#e60012"} />
      <rect x="1" y="12" width="98" height="7" fill={s2 ? "#2a2d36" : "#e60012"} />
      {s2 && <rect x="1" y="17" width="98" height="2" fill="#e60012" />}
      <text x="8" y="13" fill="#ffffff" fontSize="7" fontWeight="700" letterSpacing="0.6">
        {s2 ? "SWITCH 2" : "NINTENDO SWITCH"}
      </text>
      <text textAnchor="middle" fontSize="9.5" fontWeight="700" className="fill-muted">
        {lines.map((l, i) => (
          <tspan key={i} x="50" y={top + i * 12}>{l}</tspan>
        ))}
      </text>
    </svg>
  );
}
