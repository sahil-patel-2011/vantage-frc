"use client";

import { useEffect, useState } from "react";

export const EARLY_ACCESS_HREF = "mailto:vantagefrc@gmail.com?subject=Vantage%20early%20access&body=Team%20number%3A%20%0ATeam%20name%3A%20%0AYour%20role%3A%20%0AWhat%20would%20you%20like%20to%20try%3F%20";

/** The live auth gate, rather than a cached marketing build, decides whether signup is open. */
let statusRequest: { at: number; result: Promise<boolean> } | null = null;
function signupOpen(): Promise<boolean> {
  if (!statusRequest || Date.now() - statusRequest.at > 10_000) {
    statusRequest = { at: Date.now(), result: fetch("/api/auth/status", { cache: "no-store" })
      .then(async response => response.ok ? response.json() : null)
      .then((data: { publicSignup?: boolean } | null) => data?.publicSignup === true).catch(() => false) };
  }
  return statusRequest.result;
}

export function usePublicSignupOpen(initialOpen = false) {
  const [open, setOpen] = useState(initialOpen);
  useEffect(() => {
    let cancelled = false;
    function refresh() {
      void signupOpen().then(value => { if (!cancelled) setOpen(value); });
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => { cancelled = true; window.removeEventListener("focus", refresh); };
  }, []);
  return open;
}
