/**
 * The Overview page: "النهارده" in Arabic, and "Overview" here.
 *
 * English is the source of truth; ../../ar/admin/overview.ts is its mirror.
 */
export const overview = {
  loading: "Loading\u2026",

  /**
   * The big sentence, and the one the owner sees on a day with no sales.
   *
   * Built from phrases rather than numbers, because Arabic counts in six
   * forms and puts the number in a different place in some of them.
   */
  took: (money: string, month: string, students: string) =>
    `The course took ${money} in ${month}, from ${students}.`,
  firstDay: "Nothing sold yet. The page is live and the first sale will show up here.",
  students: (n: number) => `${group(n)} student${n === 1 ? "" : "s"}`,

  /** The month strip. */
  month: {
    title: (month: string) => `${month} sign-ups`,
    key: "One block per student.",
    fortnight: "The last fortnight",
    /** What a day says when it is pointed at or pressed. */
    dayLabel: (day: string, students: string, money: string) => `${day}: ${students}, ${money}`,
    nobody: (day: string) => `${day}: nobody`,
    today: "today",
    more: (n: number) => `and ${group(n)} more`,
  },

  /** "Waiting for you". */
  waiting: {
    title: "Waiting for you",
    nothing: "Nothing is waiting for you. All done.",
    transfers: {
      title: (n: number) => `${group(n)} InstaPay transfer${n === 1 ? "" : "s"} to check`,
      body: "Find the money in your account, then open the course.",
      action: "Check them",
    },
    lessonsWithoutVideo: {
      title: (lessons: string) => `${lessons} with no video`,
      body: "Students can\u2019t see them until the video is up.",
      action: "Upload the videos",
    },
    lessons: (n: number) => `${group(n)} lesson${n === 1 ? "" : "s"}`,
    modulesWithoutTitle: {
      title: (modules: string) => `${modules} with no name`,
      body: "They won\u2019t show on the course page until you write one.",
      action: "Write the name",
    },
    modules: (n: number) => `${group(n)} module${n === 1 ? "" : "s"}`,
    noWhatsappNumber: {
      title: "The WhatsApp number is empty",
      body: "Students have no way to send you an InstaPay receipt.",
      action: "Add it",
    },
    noPrice: {
      title: "The course has no price",
      body: "Nobody can buy it until it has one.",
      action: "Set the price",
    },
    courseUnpublished: {
      title: "The course is hidden",
      body: "It is off the site, and nobody new can buy it.",
      action: "Open the course",
    },
    flaggedStudents: {
      title: (students: string) => `${students} on too many devices`,
      body: "An account on this many devices is usually being shared.",
      action: "Look at them",
    },
  },

  /** The launch offer, drawn as seats. */
  seats: {
    title: "The launch offer",
    left: (seats: string, price: string) => `${seats} left at ${price}`,
    then: (price: string) => `After that the price goes back to ${price}`,
    soldOut: (price: string) => `The offer is over. The price is back to ${price}.`,
    taken: (taken: string, total: string) => `${taken} of ${total} taken`,
    seats: (n: number) => `${group(n)} place${n === 1 ? "" : "s"}`,
  },
};

/** 1,234, in the one place this file needs it. */
function group(n: number): string {
  return new Intl.NumberFormat("en-GB").format(n);
}
