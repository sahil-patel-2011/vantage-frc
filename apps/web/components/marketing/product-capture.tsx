export const screens = {
  home: { title: "Home", alt: "The full GRITS event dashboard on the Shop night board, with pit tasks and the practice calendar." },
  scout: { title: "Quick scout", alt: "The scouting workspace shows six stations for GRITS Qual 32. Team 6772 already has a scout." },
  forecast: { title: "Match forecast", alt: "The full dashboard showing the Qual 32 replay, with projected scores of 137 for red and 95 for blue." },
  picks: { title: "Pick list", alt: "The alliance-selection workspace with a GRITS study board arranged into pick tiers." },
  plan: { title: "Team calendar", alt: "The calendar workspace in List view with the drive-team briefing and pit handoff." },
  build: { title: "Onshape setup", alt: "The CAD workspace showing where to set up a practice document and the FRCDesign parts library." },
} as const;
export type TourScreen = keyof typeof screens;

/** Already-optimized captures with separate phone compositions. No embedded
 * signed-in pages, live integrations, cookies or external image servers. */
export function ProductCapture({ screen, decorative = false }: { screen: TourScreen; decorative?: boolean }) {
  const image = screens[screen];
  return <picture className="product-capture">
    <source media="(max-width:640px)" srcSet={`/product-tour/${screen}-phone.webp`} width={792} height={1408}/>
    <img src={`/product-tour/${screen}.webp`} width={1536} height={864}
      alt={decorative ? "" : image.alt} decoding="async" loading="lazy" />
  </picture>;
}

export function ProductFigure({screen, caption}: {screen:TourScreen; caption:string}) {
  return <figure className="public-product-figure"><ProductCapture screen={screen}/><figcaption>{caption}</figcaption></figure>;
}
