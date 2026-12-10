import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { films } from "./story.mjs";

if (!process.argv[2]) throw Error("Specify a new output directory; keep the previous voice tracks intact.");
const out = resolve(process.argv[2]);
for (const film of [films.promo, films.tutorial]) {
  const dir = join(out, film.dir, "composition/assets");
  mkdirSync(dir, { recursive: true });
  for (const [i, shot] of film.shots.entries()) {
    const target = join(dir, `voice-${i + 1}.wav`);
    const budget = (film.shots[i + 1]?.[0] ?? film.seconds) - shot[0] - .35;
    let speed = 1;
    for (let attempt = 0; attempt < 3; attempt++) {
      execFileSync("npm", ["exec", "--yes", "--package=hyperframes@0.10.29", "--", "hyperframes", "tts", shot[4],
        "--voice", "af_heart", "--speed", String(speed), "--output", target], { stdio: "inherit" });
      const duration = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", target], { encoding: "utf8" }));
      if (duration <= budget) break;
      speed = Math.ceil(100 * speed * duration / budget) / 100;
      if (speed > 1.18 || attempt === 2) throw Error(`Shorten shot ${i + 1} of ${film.title}: ${duration}s voice, ${budget}s slot`);
    }
  }
}
