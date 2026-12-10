"use client";

import { useEffect, useRef, useState } from "react";
import { HOME_FILM } from "../../lib/product-films";

/** One silent pass through a real board switch. Keep the responsive capture
 * visible until a video frame is available, including on unsupported codecs. */
export function DashboardDemo() {
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<"poster"|"playing"|"paused"|"ended"|"unavailable">("poster");
  const [ready, setReady] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);
  const manual = useRef(false);

  function play() {
    const player = video.current;
    if (!player) return;
    if (!player.src) player.src = matchMedia("(max-width: 640px)").matches ? HOME_FILM.phone : HOME_FILM.desktop;
    if (player.ended) player.currentTime = 0;
    void player.play().catch(() => {
      if (player.error) { setHasFrame(false); setPhase("unavailable"); }
      else setPhase(old => old === "playing" ? "paused" : old);
    });
  }

  useEffect(() => {
    const player = video.current, anchor = frame.current;
    if (!player || !anchor || !player.canPlayType("video/mp4")) return;
    setReady(true);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const small = matchMedia("(max-width: 640px)");
    let started = false, inView = false;
    function sync() {
      if (!player) return;
      if (!inView || document.hidden) { player.pause(); return; }
      const saveData = (navigator as Navigator & {connection?:{saveData?:boolean}}).connection?.saveData;
      if (!started && !manual.current && !motion.matches && !saveData) { started = true; play(); }
    }
    function stopMotion() { if (motion.matches) player?.pause(); }
    function resetFormat() {
      player?.pause(); player?.removeAttribute("src"); player?.load();
      setHasFrame(false); setPhase("poster"); started = false; sync();
    }
    const observer = typeof IntersectionObserver === "function" ? new IntersectionObserver(([entry]) => {
      inView = Boolean(entry && entry.intersectionRatio >= .45); sync();
    }, { threshold: [0,.45] }) : null;
    observer?.observe(anchor);
    document.addEventListener("visibilitychange",sync);
    motion.addEventListener("change",stopMotion);
    small.addEventListener("change",resetFormat);
    return () => { observer?.disconnect(); player.pause(); document.removeEventListener("visibilitychange",sync);
      motion.removeEventListener("change",stopMotion); small.removeEventListener("change",resetFormat); };
  }, []);

  return <figure className="demo-window" aria-label="Dashboard walkthrough">
    <div className="demo-window-top"><span>Vantage <b>/</b> Home</span>
      {ready && phase !== "unavailable" ? <button type="button" onClick={()=>{
        manual.current = true;
        if (phase==="playing") video.current?.pause(); else play();
      }}><span aria-hidden="true">{phase==="playing" ? "Ⅱ" : "▷"}</span>{phase==="playing" ? "Pause demo" : phase==="ended" ? "Replay demo" : phase==="paused" ? "Resume demo" : "Play demo"}</button> : <small>Product walkthrough</small>}
    </div>
    <div className="demo-screen" ref={frame}>
      <picture><source media="(max-width:640px)" srcSet={HOME_FILM.phonePoster} width="576" height="1024"/>
        <img src={HOME_FILM.poster} width="1280" height="720" fetchPriority="high"
          alt="The full Vantage workspace on the Field crew board. The recording switches to Shop night, opens All tasks and scrolls the checklist."/>
      </picture>
      <video ref={video} muted playsInline preload="none" aria-hidden="true" tabIndex={-1}
        data-show={hasFrame && phase !== "unavailable"} onPlaying={() => {setHasFrame(true);setPhase("playing");}}
        onPause={e=>{const el=e.currentTarget; if (el.paused && !el.error && !el.ended && el.currentSrc) setPhase(old=>old==="unavailable" ? old : "paused");}}
        onEnded={()=>setPhase("ended")} onError={()=>{setHasFrame(false);setPhase("unavailable");}} />
    </div>
    <figcaption><div><strong>From the matchup to the pit checklist</strong><span>Watch a board switch, open All tasks and follow the work down the list. Recorded in a practice workspace.</span></div>
    </figcaption>
  </figure>;
}
