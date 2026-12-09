"use client";

import { useEffect, useState } from "react";

/** Re-read real time when the TV wakes up; don't repaint clocks in background tabs. */
export function useVisibleClock(enabled: boolean) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      timer = window.setTimeout(tick, 1000 - (time % 1000));
    };
    const visibility = () => {
      clearTimeout(timer);
      if (!document.hidden) tick();
    };
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [enabled]);
  return now;
}
