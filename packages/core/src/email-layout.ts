/**
 * The look of every email Vantage sends: the mark at the top, one white card, calm type, one
 * button. It matches the app (the same blue, ink and paper) and the plain-text body always goes
 * out beside it, for clients that show text only.
 *
 * Email clients are not browsers: tables for layout, every style inline, no web fonts, a PNG logo
 * (none of them render SVG), and a <style> block only for what degrades safely — the dark scheme
 * Apple Mail honours, and the phone width.
 */

const INK = "#14243a";
const BODY = "#3a4656";
const MUTED = "#7a8494";
const ACCENT = "#1457d9";
const PAPER = "#f4f5f7";
const CARD = "#ffffff";
const LINE = "#e6e8ec";
// Single quotes only: these go inside style="…" attributes, where a double quote ends the style.
const FONT = `-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, 'Helvetica Neue', Helvetica, Arial, sans-serif`;
const MONO = `'SF Mono', ui-monospace, Menlo, Consolas, monospace`;

export type EmailAction = { label: string; href: string };

export type EmailContent = {
  /** The grey line inboxes show after the subject. */
  preheader: string;
  heading?: string;
  /** Already-escaped HTML for the body (see {@link textToEmailHtml}). */
  bodyHtml: string;
  /** A one-time code, shown large and spaced so it reads at a glance. */
  code?: string;
  action?: EmailAction;
  /** Small print under the card's content ("If you did not ask for this…"). */
  footnote?: string;
};

export function escapeEmailHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const URL_PATTERN = /\bhttps?:\/\/[^\s<>"')]+[^\s<>"').,;:!?]/g;

/** Plain text as email HTML: paragraphs on blank lines, line breaks kept, links tappable. */
export function textToEmailHtml(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n{2,}/)
    .map((paragraph) => {
      const escaped = escapeEmailHtml(paragraph);
      const linked = escaped.replace(URL_PATTERN, (url) => `<a href="${url}" style="color:${ACCENT};text-decoration:none;word-break:break-all">${url}</a>`);
      return `<p style="margin:0 0 16px">${linked.replace(/\n/g, "<br>")}</p>`;
    })
    .join("\n");
}

function button(action: EmailAction): string {
  const href = escapeEmailHtml(action.href);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px">
  <tr><td style="border-radius:12px;background:${ACCENT}">
    <a href="${href}" class="v-button" style="display:inline-block;padding:14px 26px;border-radius:12px;background:${ACCENT};color:#ffffff;font:600 16px/1.2 ${FONT};text-decoration:none">${escapeEmailHtml(action.label)}</a>
  </td></tr>
</table>`;
}

function codeBlock(code: string): string {
  return `<div class="v-code" style="margin:8px 0 24px;padding:18px 0;border-radius:14px;background:${PAPER};color:${INK};text-align:center;font:600 34px/1 ${MONO};letter-spacing:0.32em">${escapeEmailHtml(code)}</div>`;
}

/** A whole email document around `content`, at `baseUrl` (where the logo is served). */
export function renderEmail(content: EmailContent, baseUrl: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  const logo = `${base}/brand/email-mark.png`;
  const heading = content.heading
    ? `<h1 class="v-ink" style="margin:0 0 14px;color:${INK};font:600 24px/1.25 ${FONT};letter-spacing:-0.02em">${escapeEmailHtml(content.heading)}</h1>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeEmailHtml(content.heading ?? content.preheader)}</title>
<style>
  @media (max-width: 600px) { .v-card { padding: 28px 22px !important; border-radius: 0 !important; border-left: 0 !important; border-right: 0 !important; } .v-outer { padding: 20px 0 !important; } .v-pad { padding-left: 22px !important; padding-right: 22px !important; } }
  @media (prefers-color-scheme: dark) {
    .v-bg { background: #0b0d10 !important; }
    .v-card { background: #16191e !important; border-color: #262b33 !important; }
    .v-ink { color: #f2f4f7 !important; }
    .v-body, .v-body p { color: #c4cad3 !important; }
    .v-muted, .v-muted a { color: #8a93a1 !important; }
    .v-code { background: #0b0d10 !important; color: #f2f4f7 !important; }
  }
</style>
</head>
<body class="v-bg" style="margin:0;padding:0;background:${PAPER};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${escapeEmailHtml(content.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="v-bg" style="background:${PAPER}">
  <tr><td align="center" class="v-outer" style="padding:40px 16px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
      <tr><td class="v-pad" style="padding:0 4px 20px">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="vertical-align:middle"><img src="${logo}" width="44" height="44" alt="Vantage" style="display:block;border:0;border-radius:10px"></td>
          <td class="v-ink" style="vertical-align:middle;padding-left:12px;color:${INK};font:600 19px/1 ${FONT};letter-spacing:-0.02em">Vantage</td>
        </tr></table>
      </td></tr>
      <tr><td class="v-card" style="padding:36px 36px 28px;border:1px solid ${LINE};border-radius:20px;background:${CARD}">
        ${heading}
        <div class="v-body" style="color:${BODY};font:400 16px/1.55 ${FONT}">
          ${content.bodyHtml}
        </div>
        ${content.code ? codeBlock(content.code) : ""}
        ${content.action ? button(content.action) : ""}
        ${content.footnote ? `<p class="v-muted" style="margin:8px 0 0;color:${MUTED};font:400 13px/1.5 ${FONT}">${escapeEmailHtml(content.footnote)}</p>` : ""}
      </td></tr>
      <tr><td class="v-muted v-pad" style="padding:20px 4px 0;color:${MUTED};font:400 12px/1.5 ${FONT}">
        Vantage · the operations app for FRC teams · <a href="${base}" style="color:${MUTED};text-decoration:underline">${escapeEmailHtml(base.replace(/^https?:\/\//, ""))}</a>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

/**
 * A body that is already HTML (a notification with its own markup) or plain text, inside the
 * Vantage layout. A full document passes through untouched: whoever built it chose its look.
 */
export function brandedEmailHtml(input: { subject: string; text: string; html?: string }, baseUrl: string): string {
  if (input.html && /<html[\s>]/i.test(input.html)) return input.html;
  const preheader = input.text.replace(/\s+/g, " ").trim().slice(0, 140);
  return renderEmail({ preheader, bodyHtml: input.html ?? textToEmailHtml(input.text) }, baseUrl);
}
