import { describe, expect, it } from "vitest";
import { buildSmtpData, gmailSmtpFrom } from "./gmail-smtp";

describe("gmailSmtpFrom", () => {
  it("keeps AUTH_EMAIL_FROM when it already uses the Gmail user", () => {
    expect(gmailSmtpFrom("sahil@gmail.com", "Vantage <sahil@gmail.com>")).toBe("Vantage <sahil@gmail.com>");
  });

  it("does not send From a different mailbox than the SMTP user", () => {
    expect(gmailSmtpFrom("sahil@gmail.com", "Vantage <access@example.com>")).toBe("Vantage <sahil@gmail.com>");
  });
});

describe("buildSmtpData", () => {
  it("uses CRLF and a plain-text body", () => {
    const data = buildSmtpData({
      from: "Vantage <sahil@gmail.com>",
      to: "coach@example.com",
      subject: "Your Vantage verification code",
      text: "Your Vantage verification code is 123456.",
    });
    expect(data).toContain("From: Vantage <sahil@gmail.com>");
    expect(data).toContain("To: coach@example.com");
    expect(data).toContain("123456");
    expect(data).toMatch(/\r\n\r\n/);
  });

  it("sends text and HTML together, with no line over SMTP's limit", () => {
    const data = buildSmtpData({
      from: "Vantage <sahil@gmail.com>",
      to: "coach@example.com",
      subject: "Your Vantage verification code",
      text: "Your code is 123456.",
      html: `<p>${"x".repeat(2000)}</p>`,
    });
    const boundary = /boundary="([^"]+)"/.exec(data)?.[1];
    expect(boundary).toBeTruthy();
    expect(data).toContain("Content-Type: text/plain; charset=utf-8");
    expect(data).toContain("Content-Type: text/html; charset=utf-8");
    expect(data).toContain(`--${boundary}--`);
    expect(Math.max(...data.split("\r\n").map((line) => line.length))).toBeLessThanOrEqual(998);
    expect(data.split("\r\n").some((line) => line.startsWith("."))).toBe(false);
  });
});
