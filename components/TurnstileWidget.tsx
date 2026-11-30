"use client";
import { useEffect, useRef } from "react";

type Turnstile = {
  render(el: HTMLElement, opts: { sitekey: string; callback(token: string): void; "expired-callback"(): void }): string;
  reset(id: string): void;
  remove(id: string): void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<void> | undefined;
function loadScript(): Promise<void> {
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Turnstile failed to load"));
    document.head.appendChild(s);
  });
  return loading;
}

/** Cloudflare Turnstile bot check. Calls onToken with a fresh token (or "" when it expires). */
export function TurnstileWidget({ siteKey, onToken, resetKey = 0 }: { siteKey: string; onToken(token: string): void; resetKey?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const id = useRef<string | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    loadScript().then(() => {
      if (cancelled || !el.current || !window.turnstile) return;
      id.current = window.turnstile.render(el.current, { sitekey: siteKey, callback: onToken, "expired-callback": () => onToken("") });
    });
    return () => {
      cancelled = true;
      if (id.current) window.turnstile?.remove(id.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteKey]);
  useEffect(() => {
    if (resetKey && id.current) {
      onToken("");
      window.turnstile?.reset(id.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);
  return <div ref={el} className="min-h-[65px]" />;
}
