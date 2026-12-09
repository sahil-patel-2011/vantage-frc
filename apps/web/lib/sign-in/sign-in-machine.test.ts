import { describe, expect, it } from "vitest";
import {
  canResendCode,
  canSubmitCode,
  canRetrySubmittedCode,
  classifyOtpFailure,
  isCodeRejection,
  codeSecondsRemaining,
  initialSignInState,
  inviteReturnPath,
  inviteTokenFromNext,
  isCodeExpired,
  postAuthDestination,
  resendSecondsRemaining,
  restoreInviteNextPath,
  showCodeHelp,
  signInFlowReducer,
  signInStepCopy,
  type SignInFlowEvent,
  type SignInFlowState,
} from "./sign-in-machine";

const NOW = 1_700_000_000_000;

describe("explicit verification recovery", () => {
  it("returns completed members to their task instead of another entry screen", () => {
    for (const nextPath of ["/signin", "/sign-in?next=%2Fsignin", "/signup", "/onboarding", "/onboarding?next=%2Fdashboard", "/access-unavailable", "https://external.example"]) {
      expect(postAuthDestination({ nextPath, gate: { complete: true, accessStatus: "approved" } })).toBe("/dashboard");
    }
    expect(postAuthDestination({ nextPath: "/onboarding", gate: { complete: false, accessStatus: "none" } })).toBe("/join-team");
    expect(postAuthDestination({ nextPath: "/claim", gate: { complete: false, accessStatus: "none" } })).toBe("/claim");
    expect(postAuthDestination({ nextPath: "/claim", inviteToken: "team-invite", gate: null })).toBe(inviteReturnPath("team-invite"));
    const pairing = "/desktop-link?code=ABCD1234";
    expect(postAuthDestination({ nextPath: pairing, gate: { complete: false, accessStatus: "none" } })).toBe(`/onboarding?next=${encodeURIComponent(pairing)}`);
  });
  const typed = () => run(initialSignInState(), { type: "code_sent", now: NOW, email: "scout@team.org" }, { type: "code_changed", code: "402917" });
  it("lets a network failure retry its retained digits without requiring a new email", () => {
    const failed = run(typed(), { type: "code_failed", now: NOW, failure: classifyOtpFailure({ channel: "email-otp", networkError: true }) });
    expect(failed.code).toBe("402917");
    expect(canRetrySubmittedCode(failed, NOW + 1000)).toBe(true);
    expect(canRetrySubmittedCode(typed(), NOW)).toBe(false);
  });
  it("keeps the server cooldown when digits change and permits explicit retry only afterwards", () => {
    const limited = run(typed(), { type: "code_failed", now: NOW, failure: classifyOtpFailure({ channel: "email-otp", status: 429, retryAfterSeconds: 60 }) }, { type: "code_changed", code: "402918" });
    expect(canSubmitCode(limited, NOW + 59_000)).toBe(false);
    expect(canRetrySubmittedCode(limited, NOW + 59_000)).toBe(false);
    expect(canRetrySubmittedCode(limited, NOW + 60_000)).toBe(true);
    expect(limited.failure?.kind).toBe("rate_limited");
  });
});

function run(state: SignInFlowState, ...events: SignInFlowEvent[]): SignInFlowState {
  return events.reduce(signInFlowReducer, state);
}

describe("sign-in flow transitions", () => {
  it("walks email -> code -> done in one path", () => {
    const identity = initialSignInState();
    expect(identity.step).toBe("identity");

    const typed = run(identity, { type: "email_changed", email: "Scout@Team254.org" });
    expect(typed.email).toBe("Scout@Team254.org");

    const sent = run(typed, { type: "code_sent", now: NOW, email: "Scout@Team254.org" });
    expect(sent.step).toBe("code");
    expect(sent.email).toBe("scout@team254.org");
    expect(sent.code).toBe("");
    // Identity verification precedes the separate membership-code step.
    expect(sent.notice).toBeNull();
    expect(signInStepCopy(sent).sub).toBe("Enter the 6-digit code sent to scout@team254.org.");
    expect(codeSecondsRemaining(sent, NOW)).toBe(1800);

    const typing = run(sent, { type: "code_changed", code: "40 29 17" });
    expect(typing.code).toBe("402917");
    expect(canSubmitCode(typing, NOW)).toBe(true);

    const done = run(typing, { type: "verified", destination: "/dashboard" });
    expect(done.step).toBe("done");
    expect(done.destination).toBe("/dashboard");
  });

  it("returns to the email step with the code cleared when Edit is used", () => {
    const sent = run(initialSignInState(), {
      type: "code_sent",
      now: NOW,
      email: "scout@team254.org",
    });
    const back = run(sent, { type: "code_changed", code: "4029" }, { type: "edit_email" });
    expect(back.step).toBe("identity");
    expect(back.code).toBe("");
    expect(back.codeExpiresAt).toBeNull();
    // The address survives so a one-character typo fix is one keystroke.
    expect(back.email).toBe("scout@team254.org");
  });

  it("has no editable address on the second factor", () => {
    const second = run(initialSignInState(), {
      type: "second_factor_required",
      emailHint: "s***@team254.org",
    });
    expect(second.channel).toBe("email-2fa");
    expect(second.step).toBe("code");
    expect(second.email).toBe("");
    expect(second.emailHint).toBe("s***@team254.org");

    const sent = run(second, { type: "code_sent", now: NOW, expiresInSeconds: 300 });
    expect(sent.notice).toMatch(/finish signing in/i);
    // Editing is meaningless once the address comes from the session.
    expect(run(sent, { type: "edit_email" })).toEqual(sent);
  });
  it("keeps a failed second-factor delivery on its recovery step", () => {
    const failed = run(initialSignInState(), { type: "second_factor_required", emailHint: "s***@team254.org" },
      { type: "send_failed", now: NOW, failure: classifyOtpFailure({ channel: "email-2fa", networkError: true }) });
    expect(failed.step).toBe("code");
    expect(failed.channel).toBe("email-2fa");
    expect(canResendCode(failed, NOW)).toBe(true);
    expect(canSubmitCode(failed, NOW)).toBe(false);
  });
});

describe("resend cooldown math", () => {
  it("blocks resend for the local cooldown, then allows it", () => {
    const sent = run(initialSignInState(), {
      type: "code_sent",
      now: NOW,
      email: "scout@team254.org",
    });
    expect(resendSecondsRemaining(sent, NOW)).toBe(60);
    expect(canResendCode(sent, NOW)).toBe(false);
    expect(canResendCode(sent, NOW + 59_000)).toBe(false);
    expect(canResendCode(sent, NOW + 60_000)).toBe(true);
  });

  it("honours the server's retry-after over the local default", () => {
    const sent = run(initialSignInState(), {
      type: "code_sent",
      now: NOW,
      email: "scout@team254.org",
    });
    // `rateLimitedResponse` sends `retry-after: 60`.
    const limited = run(sent, {
      type: "code_failed",
      now: NOW,
      failure: classifyOtpFailure({ channel: "email-otp", status: 429, retryAfterSeconds: 60 }),
    });
    expect(resendSecondsRemaining(limited, NOW)).toBe(60);
    expect(canResendCode(limited, NOW + 59_000)).toBe(false);
    expect(canResendCode(limited, NOW + 60_000)).toBe(true);
    // A rate limit is not a bad code — the digits stay put.
    expect(limited.code).toBe(sent.code);
  });

  it("lets a dead code be replaced immediately", () => {
    const sent = run(
      initialSignInState(),
      { type: "code_sent", now: NOW, email: "scout@team254.org" },
      { type: "code_changed", code: "402917" },
    );
    const expired = run(sent, {
      type: "code_failed",
      now: NOW + 1_000,
      failure: classifyOtpFailure({ channel: "email-otp", status: 400, code: "OTP_EXPIRED" }),
    });
    expect(expired.resendAvailableAt).toBeNull();
    expect(canResendCode(expired, NOW + 1_000)).toBe(true);
  });
});

describe("expired vs wrong code", () => {
  it("clears the boxes and stays retryable on a wrong code", () => {
    // Better Auth's first-factor rejection code.
    const failure = classifyOtpFailure({ channel: "email-otp", status: 400, code: "INVALID_OTP" });
    expect(failure.kind).toBe("wrong_code");
    // Entry auto-submits, so a typo means retyping six digits: start from empty boxes.
    expect(failure.keepDigits).toBe(false);
    expect(failure.needsNewCode).toBe(false);

    const state = run(
      initialSignInState(),
      { type: "code_sent", now: NOW, email: "scout@team254.org" },
      { type: "code_changed", code: "402917" },
      { type: "code_failed", now: NOW + 1_000, failure },
    );
    expect(state.code).toBe("");
    expect(state.failedAttempts).toBe(1);
    expect(isCodeExpired(state, NOW + 1_000)).toBe(false);
    // Typing again clears the error rather than shouting through it.
    expect(run(state, { type: "code_changed", code: "4" }).failure).toBeNull();
  });

  it("marks an expired code dead no matter what is retyped", () => {
    const failure = classifyOtpFailure({ channel: "email-otp", status: 400, code: "OTP_EXPIRED" });
    expect(failure.kind).toBe("expired");
    expect(failure.needsNewCode).toBe(true);

    const state = run(
      initialSignInState(),
      { type: "code_sent", now: NOW, email: "scout@team254.org" },
      { type: "code_changed", code: "402917" },
      { type: "code_failed", now: NOW + 1_000, failure },
    );
    expect(isCodeExpired(state, NOW + 1_000)).toBe(true);
    expect(canSubmitCode(state, NOW + 1_000)).toBe(false);
    expect(run(state, { type: "code_changed", code: "402918" }).failure?.kind).toBe("expired");
  });

  it("wipes the digits when the code is locked out", () => {
    const failure = classifyOtpFailure({
      channel: "email-2fa",
      status: 400,
      message: "Too many attempts. Request a new code.",
    });
    expect(failure.kind).toBe("too_many_attempts");
    const state = run(
      initialSignInState({ channel: "email-2fa" }),
      { type: "code_sent", now: NOW },
      { type: "code_changed", code: "402917" },
      { type: "code_failed", now: NOW + 1_000, failure },
    );
    expect(state.code).toBe("");
  });

  it("treats a thrown fetch as a network problem that preserves the digits", () => {
    const failure = classifyOtpFailure({ channel: "email-otp", networkError: true });
    expect(failure.kind).toBe("network");
    expect(failure.keepDigits).toBe(true);
    expect(failure.needsNewCode).toBe(false);
    expect(failure.message).toMatch(/connection/i);
  });

  it("waits to explain where codes come from until a new code could be sent (QA A1-04)", () => {
    const sent = run(initialSignInState(), { type: "code_sent", now: NOW, email: "scout@example.com" });
    // An invited person waiting a few seconds is not told they are "probably not invited".
    expect(showCodeHelp(sent, NOW + 5_000, { resentOnce: false })).toBe(false);
    // Two typos are typos: still no word about the invitation.
    const wrong = classifyOtpFailure({ channel: "email-otp", status: 400, code: "INVALID_OTP" });
    const typos = run(sent, { type: "code_failed", now: NOW + 6_000, failure: wrong }, { type: "code_failed", now: NOW + 7_000, failure: wrong });
    expect(showCodeHelp(typos, NOW + 8_000, { resentOnce: false })).toBe(false);
    // Once the resend cooldown is over, or after asking for another code, the note appears.
    expect(showCodeHelp(sent, NOW + 61_000, { resentOnce: false })).toBe(true);
    expect(showCodeHelp(sent, NOW + 5_000, { resentOnce: true })).toBe(true);
    // Never on the second factor (the account exists) or on the identity step.
    expect(showCodeHelp({ ...sent, channel: "email-2fa" }, NOW + 61_000, { resentOnce: true })).toBe(false);
    expect(showCodeHelp(initialSignInState(), NOW, { resentOnce: true })).toBe(false);
  });

  it("says how many tries a code has left, and ends it on the last one (QA A1-12)", () => {
    const wrong = classifyOtpFailure({ channel: "email-otp", status: 400, code: "INVALID_OTP" });
    let state = run(initialSignInState(), { type: "code_sent", now: NOW, email: "scout@example.com" });
    const messages: string[] = [];
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      state = run(state, { type: "code_failed", now: NOW + attempt, failure: wrong });
      messages.push(state.failure?.message ?? "");
    }
    expect(messages[0]).not.toMatch(/left/);
    expect(messages[1]).not.toMatch(/left/);
    expect(messages[2]).toMatch(/2 tries left on this code/);
    expect(messages[3]).toMatch(/1 try left on this code/);
    // The fifth wrong try uses the code up on the server; say so now, with the way out.
    expect(state.failure?.kind).toBe("too_many_attempts");
    expect(state.failure?.needsNewCode).toBe(true);
    expect(canResendCode(state, NOW + 10)).toBe(true);
    // A dropped connection is not a try against the code.
    const offline = run(
      run(initialSignInState(), { type: "code_sent", now: NOW, email: "scout@example.com" }),
      { type: "code_failed", now: NOW, failure: classifyOtpFailure({ channel: "email-otp", networkError: true }) },
    );
    expect(offline.failedAttempts).toBe(0);
  });

  it("brings back the code step after a reload, with the same clock (QA A1-15)", () => {
    const restored = run(initialSignInState(), {
      type: "code_restored",
      email: " Scout@Example.com ",
      codeExpiresAt: NOW + 200_000,
      resendAvailableAt: NOW + 10_000,
    });
    expect(restored.step).toBe("code");
    expect(restored.channel).toBe("email-otp");
    expect(restored.email).toBe("scout@example.com");
    expect(codeSecondsRemaining(restored, NOW)).toBe(200);
    expect(resendSecondsRemaining(restored, NOW)).toBe(10);
  });

  it("tells a closed email to join the waitlist instead of calling it a crash", () => {
    const failure = classifyOtpFailure({
      channel: "email-otp",
      status: 403,
      code: "WAITLIST_ONLY",
      message: "Vantage is waitlist-only right now. Join the waitlist for access.",
    });
    expect(failure.kind).toBe("not_authorized");
    expect(failure.needsNewCode).toBe(true);
    expect(failure.message).toMatch(/waitlist/i);
    expect(failure.message).not.toMatch(/Couldn’t sign in/);
    const state = run(
      initialSignInState(),
      { type: "code_sent", now: NOW, email: "outsider@example.com" },
      { type: "code_changed", code: "402917" },
      { type: "code_failed", now: NOW + 1_000, failure },
    );
    expect(isCodeExpired(state, NOW + 1_000)).toBe(false);
    expect(state.code).toBe("");
    expect(canResendCode(state, NOW + 1_000)).toBe(false);
    const retyped = run(state, { type: "code_changed", code: "111111" });
    expect(retyped.failure?.kind).toBe("not_authorized");
    expect(canSubmitCode(retyped, NOW + 1_000)).toBe(false);
  });

  it("says nothing was sent when the mail provider is down", () => {
    const failure = classifyOtpFailure({
      channel: "email-otp",
      status: 500,
      message: "Email sign-in is unavailable until RESEND_API_KEY and AUTH_EMAIL_FROM are configured.",
    });
    expect(failure.kind).toBe("unavailable");
    expect(failure.message).toMatch(/nothing was sent/i);
    // Never leak the env var names into the browser.
    expect(failure.message).not.toMatch(/RESEND|AUTH_EMAIL_FROM/);
  });

  it("says a server failure is Vantage's, not the email's", () => {
    const failure = classifyOtpFailure({ channel: "email-otp", status: 500, message: "" });
    expect(failure.message).toMatch(/your email is fine/i);
    expect(failure.message).not.toMatch(/That didn.t work/);
  });
});

describe("invite context preservation", () => {
  it("pulls the token out of a next= path", () => {
    expect(inviteTokenFromNext("/invite?token=abc123")).toBe("abc123");
    expect(inviteTokenFromNext("/invite")).toBeNull();
    expect(inviteTokenFromNext("/dashboard?token=abc123")).toBeNull();
    expect(inviteTokenFromNext("https://evil.example/invite?token=abc123")).toBeNull();
    expect(inviteReturnPath("abc 123")).toBe("/invite?token=abc%20123");
  });

  it("puts the token back when proxy.ts drops the query string", () => {
    // `proxy.ts` builds its second-factor bounce from `pathname` alone.
    expect(restoreInviteNextPath("/invite", "abc123")).toBe("/invite?token=abc123");
    expect(restoreInviteNextPath("/invite?token=fromurl", "stashed")).toBe("/invite?token=fromurl");
    expect(restoreInviteNextPath("/dashboard", "abc123")).toBe("/dashboard");
    expect(restoreInviteNextPath("", "abc123")).toBe("/dashboard");
    expect(restoreInviteNextPath("/invite", null)).toBe("/invite");
  });

  it("returns to the acceptance screen instead of onboarding or the dashboard", () => {
    // The exact drop-through this exists to stop: a fresh invitee has no
    // completed onboarding, and /onboarding would strand the invite unaccepted.
    expect(
      postAuthDestination({
        nextPath: "/invite?token=abc123",
        gate: { complete: false, accessStatus: "none" },
      }),
    ).toBe("/invite?token=abc123");
    expect(
      postAuthDestination({
        nextPath: "/dashboard",
        gate: { complete: false, accessStatus: "none" },
        inviteToken: "abc123",
      }),
    ).toBe("/invite?token=abc123");
    expect(
      postAuthDestination({ nextPath: "/scouting", gate: { complete: true, accessStatus: "approved" } }),
    ).toBe("/scouting");
    expect(
      postAuthDestination({ nextPath: "/scouting", gate: { complete: false, accessStatus: "none" } }),
    ).toBe("/join-team");
    // No gate answer (offline / setup_required) must not invent an onboarding bounce.
    expect(postAuthDestination({ nextPath: "/scouting", gate: null })).toBe("/scouting");
  });

  it("keeps the team named on every step of the card", () => {
    const identity = initialSignInState({ email: "scout@team254.org" });
    expect(signInStepCopy(identity).title).toBe("Sign in");
    expect(signInStepCopy(identity, "You’re joining Team 254").title).toBe("You’re joining Team 254");

    const code = run(identity, { type: "code_sent", now: NOW, email: "scout@team254.org" });
    expect(signInStepCopy(code, "You’re joining Team 254").title).toBe("You’re joining Team 254");
    expect(signInStepCopy(code).sub).toContain("scout@team254.org");

    const second = run(initialSignInState(), {
      type: "second_factor_required",
      emailHint: "s***@team254.org",
    });
    const secondCode = run(second, { type: "code_sent", now: NOW });
    expect(signInStepCopy(secondCode).sub).toContain("s***@team254.org");
  });

  it("offers account creation and accurate code delivery when signup is enabled", () => {
    const identity = initialSignInState({ email: "new@example.test" });
    expect(signInStepCopy(identity, null, true).sub).toContain("After verification");
    const code = run(identity, { type: "code_sent", now: NOW, email: "new@example.test" });
    expect(signInStepCopy(code, null, true).sub).toBe("Enter the 6-digit code sent to new@example.test.");
    expect(signInStepCopy(identity, "You’re joining Team 254", true).sub).toContain("address the invite was sent to");
  });
});

describe("an address with no invite", () => {
  it("says to get invited, not that the code is wrong or the server broke", () => {
    const failure = classifyOtpFailure({
      channel: "email-otp",
      status: 403,
      code: "WAITLIST_ONLY",
      message: "Vantage is waitlist-only right now. Join the waitlist for access, or sign in with an authorized account.",
    });
    expect(failure.kind).toBe("not_authorized");
    expect(failure.message).toMatch(/invite/i);
    expect(failure.message).toMatch(/waitlist/i);
  });
});

describe("a failed send is not a wrong code", () => {
  it("never says the code doesn't match before one was typed", () => {
    // The second-factor send once failed with a 400, and the screen opened on "That code doesn't match".
    for (const status of [400, 500, 503]) {
      const failure = classifyOtpFailure({ channel: "email-2fa", stage: "send", status, message: "Email verification failed." });
      expect(failure.kind).not.toBe("wrong_code");
      expect(failure.message).not.toMatch(/match/i);
      expect(isCodeRejection(failure)).toBe(false);
    }
    const offline = classifyOtpFailure({ channel: "email-2fa", stage: "send", networkError: true });
    expect(isCodeRejection(offline)).toBe(false);
  });

  it("keeps the wrong-code answer for a typed code", () => {
    const failure = classifyOtpFailure({ channel: "email-2fa", status: 400, message: "That code is incorrect." });
    expect(failure.kind).toBe("wrong_code");
    expect(isCodeRejection(failure)).toBe(true);
  });

  it("starts the resend wait from the server's number", () => {
    const sent = run(initialSignInState({ channel: "email-2fa" }), {
      type: "code_sent",
      now: NOW,
      expiresInSeconds: 1500,
      cooldownSeconds: 20,
    });
    expect(codeSecondsRemaining(sent, NOW)).toBe(1500);
    expect(resendSecondsRemaining(sent, NOW)).toBe(20);
  });
});
