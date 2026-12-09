# Competition workspace verification

The [desktop 0.2.0 release](https://github.com/sahil-patel-2011/vantage-frc/releases/tag/desktop-v0.2.0) is published. [Both standard public runners passed](https://github.com/sahil-patel-2011/vantage-frc/actions/runs/48355942391). The Windows setup and MSI and the universal Mac DMG match the hashes in `latest.json`. Installed Windows builds offer update and restart outside live operations. The ad-hoc Mac build and portable Windows build offer the download instead. Web Actions remain disabled.

## What changed on event day
- Pit TV → Build your own board → Match day: choose the stream, order the tiles, save and pair the TV. The same match identity scopes queue calls, scout intelligence and the score estimate. There is no 50% placeholder for a missing prediction.
- Scouts can take an open TBA station. Among otherwise equal stations, prefer the robot with fewer distinct reports. Leases and duplicate reports do not inflate its evidence count. A manual selection is never silently reassigned.
- Kickoff → placement rehearsal connects a practice template, Onshape parts-library setup and prototype tracking. A proposed game is not a published scoring rule.
- Ask AI saves unsent text on the device, isolated by account, team and conversation. Reloading does not send anything. Server history is paginated, not truncated to the newest 50 conversations. A failed send keeps its draft and retry ID. Team Writer drafts are explicitly labeled as shared.

## Verification boundaries
The database-free route census visited 246 registered workspace destinations at 390px/light and 1440px/dark. The final pass for each viewport reported zero accessibility findings, horizontal-overflow failures, uncaught page errors, over-budget shared toolbars, or repeated links within measured command groups. Many unconfigured features intentionally showed recovery states. These counts do not measure every record, role, or button callback.

Across 26 database-free browser stories, checks covered station contention, an intentional duplicate report, per-scout analytics, keyboard/touch board edits, TV layout and score orientation, CAD setup without OAuth, and chat retry/deletion. A persistent browser profile was quit and reopened under different accounts. A separate case changed the account before an old tab sent its draft: the write was refused, and the original scout recovered the text. These tests used mock API responses and a labeled stream frame, not customer records or a live model.

The credential-free full unit run passed 13,265 tests (15 skipped; integration-named files excluded). The additional shared-account binding test also passed. Repository lint and workspace typechecks passed. None of these substitutes for testing the database policies with real roles.

## Score replay
`apps/web/lib/strategy/match-score-feed.test.ts` predicts each match before adding its result, using the listed order of the committed 2026 records. On 521 matches where both models made a prediction, mean absolute alliance-score error was **86.30 points** with season evidence versus **91.73** using only that event; Brier score was **0.164** versus **0.183** (lower is better). Across all 575 matches with archived ratings, the new feed reproduced the prior validated model's **86.54** mean absolute error. This is not a newly measured gain over that model, or a guarantee about 2027. The published fixture has no first-seen timestamps for score corrections.

In live use, past event ratings are deduplicated by event and team, new results are limited by the forecast cutoff, and new games can use actual same-game totals without borrowing scoring categories. Staging acceptance still needs an authorized database: migrations `0740`–`0742` were grammar-checked but not applied. The production schema gate remains in force.
