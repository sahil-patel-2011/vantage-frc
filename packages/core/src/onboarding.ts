import type { PoolClient } from "@neondatabase/serverless";
import { withSavepointOrThrow } from "@vantage/db/savepoint";
import { assertLegalAccepted, recordLegalAcceptance } from "./legal";
import { acceptMyOrganizationInvite } from "./membership";
import { assertMinimumAge } from "./eligibility";
import { isPublicSignupOpen } from "./public-signup";

export const GENDER_OPTIONS = [
  "female",
  "male",
  "non_binary",
  "prefer_not_to_say",
  "other",
] as const;

export const TEAM_ROLE_OPTIONS = [
  "student",
  "mentor",
  "coach",
  "parent",
  "other",
] as const;

export const CREW_ROLE_OPTIONS = [
  "scout",
  "driver",
  "operator",
  "mechanical",
  "electrical",
  "programming",
  "cad",
  "pit",
  "business",
  "other",
] as const;

export const PRIMARY_FOCUS_OPTIONS = ["competition", "build", "business", "leadership"] as const;

export const TEAM_AFFILIATION_OPTIONS = [
  "private_school",
  "public_school",
  "community",
] as const;

export type GenderOption = (typeof GENDER_OPTIONS)[number];
export type TeamRoleOption = (typeof TEAM_ROLE_OPTIONS)[number];
export type CrewRoleOption = (typeof CREW_ROLE_OPTIONS)[number];
export type PrimaryFocusOption = (typeof PRIMARY_FOCUS_OPTIONS)[number];
export type TeamAffiliationOption = (typeof TEAM_AFFILIATION_OPTIONS)[number];
export type OnboardingStep = "profile" | "team" | "preferences" | "complete";

export type OrgLocationInput = {
  city?: string | null;
  stateProv?: string | null;
  description?: string | null;
  termsAccepted?: boolean;
  privacyAccepted?: boolean;
};

export const FUNDING_MODEL_OPTIONS = [
  "self_funded",
  "school_funded_no_sponsors",
  "sponsored",
  "school_related_sponsored",
] as const;
export type FundingModelOption = (typeof FUNDING_MODEL_OPTIONS)[number];

export function isFundingModelOption(value: unknown): value is FundingModelOption {
  return typeof value === "string" && (FUNDING_MODEL_OPTIONS as readonly string[]).includes(value);
}

export function flagsFromFundingModel(model: FundingModelOption): {
  schoolFunded: boolean;
  outsideGrants: boolean;
  sponsorsAllowed: boolean;
} {
  switch (model) {
    case "self_funded":
      return { schoolFunded: false, outsideGrants: true, sponsorsAllowed: false };
    case "school_funded_no_sponsors":
      return { schoolFunded: true, outsideGrants: false, sponsorsAllowed: false };
    case "sponsored":
      return { schoolFunded: false, outsideGrants: true, sponsorsAllowed: true };
    case "school_related_sponsored":
      return { schoolFunded: true, outsideGrants: true, sponsorsAllowed: true };
    default: {
      const _never: never = model;
      return _never;
    }
  }
}

export function parseFundingModel(value: unknown): FundingModelOption | null {
  if (value == null || value === "") return null;
  if (!isFundingModelOption(value)) {
    throw new Error("Select how the team is funded: ourselves, the school, sponsors, or both.");
  }
  return value;
}

export type OrgFundingInput = {
  teamAffiliation?: TeamAffiliationOption | null;
  schoolFunded?: boolean | null;
  outsideGrants?: boolean | null;
  sponsorsAllowed?: boolean | null;
  fundingModel?: FundingModelOption | null;
};

export type NormalizedOrgLocation = {
  city: string | null;
  stateProv: string | null;
  description: string | null;
};

export type OnboardingPayload = {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: GenderOption;
  preferredTeamNumber: number | null;
  teamRole?: TeamRoleOption | null;
  crewRole?: CrewRoleOption | null;
  roleDescription?: string | null;
  primaryFocus: PrimaryFocusOption;
  displayName?: string | null;
  themePreference?: "light" | "dark";
  city?: string | null;
  stateProv?: string | null;
  description?: string | null;
  /** Terms of Service consent. Separate from privacyAccepted; both are required. */
  termsAccepted?: boolean;
  /** Privacy Policy consent. Separate from termsAccepted; both are required. */
  privacyAccepted?: boolean;
  teamAffiliation?: TeamAffiliationOption | null;
  schoolFunded?: boolean | null;
  outsideGrants?: boolean | null;
  sponsorsAllowed?: boolean | null;
  fundingModel?: FundingModelOption | null;
};

export type OnboardingState = {
  complete: boolean;
  firstName: string | null;
  lastName: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  preferredTeamNumber: number | null;
  teamRole: string | null;
  crewRole: string | null;
  roleDescription: string | null;
  primaryFocus: PrimaryFocusOption;
  displayName: string | null;
  themePreference: "light" | "dark";
  lockedTeamNumber: number | null;
  lockedOrgName: string | null;
  lockedOrgId: string | null;
  /** The team role this person holds or was invited with (owner, admin, scout, viewer). */
  workspaceRole: string | null;
  isTeamHead: boolean;
  orgCity: string | null;
  orgStateProv: string | null;
  orgDescription: string | null;
  orgTeamAffiliation: TeamAffiliationOption | null;
  orgSchoolFunded: boolean | null;
  orgOutsideGrants: boolean | null;
  orgSponsorsAllowed: boolean | null;
  orgFundingModel: FundingModelOption | null;
  canCreateOrg: boolean;
  publicSignupOpen: boolean;
  platformAdmin: boolean;
  termsAcceptedAt: string | null;
  termsVersion: string | null;
  privacyAcceptedAt: string | null;
  privacyVersion: string | null;
  currentStep: OnboardingStep;
  startedAt: string | null;
  savedAt: string | null;
  accessStatus: "approved" | "invited" | "pending" | "declined" | "withdrawn" | "none";
  accessRequestId: string | null;
  workspaceOrgId: string | null;
  workspaceOrgName: string | null;
  requestCreatedAt: string | null;
  /** Only a failed exact-number access request establishes absence. */
  workspaceMissing?: boolean;
  /**
   * This person's latest request to put a team on Vantage (a team that isn't here yet, or one
   * nobody leads yet), which the platform admins review. Null before migration 0733.
   */
  teamRequest: TeamSetupRequestSummary | null;
  /** Teams this person belongs to that are suspended by a ban. */
  bannedTeams: Array<{ teamNumber: number; orgName: string }>;
};

export type TeamSetupRequestSummary = {
  id: string;
  teamNumber: number;
  status: "pending" | "approved" | "declined" | "withdrawn" | "forwarded";
  declineReason: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Code a missing table or function raises: the database is older than this release. */
function isMissingRelation(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? (error as { code?: unknown }).code : null;
  return code === "42P01" || code === "42883";
}

/**
 * The latest team request and any banned team, read in a savepoint so a database without 0733
 * still loads onboarding (it gates every new account).
 */
async function readTeamRequestState(client: PoolClient, userId: string) {
  try {
    return await withSavepointOrThrow(client, async () => {
      const request = await client.query<TeamSetupRequestSummary>(
        `SELECT id, team_number AS "teamNumber", status, decline_reason AS "declineReason",
                created_at::text AS "createdAt", updated_at::text AS "updatedAt"
           FROM team_setup_requests
          WHERE user_id = $1::uuid AND status <> 'withdrawn'
          ORDER BY updated_at DESC LIMIT 1`,
        [userId],
      );
      const banned = await client.query<{ teamNumber: number; orgName: string }>(
        `SELECT team_number AS "teamNumber", org_name AS "orgName" FROM my_banned_teams()`,
      );
      return { teamRequest: request.rows[0] ?? null, bannedTeams: banned.rows };
    });
  } catch (error) {
    if (!isMissingRelation(error)) throw error;
    return { teamRequest: null, bannedTeams: [] };
  }
}

export type OnboardingDraftInput =
  | Pick<OnboardingPayload, "firstName" | "lastName" | "dateOfBirth" | "gender"> &
      Partial<Pick<OnboardingPayload, "teamRole">> & { step: "profile" }
  | Pick<OnboardingPayload, "preferredTeamNumber" | "teamRole" | "crewRole" | "roleDescription" | "primaryFocus"> & { step: "team" }
  | Pick<OnboardingPayload, "displayName" | "themePreference"> & { step: "preferences" };

function trimOrNull(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

/** Blank / null is allowed. A number never auto-joins — it only routes an approval request. */
export function parsePreferredTeamNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const teamNumber = Number(value);
  if (!Number.isInteger(teamNumber) || teamNumber < 1 || teamNumber > 99999) {
    throw new Error("FRC team number must be between 1 and 99999, or left blank.");
  }
  return teamNumber;
}

export function parseCrewRole(value: unknown): CrewRoleOption | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || !CREW_ROLE_OPTIONS.includes(value as CrewRoleOption)) {
    throw new Error("Select a valid crew role.");
  }
  return value as CrewRoleOption;
}

export function parseRoleDescription(value: unknown): string | null {
  const description = trimOrNull(value, 280);
  if (typeof value === "string" && value.trim().length > 280) {
    throw new Error("Role description must be 280 characters or fewer.");
  }
  return description;
}

export function isMissingWorkspaceError(error: unknown): boolean {
  return error instanceof Error && /No Vantage workspace exists/i.test(error.message);
}

export function normalizeOrgLocationFields(
  input: OrgLocationInput,
  options: { requireLocation: boolean },
): NormalizedOrgLocation {
  const city = trimOrNull(input.city, 120);
  const stateProv = trimOrNull(input.stateProv, 80);
  const description = trimOrNull(input.description, 2000);

  if (options.requireLocation) {
    if (!city) throw new Error("City is required.");
    if (!stateProv) throw new Error("State or province is required.");
  }

  return { city, stateProv, description };
}

export function parseDob(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) throw new Error("Enter your date of birth as YYYY-MM-DD.");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dob = new Date(Date.UTC(year, month - 1, day));
  if (
    dob.getUTCFullYear() !== year ||
    dob.getUTCMonth() !== month - 1 ||
    dob.getUTCDate() !== day
  ) {
    throw new Error("That date of birth is not valid.");
  }
  const today = new Date();
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (dob.getTime() > todayUtc) throw new Error("Date of birth cannot be in the future.");
  const oldest = Date.UTC(today.getUTCFullYear() - 120, today.getUTCMonth(), today.getUTCDate());
  if (dob.getTime() < oldest) throw new Error("Date of birth is out of range.");
  assertMinimumAge(dob, today);
  return dob;
}

export function validateOnboardingPayload(input: OnboardingPayload): OnboardingPayload {
  assertLegalAccepted({
    termsAccepted: input.termsAccepted,
    privacyAccepted: input.privacyAccepted,
  });
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  if (firstName.length < 1 || firstName.length > 60) throw new Error("First name is required (max 60 characters).");
  if (lastName.length < 1 || lastName.length > 60) throw new Error("Last name is required (max 60 characters).");
  if (!GENDER_OPTIONS.includes(input.gender)) throw new Error("Select a gender option.");
  const teamNumber = parsePreferredTeamNumber(input.preferredTeamNumber);
  if (input.teamRole != null && !TEAM_ROLE_OPTIONS.includes(input.teamRole)) {
    throw new Error("Select a valid team role.");
  }
  const crewRole = parseCrewRole(input.crewRole);
  const roleDescription = parseRoleDescription(input.roleDescription);
  if (!PRIMARY_FOCUS_OPTIONS.includes(input.primaryFocus)) {
    throw new Error("Select a valid primary focus.");
  }
  const displayName = input.displayName?.trim() || `${firstName} ${lastName}`.trim();
  if (displayName.length > 80) throw new Error("Display name must be 80 characters or fewer.");
  const themePreference = input.themePreference === "dark" ? "dark" : "light";
  parseDob(input.dateOfBirth);
  const location = normalizeOrgLocationFields(input, { requireLocation: false });
  let teamAffiliation: TeamAffiliationOption | null = null;
  if (input.teamAffiliation != null) {
    if (!TEAM_AFFILIATION_OPTIONS.includes(input.teamAffiliation)) {
      throw new Error("Select private school, public school, or community team.");
    }
    teamAffiliation = input.teamAffiliation;
  }
  return {
    firstName,
    lastName,
    dateOfBirth: input.dateOfBirth.trim(),
    gender: input.gender,
    termsAccepted: true,
    privacyAccepted: true,
    preferredTeamNumber: teamNumber,
    teamRole: input.teamRole || null,
    crewRole,
    roleDescription,
    primaryFocus: input.primaryFocus,
    displayName,
    themePreference,
    city: location.city,
    stateProv: location.stateProv,
    description: location.description,
    teamAffiliation,
    schoolFunded: input.schoolFunded ?? null,
    outsideGrants: input.outsideGrants ?? null,
    sponsorsAllowed: input.sponsorsAllowed ?? null,
    fundingModel: parseFundingModel(input.fundingModel),
  };
}

type LockedOrgRow = {
  orgId: string;
  teamNumber: number;
  orgName: string;
  role: string | null;
  city: string | null;
  stateProv: string | null;
  description: string | null;
  accessStatus: OnboardingState["accessStatus"];
  requestId: string | null;
  requestCreatedAt: string | null;
};

export async function getOnboardingState(client: PoolClient, userId: string): Promise<OnboardingState> {
  const profile = await client.query<{
    firstName: string | null;
    lastName: string | null;
    dateOfBirth: string | null;
    gender: string | null;
    preferredTeamNumber: number | null;
    teamRole: string | null;
    crewRole: string | null;
    roleDescription: string | null;
    primaryFocus: PrimaryFocusOption | null;
    displayName: string | null;
    themePreference: string | null;
    onboardingCompletedAt: string | null;
    termsAcceptedAt: string | null;
    termsVersion: string | null;
    privacyAcceptedAt: string | null;
    privacyVersion: string | null;
    currentStep: OnboardingStep | null;
    startedAt: string | null;
    savedAt: string | null;
  }>(
    `SELECT first_name AS "firstName",
            last_name AS "lastName",
            date_of_birth::text AS "dateOfBirth",
            gender,
            preferred_team_number AS "preferredTeamNumber",
            team_role AS "teamRole",
            crew_role AS "crewRole",
            role_description AS "roleDescription",
            primary_focus AS "primaryFocus",
            display_name AS "displayName",
            theme_preference AS "themePreference",
            onboarding_completed_at::text AS "onboardingCompletedAt",
            terms_accepted_at::text AS "termsAcceptedAt",
            terms_version AS "termsVersion",
            privacy_accepted_at::text AS "privacyAcceptedAt",
            privacy_version AS "privacyVersion",
            onboarding_current_step AS "currentStep",
            onboarding_started_at::text AS "startedAt",
            onboarding_saved_at::text AS "savedAt"
     FROM profiles WHERE user_id=$1`,
    [userId],
  );
  const admin = await client.query(`SELECT 1 FROM platform_admins WHERE user_id=$1`, [userId]);
  const workspace = await client.query<LockedOrgRow>(
    `SELECT org_id AS "orgId",team_number AS "teamNumber",org_name AS "orgName",
            member_role AS role,access_status AS "accessStatus",request_id AS "requestId",
            request_created_at::text AS "requestCreatedAt",city,state_prov AS "stateProv",description
       FROM onboarding_workspace_for_current_user()`,
  );
  const requests = await readTeamRequestState(client, userId);
  // A team suspended by a ban is not this person's workspace any more: they see why, not its setup.
  const lockedRow = workspace.rows[0] ?? null;
  const locked =
    lockedRow && requests.bannedTeams.some((team) => team.teamNumber === lockedRow.teamNumber) ? null : lockedRow;
  const workspaceLocked = locked && ["approved", "invited", "pending"].includes(locked.accessStatus);
  const row = profile.rows[0];

  let orgFunding: {
    teamAffiliation: TeamAffiliationOption | null;
    schoolFunded: boolean | null;
    outsideGrants: boolean | null;
    sponsorsAllowed: boolean | null;
    fundingModel: FundingModelOption | null;
  } = {
    teamAffiliation: null,
    schoolFunded: null,
    outsideGrants: null,
    sponsorsAllowed: null,
    fundingModel: null,
  };
  if (locked?.orgId) {
    const funding = await client.query<{
      teamAffiliation: TeamAffiliationOption | null;
      schoolFunded: boolean | null;
      outsideGrants: boolean | null;
      sponsorsAllowed: boolean | null;
      fundingModel: FundingModelOption | null;
    }>(
      // Read through to_jsonb so onboarding still loads on a deployment whose
      // migrations have not run yet: a missing column raises 42703 and would
      // otherwise lock every new member out of the flow that gates the app.
      `SELECT team_affiliation AS "teamAffiliation",
              school_funded AS "schoolFunded",
              outside_grants AS "outsideGrants",
              sponsors_allowed AS "sponsorsAllowed",
              to_jsonb(organizations) ->> 'funding_model' AS "fundingModel"
       FROM organizations WHERE id = $1::uuid`,
      [locked.orgId],
    );
    if (funding.rows[0]) orgFunding = funding.rows[0];
  }

  return {
    complete: Boolean(row?.onboardingCompletedAt),
    firstName: row?.firstName ?? null,
    lastName: row?.lastName ?? null,
    dateOfBirth: row?.dateOfBirth ?? null,
    gender: row?.gender ?? null,
    preferredTeamNumber: row?.preferredTeamNumber ?? locked?.teamNumber ?? null,
    teamRole: row?.teamRole ?? null,
    crewRole: row?.crewRole ?? null,
    roleDescription: row?.roleDescription ?? null,
    primaryFocus: row?.primaryFocus ?? "competition",
    displayName: row?.displayName ?? null,
    themePreference: row?.themePreference === "dark" ? "dark" : "light",
    lockedTeamNumber: workspaceLocked ? locked.teamNumber : null,
    lockedOrgName: workspaceLocked ? locked.orgName : null,
    lockedOrgId: workspaceLocked ? locked.orgId : null,
    workspaceRole: workspaceLocked ? (locked.role ?? null) : null,
    // Team details (location, affiliation, funding) are asked once, of whichever owner or admin
    // onboards first. A later admin was asked again for answers the team already had.
    isTeamHead:
      // Affiliation only: the location is optional now, so a team that skipped it would have
      // asked every later admin the whole set again.
      // The owner only. An invited mentor is not a member yet, so row security hides the
      // team's saved answers from this read and they were asked everything the owner had
      // already answered. The platform admin always creates the owner first.
      workspaceLocked && locked.role === "owner" ? !orgFunding.teamAffiliation : false,
    orgCity: locked?.city ?? null,
    orgStateProv: locked?.stateProv ?? null,
    orgDescription: locked?.description ?? null,
    orgTeamAffiliation: orgFunding.teamAffiliation,
    orgSchoolFunded: orgFunding.schoolFunded,
    orgOutsideGrants: orgFunding.outsideGrants,
    orgSponsorsAllowed: orgFunding.sponsorsAllowed,
    orgFundingModel: orgFunding.fundingModel,
    canCreateOrg: Boolean(admin.rowCount),
    publicSignupOpen: isPublicSignupOpen(),
    platformAdmin: Boolean(admin.rowCount),
    termsAcceptedAt: row?.termsAcceptedAt ?? null,
    termsVersion: row?.termsVersion ?? null,
    privacyAcceptedAt: row?.privacyAcceptedAt ?? null,
    privacyVersion: row?.privacyVersion ?? null,
    currentStep: row?.onboardingCompletedAt ? "complete" : (row?.currentStep ?? "profile"),
    startedAt: row?.startedAt ?? null,
    savedAt: row?.savedAt ?? null,
    accessStatus: locked?.accessStatus ?? "none",
    accessRequestId: locked?.requestId ?? null,
    workspaceOrgId: locked?.orgId ?? null,
    workspaceOrgName: locked?.orgName ?? null,
    requestCreatedAt: locked?.requestCreatedAt ?? null,
    teamRequest: requests.teamRequest,
    bannedTeams: requests.bannedTeams,
  };
}

export async function saveOnboardingProgress(
  client: PoolClient,
  userId: string,
  input: OnboardingDraftInput,
): Promise<OnboardingState> {
  const state = await getOnboardingState(client, userId);
  if (state.complete && !["declined", "withdrawn", "none"].includes(state.accessStatus)) return state;

  if (input.step === "profile") {
    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();
    if (!firstName || firstName.length > 60) throw new Error("First name is required (max 60 characters).");
    if (!lastName || lastName.length > 60) throw new Error("Last name is required (max 60 characters).");
    if (!GENDER_OPTIONS.includes(input.gender)) throw new Error("Select a gender option.");
    parseDob(input.dateOfBirth);
    await client.query(
      `INSERT INTO profiles(user_id,first_name,last_name,date_of_birth,gender,onboarding_current_step,onboarding_started_at,onboarding_saved_at)
       VALUES($1,$2,$3,$4::date,$5,'team',now(),now())
       ON CONFLICT(user_id) DO UPDATE SET first_name=excluded.first_name,last_name=excluded.last_name,
         date_of_birth=excluded.date_of_birth,gender=excluded.gender,onboarding_current_step='team',
         onboarding_started_at=COALESCE(profiles.onboarding_started_at,now()),onboarding_saved_at=now()`,
      [userId, firstName, lastName, input.dateOfBirth.trim(), input.gender],
    );
    // The role is picked on the same screen: kept now, so coming back in another tab still has it.
    // It does not move the saved step on, so the team step is still asked.
    if (input.teamRole != null) {
      if (!TEAM_ROLE_OPTIONS.includes(input.teamRole)) throw new Error("Select a valid team role.");
      await client.query(`UPDATE profiles SET team_role = $2 WHERE user_id = $1`, [userId, input.teamRole]);
    }
  } else if (input.step === "team") {
    const teamNumber =
      state.lockedTeamNumber ?? parsePreferredTeamNumber(input.preferredTeamNumber);
    if (input.teamRole != null && !TEAM_ROLE_OPTIONS.includes(input.teamRole)) throw new Error("Select a valid team role.");
    if (!PRIMARY_FOCUS_OPTIONS.includes(input.primaryFocus)) throw new Error("Select a valid primary focus.");
    const crewRole = parseCrewRole(input.crewRole);
    const roleDescription = parseRoleDescription(input.roleDescription);
    await client.query(
      `INSERT INTO profiles(user_id,preferred_team_number,team_role,crew_role,role_description,primary_focus,onboarding_current_step,onboarding_started_at,onboarding_saved_at)
       VALUES($1,$2,$3,$4,$5,$6,'preferences',now(),now())
       ON CONFLICT(user_id) DO UPDATE SET preferred_team_number=excluded.preferred_team_number,
         team_role=excluded.team_role,crew_role=excluded.crew_role,role_description=excluded.role_description,
         primary_focus=excluded.primary_focus,onboarding_current_step='preferences',
         onboarding_started_at=COALESCE(profiles.onboarding_started_at,now()),onboarding_saved_at=now()`,
      [userId, teamNumber, input.teamRole ?? null, crewRole, roleDescription, input.primaryFocus],
    );
  } else {
    const displayName = trimOrNull(input.displayName, 80);
    const theme = input.themePreference === "dark" ? "dark" : "light";
    // Only an explicit answer counts as choosing (0650 theme_chosen_at). An
    // omitted answer still stores 'light' for the NOT NULL column, but must not
    // be reported as a decision that overrides the device's own setting.
    const chose = input.themePreference === "light" || input.themePreference === "dark";
    await client.query(
      `INSERT INTO profiles(user_id,display_name,theme_preference,theme_chosen_at,onboarding_current_step,onboarding_started_at,onboarding_saved_at)
       VALUES($1,$2,$3,CASE WHEN $4::boolean THEN now() ELSE NULL END,'preferences',now(),now())
       ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name,theme_preference=excluded.theme_preference,
         theme_chosen_at=CASE WHEN $4::boolean THEN now() ELSE profiles.theme_chosen_at END,
         onboarding_current_step='preferences',onboarding_started_at=COALESCE(profiles.onboarding_started_at,now()),onboarding_saved_at=now()`,
      [userId, displayName, theme, chose],
    );
  }
  return getOnboardingState(client, userId);
}

export async function isOnboardingComplete(client: PoolClient, userId: string): Promise<boolean> {
  const result = await client.query(
    `SELECT 1 FROM profiles WHERE user_id=$1 AND onboarding_completed_at IS NOT NULL`,
    [userId],
  );
  return Boolean(result.rowCount);
}

export async function completeOnboarding(
  client: PoolClient,
  userId: string,
  input: OnboardingPayload,
): Promise<OnboardingState> {
  let workspaceMissing = false;
  const state = await getOnboardingState(client, userId);
  if (state.complete && !["declined", "withdrawn", "none"].includes(state.accessStatus)) return state;

  const payload = validateOnboardingPayload(input);
  const teamNumber =
    state.lockedTeamNumber != null ? state.lockedTeamNumber : payload.preferredTeamNumber;
  if (state.isTeamHead && teamNumber == null) {
    throw new Error("Team heads must keep their workspace team number.");
  }

  // Checked now, written after the invite is accepted: an invited owner is not a member until
  // then, so row security let the update change nothing and the team's answers were lost.
  let teamDetails: unknown[] | null = null;
  if (state.isTeamHead && state.lockedOrgId) {
    // Optional here (a new required field on the "check and send" step surprised owners); a
    // blank keeps whatever the team already has, and Team profile asks for it later.
    const location = normalizeOrgLocationFields(input, { requireLocation: false });
    if (!payload.teamAffiliation) {
      throw new Error("Select whether your team is a private school, public school, or community team.");
    }
    const fundingModel = parseFundingModel(payload.fundingModel);
    let schoolFunded = Boolean(payload.schoolFunded);
    const outsideGrants = fundingModel
      ? flagsFromFundingModel(fundingModel).outsideGrants
      : Boolean(payload.outsideGrants);
    let sponsorsAllowed =
      payload.sponsorsAllowed == null ? true : Boolean(payload.sponsorsAllowed);
    if (fundingModel) {
      const flags = flagsFromFundingModel(fundingModel);
      schoolFunded = flags.schoolFunded;
      sponsorsAllowed = flags.sponsorsAllowed;
    }
    if (!fundingModel && !schoolFunded && !outsideGrants && !sponsorsAllowed) {
      throw new Error("Select at least one funding path: school funds, outside grants, or sponsors.");
    }
    teamDetails = [
      state.lockedOrgId,
      location.city,
      location.stateProv,
      location.description,
      payload.teamAffiliation,
      schoolFunded,
      outsideGrants,
      sponsorsAllowed,
      fundingModel,
    ];
  }

  // A theme picked on the Finish screen is a choice (0650 theme_chosen_at), exactly as it is from
  // Account. Without the stamp, /api/theme reported it as not persisted, ThemeProvider ignored it,
  // and someone who picked Dark while joining opened Home in light. An omitted answer stores the
  // column's 'light' but is not a choice, so the device's own setting still wins.
  const themeChosen = input.themePreference === "light" || input.themePreference === "dark";
  await client.query(
    `INSERT INTO profiles(
       user_id, first_name, last_name, date_of_birth, gender,
       preferred_team_number, team_role, crew_role, role_description, primary_focus, display_name, theme_preference,
       theme_chosen_at, onboarding_current_step, onboarding_started_at, onboarding_saved_at, onboarding_completed_at
     ) VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8,$9,$10,$11,$12,CASE WHEN $14::boolean THEN now() ELSE NULL END,
       'complete',COALESCE($13::timestamptz,now()),now(),now())
     ON CONFLICT (user_id) DO UPDATE SET
       first_name = excluded.first_name,
       last_name = excluded.last_name,
       date_of_birth = excluded.date_of_birth,
       gender = excluded.gender,
       preferred_team_number = excluded.preferred_team_number,
       team_role = excluded.team_role,
       crew_role = excluded.crew_role,
       role_description = excluded.role_description,
       primary_focus = excluded.primary_focus,
       display_name = excluded.display_name,
       theme_preference = CASE WHEN $14::boolean THEN excluded.theme_preference ELSE profiles.theme_preference END,
       theme_chosen_at = CASE WHEN $14::boolean THEN now() ELSE profiles.theme_chosen_at END,
       onboarding_current_step = 'complete',
       onboarding_started_at = COALESCE(profiles.onboarding_started_at, excluded.onboarding_started_at),
       onboarding_saved_at = now(),
       onboarding_completed_at = COALESCE(profiles.onboarding_completed_at, now())`,
    [
      userId,
      payload.firstName,
      payload.lastName,
      payload.dateOfBirth,
      payload.gender,
      teamNumber,
      payload.teamRole,
      payload.crewRole,
      payload.roleDescription,
      payload.primaryFocus,
      payload.displayName,
      payload.themePreference,
      state.startedAt,
      themeChosen,
    ],
  );

  await recordLegalAcceptance(client, userId);

  // Invited: the person proved this email when they signed in, which is what the invite link
  // proves, so finishing onboarding joins the team (0686). A deployment without 0686 keeps the
  // old path (the invite email's link); the savepoint keeps the profile save either way.
  if (state.accessStatus === "invited" && state.lockedOrgId) {
    try {
      const orgId = state.lockedOrgId;
      await withSavepointOrThrow(client, () => acceptMyOrganizationInvite(client, userId, orgId));
    } catch (error) {
      // Not joining here is never fatal to saving the profile: an older deployment without
      // 0686, an invite that was used or expired meanwhile, or an email not verified yet
      // (password sign-in) all fall back to the pending screen and the invite link.
      const code = (error as { code?: string } | null)?.code;
      if (code !== "42883" && !/invalid or already used|has expired|verified email is required/i.test(String((error as Error)?.message ?? ""))) {
        throw error;
      }
    }
  }

  if (teamDetails) {
    await client.query(
      `UPDATE organizations
       SET city = COALESCE($2, city),
           state_prov = COALESCE($3, state_prov),
           description = COALESCE($4, description),
           team_affiliation = $5,
           school_funded = $6,
           outside_grants = $7,
           sponsors_allowed = $8,
           funding_model = $9::org_funding_model
       WHERE id = $1::uuid`,
      teamDetails,
    );
  }

  await client.query(`UPDATE users SET name=$2 WHERE id=$1`, [
    userId,
    payload.displayName || `${payload.firstName} ${payload.lastName}`,
  ]);

  if (
    teamNumber != null &&
    !state.platformAdmin &&
    ["none", "declined", "withdrawn"].includes(state.accessStatus)
  ) {
    // A team that is not on Vantage yet is a normal outcome, not a failed
    // signup. The function raises, and a raise inside withRls aborts the
    // whole transaction — the profile insert above would then die with
    // "current transaction is aborted" and the person would see a generic
    // failure. The savepoint rolls back only the request.
    try {
      await withSavepointOrThrow(client, () =>
        client.query(`SELECT request_workspace_access($1,$2,$3,$4,$5)`, [
          teamNumber,
          payload.teamRole,
          payload.primaryFocus,
          payload.crewRole,
          payload.roleDescription,
        ]),
      );
    } catch (error) {
      if (!isMissingWorkspaceError(error)) throw error;
      workspaceMissing = true;
      // Closed registration still saves this person's profile; it does not
      // put a new team in the operator queue or grant membership.
      if (state.publicSignupOpen) await requestTeamSetup(client, teamNumber, payload);
    }
  }

  // Don't withdraw a previous request when the new one couldn't be filed.
  if ((!workspaceMissing || state.publicSignupOpen) && state.teamRequest?.status === "pending" && state.teamRequest.teamNumber !== teamNumber) {
    await withSavepointOrThrow(client, () =>
      client.query(`SELECT withdraw_team_setup_request($1::uuid)`, [state.teamRequest!.id]),
    ).catch((error: unknown) => {
      if (!isMissingRelation(error)) throw error;
    });
  }

  const completed = await getOnboardingState(client, userId);
  return workspaceMissing ? { ...completed, workspaceMissing: true } : completed;
}

async function requestTeamSetup(client: PoolClient, teamNumber: number, payload: OnboardingPayload) {
  try {
    await withSavepointOrThrow(client, () =>
      client.query(`SELECT request_team_setup($1,$2,$3,$4,$5)`, [
        teamNumber,
        payload.teamRole,
        payload.primaryFocus,
        payload.crewRole,
        payload.roleDescription,
      ]),
    );
  } catch (error) {
    // Before 0733 there is nothing to file the request in; the person still finishes.
    if (isMissingRelation(error)) return;
    throw error;
  }
}

/** Lightweight gate for proxy/middleware: profile complete + workspace membership. */
export async function getOnboardingGate(client: PoolClient, userId: string) {
  const complete = await isOnboardingComplete(client, userId);
  const membership = await client.query(
    `SELECT 1 FROM memberships WHERE user_id=$1::uuid LIMIT 1`,
    [userId],
  );
  const admin = await client.query(`SELECT 1 FROM platform_admins WHERE user_id=$1::uuid`, [userId]);
  const hasWorkspace = Boolean(membership.rowCount) || Boolean(admin.rowCount);
  return {
    onboardingComplete: complete,
    workspaceApproved: hasWorkspace,
    accessStatus: hasWorkspace ? ("approved" as const) : ("none" as const),
  };
}
