// Seconds, source captures and spoken lines for three different edits.
import guide from "../../apps/web/lib/help/navigation-film.json" with { type: "json" };

export const films = {
  promo: {
    seconds: 24, dir: "", title: "From the shop to the field",
    shots: [
      [0, "Six robots.", "Which one still needs a scout?", "stations", "Six robots are on the field. Which one still needs a scout?"],
      [4.5, "Take an open station.", "4112 · Red 3", "robot", "Pick an open station. Now your match form is set to the right robot."],
      [9.5, "Read the matchup.", "GRITS · Qual 32 replay", "score", "Before queue, the drive team can check both lineups and the projected score."],
      [15.5, "Back in the shop.", "Shop night · Team tasks", "tasks", "Back in the shop, switch boards and pick up the next task."],
      [20, "From the shop\nto the field.", "For FIRST Robotics Competition teams", "brand", "Vantage. From the shop to the field."],
    ],
  },
  tutorial: {
    seconds: guide.seconds, dir: "tutorial", title: guide.title,
    shots: guide.steps.map(({start, heading, spoken}, i) => [
      start, heading, ["01 / 04   ·   Desktop","02 / 04   ·   Default bottom bar","03 / 04   ·   Menu and search","04 / 04   ·   Team calendar"][i],
      ["rail","phone","search","agenda"][i], spoken,
    ]),
  },
  marketing: {
    seconds: 15, dir: "marketing", title: "One dashboard. Two jobs.",
    shots: [
      [0, "Field crew", "The next matchup", "field"],
      [5, "Change boards", "Open the board menu", "boards"],
      [9, "Shop night", "Team tasks come first", "shop"],
    ],
  },
};
