import { ViewTransition } from "react";
import type { Platform } from "@/lib/sheet/types";

export function BoxThumb({
  boxImage,
  platform,
  title,
  className = "w-10 shrink-0",
  transitionName,
}: {
  boxImage: string | null;
  platform: Platform;
  title: string;
  className?: string;
  transitionName?: string;
}) {
  const thumb = (
    <div className={className}>
      {boxImage ? (
        <img
          src={`/img/${boxImage}`}
          alt=""
          width={64}
          height={104}
          loading="lazy"
          decoding="async"
          className="case-art block w-full"
        />
      ) : (
        <MiniBoxPlaceholder platform={platform} title={title} />
      )}
    </div>
  );

  if (!transitionName) return thumb;
  return (
    <ViewTransition name={transitionName} share="morph-box">
      {thumb}
    </ViewTransition>
  );
}

/** No box art yet: a platform-coloured case with a small cartridge on it, rather than generic initials. */
function MiniBoxPlaceholder({ platform }: { platform: Platform; title: string }) {
  const s2 = platform === "switch2";
  return (
    <svg viewBox="0 0 64 104" aria-hidden="true" className="case-art block w-full bg-surface">
      <rect x="0" y="0" width="64" height="104" rx="3" className="fill-paper" />
      <rect x="0" y="0" width="64" height="17" fill={s2 ? "#202127" : "#e60012"} />
      {s2 && <rect x="0" y="15" width="64" height="2" fill="#e60012" />}
      <text x="6" y="12" fill="#ffffff" fontSize="6.5" fontWeight="800" letterSpacing="0.4">
        {s2 ? "SW2" : "NSW"}
      </text>
      {/* The notched cartridge silhouette, the site's signature shape. */}
      <path
        d="M21 42 H38 L43 47 V76 Q43 78 41 78 H23 Q21 78 21 76 Z"
        fill={s2 ? "#e60012" : "none"}
        className={s2 ? undefined : "stroke-muted"}
        stroke={s2 ? "#b40615" : undefined}
        strokeWidth="2"
        strokeLinejoin="round"
        opacity={s2 ? 0.85 : 0.6}
      />
      <rect x="25" y="50" width="14" height="14" rx="1.5" fill="#ffffff" className={s2 ? undefined : "stroke-muted"} strokeWidth="1" opacity="0.9" />
    </svg>
  );
}
