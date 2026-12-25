import type { MailLang } from "./mail-language.js";
import { wordsFor } from "./mail-words.js";

/**
 * The shell every message is built in, and the rules an inbox imposes.
 *
 * This is the approved email designs turned into a function, and it keeps
 * their constraints because an inbox is not a browser: tables for
 * layout, every style inline, a fixed 600px, no stylesheet, no images and no
 * script. Gmail strips `<style>` blocks in some clients, Outlook's renderer
 * is Word's, and a phone is 360px wide — the design is already the answer to
 * all three, so it is followed to the letter rather than improved on.
 *
 * **Light only, on purpose.** The two `color-scheme` meta tags are what
 * stop a client recolouring the message by guesswork: a dark-mode filter
 * applied to a green header and a cream button produces a black button with
 * black text, which is worse than a light message in a dark client.
 *
 * **Right to left is done properly, not by `dir` on one element.** Outlook
 * and several webmail clients lay tables out left to right whatever the body
 * says, so `dir` is set on the document, on the body and on every table, and
 * every cell carries its own `text-align`. Addresses, order numbers and
 * links are marked `ltr` individually — those are codes, and a code reversed
 * is a different code.
 */

/* The palette, from the design. Not the site's CSS variables: a message has
   no stylesheet and no theme, so these are the literal values. */
const GREEN = "#006239";
const ON_GREEN = "#F6F4EE";
const PAGE = "#F2F0EA";
const CARD = "#FFFFFF";
const INK = "#11110F";
const MUTED = "#5C5A54";
const RULE = "#E1DED5";

const FONTS: Record<MailLang, string> = {
  ar: "'IBM Plex Sans Arabic','SF Arabic','Segoe UI',Tahoma,Arial,sans-serif",
  en: "'Instrument Sans',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif",
};

/** The reading direction, and the two edges that follow from it. */
type Side = "right" | "left";

function dirOf(lang: MailLang): "rtl" | "ltr" {
  return lang === "ar" ? "rtl" : "ltr";
}

function startOf(lang: MailLang): Side {
  return lang === "ar" ? "right" : "left";
}

function endOf(lang: MailLang): Side {
  return lang === "ar" ? "left" : "right";
}

/**
 * Escapes text for HTML.
 *
 * Everything placed in a message goes through this — a name typed at
 * sign-up, an address, a coupon code, a reason the owner wrote in the
 * dashboard. The ampersand is replaced first, or it would re-escape the
 * escapes.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * A subject line, with any line break taken out.
 *
 * A newline in a header is header injection: everything after it is read by
 * the mail server as another header, so a value with one in it could add a
 * `Bcc:` of its own. No subject interpolates a value today — every one of
 * them is a constant in ./mail-words.ts — and this runs on all of them
 * anyway, because "today" is the word that makes a rule like this fail. The
 * first subject that wants an order number in it should not also have to
 * remember this.
 *
 * Carriage returns and tabs go too, because a continuation line is a line
 * break by another name, and the result is collapsed to single spaces so a
 * subject never ends up with a gap in the middle of it.
 */
export function subjectLine(value: string): string {
  return value.replace(/[\r\n\t\u2028\u2029]+/g, " ").replace(/ {2,}/g, " ").trim();
}

/** One label-and-value line of a receipt. */
export type MailRow = {
  label: string;
  value: string;
  /**
   * Left to right whatever the message is in: an address, an order number, a
   * reference. Arabic prose — an amount with جنيه on it, a date, a method —
   * reads in the message's own direction and leaves this alone.
   */
  code?: boolean;
};

export type MailLayout = {
  lang: MailLang;
  /** The line a client shows beside the subject, hidden in the body. */
  preheader: string;
  heading: string;
  /** The sentence under the heading. Already escaped. */
  body: string;
  /** The receipt lines, if the message has any. */
  rows?: MailRow[];
  action: string;
  url: string;
  /** Under the button. Already escaped. */
  smallprint: string;
  /** The grey block outside the card. Already escaped; may contain <br>. */
  footer: string;
  /**
   * The taller green top, for the one message that is good news. The design
   * gives "the course is yours" a 52px heading and more room above it; every
   * other message gets the ordinary 40px.
   */
  celebrate?: boolean;
};

export function layout(parts: MailLayout): string {
  const { lang } = parts;
  const font = FONTS[lang];
  const dir = dirOf(lang);
  const start = startOf(lang);
  const end = endOf(lang);
  const brand = escapeHtml(wordsFor(lang).brand);
  const url = escapeHtml(parts.url);

  const cell = `font-family:${font};text-align:${start}`;
  const heroPad = parts.celebrate ? "64px 30px 40px" : "38px 30px 30px";
  const headingSize = parts.celebrate ? "52px" : "40px";

  const rows = (parts.rows ?? []).length === 0 ? "" : receipt(parts.rows ?? [], lang);

  // Left out rather than drawn empty: the three messages with a receipt in
  // them have nothing to add under the button, and an empty paragraph is
  // still 20px of margin in every client that honours it.
  const smallprint =
    parts.smallprint === ""
      ? ""
      : `\n<p style="margin:20px 0 0;font-size:15px;line-height:1.7;font-family:${font};text-align:${start};color:${MUTED}">${parts.smallprint}</p>`;

  return `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${parts.heading}</title>
</head>
<body dir="${dir}" style="margin:0;padding:0;background:${PAGE}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${parts.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAGE}">
<tr><td align="center" style="padding:28px 12px 40px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" dir="${dir}" style="width:100%;max-width:600px;border-collapse:separate">
<tr><td style="background:${GREEN};border-radius:18px 18px 0 0;padding:26px 30px 0;${cell};font-size:18px;font-weight:600;color:${ON_GREEN}">${brand}</td></tr>
<tr><td style="background:${GREEN};padding:${heroPad};${cell};color:${ON_GREEN}">
<h1 style="margin:0;font-size:${headingSize};line-height:1.25;font-weight:500;font-family:${font};text-align:${start};color:${ON_GREEN}">${parts.heading}</h1>
</td></tr>
<tr><td style="background:${CARD};border-radius:0 0 18px 18px;padding:28px 30px 32px;${cell};color:${INK}">
<p style="margin:0;font-size:18px;line-height:1.8;font-family:${font};text-align:${start};color:${INK}">${parts.body}</p>
${rows}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" dir="${dir}" style="margin-top:26px">
<tr><td style="background:${GREEN};border-radius:12px">
<a href="${url}" style="display:inline-block;padding:16px 30px;font-family:${font};font-size:17px;font-weight:600;color:${ON_GREEN};text-decoration:none;border-radius:12px">${parts.action}</a>
</td></tr>
</table>${smallprint}
</td></tr>
<tr><td style="padding:22px 8px 0;${cell};font-size:14px;line-height:1.75;color:${MUTED}">${parts.footer}<br>${parts.lang === "ar" ? "لو الزرار مش شغال، انسخ اللينك ده:" : "If the button does not work, copy this link:"}<br><a dir="ltr" href="${url}" style="display:inline-block;direction:ltr;text-align:left;color:${INK};overflow-wrap:anywhere;word-break:normal">${url}</a></td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  function receipt(lines: MailRow[], language: MailLang): string {
    const body = lines
      .map(
        (row) => `<tr>
<td align="${start}" style="padding:13px 0;border-top:1px solid ${RULE};font-family:${font};font-size:16px;color:${MUTED}">${escapeHtml(row.label)}</td>
<td align="${end}" style="padding:13px 0;border-top:1px solid ${RULE};font-family:${font};font-size:16px;font-weight:600;color:${INK}"><span dir="${row.code === true ? "ltr" : dirOf(language)}">${escapeHtml(row.value)}</span></td>
</tr>`,
      )
      .join("\n");

    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="${dir}" style="margin-top:20px">
${body}
</table>`;
  }
}

/**
 * The plain-text part, which every message has.
 *
 * Not a stripped copy of the HTML but its own thing, in the same language:
 * the link sits on a line of its own, because a text client has no button to
 * press and a URL wrapped into a paragraph is a URL broken in half. A
 * message with no text part also scores as spam.
 */
export function plain(lines: string[]): string {
  return `${lines.filter((line) => line !== "").join("\n\n")}\n`;
}

/**
 * The receipt, for the text part — one block, one line each.
 *
 * Joined here rather than handed to `plain` as separate entries, which would
 * put a blank line between every row and turn four short facts into half a
 * screen.
 */
export function plainRows(rows: MailRow[]): string {
  return rows.map((row) => `${row.label}: ${row.value}`).join("\n");
}
