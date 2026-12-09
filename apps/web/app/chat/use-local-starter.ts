"use client";
import { useEffect, useState } from "react";

/** An idle, generic example only. Never consumes or replaces the person's draft. */
export function useLocalStarter(enabled: boolean) {
  const [idea, setIdea] = useState<string | null>(null);
  useEffect(() => {
    const bridge = (
      window as Window & { vantageDesktop?: { localAi?: { starter?: () => Promise<string | null> } } }
    ).vantageDesktop?.localAi;
    if (!enabled || !bridge?.starter || document.hidden || !window.requestIdleCallback) return;
    let active = true;
    const handle = window.requestIdleCallback(() => {
      if (!document.hidden)
        void bridge.starter!()
          .then((text) => {
            if (active && text) setIdea(text);
          })
          .catch(() => undefined);
    });
    return () => {
      active = false;
      window.cancelIdleCallback(handle);
    };
  }, [enabled]);
  return idea;
}
