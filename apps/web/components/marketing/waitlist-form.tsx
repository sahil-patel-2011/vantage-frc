"use client";

import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { LegalAgreementCheckbox } from "../legal-agreement-checkbox";
import { legalConsentComplete, legalConsentMessage } from "../../lib/legal";
import { track } from "../../lib/marketing/analytics";
import {
  WAITLIST_SMS_CONSENT_ERROR,
  WaitlistServerError,
  waitlistEmailProblem,
  waitlistJoinedCopy,
  waitlistSubmitErrorMessage,
  waitlistUnavailableCopy,
} from "../../lib/marketing/waitlist-copy";
import { rememberWaitlistJoined } from "../../lib/marketing/waitlist-joined";

type FormState = "idle" | "sending" | "success" | "error" | "unavailable";

type FieldErrors = { email?: string; teamNumber?: string; phone?: string; smsConsent?: string };

/**
 * "+1 202 555 0123", or a plain ten-digit US number, which gets the +1 added. Null for
 * something that isn't a phone number, so the field can say so as soon as you leave it.
 */
export function normalizeWaitlistPhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (!/^\+?[0-9 ()\-.]{7,22}$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

const PHONE_ERROR = "That doesn't look like a phone number. Try +1 202 555 0123.";

type WaitlistResponse = {
  ok?: boolean;
  delivery?: "email";
  status?: string;
  message?: string;
};

function isUnavailablePayload(payload: WaitlistResponse | null, httpStatus: number): boolean {
  if (httpStatus === 503) return true;
  return payload?.status === "setup_required";
}

export type WaitlistStage = "setup" | "member" | "joined";

export function WaitlistForm({
  idPrefix = "waitlist",
  compact = false,
  onStageChange,
}: {
  idPrefix?: string;
  compact?: boolean;
  /** Lets the section around the form retitle itself to match what the form is showing. */
  onStageChange?: (stage: WaitlistStage) => void;
}) {
  const reactId = useId();
  const prefix = idPrefix || reactId.replace(/:/g, "");
  const [state, setState] = useState<FormState>("idle");
  const [interactive, setInteractive] = useState(false);
  const [message, setMessage] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [phone, setPhone] = useState("");
  // Said under the field that needs it, not as the browser's own bubble or a line above the button.
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  // Two different people land here: a mentor who wants their team set up, and someone whose
  // team already uses Vantage (who needs an invite from their team, not a months-long list).
  const [intent, setIntent] = useState<"setup" | "member">("setup");
  const [email, setEmail] = useState("");
  const [teamNumber, setTeamNumber] = useState("");
  const successRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    onStageChange?.(state === "success" ? "joined" : intent);
  }, [state, intent, onStageChange]);

  // On a phone the form collapses into a short card and the page stays where it was, leaving
  // the confirmation under the sticky header. Bring it into view and move focus to it.
  useEffect(() => {
    if (state !== "success") return;
    const heading = successRef.current;
    if (!heading) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    heading.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    heading.focus({ preventScroll: true });
  }, [state]);

  // Sign-in hands over the address it already has, in session storage rather than the URL.
  useEffect(() => {
    setInteractive(true);
    try {
      const saved = sessionStorage.getItem("vantage.waitlist.email") ?? "";
      sessionStorage.removeItem("vantage.waitlist.email");
      if (/^[^@\s]+@[^@\s]+$/.test(saved)) setEmail(current => current || saved.slice(0, 200));
    } catch {
      // Storage blocked: the field starts empty.
    }
  }, []);

  const phoneProvided = phone.trim().length > 0;
  const consent = { terms: termsAccepted, privacy: privacyAccepted };
  // A missing-consent error belongs next to the boxes; anything else (network,
  // server rejection) belongs in the form-level status line.
  const consentError = state === "error" && !legalConsentComplete(consent) ? message : null;
  const unavailable = waitlistUnavailableCopy();

  useEffect(() => {
    let active = true;
    void fetch("/api/waitlist", { cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as WaitlistResponse | null;
        if (!active) return;
        if (isUnavailablePayload(payload, response.status)) setState("unavailable");
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // What was sent, repeated back on success so a typo in the address is visible.
  const [recorded, setRecorded] = useState<{ email: string; team: string } | null>(null);
  const [emailed, setEmailed] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "sending" || intent !== "setup") return;
    const formElement = event.currentTarget;
    const fields = new FormData(formElement);
    const nextErrors: FieldErrors = {};
    const emailProblem = waitlistEmailProblem(String(fields.get("email") ?? ""));
    if (emailProblem) nextErrors.email = emailProblem;
    const teamValue = String(fields.get("teamNumber") ?? "").trim();
    if (!teamValue) nextErrors.teamNumber = "Enter your FRC team number, like 6925.";
    else if (!/^[0-9]{1,5}$/.test(teamValue) || Number(teamValue) < 1) nextErrors.teamNumber = "Team numbers are digits only, 1 to 99999.";
    if (normalizeWaitlistPhone(phone) == null) nextErrors.phone = PHONE_ERROR;
    // Said beside the box, not as a line by the button far below it.
    else if (phoneProvided && fields.get("smsConsent") !== "on") nextErrors.smsConsent = WAITLIST_SMS_CONSENT_ERROR;
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      setState("idle");
      // The first field to fix gets focus and comes into view (on a phone the email error was
      // above the screen while the team-number one showed).
      window.requestAnimationFrame(() => {
        formElement.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus();
      });
      return;
    }
    // Terms and Privacy are two separate agreements; neither one stands in for
    // the other, so the form will not submit until both are ticked.
    if (!legalConsentComplete(consent)) {
      setState("error");
      setMessage(legalConsentMessage(consent) ?? "Agree to both documents to join.");
      return;
    }

    setState("sending");
    setMessage("");
    const form = new FormData(event.currentTarget);

    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.get("email"),
          teamNumber: form.get("teamNumber"),
          phone: normalizeWaitlistPhone(phone) || form.get("phone"),
          smsConsent: phoneProvided && form.get("smsConsent") === "on",
          termsAccepted,
          privacyAccepted,
          website: form.get("website"),
        }),
      });
      const result = (await response.json().catch(() => null)) as WaitlistResponse | null;
      if (isUnavailablePayload(result, response.status)) {
        setState("unavailable");
        return;
      }
      if (!response.ok || !result?.ok) {
        throw new WaitlistServerError(result?.message ?? "We couldn't add you just now. Your details are still here. Please try again.");
      }
      const joined = { email: String(form.get("email") ?? "").trim(), team: String(form.get("teamNumber") ?? "").trim() };
      setRecorded(joined);
      setEmailed(result.delivery === "email");
      rememberWaitlistJoined(joined);
      setState("success");
      setMessage("You're on the list. We'll email you when your team is set up.");
      track("waitlist_success");
    } catch (error) {
      setState("error");
      setMessage(waitlistSubmitErrorMessage(error));
    }
  }

  if (state === "unavailable") {
    return (
      <div
        className="confirmation waitlist-confirmation waitlist-unavailable"
        role="status"
        data-testid="waitlist-unavailable"
      >
        <h3>{unavailable.title}</h3>
        <p>{unavailable.body}</p>
        <p>
          <a href="mailto:vantagefrc@gmail.com">Email us</a>
        </p>
      </div>
    );
  }

  if (state === "success") {
    const joinedCopy = waitlistJoinedCopy(recorded);
    return (
      <div
        className="confirmation waitlist-confirmation"
        role="status"
        aria-live="polite"
        data-testid="waitlist-success"
      >
        <h3 ref={successRef} tabIndex={-1}>
          {emailed ? "Your request was emailed." : "You’re on the list."}
        </h3>
        <p>{emailed ? `We sent the request for team ${recorded?.team} to the Vantage team by email. You don’t need to submit it again.` : joinedCopy.body}</p>
        {!emailed && <p className="waitlist-aside">{joinedCopy.kept}</p>}
        {/* Said to everyone, so the form never reveals which teams already use Vantage. Second, and
            short: the outcome comes first, and a mentor whose team is already here still sees it. */}
        <p className="waitlist-aside waitlist-aside-box">
          <strong>{recorded?.team ? `Team ${recorded.team} already on Vantage?` : "Team already on Vantage?"}</strong>{" "}
          Skip the wait: ask its owner or a mentor to invite {recorded?.email ?? "your email"}, then{" "}
          <a href="/signin">sign in</a>.
        </p>
      </div>
    );
  }

  return (
    <form
      className={`waitlist-form soft-waitlist-form ${compact ? "compact-form" : ""}`}
      method="post"
      inert={!interactive}
      onSubmit={submit}
      // An error clears as soon as its field is edited: "Enter your FRC team number" stayed red
      // beside a valid 9876 until the next submit.
      onInput={(event) => {
        const name = (event.target as HTMLInputElement).name as keyof FieldErrors;
        if ((name === "email" || name === "teamNumber") && fieldErrors[name]) {
          setFieldErrors((current) => ({ ...current, [name]: undefined }));
        }
      }}
      aria-label={intent === "member" ? "Join an existing team" : "Join the Vantage waitlist"}
      data-testid={intent === "member" ? "waitlist-member" : "waitlist-form"}
      noValidate
    >
      <div className="waitlist-intent" role="radiogroup" aria-label="What do you need?">
        {(["setup", "member"] as const).map(value => <label key={value}>
          <input type="radio" name={`${prefix}-intent`} value={value} checked={intent === value}
            disabled={!interactive || state === "sending"} onChange={() => setIntent(value)}/>
          {value === "setup" ? "Set up my team" : "Already on Vantage"}
        </label>)}
      </div>
      {intent === "member" ? <div className="waitlist-member-note" role="status">
        <h3>Ask your team for an invite</h3>
        <p>Open the invitation sent to your email, or use the join code from your team lead. No waitlist.</p>
        <a className="button secondary" href="/join-team">Join with a team code</a>
        <a href="/signin">Sign in to your account</a>
      </div> : <>
      <div className="field">
        <label htmlFor={`${prefix}-email`}>Email</label>
        <input
          id={`${prefix}-email`}
          value={email}
          onChange={event => setEmail(event.target.value)}
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@school.org"
          required
          aria-invalid={fieldErrors.email ? true : undefined}
          aria-describedby={fieldErrors.email ? `${prefix}-email-error` : undefined}
          disabled={!interactive || state === "sending"}
        />
        {fieldErrors.email ? (
          <small id={`${prefix}-email-error`} className="field-error" role="alert">
            {fieldErrors.email}
          </small>
        ) : null}
      </div>

      <div className="field">
        <label htmlFor={`${prefix}-teamNumber`}>FRC team number</label>
        <input
          id={`${prefix}-teamNumber`}
          name="teamNumber"
          value={teamNumber}
          onChange={event => setTeamNumber(event.target.value)}
          type="text"
          inputMode="numeric"
          pattern="0*[1-9][0-9]{0,4}"
          // No maxLength: it cut 100000 to 10000 without a word. Too long is said under the field.
          title="Your FRC team number, 1 to 99999"
          placeholder="e.g. 6925"
          aria-describedby={fieldErrors.teamNumber ? `${prefix}-teamNumber-error` : `${prefix}-teamNumber-hint`}
          aria-invalid={fieldErrors.teamNumber ? true : undefined}
          required
          disabled={!interactive || state === "sending"}
        />
        {fieldErrors.teamNumber ? (
          <small id={`${prefix}-teamNumber-error`} className="field-error" role="alert">
            {fieldErrors.teamNumber}
          </small>
        ) : null}
        <small id={`${prefix}-teamNumber-hint`} className="field-hint">
          New team still waiting on a number? Email <a href="mailto:vantagefrc@gmail.com">vantagefrc@gmail.com</a> and
          we&rsquo;ll add you.
        </small>
      </div>

      <div className="field">
        <label htmlFor={`${prefix}-phone`}>
          Phone <span>(optional)</span>
        </label>
        <input
          id={`${prefix}-phone`}
          name="phone"
          type="tel"
          autoComplete="tel"
          placeholder="+1 202 555 0123"
          value={phone}
          onChange={(event) => {
            setPhone(event.target.value);
            if (fieldErrors.phone) setFieldErrors((current) => ({ ...current, phone: undefined }));
          }}
          onBlur={() =>
            setFieldErrors((current) => ({ ...current, phone: normalizeWaitlistPhone(phone) == null ? PHONE_ERROR : undefined }))
          }
          aria-invalid={fieldErrors.phone ? true : undefined}
          aria-describedby={`${prefix}-phone-hint`}
          disabled={state === "sending"}
        />
        <small id={`${prefix}-phone-hint`} className={fieldErrors.phone ? "field-error" : "field-hint"} role={fieldErrors.phone ? "alert" : undefined}>
          {fieldErrors.phone ?? "Only for launch texts. A US number without +1 is fine."}
        </small>
      </div>

      <div className="honeypot" aria-hidden="true">
        <label htmlFor={`${prefix}-website`}>Website</label>
        <input id={`${prefix}-website`} name="website" tabIndex={-1} autoComplete="off" />
      </div>

      {phoneProvided ? (
        <div className="field">
          <label className="consent">
            <input
              name="smsConsent"
              type="checkbox"
              required
              disabled={state === "sending"}
              aria-invalid={fieldErrors.smsConsent ? true : undefined}
              aria-describedby={fieldErrors.smsConsent ? `${prefix}-sms-error` : undefined}
              onChange={() => {
                if (fieldErrors.smsConsent) setFieldErrors((current) => ({ ...current, smsConsent: undefined }));
              }}
            />
            <span>I agree to receive occasional launch texts at this number.</span>
          </label>
          {fieldErrors.smsConsent ? (
            <small id={`${prefix}-sms-error`} className="field-error" role="alert">
              {fieldErrors.smsConsent}
            </small>
          ) : null}
        </div>
      ) : null}

      <LegalAgreementCheckbox
        id={`${prefix}-legal`}
        terms={termsAccepted}
        privacy={privacyAccepted}
        onChange={(next) => {
          setTermsAccepted(next.terms);
          setPrivacyAccepted(next.privacy);
          if (state === "error" && legalConsentComplete(next)) {
            setState("idle");
            setMessage("");
          }
        }}
        required
        disabled={state === "sending"}
        error={consentError}
      />

      {state === "error" && !consentError ? (
        <p className="form-error form-status form-status-error" role="alert" data-testid="waitlist-error">
          {message}
        </p>
      ) : null}

      <button className="button primary" type="submit" disabled={!interactive || state === "sending"}>
        {!interactive ? "Preparing form…" : state === "sending" ? "Joining…" : "Join the waitlist"}
      </button>
      </>}
    </form>
  );
}
