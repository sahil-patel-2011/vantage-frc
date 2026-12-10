# Vantage product films

The homepage plays a silent, 25-second recording of the board switch and pit checklist. The [navigation article](../../apps/web/app/help/help-article-client.tsx) plays a separate 40-second narrated desktop lesson, with captions and a transcript. The 74-second narrated promo stays with the owner. None of these films pans or zooms a screenshot: the desktop source is a ScreenCaptureKit recording of Vantage's own Electron window, including its native title bar. The mobile cut records a separate complete phone viewport.

## Rebuild locally
For native capture use macOS 15+ with window recording permission and the Swift compiler. Use Node 22.19+, FFmpeg/FFprobe, the full `brag` skill, and Hyperframes 0.10.29. The local speech backend needs a Python environment with `kokoro-onnx` and `soundfile`. No Vantage account, database, external voice provider or cloud rendering is involved.

Start `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3476 node scripts/start-gui-audit.mjs --database-free` in a separate terminal. From the repository root, choose a **new** output directory for another run:

```sh
OUT="brag-output-$(date +%Y-%m-%d-%H%M%S)"
export PLAYWRIGHT_BASE_URL=http://127.0.0.1:3476
export HYPERFRAMES_PYTHON="$HOME/.cache/vantage-film-tools/kokoro/bin/python"
export BRAG_SKILL_DIR="$HOME/.agents/skills/brag"
# Set HYPERFRAMES_DIST to the installed hyperframes package's dist/ folder.
npm run build --workspace=@vantage/desktop
node --import tsx scripts/films/live-capture.ts "$OUT" desktop --rehearse
node --import tsx scripts/films/live-capture.ts "$OUT" desktop
node --import tsx scripts/films/live-capture.ts "$OUT" phone
node --import tsx scripts/films/live-capture.ts "$OUT" desktop --gallery
node --import tsx scripts/films/live-capture.ts "$OUT" phone --gallery
node scripts/films/narrate.mjs "$OUT"
node scripts/films/compose.mjs "$OUT"
```

In each `composition/` (at the output root and under `tutorial/`, `marketing/`, `marketing-phone/`), run `npx --yes --package=hyperframes@0.10.29 hyperframes check --json`. Require zero errors, actual text contrast coverage, and visually inspect settled frames and the pointer targets. Then run `npx --yes --package=hyperframes@0.10.29 hyperframes render --quality delivery --fps 30 --workers 2 --output ../brag.raw.mp4`.

Back at the repo root, `node scripts/films/finish.mjs "$OUT"` writes:
- `brag.mp4`, with the chosen poster baked into frame zero, normalized audio and embedded English subtitles.
- `Vantage-share-kit.zip` with the promo, standalone poster, captions, share copy, and credits.
- Compact H.264 website exports, posters and WebVTT under `apps/web/public/films/`. No soundtrack is shipped on either homepage cut.

Run `node scripts/films/verify-recordings.mjs "$OUT"` on the finished files. It compares the encoded window against the live take at each chapter, checks for real movement during the logged scroll, checks the poster in frame zero and verifies that the phone compositor filled its recording canvas. If only one orientation needs a new encode, `compose.mjs` and `finish.mjs` accept its variant name as the second argument.

The optional `--gallery` runs save complete native windows and phone viewports in `$OUT/gallery/`. Review all twelve before replacing their namesakes in `apps/web/public/product-tour/`. The public image dimensions are 1536×864 and 792×1408; no control or card is enlarged separately.

The capture harness launches the compiled app with an isolated temporary profile. The native recorder requires both the selected window ID and its process ID; it never records the display, microphone, system audio or a neighbouring window. A pointer follows the real input events. The practice task endpoint handles creation and completion in memory, and the same state feeds Home and Tasks. Each take records its actual clicks, scroll distances, navigation and acknowledged changes in `takes/*.take.json`; the cut map retains the source time for each chapter. The compositor uses `object-fit: contain` and one fixed-scale recording. Only the small chapter shelf is translucent.

The match data is a labelled [GRITS replay](https://www.thebluealliance.com/match/2026gagr_qm32). The promo uses “Happy Beats / Business Moves”, Vol. 12, by [Sascha Ende](https://ende.app/en), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), excerpted, mixed and faded; the click is by Kenney (CC0). Keep the music credit with redistributed copies.
