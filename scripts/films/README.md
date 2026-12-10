# Vantage product films

The public homepage plays a silent, 15-second Field crew → Shop night animation in the appropriate orientation. The [navigation article](../../apps/web/app/help/help-article-client.tsx) plays the 24-second tutorial on demand, with English captions and a searchable article. `navigation-film.json` is the shared source for its narration and text transcript. The separate narrated promo is a personal export, not another autoplay or download on the homepage.

## Rebuild locally
Use Node 22.19+, FFmpeg/FFprobe, the full `brag` skill, and Hyperframes 0.10.29. The local speech backend needs a Python environment with `kokoro-onnx` and `soundfile`. No Vantage account, database, external voice provider or cloud rendering is involved.

Start `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3476 node scripts/start-gui-audit.mjs --database-free` in a separate terminal. From the repository root, choose a **new** output directory for another run:

```sh
OUT="brag-output-$(date +%Y-%m-%d-%H%M%S)"
export PLAYWRIGHT_BASE_URL=http://127.0.0.1:3476
export HYPERFRAMES_PYTHON="$HOME/.cache/vantage-film-tools/kokoro/bin/python"
export BRAG_SKILL_DIR="$HOME/.agents/skills/brag"
# Set HYPERFRAMES_DIST to the installed hyperframes package's dist/ folder.
node --import tsx scripts/films/capture.ts "$OUT"
node scripts/films/narrate.mjs "$OUT"
node scripts/films/compose.mjs "$OUT"
```

In each `composition/` (at the output root and under `tutorial/`, `marketing/`, `marketing-phone/`), run `npx --yes --package=hyperframes@0.10.29 hyperframes check --json`. Require zero errors, actual text contrast coverage, and visually inspect settled frames and the pointer targets. Then run `npx --yes --package=hyperframes@0.10.29 hyperframes render --quality delivery --fps 30 --workers 2 --output ../brag.raw.mp4`.

Back at the repo root, `node scripts/films/finish.mjs "$OUT"` writes:
- `brag.mp4`, with the chosen poster baked into frame zero, normalized audio and embedded English subtitles.
- `Vantage-share-kit.zip` with the promo, standalone poster, captions, share copy, and credits.
- Compact H.264 website exports, posters and WebVTT under `apps/web/public/films/`. No soundtrack is shipped on either homepage cut.

Capture uses real navigation, search results, board selections and a station selection in a local practice workspace. The match data is a labelled [GRITS replay](https://www.thebluealliance.com/match/2026gagr_qm32). The promo uses “Happy Beats / Business Moves”, Vol. 12, by [Sascha Ende](https://ende.app/en), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), excerpted, mixed and faded; the click is by Kenney (CC0). Keep the music credit with redistributed copies.
