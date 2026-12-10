# Dashboard product tour

The [public homepage](../../apps/web/app/page.tsx) opens with a 25-second silent recording: switch from **Field crew** to **Shop night**, open All tasks, and scroll the pit checklist. The desktop take shows the complete macOS Vantage window; the phone take shows the complete mobile viewport. The five chapters below it show Quick scout, the match forecast, a pick list, the team calendar and Onshape setup. No live team session is embedded in the public page.

## What the visitor is seeing
- The station assignments and match lineups are based on [2026 GRITS, qualification 32](https://www.thebluealliance.com/match/2026gagr_qm32). The scouting coverage, saved boards, meetings and task names are practice examples, not records of the teams shown.
- The replay calls Vantage’s scoring code with matches **before** qualification 32. It does not use that match’s outcome. One illustrated forecast is not an accuracy benchmark.
- The pick-list board illustrates the two finalists’ picks from the [GRITS alliance and qualification tables](https://www.thebluealliance.com/event/2026gagr). It is not a claim about a team’s private pick list. The scouting-tool comparison links to [Lovat](https://lovat.app/), its [collection guide](https://learn.lovat.app/guides/scouting-a-match) and [Scouting P.A.S.S.](https://github.com/PWNAGERobotics/ScoutingPASS).
- The desktop tour uses normal page scrolling, with the current screen beside its explanation. Phones, short viewports, reduced motion and browsers without JavaScript get the screens inline. The hero poster is useful without the video; playback is optional under reduced motion or data saving.

## Field score sheet
Home names the selected event and links to Event Day. If there is no event, it says “Team dashboard.” For a team match, the first projected score belongs to the team’s alliance, the second to its opponents. The lineups below follow that same order. Score ranges stay with their respective totals; win odds may be unavailable even when there are real score estimates.

The same bumper colours identify scouting stations. A covered station has a grey fill and a dashed alliance stripe. It still accepts an intentional second observer. In the rest of the workspace, page titles are not echoed in plain-text breadcrumbs, and arriving data no longer animates each row or card. Dragging, focus rings, touch targets, user-selected team accents and the real onboarding progress indicator remain.

## Refresh the media without a database
From the repository root, start the isolated app in one terminal:

```sh
PLAYWRIGHT_BASE_URL=http://127.0.0.1:3456 node scripts/start-gui-audit.mjs --database-free
```

In another terminal:

```sh
PLAYWRIGHT_BASE_URL=http://127.0.0.1:3456 node --import tsx scripts/marketing/capture-product-tour.ts
VANTAGE_UI_ATTACH_PORT=3456 npm run test:ui -- tests/ui/field-workspace.spec.ts tests/ui/dashboard-product-tour.spec.ts tests/ui/marketing-pages.spec.ts
```

The portable capture script drives the real routes against local browser fixtures, rejects non-loopback origins, and captures the entire desktop or phone viewport. No screenshot is cropped to a card. Native desktop captures can also be generated with `live-capture.ts --gallery` as described in the film instructions. Browser fixture checks exercise the UI, not live data persistence, live TBA requests or a team's account.

The command above refreshes the chapter stills. To update the homepage recordings or the narrated Help tutorial, use the [film production instructions](../../scripts/films/README.md).
