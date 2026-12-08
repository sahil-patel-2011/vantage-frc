import { createHash, createHmac } from "node:crypto";
import { createSqlPool } from "@vantage/db/pool";
import { firstConfiguredEnv } from "@vantage/db/postgres-url";
import {
  authEmailFrom,
  gmailSmtpFallbackPassword,
  gmailSmtpFallbackUser,
  gmailSmtpPassword,
  gmailSmtpUser,
  isConsumerMailboxFrom,
  isGmailSmtpConfigured,
  isResendConfigured,
  resendApiKey,
  resolveAuthBaseURL,
  shouldDeliverOutboundEmail,
} from "./access-policy";
import { brandedEmailHtml, renderEmail, textToEmailHtml } from "./email-layout";
import { gmailSmtpFrom, sendGmailSmtp } from "./gmail-smtp";
import { inviteLifetimeWords } from "./invite-policy";
import { roleHint, roleLabel } from "./role-words";

export type OtpEmail = {
  email: string;
  otp: string;
  type: "sign-in" | "email-verification" | "forget-password" | "change-email";
};
export type InviteEmail = {
  email: string;
  organization: string;
  role: string;
  token: string;
  expiresAt: Date;
  /** Who sent it ("Quinn Owner"), when known: a parent should not have to guess. */
  inviterName?: string | null;
};
export type SecurityNotice = { email:string; subject:string; message:string };
/** `html` is optional; providers must always deliver the plain-text body. */
export type FreeformEmail = { to: string; subject: string; text: string; html?: string };

export interface EmailProvider {
  readonly name: string;
  sendOtp(message: OtpEmail): Promise<void>;
  sendInvite(message: InviteEmail): Promise<void>;
  sendSecurityNotice(message: SecurityNotice): Promise<void>;
  /** Freeform send for team-authored content (sponsor/grant outreach) — no fixed template. */
  sendFreeform(message: FreeformEmail): Promise<void>;
}

export const localMailbox = new Map<string, OtpEmail[]>();
export const localInviteMailbox = new Map<string, InviteEmail[]>();
export const localFreeformMailbox = new Map<string, FreeformEmail[]>();

export class LocalMailboxProvider implements EmailProvider {
  readonly name = "local-mailbox";
  async sendOtp(message: OtpEmail) {
    const email = message.email.trim().toLowerCase();
    localMailbox.set(email, [...(localMailbox.get(email) ?? []), { ...message, email }]);
  }
  async sendInvite(message: InviteEmail) {
    const email = message.email.trim().toLowerCase();
    localInviteMailbox.set(email, [
      ...(localInviteMailbox.get(email) ?? []),
      { ...message, email },
    ]);
  }
  async sendSecurityNotice() {}
  async sendFreeform(message: FreeformEmail) {
    const to = message.to.trim().toLowerCase();
    localFreeformMailbox.set(to, [...(localFreeformMailbox.get(to) ?? []), { ...message, to }]);
  }
}

async function assertResendAccepted(response: Response) {
  if (response.ok) return;
  let hint = "";
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === "string" && body.message.trim()) {
      hint = `: ${body.message.replace(/\s+/g, " ").trim().slice(0, 160)}`;
    }
  } catch {
    // Keep the status-only error when Resend returns a non-JSON body.
  }
  throw new Error(`Email provider returned ${response.status}${hint}`);
}

/**
 * The invite email, the same for every provider. It said "as scout" (the raw role) and
 * "expires Sat, 12 Oct 2026 19:48:00 GMT"; it now names the access in the app's words, says
 * what that access can do and who invited them, and how long the link works.
 */
export function inviteEmailContent(message: InviteEmail, now = Date.now()): { subject: string; text: string; html: string } {
  const acceptUrl = inviteAcceptUrl(message.token);
  const access = roleLabel(message.role);
  const hint = roleHint(message.role);
  const inviter = message.inviterName?.trim();
  const hoursLeft = Math.max(1, Math.round((message.expiresAt.getTime() - now) / 3_600_000));
  const until = message.expiresAt.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  });
  const opening = `${inviter ? `${inviter} invited you` : "You were invited"} to join ${message.organization} on Vantage as ${access}.`;
  const lifetime = `This link works for ${inviteLifetimeWords(hoursLeft)} (until ${until}). If it stops working, ask whoever invited you to send a new one.`;
  return {
    subject: `Join ${message.organization} on Vantage`,
    text:
      `${opening}${hint ? ` ${access} access: ${hint}` : ""}\n\n` +
      `Sign in with ${message.email}, then open this link to accept:\n${acceptUrl}\n\n` +
      `${lifetime}\n` +
      "If you were not expecting this, you can ignore it.",
    html: renderEmail(
      {
        preheader: opening,
        heading: `Join ${message.organization}`,
        bodyHtml: textToEmailHtml(`${opening}${hint ? `\n\n${access} access: ${hint}` : ""}\n\nSign in with ${message.email}, then accept below.`),
        action: { label: "Accept invitation", href: acceptUrl },
        footnote: `${lifetime} If you were not expecting this, you can ignore it.`,
      },
      resolveAuthBaseURL(),
    ),
  };
}

const OTP_TEXT = (otp: string) =>
  `Your Vantage verification code is ${otp}. It expires in 30 minutes. If you did not request this, you can ignore this email.`;

/** The sign-in code email: the code, large, and what to do with it. */
export function otpEmailHtml(otp: string): string {
  return renderEmail(
    {
      preheader: `Your code is ${otp}`,
      heading: "Your verification code",
      bodyHtml: textToEmailHtml("Enter this code in Vantage to continue. It expires in 30 minutes."),
      code: otp,
      footnote: "If you did not ask for this code, you can ignore this email. Nobody can sign in without it.",
    },
    resolveAuthBaseURL(),
  );
}

/** A security notice (new sign-in, changed email) in the same layout as every other email. */
export function securityNoticeHtml(notice: SecurityNotice): string {
  return renderEmail(
    { preheader: notice.subject, heading: notice.subject, bodyHtml: textToEmailHtml(notice.message) },
    resolveAuthBaseURL(),
  );
}

export class ResendEmailProvider implements EmailProvider {
  readonly name = "resend";
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
  ) {}
  private async postEmail(body: Record<string, unknown>) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    await assertResendAccepted(response);
  }
  async sendOtp(message: OtpEmail) {
    await this.postEmail({
      from: this.from,
      to: [message.email],
      subject: "Your Vantage verification code",
      text: OTP_TEXT(message.otp),
      html: otpEmailHtml(message.otp),
    });
  }
  async sendInvite(message: InviteEmail) {
    const { subject, text, html } = inviteEmailContent(message);
    await this.postEmail({ from: this.from, to: [message.email], subject, text, html });
  }
  async sendSecurityNotice(message: SecurityNotice) {
    await this.postEmail({
      from: this.from,
      to: [message.email],
      subject: message.subject,
      text: message.message,
      html: securityNoticeHtml(message),
    });
  }
  async sendFreeform(message: FreeformEmail) {
    await this.postEmail({
      from: this.from,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      // Team-written plain text (a sponsor pitch) goes as the team wrote it; Vantage's own
      // notifications carry HTML and get the Vantage layout around it.
      ...(message.html ? { html: brandedEmailHtml(message, resolveAuthBaseURL()) } : {}),
    });
  }
}

class UnconfiguredProductionEmailProvider implements EmailProvider {
  readonly name = "unconfigured";
  async sendOtp() {
    throw new Error("RESEND_API_KEY and AUTH_EMAIL_FROM, or GMAIL_SMTP_USER and GMAIL_SMTP_APP_PASSWORD, are required for production email");
  }
  async sendInvite() {
    throw new Error("RESEND_API_KEY and AUTH_EMAIL_FROM, or GMAIL_SMTP_USER and GMAIL_SMTP_APP_PASSWORD, are required for production email");
  }
  async sendSecurityNotice(){throw new Error("RESEND_API_KEY and AUTH_EMAIL_FROM, or GMAIL_SMTP_USER and GMAIL_SMTP_APP_PASSWORD, are required for production email");}
  async sendFreeform(){throw new Error("RESEND_API_KEY and AUTH_EMAIL_FROM, or GMAIL_SMTP_USER and GMAIL_SMTP_APP_PASSWORD, are required for production email");}
}

export class GmailSmtpEmailProvider implements EmailProvider {
  readonly name = "gmail-smtp";
  constructor(
    private readonly user: string,
    private readonly appPassword: string,
    private readonly from: string,
  ) {}
  private async send(to: string, subject: string, text: string, html?: string) {
    try {
      await sendGmailSmtp({ user: this.user, appPassword: this.appPassword, from: this.from, to, subject, text, html });
    } catch (error) {
      // A second Gmail account (GMAIL_SMTP_FALLBACK_USER / _APP_PASSWORD) keeps codes flowing
      // when the first is locked, over its daily limit, or its app password was revoked.
      const fallbackUser = gmailSmtpFallbackUser();
      const fallbackPassword = gmailSmtpFallbackPassword();
      if (!fallbackUser || !fallbackPassword || fallbackUser.toLowerCase() === this.user.toLowerCase()) throw error;
      await sendGmailSmtp({
        user: fallbackUser,
        appPassword: fallbackPassword,
        from: gmailSmtpFrom(fallbackUser),
        to,
        subject,
        text,
        html,
      });
    }
  }
  async sendOtp(message: OtpEmail) {
    await this.send(message.email, "Your Vantage verification code", OTP_TEXT(message.otp), otpEmailHtml(message.otp));
  }
  async sendInvite(message: InviteEmail) {
    const { subject, text, html } = inviteEmailContent(message);
    await this.send(message.email, subject, text, html);
  }
  async sendSecurityNotice(message: SecurityNotice) {
    await this.send(message.email, message.subject, message.message, securityNoticeHtml(message));
  }
  async sendFreeform(message: FreeformEmail) {
    await this.send(
      message.to,
      message.subject,
      message.text,
      message.html ? brandedEmailHtml(message, resolveAuthBaseURL()) : undefined,
    );
  }
}

export function resolveOutboundEmailProvider(): EmailProvider | null {
  const resendKey = resendApiKey();
  const from = authEmailFrom();
  const gmailUser = gmailSmtpUser();
  const gmailPass = gmailSmtpPassword();
  const gmailReady = Boolean(gmailUser && gmailPass);
  const resendReady = Boolean(resendKey && from && !isConsumerMailboxFrom(from));
  if (gmailReady && isConsumerMailboxFrom(from || gmailUser)) {
    return new GmailSmtpEmailProvider(gmailUser, gmailPass, gmailSmtpFrom(gmailUser, from));
  }
  if (resendReady) return new ResendEmailProvider(resendKey, from);
  if (gmailReady) return new GmailSmtpEmailProvider(gmailUser, gmailPass, gmailSmtpFrom(gmailUser, from));
  return null;
}

export function createEmailProvider(): EmailProvider {
  if (!shouldDeliverOutboundEmail()) {
    if (process.env.NODE_ENV === "production" && !isResendConfigured() && !isGmailSmtpConfigured()) {
      return new UnconfiguredProductionEmailProvider();
    }
    return new LocalMailboxProvider();
  }
  return resolveOutboundEmailProvider() ?? new UnconfiguredProductionEmailProvider();
}

export function deterministicLocalOtp(email: string, type: string) {
  const secret = process.env.DEV_OTP_SECRET ?? "vantage-local-otp";
  const digest = createHmac("sha256", secret)
    .update(`${email.trim().toLowerCase()}:${type}`)
    .digest()
    .readUInt32BE(0);
  return String(digest % 1_000_000).padStart(6, "0");
}

export function hashEmail(email: string) {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

/** Public origin + `/invite?token=` for invite emails and one-time admin copy links. */
export function inviteAcceptUrl(token: string) {
  return `${resolveAuthBaseURL()}/invite?token=${encodeURIComponent(token.trim())}`;
}

export async function auditAuthEvent(input: {
  action: string;
  email?: string;
  userId?: string;
  success: boolean;
  metadata?: Record<string, unknown>;
}) {
  const connectionString = firstConfiguredEnv("DATABASE_AUTH_URL", "DATABASE_URL", "POSTGRES_URL");
  if (!connectionString) {
    if (process.env.NODE_ENV === "production") throw new Error("DATABASE_AUTH_URL is required");
    return;
  }
  const pool = createSqlPool(connectionString, { max: 1 });
  try {
    await pool.query(
      `INSERT INTO auth_audit_events(action,email_hash,user_id,success,metadata)
       VALUES($1,$2,$3,$4,$5::jsonb)`,
      [
        input.action,
        input.email ? hashEmail(input.email) : null,
        input.userId ?? null,
        input.success,
        JSON.stringify(input.metadata ?? {}),
      ],
    );
  } finally {
    await pool.end();
  }
}
