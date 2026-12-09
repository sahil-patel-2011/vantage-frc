"use client";

import { useEffect, useState } from "react";
import { desktopDevice } from "../../lib/desktop/device";

export function DeviceOptions() {
  const [hardware, setHardware] = useState<{ acceleration: boolean; restartNeeded: boolean } | null>(null);
  const [installable, setInstallable] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void desktopDevice()
      ?.read()
      .then((v) => {
        if (active) setHardware(v);
      })
      .catch(() => undefined);
    const installed =
      matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone;
    setInstallable(
      !installed &&
        (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
          (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)),
    );
    return () => {
      active = false;
    };
  }, []);
  if (hardware)
    return (
      <section className="appearance-more appearance-more--card">
        <label className="lm-toggle">
          <input
            type="checkbox"
            checked={hardware.acceleration}
            disabled={busy}
            onChange={async (event) => {
              const acceleration = event.target.checked;
              setBusy(true);
              setError("");
              try {
                const saved = await desktopDevice()?.save({ acceleration });
                if (!saved) throw new Error();
                setHardware(saved);
              } catch {
                setError("Couldn’t save this setting. Try again.");
              } finally {
                setBusy(false);
              }
            }}
          />
          <span>
            <strong>Hardware acceleration</strong>
            <small>
              Use this computer’s graphics hardware when available. Local AI also needs this setting.
            </small>
          </span>
        </label>
        {hardware.restartNeeded && <p role="status">Quit and reopen Vantage to change the graphics mode.</p>}
        {error && <p role="alert">{error}</p>}
      </section>
    );
  if (!installable) return null;
  return (
    <details className="appearance-more appearance-more--card">
      <summary data-disclosure>
        <h2>Add Vantage to your Home Screen</h2>
      </summary>
      <p>
        In Safari, open Share, then Add to Home Screen. If asked, turn on Open as Web App and tap Add. Launch
        Vantage from its icon and sign in.
      </p>
    </details>
  );
}
