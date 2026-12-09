import { defineConfig } from "@playwright/test";
import { ANALYTICS_CONSENT_COOKIE, serializeConsent } from "./apps/web/lib/product-analytics/consent";

// Presentation and client-interaction tests only. API responses are intercepted;
// the isolated application server has no database or provider credentials.
// An already-running `start-gui-audit.mjs --database-free` can be shared with
// the IDE browser. Never attach these fixtures to a hosted origin.
const attachPort = process.env.VANTAGE_UI_ATTACH_PORT;
if (attachPort && !/^[1-9]\d{0,4}$/.test(attachPort)) throw new Error("Expected a loopback fixture server port.");
const origin = `http://127.0.0.1:${attachPort || 3419}`;
process.env.PLAYWRIGHT_BASE_URL = origin;
export default defineConfig({
  testDir: "tests",
  testMatch: [/[/\\]ui[/\\].*\.spec\.ts$/, /[/\\]browser[/\\](?:account-recovery-methods|competition-day-fixture|home-phone-placement|pit-and-build-actions|scouting-station-start|team-practice-actions)\.spec\.ts$/],
  workers: 1,
  retries: 0,
  timeout: 60_000,
  outputDir: "test-results/ui",
  reporter: [["list"], ["html", { outputFolder: "playwright-report/ui", open: "never" }]],
  use: { baseURL: origin, browserName: "chromium", trace: "retain-on-failure", screenshot: "only-on-failure",
    storageState: {cookies:[{name:ANALYTICS_CONSENT_COOKIE,value:serializeConsent("denied"),domain:"127.0.0.1",path:"/",expires:-1,
      sameSite:"Lax",httpOnly:false,secure:false}],origins:[]} },
  webServer: attachPort ? undefined : {
    command: "node scripts/start-gui-audit.mjs --database-free",
    url: `${origin}/privacy`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { PLAYWRIGHT_BASE_URL: origin },
  },
});
