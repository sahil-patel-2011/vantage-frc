import { isPublicSignupOpen } from "@vantage/core/public-signup";
import ClaimWorkspaceClient from "./claim-client";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Claim your team",
  description: "Self-serve FRC team claim against the TBA cache.",
};

export default function ClaimPage() {
  return <ClaimWorkspaceClient publicSignupOpen={isPublicSignupOpen()} />;
}
