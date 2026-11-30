"use client";
import { useState } from "react";

/** Holds the Turnstile token and builds the header Better Auth's captcha plugin reads. */
export function useCaptcha() {
  const [token, setToken] = useState("");
  const [resetKey, setResetKey] = useState(0);
  return {
    token,
    setToken,
    resetKey,
    /** Turnstile tokens are single-use; call after every submit. */
    reset: () => setResetKey((k) => k + 1),
    fetchOptions: () => ({ headers: { "x-captcha-response": token } }),
  };
}
