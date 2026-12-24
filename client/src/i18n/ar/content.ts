import type { ContentDict } from "../types";

/**
 * محتوى الكورس كامل. See ./en/content.ts for the shape and the rules.
 *
 * The counted phrases use the same four forms and the same helper as
 * `ar/course.ts`, deliberately: one and two name themselves in Arabic, so
 * "2 ساعتين" is wrong where "ساعتين" is right, and three to ten take a
 * different noun again. Writing it out a second way here is how the two
 * pages end up disagreeing about the same course.
 */
type Forms = { one: string; two: string; few: string; many: string };

const MODULE: Forms = { one: "وحدة واحدة", two: "وحدتين", few: "وحدات", many: "وحدة" };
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

  summaryModulesOnly: (modules: number, modulesText: string) =>
    counted(modules, modulesText, MODULE),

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

  empty: {
    heading: "الدروس لسه مش متسجلة.",
    detail: "صفحة الكورس فيها اللي موجود، والوحدات اللي بيغطيها.",
    back: "روح لصفحة الكورس",
  },

  loading: "بنحمّل محتوى الكورس",
} satisfies ContentDict;
