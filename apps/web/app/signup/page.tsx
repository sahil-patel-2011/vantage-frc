import { getPublicAuthCapabilities, isEmailDeliveryConfigured } from "@vantage/core";
import { isBackupMode } from "@vantage/db/backup-mode";
import { EntryFrame } from "../../components/entry/entry-frame";
import { SignupOptions } from "./signup-options";

export const dynamic = "force-dynamic";
export const metadata = { title: "Get started", description: "Join your FRC team on Vantage or get started with a new team." };

export default function SignupPage() {
  const paused = isBackupMode();
  return <EntryFrame label="Get started" heading="One account for your FRC team" description="Use the same account to scout a match, check a pit task or plan a build night.">
    <SignupOptions initialOpen={!paused && getPublicAuthCapabilities().publicSignup} paused={paused} waitlistReady={!paused || isEmailDeliveryConfigured()}/>
  </EntryFrame>;
}
