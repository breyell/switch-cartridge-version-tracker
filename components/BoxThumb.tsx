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

function MiniBoxPlaceholder({ platform, title }: { platform: Platform; title: string }) {
  const s2 = platform === "switch2";
  const monogram = title
    .replace(/[^A-Za-z0-9 ]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <svg viewBox="0 0 64 104" aria-hidden="true" className="case-art block w-full bg-surface">
      <rect x="0" y="0" width="64" height="104" rx="3" className="fill-paper" />
      <rect x="0" y="0" width="64" height="17" fill={s2 ? "#202127" : "#e60012"} />
      {s2 && <rect x="0" y="15" width="64" height="2" fill="#e60012" />}
      <text x="6" y="12" fill="#ffffff" fontSize="6.5" fontWeight="800" letterSpacing="0.4">
        {s2 ? "SW2" : "NSW"}
      </text>
      <text x="32" y="62" textAnchor="middle" className="fill-muted" fontSize="18" fontWeight="800">
        {monogram || "?"}
      </text>
    </svg>
  );
}
