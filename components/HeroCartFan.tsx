import type { ShowcaseCart } from "@/lib/collection/finder";
import type { Platform } from "@/lib/sheet/types";

/** Three fanned cartridges over a subtle dot-grid backdrop; fills with crisp SVG carts if fewer than 3 photos exist. */
export function HeroCartFan({ carts }: { carts: ShowcaseCart[] }) {
  const slots: Array<{ key: string; cart?: ShowcaseCart; fallbackPlatform: Platform }> = [
    { key: "left", cart: carts[0], fallbackPlatform: "switch1" },
    { key: "right", cart: carts[1], fallbackPlatform: "switch2" },
    { key: "center", cart: carts[2], fallbackPlatform: "switch1" },
  ];

  const transforms = [
    "-rotate-16 -translate-x-[52%] -translate-y-[6%]",
    "rotate-16 translate-x-[52%] -translate-y-[6%]",
    "translate-y-[6%]",
  ];

  return (
    <div
      aria-hidden="true"
      className="finder-fan pointer-events-none absolute top-0 right-0 bottom-[34%] grid w-[33%] place-items-center sm:right-[1%] sm:bottom-0"
    >
      {slots.map((slot, i) =>
        slot.cart ? (
          <img
            key={slot.key}
            src={`/img/${slot.cart.cartImage}`}
            alt=""
            width={110}
            height={165}
            loading="eager"
            decoding="async"
            className={`absolute w-[42%] max-w-[116px] drop-shadow-[0_6px_5px_rgba(0,0,0,0.26)] ${transforms[i]}`}
          />
        ) : (
          <FallbackCartIllustration
            key={slot.key}
            platform={slot.fallbackPlatform}
            className={`absolute w-[42%] max-w-[116px] drop-shadow-[0_6px_5px_rgba(0,0,0,0.22)] ${transforms[i]}`}
          />
        ),
      )}
    </div>
  );
}

function FallbackCartIllustration({ platform, className }: { platform: Platform; className: string }) {
  const s2 = platform === "switch2";
  return (
    <svg viewBox="0 0 66 99" className={className} aria-hidden="true">
      <path
        d="M3 2 H51 L63 14 V95 Q63 97 61 97 H5 Q3 97 3 95 V4 Q3 2 5 2 Z"
        fill={s2 ? "#d30416" : "#2c303a"}
        stroke={s2 ? "#9a0210" : "#16181f"}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect x="8" y="17" width="50" height="57" rx="4" fill={s2 ? "#ffffff" : "#f3f4f6"} />
      <rect x="8" y="17" width="50" height="16" rx="4" fill={s2 ? "#202127" : "#e60012"} />
      <rect x="8" y="29" width="50" height="4" fill={s2 ? "#202127" : "#e60012"} />
      <text x="33" y="28" textAnchor="middle" fill="#ffffff" fontSize="6.5" fontWeight="800" letterSpacing="0.4">
        {s2 ? "SWITCH 2" : "SWITCH"}
      </text>
      <text x="33" y="56" textAnchor="middle" fill={s2 ? "#d30416" : "#202127"} fontSize="11" fontWeight="800">
        {s2 ? "02" : "004"}
      </text>
      <path d="M27 83 L33 89 L39 83 Z" fill={s2 ? "#9a0210" : "#16181f"} />
    </svg>
  );
}
