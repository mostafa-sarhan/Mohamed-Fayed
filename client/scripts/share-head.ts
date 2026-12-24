import { LANGS, type Lang } from "../src/i18n/lang";

/**
 * What a crawler and a messaging app are told about this site.
 *
 * Apps that draw a link preview — WhatsApp, Telegram, Messenger, Slack,
 * X — fetch the address and read the HTML. None of them runs JavaScript, so
 * a tag the React app adds after it mounts is a tag they never see. This
 * file is the head they do see: it is written into `dist/index.html` during
 * the build, and `vite.config.ts` writes a second copy of that page,
 * `dist/en.html`, with the English version of the same block.
 *
 * Nothing here is added at runtime and nothing here changes while a page is
 * open. The per-page tags the app still sets for itself — the title of a
 * policy, `noindex` on the dashboard — are in `src/lib/`, and they now
 * change these tags rather than adding a second one of each.
 *
 * The strings are the approved copy. They carry no price: a preview is kept
 * and re-shown by other apps for weeks, and a price that has moved on is
 * worse than no price at all.
 */

/**
 * The two comments the block is written between.
 *
 * They are what `toEnglish` finds, rather than the Arabic text itself: the
 * dev server's block is the first half of the build's block, so a match on
 * the text alone could swap half of one and leave the rest. Two markers
 * cannot be half-found.
 */
const START = "<!-- The head a link preview reads: built by shareTags() in vite.config.ts. -->";
const END = "<!-- end of the link-preview head. -->";

/** 1200×630, the size every preview app crops to. */
const IMAGE = { width: 1200, height: 630, type: "image/jpeg" } as const;

const COPY: Record<Lang, { title: string; description: string; siteName: string; alt: string }> = {
  ar: {
    title: "كورس صناعة الإعلانات بالذكاء الاصطناعي | محمد فايد",
    description: "من أول برومبت لحد إعلان كامل تقدمه لعميل. اتفرج على دروس مجانية قبل ما تدفع.",
    siteName: "محمد فايد",
    alt: "عنوان الكورس جنب لقطات من إعلانات اتعملت فيه.",
  },
  en: {
    title: "Making commercials with AI | Mohamed Fayed",
    description:
      "From your first prompt to a finished commercial you can hand to a client. Watch free lessons before you pay.",
    siteName: "Mohamed Fayed",
    alt: "The course title beside stills from commercials made on it.",
  },
};

/** What `og:locale` wants: a language and a territory, joined by an underscore. */
const OG_LOCALE: Record<Lang, string> = { ar: "ar_EG", en: "en_GB" };

/**
 * The pages that belong in a search result, as segments under a language.
 *
 * Not generated from `src/routes/paths.ts`, which lists every address the
 * app answers on — most of them a door, a receipt or a lesson, none of them
 * something to index. `course` is deliberately here before its route is:
 * the page arrives on another branch, and a sitemap that has to be edited
 * again on the day it lands is a sitemap that will not be.
 */
const PUBLIC_SEGMENTS = ["", "course", "content", "privacy", "terms", "refund"] as const;

/**
 * The addresses no crawler should spend a visit on: the dashboard, the doors
 * into an account, and the course itself, which is only ever behind one.
 *
 * The same pages also ask for `noindex` from the app once they are open —
 * this is the earlier of the two, and the one that saves the visit.
 */
const PRIVATE_SEGMENTS = [
  "login",
  "register",
  "account",
  "devices",
  "forgot-password",
  "reset-password",
  "verify-email",
  "confirm-email",
  "learn",
  /*
   * The return page a student lands on from XPay.
   *
   * One address per payment, each about one person and useful to nobody
   * else. Worth saving the visit even though the page asks for `noindex`
   * once it is open: a crawler that followed one would be asking our server
   * about a stranger's payment, and would be told nothing, repeatedly.
   */
  "payment",
  "coming-soon",
] as const;

/**
 * The site's own address, checked.
 *
 * One setting, `VITE_SITE_URL`, because every address in the head has to be
 * complete — a preview app has no page to resolve "/share-ar.jpg" against —
 * and a second place to write the host is a second place for it to be wrong.
 *
 * Plain `http` only on localhost, where there is no certificate to have.
 * Anywhere else it is `https`: these addresses are pasted into other
 * people's apps, and a preview fetched over `http` is one a phone may
 * refuse outright.
 */
export function siteOrigin(raw: string | undefined): string {
  const value = (raw ?? "").trim();

  if (value === "") {
    throw new Error(
      "VITE_SITE_URL is not set. A production build needs the site's own address — " +
        "the link-preview tags, the canonical link, robots.txt and sitemap.xml are all built " +
        'from it. Set it to the address the site is served on, e.g. "https://mohamedfayed.com".',
    );
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      `VITE_SITE_URL is not an address: "${value}". ` +
        'It needs the scheme and the host and nothing else, e.g. "https://mohamedfayed.com".',
    );
  }

  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  const allowed = local ? ["https:", "http:"] : ["https:"];

  if (!allowed.includes(url.protocol)) {
    throw new Error(
      `VITE_SITE_URL must be https: "${value}". Only localhost may be plain http.`,
    );
  }

  if (url.pathname !== "/" || url.search !== "" || url.hash !== "") {
    throw new Error(
      `VITE_SITE_URL must be the site's root: "${value}". ` +
        "Drop everything after the host — the paths are added to it.",
    );
  }

  return url.origin;
}

/**
 * The head block for one language.
 *
 * `origin` is null during `npm run dev`: the development server has no public
 * address, and a canonical link or an `og:image` pointing at localhost is
 * worse than none — it is a claim about the site that happens to be false.
 * The words are still there, so the dev server shows what it shows today.
 */
export function shareHead(lang: Lang, origin: string | null): string {
  const copy = COPY[lang];
  const other = lang === "ar" ? "en" : "ar";

  const lines = [
    START,
    `<title>${copy.title}</title>`,
    meta("name", "description", copy.description),
    meta("property", "og:title", copy.title),
    meta("property", "og:description", copy.description),
    meta("property", "og:type", "website"),
    meta("property", "og:site_name", copy.siteName),
    meta("property", "og:locale", OG_LOCALE[lang]),
    meta("property", "og:locale:alternate", OG_LOCALE[other]),
    meta("name", "twitter:card", "summary_large_image"),
  ];

  if (origin !== null) {
    lines.push(
      `<link rel="canonical" href="${origin}/${lang}" />`,
      ...LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${origin}/${l}" />`),
      `<link rel="alternate" hreflang="x-default" href="${origin}/ar" />`,
      meta("property", "og:url", `${origin}/${lang}`),
      meta("property", "og:image", `${origin}/share-${lang}.jpg`),
      meta("property", "og:image:width", String(IMAGE.width)),
      meta("property", "og:image:height", String(IMAGE.height)),
      meta("property", "og:image:type", IMAGE.type),
      meta("property", "og:image:alt", copy.alt),
    );
  }

  lines.push(END);

  return lines.map((line) => `    ${line}\n`).join("");
}

/**
 * `dist/en.html`: the built page with the English head in place of the Arabic
 * one.
 *
 * A swap of one exact block rather than a second build, so the two files
 * cannot drift in anything but the head — same markup, same bundle, same
 * hashes. It throws rather than guessing if the block is not found, because
 * the failure to catch here is the silent one: an English page quietly
 * shipped wearing the Arabic preview.
 */
export function toEnglish(html: string, origin: string | null): string {
  const start = html.indexOf(START);
  const end = html.indexOf(END);

  if (start === -1 || end === -1 || end < start) {
    throw new Error(
      "The built index.html does not contain the head block this plugin wrote, so the " +
        "English page cannot be made from it. Something downstream has rewritten the head.",
    );
  }

  // From the start of the marker's own line to the end of the closing one, so
  // the indentation goes with the block rather than being left behind.
  const from = html.lastIndexOf("\n", start) + 1;
  const to = html.indexOf("\n", end) + 1;

  return html.slice(0, from) + shareHead("en", origin) + html.slice(to);
}

/**
 * What a crawler may index, and where the list of pages is.
 *
 * The private addresses are spelled out in both languages and once without
 * one: the language-less forms still arrive from emails already sent, and a
 * crawler that follows one should stop at the door rather than at the
 * redirect behind it.
 */
export function robotsTxt(origin: string): string {
  const paths = [
    "/admin",
    ...PRIVATE_SEGMENTS.flatMap((segment) => [
      `/${segment}`,
      ...LANGS.map((lang) => `/${lang}/${segment}`),
    ]),
  ];

  return [
    "# The public pages are open. Everything below is a door, an account or a",
    "# lesson: nothing anyone should arrive at from a search.",
    "User-agent: *",
    ...paths.map((path) => `Disallow: ${path}`),
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    "",
  ].join("\n");
}

/** Every public page, in both languages. */
export function sitemapXml(origin: string): string {
  const urls = LANGS.flatMap((lang) =>
    PUBLIC_SEGMENTS.map((segment) => (segment ? `${origin}/${lang}/${segment}` : `${origin}/${lang}`)),
  );

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((url) => `  <url><loc>${url}</loc></url>`),
    "</urlset>",
    "",
  ].join("\n");
}

function meta(key: "name" | "property", value: string, content: string): string {
  return `<meta ${key}="${value}" content="${escapeAttribute(content)}" />`;
}

/**
 * The copy above is written here and not by anyone else, so this is a guard
 * rather than a sanitiser — but a quotation mark that ever appears in a
 * description must not be allowed to end the attribute it sits in.
 */
function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}
