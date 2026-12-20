/** Every label and target the site chrome uses. Change them here only. */

export const BRAND_NAME = "Mohamed Fayed";

export const BRAND_DESCRIPTION =
  "Learn to make product commercials with AI, from your first prompt to your first paying client.";

/** Sections on the home page that the navbar highlights while they are in view. */
export const SECTION_IDS = ["program", "showcase", "mentor", "faq"] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export type NavLink = {
  label: string;
  /** Section links are "/#id" so they work from any route. */
  href: string;
  sectionId?: SectionId;
};

export const MAIN_LINKS: NavLink[] = [
  { label: "Program", href: "/#program", sectionId: "program" },
  { label: "Showcase", href: "/#showcase", sectionId: "showcase" },
  { label: "Mentor", href: "/#mentor", sectionId: "mentor" },
  { label: "FAQ", href: "/#faq", sectionId: "faq" },
];

/** Pricing is not a real checkout yet. */
export const ENROL_HREF = "/#pricing";

type FooterColumn = { title: string; links: NavLink[] };

export const COURSE_COLUMN: FooterColumn = {
  title: "Course",
  links: [
    { label: "Program", href: "/#program" },
    { label: "Showcase", href: "/#showcase" },
    { label: "Mentor", href: "/#mentor" },
    { label: "Pricing", href: ENROL_HREF },
  ],
};

export const HELP_COLUMN: FooterColumn = {
  title: "Help",
  links: [
    { label: "FAQ", href: "/#faq" },
    { label: "Contact us", href: "/contact" },
    { label: "Sign in", href: "/login" },
  ],
};

export const LEGAL_COLUMN: FooterColumn = {
  title: "Legal",
  links: [
    { label: "Privacy policy", href: "/privacy" },
    { label: "Terms of service", href: "/terms" },
    { label: "Refund policy", href: "/refund" },
  ],
};

/** The desktop footer shows all three; the phone footer splits legal off. */
export const FOOTER_COLUMNS: FooterColumn[] = [COURSE_COLUMN, HELP_COLUMN, LEGAL_COLUMN];

export type SocialName = "instagram" | "tiktok" | "youtube" | "whatsapp";

/** Real URLs go in when the accounts exist. */
export const SOCIAL_LINKS: { name: SocialName; label: string; href: string }[] = [
  { name: "instagram", label: "Instagram", href: "#" },
  { name: "tiktok", label: "TikTok", href: "#" },
  { name: "youtube", label: "YouTube", href: "#" },
  { name: "whatsapp", label: "WhatsApp", href: "#" },
];
