import type { ShowcaseCart } from "@/lib/collection/finder";
import type { Platform } from "@/lib/sheet/types";

/**
 * Four floating cartridges framing the Quick check red hero stage.
 * Clipped inside its own overflow-hidden wrapper so the search dropdown can extend past the hero.
 */
export function HeroLooseCarts({ carts }: { carts: ShowcaseCart[] }) {
  const slots: Array<{
    key: string;
    cart?: ShowcaseCart;
    fallbackPlatform: Platform;
    className: string;
  }> = [
    {
      key: "top-left",
      cart: carts[0],
      fallbackPlatform: "switch1",
      className:
        "-left-3 top-3 w-[68px] -rotate-[18deg] sm:left-[3%] sm:top-[6%] sm:w-[104px] md:w-[122px] lg:left-[4%] lg:w-[138px]",
    },
    {
      key: "bottom-left",
      cart: carts[1],
      fallbackPlatform: "switch1",
      className:
        "hidden sm:block sm:-left-6 sm:-bottom-3 sm:w-[104px] sm:rotate-[16deg] md:w-[122px] lg:-left-[2.5%] lg:bottom-0 lg:w-[138px]",
    },
    {
      key: "bottom-right",
      cart: carts[2],
      fallbackPlatform: "switch1",
      className:
        "-right-3 top-8 w-[68px] rotate-[17deg] sm:top-auto sm:right-[2.5%] sm:bottom-[6%] sm:w-[104px] md:w-[122px] lg:right-[3%] lg:w-[138px]",
    },
    {
      key: "top-right",
      cart: carts[3],
      fallbackPlatform: "switch2",
      className:
        "hidden sm:block sm:-right-6 sm:top-[2%] sm:w-[104px] sm:-rotate-[13deg] md:w-[122px] lg:-right-[2.5%] lg:w-[138px]",
    },
  ];

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden select-none">
      <div className="relative mx-auto h-full max-w-6xl">
        {slots.map((slot) =>
          slot.cart ? (
            <img
              key={slot.key}
              src={`/img/${slot.cart.cartImage}`}
              alt=""
              width={138}
              height={207}
              loading="eager"
              decoding="async"
              className={`absolute drop-shadow-[0_14px_10px_rgba(100,3,20,0.42)] ${slot.className}`}
            />
          ) : (
            <FallbackLooseCart
              key={slot.key}
              platform={slot.fallbackPlatform}
              className={`absolute drop-shadow-[0_14px_10px_rgba(100,3,20,0.38)] ${slot.className}`}
            />
          ),
        )}
      </div>
    </div>
  );
}

function FallbackLooseCart({ platform, className }: { platform: Platform; className: string }) {
  const s2 = platform === "switch2";
  return (
    <svg viewBox="0 0 66 99" className={className} aria-hidden="true">
      <path
        d="M3 2 H51 L63 14 V95 Q63 97 61 97 H5 Q3 97 3 95 V4 Q3 2 5 2 Z"
        fill={s2 ? "#b40615" : "#2c303a"}
        stroke={s2 ? "#7a040e" : "#16181f"}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect x="8" y="17" width="50" height="57" rx="4" fill="#ffffff" />
      <rect x="8" y="17" width="50" height="16" rx="4" fill={s2 ? "#202127" : "#d30416"} />
      <rect x="8" y="29" width="50" height="4" fill={s2 ? "#202127" : "#d30416"} />
      <text x="33" y="28" textAnchor="middle" fill="#ffffff" fontSize="6.5" fontWeight="800" letterSpacing="0.4">
        {s2 ? "SWITCH 2" : "SWITCH"}
      </text>
      <text x="33" y="56" textAnchor="middle" fill={s2 ? "#d30416" : "#202127"} fontSize="11" fontWeight="800">
        {s2 ? "01" : "004"}
      </text>
      <path d="M27 83 L33 89 L39 83 Z" fill={s2 ? "#7a040e" : "#16181f"} />
    </svg>
  );
}
