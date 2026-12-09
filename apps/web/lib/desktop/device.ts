type Theme = "system" | "dark" | "light";
type Status = { theme: Theme; acceleration: boolean; accelerationActive: boolean; restartNeeded: boolean };
type Device = {
  read(): Promise<Status | null>;
  save(patch: { theme?: Theme; acceleration?: boolean }): Promise<Status | null>;
};
export function desktopDevice(): Device | undefined {
  if (typeof window === "undefined") return;
  return (window as Window & { vantageDesktop?: { device?: Device } }).vantageDesktop?.device;
}
