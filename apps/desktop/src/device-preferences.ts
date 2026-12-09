import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type DesktopTheme = "system" | "light" | "dark";
export type DevicePreferences = { theme: DesktopTheme; acceleration: boolean; setupDone: boolean };
export const deviceDefaults: DevicePreferences = { theme: "system", acceleration: true, setupDone: false };
export function isDesktopTheme(value: unknown): value is DesktopTheme {
  return value === "system" || value === "light" || value === "dark";
}
export function readDevicePreferences(dir: string): DevicePreferences {
  try {
    const raw = JSON.parse(readFileSync(join(dir, "device-preferences.json"), "utf8"));
    return { theme: isDesktopTheme(raw.theme) ? raw.theme : "system", acceleration: raw.acceleration !== false, setupDone: raw.setupDone === true };
  } catch { return { ...deviceDefaults }; }
}
/** Read before Electron's ready event; don't let a failed write become an apparent saved setting. */
export function saveDevicePreferences(dir: string, value: DevicePreferences) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "device-preferences.json");
  writeFileSync(file + ".tmp", JSON.stringify(value), { mode: 0o600 });
  renameSync(file + ".tmp", file);
}
