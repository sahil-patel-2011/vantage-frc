import { describe, expect, it } from "vitest";
import { brandedEmailHtml, escapeEmailHtml, renderEmail, textToEmailHtml } from "./email-layout";

describe("textToEmailHtml", () => {
  it("sets paragraphs, keeps line breaks and makes links tappable", () => {
    const html = textToEmailHtml("Hello team.\nPractice is on.\n\nOpen https://vantage.example/team?tab=calendar.");
    expect(html).toContain("<p");
    expect(html).toContain("Hello team.<br>Practice is on.");
    expect(html).toContain('href="https://vantage.example/team?tab=calendar"');
    expect(html).not.toContain('calendar."');
  });

  it("escapes what a teammate typed", () => {
    expect(textToEmailHtml("<script>alert(1)</script>")).not.toContain("<script>");
    expect(escapeEmailHtml(`"a" & 'b'`)).toBe("&quot;a&quot; &amp; &#39;b&#39;");
  });
});

describe("renderEmail", () => {
  const html = renderEmail(
    { preheader: "Your code is 123456", heading: "Your verification code", bodyHtml: "<p>Enter it.</p>", code: "123456", action: { label: "Open Vantage", href: "https://vantage.example/x?a=1&b=2" }, footnote: "Ignore it if it was not you." },
    "https://vantage.example/",
  );

  it("is a whole document with a PNG logo from the app", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('src="https://vantage.example/brand/email-mark.png"');
    expect(html).toContain('alt="Vantage"');
  });

  it("carries the heading, the code, one button and the small print", () => {
    expect(html).toContain("Your verification code");
    expect(html).toContain(">123456</div>");
    expect(html).toContain('href="https://vantage.example/x?a=1&amp;b=2"');
    expect(html).toContain("Open Vantage");
    expect(html).toContain("Ignore it if it was not you.");
  });

  it("supports dark mode where the client does", () => {
    expect(html).toContain('name="color-scheme" content="light dark"');
    expect(html).toContain("prefers-color-scheme: dark");
  });
});

describe("brandedEmailHtml", () => {
  it("wraps a notification body in the layout", () => {
    const html = brandedEmailHtml({ subject: "Urgent", text: "Practice moved.", html: "<p>Practice moved.</p>" }, "https://vantage.example");
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("<p>Practice moved.</p>");
  });

  it("leaves a document someone already built alone", () => {
    const own = "<html><body>Our own design</body></html>";
    expect(brandedEmailHtml({ subject: "x", text: "x", html: own }, "https://vantage.example")).toBe(own);
  });
});

describe("inline styles", () => {
  it("never put a double quote inside a style attribute", () => {
    const html = renderEmail({ preheader: "p", heading: "h", bodyHtml: "<p>b</p>", code: "1", action: { label: "Go", href: "https://x.example" }, footnote: "f" }, "https://x.example");
    for (const style of html.match(/style="[^"]*"/g) ?? []) expect(style).not.toMatch(/style="[^"]*$/);
    expect(html).not.toMatch(/style="[^"]*"[A-Z][a-z]+ [A-Z]/);
  });
});
