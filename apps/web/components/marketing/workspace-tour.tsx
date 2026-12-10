"use client";

import { useEffect, useRef, useState } from "react";
import { ProductCapture, screens, type TourScreen } from "./product-capture";

const chapters = [
  {id:"scout",screen:"scout", label:"Scout", title:"Six stations. One robot per scout.", copy:"Choose an open robot from the TBA lineup. A covered station stays selectable when you deliberately want a second observer. Match and pit reports can be saved on the device when the venue signal drops.", href:"/features#competition",link:"See competition tools"},
  {id:"strategy",screen:"forecast", label:"Predict", title:"Read the matchup before queue.", copy:"See your partners, opposing robots and projected alliance scores together. This GRITS qualification is a replay: the model only saw earlier matches in the archive, not the result it was predicting.",href:"/features/strategy",link:"Explore match strategy"},
  {id:"picks",screen:"picks",label:"Pick",title:"Build a list the drive team can discuss.",copy:"Drag teams between tiers, then switch to Discussion on the same list. This study board uses the actual first and second picks of the two GRITS finalists; their captains are in Watch.",href:"/features/strategy#scout-feed-title",link:"See the selection workflow"},
  {id:"plan",screen:"plan",label:"Plan",title:"Give the pit handoff a time and place.",copy:"The same workspace holds your practice calendar, duties and team tasks. A mentor can schedule a briefing; a student can see it on Home and RSVP from the calendar.",href:"/features#team",link:"Explore team tools"},
  {id:"build",screen:"build",label:"Build",title:"Give a rookie a first real CAD task.",copy:"Open a practice document, add FRCDesignApp in Onshape, then insert a component. The guide links on to the CAD version and prototype trial, so the lesson leads to work the team can use.",href:"/features/cad",link:"Explore CAD and build"},
] as const satisfies readonly {id:string;screen:TourScreen;label:string;title:string;copy:string;href:string;link:string}[];

export function WorkspaceTour() {
  const root = useRef<HTMLElement>(null);
  const [guided, setGuided] = useState(false);
  const [active, setActive] = useState(0);
  useEffect(() => {
    const section = root.current;
    if (!section || !("IntersectionObserver" in window)) return;
    const media = matchMedia("(min-width: 860px) and (min-height: 580px) and (prefers-reduced-motion: no-preference)");
    const steps = [...section.querySelectorAll<HTMLElement>("[data-tour-step]")];
    let observer: IntersectionObserver | undefined;
    function choose() {
      const line = window.innerHeight * .48;
      const next = steps.findIndex(node => node.getBoundingClientRect().bottom > line);
      setActive(next < 0 ? steps.length - 1 : next);
    }
    function configure() {
      observer?.disconnect();
      setGuided(media.matches);
      if (!media.matches) return;
      // A narrow reading line. On a fast scroll or history jump choose from
      // the actual rectangles, not the delivery order of observer entries.
      const top = Math.floor(window.innerHeight * .48);
      observer = new IntersectionObserver(choose, {rootMargin:`-${top}px 0px -${Math.max(0,window.innerHeight-top-2)}px 0px`,threshold:0});
      steps.forEach(node=>observer!.observe(node));
      choose();
    }
    configure(); media.addEventListener("change",configure);
    window.addEventListener("resize",configure); window.addEventListener("pageshow",configure);
    return () => { observer?.disconnect(); media.removeEventListener("change",configure);
      window.removeEventListener("resize",configure); window.removeEventListener("pageshow",configure); };
  }, []);
  return <section id="season" ref={root} className="workspace-tour mx-section" aria-labelledby="tour-title" data-guided={guided || undefined}>
    <div className="mx-wrap">
      <header className="tour-intro"><p className="field-kicker">Inside Vantage</p><h2 className="mx-h2" id="tour-title">Follow a team through the day.</h2>
        <p>Five stops in the actual app. Start at the field or jump to the work you do.</p>
        <nav aria-label="Product tour chapters">{chapters.map((ch,i)=><a key={ch.id} href={`#${ch.id}`} aria-current={guided && active===i ? "step" : undefined}>{ch.label}</a>)}</nav>
      </header>
      <div className="tour-layout"><div className="tour-steps">
        {chapters.map((ch,index)=><article id={ch.id} key={ch.id} data-tour-step="" data-active={index===active || undefined} aria-labelledby={`tour-${ch.id}`}>
          <div className="tour-copy"><p id={ch.id==="build" ? "learn" : undefined} className="tour-index"><span>0{index+1}</span> {screens[ch.screen].title}</p>
            <h3 id={`tour-${ch.id}`}>{ch.title}</h3>
            <p>{ch.copy}</p>
            {guided && <span className="mx-sr-only">{screens[ch.screen].alt}</span>}
            <a className="mx-link" href={ch.href}>{ch.link}</a>
          </div>
          <figure className={`tour-inline tour-plate tone-${ch.id}`}><ProductCapture screen={ch.screen}/></figure>
        </article>)}
      </div>
      {guided && <div className="tour-sticky" aria-hidden="true">
        <div className="tour-label"><strong>Vantage <b>/</b> {screens[chapters[active]!.screen].title}</strong><span>0{active+1} / 05</span></div>
        <div className="tour-screen-stack">{chapters.map((ch,index)=><div className={`tour-shot tour-plate tone-${ch.id}`} key={ch.id} data-show={index===active}>
          <ProductCapture screen={ch.screen} decorative/>
        </div>)}</div>
      </div>}
      </div>
      <p className="tour-source">Practice workspace with example tasks and meetings. Lineups and scores from <a href="https://www.thebluealliance.com/event/2026gagr">the 2026 GRITS archive</a>. A replay is not a live forecast.</p>
    </div>
  </section>;
}
