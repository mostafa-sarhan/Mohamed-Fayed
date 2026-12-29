/** The navbar, the curriculum menu, the account menu and the footer. */
export const nav = {
  /** The green strip above the bar. Three parts, so the old price can be struck through. */
  offer: {
    lead: (price: string) => `Launch offer: ${price} instead of`,
    tail: (seats: string) => `for the first ${seats} students`,
  },

  /** "EGP 4,000". The currency sits before the amount in English. */
  money: (amount: string) => `EGP ${amount}`,

  /** The round button that opens a chat with the owner. */
  whatsapp: {
    label: "Message us on WhatsApp",
    message: "Hello, I have a question about the course.",
  },

  links: {
    curriculum: "Curriculum",
    gallery: "Gallery",
    instructor: "Instructor",
    pricing: "Pricing",
    faq: "FAQ",
  },

  /** The panel under "Curriculum". */
  curriculum: {
    summary: (count: string) => `${count} modules, from the basics to your first client`,
    seeAll: "See the full curriculum",
    /**
     * The green button in the home page's "what you will learn" section.
     *
     * Its own line rather than `seeAll` reused: that one sits at the foot of
     * a menu of eight summaries and says "all of them"; this is a button on
     * a page that has just described the course in broad strokes, and what
     * it offers is the content itself.
     */
    seeContent: "See the full content",
  },

  signIn: "Sign in",
  enrol: "Enrol now",
  /**
   * What the same button says to a student who is already in. One control,
   * two labels: the destination changes with it, in destinations.ts.
   */
  continueLearning: "Continue learning",

  /**
   * The button that replaces the language, theme and sign-in controls, and
   * the menu it opens — which is the whole of a student's account now that
   * the account page is gone. "My details" went with that page.
   */
  account: {
    label: "My account",
    signedInAs: "Signed in as",
    signOut: "Sign out",
  },

  footer: {
    description: "Learn to make commercials with AI, from your first idea to your first paying client.",
    columns: {
      course: "Course",
      help: "Help",
      legal: "Legal",
    },
    course: {
      curriculum: "Curriculum",
      gallery: "Gallery",
      instructor: "Instructor",
      pricing: "Pricing",
    },
    help: {
      faq: "FAQ",
      contact: "Contact us",
      signIn: "Sign in",
    },
    legal: {
      privacy: "Privacy Policy",
      terms: "Terms of Service",
      refund: "Refund policy",
    },
    /* The label a screen reader reads for each contact chip. In order. */
    socials: {
      whatsapp: "WhatsApp",
      email: "Email",
      instagram: "Instagram",
      tiktok: "TikTok",
      youtube: "YouTube",
      facebook: "Facebook",
    },
    /**
     * The strip across the very bottom, in the site's green.
     *
     * "Sarhan Tech" is a name and stays in Latin on the Arabic page too,
     * which is how the studio writes it.
     */
    credit: {
      label: "Designed and built by",
      studio: "Sarhan Tech",
    },
    copyright: (year: string, brand: string) => `© ${year} ${brand}. All rights reserved.`,
  },
};
