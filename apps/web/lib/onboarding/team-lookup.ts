/**
 * Live feedback for the team-number field on onboarding step 2.
 *
 * HONESTY NOTE. There is no endpoint a not-yet-member may call to ask "does FRC
 * team N have a Vantage workspace?" — deliberately, since that would let anyone
 * enumerate which teams are customers. So this model never guesses. It reports
 * only what the server has actually told this session:
 *
 *   - `lockedTeamNumber` / `lockedOrgName` from `GET /api/onboarding` (an invite
 *     or an existing request already bound this account to a real workspace), and
 *   - the outcome of the last submit: `completeOnboarding` calls
 *     `request_workspace_access()`, which raises "No Vantage workspace exists for
 *     FRC team N yet". Only that explicit failure sets `workspaceMissing` in
 *     the submission response. A saved preferred number or `accessStatus:
 *     "none"` alone does not establish whether the workspace exists.
 *
 * Anything else is reported as `unchecked`: the number is well-formed and we say
 * plainly that Vantage checks it on submit. We never render "Team 1234 exists"
 * from a guess.
 */

export type TeamLookupAccessStatus =
  | "approved"
  | "invited"
  | "pending"
  | "declined"
  | "withdrawn"
  | "none";

export type TeamLookupKind =
  | "blank"
  | "no_team"
  | "incomplete"
  | "invalid"
  | "locked"
  | "requested"
  | "invited"
  | "declined"
  | "no_workspace"
  | "unchecked";

export type TeamLookupTone = "neutral" | "info" | "good" | "warn" | "error";

export type TeamLookupResult = {
  kind: TeamLookupKind;
  tone: TeamLookupTone;
  /** Parsed number, or null when blank/unparseable. */
  teamNumber: number | null;
  title: string;
  body: string;
  /** False blocks "Continue" — the field needs fixing first. */
  ok: boolean;
  action: { href: string; label: string } | null;
  /** Locked because this account is already a member (accepted invite / approved). */
  joined?: boolean;
  /** Locked by a pending invite: finishing onboarding joins the team (migration 0686). */
  invited?: boolean;
};

export type TeamLookupInput = {
  /** Raw field text, exactly as typed. */
  raw: string;
  /** "I don't have a team number yet" is ticked. */
  noTeam: boolean;
  /** Field is not editable because an invite/request already bound a team. */
  locked?: boolean;
  lockedTeamNumber?: number | null;
  lockedOrgName?: string | null;
  accessStatus?: TeamLookupAccessStatus | null;
  /** The saved preferred number; saving it alone is not a directory lookup. */
  knownTeamNumber?: number | null;
  /** Explicit failure from requesting this exact team's access. */
  workspaceMissing?: boolean;
  publicSignupOpen?: boolean;
  /** This person's open or answered request to put this team on Vantage (0733). */
  teamRequest?: { teamNumber: number; status: string } | null;
  /** Adults get the /claim path; students are told to ask a mentor. */
  adult?: boolean;
  /** The team was set up for this person to own (not an invite to join someone else's). */
  owner?: boolean;
};

export const TEAM_NUMBER_MIN = 1;
export const TEAM_NUMBER_MAX = 99999;

/** Roles that may create a team for a team that has none yet. */
export function isAdultRole(teamRole: string | null | undefined): boolean {
  return teamRole === "mentor" || teamRole === "coach" || teamRole === "parent";
}

/** Digits only, capped at 5 — the inputMode="numeric" field's sanitizer. */
export function sanitizeTeamNumberInput(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, TEAM_NUMBER_MAX.toString().length);
}

/** null when the text is not a usable FRC team number. */
export function parseTeamNumber(raw: string): number | null {
  const digits = raw.trim();
  if (!digits || !/^\d+$/.test(digits)) return null;
  const value = Number(digits);
  if (!Number.isInteger(value)) return null;
  if (value < TEAM_NUMBER_MIN || value > TEAM_NUMBER_MAX) return null;
  return value;
}

export function lookupTeamNumber(input: TeamLookupInput): TeamLookupResult {
  const parsed = parseTeamNumber(input.raw);
  const trimmed = input.raw.trim();

  if (input.noTeam) {
    return {
      kind: "no_team",
      tone: "neutral",
      teamNumber: null,
      title: "No team number yet",
      body:
        "You can finish without one. Add a number later in Account and that team still has to approve you — nothing joins you automatically.",
      ok: true,
      action: null,
    };
  }

  // The field says "Optional", so a blank one is an answer: no team yet, same as the checkbox.
  // It used to block Continue with "Enter your FRC team number".
  if (!trimmed) {
    return {
      kind: "blank",
      tone: "neutral",
      teamNumber: null,
      title: "No team number yet? That's fine",
      body: `Leave it blank to finish without one, or enter your team's number (${TEAM_NUMBER_MIN}–${TEAM_NUMBER_MAX}) to ask that team to let you in. You can add it later in Account.`,
      ok: true,
      action: null,
    };
  }

  if (parsed == null) {
    return {
      kind: "invalid",
      tone: "error",
      teamNumber: null,
      title: "That isn't an FRC team number",
      body: `Expected digits only, ${TEAM_NUMBER_MIN}–${TEAM_NUMBER_MAX}. Enter the number on your robot bumper, not the team name.`,
      ok: false,
      action: null,
    };
  }

  if (input.locked && input.lockedTeamNumber === parsed) {
    const joined = input.accessStatus === "approved";
    const invited = input.accessStatus === "invited";
    const orgName = input.lockedOrgName?.trim();
    // Most teams are named "Team 6925"; "Team 6925 · Team 6925" read as a stutter.
    const title =
      orgName && orgName.toLowerCase() !== `team ${parsed}` ? `${orgName} · Team ${parsed}` : `Team ${parsed}`;
    return {
      kind: "locked",
      tone: "good",
      teamNumber: parsed,
      title,
      body: input.owner
        ? "You're the owner. Finishing these steps opens the team for you."
        : joined
        ? "You are on this team already — you joined through your invite, so the number is set."
        : invited
          ? "This team invited you. Finishing these steps puts you on it."
          : "This account is already tied to that team through an open request, so the number can't change here.",
      ok: true,
      action: null,
      joined,
      invited,
    };
  }

  const serverSaw = input.knownTeamNumber != null && input.knownTeamNumber === parsed;

  if (serverSaw && input.accessStatus === "invited") {
    return {
      kind: "invited",
      tone: "good",
      teamNumber: parsed,
      title: `Team ${parsed} invited you`,
      body: "Finishing these steps puts you on the team. No need to find the email.",
      ok: true,
      action: null,
      invited: true,
    };
  }

  if (serverSaw && input.accessStatus === "pending") {
    return {
      kind: "requested",
      tone: "info",
      teamNumber: parsed,
      title: `Team ${parsed}'s owners are reviewing you`,
      body: "That team exists and your request is already with them. Only they can let you in.",
      ok: true,
      action: null,
    };
  }

  if (serverSaw && input.accessStatus === "declined") {
    return {
      kind: "declined",
      tone: "warn",
      teamNumber: parsed,
      title: `Team ${parsed} did not approve that request`,
      body: "If you picked the wrong number, change it here and submit again.",
      ok: true,
      action: null,
    };
  }

  if (input.teamRequest?.teamNumber === parsed && input.teamRequest.status === "pending") {
    return {
      kind: "requested",
      tone: "info",
      teamNumber: parsed,
      title: `Vantage is reviewing Team ${parsed}`,
      body: "You asked to set this team up. You'll get an email when it's approved, and you'll run the team.",
      ok: true,
      action: null,
    };
  }

  // Absence is not a request receipt. Only the returned pending row above
  // proves somebody has been asked to review a new team.
  if (serverSaw && input.workspaceMissing && (input.accessStatus === "none" || input.accessStatus == null)) {
    return {
      kind: "no_workspace",
      tone: "info",
      teamNumber: parsed,
      title: `Team ${parsed} isn't on Vantage yet`,
      body: input.publicSignupOpen === false ? "New team registration is closed. No setup request was sent." : "No setup request has been confirmed. You can request the team for review.",
      ok: true,
      action: input.publicSignupOpen === false ? { href: "/#waitlist", label: "Join the waitlist" } : null,
    };
  }

  return {
    kind: "unchecked",
    tone: "info",
    teamNumber: parsed,
    title: `You'll ask to join Team ${parsed}`,
    body: input.publicSignupOpen === false ? "If your team is on Vantage, its leaders review your request. For a new team, join the waitlist instead."
      : "When you finish, the team's owners get your request. If the team isn't on Vantage yet, the Vantage team reviews it instead, and you can become its owner.",
    ok: true,
    action: null,
  };
}
