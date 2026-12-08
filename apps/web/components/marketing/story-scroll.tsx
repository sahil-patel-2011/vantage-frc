"use client";

import { useEffect } from "react";

/**
 * The home page's season story (home-sections.tsx, marketing-story.css): marks the step whose
 * middle is in the middle of the screen, and the matching screen in the pinned window, so the
 * window changes as you read. Before this runs, and without IntersectionObserver, the first
 * screen shows and no step is dimmed.
 */
export function StoryScroll() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-story]");
    if (!root || !("IntersectionObserver" in window)) return;
    const steps = Array.from(root.querySelectorAll<HTMLElement>("[data-story-step]"));
    const marked = Array.from(root.querySelectorAll<HTMLElement>("[data-story-screen], [data-story-step]"));
    const show = (index: string) => {
      if (root.dataset.storyActive === index) return;
      root.dataset.storyActive = index;
      for (const el of marked) el.toggleAttribute("data-active", (el.dataset.storyScreen ?? el.dataset.storyStep) === index);
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) show((entry.target as HTMLElement).dataset.storyStep ?? "0");
        }
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    steps.forEach((step) => io.observe(step));
    return () => io.disconnect();
  }, []);
  return null;
}
