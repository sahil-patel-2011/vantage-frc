import { describe, expect, it } from "vitest";
import {
  isAdultRole,
  lookupTeamNumber,
  parseTeamNumber,
  sanitizeTeamNumberInput,
  type TeamLookupInput,
} from "./team-lookup";

const BASE: TeamLookupInput = { raw: "", noTeam: false };

describe("team number parsing", () => {
  it("accepts real FRC team numbers and rejects everything else", () => {
    // Real-format FRC team numbers: 1 (the first number issued) through 99999.
    expect(parseTeamNumber("1")).toBe(1);
    expect(parseTeamNumber("1234")).toBe(1234);
    expect(parseTeamNumber("99999")).toBe(99999);
    expect(parseTeamNumber(" 254 ")).toBe(254);

    expect(parseTeamNumber("")).toBeNull();
    expect(parseTeamNumber("0")).toBeNull();
    expect(parseTeamNumber("100000")).toBeNull();
    expect(parseTeamNumber("12a")).toBeNull();
    expect(parseTeamNumber("12.5")).toBeNull();
    expect(parseTeamNumber("-4")).toBeNull();
    expect(parseTeamNumber("Robo Rangers")).toBeNull();
  });

  it("sanitizes phone-keyboard input to digits, capped at five", () => {
    expect(sanitizeTeamNumberInput("12a34")).toBe("1234");
    expect(sanitizeTeamNumberInput("frc 1234")).toBe("1234");
    expect(sanitizeTeamNumberInput("123456789")).toBe("12345");
    expect(sanitizeTeamNumberInput("")).toBe("");
  });

  it("treats mentors, coaches, and parents as the adults who may claim a team", () => {
    expect(isAdultRole("mentor")).toBe(true);
    expect(isAdultRole("coach")).toBe(true);
    expect(isAdultRole("parent")).toBe(true);
    expect(isAdultRole("student")).toBe(false);
    expect(isAdultRole("other")).toBe(false);
    expect(isAdultRole(null)).toBe(false);
  });
});

describe("live team-number feedback", () => {
  it("lets an empty, optional field through as 'no team yet'", () => {
    const result = lookupTeamNumber(BASE);
    expect(result.kind).toBe("blank");
    expect(result.ok).toBe(true);
    expect(result.teamNumber).toBeNull();
    expect(result.tone).toBe("neutral");
    expect(lookupTeamNumber({ ...BASE, raw: "   " }).ok).toBe(true);
  });

  it("names what was expected when the shape is wrong", () => {
    const result = lookupTeamNumber({ ...BASE, raw: "Robo Rangers" });
    expect(result.kind).toBe("invalid");
    expect(result.tone).toBe("error");
    expect(result.ok).toBe(false);
    expect(result.body).toMatch(/digits only/i);
    expect(result.body).toMatch(/1–99999/);
  });

  it("lets you finish with no team number at all", () => {
    const result = lookupTeamNumber({ ...BASE, raw: "", noTeam: true });
    expect(result.kind).toBe("no_team");
    expect(result.ok).toBe(true);
    expect(result.body).toMatch(/nothing joins you automatically/i);
  });

  it("never claims a team exists from a guess", () => {
    // No server evidence about 1234 — the copy must promise a check, not a result.
    const result = lookupTeamNumber({ ...BASE, raw: "1234" });
    expect(result.kind).toBe("unchecked");
    expect(result.ok).toBe(true);
    expect(result.teamNumber).toBe(1234);
    expect(result.title).toMatch(/ask to join Team 1234/i);
    // Says who decides in both cases, without saying which case this is.
    expect(result.body).toMatch(/owners get your request/i);
    expect(result.body).toMatch(/isn't on Vantage yet/i);
    expect(result.action).toBeNull();
  });

  it("reports the locked workspace the server already bound", () => {
    const result = lookupTeamNumber({
      ...BASE,
      raw: "254",
      locked: true,
      lockedTeamNumber: 254,
      lockedOrgName: "Robo Rangers",
    });
    expect(result.kind).toBe("locked");
    expect(result.tone).toBe("good");
    expect(result.title).toContain("Robo Rangers");
    expect(result.ok).toBe(true);
  });

  it("reflects server-confirmed request states for the same number only", () => {
    const seen = { ...BASE, raw: "1234", knownTeamNumber: 1234 };
    expect(lookupTeamNumber({ ...seen, accessStatus: "pending" }).kind).toBe("requested");
    expect(lookupTeamNumber({ ...seen, accessStatus: "invited" }).kind).toBe("invited");
    expect(lookupTeamNumber({ ...seen, accessStatus: "declined" }).kind).toBe("declined");

    // A different number than the one the server acted on falls back to unchecked.
    expect(
      lookupTeamNumber({ ...BASE, raw: "5678", knownTeamNumber: 1234, accessStatus: "pending" }).kind,
    ).toBe("unchecked");
  });

  it("a confirmed empty team is a request to Vantage, never a self-serve claim", () => {
    const confirmed = { ...BASE, raw: "9999", knownTeamNumber: 9999, accessStatus: "none" as const, workspaceMissing: true };

    for (const adult of [true, false]) {
      const result = lookupTeamNumber({ ...confirmed, adult });
      expect(result.kind).toBe("no_workspace");
      expect(result.title).toMatch(/Team 9999 isn't on Vantage yet/);
      expect(result.body).toMatch(/no setup request has been confirmed/i);
      expect(result.action).toBeNull();
      expect(result.ok).toBe(true);
    }
    const closed = lookupTeamNumber({ ...confirmed, publicSignupOpen: false });
    expect(closed.action?.href).toBe("/#waitlist");
    expect(closed.body).toContain("No setup request was sent");
  });

  it("says Vantage is reviewing a team this person already asked for", () => {
    const result = lookupTeamNumber({ ...BASE, raw: "7777", teamRequest: { teamNumber: 7777, status: "pending" } });
    expect(result.kind).toBe("requested");
    expect(result.title).toBe("Vantage is reviewing Team 7777");
    // Another number is a new question.
    expect(lookupTeamNumber({ ...BASE, raw: "7778", teamRequest: { teamNumber: 7777, status: "pending" } }).kind).toBe("unchecked");
  });

  it("does not treat a saved number without a request as proof of an absent team", () => {
    const result = lookupTeamNumber({ ...BASE, raw: "6925", knownTeamNumber: 6925, accessStatus: "none" });
    expect(result.kind).toBe("unchecked");
    expect(result.action).toBeNull();
    expect(result.body).not.toMatch(/Nobody has set/i);
  });

  it("keeps Continue unblocked for every state that is only informational", () => {
    const informational = [
      lookupTeamNumber({ ...BASE, raw: "1234" }),
      lookupTeamNumber({ ...BASE, raw: "", noTeam: true }),
      lookupTeamNumber({ ...BASE, raw: "9999", knownTeamNumber: 9999, accessStatus: "declined" }),
    ];
    expect(informational.every((result) => result.ok)).toBe(true);
  });
});
