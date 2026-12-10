"use client";

import { useCallback, useState } from "react";
import guide from "../../lib/help/navigation-film.json";
import { NAVIGATION_FILM } from "../../lib/product-films";

export function NavigationTutorial() {
  const [unavailable, setUnavailable] = useState(false);
  const attach = useCallback((player: HTMLVideoElement | null) => {
    // Native controls work before hydration, including a failed network load.
    if (player?.error) setUnavailable(true);
  }, []);
  return <section className="help-film" id="navigation-video" aria-labelledby="navigation-video-title">
    <p className="help-film-label">Video guide · {guide.seconds} seconds</p>
    <h2 id="navigation-video-title">{guide.title}</h2>
    {unavailable ? <p role="status">The video couldn’t load. The same instructions are below.</p> :
      <video ref={attach} controls playsInline preload="none" width="1280" height="720" poster={NAVIGATION_FILM.poster}
        aria-labelledby="navigation-video-title" onError={e => { if(e.currentTarget.error) setUnavailable(true); }} src={NAVIGATION_FILM.video}>
        <track kind="captions" src={NAVIGATION_FILM.captions} srcLang="en" label="English" />
      </video>}
    <details open={unavailable || undefined}>
      <summary>Read the transcript</summary>
      <ol>{guide.steps.map(step => <li key={step.start}>{step.spoken}</li>)}</ol>
    </details>
  </section>;
}
