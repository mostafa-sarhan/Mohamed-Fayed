import type { ContentDict } from "../types";

/**
 * محتوى الكورس كامل. See ./en/content.ts for the shape and the rules.
 *
 * Arabic counts in four forms where English has two. One and two name
 * themselves, so "2 ساعتين" is wrong where "ساعتين" is right; three to ten
 * take the plural with the figure in front; and from eleven up it goes back
 * to the singular. The figure comes in already formatted by `Intl`, and the
 * count beside it is only ever used to choose.
 */
type Forms = { one: string; two: string; few: string; many: string };

const MODULE: Forms = { one: "وحدة واحدة", two: "وحدتين", few: "وحدات", many: "وحدة" };
const FREE_LESSON: Forms = {
  one: "درس مجاني",
  two: "درسين مجانيين",
  few: "دروس مجانية",
  many: "درس مجاني",
};
const LESSON: Forms = { one: "درس واحد", two: "درسين", few: "دروس", many: "درس" };
const HOUR: Forms = { one: "ساعة", two: "ساعتين", few: "ساعات", many: "ساعة" };
const MINUTE: Forms = { one: "دقيقة", two: "دقيقتين", few: "دقائق", many: "دقيقة" };

function counted(count: number, formatted: string, forms: Forms): string {
  // One and two name themselves in Arabic; the figure would be redundant.
  if (count === 1) return forms.one;
  if (count === 2) return forms.two;
  if (count >= 3 && count <= 10) return `${formatted} ${forms.few}`;
  return `${formatted} ${forms.many}`;
}

export const content = {
  meta: {
    title: "محتوى الكورس",
    description:
      "كل وحدة في الكورس وكل درس جواها، وطوله — والدروس اللي تقدر تتفرج عليها مجانًا.",
  },

  heading: "محتوى الكورس.",

  summary: (
    modules: number,
    modulesText: string,
    lessons: number,
    lessonsText: string,
    time: string,
  ) =>
    `${counted(modules, modulesText, MODULE)}، ${counted(lessons, lessonsText, LESSON)}، ${time}`,

  summaryNoTime: (modules: number, modulesText: string, lessons: number, lessonsText: string) =>
    `${counted(modules, modulesText, MODULE)}، ${counted(lessons, lessonsText, LESSON)}`,
  summaryModulesOnly: (modules: number, modulesText: string) =>
    counted(modules, modulesText, MODULE),

  lessons: (count: number, formatted: string) => counted(count, formatted, LESSON),
  freeLessons: (count: number, formatted: string) => counted(count, formatted, FREE_LESSON),
  comma: "، ",
  beingPrepared: "لسه بيتجهّز",

  hoursAndMinutes: (hours: number, hoursText: string, minutes: number, minutesText: string) =>
    `${counted(hours, hoursText, HOUR)} و${counted(minutes, minutesText, MINUTE)}`,
  hours: (hours: number, hoursText: string) => counted(hours, hoursText, HOUR),
  minutes: (minutes: number, minutesText: string) => counted(minutes, minutesText, MINUTE),

  marks: {
    locked: "مقفول، بيتفتح مع الكورس",
    free: "مجاني، شغّل",
    play: "شغّل",
    done: "خلصته",
  },

  freeWord: "مجاني",

  row: (number: string, title: string, mark: string) => `${number}. ${title}, ${mark}`,

  end: {
    heading: "عايز تفتح الكورس كله؟",
    detail: "بتدفع مرة واحدة، والدروس معاك مدى الحياة.",
    join: "انضم للكورس",
  },

  trouble: "الدرس ده مش راضي يشتغل دلوقتي.",

  failed: {
    heading: "مقدرناش نحمّل المحتوى.",
    detail: "اتأكد من النت وجرب تاني.",
    again: "جرب تاني",
  },

  soon: {
    heading: "عايز تعرف أول ما يفتح؟",
    detail: "ابعتلنا رسالة وهنقولك.",
  },

  loading: "بنحمّل محتوى الكورس",
} satisfies ContentDict;
