export const screens = {
  home: { title: "Home", alt: "The Home dashboard with match, result and task widgets.", width:1344, height:820, phoneWidth:390, phoneHeight:680 },
  scout: { title: "Quick scout", alt: "Six alliance stations for GRITS Qual 32, with an action to scout an open robot.", width:880,height:317,phoneWidth:366,phoneHeight:332 },
  forecast: { title: "Match forecast", alt: "The red alliance lineup, win estimate and projected scores on the Next match card.", width:600,height:449,phoneWidth:358,phoneHeight:584 },
  picks: { title: "Pick list", alt: "Pick-list tiers showing the two finalists’ first picks and qualification records from GRITS.", width:1020,height:259,phoneWidth:358,phoneHeight:245 },
  plan: { title: "Team calendar", alt: "A practice agenda with a drive-team briefing, a pit handoff and a scouting debrief.", width:744,height:559,phoneWidth:358,phoneHeight:575 },
  build: { title: "Onshape setup", alt: "Vantage's three-step guide to a practice document, the FRCDesign parts library and inserting a component.", width:1020,height:514,phoneWidth:358,phoneHeight:606 },
} as const;
export type TourScreen = keyof typeof screens;

/** Already-optimized captures with separate phone compositions. No embedded
 * signed-in pages, live integrations, cookies or external image servers. */
export function ProductCapture({ screen, decorative = false }: { screen: TourScreen; decorative?: boolean }) {
  const image = screens[screen];
  return <picture className="product-capture">
    <source media="(max-width:640px)" srcSet={`/product-tour/${screen}-phone.webp`} width={image.phoneWidth} height={image.phoneHeight}/>
    <img src={`/product-tour/${screen}.webp`} width={image.width} height={image.height}
      alt={decorative ? "" : image.alt} decoding="async" loading="lazy" />
  </picture>;
}

export function ProductFigure({screen, caption}: {screen:TourScreen; caption:string}) {
  return <figure className="public-product-figure"><ProductCapture screen={screen}/><figcaption>{caption}</figcaption></figure>;
}
