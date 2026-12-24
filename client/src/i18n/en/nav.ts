/** The navbar, the curriculum menu, the account menu and the footer. */
export const nav = {
  /** The green strip above the bar. Three parts, so the old price can be struck through. */
  offer: {
    lead: (price: string) => `Launch offer: ${price} instead of`,
    tail: (seats: string) => `for the first ${seats} students`,
  },

  /** "EGP 4,000". The currency sits before the amount in English. */
  money: (amount: string) => `EGP ${amount}`,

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
  },

  signIn: "Sign in",
  enrol: "Enrol now",
  /**
   * What the same button says to a student who is already in. One control,
   * two labels: the destination changes with it, in destinations.ts.
   */
  continueLearning: "Continue learning",

  /** The button that replaces the language, theme and sign-in controls. */
  account: {
    label: "My account",
    signedInAs: "Signed in as",
    details: "My details",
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
    socials: {
      instagram: "Instagram",
      tiktok: "TikTok",
      youtube: "YouTube",
      whatsapp: "WhatsApp",
    },
    copyright: (year: string, brand: string) => `© ${year} ${brand}. All rights reserved.`,
  },
};
