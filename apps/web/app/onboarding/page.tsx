import { Suspense } from "react";
import OnboardingClient from "./onboarding-client";
import { OnboardingLoadShell } from "./onboarding-chrome";
import { onboardingLoadCopy } from "../../lib/onboarding";
import "./onboarding-flow.css";
import "../vantage-scan-auth.css";

export const metadata = {
  title: "Onboarding",
};

export default function OnboardingPage() {
  return (
    <Suspense fallback={<OnboardingLoadShell copy={onboardingLoadCopy("loading", null)} />}>
      <OnboardingClient />
    </Suspense>
  );
}
