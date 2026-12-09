/** Selected tasks from released games, not a census or odds for an unreleased game. */
const archive = "https://www.firstinspires.org/resources/library/frc/archived-games";
const examples = [
  { year: 2023, game: "CHARGED UP", task: "placement", observation: "Robots placed cones and cubes on a multi-level grid.", source: archive },
  { year: 2024, game: "CRESCENDO", task: "shooting", observation: "Robots shot notes into the speaker.", source: archive },
  { year: 2025, game: "REEFSCAPE", task: "placement", observation: "Robots scored coral at four reef levels.", source: "https://firstfrc.blob.core.windows.net/frc2025/Manual/2025GameManual.pdf" },
  { year: 2025, game: "REEFSCAPE", task: "shooting", observation: "The net was a separate scoring target for algae.", source: "https://firstfrc.blob.core.windows.net/frc2025/Manual/2025GameManual.pdf" },
  { year: 2026, game: "REBUILT", task: "shooting", observation: "Robots scored fuel in the active hub.", source: "https://firstfrc.blob.core.windows.net/frc2026/Manual/HTML/2026GameManual.htm" },
] as const;

const scenarios = [
  { task: "placement", label: "If placement returns", trial: "Try a floor pickup and release at two heights. Compare an elevator or arm with the same gripper; record misses as well as successes." },
  { task: "shooting", label: "If shooting returns", trial: "Repeat a pickup and shot from two marked distances. Count pieces scored and missed separately from pieces fed to a partner." },
] as const;

export function historicalScenarios(targetYear: number) {
  return scenarios.flatMap(scenario => {
    const precedents = examples.filter(example => example.task === scenario.task && example.year < targetYear);
    return precedents.length ? [{ ...scenario, precedents }] : [];
  });
}
