"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import type { Platform } from "@/lib/sheet/types";

/**
 * "Where do I find my revision?" link and accessible modal showing where to read the stamped
 * revision digits on the back of Switch and Switch 2 cartridges.
 */
export function RevisionGuideDialog() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [platform, setPlatform] = useState<Platform>("switch1");

  function open() {
    dialogRef.current?.showModal();
  }

  function close() {
    dialogRef.current?.close();
  }

  const isSwitch2 = platform === "switch2";

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="mt-4 inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-bar-ink underline decoration-bar-ink/80 underline-offset-4 transition-opacity hover:opacity-90 focus-visible:outline-bar-ink sm:text-[0.95rem]"
      >
        Where do I find my revision?
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClick={(e) => {
          if (e.target === dialogRef.current) close();
        }}
        className="revision-dialog m-auto w-[min(calc(100vw-2rem),32rem)] max-h-[calc(100dvh-2rem)] overflow-auto rounded-2xl border border-line bg-surface p-0 text-left text-ink shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 id={titleId} className="font-display text-xl font-extrabold tracking-[-0.03em]">
              Where to find your revision
            </h2>
            <p className="mt-0.5 text-sm text-muted">
              Flip your cartridge over and look above the gold pins.
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-paper hover:text-ink"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m5 5 14 14M5 19 19 5" />
            </svg>
          </button>
        </div>

        <div className="px-5 py-5 sm:px-6">
          <div
            role="group"
            aria-label="Cartridge type"
            className="inline-flex items-center gap-0.5 rounded-full border border-line bg-paper p-[3px]"
          >
            <button
              type="button"
              aria-pressed={!isSwitch2}
              onClick={() => setPlatform("switch1")}
              className={`cursor-pointer rounded-full px-3.5 py-1 text-sm font-bold transition-colors ${
                !isSwitch2 ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink"
              }`}
            >
              Switch (3 digits)
            </button>
            <button
              type="button"
              aria-pressed={isSwitch2}
              onClick={() => setPlatform("switch2")}
              className={`cursor-pointer rounded-full px-3.5 py-1 text-sm font-bold transition-colors ${
                isSwitch2 ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink"
              }`}
            >
              Switch 2 (2 digits)
            </button>
          </div>

          <div
            className="mt-4 overflow-hidden rounded-xl border border-[#cadaef] bg-[#e7f1ff] p-2"
            style={{
              backgroundImage: "radial-gradient(#b5c9e6 1px, transparent 1px)",
              backgroundSize: "16px 16px",
            }}
          >
            <CartBackIllustration platform={platform} />
          </div>

          <div className="mt-4 space-y-2.5 text-[0.95rem] leading-relaxed text-ink">
            {isSwitch2 ? (
              <p>
                Look at the code printed on the back of your red Switch 2 cartridge. The{" "}
                <strong>last 2 digits</strong> are the revision — <span className="code font-bold">00</span> is the
                launch print, while <span className="code font-bold">01</span>,{" "}
                <span className="code font-bold">02</span>, and higher are newer reprints.
              </p>
            ) : (
              <p>
                Look at the code stamped on the back of your Switch cartridge. The{" "}
                <strong>last 3 digits</strong> are the revision — <span className="code font-bold">000</span> is the
                launch print, while <span className="code font-bold">001</span>,{" "}
                <span className="code font-bold">004</span>, and higher are newer reprints.
              </p>
            )}
            <p className="text-sm text-muted">
              Tip: You can also search by the front label code (like{" "}
              <span className="code font-semibold text-ink">{isSwitch2 ? "LB-AAACA-USA" : "LA-H-ACBAA-USA"}</span>).
            </p>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <Link
              href="/games"
              onClick={close}
              className="text-sm font-bold text-action-text no-underline hover:underline"
            >
              Browse all games →
            </Link>
            <button type="button" onClick={close} className="btn rounded-full px-5 py-2 text-sm">
              Got it
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}

function CartBackIllustration({ platform }: { platform: Platform }) {
  const s2 = platform === "switch2";
  const stamp = s2 ? "01" : "004";
  const model = s2 ? "BEE-006" : "HAC-008";

  return (
    <svg
      viewBox="0 0 360 270"
      role="img"
      aria-label={`Illustration of a ${s2 ? "Nintendo Switch 2" : "Nintendo Switch"} cartridge back highlighting the ${s2 ? "two" : "three"}-digit revision stamp`}
      className="mx-auto block w-full max-w-[330px]"
    >
      <defs>
        <linearGradient id={`shell-${platform}`} x2="0.7" y2="1">
          <stop stopColor={s2 ? "#cf1425" : "#444959"} />
          <stop offset="1" stopColor={s2 ? "#8c0b16" : "#222938"} />
        </linearGradient>
        <linearGradient id={`pin-${platform}`} x2="0" y2="1">
          <stop stopColor="#b6862e" />
          <stop offset="0.55" stopColor="#ffe798" />
          <stop offset="1" stopColor="#ad751f" />
        </linearGradient>
      </defs>
      <g transform="translate(46 20) rotate(-7 84 115)">
        <path
          fill="#18233d"
          opacity="0.22"
          transform="translate(3 9)"
          d="M2 28 29 0H154Q160 0 160 6V222Q160 230 153 230H7Q0 230 0 223Z"
        />
        <path
          fill={`url(#shell-${platform})`}
          stroke={s2 ? "#6b0811" : "#171b24"}
          strokeWidth="3"
          d="M0 28 28 0H154Q160 0 160 6V222Q160 230 153 230H7Q0 230 0 223Z"
        />
        <path
          d="M7 30 31 6H152V115H7Z"
          stroke={s2 ? "#7a0c16" : "#171d29"}
          strokeWidth="2"
          fill="none"
        />
        <rect
          x="35"
          y="32"
          width="91"
          height="21"
          rx="10"
          fill="none"
          stroke={s2 ? "#7a0c16" : "#222837"}
          strokeWidth="3"
        />
        <text
          x="80"
          y="47"
          textAnchor="middle"
          fontSize="14"
          fontWeight="bold"
          fill={s2 ? "#7a0c16" : "#1f2532"}
        >
          Nintendo
        </text>
        <text
          x="80"
          y="69"
          textAnchor="middle"
          fill={s2 ? "#ffd8dc" : "#151a26"}
          fontSize="10"
          fontWeight="bold"
        >
          {model}
        </text>
        <text
          x="16"
          y="99"
          fill={s2 ? "#f8ccd0" : "#c4c7d2"}
          fontFamily="monospace"
          fontSize="15"
          letterSpacing="1"
        >
          {s2 ? "••••• •••" : "•••••  ••"}
        </text>
        <rect x={s2 ? "110" : "103"} y="80" width={s2 ? "36" : "43"} height="27" rx="4" fill="#ffda54" />
        <text
          x={s2 ? "128" : "124"}
          y="100"
          textAnchor="middle"
          fontFamily="monospace"
          fontSize="19"
          fontWeight="bold"
          fill="#152c48"
        >
          {stamp}
        </text>
        <path d="M7 122H153V228H7Z" fill={s2 ? "#59060e" : "#171c28"} />
        {Array.from({ length: 12 }, (_, i) => (
          <rect
            key={i}
            x={10 + i * 12}
            y={125 + (i % 3 ? 6 : 0)}
            width="8"
            height={90 - (i % 3 ? 6 : 0)}
            rx="1.5"
            fill={`url(#pin-${platform})`}
          />
        ))}
      </g>
      <path d="M196 104H242L266 80H328" stroke="#164dd8" strokeWidth="2.2" fill="none" />
      <circle cx="196" cy="104" r="4.5" fill="#164dd8" />
      <text x="296" y="70" fill="#1144b7" fontSize="16" fontWeight="700" textAnchor="middle">
        Revision
      </text>
    </svg>
  );
}
